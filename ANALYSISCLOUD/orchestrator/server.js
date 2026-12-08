/**
 * AnalysisCloud Orchestrator Server
 *
 * Runs alongside Reaction.exe (port 8086 locally, $PORT on Cloud Run).
 * Provides:
 *   - Firebase Auth & authenticated loopback IPC middleware
 *   - Zero-GDBM Firestore + GCS overflow database service (/api/analysis-db/*)
 *   - Engine build fingerprinting (/health)
 */

require('dotenv').config();

const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const admin = require('firebase-admin');
const { Storage } = require('@google-cloud/storage');
const { Firestore } = require('@google-cloud/firestore');
const { DEFAULT_SYSTEM_UID, createAnalysisDbStore } = require('./analysis-db-store');
const { createAnalysisDbRouter } = require('./analysis-db-routes');
const { createAnalysisStateStore } = require('./analysis-state-store');
const { createAnalysisRunner } = require('./analysis-runner');
const { createAnalysisLogWriter } = require('./analysis-log-writer');
const { createAnalysisRouter } = require('./analysis-routes');
const { createJobControlManager } = require('./job-control');
const { createUsageMeteringManager } = require('./usage-metering');

const PORT = Number(process.env.PORT || 8086);
process.env.ANALYSIS_ORCHESTRATOR_PORT = String(PORT);

const PROJECT_ID = process.env.GCP_PROJECT || 'blurock-database';
const BUCKET_NAME = process.env.GCS_BUCKET || `${PROJECT_ID}.appspot.com`;
const SYSTEM_UID = process.env.REACT_SYSTEM_UID || DEFAULT_SYSTEM_UID;
const INTERNAL_IPC_SECRET =
  process.env.ANALYSIS_IPC_SECRET ||
  process.env.REACT_IPC_SECRET ||
  'react-cloud-internal-ipc-shared-secret';
const IS_CLOUD_RUN = Boolean(process.env.K_SERVICE);

const ADMIN_BOOTSTRAP_UIDS = (process.env.ADMIN_BOOTSTRAP_UIDS || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

function loadEngineBuildId() {
  const candidates = [
    process.env.ENGINE_BUILD_ID_FILE,
    '/opt/analysis/bin/engine-build-id.txt'
  ].filter(Boolean);
  for (const p of candidates) {
    try {
      if (fs.existsSync(p)) {
        const val = fs.readFileSync(p, 'utf8').trim();
        if (val) return val;
      }
    } catch (_) {
      // ignore
    }
  }
  return process.env.ENGINE_BUILD_ID || 'local-dev';
}

const ENGINE_BUILD_ID = loadEngineBuildId();

let firebaseInitialized = false;
try {
  admin.initializeApp({ projectId: PROJECT_ID });
  firebaseInitialized = true;
  console.log(`[AnalysisCloud] Firebase Admin SDK initialized for project: ${PROJECT_ID}`);
} catch (err) {
  console.warn(`[AnalysisCloud] Firebase Admin init warning: ${err.message}`);
}

const firestore = new Firestore({ projectId: PROJECT_ID });
const storage = new Storage({ projectId: PROJECT_ID });
const usageMetering = createUsageMeteringManager({ firestore, serviceName: 'analysiscloud' });
const jobControl = createJobControlManager({
  serviceName: 'analysiscloud',
  onJobFinished: (snap) => usageMetering.recordJobUsage({
    uid: snap.uid,
    service: 'analysiscloud',
    jobId: snap.jobId,
    label: snap.label,
    wallMs: snap.elapsedMs,
    cpuSec: snap.cpuSec || 0,
    peakMemoryMB: snap.peakMemoryMB || 0,
    terminationReason: snap.terminationReason || null
  })
});

function timingSafeCompare(a, b) {
  const bufA = Buffer.from(String(a || ''));
  const bufB = Buffer.from(String(b || ''));
  if (bufA.length !== bufB.length || bufA.length === 0) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function isLoopbackAddress(remoteAddr) {
  const addr = String(remoteAddr || '');
  return addr === '127.0.0.1' || addr === '::1' || addr === '::ffff:127.0.0.1';
}

const adminRoleCache = new Map();
const ADMIN_CACHE_TTL_MS = 60 * 1000;

async function resolveIsAdmin(uid, tokenClaims = {}) {
  if (!uid) return false;
  if (uid === SYSTEM_UID || ADMIN_BOOTSTRAP_UIDS.includes(uid)) return true;
  if (tokenClaims.role === 'admin' || tokenClaims.admin === true) return true;

  const cached = adminRoleCache.get(uid);
  if (cached && Date.now() < cached.expiresAt) {
    return cached.isAdmin;
  }
  try {
    const snap = await firestore.collection('users').doc(uid).get();
    const isAdmin = snap.exists && snap.data()?.role === 'admin';
    adminRoleCache.set(uid, { isAdmin, expiresAt: Date.now() + ADMIN_CACHE_TTL_MS });
    return isAdmin;
  } catch (_) {
    return false;
  }
}

const ENFORCE_APP_CHECK = process.env.ENFORCE_APP_CHECK === 'true';

let billingConfigCache = {
  readOnlyMode: false,
  pausedReason: null
};
let billingConfigLoadedAt = 0;

async function getBillingConfig() {
  if (Date.now() - billingConfigLoadedAt < 30000) {
    return billingConfigCache;
  }
  try {
    const snap = await firestore.doc('system_config/billing').get();
    if (snap.exists) {
      billingConfigCache = { ...billingConfigCache, ...snap.data() };
    }
    billingConfigLoadedAt = Date.now();
  } catch (_) {}
  return billingConfigCache;
}

function isAnalysisComputeRequest(req) {
  if (req.method !== 'POST') return false;
  const url = String(req.originalUrl || req.path || '');
  return (
    url.includes('/api/analysis/transfer') ||
    url.includes('/transfer-react') ||
    url.includes('/setup') ||
    url.includes('/run') ||
    url.includes('/mechanism-paths')
  );
}

async function authenticateRequest(req, res, next) {
  // 1. Authenticated loopback IPC from Reaction.exe
  const ipcSecret = req.headers['x-react-internal-secret'];
  const ipcUid = String(req.headers['x-react-user-uid'] || '').trim();
  if (ipcSecret && isLoopbackAddress(req.socket?.remoteAddress)) {
    if (!timingSafeCompare(ipcSecret, INTERNAL_IPC_SECRET)) {
      return res.status(403).json({ ok: false, error: 'Invalid IPC secret' });
    }
    if (!ipcUid) {
      return res.status(401).json({ ok: false, error: 'Missing X-React-User-Uid header' });
    }
    const isAdmin = await resolveIsAdmin(ipcUid);
    req.user = { uid: ipcUid, isAdmin, viaIpc: true };
    return next();
  }

  // Optional Firebase App Check verification
  if (ENFORCE_APP_CHECK && firebaseInitialized) {
    const appCheckToken = String(req.headers['x-firebase-appcheck'] || '').trim();
    if (!appCheckToken) {
      return res.status(401).json({ ok: false, error: 'App Check attestation token is required.', code: 'APP_CHECK_REQUIRED' });
    }
    try {
      await admin.appCheck().verifyToken(appCheckToken);
    } catch (err) {
      return res.status(401).json({ ok: false, error: 'Invalid App Check token.', code: 'APP_CHECK_INVALID' });
    }
  }

  // 2. Browser / API Firebase ID Token
  const authHeader = String(req.headers.authorization || '');
  if (!authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ ok: false, error: 'Missing Bearer authorization token' });
  }
  if (!firebaseInitialized) {
    return res.status(503).json({ ok: false, error: 'Firebase Auth is not initialized' });
  }
  try {
    const idToken = authHeader.slice('Bearer '.length).trim();
    const decoded = await admin.auth().verifyIdToken(idToken);
    if (decoded.blocked === true || decoded.authorized === false) {
      return res.status(403).json({ ok: false, error: 'Account is blocked or unauthorized' });
    }
    const isAdmin = await resolveIsAdmin(decoded.uid, decoded);
    req.user = {
      uid: decoded.uid,
      email: decoded.email || null,
      emailVerified: Boolean(decoded.email_verified),
      isAdmin,
      viaIpc: false
    };

    // Graceful monthly billing safety pause + Per-User Compute/RAM Tier Quota Gate
    if (isAnalysisComputeRequest(req) && !isAdmin) {
      const billing = await getBillingConfig();
      if (billing.readOnlyMode === true) {
        return res.status(503).json({
          ok: false,
          error: billing.pausedReason || 'Compute jobs are temporarily paused due to monthly budget limits. Read-only browsing remains available.',
          code: 'BILLING_PAUSED'
        });
      }
      const userProfile = await usageMetering.loadUserProfile(decoded.uid, {
        isAdmin,
        emailVerified: Boolean(decoded.email_verified)
      });
      const quotaCheck = await usageMetering.checkComputeQuota({
        uid: decoded.uid,
        userProfile,
        activeJobsCount: jobControl.countActiveJobsForUser(decoded.uid)
      });
      if (!quotaCheck.allowed) {
        return res.status(quotaCheck.status || 429).json({
          ok: false,
          error: quotaCheck.error,
          code: quotaCheck.code,
          quota: quotaCheck.quota
        });
      }
      req.effectiveQuota = quotaCheck.quota;
    }

    return next();
  } catch (err) {
    return res.status(401).json({ ok: false, error: `Invalid auth token: ${err.message}` });
  }
}

const app = express();
const DEFAULT_ALLOWED_ORIGINS = IS_CLOUD_RUN
  ? 'https://blurock-database.web.app,https://blurock-database.firebaseapp.com'
  : 'https://blurock-database.web.app,https://blurock-database.firebaseapp.com,http://localhost:4200,http://127.0.0.1:4200,http://localhost:8085,http://localhost:8086';

const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || DEFAULT_ALLOWED_ORIGINS)
  .split(',')
  .map((o) => o.trim().replace(/\/$/, ''))
  .filter(Boolean);

const ALLOWED_HOSTING_HOSTS = (process.env.ALLOWED_HOSTING_HOSTS || 'blurock-database.web.app,blurock-database.firebaseapp.com')
  .split(',')
  .map((h) => h.trim().toLowerCase())
  .filter(Boolean);

const RESTRICT_TO_HOSTING = IS_CLOUD_RUN && process.env.RESTRICT_TO_HOSTING !== 'false';

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) return callback(null, true);
      const cleanOrigin = origin.replace(/\/$/, '');
      if (ALLOWED_ORIGINS.includes(cleanOrigin) || (!IS_CLOUD_RUN && /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(cleanOrigin))) {
        return callback(null, true);
      }
      console.warn(`[AnalysisCloud CORS Blocked] Rejected origin: ${origin}`);
      return callback(null, false);
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Authorization',
      'Content-Type',
      'Accept',
      'X-Analysis-Db-Scope',
      'X-React-Data-Scope',
      'X-React-View-Scope',
      'X-React-Write-Scope',
      'X-Client-Job-Id',
      'X-Firebase-AppCheck',
      'X-React-Retry-Auth'
    ],
    credentials: true
  })
);

app.use((req, res, next) => {
  if (!RESTRICT_TO_HOSTING) return next();
  if (req.method === 'OPTIONS') return next();
  if (req.path === '/health' || req.path === '/api/analysis/health') return next();
  if (isLoopbackAddress(req.socket?.remoteAddress)) return next();

  const origin = String(req.headers.origin || '').replace(/\/$/, '');
  const forwardedHost = String(req.headers['x-forwarded-host'] || '').split(',')[0].trim().toLowerCase();

  if ((origin && ALLOWED_ORIGINS.includes(origin)) || (forwardedHost && ALLOWED_HOSTING_HOSTS.includes(forwardedHost))) {
    return next();
  }

  console.warn(`[AnalysisCloud Hosting Guard Blocked] path=${req.path} origin='${origin}' x-forwarded-host='${forwardedHost}'`);
  return res.status(403).json({
    ok: false,
    error: 'Direct Cloud Run access is restricted to the hosted web application.',
    code: 'HOSTING_ORIGIN_REQUIRED'
  });
});

app.use(express.json({ limit: '50mb' }));

const analysisDbStore = createAnalysisDbStore({
  firestore,
  storage,
  bucketName: BUCKET_NAME,
  systemUid: SYSTEM_UID,
  engineBuildId: ENGINE_BUILD_ID
});

const analysisStateStore = createAnalysisStateStore({
  firestore,
  storage,
  bucketName: BUCKET_NAME,
  systemUid: SYSTEM_UID,
  engineBuildId: ENGINE_BUILD_ID
});

const analysisRunner = createAnalysisRunner({
  orchestratorPort: PORT,
  ipcSecret: INTERNAL_IPC_SECRET
});

const analysisLogWriter = createAnalysisLogWriter({
  firestore,
  storage,
  bucketName: BUCKET_NAME
});

const ANALYSIS_TMP_ROOT = process.env.ANALYSIS_TMP_ROOT || path.join(require('os').tmpdir(), 'analysiscloud');
if (require.main === module) {
  jobControl.startTmpSweeper({
    roots: [ANALYSIS_TMP_ROOT],
    maxAgeMs: 20 * 60 * 1000,
    intervalMs: 5 * 60 * 1000
  });
}

const healthHandler = (_req, res) => {
  res.json({
    ok: true,
    service: 'analysiscloud-orchestrator',
    port: PORT,
    projectId: PROJECT_ID,
    bucket: BUCKET_NAME,
    gdbm: false,
    engineBuildId: ENGINE_BUILD_ID
  });
};

app.get('/health', healthHandler);
app.get('/api/analysis/health', healthHandler);

app.use('/api/analysis-db', authenticateRequest, createAnalysisDbRouter({ store: analysisDbStore }));
app.use(
  '/api/analysis',
  authenticateRequest,
  createAnalysisRouter({
    stateStore: analysisStateStore,
    runner: analysisRunner,
    logWriter: analysisLogWriter,
    jobControl,
    firestore,
    storage,
    bucketName: BUCKET_NAME,
    systemUid: SYSTEM_UID
  })
);

app.use((err, _req, res, next) => {
  console.error('[AnalysisCloud Global Error]', err);
  if (res.headersSent) return next(err);
  return res.status(err.statusCode || 500).json({ ok: false, error: err.message || 'Internal Server Error' });
});

if (require.main === module) {
  process.on('unhandledRejection', (reason) => {
    console.error('[AnalysisCloud UnhandledRejection]', reason);
  });
  const server = app.listen(PORT, () => {
    console.log(`[AnalysisCloud] Orchestrator listening on port ${PORT} (engineBuildId=${ENGINE_BUILD_ID})`);
  });
  const shutdown = (sig) => {
    console.log(`[AnalysisCloud] Received ${sig}, shutting down...`);
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 2000).unref();
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

module.exports = {
  app,
  analysisDbStore,
  analysisStateStore,
  analysisRunner,
  analysisLogWriter
};
