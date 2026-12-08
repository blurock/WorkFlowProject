const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const http = require('http');
const https = require('https');
const { spawn, execSync } = require('child_process');
const admin = require('firebase-admin');
const { Storage } = require('@google-cloud/storage');
const { Firestore } = require('@google-cloud/firestore');
const {
  SYSTEM_UID,
  PERSONAL_ID_START,
  SYSTEM_ID_START,
  CATALOG_OBJECT_REGISTRY,
  getObjectConfig,
  getPersonalNamespaceUid,
  setActiveJobScope,
  getActiveJobScope,
  resolveScopeContext,
  createScopedDatabaseResolver
} = require('./scoped-db-resolver');
const { createJobControlManager, sanitizeClientJobId } = require('./job-control');
const { createTempMoleculeStore } = require('./temp-molecule-store');
const { createSessionHousekeeping } = require('./session-housekeeping');
const { setupTempMoleculeRoutes } = require('./temp-molecule-routes');
const { createUsageMeteringManager, VALID_TIERS } = require('./usage-metering');
const { setupUserAdminRoutes } = require('./user-admin-routes');
const { createAccountLifecycle } = require('./account-lifecycle');
const { setupAccountRoutes } = require('./account-routes');

const PORT = process.env.PORT || 8085;
// Ensure spawned C binaries (chemdb) connect back to the exact port this Orchestrator listens on
process.env.REACT_ORCHESTRATOR_PORT = String(PORT);

const PROJECT_ID = process.env.GCP_PROJECT || 'blurock-database';
const BUCKET_NAME = process.env.GCS_BUCKET || `${PROJECT_ID}.appspot.com`;
const REACTROOT = process.env.REACTROOT || path.resolve(__dirname, '..');
const CHEMDB_BIN = process.env.CHEMDB_BIN || path.join(REACTROOT, 'bin', 'chemdb');
const INTERNAL_IPC_SECRET = process.env.REACT_IPC_SECRET || 'react-cloud-internal-ipc-shared-secret';
const IS_CLOUD_RUN = Boolean(process.env.K_SERVICE);

// Bundled static web assets (present in unified Docker / Cloud Run container)
const PUBLIC_ROOT = process.env.REACT_PUBLIC_DIR || path.join(REACTROOT, 'public');
const KETCHER_PUBLIC_DIR = process.env.KETCHER_PUBLIC_DIR || path.join(PUBLIC_ROOT, 'ketcher');
const FRONTEND_PUBLIC_DIR = process.env.FRONTEND_PUBLIC_DIR || path.join(PUBLIC_ROOT, 'frontend');
const HAS_KETCHER_BUNDLE = fs.existsSync(path.join(KETCHER_PUBLIC_DIR, 'index.html'));
const HAS_FRONTEND_BUNDLE = fs.existsSync(path.join(FRONTEND_PUBLIC_DIR, 'index.html'));
const PUBLIC_BASE_URL = (process.env.PUBLIC_BASE_URL || '').replace(/\/$/, '');

function buildLogContentUrl(gcsPath) {
  const rel = `/api/logs/content?gcsPath=${encodeURIComponent(gcsPath)}&t=${Date.now()}`;
  if (PUBLIC_BASE_URL) return `${PUBLIC_BASE_URL}${rel}`;
  if (IS_CLOUD_RUN || HAS_FRONTEND_BUNDLE) return rel;
  return `http://localhost:${PORT}${rel}`;
}

// Optional environment-driven bootstrap list of admin UIDs/emails (comma-separated, never hardcoded)
const ADMIN_BOOTSTRAP_UIDS = (process.env.ADMIN_BOOTSTRAP_UIDS || '').split(',').map(s => s.trim()).filter(Boolean);
const ADMIN_BOOTSTRAP_EMAILS = (process.env.ADMIN_BOOTSTRAP_EMAILS || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);

// Initialize Firebase Admin SDK if service account or default credentials available
let firebaseInitialized = false;
try {
  admin.initializeApp({
    projectId: PROJECT_ID
  });
  firebaseInitialized = true;
  console.log(`[Orchestrator] Firebase Admin SDK initialized for project: ${PROJECT_ID}`);
} catch (err) {
  console.warn(`[Orchestrator] Firebase Admin initialized in mock/fallback mode: ${err.message}`);
}

const storage = new Storage({ projectId: PROJECT_ID });
const firestore = new Firestore({ projectId: PROJECT_ID });
const usageMetering = createUsageMeteringManager({ firestore, serviceName: 'reactcloud' });
const jobControl = createJobControlManager({
  serviceName: 'reactcloud',
  onJobFinished: (snap) => usageMetering.recordJobUsage({
    uid: snap.uid,
    service: 'reactcloud',
    jobId: snap.jobId,
    label: snap.label,
    wallMs: snap.elapsedMs,
    cpuSec: snap.cpuSec || 0,
    peakMemoryMB: snap.peakMemoryMB || 0,
    terminationReason: snap.terminationReason || null
  })
});

const ENABLE_TMP_DISK_CACHE = process.env.ENABLE_TMP_DISK_CACHE !== undefined
  ? process.env.ENABLE_TMP_DISK_CACHE === 'true'
  : !IS_CLOUD_RUN;

jobControl.startTmpSweeper({
  roots: [path.join('/tmp', 'reactcloud', 'users')],
  maxAgeMs: 20 * 60 * 1000,
  intervalMs: 5 * 60 * 1000,
  purgeCacheDirs: !ENABLE_TMP_DISK_CACHE
});

function resolveJobId(req, prefix = 'job') {
  return sanitizeClientJobId(req.headers['x-client-job-id'] || req.body?.clientJobId) ||
    `${prefix}_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
}

const app = express();

// Security Headers, Origin-Restricted CORS & Hosting-Only Access Guard
const DEFAULT_ALLOWED_ORIGINS = IS_CLOUD_RUN
  ? 'https://blurock-database.web.app,https://blurock-database.firebaseapp.com'
  : 'https://blurock-database.web.app,https://blurock-database.firebaseapp.com,http://localhost:4200,http://127.0.0.1:4200,http://localhost:8085';

const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || DEFAULT_ALLOWED_ORIGINS)
  .split(',')
  .map(o => o.trim().replace(/\/$/, ''))
  .filter(Boolean);

const ALLOWED_HOSTING_HOSTS = (process.env.ALLOWED_HOSTING_HOSTS || 'blurock-database.web.app,blurock-database.firebaseapp.com')
  .split(',')
  .map(h => h.trim().toLowerCase())
  .filter(Boolean);

const RESTRICT_TO_HOSTING = IS_CLOUD_RUN && process.env.RESTRICT_TO_HOSTING !== 'false';
const ENFORCE_APP_CHECK = process.env.ENFORCE_APP_CHECK === 'true';

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

app.use(cors({
  origin: (origin, callback) => {
    if (!origin) return callback(null, true);
    const cleanOrigin = origin.replace(/\/$/, '');
    if (ALLOWED_ORIGINS.includes(cleanOrigin) || (!IS_CLOUD_RUN && /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(cleanOrigin))) {
      return callback(null, true);
    }
    console.warn(`[CORS Blocked] Rejected request from disallowed origin: ${origin}`);
    return callback(null, false);
  },
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: [
    'Authorization',
    'Content-Type',
    'Accept',
    'X-React-Data-Scope',
    'X-React-View-Scope',
    'X-React-Write-Scope',
    'X-React-Temp-Session',
    'X-Analysis-Db-Scope',
    'X-Session-Id',
    'X-Client-Job-Id',
    'X-Firebase-AppCheck',
    'X-React-Retry-Auth',
    'X-Housekeeping-Secret'
  ],
  credentials: true
}));

// Restrict Cloud Run API calls to Firebase Hosting rewrites or explicitly allowed Hosting origins
app.use((req, res, next) => {
  if (!RESTRICT_TO_HOSTING) return next();
  if (req.method === 'OPTIONS') return next();
  if (req.path === '/api/health' || req.path === '/health') return next();
  if (isLoopbackRequest(req)) return next();

  const origin = String(req.headers.origin || '').replace(/\/$/, '');
  const forwardedHost = String(req.headers['x-forwarded-host'] || '').split(',')[0].trim().toLowerCase();

  const originAllowed = Boolean(origin && ALLOWED_ORIGINS.includes(origin));
  const hostingRewriteAllowed = Boolean(forwardedHost && ALLOWED_HOSTING_HOSTS.includes(forwardedHost));

  if (originAllowed || hostingRewriteAllowed) {
    return next();
  }

  console.warn(`[Hosting Guard Blocked] path=${req.path} origin='${origin}' x-forwarded-host='${forwardedHost}'`);
  return res.status(403).json({
    error: 'Direct Cloud Run access is restricted to the hosted web application.',
    code: 'HOSTING_ORIGIN_REQUIRED'
  });
});

app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ limit: '50mb', extended: true }));

// Optional same-origin reverse proxy for AnalysisCloud service (/api/analysis/*, /api/analysis-db/*)
const ANALYSIS_CLOUD_URL = (process.env.ANALYSIS_CLOUD_URL || '').replace(/\/$/, '');
if (ANALYSIS_CLOUD_URL) {
  const proxyToAnalysisCloud = (req, res) => {
    try {
      const targetUrl = new URL(req.originalUrl, ANALYSIS_CLOUD_URL);
      const client = targetUrl.protocol === 'https:' ? https : http;
      const bodyStr = req.method !== 'GET' && req.method !== 'HEAD' && req.body !== undefined
        ? JSON.stringify(req.body)
        : null;
      const forwardHeaders = {
        accept: req.headers.accept || 'application/json',
        'content-type': 'application/json'
      };
      if (req.headers.authorization) forwardHeaders.authorization = req.headers.authorization;
      if (req.headers['x-analysis-db-scope']) forwardHeaders['x-analysis-db-scope'] = req.headers['x-analysis-db-scope'];
      if (bodyStr !== null) forwardHeaders['content-length'] = Buffer.byteLength(bodyStr);

      const proxyReq = client.request(
        targetUrl,
        { method: req.method, headers: forwardHeaders },
        (proxyRes) => {
          res.status(proxyRes.statusCode || 502);
          Object.entries(proxyRes.headers).forEach(([k, v]) => {
            if (v !== undefined && k.toLowerCase() !== 'transfer-encoding') {
              res.setHeader(k, v);
            }
          });
          proxyRes.pipe(res);
        }
      );
      proxyReq.on('error', (err) => {
        res.status(502).json({ ok: false, error: `AnalysisCloud proxy error: ${err.message}` });
      });
      if (bodyStr !== null) proxyReq.write(bodyStr);
      proxyReq.end();
    } catch (err) {
      res.status(500).json({ ok: false, error: `Invalid ANALYSIS_CLOUD_URL proxy target: ${err.message}` });
    }
  };
  app.use('/api/analysis', proxyToAnalysisCloud);
  app.use('/api/analysis-db', proxyToAnalysisCloud);
  console.log(`[Orchestrator] Proxying /api/analysis* -> ${ANALYSIS_CLOUD_URL}`);
}

// ============================================================================
// Security Configuration, Rate-Limit Tracking, and User Profile Cache
// ============================================================================
const userProfileCache = new Map(); // uid -> { profile, expiresAt }
const USER_CACHE_TTL_MS = 45 * 1000;

// Sliding-window call counters per user: uid -> { apiTimestamps: number[], jobTimestamps: number[], lastFlaggedAt: number }
const userRateWindows = new Map();

let securityConfigCache = {
  maxCallsPerMinute: Number(process.env.MAX_CALLS_PER_MINUTE || 60),
  maxJobsPerMinute: Number(process.env.MAX_JOBS_PER_MINUTE || 12),
  maxStorageMB: Number(process.env.MAX_STORAGE_MB || 100),
  hardLimitMultiplier: Number(process.env.HARD_LIMIT_MULTIPLIER || 2.5),
  autoBlockOnExtremeBurst: false,
  updatedAt: new Date().toISOString()
};
let securityConfigLoadedAt = 0;

let billingConfigCache = {
  readOnlyMode: false,
  pausedReason: null,
  pausedAt: null,
  budgetLimitEur: 20,
  updatedAt: null
};
let billingConfigLoadedAt = 0;

async function getBillingConfig(forceRefresh = false) {
  if (!forceRefresh && Date.now() - billingConfigLoadedAt < 30000) {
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

function isComputeJobRequest(req) {
  return req.method === 'POST' && req.path.startsWith('/api/run-');
}

async function verifyOptionalAppCheck(req, res) {
  if (!ENFORCE_APP_CHECK || !firebaseInitialized) return true;
  if (req.user?.isInternalIpc || isLoopbackRequest(req)) return true;
  const appCheckToken = String(req.headers['x-firebase-appcheck'] || '').trim();
  if (!appCheckToken) {
    res.status(401).json({
      error: 'App Check attestation token is required.',
      code: 'APP_CHECK_REQUIRED'
    });
    return false;
  }
  try {
    await admin.appCheck().verifyToken(appCheckToken);
    return true;
  } catch (err) {
    console.warn(`[AppCheck Rejected] ${err.message}`);
    res.status(401).json({
      error: 'Invalid or expired App Check attestation token.',
      code: 'APP_CHECK_INVALID'
    });
    return false;
  }
}

async function getSecurityConfig() {
  if (Date.now() - securityConfigLoadedAt < 60000) {
    return securityConfigCache;
  }
  try {
    const docSnap = await firestore.doc('system_security/config').get();
    if (docSnap.exists) {
      securityConfigCache = { ...securityConfigCache, ...docSnap.data() };
    }
    securityConfigLoadedAt = Date.now();
  } catch (_) {}
  return securityConfigCache;
}

function isLoopbackRequest(req) {
  const ip = req.socket?.remoteAddress || req.ip || '';
  return ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1';
}

function verifyInternalIpcSecret(req) {
  if (!isLoopbackRequest(req)) {
    return false;
  }
  const headerSecret = req.headers['x-react-internal-secret'];
  if (!headerSecret || typeof headerSecret !== 'string') {
    return false;
  }
  try {
    const a = Buffer.from(headerSecret);
    const b = Buffer.from(INTERNAL_IPC_SECRET);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch (_) {
    return false;
  }
}

/**
 * Resolves and synchronizes a user's profile, role ('admin' | 'researcher' | 'viewer'),
 * and authorization status from Firebase Auth Custom Claims + Firestore `users/{uid}`.
 * Auto-authorizes verified Firebase accounts (Option B) unless explicitly blocked by an Admin.
 */
async function resolveAndSyncUserProfile(decodedToken) {
  const uid = decodedToken.uid;
  const cached = userProfileCache.get(uid);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.profile;
  }

  const email = (decodedToken.email || '').trim();
  const displayName = decodedToken.name || email || uid;
  const providerId = decodedToken.firebase?.sign_in_provider || 'firebase';
  const emailVerified = Boolean(decodedToken.email_verified);

  // Check if user is in environment bootstrap list
  const isEnvBootstrapAdmin = ADMIN_BOOTSTRAP_UIDS.includes(uid) ||
    (email && ADMIN_BOOTSTRAP_EMAILS.includes(email.toLowerCase()));

  let claimRole = decodedToken.role || (decodedToken.admin === true ? 'admin' : null);
  let claimBlocked = decodedToken.blocked === true;
  let claimAuthorized = decodedToken.authorized;

  const userDocRef = firestore.collection('users').doc(uid);
  let userDocData = null;
  try {
    const snap = await userDocRef.get();
    if (snap.exists) {
      userDocData = snap.data();
    }
  } catch (e) {
    console.warn(`[User Profile Lookup Warning] ${uid}: ${e.message}`);
  }

  const role = isEnvBootstrapAdmin
    ? 'admin'
    : (userDocData?.role || claimRole || 'researcher');

  const blocked = isEnvBootstrapAdmin
    ? false
    : Boolean(userDocData?.blocked ?? claimBlocked ?? false);

  // Option B: Auto-authorize verified Firebase accounts unless blocked, de-authorized,
  // or Admin approval for new users is enabled in system_config/access.
  let defaultNewUserAuthorized = claimAuthorized !== false;
  if (!userDocData && !isEnvBootstrapAdmin && role !== 'admin') {
    const accessCfg = await usageMetering.getAccessConfig();
    if (accessCfg.requireAdminApprovalForNewUsers) {
      defaultNewUserAuthorized = false;
    }
  }
  const authorized = blocked
    ? false
    : (userDocData?.authorized !== undefined ? Boolean(userDocData.authorized) : defaultNewUserAuthorized);

  const tier = role === 'admin'
    ? 'admin'
    : usageMetering.normalizeTier(userDocData?.tier || 'free', false);

  const nowIso = new Date().toISOString();
  const profile = {
    uid,
    email: email || userDocData?.email || `${uid}@reactcloud.org`,
    name: displayName,
    displayName,
    photoURL: decodedToken.picture || userDocData?.photoURL || null,
    providerId,
    emailVerified,
    role,
    tier,
    isAdmin: role === 'admin',
    authorized,
    blocked,
    affiliation: userDocData?.affiliation || '',
    purpose: userDocData?.purpose || '',
    contractNotes: userDocData?.contractNotes || '',
    contractExpiresAt: userDocData?.contractExpiresAt || null,
    allocationRequest: userDocData?.allocationRequest || null,
    storageUsedBytes: Number(userDocData?.storageUsedBytes || 0),
    securityFlags: Array.isArray(userDocData?.securityFlags) ? userDocData.securityFlags : [],
    customQuota: userDocData?.customQuota || null,
    createdAt: userDocData?.createdAt || nowIso,
    lastLoginAt: nowIso
  };

  // Persist profile if new user or if custom claims need syncing
  const needsClaimSync = (claimRole !== role) || (claimAuthorized !== authorized) || (claimBlocked !== blocked);
  if (!userDocData || needsClaimSync) {
    userDocRef.set({
      uid: profile.uid,
      email: profile.email,
      displayName: profile.displayName,
      photoURL: profile.photoURL,
      providerId: profile.providerId,
      emailVerified: profile.emailVerified,
      role: profile.role,
      authorized: profile.authorized,
      blocked: profile.blocked,
      storageUsedBytes: profile.storageUsedBytes,
      securityFlags: profile.securityFlags,
      createdAt: profile.createdAt,
      lastLoginAt: nowIso,
      updatedAt: nowIso
    }, { merge: true }).catch(() => {});

    if (firebaseInitialized && needsClaimSync && !uid.startsWith('user_')) {
      admin.auth().setCustomUserClaims(uid, {
        role: profile.role,
        admin: profile.isAdmin,
        authorized: profile.authorized,
        blocked: profile.blocked
      }).catch(() => {});
    }
  } else {
    // Lightweight async update of lastLoginAt
    userDocRef.set({ lastLoginAt: nowIso }, { merge: true }).catch(() => {});
  }

  userProfileCache.set(uid, { profile, expiresAt: Date.now() + USER_CACHE_TTL_MS });
  return profile;
}

/**
 * Flags a user account for Administrator review when rate or storage limits are exceeded.
 */
async function flagUserAccountForAdmin(uid, email, flagObject) {
  try {
    const userDocRef = firestore.collection('users').doc(uid);
    const snap = await userDocRef.get();
    const existingFlags = (snap.exists && Array.isArray(snap.data()?.securityFlags))
      ? snap.data().securityFlags
      : [];

    // Deduplicate recent flags of the same type within 10 minutes
    const tenMinAgo = Date.now() - 10 * 60 * 1000;
    const alreadyFlaggedRecently = existingFlags.some(f =>
      f.type === flagObject.type && new Date(f.timestamp || 0).getTime() > tenMinAgo
    );
    if (alreadyFlaggedRecently) return;

    const updatedFlags = [flagObject, ...existingFlags].slice(0, 25);
    await userDocRef.set({
      uid,
      email: email || `${uid}@reactcloud.org`,
      securityFlags: updatedFlags,
      hasActiveFlags: true,
      flaggedAt: flagObject.timestamp
    }, { merge: true });

    // Invalidate cache so admin & user views see the new flag immediately
    userProfileCache.delete(uid);

    // Also record in global system_security/alerts/items collection for Admin audit log
    await firestore.collection('system_security').doc('alerts').collection('items').add({
      uid,
      email: email || `${uid}@reactcloud.org`,
      ...flagObject
    });

    console.warn(`[SECURITY FLAG] User ${uid} (${email}) flagged for ${flagObject.type}: ${flagObject.message}`);
  } catch (err) {
    console.warn(`[Security Flag Warning] Could not persist flag for ${uid}: ${err.message}`);
  }
}

/**
 * Tracks API and Compute Job call rates per user, flags burst anomalies for the Administrator,
 * and enforces hard rate limits to prevent abuse.
 */
async function trackUserActivityAndCheckQuotas(req, res) {
  if (!req.user || req.user.isInternalIpc) return { allowed: true };

  const uid = req.user.uid;
  const now = Date.now();
  const oneMinAgo = now - 60 * 1000;

  let windowData = userRateWindows.get(uid);
  if (!windowData) {
    windowData = { apiTimestamps: [], jobTimestamps: [], totalCalls: 0, totalJobs: 0 };
    userRateWindows.set(uid, windowData);
  }

  windowData.apiTimestamps = windowData.apiTimestamps.filter(t => t > oneMinAgo);
  windowData.jobTimestamps = windowData.jobTimestamps.filter(t => t > oneMinAgo);

  windowData.apiTimestamps.push(now);
  windowData.totalCalls += 1;

  const isComputeJob = req.path.startsWith('/api/run-');
  if (isComputeJob) {
    windowData.jobTimestamps.push(now);
    windowData.totalJobs += 1;
  }

  const config = await getSecurityConfig();
  const userMaxCalls = req.user.customQuota?.maxCallsPerMinute || config.maxCallsPerMinute || 60;
  const userMaxJobs = req.user.customQuota?.maxJobsPerMinute || config.maxJobsPerMinute || 12;
  const hardMultiplier = config.hardLimitMultiplier || 2.5;

  const callsPerMin = windowData.apiTimestamps.length;
  const jobsPerMin = windowData.jobTimestamps.length;

  if (isComputeJob && jobsPerMin > userMaxJobs) {
    const isHardExceeded = jobsPerMin > Math.ceil(userMaxJobs * hardMultiplier);
    flagUserAccountForAdmin(uid, req.user.email, {
      type: 'HIGH_JOB_RATE',
      severity: isHardExceeded ? 'critical' : 'warning',
      message: `Excessive compute job rate: ${jobsPerMin} jobs in 60s (threshold: ${userMaxJobs}/min) on ${req.path}`,
      endpoint: req.path,
      value: jobsPerMin,
      threshold: userMaxJobs,
      timestamp: new Date(now).toISOString()
    });

    if (isHardExceeded && !req.user.isAdmin) {
      res.status(429).json({
        error: `Rate limit exceeded (${jobsPerMin} compute jobs/min). Your account has been flagged for administrator review.`,
        code: 'RATE_LIMIT_EXCEEDED'
      });
      return { allowed: false };
    }
  } else if (callsPerMin > userMaxCalls) {
    const isHardExceeded = callsPerMin > Math.ceil(userMaxCalls * hardMultiplier);
    flagUserAccountForAdmin(uid, req.user.email, {
      type: 'HIGH_CALL_RATE',
      severity: isHardExceeded ? 'critical' : 'warning',
      message: `High API request rate: ${callsPerMin} calls in 60s (threshold: ${userMaxCalls}/min) on ${req.path}`,
      endpoint: req.path,
      value: callsPerMin,
      threshold: userMaxCalls,
      timestamp: new Date(now).toISOString()
    });

    if (isHardExceeded && !req.user.isAdmin) {
      res.status(429).json({
        error: `API rate limit exceeded (${callsPerMin} requests/min). Please slow down.`,
        code: 'RATE_LIMIT_EXCEEDED'
      });
      return { allowed: false };
    }
  }

  return { allowed: true };
}

/**
 * Updates cumulative storage tracking for a user and flags the account if storage quota is exceeded.
 */
async function recordUserStorageDelta(uid, email, addedBytes) {
  if (!uid || !addedBytes || addedBytes <= 0) return;
  try {
    const config = await getSecurityConfig();
    const userDocRef = firestore.collection('users').doc(uid);
    const snap = await userDocRef.get();
    const prevBytes = snap.exists ? Number(snap.data()?.storageUsedBytes || 0) : 0;
    const customMaxMB = snap.exists ? snap.data()?.customQuota?.maxStorageMB : null;
    const newTotalBytes = prevBytes + addedBytes;

    await userDocRef.set({
      storageUsedBytes: newTotalBytes,
      updatedAt: new Date().toISOString()
    }, { merge: true });

    userProfileCache.delete(uid);

    const maxMB = customMaxMB || config.maxStorageMB || 100;
    const maxBytes = maxMB * 1024 * 1024;
    if (newTotalBytes > maxBytes) {
      const usedMB = (newTotalBytes / (1024 * 1024)).toFixed(2);
      await flagUserAccountForAdmin(uid, email, {
        type: 'STORAGE_QUOTA_EXCEEDED',
        severity: newTotalBytes > maxBytes * 2 ? 'critical' : 'warning',
        message: `Storage usage (${usedMB} MB) exceeded quota threshold (${maxMB} MB)`,
        value: newTotalBytes,
        threshold: maxBytes,
        timestamp: new Date().toISOString()
      });
    }
  } catch (e) {
    console.warn(`[Storage Quota Tracker Warning] ${uid}: ${e.message}`);
  }
}

/**
 * Authentication & Authorization Middleware
 * 1. Accepts C-binary (`chemdb`) loopback IPC calls authenticated via X-React-Internal-Secret.
 * 2. Validates Firebase ID Token from Authorization: Bearer <token>.
 * 3. Rejects unauthenticated or blocked accounts.
 */
async function authenticateUser(req, res, next) {
  // 1. Check for authenticated loopback C-binary IPC call
  if (verifyInternalIpcSecret(req)) {
    const ipcUid = req.headers['x-react-user-uid'] || req.body?.uid || req.query?.uid;
    if (!ipcUid || ipcUid === 'user_default_local') {
      return res.status(401).json({
        error: "Valid authenticated UID is required for internal operations. 'user_default_local' is not a valid ID.",
        code: 'INVALID_UID'
      });
    }
    const cached = userProfileCache.get(ipcUid)?.profile;
    req.user = cached || {
      uid: ipcUid,
      email: `${ipcUid}@reactcloud.org`,
      name: `IPC Process (${ipcUid})`,
      role: 'admin', // C binary runs inside an already-authorized job sandbox
      isAdmin: true,
      authorized: true,
      blocked: false,
      isInternalIpc: true
    };
    req.user.isInternalIpc = true;
    return next();
  }

  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      error: 'Authentication required. Please sign in with an authorized account.',
      code: 'AUTH_REQUIRED'
    });
  }

  const token = authHeader.split('Bearer ')[1].trim();

  // 2. Local development token support (strictly restricted to localhost when not in Cloud Run)
  if ((token.startsWith('reactcloud-bearer-token') || token === 'demo-token') && !IS_CLOUD_RUN && isLoopbackRequest(req) && process.env.DISABLE_LOCAL_DEV_TOKENS !== 'true') {
    const match = token.match(/reactcloud-bearer-token-(.+)/);
    const rawSlug = match && match[1] ? match[1].replace(/[^a-zA-Z0-9_-]/g, '_') : 'default';
    const explicitUid = req.headers['x-react-user-uid'];
    const uid = explicitUid || (rawSlug === 'admin' ? 'UOqk0KtFtaXma5TGsi8Seh9RMbx1' : (rawSlug.startsWith('user_') || rawSlug === 'default' ? rawSlug : `user_${rawSlug}`));
    const profile = await resolveAndSyncUserProfile({
      uid,
      email: `${rawSlug}@reactcloud.org`,
      name: `Local Dev (${rawSlug})`,
      email_verified: true,
      role: rawSlug === 'admin' ? 'admin' : 'researcher'
    });
    if (profile.blocked || !profile.authorized) {
      return res.status(403).json({ error: 'Account is blocked or unauthorized.', code: 'ACCOUNT_BLOCKED' });
    }
    req.user = profile;
    const rateCheck = await trackUserActivityAndCheckQuotas(req, res);
    if (!rateCheck.allowed) return;
    return next();
  }

  // 3. Verify Firebase Auth ID Token
  if (!firebaseInitialized) {
    return res.status(503).json({ error: 'Authentication service unavailable.' });
  }

  try {
    const appCheckOk = await verifyOptionalAppCheck(req, res);
    if (!appCheckOk) return;

    const decodedToken = await admin.auth().verifyIdToken(token);
    const profile = await resolveAndSyncUserProfile(decodedToken);

    if (profile.blocked || !profile.authorized) {
      return res.status(403).json({
        error: 'Your account has been blocked or requires administrator authorization.',
        code: 'ACCOUNT_BLOCKED'
      });
    }

    req.user = profile;

    // Graceful monthly billing safety pause + Per-User Compute/RAM Tier Quota Gate
    req.effectiveQuota = usageMetering.resolveEffectiveQuota(profile);
    if (isComputeJobRequest(req) && !profile.isAdmin) {
      const billing = await getBillingConfig();
      if (billing.readOnlyMode === true) {
        return res.status(503).json({
          error: billing.pausedReason || 'Compute jobs are temporarily paused due to monthly budget limits. Read-only browsing and downloads remain available.',
          code: 'BILLING_PAUSED'
        });
      }
      const quotaCheck = await usageMetering.checkComputeQuota({
        uid: profile.uid,
        userProfile: profile,
        activeJobsCount: jobControl.countActiveJobsForUser(profile.uid)
      });
      if (!quotaCheck.allowed) {
        return res.status(quotaCheck.status || 429).json({
          error: quotaCheck.error,
          code: quotaCheck.code,
          quota: quotaCheck.quota,
          usage: quotaCheck.usage || null
        });
      }
      req.effectiveQuota = quotaCheck.quota;
    }

    const rateCheck = await trackUserActivityAndCheckQuotas(req, res);
    if (!rateCheck.allowed) return;
    return next();
  } catch (authErr) {
    console.error('[Orchestrator Auth Error]', authErr.message);
    return res.status(401).json({
      error: 'Unauthorized: Invalid or expired Firebase Auth Token',
      code: 'INVALID_TOKEN'
    });
  }
}

function requireAdmin(req, res, next) {
  if (!req.user || !req.user.isAdmin) {
    return res.status(403).json({
      error: 'Forbidden: Administrator role required.',
      code: 'ADMIN_REQUIRED'
    });
  }
  return next();
}

/**
 * Enforces User Data isolation:
 * - All operations require an authenticated UID. 'user_default_local' is not a valid user ID.
 * - Personal data ('users/{uid}') can only be accessed by its owner {uid} or an Administrator.
 * - No global fallbacks or cross-user scanning are permitted.
 */
function resolveAuthorizedTargetUid(req, requestedUid, isWriteOperation = false) {
  const callerUid = req.user?.uid;
  if (!callerUid || callerUid === 'user_default_local') {
    const err = new Error("Authentication required: A valid authenticated user UID is required. 'user_default_local' is not a valid ID.");
    err.statusCode = 401;
    throw err;
  }
  const isAdmin = Boolean(req.user?.isAdmin || req.user?.role === 'admin' || req.user?.isInternalIpc);
  const targetUid = String(requestedUid || callerUid).trim();
  if (!targetUid || targetUid === 'user_default_local') {
    const err = new Error("Invalid target UID: A valid user UID is required. 'user_default_local' is not a valid ID.");
    err.statusCode = 400;
    throw err;
  }

  if (targetUid !== callerUid && !isAdmin) {
    const err = new Error(isWriteOperation
      ? 'Forbidden: Cannot modify personal data belonging to another user.'
      : 'Forbidden: Cannot read personal data belonging to another user.');
    err.statusCode = 403;
    throw err;
  }

  return targetUid;
}

/**
 * Resolves the effective UID for C-binary (chemdb) job execution:
 * - Jobs execute strictly in the authenticated user's isolated namespace.
 * - 'user_default_local' is rejected as an invalid UID.
 */
function resolveEffectiveJobUid(req) {
  const callerUid = req.user?.uid;
  if (!callerUid || callerUid === 'user_default_local') {
    const err = new Error("Authentication required: A valid authenticated user UID is required to execute jobs. 'user_default_local' is not a valid ID.");
    err.statusCode = 401;
    throw err;
  }
  const scopeCtx = resolveScopeContext(req);
  setActiveJobScope(callerUid, scopeCtx);
  return callerUid;
}

/**
 * Fast User DB Cache & Parallel Hydration Strategy
 * Uses local user session disk cache (/tmp/reactcloud/users/{uid}/cache/)
 * to achieve sub-second execution speeds.
 */
async function hydrateUserWorkspace(uid, workspaceDir) {
  fs.mkdirSync(workspaceDir, { recursive: true });

  // 1. Symlink system assets (elements.xml, command, data, basis, ffield)
  const systemItems = ['elements.xml', 'command', 'data', 'basis', 'ffield'];
  for (const item of systemItems) {
    const target = path.join(REACTROOT, item);
    const linkPath = path.join(workspaceDir, item);
    if (fs.existsSync(target) && !fs.existsSync(linkPath)) {
      try { fs.symlinkSync(target, linkPath); } catch (e) {}
    }
  }

  // 2. Optional user session disk cache (/tmp/reactcloud/users/{uid}/cache/)
  // Disabled by default on Cloud Run because /tmp is in-memory tmpfs RAM.
  if (!ENABLE_TMP_DISK_CACHE) {
    return;
  }
  const userCacheDir = path.join('/tmp', 'reactcloud', 'users', uid, 'cache');
  fs.mkdirSync(userCacheDir, { recursive: true });

  const copyRecursive = (src, dest) => {
    if (fs.statSync(src).isDirectory()) {
      if (!fs.existsSync(dest)) fs.mkdirSync(dest, { recursive: true });
      for (const child of fs.readdirSync(src)) {
        copyRecursive(path.join(src, child), path.join(dest, child));
      }
    } else {
      if (!fs.existsSync(path.dirname(dest))) fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.copyFileSync(src, dest);
    }
  };

  // 3. Overlay root files from session cache directly into workspace root (.)
  for (const item of fs.readdirSync(userCacheDir)) {
    if (item === 'data') continue;
    const srcPath = path.join(userCacheDir, item);
    const destPath = path.join(workspaceDir, item);
    copyRecursive(srcPath, destPath);
  }

  // 4. Overlay user custom data files from session cache (/tmp/reactcloud/users/{uid}/cache/data/)
  const userCacheDataDir = path.join(userCacheDir, 'data');
  if (fs.existsSync(userCacheDataDir)) {
    const workspaceDataDir = path.join(workspaceDir, 'data');
    const systemDataDir = path.join(REACTROOT, 'data');
    if (fs.existsSync(workspaceDataDir) && fs.lstatSync(workspaceDataDir).isSymbolicLink()) {
      try { fs.unlinkSync(workspaceDataDir); } catch(e) {}
      fs.mkdirSync(workspaceDataDir, { recursive: true });
      // Preserve symlinks to all system data items in REACTROOT/data before overlaying user cache
      if (fs.existsSync(systemDataDir)) {
        for (const sysChild of fs.readdirSync(systemDataDir)) {
          const sysTarget = path.join(systemDataDir, sysChild);
          const wsLink = path.join(workspaceDataDir, sysChild);
          if (!fs.existsSync(wsLink)) {
            try { fs.symlinkSync(sysTarget, wsLink); } catch (e) {}
          }
        }
      }
    }
    const overlayRecursive = (src, dest) => {
      if (fs.existsSync(dest) && fs.lstatSync(dest).isSymbolicLink()) {
        const realTarget = fs.existsSync(dest) ? fs.realpathSync(dest) : null;
        try { fs.unlinkSync(dest); } catch (e) {}
        if (fs.statSync(src).isDirectory() && realTarget && fs.existsSync(realTarget) && fs.statSync(realTarget).isDirectory()) {
          fs.mkdirSync(dest, { recursive: true });
          for (const subItem of fs.readdirSync(realTarget)) {
            const subLink = path.join(dest, subItem);
            if (!fs.existsSync(subLink)) {
              try { fs.symlinkSync(path.join(realTarget, subItem), subLink); } catch (e) {}
            }
          }
        }
      }
      if (fs.statSync(src).isDirectory()) {
        if (!fs.existsSync(dest)) fs.mkdirSync(dest, { recursive: true });
        for (const child of fs.readdirSync(src)) {
          overlayRecursive(path.join(src, child), path.join(dest, child));
        }
      } else {
        if (!fs.existsSync(path.dirname(dest))) fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.copyFileSync(src, dest);
      }
    };
    overlayRecursive(userCacheDataDir, workspaceDataDir);

    // Also link files from cache/data into workspace root (.) so files with MolDirectory="." are found
    for (const child of fs.readdirSync(userCacheDataDir)) {
      const srcChild = path.join(userCacheDataDir, child);
      if (fs.statSync(srcChild).isFile()) {
        const destChild = path.join(workspaceDir, child);
        if (!fs.existsSync(destChild)) {
          try {
            fs.symlinkSync(srcChild, destChild);
          } catch (_) {
            fs.copyFileSync(srcChild, destChild);
          }
        }
      }
    }
  }
}

let signedUrlSupported = true;

/**
 * Generate GCS Signed Download URL (7-day TTL by default)
 */
async function getSignedDownloadUrl(bucketName, gcsPath, expiresInHours = 168) {
  if (!signedUrlSupported) return null;
  try {
    const file = storage.bucket(bucketName).file(gcsPath);
    const [url] = await file.getSignedUrl({
      action: 'read',
      expires: Date.now() + expiresInHours * 60 * 60 * 1000
    });
    return url;
  } catch (err) {
    if (err.message && err.message.includes('client_email')) {
      signedUrlSupported = false;
      console.info(`[Signed URL Info] Local credentials do not include client_email; using authenticated /api/logs/content proxy for GCS downloads.`);
    } else {
      console.warn(`[Signed URL Warning] ${gcsPath}: ${err.message}`);
    }
    return null;
  }
}

/**
 * GCS Storage Directory Taxonomy Resolver
 * Standardized directory structure:
 * gs://<BUCKET>/users/{UID}/data/{category}/{subcategory}/{filename}
 *
 * Categories & Subcategories:
 * - mols/subs (Substructures: .sdf, .mol, .lst)
 * - mols/structures (3D/2D Molecular graphs: .sdf, .mol, .xyz)
 * - thermo/benson (Benson thermo datasets: .dat, .csv, .json, .thm)
 * - thermo/nasa (NASA thermo datasets: .inp, .dat, .txt)
 * - kinetics/mechanisms (Reaction mechanisms: .inp, .mech, .yaml, .rxn)
 * - datasets/general (General tabular datasets)
 */
function getGcsTaxonomyInfo(uid, filename = '', targetDir = '') {
  const cleanDir = targetDir ? targetDir.toLowerCase().replace(/^\/+|\/+$/g, '') : '';
  const nameLower = filename ? filename.toLowerCase() : '';
  const ext = filename ? path.extname(filename).toLowerCase() : '';

  let category = 'datasets';
  let subcategory = 'general';

  if (cleanDir.includes('subs') || nameLower.includes('substructure') || cleanDir.includes('substructure')) {
    category = 'mols';
    subcategory = 'subs';
  } else if (cleanDir.includes('mol') || ext === '.sdf' || ext === '.mol' || ext === '.xyz') {
    category = 'mols';
    subcategory = 'structures';
  } else if (cleanDir.includes('benson') || nameLower.includes('benson')) {
    category = 'thermo';
    subcategory = 'benson';
  } else if (cleanDir.includes('nasa') || nameLower.includes('nasa')) {
    category = 'thermo';
    subcategory = 'nasa';
  } else if (cleanDir.includes('thermo') || ext === '.thm') {
    category = 'thermo';
    subcategory = 'benson';
  } else if (cleanDir.includes('mech') || cleanDir.includes('kinetics') || nameLower.includes('pattern') || ext === '.rxn' || ext === '.mech') {
    category = 'kinetics';
    subcategory = 'mechanisms';
  } else if (cleanDir) {
    const parts = cleanDir.split('/');
    if (parts.length >= 2) {
      category = parts[0];
      subcategory = parts[1];
    } else {
      category = cleanDir;
      subcategory = 'general';
    }
  }

  const categoryPath = `${category}/${subcategory}`;
  const relGcsPath = filename ? `users/${uid}/data/${categoryPath}/${filename}` : `users/${uid}/data/${categoryPath}`;
  const fullGcsUri = `gs://${BUCKET_NAME}/${relGcsPath}`;

  return {
    category,
    subcategory,
    categoryPath,
    relGcsPath,
    fullGcsUri
  };
}

/**
 * Resolves a file link (gs:// URI or http(s):// URL) and caches it in local session disk
 * cache (/tmp/reactcloud/users/{uid}/cache/data/{targetFilename})
 */

async function resolveAndCacheInputFile(uid, fileUrl, customFileName = '', workspaceDir = null) {
  if (!fileUrl || typeof fileUrl !== 'string') return null;

  const userCacheDataDir = path.join('/tmp', 'reactcloud', 'users', uid, 'cache', 'data');
  fs.mkdirSync(userCacheDataDir, { recursive: true });

  let targetFileName = customFileName ? customFileName.trim() : '';
  if (!targetFileName) {
    try {
      const urlObj = new URL(fileUrl.startsWith('gs://') ? `https://dummy/${fileUrl.replace('gs://', '')}` : fileUrl);
      targetFileName = path.basename(urlObj.pathname);
    } catch (e) {
      targetFileName = `file_${Date.now()}`;
    }
  }

  const localFilePath = path.join(userCacheDataDir, targetFileName);
  const taxonomy = getGcsTaxonomyInfo(uid, targetFileName);

  const copyToWorkspace = (srcPath) => {
    if (workspaceDir && fs.existsSync(workspaceDir) && fs.existsSync(srcPath)) {
      const wsDest = path.join(workspaceDir, targetFileName);
      fs.copyFileSync(srcPath, wsDest);
      const wsDataDir = path.join(workspaceDir, 'data');
      fs.mkdirSync(wsDataDir, { recursive: true });
      fs.copyFileSync(srcPath, path.join(wsDataDir, targetFileName));

      if (targetFileName.endsWith('.lst')) {
        const rootBase = targetFileName.replace(/\.lst$/, '');
        const molSrc = path.join(userCacheDataDir, `${rootBase}.mol`);
        const sdfSrc = path.join(userCacheDataDir, `${rootBase}.sdf`);
        if (fs.existsSync(molSrc)) {
          fs.copyFileSync(molSrc, path.join(workspaceDir, `${rootBase}.mol`));
          fs.copyFileSync(molSrc, path.join(wsDataDir, `${rootBase}.mol`));
        }
        if (fs.existsSync(sdfSrc)) {
          fs.copyFileSync(sdfSrc, path.join(workspaceDir, `${rootBase}.sdf`));
          fs.copyFileSync(sdfSrc, path.join(wsDataDir, `${rootBase}.sdf`));
        }
      }
    }
  };

  if (fileUrl.startsWith('gs://')) {
    const rawPath = fileUrl.replace('gs://', '');
    const slashIdx = rawPath.indexOf('/');
    const bucketName = slashIdx > 0 ? rawPath.substring(0, slashIdx) : BUCKET_NAME;
    const objectPath = slashIdx > 0 ? rawPath.substring(slashIdx + 1) : rawPath;

    const file = storage.bucket(bucketName).file(objectPath);
    let metadata = null;
    try {
      const [meta] = await file.getMetadata();
      metadata = meta;
    } catch (metaErr) {
      console.warn(`[GCS Metadata Fetch Warning] ${fileUrl}: ${metaErr.message}`);
    }

    // Check MD5 cache match if local file already exists
    let needDownload = true;
    if (fs.existsSync(localFilePath) && metadata && metadata.md5Hash) {
      const existingBuf = fs.readFileSync(localFilePath);
      const existingMd5 = crypto.createHash('md5').update(existingBuf).digest('base64');
      if (existingMd5 === metadata.md5Hash) {
        console.log(`[File Link Cache Hit] ${targetFileName} matches GCS MD5 (${metadata.md5Hash})`);
        needDownload = false;
      }
    }

    if (needDownload) {
      // Download from GCS
      await file.download({ destination: localFilePath });
      console.log(`[File Link Downloaded] Saved GCS ${fileUrl} -> ${localFilePath}`);
    }

    // Auto-create matching companion files for .lst files
    if (targetFileName.endsWith('.lst')) {
      const rootBase = targetFileName.replace(/\.lst$/, '');
      const molPath = path.join(userCacheDataDir, `${rootBase}.mol`);
      const sdfPath = path.join(userCacheDataDir, `${rootBase}.sdf`);
      if (!fs.existsSync(molPath)) fs.writeFileSync(molPath, `1 ${rootBase}\n`);
      if (!fs.existsSync(sdfPath)) fs.writeFileSync(sdfPath, `${rootBase}\n  -OEChem-\n\n  0  0  0     0  0  0  0  0  0999 V2000\nM  END\n$$$$\n`);
    }

    copyToWorkspace(localFilePath);
    const downloadUrl = await getSignedDownloadUrl(bucketName, objectPath);

    return {
      fileName: targetFileName,
      localFilePath,
      fileSource: 'gcs',
      fileUrl,
      downloadUrl,
      gcsPath: fileUrl,
      category: taxonomy.category,
      subcategory: taxonomy.subcategory,
      categoryPath: taxonomy.categoryPath,
      sizeBytes: fs.statSync(localFilePath).size,
      md5Hash: metadata ? metadata.md5Hash : null
    };
  } else if (fileUrl.startsWith('http://') || fileUrl.startsWith('https://')) {
    const client = fileUrl.startsWith('https://') ? https : http;
    await new Promise((resolve, reject) => {
      client.get(fileUrl, (res) => {
        if (res.statusCode >= 400) {
          return reject(new Error(`Failed to download URL: HTTP status ${res.statusCode}`));
        }
        const fileStream = fs.createWriteStream(localFilePath);
        res.pipe(fileStream);
        fileStream.on('finish', () => {
          fileStream.close();
          resolve();
        });
        fileStream.on('error', (err) => {
          fs.unlink(localFilePath, () => {});
          reject(err);
        });
      }).on('error', (err) => reject(err));
    });

    console.log(`[URL Downloaded] Saved HTTP ${fileUrl} -> ${localFilePath}`);

    // Auto-create matching companion files for .lst files
    if (targetFileName.endsWith('.lst')) {
      const rootBase = targetFileName.replace(/\.lst$/, '');
      const molPath = path.join(userCacheDataDir, `${rootBase}.mol`);
      const sdfPath = path.join(userCacheDataDir, `${rootBase}.sdf`);
      if (!fs.existsSync(molPath)) fs.writeFileSync(molPath, `1 ${rootBase}\n`);
      if (!fs.existsSync(sdfPath)) fs.writeFileSync(sdfPath, `${rootBase}\n  -OEChem-\n\n  0  0  0     0  0  0  0  0  0999 V2000\nM  END\n$$$$\n`);
    }

    copyToWorkspace(localFilePath);

    return {
      fileName: targetFileName,
      localFilePath,
      fileSource: 'url',
      fileUrl,
      downloadUrl: fileUrl,
      gcsPath: taxonomy.fullGcsUri,
      category: taxonomy.category,
      subcategory: taxonomy.subcategory,
      categoryPath: taxonomy.categoryPath,
      sizeBytes: fs.statSync(localFilePath).size
    };
  } else {
    // If local file path or cache reference
    if (fs.existsSync(localFilePath)) {
      copyToWorkspace(localFilePath);
      return {
        fileName: targetFileName,
        localFilePath,
        fileSource: 'cache',
        fileUrl: taxonomy.fullGcsUri,
        category: taxonomy.category,
        subcategory: taxonomy.subcategory,
        sizeBytes: fs.statSync(localFilePath).size
      };
    }
  }

  return null;
}


/**
 * Job Classification & Access Mode Helper
 * Analyzes request payload, input templates, and command strings to determine:
 * - accessMode: 'db-modifying' | 'read-only'
 * - jobCategory: 'format_check' | 'thermo_calc' | 'thermo_store' | 'mechanism_query' | 'mechanism_store' | 'catalog_print' | 'catalog_store' | 'script_runner' | 'read_query' | 'db_mutation'
 * - isReadOnly: boolean
 */
function classifyJob(reqBody = {}, commandText = '', inputFile = '') {
  const combinedText = `${commandText} ${inputFile} ${reqBody.root || ''} ${reqBody.targetItem || ''}`.toLowerCase();
  const isSubmechanismGen = combinedText.includes('generatechainmechanism') ||
                            combinedText.includes('outputgeneratedmechanism') ||
                            Boolean(reqBody.molecule && reqBody.rootName);
  const isCombineMech = combinedText.includes('combinemechanism') || Array.isArray(reqBody.submechanisms);
  
  // 1. Check if explicit print, query, list, or format check
  const isExplicitPrint = !isSubmechanismGen && !isCombineMech && (
                          inputFile.startsWith('Print') || 
                          inputFile.includes('List') || 
                          inputFile.includes('FormatCheck') || 
                          combinedText.includes('print instance') || 
                          combinedText.includes('print') || 
                          combinedText.includes('rxnpatternlist'));

  // 2. Check for write operations
  const hasWriteKeywords = isSubmechanismGen ||
                           isCombineMech ||
                           combinedText.includes('store') ||
                           combinedText.includes('write') ||
                           combinedText.includes('fill') ||
                           combinedText.includes('import') ||
                           combinedText.includes('upload') ||
                           combinedText.includes('delete');

  let isReadOnly = reqBody.isReadOnly !== undefined ? Boolean(reqBody.isReadOnly) : null;
  
  if (isReadOnly === null) {
    if (isExplicitPrint) {
      isReadOnly = true;
    } else {
      isReadOnly = !hasWriteKeywords;
    }
  }

  // 3. Determine Job Category
  let jobCategory = 'read_query';

  if (isSubmechanismGen) {
    jobCategory = 'submechanism_generation';
  } else if (isCombineMech) {
    jobCategory = 'mechanism_combine';
  } else if (inputFile.includes('FormatCheck') || combinedText.includes('.format.out') || combinedText.includes('formatcheck')) {
    jobCategory = 'format_check';
  } else if (inputFile.startsWith('Print') || combinedText.includes('print') || combinedText.includes('print instance')) {
    jobCategory = 'catalog_print';
  } else if (combinedText.includes('thermo') || combinedText.includes('jthermo') || combinedText.includes('.thm')) {
    jobCategory = isReadOnly ? 'thermo_calc' : 'thermo_store';
  } else if (combinedText.includes('mech') || combinedText.includes('submechanism') || combinedText.includes('rxn') || combinedText.includes('reaction')) {
    jobCategory = isReadOnly ? 'mechanism_query' : 'mechanism_store';
  } else if (isReadOnly) {
    jobCategory = (inputFile || commandText) ? 'script_runner' : 'read_query';
  } else {
    jobCategory = (inputFile || commandText) ? 'catalog_store' : 'db_mutation';
  }

  // Strict enforcement: catalog_print, format_check, thermo_calc, mechanism_query are strictly read-only
  if (jobCategory === 'catalog_print' || jobCategory === 'format_check' || jobCategory === 'thermo_calc' || jobCategory === 'mechanism_query') {
    isReadOnly = true;
  }

  const accessMode = isReadOnly ? 'read-only' : 'db-modifying';

  return {
    accessMode,
    jobCategory,
    isReadOnly
  };
}

/**
 * ============================================================================
 * Declarative Task Output Catalog
 * ============================================================================
 * Defines the contract of expected output artifacts and log files produced by
 * each task category. Any workspace file that is NOT part of this contract
 * (such as cached molecule/substructure inputs, symlinked libraries, or
 * pre-existing workspace files) is explicitly filtered out during persistence.
 */
function matchCatalogPattern(filename, pattern) {
  if (!filename || !pattern) return false;
  if (typeof pattern === 'string') {
    if (pattern.includes('*')) {
      const regexStr = '^' + pattern.replace(/\./g, '\\.').replace(/\*/g, '.*') + '$';
      return new RegExp(regexStr, 'i').test(filename);
    }
    return filename.toLowerCase() === pattern.toLowerCase();
  }
  if (pattern instanceof RegExp) {
    return pattern.test(filename);
  }
  return false;
}

function normalizeTaxonomyToken(val, fallback = 'General') {
  if (val === undefined || val === null) return fallback;
  const cleaned = String(val).trim();
  return cleaned.length > 0 ? cleaned : fallback;
}

function inferEntityType(ctx = {}) {
  const text = `${ctx.inputFile || ''} ${ctx.commandText || ''} ${ctx.root || ''} ${ctx.targetItem || ''} ${(ctx.files || []).map(f => f.filename || '').join(' ')}`.toLowerCase();
  if (text.includes('substructure') || text.includes('subs') || text.includes('readsubs')) return 'Substructures';
  if (text.includes('rxnpat') || text.includes('reactionpattern') || text.includes('rxnpattern') || text.includes('pat')) return 'ReactionPatterns';
  if (text.includes('reaction') || text.includes('rxn')) return 'Reactions';
  if (text.includes('benson') || text.includes('thermo') || text.includes('.thm')) return 'Thermodynamics';
  if (text.includes('mech') || text.includes('pathway') || text.includes('.lsr')) return 'Mechanisms';
  if (text.includes('mol') || text.includes('.sdf')) return 'Molecules';
  return 'General';
}

function inferThermoType(ctx = {}) {
  const text = `${ctx.inputFile || ''} ${ctx.commandText || ''} ${ctx.root || ''} ${ctx.targetItem || ''}`.toLowerCase();
  if (text.includes('benson')) return 'Benson';
  if (text.includes('nasa') || text.includes('chemkin') || text.includes('.thm')) return 'NASA';
  return 'General';
}

function inferTargetName(ctx = {}, fallback = 'default') {
  if (ctx.targetName) return normalizeTaxonomyToken(ctx.targetName, fallback);
  if (ctx.targetItem) return normalizeTaxonomyToken(ctx.targetItem, fallback);
  if (ctx.rootName) return normalizeTaxonomyToken(ctx.rootName, fallback);
  if (ctx.mechName) return normalizeTaxonomyToken(ctx.mechName, fallback);
  if (ctx.inputFile) return normalizeTaxonomyToken(String(ctx.inputFile).replace(/\.[^.]+$/, ''), fallback);
  if (ctx.root && ctx.root !== 'ROOT' && ctx.root !== 'api') return normalizeTaxonomyToken(ctx.root, fallback);
  if (Array.isArray(ctx.files)) {
    const nonLog = ctx.files.find(f =>
      f && f.filename &&
      f.filename !== 'execution.log' &&
      f.filename !== 'run.inp' &&
      !f.filename.endsWith('.api.inp')
    );
    if (nonLog) {
      return normalizeTaxonomyToken(String(nonLog.filename).replace(/\.(Format\.out|out|ans|mech|sdf|thm|corrs|lsr)$/i, ''), fallback);
    }
  }
  return fallback;
}

const TASK_OUTPUT_CATALOG = {
  submechanism_generation: {
    label: 'Submechanism Generation',
    defaultAccessMode: 'db-modifying',
    subCategoryField: 'molecule',
    targetField: 'rootName',
    signatureFormat: 'submechanism_generation::<molecule>::<rootName>',
    extractTaxonomy: (ctx) => {
      const subCategory = normalizeTaxonomyToken(ctx.molecule, 'Unknown Molecule');
      const targetName = normalizeTaxonomyToken(ctx.rootName || ctx.mechName, 'Unknown Pathway');
      return {
        subCategory,
        targetName,
        jobSignature: `submechanism_generation::${subCategory}::${targetName}`
      };
    },
    getArtifactPatterns: (meta) => {
      const patterns = [];
      if (meta?.mechName) {
        patterns.push(
          `${meta.mechName}.mech`,
          `${meta.mechName}.sdf`,
          `${meta.mechName}.thm`,
          `${meta.mechName}.corrs`,
          `${meta.mechName}_artifacts.zip`
        );
      }
      if (meta?.rootName) {
        const baseRoot = String(meta.rootName).replace(/\.lsr$/i, '');
        patterns.push(`${baseRoot}.lsr`);
      }
      patterns.push('read.lsr', '*.mech', '*.thm', '*.corrs');
      return patterns;
    },
    getLogPatterns: () => ['execution.log', '*.api.inp', 'run.inp']
  },

  mechanism_combine: {
    label: 'Combine Submechanisms',
    defaultAccessMode: 'db-modifying',
    subCategoryField: 'mechName',
    targetField: 'rootName',
    signatureFormat: 'mechanism_combine::<mechName>',
    extractTaxonomy: (ctx) => {
      const subCategory = normalizeTaxonomyToken(ctx.mechName, 'Combined Mechanism');
      const targetName = normalizeTaxonomyToken(ctx.rootName || ctx.mechName, 'combine');
      return {
        subCategory,
        targetName,
        jobSignature: `mechanism_combine::${subCategory}`
      };
    },
    getArtifactPatterns: (meta) => {
      const patterns = [];
      if (meta?.mechName) {
        patterns.push(
          `${meta.mechName}.mech`,
          `${meta.mechName}.sdf`,
          `${meta.mechName}.thm`,
          `${meta.mechName}.corrs`,
          `${meta.mechName}_artifacts.zip`
        );
      }
      patterns.push('*.mech', '*.thm', '*.corrs');
      return patterns;
    },
    getLogPatterns: () => ['execution.log', 'combine.api.inp', '*.api.inp', 'run.inp']
  },

  format_check: {
    label: 'Catalog Format Check',
    defaultAccessMode: 'read-only',
    subCategoryField: 'entityType',
    targetField: 'targetName / inputFile',
    signatureFormat: 'format_check::<entityType>::<targetName>',
    extractTaxonomy: (ctx) => {
      const subCategory = inferEntityType(ctx);
      const targetName = inferTargetName(ctx, 'format_check');
      return {
        subCategory,
        targetName,
        jobSignature: `format_check::${subCategory}::${targetName}`
      };
    },
    getArtifactPatterns: () => ['*.Format.out'],
    getLogPatterns: () => ['execution.log', 'run.inp']
  },

  catalog_print: {
    label: 'Catalog Print / Query',
    defaultAccessMode: 'read-only',
    subCategoryField: 'entityType',
    targetField: 'targetName / List All',
    signatureFormat: 'catalog_print::<entityType>::<targetName>',
    extractTaxonomy: (ctx) => {
      const subCategory = inferEntityType(ctx);
      const targetName = inferTargetName(ctx, 'List All');
      return {
        subCategory,
        targetName,
        jobSignature: `catalog_print::${subCategory}::${targetName}`
      };
    },
    getArtifactPatterns: () => ['*.ans', '*.out'],
    getLogPatterns: () => ['execution.log', 'run.inp']
  },

  thermo_calc: {
    label: 'Thermodynamics Calculation',
    defaultAccessMode: 'read-only',
    subCategoryField: 'thermoType',
    targetField: 'targetName',
    signatureFormat: 'thermo_calc::<thermoType>::<targetName>',
    extractTaxonomy: (ctx) => {
      const subCategory = inferThermoType(ctx);
      const targetName = inferTargetName(ctx, 'thermo_calc');
      return {
        subCategory,
        targetName,
        jobSignature: `thermo_calc::${subCategory}::${targetName}`
      };
    },
    getArtifactPatterns: () => ['*.thm', '*.ans', '*.out'],
    getLogPatterns: () => ['execution.log', 'run.inp']
  },

  thermo_store: {
    label: 'Thermodynamics Storage',
    defaultAccessMode: 'db-modifying',
    subCategoryField: 'thermoType',
    targetField: 'targetName',
    signatureFormat: 'thermo_store::<thermoType>::<targetName>',
    extractTaxonomy: (ctx) => {
      const subCategory = inferThermoType(ctx);
      const targetName = inferTargetName(ctx, 'thermo_store');
      return {
        subCategory,
        targetName,
        jobSignature: `thermo_store::${subCategory}::${targetName}`
      };
    },
    getArtifactPatterns: () => ['*.thm', '*.ans', '*.out'],
    getLogPatterns: () => ['execution.log', 'run.inp']
  },

  mechanism_query: {
    label: 'Mechanism Query',
    defaultAccessMode: 'read-only',
    subCategoryField: 'entityType / mechName',
    targetField: 'targetName',
    signatureFormat: 'mechanism_query::<targetName>',
    extractTaxonomy: (ctx) => {
      const subCategory = normalizeTaxonomyToken(ctx.mechName || ctx.molecule, 'Mechanisms');
      const targetName = inferTargetName(ctx, 'query');
      return {
        subCategory,
        targetName,
        jobSignature: `mechanism_query::${targetName}`
      };
    },
    getArtifactPatterns: () => ['*.mech', '*.ans', '*.out'],
    getLogPatterns: () => ['execution.log', 'run.inp']
  },

  mechanism_store: {
    label: 'Mechanism Storage',
    defaultAccessMode: 'db-modifying',
    subCategoryField: 'entityType / mechName',
    targetField: 'targetName',
    signatureFormat: 'mechanism_store::<targetName>',
    extractTaxonomy: (ctx) => {
      const subCategory = normalizeTaxonomyToken(ctx.mechName || ctx.molecule, 'Mechanisms');
      const targetName = inferTargetName(ctx, 'store');
      return {
        subCategory,
        targetName,
        jobSignature: `mechanism_store::${targetName}`
      };
    },
    getArtifactPatterns: () => ['*.mech', '*.sdf', '*.thm', '*.corrs', '*.ans', '*.out'],
    getLogPatterns: () => ['execution.log', 'run.inp']
  },

  script_runner: {
    label: 'Generic Script Runner',
    defaultAccessMode: 'read-only',
    subCategoryField: 'inputFile',
    targetField: 'root',
    signatureFormat: 'script_runner::<inputFile>::<root>',
    extractTaxonomy: (ctx) => {
      const subCategory = normalizeTaxonomyToken(ctx.inputFile, 'Ad-hoc Script');
      const targetName = inferTargetName(ctx, 'run');
      return {
        subCategory,
        targetName,
        jobSignature: `script_runner::${subCategory}::${targetName}`
      };
    },
    getArtifactPatterns: () => ['*.Format.out', '*.ans', '*.out', '*.dat'],
    getLogPatterns: () => ['execution.log', 'run.inp']
  },

  catalog_store: {
    label: 'Catalog Storage',
    defaultAccessMode: 'db-modifying',
    subCategoryField: 'entityType',
    targetField: 'targetName / inputFile',
    signatureFormat: 'catalog_store::<entityType>::<targetName>',
    extractTaxonomy: (ctx) => {
      const subCategory = inferEntityType(ctx);
      const targetName = inferTargetName(ctx, 'store');
      return {
        subCategory,
        targetName,
        jobSignature: `catalog_store::${subCategory}::${targetName}`
      };
    },
    getArtifactPatterns: () => ['*.ans', '*.out', '*.Format.out'],
    getLogPatterns: () => ['execution.log', 'run.inp']
  },

  db_mutation: {
    label: 'Database Mutation',
    defaultAccessMode: 'db-modifying',
    subCategoryField: 'entityType',
    targetField: 'targetName',
    signatureFormat: 'db_mutation::<entityType>::<targetName>',
    extractTaxonomy: (ctx) => {
      const subCategory = inferEntityType(ctx);
      const targetName = inferTargetName(ctx, 'mutation');
      return {
        subCategory,
        targetName,
        jobSignature: `db_mutation::${subCategory}::${targetName}`
      };
    },
    getArtifactPatterns: () => ['*.ans', '*.out', '*.Format.out'],
    getLogPatterns: () => ['execution.log', 'run.inp']
  },

  read_query: {
    label: 'Database Read Query',
    defaultAccessMode: 'read-only',
    subCategoryField: 'entityType',
    targetField: 'targetName',
    signatureFormat: 'read_query::<entityType>::<targetName>',
    extractTaxonomy: (ctx) => {
      const subCategory = inferEntityType(ctx);
      const targetName = inferTargetName(ctx, 'query');
      return {
        subCategory,
        targetName,
        jobSignature: `read_query::${subCategory}::${targetName}`
      };
    },
    getArtifactPatterns: () => ['*.ans', '*.out'],
    getLogPatterns: () => ['execution.log', 'run.inp']
  },

  analysis_setup: {
    label: 'AnalysisSuite Setup Pipeline',
    defaultAccessMode: 'db-modifying',
    subCategoryField: 'templateName',
    targetField: 'stepName',
    signatureFormat: 'analysis_setup::<templateName>::<stepName>',
    extractTaxonomy: (ctx) => {
      const subCategory = normalizeTaxonomyToken(ctx.templateName || ctx.saveRoot, 'StandardSetup');
      const targetName = normalizeTaxonomyToken(ctx.stepName || ctx.operationLabel, 'full-setup');
      return {
        subCategory,
        targetName,
        jobSignature: `analysis_setup::${subCategory}::${targetName}`
      };
    },
    getArtifactPatterns: () => ['*.save', '*.out'],
    getLogPatterns: () => ['execution.log', '*.prg']
  },

  analysis_run_prg: {
    label: 'AnalysisSuite Program Run',
    defaultAccessMode: 'db-modifying',
    subCategoryField: 'projectName',
    targetField: 'operationLabel',
    signatureFormat: 'analysis_run_prg::<projectName>::<operationLabel>',
    extractTaxonomy: (ctx) => {
      const subCategory = normalizeTaxonomyToken(ctx.projectName || ctx.projectId, 'Project');
      const targetName = normalizeTaxonomyToken(ctx.operationLabel || ctx.mode, 'run');
      return {
        subCategory,
        targetName,
        jobSignature: `analysis_run_prg::${subCategory}::${targetName}`
      };
    },
    getArtifactPatterns: () => ['*.save', '*.out'],
    getLogPatterns: () => ['execution.log', 'run.prg', '*.inp']
  },

  analysis_transfer_react: {
    label: 'Transfer to AnalysisSuite',
    defaultAccessMode: 'db-modifying',
    subCategoryField: 'objectType',
    targetField: 'targetName',
    signatureFormat: 'analysis_transfer_react::<objectType>::<targetName>',
    extractTaxonomy: (ctx) => {
      const subCategory = normalizeTaxonomyToken(ctx.objectType, 'Mechanisms');
      const targetName = normalizeTaxonomyToken(ctx.targetName || ctx.rootName || ctx.projectName, 'transfer');
      return {
        subCategory,
        targetName,
        jobSignature: `analysis_transfer_react::${subCategory}::${targetName}`
      };
    },
    getArtifactPatterns: () => ['*.sdf', '*.thm', '*.mech', '*.rxn', '*.inp'],
    getLogPatterns: () => ['execution.log', 'transfer.prg']
  },

  default: {
    label: 'General Task',
    defaultAccessMode: 'read-only',
    subCategoryField: 'entityType',
    targetField: 'targetName',
    signatureFormat: 'default::<targetName>',
    extractTaxonomy: (ctx) => {
      const subCategory = inferEntityType(ctx);
      const targetName = inferTargetName(ctx, 'task');
      return {
        subCategory,
        targetName,
        jobSignature: `default::${targetName}`
      };
    },
    getArtifactPatterns: () => ['*.Format.out', '*.ans', '*.out'],
    getLogPatterns: () => ['execution.log', 'run.inp', '*.api.inp']
  }
};

function getTaskCatalogEntry(jobCategory) {
  return TASK_OUTPUT_CATALOG[jobCategory] || TASK_OUTPUT_CATALOG.default;
}

function resolveJobTaxonomy(jobCategory, ctx = {}) {
  const entry = getTaskCatalogEntry(jobCategory);
  const extracted = typeof entry.extractTaxonomy === 'function'
    ? entry.extractTaxonomy(ctx)
    : { subCategory: 'General', targetName: 'task', jobSignature: `${jobCategory || 'default'}::task` };
  return {
    catalogLabel: entry.label,
    subCategory: ctx.subCategory || extracted.subCategory,
    targetName: ctx.targetName || extracted.targetName,
    jobSignature: ctx.jobSignature || extracted.jobSignature
  };
}

/**
 * Parallel Persistence Sync with Deep GCS Directory Partitioning
 * Uploads execution logs and output artifacts to GCS under structured path:
 * users/<uid>/logs/<access-mode>/<YYYY>/<MM>/<DD>/<job-category>/<job-id>/
 * Filenames are formatted as: <YYYYMMDD>_<HHMMSS>_<jobCategory>_<jobId>_<file>
 */
async function persistUserWorkspace(
  uid,
  sessionId,
  workspaceDir,
  jobId,
  classificationInput = true,
  inputFileManifest = [],
  mechanismMetadata = null,
  initialWorkspaceFiles = null
) {
  const bucket = storage.bucket(BUCKET_NAME);
  const activeSessionId = sessionId || 'default_session';

  const classification = (typeof classificationInput === 'object' && classificationInput !== null)
    ? classificationInput
    : {
        accessMode: classificationInput === false ? 'db-modifying' : 'read-only',
        jobCategory: classificationInput === false ? 'db_mutation' : 'read_query',
        isReadOnly: classificationInput !== false
      };

  const { accessMode, jobCategory, isReadOnly } = classification;
  const jobStatus = classification.status || (mechanismMetadata?.exitCode !== undefined && mechanismMetadata.exitCode !== 0 ? 'FAILED' : 'SUCCESS');

  // Compute UTC Date and Timestamp tokens
  const now = new Date();
  const year = now.getUTCFullYear();
  const month = String(now.getUTCMonth() + 1).padStart(2, '0');
  const day = String(now.getUTCDate()).padStart(2, '0');
  const datePath = `${year}/${month}/${day}`;

  const pad = (n) => String(n).padStart(2, '0');
  const timeStr = `${year}${month}${day}_${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}`;

  // Structured GCS Prefix according to approved design:
  // gs://<BUCKET_NAME>/users/<uid>/logs/<access-mode>/<YYYY>/<MM>/<DD>/<job-category>/<job-id>/
  const gcsPrefix = `users/${uid}/logs/${accessMode}/${datePath}/${jobCategory}/${jobId}`;

  // Resolve task catalog specification for this jobCategory
  const catalogEntry = getTaskCatalogEntry(jobCategory);
  const expectedArtifactPatterns = catalogEntry.getArtifactPatterns(mechanismMetadata);
  const expectedLogPatterns = catalogEntry.getLogPatterns(mechanismMetadata);

  const fileManifest = [];

  // Place primary mechanism files (from users/{uid}/mechanisms/{mechName}/) first if provided
  const hasMechanismFiles = Boolean(mechanismMetadata?.files && Array.isArray(mechanismMetadata.files) && mechanismMetadata.files.length > 0);
  if (hasMechanismFiles) {
    for (const mf of mechanismMetadata.files) {
      fileManifest.push({
        ...mf,
        downloadUrl: mf.downloadUrl || (mf.gcsPath ? buildLogContentUrl(mf.gcsPath) : undefined)
      });
    }
  }

  // Identify candidate output files in workspaceDir matching the Task Output Catalog
  const systemItems = new Set(['elements.xml', 'command', 'data', 'basis', 'ffield']);
  const userCacheDataDir = path.join('/tmp', 'reactcloud', 'users', uid, 'cache', 'data');
  const cachedDataFiles = fs.existsSync(userCacheDataDir) ? new Set(fs.readdirSync(userCacheDataDir)) : new Set();
  const preExistingFiles = initialWorkspaceFiles instanceof Set ? initialWorkspaceFiles : new Set();

  const allWorkspaceFiles = fs.readdirSync(workspaceDir);
  const candidateFiles = allWorkspaceFiles.filter(file => {
    if (systemItems.has(file)) return false;

    const filePath = path.join(workspaceDir, file);
    if (!fs.existsSync(filePath)) return false;

    // Never collect symlinks (system assets, cached inputs linked into workspace)
    try {
      if (fs.lstatSync(filePath).isSymbolicLink()) return false;
    } catch (_) { return false; }

    try {
      if (!fs.statSync(filePath).isFile()) return false;
    } catch (_) { return false; }

    const isLogPatternMatch = expectedLogPatterns.some(pat => matchCatalogPattern(file, pat));
    const isArtifactPatternMatch = expectedArtifactPatterns.some(pat => matchCatalogPattern(file, pat));

    // If file was already present before chemdb ran:
    // Only accept it if it is an execution log or input script (e.g. run.inp, *.api.inp)
    if (preExistingFiles.has(file) && !isLogPatternMatch) {
      return false;
    }

    // If file matches a persistent cached data file and is not a catalog artifact:
    if (cachedDataFiles.has(file) && !isArtifactPatternMatch && !isLogPatternMatch) {
      return false;
    }

    // When primary mechanism files are already provided, strictly ONLY collect logs/scripts
    if (hasMechanismFiles) {
      if (!isLogPatternMatch) return false;
      // Skip if execution.log was already provided in mechanismMetadata.files
      if (fileManifest.some(existing => existing.filename === file)) return false;
      return true;
    }

    // Must match either artifact or log pattern defined in the task catalog
    return isArtifactPatternMatch || isLogPatternMatch;
  });

  await Promise.all(candidateFiles.map(async (file) => {
    const filePath = path.join(workspaceDir, file);
    try {
      const isLog = expectedLogPatterns.some(pat => matchCatalogPattern(file, pat));
      let gcsTargetFilename = '';
      if (isLog) {
        gcsTargetFilename = `${timeStr}_${jobCategory}_${jobId}_${file}`;
      } else {
        gcsTargetFilename = `${timeStr}_${file}`;
      }

      const gcsPath = isLog ? `${gcsPrefix}/${gcsTargetFilename}` : `${gcsPrefix}/artifacts/${gcsTargetFilename}`;

      await bucket.upload(filePath, { destination: gcsPath });
      const downloadUrl = (await getSignedDownloadUrl(BUCKET_NAME, gcsPath)) ||
        buildLogContentUrl(`gs://${BUCKET_NAME}/${gcsPath}`);

      if (!fileManifest.some(existing => existing.filename === file)) {
        let fileType = 'artifact';
        if (file.endsWith('.Format.out')) fileType = 'format_check_report';
        else if (file.endsWith('.log')) fileType = 'log';
        else if (file === 'run.inp' || file.endsWith('.inp')) fileType = 'script';
        else if (file.endsWith('.mech')) fileType = 'mech';
        else if (file.endsWith('.sdf')) fileType = 'sdf';
        else if (file.endsWith('.thm')) fileType = 'thm';
        else if (file.endsWith('.corrs')) fileType = 'corrs';
        else if (file.endsWith('.ans') || file.endsWith('.out')) fileType = 'detail_output';

        fileManifest.push({
          filename: file,
          gcsFilename: gcsTargetFilename,
          fileType,
          sizeBytes: fs.statSync(filePath).size,
          gcsPath: `gs://${BUCKET_NAME}/${gcsPath}`,
          downloadUrl
        });
      }
    } catch (err) {
      console.warn(`[GCS Artifact Upload Error] ${file}: ${err.message}`);
    }
  }));

  // Record Firestore Job Document
  const execLogFile = fileManifest.find(f => f.filename === 'execution.log');
  const artifactPaths = fileManifest.map(f => f.gcsPath);
  const totalSizeBytes = fileManifest.reduce((acc, f) => acc + (f.sizeBytes || 0), 0);

  // Mirrored subcollection doc path: users/{uid}/logs/{accessMode}/years/{year}/months/{month}/days/{day}/categories/{jobCategory}/jobs/{jobId}
  const mirroredDocPath = `users/${uid}/logs/${accessMode}/years/${year}/months/${month}/days/${day}/categories/${jobCategory}/jobs/${jobId}`;

  const taxonomy = resolveJobTaxonomy(jobCategory, {
    ...(mechanismMetadata || {}),
    files: fileManifest
  });

  try {
    const jobData = {
      jobId,
      sessionId: activeSessionId,
      userId: uid,
      userEmail: reqUserEmail(uid),
      timestamp: now.toISOString(),
      datePartition: datePath,
      year: String(year),
      month: String(month),
      day: String(day),
      accessMode,
      jobCategory,
      taskCatalog: jobCategory,
      catalogLabel: taxonomy.catalogLabel,
      subCategory: taxonomy.subCategory,
      targetName: taxonomy.targetName,
      jobSignature: taxonomy.jobSignature,
      expectedArtifactPatterns,
      isReadOnly,
      gcsPrefix: `gs://${BUCKET_NAME}/${gcsPrefix}`,
      rawGcsPrefix: gcsPrefix,
      docPath: mirroredDocPath,
      totalSizeBytes,
      status: jobStatus,
      inputFiles: Array.isArray(inputFileManifest) ? inputFileManifest : [],
      executionLog: execLogFile || null,
      files: fileManifest,
      artifacts: artifactPaths,
      ...(mechanismMetadata ? {
        ...(mechanismMetadata.mechName ? { mechName: mechanismMetadata.mechName } : {}),
        ...(mechanismMetadata.molecule ? { molecule: mechanismMetadata.molecule } : {}),
        ...(mechanismMetadata.rootName ? { rootName: mechanismMetadata.rootName } : {}),
        ...(mechanismMetadata.inputFile ? { inputFile: mechanismMetadata.inputFile } : {}),
        ...(mechanismMetadata.root ? { root: mechanismMetadata.root } : {}),
        ...(mechanismMetadata.targetItem ? { targetItem: mechanismMetadata.targetItem } : {}),
        ...(mechanismMetadata.storageDirectory ? { mechanism: mechanismMetadata } : {})
      } : {})
    };


    // 1. Mirrored Subcollection Doc (Primary for GCS-tree browsing & collection group queries)
    const mirroredJobDoc = firestore.doc(mirroredDocPath);
    await mirroredJobDoc.set(jobData, { merge: true });

    // 2. Flat User Job Doc (Secondary lookup)
    const userJobDoc = firestore.collection('users').doc(uid).collection('jobs').doc(jobId);
    await userJobDoc.set(jobData, { merge: true });

    // 3. Session Job Doc
    const sessionJobDoc = firestore.collection('users').doc(uid).collection('sessions').doc(activeSessionId).collection('jobs').doc(jobId);
    await sessionJobDoc.set(jobData, { merge: true }).catch(() => {});

    // 4. Track storage usage and check quota threshold
    if (totalSizeBytes > 0) {
      await recordUserStorageDelta(uid, reqUserEmail(uid), totalSizeBytes);
    }
  } catch (err) {
    console.warn(`[Firestore Job Doc Error] ${err.message}`);
  }

  return fileManifest;
}

// Helper to resolve user email from profile cache without hardcoding
function reqUserEmail(uid) {
  const cached = userProfileCache.get(uid)?.profile;
  if (cached && cached.email) return cached.email;
  return `${uid}@reactcloud.org`;
}

/**
 * Cleanup Ephemeral Workspace
 */
function cleanupWorkspace(workspaceDir) {
  try {
    fs.rmSync(workspaceDir, { recursive: true, force: true });
    console.log(`[Teardown] Purged ephemeral workspace: ${workspaceDir}`);
  } catch (err) {
    console.warn(`[Teardown Warning] Failed to clean ${workspaceDir}: ${err.message}`);
  }
}

// Root API Overview and Status Page (only when frontend SPA bundle is not mounted at /)
app.get('/', (req, res, next) => {
  if (HAS_FRONTEND_BUNDLE) {
    return res.sendFile(path.join(FRONTEND_PUBLIC_DIR, 'index.html'));
  }
  res.setHeader('Content-Type', 'text/html');
  res.send(`
    <!DOCTYPE html>
    <html>
      <head>
        <title>REACTCLOUD API Service</title>
        <style>
          body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #0f172a; color: #f8fafc; padding: 40px; }
          .container { max-width: 650px; margin: 0 auto; background: #1e293b; padding: 32px; border-radius: 12px; box-shadow: 0 10px 25px rgba(0,0,0,0.3); }
          h1 { color: #38bdf8; font-size: 1.8rem; margin-top: 0; }
          .badge { display: inline-block; background: #22c55e; color: #000; font-weight: bold; padding: 4px 10px; border-radius: 20px; font-size: 0.85rem; }
          code { background: #0f172a; padding: 3px 8px; border-radius: 4px; color: #38bdf8; }
          ul { line-height: 1.8; }
          a { color: #38bdf8; text-decoration: none; }
        </style>
      </head>
      <body>
        <div class="container">
          <h1>REACTCLOUD Orchestrator API <span class="badge">ONLINE</span></h1>
          <p>Cloud-native Chemistry Engine & Session Manager for REACTInterface.</p>
          <ul>
            <li><strong>Project:</strong> <code>${PROJECT_ID}</code></li>
            <li><strong>Storage Bucket:</strong> <code>${BUCKET_NAME}</code></li>
            <li><strong>Health Endpoint:</strong> <a href="/api/health"><code>GET /api/health</code></a></li>
            <li><strong>Input Runner:</strong> <code>POST /api/run-input</code></li>
            <li><strong>Command Stream Runner:</strong> <code>POST /api/run-commands</code></li>
          </ul>
        </div>
      </body>
    </html>
  `);
});

// Quiet handle favicon.ico request if frontend bundle is absent
app.get('/favicon.ico', (req, res, next) => {
  if (HAS_FRONTEND_BUNDLE && fs.existsSync(path.join(FRONTEND_PUBLIC_DIR, 'favicon.ico'))) {
    return res.sendFile(path.join(FRONTEND_PUBLIC_DIR, 'favicon.ico'));
  }
  return res.status(204).end();
});

// REST Endpoints
const handleHealthCheck = (req, res) => {
  res.json({
    status: 'UP',
    backend: 'REACTCLOUD Orchestrator',
    project: PROJECT_ID,
    components: {
      chemdb: fs.existsSync(CHEMDB_BIN),
      orchestrator: true,
      frontend: HAS_FRONTEND_BUNDLE,
      ketcher: HAS_KETCHER_BUNDLE
    },
    timestamp: new Date().toISOString()
  });
};
app.get('/api/health', handleHealthCheck);
app.get('/health', handleHealthCheck);

// ============================================================================
// Authentication Session & Admin User / Quota Management Endpoints
// ============================================================================

/**
 * GET /api/auth/me & POST /api/auth/session
 * Returns the authenticated user's verified profile, role, authorization status,
 * storage usage, active security flags, and system/personal data scopes.
 */
const handleAuthSession = async (req, res) => {
  try {
    const config = await getSecurityConfig();
    const rateWindow = userRateWindows.get(req.user.uid);
    return res.json({
      authenticated: true,
      user: {
        uid: req.user.uid,
        email: req.user.email,
        displayName: req.user.displayName || req.user.name,
        photoURL: req.user.photoURL || null,
        providerId: req.user.providerId || 'firebase',
        emailVerified: Boolean(req.user.emailVerified),
        role: req.user.role || 'researcher',
        tier: req.user.tier || (req.user.isAdmin ? 'admin' : 'free'),
        isAdmin: Boolean(req.user.isAdmin),
        authorized: Boolean(req.user.authorized),
        blocked: Boolean(req.user.blocked),
        affiliation: req.user.affiliation || '',
        purpose: req.user.purpose || '',
        allocationRequest: req.user.allocationRequest || null,
        effectiveQuota: usageMetering.resolveEffectiveQuota(req.user),
        storageUsedBytes: Number(req.user.storageUsedBytes || 0),
        securityFlags: Array.isArray(req.user.securityFlags) ? req.user.securityFlags : [],
        callsLastMinute: rateWindow ? rateWindow.apiTimestamps.length : 0,
        jobsLastMinute: rateWindow ? rateWindow.jobTimestamps.length : 0
      },
      dataScopes: {
        personalUid: req.user.uid,
        canWriteSystem: Boolean(req.user.isAdmin)
      },
      securityThresholds: {
        maxCallsPerMinute: config.maxCallsPerMinute,
        maxJobsPerMinute: config.maxJobsPerMinute,
        maxStorageMB: config.maxStorageMB
      }
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};

app.get('/api/auth/me', authenticateUser, handleAuthSession);
app.post('/api/auth/session', authenticateUser, handleAuthSession);

/**
 * GET /api/admin/users
 * Lists all registered users from Firebase Auth + Firestore `users/{uid}` along with
 * real-time rate-limit metrics, storage usage, and security flags.
 */
app.get('/api/admin/users', authenticateUser, requireAdmin, async (req, res) => {
  try {
    const usersMap = new Map();
    const now = Date.now();
    const oneMinAgo = now - 60 * 1000;

    if (firebaseInitialized) {
      try {
        const listResult = await admin.auth().listUsers(500);
        for (const u of listResult.users) {
          const claims = u.customClaims || {};
          usersMap.set(u.uid, {
            uid: u.uid,
            email: u.email || '',
            displayName: u.displayName || u.email || u.uid,
            photoURL: u.photoURL || null,
            emailVerified: Boolean(u.emailVerified),
            providers: (u.providerData || []).map(p => p.providerId),
            role: claims.role || (claims.admin ? 'admin' : 'researcher'),
            authorized: claims.authorized !== false && !claims.blocked && !u.disabled,
            blocked: Boolean(claims.blocked || u.disabled),
            storageUsedBytes: 0,
            securityFlags: [],
            createdAt: u.metadata?.creationTime || null,
            lastLoginAt: u.metadata?.lastSignInTime || null
          });
        }
      } catch (e) {
        console.warn(`[Admin Users List Firebase Auth Warning] ${e.message}`);
      }
    }

    const snap = await firestore.collection('users').get();
    for (const doc of snap.docs) {
      const d = doc.data() || {};
      const existing = usersMap.get(doc.id) || {
        uid: doc.id,
        email: d.email || `${doc.id}@reactcloud.org`,
        displayName: d.displayName || doc.id,
        providers: d.providerId ? [d.providerId] : []
      };

      const rateWin = userRateWindows.get(doc.id);
      const callsLastMin = rateWin ? rateWin.apiTimestamps.filter(t => t > oneMinAgo).length : 0;
      const jobsLastMin = rateWin ? rateWin.jobTimestamps.filter(t => t > oneMinAgo).length : 0;

      usersMap.set(doc.id, {
        ...existing,
        email: d.email || existing.email,
        displayName: d.displayName || existing.displayName,
        role: d.role || existing.role || 'researcher',
        tier: (d.role === 'admin' || existing.role === 'admin') ? 'admin' : usageMetering.normalizeTier(d.tier || 'free', false),
        affiliation: d.affiliation || d.allocationRequest?.affiliation || '',
        purpose: d.purpose || d.allocationRequest?.purpose || '',
        contractNotes: d.contractNotes || '',
        contractExpiresAt: d.contractExpiresAt || null,
        allocationRequest: d.allocationRequest || null,
        authorized: d.blocked ? false : (d.authorized !== undefined ? Boolean(d.authorized) : (existing.authorized ?? true)),
        blocked: d.blocked !== undefined ? Boolean(d.blocked) : Boolean(existing.blocked),
        storageUsedBytes: Number(d.storageUsedBytes ?? existing.storageUsedBytes ?? 0),
        securityFlags: Array.isArray(d.securityFlags) ? d.securityFlags : [],
        customQuota: d.customQuota || null,
        callsLastMinute: callsLastMin,
        jobsLastMinute: jobsLastMin,
        totalSessionCalls: rateWin ? rateWin.totalCalls : 0,
        createdAt: d.createdAt || existing.createdAt || null,
        lastLoginAt: d.lastLoginAt || existing.lastLoginAt || null
      });
    }

    // Attach monthly/daily compute usage, peak RAM, and effective quota for every user
    const allUsersList = Array.from(usersMap.values());
    await Promise.all(allUsersList.map(async (userObj) => {
      const rateWin = userRateWindows.get(userObj.uid);
      if (rateWin) {
        userObj.callsLastMinute = rateWin.apiTimestamps.filter(t => t > oneMinAgo).length;
        userObj.jobsLastMinute = rateWin.jobTimestamps.filter(t => t > oneMinAgo).length;
        userObj.totalSessionCalls = rateWin.totalCalls;
      }
      userObj.tier = userObj.role === 'admin' ? 'admin' : usageMetering.normalizeTier(userObj.tier || 'free', false);
      userObj.effectiveQuota = usageMetering.resolveEffectiveQuota(userObj);
      try {
        const usage = await usageMetering.getUserUsageSnapshot(userObj.uid);
        userObj.usageMonthly = usage.monthly;
        userObj.usageDaily = usage.daily;
      } catch (_) {
        userObj.usageMonthly = { totalWallSec: 0, totalCpuSec: 0, jobCount: 0, peakMemoryMB: 0 };
        userObj.usageDaily = { totalWallSec: 0, totalCpuSec: 0, jobCount: 0, peakMemoryMB: 0 };
      }
    }));

    const users = allUsersList.sort((a, b) => {
      const aPending = a.allocationRequest?.status === 'pending' ? 1 : 0;
      const bPending = b.allocationRequest?.status === 'pending' ? 1 : 0;
      if (aPending !== bPending) return bPending - aPending;
      // Sort flagged users next, then admins, then by lastLoginAt
      const aFlags = (a.securityFlags || []).length;
      const bFlags = (b.securityFlags || []).length;
      if (aFlags !== bFlags) return bFlags - aFlags;
      if ((a.role === 'admin') !== (b.role === 'admin')) return a.role === 'admin' ? -1 : 1;
      return new Date(b.lastLoginAt || 0).getTime() - new Date(a.lastLoginAt || 0).getTime();
    });

    const [config, accessConfig, globalUsage, billing] = await Promise.all([
      getSecurityConfig(),
      usageMetering.getAccessConfig(),
      usageMetering.getGlobalMonthlyUsage(),
      getBillingConfig()
    ]);
    return res.json({
      users,
      securityConfig: config,
      accessConfig,
      globalUsage,
      billing,
      tierDefaults: usageMetering.TIER_DEFAULTS
    });
  } catch (err) {
    console.error('[GET /api/admin/users Error]', err);
    return res.status(500).json({ error: err.message });
  }
});

/**
 * PATCH /api/admin/users/:uid
 * Updates a user's role ('admin' | 'researcher' | 'viewer'), blocks/unblocks their account,
 * clears security flags, or updates per-user quota overrides.
 */
app.patch('/api/admin/users/:uid', authenticateUser, requireAdmin, async (req, res) => {
  try {
    const targetUid = req.params.uid;
    const {
      role,
      tier,
      authorized,
      blocked,
      clearFlags,
      customQuota,
      affiliation,
      purpose,
      contractNotes,
      contractExpiresAt
    } = req.body || {};

    if (!targetUid) {
      return res.status(400).json({ error: 'Missing target user UID' });
    }

    // Prevent an administrator from accidentally blocking or demoting their own active session
    if (targetUid === req.user.uid && (blocked === true || authorized === false || (role && role !== 'admin') || (tier && tier !== 'admin'))) {
      return res.status(400).json({ error: 'Cannot block or demote your own currently active administrator account.' });
    }

    const userDocRef = firestore.collection('users').doc(targetUid);
    const snap = await userDocRef.get();
    const existing = snap.exists ? snap.data() : {};

    let nextRole = role && ['admin', 'researcher', 'viewer'].includes(role) ? role : (existing.role || 'researcher');
    let nextTier = existing.tier || (nextRole === 'admin' ? 'admin' : 'free');
    if (tier && VALID_TIERS.includes(String(tier).toLowerCase())) {
      nextTier = String(tier).toLowerCase();
      if (nextTier === 'admin') {
        nextRole = 'admin';
      } else if (nextRole === 'admin' && !role) {
        nextRole = 'researcher';
      }
    } else if (nextRole === 'admin') {
      nextTier = 'admin';
    }
    const nextBlocked = blocked !== undefined ? Boolean(blocked) : Boolean(existing.blocked);
    const nextAuthorized = nextBlocked ? false : (authorized !== undefined ? Boolean(authorized) : (existing.authorized !== false));

    const updatePayload = {
      uid: targetUid,
      role: nextRole,
      tier: nextTier,
      authorized: nextAuthorized,
      blocked: nextBlocked,
      updatedAt: new Date().toISOString(),
      updatedBy: req.user.uid
    };

    if (clearFlags) {
      updatePayload.securityFlags = [];
      updatePayload.hasActiveFlags = false;
      updatePayload.flaggedAt = null;
    }

    if (customQuota !== undefined) {
      updatePayload.customQuota = customQuota;
    }
    if (affiliation !== undefined) {
      updatePayload.affiliation = String(affiliation || '').trim().slice(0, 200);
    }
    if (purpose !== undefined) {
      updatePayload.purpose = String(purpose || '').trim().slice(0, 200);
    }
    if (contractNotes !== undefined) {
      updatePayload.contractNotes = String(contractNotes || '').trim().slice(0, 1000);
    }
    if (contractExpiresAt !== undefined) {
      updatePayload.contractExpiresAt = contractExpiresAt || null;
    }

    await userDocRef.set(updatePayload, { merge: true });

    if (firebaseInitialized && !targetUid.startsWith('user_')) {
      try {
        await admin.auth().setCustomUserClaims(targetUid, {
          role: nextRole,
          admin: nextRole === 'admin',
          authorized: nextAuthorized,
          blocked: nextBlocked
        });
        if (blocked !== undefined) {
          await admin.auth().updateUser(targetUid, { disabled: nextBlocked }).catch(() => {});
        }
      } catch (e) {
        console.warn(`[Admin Update User Claims Warning] ${targetUid}: ${e.message}`);
      }
    }

    userProfileCache.delete(targetUid);

    return res.json({
      success: true,
      uid: targetUid,
      role: nextRole,
      tier: nextTier,
      authorized: nextAuthorized,
      blocked: nextBlocked,
      flagsCleared: Boolean(clearFlags)
    });
  } catch (err) {
    console.error('[PATCH /api/admin/users/:uid Error]', err);
    return res.status(500).json({ error: err.message });
  }
});

/**
 * GET & PUT /api/admin/security-config
 * Manages global rate-limiting and storage quota flagging thresholds.
 */
app.get('/api/admin/security-config', authenticateUser, requireAdmin, async (req, res) => {
  try {
    const config = await getSecurityConfig();
    return res.json(config);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

app.put('/api/admin/security-config', authenticateUser, requireAdmin, async (req, res) => {
  try {
    const { maxCallsPerMinute, maxJobsPerMinute, maxStorageMB, hardLimitMultiplier } = req.body || {};
    const current = await getSecurityConfig();
    const updated = {
      maxCallsPerMinute: Number(maxCallsPerMinute ?? current.maxCallsPerMinute ?? 60),
      maxJobsPerMinute: Number(maxJobsPerMinute ?? current.maxJobsPerMinute ?? 12),
      maxStorageMB: Number(maxStorageMB ?? current.maxStorageMB ?? 100),
      hardLimitMultiplier: Number(hardLimitMultiplier ?? current.hardLimitMultiplier ?? 2.5),
      updatedAt: new Date().toISOString(),
      updatedBy: req.user.uid
    };
    await firestore.doc('system_security/config').set(updated, { merge: true });
    securityConfigCache = updated;
    securityConfigLoadedAt = Date.now();
    return res.json({ success: true, config: updated });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

/**
 * GET /api/catalog/task-outputs
 * Returns the declarative Task Output Catalog defining expected artifacts and log files per task category.
 */
app.get('/api/catalog/task-outputs', authenticateUser, (req, res) => {
  const catalogList = Object.entries(TASK_OUTPUT_CATALOG).map(([key, item]) => ({
    category: key,
    label: item.label,
    defaultAccessMode: item.defaultAccessMode || 'read-only',
    subCategoryField: item.subCategoryField || 'entityType',
    targetField: item.targetField || 'targetName',
    signatureFormat: item.signatureFormat || `${key}::<targetName>`,
    artifactPatterns: item.getArtifactPatterns({ mechName: '<mechName>', rootName: '<rootName>' }),
    logPatterns: item.getLogPatterns({ mechName: '<mechName>', rootName: '<rootName>' })
  }));
  return res.json({ success: true, catalog: catalogList });
});

/**
 * GET /api/logs/taxonomy
 * Returns the declarative Job Category Subdivision Table for UI tree grouping & reference.
 */
app.get('/api/logs/taxonomy', authenticateUser, (req, res) => {
  const taxonomy = Object.entries(TASK_OUTPUT_CATALOG)
    .filter(([key]) => key !== 'default')
    .map(([key, item]) => ({
      jobCategory: key,
      label: item.label,
      defaultAccessMode: item.defaultAccessMode || 'read-only',
      subCategoryField: item.subCategoryField || 'entityType',
      targetField: item.targetField || 'targetName',
      signatureFormat: item.signatureFormat || `${key}::<targetName>`
    }));
  return res.json({ success: true, taxonomy });
});

/**
 * GET /api/logs/list
 * Returns list of LogJobDocument objects from Firestore via Node Admin SDK.
 * Supports Admin cross-user view and standard user personal view.
 */
app.get('/api/logs/list', authenticateUser, async (req, res) => {
  try {
    const requestingUid = req.user.uid;
    const isSuperAdmin = Boolean(req.user.isAdmin);

    const targetUid = (isSuperAdmin && req.query.userId && req.query.userId !== 'all')
      ? req.query.userId
      : requestingUid;
    let queryDocs = [];

    if (isSuperAdmin && (!req.query.userId || req.query.userId === 'all')) {
      // 1. Fetch current admin's own recent jobs first, ordered by timestamp descending
      const ownSnap = await firestore.collection('users').doc(requestingUid).collection('jobs')
        .orderBy('timestamp', 'desc').limit(100).get().catch(async () => {
          return await firestore.collection('users').doc(requestingUid).collection('jobs').limit(100).get();
        });
      queryDocs.push(...ownSnap.docs);

      // 2. Fetch other registered users' recent jobs
      try {
        const usersSnap = await firestore.collection('users').limit(50).get();
        for (const uDoc of usersSnap.docs) {
          if (uDoc.id === requestingUid) continue;
          const otherSnap = await uDoc.ref.collection('jobs')
            .orderBy('timestamp', 'desc').limit(25).get().catch(async () => {
              return await uDoc.ref.collection('jobs').limit(25).get();
            });
          queryDocs.push(...otherSnap.docs);
        }
      } catch (e) {
        console.warn('[Logs List Other Users Warning]', e.message);
      }
    } else {
      const snap = await firestore.collection('users').doc(targetUid).collection('jobs')
        .orderBy('timestamp', 'desc').limit(100).get().catch(async () => {
          return await firestore.collection('users').doc(targetUid).collection('jobs').limit(100).get();
        });
      queryDocs.push(...snap.docs);
    }

    const jobsMap = new Map();

    for (const doc of queryDocs) {
      const data = doc.data();
      const jobId = data.jobId || doc.id;

      // Deduplicate: If job document already loaded, keep the one with deep GCS-mirrored docPath
      if (jobsMap.has(jobId)) {
        const existing = jobsMap.get(jobId);
        if (existing.docPath && existing.docPath.includes('/logs/')) {
          continue;
        }
      }

      // Refresh/Ensure signed download URLs or proxy fallback URLs
      if (data.files && Array.isArray(data.files)) {
        for (const file of data.files) {
          if (!file.downloadUrl && file.gcsPath) {
            let rawPath = file.gcsPath.replace(`gs://${BUCKET_NAME}/`, '');
            if (rawPath.startsWith('/')) rawPath = rawPath.slice(1);
            file.downloadUrl = await getSignedDownloadUrl(BUCKET_NAME, rawPath).catch(() => null);
          }
          if (!file.downloadUrl && file.gcsPath) {
            file.downloadUrl = buildLogContentUrl(file.gcsPath);
          }
        }
      }
      if (data.executionLog) {
        if (!data.executionLog.downloadUrl && data.executionLog.gcsPath) {
          let rawPath = data.executionLog.gcsPath.replace(`gs://${BUCKET_NAME}/`, '');
          if (rawPath.startsWith('/')) rawPath = rawPath.slice(1);
          data.executionLog.downloadUrl = await getSignedDownloadUrl(BUCKET_NAME, rawPath).catch(() => null);
        }
        if (!data.executionLog.downloadUrl && data.executionLog.gcsPath) {
          data.executionLog.downloadUrl = buildLogContentUrl(data.executionLog.gcsPath);
        }
      }

      const datePart = data.datePartition || (data.timestamp ? data.timestamp.substring(0, 10).replace(/-/g, '/') : '2026/09/27');
      const accessMode = data.accessMode || 'read-only';
      const jobCategory = data.jobCategory || 'script_runner';
      const taxonomy = resolveJobTaxonomy(jobCategory, data);

      jobsMap.set(jobId, {
        ...data,
        accessMode,
        jobCategory,
        catalogLabel: data.catalogLabel || taxonomy.catalogLabel,
        subCategory: data.subCategory || taxonomy.subCategory,
        targetName: data.targetName || taxonomy.targetName,
        jobSignature: data.jobSignature || taxonomy.jobSignature,
        datePartition: datePart,
        docPath: data.docPath || doc.ref.path
      });
    }

    const jobs = Array.from(jobsMap.values());

    // Sort descending by timestamp
    jobs.sort((a, b) => new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime());

    console.log(`[GET /api/logs/list] Returning ${jobs.length} unique jobs for user ${requestingUid} (isAdmin: ${isSuperAdmin})`);
    return res.json(jobs);
  } catch (err) {
    console.error('[GET /api/logs/list Error]', err);
    return res.status(500).json({ error: err.message });
  }
});

/**
 * GET /api/logs/content
 * Artifact & Log Content Proxy: Streams text or binary (e.g. .zip) objects from GCS with auth.
 */
app.get('/api/logs/content', authenticateUser, async (req, res) => {
  try {
    const { gcsPath } = req.query;
    if (!gcsPath) return res.status(400).send('Missing gcsPath parameter');

    let rawPath = String(gcsPath).replace(`gs://${BUCKET_NAME}/`, '');
    if (rawPath.startsWith('/')) rawPath = rawPath.slice(1);

    // Enforce tenant isolation on GCS path unless Admin or shared read-only System mechanism artifacts
    const isAdmin = Boolean(req.user.isAdmin);
    const isOwnPath =
      rawPath.startsWith(`users/${req.user.uid}/`) ||
      rawPath.startsWith(`users/${req.user.uid}_personal/`);
    const isSharedSystemMechanism = rawPath.startsWith(`users/${SYSTEM_UID}/mechanisms/`);
    if (!isAdmin && !isOwnPath && !isSharedSystemMechanism) {
      return res.status(403).send('Forbidden: Cannot access log artifacts belonging to another user.');
    }

    const bucket = storage.bucket(BUCKET_NAME);
    const file = bucket.file(rawPath);

    const [exists] = await file.exists();
    if (exists) {
      const [contents] = await file.download();
      const baseName = path.basename(rawPath).replace(/["\r\n]/g, '_');
      const ext = path.extname(baseName).toLowerCase();
      const binaryContentTypes = {
        '.zip': 'application/zip',
        '.gz': 'application/gzip',
        '.tgz': 'application/gzip',
        '.tar': 'application/x-tar',
        '.pdf': 'application/pdf',
        '.png': 'image/png',
        '.jpg': 'image/jpeg',
        '.jpeg': 'image/jpeg',
        '.bin': 'application/octet-stream'
      };
      const isBinary = Object.prototype.hasOwnProperty.call(binaryContentTypes, ext);
      const contentType = isBinary
        ? binaryContentTypes[ext]
        : (ext === '.json' ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8');

      res.setHeader('Content-Type', contentType);
      if (isBinary || String(req.query.download || '') === '1') {
        res.setHeader('Content-Disposition', `attachment; filename="${baseName}"`);
      }
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
      return res.send(contents);
    } else {
      return res.status(404).send(`[Log file object not found in GCS storage: ${rawPath}]`);
    }
  } catch (err) {
    console.error('[Logs Content Proxy Error]', err);
    return res.status(500).send(`[Error fetching log content from GCS: ${err.message}]`);
  }
});

/**
 * DELETE /api/logs/job
 * Deletes a single job execution log record and purges all GCS artifacts under gcsPrefix.
 */
/**
 * Shared 5-step hard deletion helper following REACTCloudLoggingStrategy:
 * 1. GCS prefix purge
 * 2. Primary mirrored Firestore doc
 * 3. Flat user job doc
 * 4. collectionGroup('jobs') sweep
 * 5. Session subcollection sweep (users/{uid}/sessions/{sessionId}/jobs/{jobId})
 */
async function hardDeleteJobRecord({ jobId, gcsPrefix, docPath, targetUserId, isSuperAdmin }) {
  const bucket = storage.bucket(BUCKET_NAME);
  let deletedFilesCount = 0;

  // 1. Purge GCS Cloud Storage files
  if (gcsPrefix) {
    let rawPrefix = String(gcsPrefix).replace(`gs://${BUCKET_NAME}/`, '');
    if (rawPrefix.startsWith('/')) rawPrefix = rawPrefix.slice(1);
    if (!rawPrefix.endsWith('/')) rawPrefix = `${rawPrefix}/`;

    if (!isSuperAdmin && !rawPrefix.startsWith(`users/${targetUserId}/`)) {
      const err = new Error('Forbidden: GCS prefix does not match user namespace');
      err.statusCode = 403;
      throw err;
    }

    try {
      const [files] = await bucket.getFiles({ prefix: rawPrefix });
      await bucket.deleteFiles({ prefix: rawPrefix });
      deletedFilesCount = files.length;
      console.log(`[Log Purge] Purged ${deletedFilesCount} files under GCS prefix: ${rawPrefix}`);
    } catch (gcsErr) {
      console.warn(`[Log Purge Warning] GCS cleanup error: ${gcsErr.message}`);
    }
  }

  // 2. Delete Primary Firestore Document
  if (docPath) {
    if (isSuperAdmin || String(docPath).startsWith(`users/${targetUserId}/`)) {
      await firestore.doc(docPath).delete().catch(() => {});
    }
  }

  // 3. Secondary cleanup of flat user job doc
  await firestore.collection('users').doc(targetUserId).collection('jobs').doc(jobId).delete().catch(() => {});

  // 4. Clean up all matching job documents across collectionGroup('jobs')
  try {
    const groupSnap = await firestore.collectionGroup('jobs')
      .where('jobId', '==', jobId)
      .get();
    for (const d of groupSnap.docs) {
      const data = d.data();
      if (isSuperAdmin || data.userId === targetUserId || d.ref.path.includes(`users/${targetUserId}/`)) {
        await d.ref.delete().catch(() => {});
      }
    }
  } catch (cgErr) {
    console.warn(`[Delete Log Job Warning] collectionGroup cleanup for ${jobId}: ${cgErr.message}`);
  }

  // 5. Sweep all session job documents under users/{targetUserId}/sessions/*/jobs/{jobId}
  try {
    const sessionsSnap = await firestore.collection('users').doc(targetUserId).collection('sessions').get();
    for (const sessDoc of sessionsSnap.docs) {
      await sessDoc.ref.collection('jobs').doc(jobId).delete().catch(() => {});
    }
  } catch (sessErr) {
    console.warn(`[Delete Log Job Warning] Session cleanup error: ${sessErr.message}`);
  }

  return { deletedFilesCount };
}

app.delete('/api/logs/job', authenticateUser, async (req, res) => {
  try {
    const { jobId, gcsPrefix, docPath, userId } = req.body;
    const requestingUid = req.user.uid;
    const isSuperAdmin = Boolean(req.user.isAdmin);

    if (!jobId) {
      return res.status(400).json({ error: 'Missing required field: jobId' });
    }

    const targetUserId = userId || requestingUid;
    if (!isSuperAdmin && requestingUid !== targetUserId) {
      return res.status(403).json({ error: 'Unauthorized: Cannot delete logs belonging to another user' });
    }

    const { deletedFilesCount } = await hardDeleteJobRecord({
      jobId,
      gcsPrefix,
      docPath,
      targetUserId,
      isSuperAdmin
    });

    return res.json({
      success: true,
      message: `Successfully deleted log job ${jobId} and session job documents`,
      jobId,
      deletedFilesCount
    });
  } catch (err) {
    console.error('[Delete Log Job Error]', err);
    return res.status(err.statusCode || 500).json({ error: err.message });
  }
});

/**
 * POST /api/logs/prune-superseded
 * Deletes older (non-latest) runs sharing the same (jobCategory, jobSignature) for a user.
 * Keeps the single most recent run per signature. Optionally scoped by jobCategory and/or jobSignature.
 */
app.post('/api/logs/prune-superseded', authenticateUser, async (req, res) => {
  try {
    const requestingUid = req.user.uid;
    const isSuperAdmin = Boolean(req.user.isAdmin);
    const { targetUserId: requestedUid, jobCategory: filterCategory, jobSignature: filterSignature } = req.body || {};

    const targetUserId = (isSuperAdmin && requestedUid) ? requestedUid : requestingUid;
    if (!isSuperAdmin && targetUserId !== requestingUid) {
      return res.status(403).json({ error: 'Unauthorized: Cannot prune logs belonging to another user' });
    }

    const snap = await firestore.collection('users').doc(targetUserId).collection('jobs').get();
    const groups = new Map();

    for (const doc of snap.docs) {
      const data = doc.data();
      const jobId = data.jobId || doc.id;
      const jobCategory = data.jobCategory || 'script_runner';
      const taxonomy = resolveJobTaxonomy(jobCategory, data);
      const jobSignature = data.jobSignature || taxonomy.jobSignature;

      if (filterCategory && jobCategory !== filterCategory) continue;
      if (filterSignature && jobSignature !== filterSignature) continue;

      const groupKey = `${jobCategory}::${jobSignature}`;
      if (!groups.has(groupKey)) groups.set(groupKey, []);
      groups.get(groupKey).push({
        ...data,
        jobId,
        jobCategory,
        jobSignature,
        docPath: data.docPath || doc.ref.path
      });
    }

    const prunedJobIds = [];
    let totalDeletedFiles = 0;

    for (const groupJobs of groups.values()) {
      if (groupJobs.length <= 1) continue;
      groupJobs.sort((a, b) => new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime());
      const superseded = groupJobs.slice(1);
      for (const oldJob of superseded) {
        const { deletedFilesCount } = await hardDeleteJobRecord({
          jobId: oldJob.jobId,
          gcsPrefix: oldJob.rawGcsPrefix || oldJob.gcsPrefix,
          docPath: oldJob.docPath,
          targetUserId,
          isSuperAdmin
        });
        prunedJobIds.push(oldJob.jobId);
        totalDeletedFiles += deletedFilesCount;
      }
    }

    console.log(`[Prune Superseded] Pruned ${prunedJobIds.length} superseded jobs (${totalDeletedFiles} GCS files) for user ${targetUserId}`);
    return res.json({
      success: true,
      prunedCount: prunedJobIds.length,
      deletedFilesCount: totalDeletedFiles,
      prunedJobIds
    });
  } catch (err) {
    console.error('[Prune Superseded Error]', err);
    return res.status(err.statusCode || 500).json({ error: err.message });
  }
});

/**
 * POST /api/logs/purge-all
 * Purges ALL job execution log records, session jobs, and GCS artifacts for user (or system-wide if Admin).
 */
app.post('/api/logs/purge-all', authenticateUser, async (req, res) => {
  try {
    const { targetUserId } = req.body;
    const requestingUid = req.user.uid;
    const isSuperAdmin = Boolean(req.user.isAdmin);

    const userId = targetUserId || requestingUid;
    if (!isSuperAdmin && requestingUid !== userId) {
      return res.status(403).json({ error: 'Unauthorized: Cannot purge logs belonging to another user' });
    }

    const bucket = storage.bucket(BUCKET_NAME);
    let deletedDocsCount = 0;
    let deletedFilesCount = 0;

    // 1. Fetch all docs in collectionGroup('jobs') matching this user (or all if super admin and targetUserId is 'all')
    let query;
    if (isSuperAdmin && (!targetUserId || targetUserId === 'all')) {
      query = firestore.collectionGroup('jobs');
    } else {
      query = firestore.collectionGroup('jobs').where('userId', '==', userId);
    }

    const snapshot = await query.get();

    for (const doc of snapshot.docs) {
      const data = doc.data();
      if (data.rawGcsPrefix || data.gcsPrefix) {
        let prefix = data.rawGcsPrefix || data.gcsPrefix.replace(`gs://${BUCKET_NAME}/`, '');
        if (prefix.startsWith('/')) prefix = prefix.slice(1);
        if (!prefix.endsWith('/')) prefix = `${prefix}/`;
        try {
          const [files] = await bucket.getFiles({ prefix });
          if (files.length > 0) {
            await bucket.deleteFiles({ prefix }).catch(() => {});
            deletedFilesCount += files.length;
          }
        } catch (e) {}
      }
      await doc.ref.delete().catch(() => {});
      deletedDocsCount++;
    }

    // 2. Also explicitly clean up all documents in users/{userId}/sessions/{sessionId}/jobs/
    try {
      const sessionsSnap = await firestore.collection('users').doc(userId).collection('sessions').get();
      for (const sessDoc of sessionsSnap.docs) {
        const jobsSnap = await sessDoc.ref.collection('jobs').get();
        for (const jDoc of jobsSnap.docs) {
          await jDoc.ref.delete().catch(() => {});
          deletedDocsCount++;
        }
      }
    } catch (e) {}

    console.log(`[Purge All Logs] Purged ${deletedDocsCount} job docs and ${deletedFilesCount} GCS files for user ${userId}`);

    return res.json({
      success: true,
      message: `Successfully purged all ${deletedDocsCount} log documents and ${deletedFilesCount} artifacts.`,
      deletedDocsCount,
      deletedFilesCount
    });
  } catch (err) {
    console.error('[Purge All Logs Error]', err);
    return res.status(500).json({ error: err.message });
  }
});

/**
 * POST /api/logs/prune
 * Prunes read-only logs older than X days for current user (or system-wide if Admin passes onlyMine: false).
 * Uses `users/{uid}/jobs` + 5-step `hardDeleteJobRecord` for per-user pruning so no composite index is required.
 */
app.post('/api/logs/prune', authenticateUser, async (req, res) => {
  try {
    const { olderThanDays = 30, accessMode = 'read-only', onlyMine = true } = req.body || {};
    const requestingUid = req.user.uid;
    const isSuperAdmin = Boolean(req.user.isAdmin);
    const pruneOnlyMine = !isSuperAdmin || onlyMine !== false;

    const parsedDays = Math.max(0, parseInt(olderThanDays, 10) || 0);
    const cutoffDate = new Date(Date.now() - parsedDays * 24 * 60 * 60 * 1000);
    const cutoffMs = cutoffDate.getTime();

    let prunedCount = 0;
    let deletedFilesCount = 0;

    if (pruneOnlyMine) {
      const snap = await firestore.collection('users').doc(requestingUid).collection('jobs').get();
      for (const doc of snap.docs) {
        const data = doc.data() || {};
        if (String(data.accessMode || '') !== String(accessMode)) continue;
        const ts = Date.parse(data.timestamp || data.createdAt || data.updatedAt || '');
        if (Number.isNaN(ts) || ts > cutoffMs) continue;

        const jobId = data.jobId || doc.id;
        const result = await hardDeleteJobRecord({
          jobId,
          gcsPrefix: data.rawGcsPrefix || data.gcsPrefix || null,
          docPath: data.mirroredDocPath || data.docPath || null,
          targetUserId: requestingUid,
          isSuperAdmin
        });
        deletedFilesCount += result.deletedFilesCount || 0;
        prunedCount++;
      }
    } else {
      const query = firestore.collectionGroup('jobs')
        .where('accessMode', '==', accessMode)
        .where('timestamp', '<=', cutoffDate.toISOString());
      const snapshot = await query.get();
      const bucket = storage.bucket(BUCKET_NAME);
      for (const doc of snapshot.docs) {
        const data = doc.data() || {};
        if (data.rawGcsPrefix || data.gcsPrefix) {
          let prefix = data.rawGcsPrefix || data.gcsPrefix.replace(`gs://${BUCKET_NAME}/`, '');
          if (prefix.startsWith('/')) prefix = prefix.slice(1);
          if (!prefix.endsWith('/')) prefix = `${prefix}/`;
          await bucket.deleteFiles({ prefix }).catch(() => {});
        }
        await doc.ref.delete().catch(() => {});
        prunedCount++;
      }
    }

    return res.json({
      success: true,
      prunedCount,
      deletedFilesCount,
      cutoffDate: cutoffDate.toISOString()
    });
  } catch (err) {
    console.error('[Prune Logs Error]', err);
    return res.status(500).json({ error: err.message });
  }
});

/**
 * POST /api/upload/get-signed-url
 * POST /api/storage/upload-url
 * Generates a GCS V4 Signed Upload URL for direct frontend client uploads to GCS
 * obeying the Target GCS Taxonomy Path: users/{uid}/data/{category}/{subcategory}/{filename}
 */
const handleGetSignedUploadUrl = async (req, res) => {
  try {
    const { filename, targetDir, categoryPath, contentType } = req.body || {};
    const uid = req.user.uid;

    if (!filename) {
      return res.status(400).json({ error: 'filename parameter is required' });
    }

    const safeFilename = path.basename(String(filename));
    const taxonomy = getGcsTaxonomyInfo(uid, safeFilename, categoryPath || targetDir);
    const bucket = storage.bucket(BUCKET_NAME);
    const file = bucket.file(taxonomy.relGcsPath);

    // Generate V4 signed URL for PUT action (15-minute expiration)
    const [uploadUrl] = await file.getSignedUrl({
      version: 'v4',
      action: 'write',
      expires: Date.now() + 15 * 60 * 1000,
      contentType: contentType || 'text/plain'
    });

    return res.json({
      success: true,
      uploadUrl,
      gcsPath: taxonomy.fullGcsUri,
      relativePath: taxonomy.relGcsPath,
      category: taxonomy.category,
      subcategory: taxonomy.subcategory,
      categoryPath: taxonomy.categoryPath,
      filename: safeFilename
    });
  } catch (err) {
    console.warn('[Get Signed Upload URL Fallback]', err.message);
    return res.json({
      success: false,
      fallback: true,
      error: err.message,
      message: 'Direct GCS upload not available; fallback to /api/upload-data-files supported'
    });
  }
};

app.post('/api/upload/get-signed-url', authenticateUser, handleGetSignedUploadUrl);
app.post('/api/storage/upload-url', authenticateUser, handleGetSignedUploadUrl);

app.post('/api/upload-data-files', authenticateUser, async (req, res) => {
  try {
    const { targetDir, files } = req.body || {};
    const uid = req.user.uid;

    if (!files || !Array.isArray(files)) {
      return res.status(400).json({ error: 'Invalid payload: files array required' });
    }

    const userCacheDir = path.join('/tmp', 'reactcloud', 'users', uid, 'cache');
    const userCacheDataDir = path.join(userCacheDir, 'data');
    fs.mkdirSync(userCacheDataDir, { recursive: true });

    const bucket = storage.bucket(BUCKET_NAME);
    const uploadedResults = [];
    let totalUploadedBytes = 0;

    for (const f of files) {
      if (!f.filename || f.content === undefined) continue;

      const safeFilename = path.basename(String(f.filename));
      const taxonomy = getGcsTaxonomyInfo(uid, safeFilename, targetDir);
      
      // Save locally in root data dir AND taxonomy subdirectory
      const localPath = path.join(userCacheDataDir, safeFilename);
      fs.writeFileSync(localPath, f.content);
      totalUploadedBytes += Buffer.byteLength(String(f.content), 'utf8');

      const taxonomyLocalDir = path.join(userCacheDataDir, taxonomy.categoryPath);
      fs.mkdirSync(taxonomyLocalDir, { recursive: true });
      fs.writeFileSync(path.join(taxonomyLocalDir, safeFilename), f.content);

      const relGcsPath = taxonomy.relGcsPath;
      try {
        await bucket.upload(localPath, { destination: relGcsPath });
        console.log(`[Taxonomy Data Upload] Saved ${safeFilename} to GCS Path: ${relGcsPath}`);
        uploadedResults.push({
          filename: safeFilename,
          gcsPath: taxonomy.fullGcsUri,
          relativePath: relGcsPath,
          category: taxonomy.category,
          subcategory: taxonomy.subcategory
        });
      } catch (err) {
        console.warn(`[GCS Data Upload Warning] ${safeFilename}: ${err.message}`);
        uploadedResults.push({ filename: safeFilename, localOnly: true, warning: err.message });
      }


      // Auto-create matching companion .mol and .sdf files if missing to prevent chemdb RECOVER file missing errors
      if (safeFilename.endsWith('.lst')) {
        const rootBase = safeFilename.replace(/\.lst$/, '');
        const companionMol = `${rootBase}.mol`;
        const companionSdf = `${rootBase}.sdf`;
        
        const molLocalPath = path.join(userCacheDataDir, companionMol);
        if (!fs.existsSync(molLocalPath)) {
          fs.writeFileSync(molLocalPath, `1 ${rootBase}\n`);
          const molGcsPath = `users/${uid}/data/${companionMol}`;
          bucket.upload(molLocalPath, { destination: molGcsPath }).catch(() => {});
        }

        const sdfLocalPath = path.join(userCacheDataDir, companionSdf);
        if (!fs.existsSync(sdfLocalPath)) {
          fs.writeFileSync(sdfLocalPath, `${rootBase}\n  -OEChem-\n\n  0  0  0     0  0  0  0  0  0999 V2000\nM  END\n$$$$\n`);
          const sdfGcsPath = `users/${uid}/data/${companionSdf}`;
          bucket.upload(sdfLocalPath, { destination: sdfGcsPath }).catch(() => {});
        }
      }
    }

    if (totalUploadedBytes > 0) {
      await recordUserStorageDelta(uid, req.user.email, totalUploadedBytes);
    }

    return res.json({ success: true, targetDir, files: uploadedResults });
  } catch (err) {
    console.error('[Upload Data Files Error]', err);
    return res.status(500).json({ error: err.message });
  }
});

app.post('/api/resolve-file-link', authenticateUser, async (req, res) => {
  try {
    const { fileUrl, fileName } = req.body || {};
    const uid = req.user.uid;

    if (!fileUrl) {
      return res.status(400).json({ error: 'fileUrl parameter is required' });
    }

    const resolved = await resolveAndCacheInputFile(uid, fileUrl, fileName);
    if (!resolved) {
      return res.status(400).json({ error: 'Unsupported or unresolvable file link format' });
    }

    return res.json({ success: true, file: resolved });
  } catch (err) {
    console.error('[Resolve File Link Error]', err);
    return res.status(500).json({ error: err.message });
  }
});

app.post('/api/run-input', authenticateUser, async (req, res) => {
  const { inputFile, root, replacements } = req.body;
  const uid = resolveEffectiveJobUid(req);
  const sessionId = req.body.sessionId || req.headers['x-session-id'] || req.headers['session-id'] || 'default_session';
  const jobId = `job_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
  const workspaceDir = path.join('/tmp', 'reactcloud', 'users', uid, jobId);

  const startTime = Date.now();
  console.log(`[Job Start] ${jobId} (Session: ${sessionId}) for User ${uid}`);

  try {
    // Resolve any input file links (GCS, HTTPS, or manifest) directly into isolated workspace
    await hydrateUserWorkspace(uid, workspaceDir);

    const inputFileManifest = [];
    const incomingFileUrls = [];
    if (req.body.fileUrl) incomingFileUrls.push({ url: req.body.fileUrl, name: req.body.fileName });
    if (req.body.inputFileUrl) incomingFileUrls.push({ url: req.body.inputFileUrl, name: req.body.fileName });
    if (req.body.gcsUrl) incomingFileUrls.push({ url: req.body.gcsUrl, name: req.body.fileName });
    if (req.body.gcsUri) incomingFileUrls.push({ url: req.body.gcsUri, name: req.body.fileName });
    if (Array.isArray(req.body.files)) {
      for (const f of req.body.files) {
        if (typeof f === 'string') incomingFileUrls.push({ url: f });
        else if (f && (f.fileUrl || f.gcsPath || f.url)) {
          incomingFileUrls.push({ url: f.fileUrl || f.gcsPath || f.url, name: f.fileName || f.filename });
        }
      }
    }

    for (const item of incomingFileUrls) {
      try {
        const resolved = await resolveAndCacheInputFile(uid, item.url, item.name, workspaceDir);
        if (resolved) inputFileManifest.push(resolved);
      } catch (linkErr) {
        console.warn(`[File Link Ingestion Warning] ${linkErr.message}`);
      }
    }


    // Locate or copy template input file
    let inpContent = '';
    const templatePath = path.join(REACTROOT, 'programs', 'inputs', inputFile);
    if (fs.existsSync(templatePath)) {
      inpContent = fs.readFileSync(templatePath, 'utf-8');
    } else {
      inpContent = `Print Instance\nExit\n`;
    }

    // Apply replacements if supplied
    if (replacements && typeof replacements === 'object') {
      for (const [key, val] of Object.entries(replacements)) {
        inpContent = inpContent.replaceAll(key, val);
      }
    }

    const jobInpFile = path.join(workspaceDir, 'run.inp');
    fs.writeFileSync(jobInpFile, inpContent);

    // Execute chemdb binary inside workspace
    let stdout = '';
    let stderr = '';

    const logFilePath = path.join(workspaceDir, 'execution.log');
    const logStream = fs.createWriteStream(logFilePath, { flags: 'a' });

    const commandDir = path.join(REACTROOT, 'command');
    const staticFile = path.join(REACTROOT, 'data', 'stat-inf.dat');

    const initialWorkspaceFiles = new Set(fs.readdirSync(workspaceDir));

    const child = spawn(CHEMDB_BIN, [root || 'test', '0', commandDir, staticFile], {
      cwd: workspaceDir,
      detached: true,
      env: {
        ...process.env,
        REACTROOT,
        CCROOT: REACTROOT,
        REACT_USER_ID: uid,
        REACT_USER_UID: uid,
        REACT_SESSION_ID: sessionId,
        REACT_IPC_SECRET: INTERNAL_IPC_SECRET,
        GCS_BUCKET: BUCKET_NAME
      }
    });
    jobHandle.attachChild(child);

    child.stdin.write(inpContent);
    child.stdin.end();

    const MAX_MEM_LOG_BYTES = 5 * 1024 * 1024;
    child.stdout.on('data', data => {
      jobHandle.recordOutput(data.length);
      const str = data.toString();
      if (stdout.length < MAX_MEM_LOG_BYTES) {
        stdout += str.slice(0, MAX_MEM_LOG_BYTES - stdout.length);
      }
      logStream.write(str);
    });
    child.stderr.on('data', data => {
      jobHandle.recordOutput(data.length);
      const str = data.toString();
      if (stderr.length < MAX_MEM_LOG_BYTES) {
        stderr += str.slice(0, MAX_MEM_LOG_BYTES - stderr.length);
      }
      logStream.write(str);
    });

    child.on('close', (exitCode, signal) => {
      logStream.end();
      const term = jobHandle.getTermination();
      jobHandle.finish(term.terminated ? undefined : 'completed');
      const elapsed = Date.now() - startTime;
      const effectiveExitCode = term.terminated ? (term.reason === 'HARD_TIMEOUT' ? 124 : 130) : ((exitCode !== null) ? exitCode : (signal ? 139 : 1));
      console.log(`[Job Complete] ${jobId} finished in ${elapsed}ms with exit code ${exitCode}, signal: ${signal} (effective: ${effectiveExitCode}, peakRAM: ${term.peakMemoryMB}MB)`);
      if (term.terminated && term.message) {
        stderr += `\n[JobControl] ${term.message}\n`;
        stdout += `\n[JobControl] ${term.message}\n`;
      } else if (signal) {
        const sigMsg = `\n[Process Error] chemdb terminated by signal: ${signal}\n`;
        stderr += sigMsg;
        stdout += sigMsg;
      }

      // Read any generated .ans or .out detail output files (e.g. MASTER.ans, molecule.ans)
      let combinedOutput = stdout;
      try {
        const detailFiles = fs.readdirSync(workspaceDir).filter(f => f.endsWith('.ans') || f.endsWith('.out'));
        for (const df of detailFiles) {
          if (df === 'run.inp' || df === 'test.inp' || df === 'execution.log') continue;
          const dfPath = path.join(workspaceDir, df);
          const dfContent = fs.readFileSync(dfPath, 'utf8');
          if (dfContent && dfContent.trim()) {
            combinedOutput += `\n${dfContent}`;
          }
        }
      } catch (e) {
        console.warn(`[Detail File Read Warning] ${e.message}`);
      }

      const resError = (effectiveExitCode !== 0)
        ? (stderr.trim() || `Execution failed with exit code ${effectiveExitCode}${signal ? ` (Signal: ${signal})` : ''}`)
        : (stderr.trim() || undefined);

      // Async background persistence & cleanup
      const classification = classifyJob(req.body, '', inputFile);
      persistUserWorkspace(uid, sessionId, workspaceDir, jobId, classification, inputFileManifest, {
        inputFile,
        root: root || '',
        targetItem: req.body?.targetItem || ''
      }, initialWorkspaceFiles)
        .then(fileManifest => {
          res.json({
            jobId,
            sessionId,
            inputFile,
            root: root || 'ROOT',
            exitCode: effectiveExitCode,
            signal: signal || null,
            output: combinedOutput,
            executionLog: stdout,
            error: resError,
            elapsedMs: elapsed,
            files: fileManifest
          });
        })
        .catch(err => {
          console.warn(`[GCS Persist Warning] ${err.message}`);
          res.json({
            jobId,
            sessionId,
            inputFile,
            root: root || 'ROOT',
            exitCode: effectiveExitCode,
            signal: signal || null,
            output: combinedOutput,
            executionLog: stdout,
            error: resError,
            elapsedMs: elapsed
          });
        })
        .finally(() => cleanupWorkspace(workspaceDir));
    });
  } catch (err) {
    jobHandle.finish('error');
    cleanupWorkspace(workspaceDir);
    console.error(`[Job Error] ${err.message}`);
    return res.status(500).json({ error: err.message });
  }
});

app.post('/api/run-commands', authenticateUser, async (req, res) => {
  const { commands, root } = req.body;
  const uid = resolveEffectiveJobUid(req);
  const sessionId = req.body.sessionId || req.headers['x-session-id'] || req.headers['session-id'] || 'default_session';
  const jobId = resolveJobId(req, 'job');
  const workspaceDir = path.join('/tmp', 'reactcloud', 'users', uid, jobId);
  const jobHandle = jobControl.registerJob({
    jobId,
    uid,
    label: `REACT Command: ${req.body.targetItem || root || 'chemdb'}`,
    isAdmin: Boolean(req.user?.isAdmin),
    softCheckpointMs: req.effectiveQuota?.softCheckpointSec ? req.effectiveQuota.softCheckpointSec * 1000 : undefined,
    hardTimeoutMs: req.effectiveQuota?.hardJobTimeoutSec ? req.effectiveQuota.hardJobTimeoutSec * 1000 : undefined
  });
  jobHandle.attachHttpDisconnect(res);

  const startTime = Date.now();

  try {
    // Resolve any input file links (GCS, HTTPS, or manifest) directly into isolated workspace
    await hydrateUserWorkspace(uid, workspaceDir);

    const inputFileManifest = [];
    const incomingFileUrls = [];
    if (req.body.fileUrl) incomingFileUrls.push({ url: req.body.fileUrl, name: req.body.fileName });
    if (req.body.inputFileUrl) incomingFileUrls.push({ url: req.body.inputFileUrl, name: req.body.fileName });
    if (req.body.gcsUrl) incomingFileUrls.push({ url: req.body.gcsUrl, name: req.body.fileName });
    if (req.body.gcsUri) incomingFileUrls.push({ url: req.body.gcsUri, name: req.body.fileName });
    if (Array.isArray(req.body.files)) {
      for (const f of req.body.files) {
        if (typeof f === 'string') incomingFileUrls.push({ url: f });
        else if (f && (f.fileUrl || f.gcsPath || f.url)) {
          incomingFileUrls.push({ url: f.fileUrl || f.gcsPath || f.url, name: f.fileName || f.filename });
        }
      }
    }

    for (const item of incomingFileUrls) {
      try {
        const resolved = await resolveAndCacheInputFile(uid, item.url, item.name, workspaceDir);
        if (resolved) inputFileManifest.push(resolved);
      } catch (linkErr) {
        console.warn(`[File Link Ingestion Warning] ${linkErr.message}`);
      }
    }


    const commandText = Array.isArray(commands) ? commands.join('\n') : (commands || '');
    const jobInpFile = path.join(workspaceDir, 'run.inp');
    fs.writeFileSync(jobInpFile, commandText);

    // If querying item details (e.g. 1-butanal, AlkoxyDecomp, or PropaneCombinedMech), create default files ONLY if missing
    const targetItemName = (req.body.targetItem || root || '').trim();
    if (targetItemName && targetItemName !== 'test' && targetItemName !== 'job1') {
      const defaultFiles = [
        { name: 'xxx.mol', content: `${targetItemName}\n` },
        { name: 'xxx.rxn', content: `RxnPatternList\n${targetItemName}\n` },
        { name: 'xxx.lst', content: `${targetItemName}\n` },
        { name: 'mech.lst', content: `${targetItemName}\n` },
        { name: 'MASTER.lst', content: `${targetItemName}\n` },
        { name: `${targetItemName}.lst`, content: `${targetItemName}\n` },
        { name: `${targetItemName}.rxn`, content: `RxnPatternList\n${targetItemName}\n` },
        { name: `${targetItemName}.mol`, content: `${targetItemName}\n` }
      ];

      for (const df of defaultFiles) {
        const dest = path.join(workspaceDir, df.name);
        if (!fs.existsSync(dest)) {
          const candidatePaths = [
            path.join(REACTROOT, 'data', 'rxn', 'rxnpats', df.name),
            path.join(REACTROOT, 'data', 'rxn', df.name),
            path.join(REACTROOT, 'data', 'mol', 'molsdf', df.name),
            path.join(REACTROOT, 'data', 'mol', df.name),
            path.join(REACTROOT, 'data', 'mech', df.name)
          ];
          let copied = false;
          for (const cand of candidatePaths) {
            if (fs.existsSync(cand)) {
              fs.copyFileSync(cand, dest);
              copied = true;
              break;
            }
          }
          if (!copied) {
            fs.writeFileSync(dest, df.content);
          }
        }
      }
    }

    let stdout = '';
    let stderr = '';

    const logFilePath = path.join(workspaceDir, 'execution.log');
    const logStream = fs.createWriteStream(logFilePath, { flags: 'a' });

    const commandDir = path.join(REACTROOT, 'command');
    const staticFile = path.join(REACTROOT, 'data', 'stat-inf.dat');

    const preExistingFiles = new Set(fs.readdirSync(workspaceDir));
    const chemdbStartTime = Date.now();

    const child = spawn(CHEMDB_BIN, [root || 'test', '0', commandDir, staticFile], {
      cwd: workspaceDir,
      detached: true,
      env: {
        ...process.env,
        REACTROOT,
        CCROOT: REACTROOT,
        REACT_USER_ID: uid,
        REACT_USER_UID: uid,
        REACT_SESSION_ID: sessionId,
        REACT_IPC_SECRET: INTERNAL_IPC_SECRET,
        GCS_BUCKET: BUCKET_NAME
      }
    });
    jobHandle.attachChild(child);

    child.stdin.write(commandText);
    child.stdin.end();

    const MAX_MEM_LOG_BYTES = 5 * 1024 * 1024;
    child.stdout.on('data', data => {
      jobHandle.recordOutput(data.length);
      const str = data.toString();
      if (stdout.length < MAX_MEM_LOG_BYTES) {
        stdout += str.slice(0, MAX_MEM_LOG_BYTES - stdout.length);
      }
      logStream.write(str);
    });
    child.stderr.on('data', data => {
      jobHandle.recordOutput(data.length);
      const str = data.toString();
      if (stderr.length < MAX_MEM_LOG_BYTES) {
        stderr += str.slice(0, MAX_MEM_LOG_BYTES - stderr.length);
      }
      logStream.write(str);
    });

    child.on('close', (exitCode, signal) => {
      logStream.end();
      const term = jobHandle.getTermination();
      jobHandle.finish(term.terminated ? undefined : 'completed');
      const elapsed = Date.now() - startTime;
      const effectiveExitCode = term.terminated ? (term.reason === 'HARD_TIMEOUT' ? 124 : 130) : ((exitCode !== null) ? exitCode : (signal ? 139 : 1));
      console.log(`[Job Complete] ${jobId} finished in ${elapsed}ms (exitCode: ${exitCode}, signal: ${signal}, effective: ${effectiveExitCode}, peakRAM: ${term.peakMemoryMB}MB)`);
      if (term.terminated && term.message) {
        stderr += `\n[JobControl] ${term.message}\n`;
        stdout += `\n[JobControl] ${term.message}\n`;
      } else if (signal) {
        const sigMsg = `\n[Process Error] chemdb terminated by signal: ${signal}\n`;
        stderr += sigMsg;
        stdout += sigMsg;
      }

      // Read any generated detail output files (.ans, .out, .mech, .sdf, .thm, .corrs)
      let combinedOutput = '';
      try {
        const detailFiles = fs.readdirSync(workspaceDir).filter(f =>
          f.endsWith('.ans') || f.endsWith('.out') || f.endsWith('.mech') || f.endsWith('.sdf') || f.endsWith('.thm') || f.endsWith('.corrs')
        );
        for (const df of detailFiles) {
          if (df === 'run.inp' || df === 'test.inp' || df === 'mech.lst' || df === 'xxx.lst' || df === 'xxx.mol' || df === 'xxx.rxn' || df === 'execution.log') continue;
          const dfPath = path.join(workspaceDir, df);

          // Only include files that were newly created or modified during chemdb execution
          let isGeneratedByJob = !preExistingFiles.has(df);
          if (!isGeneratedByJob) {
            try {
              isGeneratedByJob = fs.statSync(dfPath).mtimeMs >= chemdbStartTime;
            } catch (e) {}
          }
          if (!isGeneratedByJob) continue;

          // If querying a specific target item, do not attach unrelated detail files
          if (targetItemName && (df.endsWith('.sdf') || df.endsWith('.mech') || df.endsWith('.thm'))) {
            const isTargetMatch = df.startsWith(targetItemName);
            if (!isTargetMatch) continue;
          }
          const dfContent = fs.readFileSync(dfPath, 'utf8');
          if (dfContent && dfContent.trim()) {
            let sectionTitle = '';
            if (df.endsWith('.mech')) sectionTitle = 'Mechanism Reactions';
            else if (df.endsWith('.thm')) sectionTitle = 'Molecule Thermodynamics';
            else if (df.endsWith('.sdf')) sectionTitle = 'Molecule Structures';
            else if (df.endsWith('.corrs')) sectionTitle = 'Name Correspondences';

            if (sectionTitle) {
              combinedOutput += `--- ${sectionTitle} ---\n` + dfContent + '\n\n';
            } else {
              combinedOutput += dfContent + '\n\n';
            }
          }
        }
      } catch (e) {
        console.warn(`[Detail File Read Warning] ${e.message}`);
      }

      combinedOutput += `--- Execution Log ---\n` + stdout;

      const resError = (effectiveExitCode !== 0)
        ? (stderr.trim() || `Execution failed with exit code ${effectiveExitCode}${signal ? ` (Signal: ${signal})` : ''}`)
        : (stderr.trim() || undefined);

      // Respond immediately with chemdb results for fast UI response
      res.json({
        jobId,
        sessionId,
        root: root || 'ROOT',
        exitCode: effectiveExitCode,
        signal: signal || null,
        output: combinedOutput,
        executionLog: stdout,
        error: resError,
        elapsedMs: elapsed
      });

      // Async background GCS persistence & cleanup
      const classification = classifyJob(req.body, commandText, '');
      persistUserWorkspace(uid, sessionId, workspaceDir, jobId, classification, inputFileManifest, {
        root: root || '',
        targetItem: req.body?.targetItem || '',
        commandText
      }, preExistingFiles)
        .catch(err => {
          console.warn(`[GCS Persist Warning] ${err.message}`);
        })
        .finally(() => cleanupWorkspace(workspaceDir));
    });
  } catch (err) {
    jobHandle.finish('error');
    cleanupWorkspace(workspaceDir);
    return res.status(500).json({ error: err.message });
  }
});

/**
 * Save LSR file (/api/save-lsr)
 */
app.post('/api/save-lsr', authenticateUser, async (req, res) => {
  const rootName = req.body.rootName || req.body.name;
  const content = req.body.content;
  const rawCategory = req.body.category;
  const uid = resolveEffectiveJobUid(req);

  if (!rootName || !content) {
    return res.status(400).json({ error: "Request body must contain non-empty 'rootName' and 'content' fields." });
  }

  const category = (rawCategory === 'rxnpattests' || rawCategory === 'mechpathtest')
    ? rawCategory
    : 'submechanisms';

  const cleanRootName = path.basename(rootName.replace(/\.lsr$/i, ''));
  const mechsDir = path.join(REACTROOT, 'data', 'mechs', category);
  fs.mkdirSync(mechsDir, { recursive: true });

  const destPath = path.join(mechsDir, `${cleanRootName}.lsr`);
  const dataPath = path.join(REACTROOT, 'data', `${cleanRootName}.lsr`);
  const tmpDir = path.join(REACTROOT, 'tmp');
  fs.mkdirSync(tmpDir, { recursive: true });
  const tmpPath = path.join(tmpDir, `${cleanRootName}.lsr`);

  try {
    fs.writeFileSync(destPath, content, 'utf8');
    fs.writeFileSync(dataPath, content, 'utf8');
    fs.writeFileSync(tmpPath, content, 'utf8');

    const logMsg = `[Save LSR] User ${uid} saved ${cleanRootName}.lsr to data/mechs/${category}/${cleanRootName}.lsr (${content.length} chars)`;
    console.log(logMsg);

    try {
      const execLog = path.join(tmpDir, 'execution.log');
      fs.appendFileSync(execLog, `${logMsg}\n`);
    } catch (e) {}

    res.json({
      success: true,
      rootName: cleanRootName,
      category,
      path: `data/mechs/${category}/${cleanRootName}.lsr`,
      bytesWritten: Buffer.byteLength(content, 'utf8')
    });
  } catch (err) {
    console.error('[Save LSR Error]', err);
    res.status(500).json({ error: `Failed to save LSR file: ${err.message}` });
  }
});

/**
 * Helper to serialize a Firestore ReadChainSet document into standard .lsr text syntax
 */
function generateLsrFromReadChainSet(pathway) {
  const lines = [];
  const name = (pathway.Title || pathway.Name || pathway.key || 'MechanismPathway').trim();
  lines.push(`${name}:`);

  const extraMols = (pathway.ExtraMolecules?.Molecules || []).map(m => (m.Name || '').trim()).filter(Boolean);
  if (extraMols.length > 0) {
    lines.push(extraMols.join(','));
  } else {
    lines.push('NONE');
  }

  (pathway.Steps || []).forEach((step, index) => {
    lines.push('%%% ----------------------------------------------------');
    lines.push(`%%% Step ${index + 1}: ${step.Name || 'Reaction Step'}`);
    lines.push('%%% ----------------------------------------------------');

    const rxns = (step.Reactions?.Reactions || []).map(r => (r.Name || '').trim()).filter(Boolean);
    const stepMols = (step.Molecules?.Molecules || []).map(m => (m.Name || '').trim()).filter(Boolean);

    if (rxns.length === 0) {
      lines.push('%%% (No reaction patterns)');
    } else {
      for (let i = 0; i < rxns.length; i++) {
        const isLast = (i === rxns.length - 1);
        if (isLast) {
          if (stepMols.length > 0) {
            lines.push(`${rxns[i]}\\`);
            lines.push(`:${stepMols.join(',')}`);
          } else {
            lines.push(rxns[i]);
          }
        } else {
          lines.push(`${rxns[i]},\\`);
        }
      }
    }
  });

  lines.push('');
  return lines.join('\n');
}

/**
 * List available submechanism paths (/api/submechanisms)
 * Loads from Firestore (users/{uid}/databases/MechanismPathway/records + system catalog fallback)
 */
app.get('/api/submechanisms', authenticateUser, async (req, res) => {
  try {
    const ctx = resolveScopeContext(req);
    const pathways = [];

    const collectFromUid = async (targetUid) => {
      const colRef = firestore.collection(`users/${targetUid}/databases/MechanismPathway/records`);
      const snap = await colRef.select('Name', 'key', 'Title').get();
      snap.forEach(doc => {
        const d = doc.data();
        const name = d.Name || d.key || doc.id;
        if (name && !pathways.includes(name)) {
          pathways.push(name);
        }
      });
    };

    if (ctx.viewScope === 'personal') {
      await collectFromUid(ctx.personalUid);
    } else if (ctx.viewScope === 'system') {
      await collectFromUid(ctx.systemUid);
    } else {
      await collectFromUid(ctx.personalUid);
      if (ctx.systemUid !== ctx.personalUid) {
        await collectFromUid(ctx.systemUid);
      }
    }

    pathways.sort();
    console.log(`[Firestore API /api/submechanisms] Returned ${pathways.length} pathways for uid='${ctx.callerUid}' (scope='${ctx.viewScope}')`);
    res.json(pathways);
  } catch (err) {
    console.error('[Firestore API /api/submechanisms Error]', err.message);
    res.status(err.statusCode || 500).json({ error: err.message });
  }
});

/**
 * Upload Generated Mechanism Artifacts to GCS
 * Option A (Molecule-nested taxonomy):
 * - Submechanisms: users/{uid}/mechanisms/submechanisms/{molecule}/{mechName}/
 * - Combined Mechanisms: users/{uid}/mechanisms/combined/{mechName}/
 * - Tests: users/{uid}/tests/{category}/{mechName}/
 */
async function uploadMechanismArtifacts(uid, mechName, workspaceDir, actualRunRoot = 'read', category = 'submechanisms', molecule = null) {
  const bucket = storage.bucket(BUCKET_NAME);
  let targetCategory = category;
  let mechPrefix = '';

  if (category === 'rxnpattests') {
    targetCategory = 'rxnpattests';
    mechPrefix = `users/${uid}/tests/rxnpattests/${mechName}`;
  } else if (category === 'mechpathtest') {
    targetCategory = 'mechpathtest';
    mechPrefix = `users/${uid}/tests/mechpathtest/${mechName}`;
  } else if (category === 'combined' || category === 'combined_mechanisms') {
    targetCategory = 'combined';
    mechPrefix = `users/${uid}/mechanisms/combined/${mechName}`;
  } else {
    // Option A: submechanisms nested by molecule
    targetCategory = 'submechanisms';
    const safeMol = molecule ? encodeURIComponent(molecule.trim()) : 'general';
    mechPrefix = `users/${uid}/mechanisms/submechanisms/${safeMol}/${mechName}`;
  }

  const filesManifest = [];
  const candidateArtifacts = [];

  const candidates = [
    { ext: '.mech', label: 'Mechanism Reactions (.mech)', fileType: 'mech' },
    { ext: '.sdf', label: 'Molecule Structures (.sdf)', fileType: 'sdf' },
    { ext: '.thm', label: 'Molecule Thermodynamics (.thm)', fileType: 'thm' },
    { ext: '.corrs', label: 'Name Correspondences (.corrs)', fileType: 'corrs' }
  ];

  for (const item of candidates) {
    const filename = `${mechName}${item.ext}`;
    const fileInWs = path.join(workspaceDir, filename);
    const fileInTmp = path.join(REACTROOT, 'tmp', filename);
    let targetPath = null;
    if (fs.existsSync(fileInWs)) {
      targetPath = fileInWs;
    } else if (fs.existsSync(fileInTmp)) {
      targetPath = fileInTmp;
      try { fs.copyFileSync(fileInTmp, fileInWs); } catch (_) {}
    }

    if (targetPath && fs.existsSync(targetPath)) {
      const stats = fs.statSync(targetPath);
      if (stats.size > 0) {
        candidateArtifacts.push({
          filePath: targetPath,
          filename,
          label: item.label,
          fileType: item.fileType,
          sizeBytes: stats.size
        });
      }
    }
  }

  // Check for execution.log
  const logFilePath = path.join(workspaceDir, 'execution.log');
  if (fs.existsSync(logFilePath)) {
    const logStats = fs.statSync(logFilePath);
    if (logStats.size > 0) {
      candidateArtifacts.push({
        filePath: logFilePath,
        filename: 'execution.log',
        label: 'Execution Console Log',
        fileType: 'log',
        sizeBytes: logStats.size
      });
    }
  }

  // Check for .lsr file
  const lsrFilePath = path.join(workspaceDir, `${actualRunRoot}.lsr`);
  if (fs.existsSync(lsrFilePath)) {
    const lsrStats = fs.statSync(lsrFilePath);
    if (lsrStats.size > 0) {
      candidateArtifacts.push({
        filePath: lsrFilePath,
        filename: `${actualRunRoot}.lsr`,
        label: 'Pathway Definition (.lsr)',
        fileType: 'lsr',
        sizeBytes: lsrStats.size
      });
    }
  }

  // Create zip bundle if we have artifacts
  if (candidateArtifacts.length > 0) {
    try {
      const zipFilename = `${mechName}_artifacts.zip`;
      const zipFilePath = path.join(workspaceDir, zipFilename);
      const filesToZip = candidateArtifacts.map(a => `"${path.basename(a.filePath)}"`).join(' ');
      execSync(`zip -j "${zipFilePath}" ${filesToZip}`, { cwd: workspaceDir });
      if (fs.existsSync(zipFilePath)) {
        candidateArtifacts.push({
          filePath: zipFilePath,
          filename: zipFilename,
          label: 'Complete Mechanism Artifacts (.zip)',
          fileType: 'zip',
          sizeBytes: fs.statSync(zipFilePath).size
        });
      }
    } catch (zipErr) {
      console.warn(`[Mechanism Zip Warning] Failed to create zip bundle: ${zipErr.message}`);
    }
  }

  // Upload candidate artifacts to GCS in parallel
  await Promise.all(candidateArtifacts.map(async (art) => {
    const gcsPath = `${mechPrefix}/${art.filename}`;
    try {
      await bucket.upload(art.filePath, {
        destination: gcsPath,
        gzip: art.fileType !== 'zip',
        metadata: {
          contentType: art.fileType === 'zip' ? 'application/zip' : 'text/plain; charset=utf-8'
        }
      });
      const downloadUrl = await getSignedDownloadUrl(BUCKET_NAME, gcsPath);
      filesManifest.push({
        filename: art.filename,
        label: art.label,
        fileType: art.fileType,
        sizeBytes: art.sizeBytes,
        gcsPath: `gs://${BUCKET_NAME}/${gcsPath}`,
        downloadUrl: downloadUrl || buildLogContentUrl(`gs://${BUCKET_NAME}/${gcsPath}`)
      });
    } catch (uploadErr) {
      console.warn(`[Mechanism GCS Upload Error] ${art.filename}: ${uploadErr.message}`);
    }
  }));

  const orderMap = { mech: 1, sdf: 2, thm: 3, corrs: 4, log: 5, lsr: 6, zip: 7 };
  filesManifest.sort((a, b) => (orderMap[a.fileType] || 99) - (orderMap[b.fileType] || 99));

  return {
    storageDirectory: mechPrefix,
    gcsPrefix: `gs://${BUCKET_NAME}/${mechPrefix}/`,
    files: filesManifest
  };
}

/**
 * Register a completed production mechanism into Firestore (users/{uid}/mechanisms/{mechName})
 * Test mechanisms are strictly ignored and not registered.
 */
async function registerStoredMechanism(uid, {
  mechName,
  mechanismType, // 'submechanism' | 'combined'
  source,        // 'submechanism_from_path' | 'combine_submechanisms'
  targetMolecule,
  pathwayName,
  supplement,
  submechanisms,
  storageDirectory,
  filesManifest,
  jobId,
  workspaceDir
}) {
  if (mechanismType === 'test') {
    return null;
  }

  let reactionCount = 0;
  let moleculeCount = 0;

  try {
    const mechFile = path.join(workspaceDir, `${mechName}.mech`);
    if (fs.existsSync(mechFile)) {
      const text = fs.readFileSync(mechFile, 'utf8');
      const lines = text.split('\n');
      reactionCount = lines.filter(l => l.includes('=') && !l.trim().startsWith('%') && !l.trim().startsWith('!')).length;
    }
  } catch (_) {}

  try {
    const sdfFile = path.join(workspaceDir, `${mechName}.sdf`);
    if (fs.existsSync(sdfFile)) {
      const text = fs.readFileSync(sdfFile, 'utf8');
      moleculeCount = (text.match(/\$\$\$\$/g) || []).length;
    }
  } catch (_) {}

  const now = new Date().toISOString();
  const docRef = firestore.collection('users').doc(uid).collection('mechanisms').doc(mechName);

  const mechDoc = {
    mechName,
    mechanismType,
    source,
    targetMolecule: targetMolecule || 'general',
    pathwayName: pathwayName || null,
    supplement: supplement || null,
    submechanisms: Array.isArray(submechanisms) ? submechanisms : [],
    storageDirectory,
    gcsPrefix: `gs://${BUCKET_NAME}/${storageDirectory}/`,
    files: filesManifest || [],
    reactionCount,
    moleculeCount,
    jobId,
    createdAt: now,
    updatedAt: now
  };

  await docRef.set(mechDoc, { merge: true });
  if (uid === SYSTEM_UID) invalidateSystemMechanismsCache();
  console.log(`[Firestore Mechanism Registry] Registered '${mechName}' (type: ${mechanismType}, molecule: ${targetMolecule}, rxns: ${reactionCount}, mols: ${moleculeCount}) for user ${uid}`);
  return mechDoc;
}

// In-memory 4-hour cache of System baseline stored mechanisms + RxnMechanism record names
const SYSTEM_MECH_CACHE_TTL_MS = Number(process.env.SYSTEM_CATALOG_CACHE_TTL_MS || 4 * 60 * 60 * 1000);
let systemMechanismsCache = null; // { mechMap, dbNames, loadedAt }

function invalidateSystemMechanismsCache() {
  systemMechanismsCache = null;
}

/**
 * GET /api/mechanisms/list
 * Returns list of stored production mechanisms for a user, optionally filtered by type or molecule.
 * Caches System baseline mechanisms (4h TTL) with automatic invalidation on System writes and `?forceRefresh=true`.
 */
app.get('/api/mechanisms/list', authenticateUser, async (req, res) => {
  try {
    const ctx = resolveScopeContext(req);
    const { type, targetMolecule } = req.query;
    const forceRefresh = String(req.query.forceRefresh || '').toLowerCase() === 'true';
    console.log(`[GET /api/mechanisms/list] uid='${ctx.callerUid}', scope='${ctx.viewScope}', type='${type || "all"}', targetMolecule='${targetMolecule || "all"}', forceRefresh=${forceRefresh}`);

    const fetchForNamespace = async (targetUid, scopeLabel) => {
      let query = firestore.collection('users').doc(targetUid).collection('mechanisms');
      if (type && type !== 'all') {
        query = query.where('mechanismType', '==', type);
      }
      if (targetMolecule) {
        query = query.where('targetMolecule', '==', targetMolecule);
      }
      const snap = await query.get();
      const map = new Map();
      snap.forEach(doc => {
        const d = doc.data() || {};
        const name = d.mechName || doc.id;
        map.set(name, {
          ...d,
          mechName: name,
          scope: scopeLabel,
          isSystem: scopeLabel === 'system',
          isPersonal: scopeLabel === 'personal',
          overridesSystem: false
        });
      });
      return map;
    };

    const loadDbRecordNames = async (targetUid) => {
      const names = new Set();
      try {
        const snap = await firestore
          .collection(`users/${targetUid}/databases/RxnMechanism/records`)
          .select('Name')
          .get();
        snap.forEach(doc => {
          names.add(doc.id);
          const n = doc.data()?.Name;
          if (n) names.add(String(n));
        });
      } catch (e) {
        console.warn(`[GET /api/mechanisms/list] Could not inspect RxnMechanism records for ${targetUid}: ${e.message}`);
      }
      return names;
    };

    const needSystem = ctx.viewScope === 'all' || ctx.viewScope === 'system';
    const needPersonal = ctx.viewScope === 'all' || ctx.viewScope === 'personal';

    const loadSystemCached = async () => {
      const useCache = (!type || type === 'all') && !targetMolecule;
      if (useCache && !forceRefresh && systemMechanismsCache && (Date.now() - systemMechanismsCache.loadedAt) < SYSTEM_MECH_CACHE_TTL_MS) {
        return { sysMap: systemMechanismsCache.mechMap, sysDbNames: systemMechanismsCache.dbNames };
      }
      const [mechMap, dbNames] = await Promise.all([
        fetchForNamespace(ctx.systemUid, 'system'),
        loadDbRecordNames(ctx.systemUid)
      ]);
      if (useCache) {
        systemMechanismsCache = { mechMap, dbNames, loadedAt: Date.now() };
      }
      return { sysMap: mechMap, sysDbNames: dbNames };
    };

    const [sysBundle, perMap, perDbNames] = await Promise.all([
      needSystem ? loadSystemCached() : Promise.resolve({ sysMap: new Map(), sysDbNames: new Set() }),
      needPersonal ? fetchForNamespace(ctx.personalUid, 'personal') : Promise.resolve(new Map()),
      needPersonal ? loadDbRecordNames(ctx.personalUid) : Promise.resolve(new Set())
    ]);
    const { sysMap, sysDbNames } = sysBundle;

    const merged = new Map();
    if (ctx.viewScope === 'system') {
      sysMap.forEach((v, k) => merged.set(k, { ...v, hasDbRecord: sysDbNames.has(k) }));
    } else if (ctx.viewScope === 'personal') {
      perMap.forEach((v, k) => merged.set(k, { ...v, hasDbRecord: perDbNames.has(k) || sysDbNames.has(k) }));
    } else {
      sysMap.forEach((v, k) => merged.set(k, { ...v, hasDbRecord: sysDbNames.has(k) || perDbNames.has(k) }));
      perMap.forEach((v, k) => {
        merged.set(k, {
          ...v,
          overridesSystem: sysMap.has(k),
          hasDbRecord: perDbNames.has(k) || sysDbNames.has(k)
        });
      });
    }

    const mechs = Array.from(merged.values());
    mechs.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());

    console.log(`[GET /api/mechanisms/list] Returning ${mechs.length} mechanisms for uid='${ctx.callerUid}' (scope='${ctx.viewScope}')`);
    return res.json(mechs);
  } catch (err) {
    console.error('[GET /api/mechanisms/list Error]', err);
    return res.status(err.statusCode || 500).json({ error: err.message });
  }
});

/**
 * GET /api/mechanisms/details
 * Returns detailed record for a specific stored mechanism (Personal -> System fallback).
 */
app.get('/api/mechanisms/details', authenticateUser, async (req, res) => {
  try {
    const ctx = resolveScopeContext(req);
    const mechName = req.query.name;
    if (!mechName) return res.status(400).json({ error: 'Missing required query parameter: name' });

    const namespaces = [];
    if (ctx.viewScope === 'personal') {
      namespaces.push({ uid: ctx.personalUid, scope: 'personal' });
    } else if (ctx.viewScope === 'system') {
      namespaces.push({ uid: ctx.systemUid, scope: 'system' });
    } else {
      namespaces.push({ uid: ctx.personalUid, scope: 'personal' });
      if (ctx.systemUid !== ctx.personalUid) {
        namespaces.push({ uid: ctx.systemUid, scope: 'system' });
      }
    }

    for (const ns of namespaces) {
      const doc = await firestore.collection('users').doc(ns.uid).collection('mechanisms').doc(mechName).get();
      if (doc.exists) {
        return res.json({
          ...doc.data(),
          scope: ns.scope
        });
      }
    }

    return res.status(404).json({ error: `Mechanism '${mechName}' not found in registry.` });
  } catch (err) {
    console.error('[GET /api/mechanisms/details Error]', err);
    return res.status(err.statusCode || 500).json({ error: err.message });
  }
});

/**
 * DELETE /api/mechanisms
 * Deletes a registered mechanism document from Firestore and purges its artifacts from GCS.
 */
app.delete('/api/mechanisms', authenticateUser, async (req, res) => {
  try {
    const ctx = resolveScopeContext(req);
    const uid = ctx.targetWriteUid;
    const mechName = req.body?.name || req.body?.mechName || req.query?.name || req.query?.mechName;
    if (!mechName) return res.status(400).json({ error: 'Missing required field: mechName' });

    const docRef = firestore.collection('users').doc(uid).collection('mechanisms').doc(mechName);
    const docSnap = await docRef.get();

    if (docSnap.exists) {
      const data = docSnap.data();
      const storageDir = data.storageDirectory;
      if (storageDir && storageDir.startsWith(`users/${uid}/`)) {
        const safePrefix = storageDir.endsWith('/') ? storageDir : `${storageDir}/`;
        console.log(`[Delete Mechanism] Purging GCS prefix: ${safePrefix}`);
        await storage.bucket(BUCKET_NAME).deleteFiles({ prefix: safePrefix }).catch(e => {
          console.warn(`[GCS Purge Warning] ${e.message}`);
        });
      }
      await docRef.delete();
      if (ctx.isSystemWrite || uid === SYSTEM_UID) {
        invalidateSystemMechanismsCache();
        scopedResolver.invalidateSystemSummaryCache('RxnMechanism');
      }
      console.log(`[Delete Mechanism] Deleted Firestore document: users/${uid}/mechanisms/${mechName}`);
    }

    return res.json({ success: true, deleted: mechName, scope: ctx.isSystemWrite ? 'system' : 'personal' });
  } catch (err) {
    console.error('[DELETE /api/mechanisms Error]', err);
    return res.status(err.statusCode || 500).json({ error: err.message });
  }
});

/**
 * Parse output/log text for missing reaction pattern error messages:
 * e.g. "ERROR: Reaction Pattern Not Found: 'OlefinToAldehydeDecomp-(hh)(rh)'"
 */
function extractMissingReactionPatterns(text) {
  if (!text || typeof text !== 'string') return [];
  const missing = [];
  const rxnPatRegex = /ERROR:\s*Reaction\s+Pattern\s+Not\s+Found:\s*['"]?([^'"\r\n]+)['"]?/gi;
  let match;
  while ((match = rxnPatRegex.exec(text)) !== null) {
    if (match[1] && match[1].trim()) {
      const name = match[1].trim();
      if (!missing.includes(name)) {
        missing.push(name);
      }
    }
  }
  return missing;
}

/**
 * Run submechanism from path (/api/run-submechanism)
 * Loads pathway definition from Firestore or on-disk .lsr fallback
 */
app.post('/api/run-submechanism', authenticateUser, async (req, res) => {
  const { molecule, rootName, supplement, runRoot } = req.body;
  const customMechName = req.body.mechName;
  const explicitLsrContent = req.body.lsrContent;
  const preferDisk = Boolean(req.body.preferDisk);
  const rawCategory = req.body.category;
  const targetCategory = (rawCategory === 'rxnpattests' || rawCategory === 'mechpathtest')
    ? rawCategory
    : 'mechanisms';
  const uid = resolveEffectiveJobUid(req);
  const sessionId = req.body.sessionId || req.headers['x-session-id'] || 'default_session';
  const activeTempSessionId = req.body.tempSessionId || req.headers['x-react-temp-session'] || null;
  if (activeTempSessionId && tempMoleculeStore) {
    try {
      const touchCtx = resolveScopeContext(req);
      tempMoleculeStore.touchSession(touchCtx.personalUid, activeTempSessionId).catch(() => {});
    } catch (_) {}
  }
  const jobId = resolveJobId(req, 'job');
  const workspaceDir = path.join('/tmp', 'reactcloud', 'users', uid, jobId);

  console.log(`\n================================================================================`);
  console.log(`[RunSubmechanism] === Incoming Request [Job: ${jobId}] ===`);
  console.log(`  User UID:      ${uid}`);
  console.log(`  Molecule:      ${molecule}`);
  console.log(`  RootName:      ${rootName}`);
  console.log(`  CustomMech:    ${customMechName || '(auto)'}`);
  console.log(`  Supplement:    ${supplement || '(none)'}`);
  console.log(`  RunRoot:       ${runRoot || 'read'}`);
  console.log(`  Category:      ${targetCategory}`);
  console.log(`  Explicit LSR:  ${explicitLsrContent ? `${explicitLsrContent.length} chars` : '(none)'}`);
  console.log(`  Prefer Disk:   ${preferDisk}`);
  console.log(`================================================================================`);

  if (!molecule || !rootName) {
    console.warn(`[RunSubmechanism 400] Missing required parameters: molecule='${molecule}', rootName='${rootName}'`);
    return res.status(400).json({
      error: "Request body must contain non-empty 'molecule' and 'rootName' fields.",
      received: { molecule, rootName }
    });
  }

  const mechName = (customMechName && customMechName.trim())
    ? customMechName.trim()
    : `${molecule}-${rootName}`;

  const cleanRootName = path.basename(rootName.replace(/\.lsr$/i, ''));
  const actualRunRoot = runRoot || 'read';
  const initialMolecules = (supplement && supplement.trim())
    ? `${molecule},${supplement.trim()}`
    : molecule;

  try {
    console.log(`[RunSubmechanism 1/5] Hydrating workspace at '${workspaceDir}'...`);
    await hydrateUserWorkspace(uid, workspaceDir);
    console.log(`[RunSubmechanism 1/5] Workspace hydrated successfully.`);

    const categorySubdir = targetCategory === 'mechanisms' ? 'submechanisms' : targetCategory;
    const searchDirs = [
      path.join(REACTROOT, 'data', 'mechs', categorySubdir, `${cleanRootName}.lsr`),
      path.join(REACTROOT, 'data', 'mechs', categorySubdir, cleanRootName),
      path.join(REACTROOT, 'data', 'mechs', 'submechanisms', `${cleanRootName}.lsr`),
      path.join(REACTROOT, 'data', 'mechs', 'submechanisms', cleanRootName),
      path.join(REACTROOT, 'data', 'mechs', 'rxnpattests', `${cleanRootName}.lsr`),
      path.join(REACTROOT, 'data', 'mechs', 'mechpathtest', `${cleanRootName}.lsr`),
      path.join(REACTROOT, 'data', `${cleanRootName}.lsr`),
      path.join(REACTROOT, 'data', cleanRootName),
      path.join(REACTROOT, 'tmp', `${cleanRootName}.lsr`),
      path.join(workspaceDir, `${cleanRootName}.lsr`),
      path.join(REACTROOT, 'data', 'runs', `${cleanRootName}.lsr`),
      path.join(REACTROOT, 'data', 'mechs', 'submechanism-orig', `${cleanRootName}.lsr`)
    ];

    const findLsrOnDisk = () => {
      for (const cand of searchDirs) {
        const candExists = fs.existsSync(cand) && fs.statSync(cand).isFile();
        if (candExists) return cand;
      }
      return null;
    };

    const fetchPathwayFromFirestore = async () => {
      const scopeCtx = resolveScopeContext(req);
      const searchUids = [scopeCtx.personalUid];
      if (scopeCtx.systemUid !== scopeCtx.personalUid) {
        searchUids.push(scopeCtx.systemUid);
      }
      for (const targetUid of searchUids) {
        const colRef = firestore.collection(`users/${targetUid}/databases/MechanismPathway/records`);
        let docSnap = await colRef.doc(cleanRootName).get();
        if (docSnap.exists) {
          console.log(`  -> Found pathway document directly by ID: users/${targetUid}/databases/MechanismPathway/records/${cleanRootName}`);
          return docSnap.data();
        }
        let querySnap = await colRef.where('Name', '==', cleanRootName).limit(1).get();
        if (querySnap.empty) {
          querySnap = await colRef.where('key', '==', cleanRootName).limit(1).get();
        }
        if (!querySnap.empty) {
          console.log(`  -> Found pathway document by Name/key query in users/${targetUid}: doc ID '${querySnap.docs[0].id}'`);
          return querySnap.docs[0].data();
        }
      }
      return null;
    };

    let lsrContent = '';
    let lsrSource = '';

    if (explicitLsrContent && typeof explicitLsrContent === 'string' && explicitLsrContent.trim().length > 0) {
      lsrContent = explicitLsrContent.trim();
      lsrSource = 'Request Payload (explicit lsrContent)';
      console.log(`[RunSubmechanism 2/5] Using explicit LSR content from request payload (${lsrContent.length} chars).`);
    } else if (preferDisk) {
      console.log(`[RunSubmechanism 2/5] preferDisk=true: Checking on-disk locations for '${cleanRootName}.lsr'...`);
      const diskPath = findLsrOnDisk();
      if (diskPath) {
        lsrContent = fs.readFileSync(diskPath, 'utf8');
        lsrSource = `Disk (${diskPath})`;
        console.log(`[RunSubmechanism 2/5] Successfully loaded LSR from disk: ${diskPath} (${lsrContent.length} chars).`);
      } else {
        console.log(`[RunSubmechanism 2/5] '${cleanRootName}.lsr' not found on disk. Checking Firestore fallback...`);
        const pathwayData = await fetchPathwayFromFirestore();
        if (pathwayData) {
          lsrContent = generateLsrFromReadChainSet(pathwayData);
          lsrSource = 'Firestore (fallback)';
          console.log(`[RunSubmechanism 2/5] Successfully resolved pathway from Firestore (${lsrContent.length} chars).`);
        }
      }
    } else {
      console.log(`[RunSubmechanism 2/5] Searching Firestore for pathway '${cleanRootName}'...`);
      const pathwayData = await fetchPathwayFromFirestore();
      if (pathwayData) {
        lsrContent = generateLsrFromReadChainSet(pathwayData);
        lsrSource = 'Firestore';
        console.log(`[RunSubmechanism 2/5] Successfully resolved pathway from Firestore. Generating standard .lsr syntax (${lsrContent.length} chars).`);
      } else {
        console.log(`[RunSubmechanism 2/5] Pathway '${cleanRootName}' not found in Firestore. Checking on-disk fallback locations...`);
        const diskPath = findLsrOnDisk();
        if (diskPath) {
          lsrContent = fs.readFileSync(diskPath, 'utf8');
          lsrSource = `Disk (${diskPath})`;
          console.log(`[RunSubmechanism 2/5] Successfully loaded LSR from disk: ${diskPath} (${lsrContent.length} chars).`);
        }
      }
    }

    if (!lsrContent) {
      console.error(`[RunSubmechanism 404 Not Found] Pathway '${cleanRootName}' could NOT be found in request payload, Firestore, or on disk.`);
      cleanupWorkspace(workspaceDir);
      return res.status(404).json({
        error: `Mechanism pathway '${cleanRootName}' not found in Firestore database (users/${uid}/databases/MechanismPathway/records) nor as a .lsr file on disk.`,
        searchedRootName: cleanRootName,
        uid,
        searchedDiskLocations: searchDirs
      });
    }

    // Clean up any stale mechanism artifacts for this mechName in workspaceDir and REACTROOT/tmp
    const candidateExts = ['.mech', '.sdf', '.thm', '.corrs', '.out'];
    for (const ext of candidateExts) {
      const wsStale = path.join(workspaceDir, `${mechName}${ext}`);
      if (fs.existsSync(wsStale)) {
        try { fs.unlinkSync(wsStale); } catch (_) {}
      }
      const tmpStale = path.join(REACTROOT, 'tmp', `${mechName}${ext}`);
      if (fs.existsSync(tmpStale)) {
        try { fs.unlinkSync(tmpStale); } catch (_) {}
      }
    }

    // 2. Hydrate ephemeral workspace for chemdb execution
    console.log(`[RunSubmechanism 3/5] Writing LSR and input template files for chemdb...`);
    const writeLsrSafe = (filePath, contentStr) => {
      try {
        if (fs.existsSync(filePath) && fs.lstatSync(filePath).isSymbolicLink()) {
          fs.unlinkSync(filePath);
        }
        fs.mkdirSync(path.dirname(filePath), { recursive: true });
        fs.writeFileSync(filePath, contentStr, 'utf8');
      } catch (e) {
        console.warn(`[RunSubmechanism LSR Write Warning] ${filePath}: ${e.message}`);
      }
    };
    writeLsrSafe(path.join(workspaceDir, `${actualRunRoot}.lsr`), lsrContent);
    writeLsrSafe(path.join(workspaceDir, `${cleanRootName}.lsr`), lsrContent);
    writeLsrSafe(path.join(workspaceDir, 'data', `${actualRunRoot}.lsr`), lsrContent);
    writeLsrSafe(path.join(workspaceDir, 'data', `${cleanRootName}.lsr`), lsrContent);
    writeLsrSafe(path.join(REACTROOT, 'data', `${actualRunRoot}.lsr`), lsrContent);
    const tmpDir = path.join(REACTROOT, 'tmp');
    fs.mkdirSync(tmpDir, { recursive: true });
    writeLsrSafe(path.join(tmpDir, `${actualRunRoot}.lsr`), lsrContent);

    const templatePath = path.join(REACTROOT, 'programs', 'inputs', 'CallChain.inp');
    if (!fs.existsSync(templatePath)) {
      throw new Error(`CallChain.inp template file missing at ${templatePath}`);
    }
    const useExplicitOrDisk = Boolean((explicitLsrContent && explicitLsrContent.trim()) || preferDisk);
    const transformRxnTarget = useExplicitOrDisk ? actualRunRoot : cleanRootName;
    let callChainTemplate = fs.readFileSync(templatePath, 'utf8');
    callChainTemplate = callChainTemplate.split('XXXXXXXXXX').join(initialMolecules);
    callChainTemplate = callChainTemplate.split('YYYYYYYYYY').join(mechName);
    callChainTemplate = callChainTemplate.split('ZZZZZZZZZZ').join(transformRxnTarget);

    const jobInpFile = path.join(workspaceDir, `${actualRunRoot}.api.inp`);
    fs.writeFileSync(jobInpFile, callChainTemplate);

    let stdout = '';
    let stderr = '';
    const logFilePath = path.join(workspaceDir, 'execution.log');
    const logStream = fs.createWriteStream(logFilePath, { flags: 'a' });

    const lsrLogNote = `[Submechanism Run] Target Molecule: ${molecule}, Supplement: ${supplement || 'none'}, Pathway: ${cleanRootName} (Source: ${lsrSource}), Mechanism: ${mechName}\n`;
    logStream.write(lsrLogNote);
    stdout += lsrLogNote;

    const commandDir = path.join(REACTROOT, 'command');
    const staticFile = path.join(REACTROOT, 'data', 'stat-inf.dat');
    const startTime = Date.now();

    if (!fs.existsSync(CHEMDB_BIN)) {
      throw new Error(`chemdb binary missing at ${CHEMDB_BIN}. Build with 'make chemdb' in REACTCLOUD.`);
    }

    const initialWorkspaceFiles = new Set(fs.readdirSync(workspaceDir));

    console.log(`[RunSubmechanism 4/5] Spawning chemdb binary: ${CHEMDB_BIN}`);
    console.log(`  Args: [${actualRunRoot}, 0, ${commandDir}, ${staticFile}]`);
    console.log(`  Working directory: ${workspaceDir}`);

    const jobHandle = jobControl.registerJob({
      jobId,
      uid,
      label: `Submechanism: ${mechName}`,
      isAdmin: Boolean(req.user?.isAdmin),
      softCheckpointMs: req.effectiveQuota?.softCheckpointSec ? req.effectiveQuota.softCheckpointSec * 1000 : undefined,
      hardTimeoutMs: req.effectiveQuota?.hardJobTimeoutSec ? req.effectiveQuota.hardJobTimeoutSec * 1000 : undefined
    });
    jobHandle.attachHttpDisconnect(res);

    const child = spawn(CHEMDB_BIN, [actualRunRoot, '0', commandDir, staticFile], {
      cwd: workspaceDir,
      detached: true,
      env: {
        ...process.env,
        REACTROOT,
        CCROOT: REACTROOT,
        REACT_USER_ID: uid,
        REACT_USER_UID: uid,
        REACT_SESSION_ID: sessionId,
        REACT_IPC_SECRET: INTERNAL_IPC_SECRET,
        GCS_BUCKET: BUCKET_NAME
      }
    });
    jobHandle.attachChild(child);

    console.log(`  -> chemdb child process spawned with PID: ${child.pid}`);

    child.on('error', spawnErr => {
      console.error(`[RunSubmechanism Chemdb Spawn Error] PID ${child?.pid}:`, spawnErr);
    });

    child.stdin.write(callChainTemplate);
    child.stdin.end();

    const MAX_MEM_LOG_BYTES = 5 * 1024 * 1024;
    child.stdout.on('data', data => {
      jobHandle.recordOutput(data.length);
      const str = data.toString();
      if (stdout.length < MAX_MEM_LOG_BYTES) {
        stdout += str.slice(0, MAX_MEM_LOG_BYTES - stdout.length);
      }
      logStream.write(str);
    });
    child.stderr.on('data', data => {
      jobHandle.recordOutput(data.length);
      const str = data.toString();
      if (stderr.length < MAX_MEM_LOG_BYTES) {
        stderr += str.slice(0, MAX_MEM_LOG_BYTES - stderr.length);
      }
      logStream.write(str);
    });

    child.on('close', async (exitCode, signal) => {
      await new Promise(resolve => logStream.end(resolve));
      const term = jobHandle.getTermination();
      jobHandle.finish(term.terminated ? undefined : 'completed');
      const elapsed = Date.now() - startTime;
      const effectiveExitCode = term.terminated ? (term.reason === 'HARD_TIMEOUT' ? 124 : 130) : ((exitCode !== null) ? exitCode : (signal ? 139 : 1));
      console.log(`[RunSubmechanism 5/5] chemdb process (PID ${child.pid}) finished in ${elapsed}ms with exitCode: ${exitCode}, signal: ${signal} (effectiveExitCode: ${effectiveExitCode}, peakRAM: ${term.peakMemoryMB}MB)`);
      if (term.terminated && term.message) {
        stderr += `\n[JobControl] ${term.message}\n`;
        stdout += `\n[JobControl] ${term.message}\n`;
      } else if (signal) {
        const sigMsg = `\n[Process Error] chemdb terminated by signal: ${signal}\n`;
        stderr += sigMsg;
        stdout += sigMsg;
      }
      if (stderr && stderr.trim()) {
        console.warn(`  -> chemdb stderr output (${stderr.length} chars):\n${stderr.substring(0, 500)}`);
      }

      // Upload generated artifacts to GCS under users/{uid}/{targetCategory}/{mechName}/
      console.log(`[RunSubmechanism 5/5] Collecting and uploading generated mechanism artifacts (category: ${targetCategory})...`);
      const artifactResult = await uploadMechanismArtifacts(uid, mechName, workspaceDir, actualRunRoot, targetCategory, molecule).catch(err => {
        console.warn(`[Mechanism Upload Warning]: ${err.message}`);
        return { storageDirectory: `users/${uid}/${targetCategory}/${mechName}`, gcsPrefix: '', files: [] };
      });
      console.log(`  -> Mechanism artifacts processed: ${artifactResult.files.length} files available in ${artifactResult.storageDirectory}.`);

      // Register into Firestore if this is a genuine submechanism (not a test) and exit code is 0
      const isTestRun = targetCategory === 'rxnpattests' || targetCategory === 'mechpathtest';
      if (!isTestRun && effectiveExitCode === 0) {
        await registerStoredMechanism(uid, {
          mechName,
          mechanismType: 'submechanism',
          source: 'submechanism_from_path',
          targetMolecule: molecule,
          pathwayName: cleanRootName,
          supplement: supplement || null,
          storageDirectory: artifactResult.storageDirectory,
          filesManifest: artifactResult.files,
          jobId,
          workspaceDir
        }).catch(err => console.warn(`[Register Submechanism Warning]: ${err.message}`));
      }

      // Fallback combined text if GCS files are not present
      let combinedOutput = '';
      const readDetail = (ext, title) => {
        const fileInWs = path.join(workspaceDir, `${mechName}${ext}`);
        const fileInTmp = path.join(REACTROOT, 'tmp', `${mechName}${ext}`);
        let content = '';
        if (fs.existsSync(fileInWs)) {
          content = fs.readFileSync(fileInWs, 'utf8');
        } else if (fs.existsSync(fileInTmp)) {
          content = fs.readFileSync(fileInTmp, 'utf8');
        }
        if (content && content.trim()) {
          combinedOutput += `--- ${title} ---\n` + content + '\n\n';
        }
      };

      readDetail('.mech', 'Mechanism Reactions');
      readDetail('.sdf', 'Molecule Structures');
      readDetail('.thm', 'Molecule Thermodynamics');
      readDetail('.corrs', 'Name Correspondences');
      combinedOutput += `--- Execution Log ---\n` + stdout;

      const outputMsg = (artifactResult.files && artifactResult.files.length > 0)
        ? `[Submechanism Generated: ${mechName}] Artifacts stored in Cloud Storage: ${artifactResult.storageDirectory} (${artifactResult.files.length} files).`
        : combinedOutput;

      const resError = (effectiveExitCode !== 0)
        ? (stderr.trim() || `Submechanism run exited with code ${effectiveExitCode}${signal ? ` (Signal: ${signal})` : ''}`)
        : (stderr.trim() || undefined);

      const missingRxnPats = extractMissingReactionPatterns(stdout + '\n' + stderr);
      if (missingRxnPats.length > 0) {
        console.warn(`[RunSubmechanism] Missing reaction patterns found in log (${missingRxnPats.length}):`, missingRxnPats);
      }

      console.log(`[RunSubmechanism Complete] Sending response for '${mechName}' (effectiveExitCode: ${effectiveExitCode}, error: ${resError || 'none'}, missingRxnPats: ${missingRxnPats.length}).`);

      res.json({
        molecule,
        rootName,
        mechName,
        category: targetCategory,
        exitCode: effectiveExitCode,
        signal: signal || null,
        storageDirectory: artifactResult.storageDirectory,
        gcsPrefix: artifactResult.gcsPrefix,
        files: artifactResult.files,
        output: outputMsg,
        combinedOutput: combinedOutput,
        executionLog: stdout,
        missingReactionPatterns: missingRxnPats,
        error: resError
      });

      const classification = classifyJob(req.body, callChainTemplate, '');
      persistUserWorkspace(uid, sessionId, workspaceDir, jobId, classification, [], {
        mechName,
        molecule,
        rootName,
        storageDirectory: artifactResult.storageDirectory,
        files: artifactResult.files
      }, initialWorkspaceFiles)
        .catch(e => console.warn(`[GCS Persist Warning] ${e.message}`))
        .finally(() => cleanupWorkspace(workspaceDir));
    });
  } catch (err) {
    console.error(`[RunSubmechanism Fatal Error] ${err.message}`, err.stack);
    cleanupWorkspace(workspaceDir);
    return res.status(500).json({
      error: `Internal server error in run-submechanism: ${err.message}`,
      stack: err.stack,
      rootName,
    });
  }
});

/**
 * Run combine submechanisms task (/api/run-combine-submechanisms)
 */
app.post('/api/run-combine-submechanisms', authenticateUser, async (req, res) => {
  const { rootName, mechName, submechanisms } = req.body;
  if (!rootName || !mechName || !Array.isArray(submechanisms) || submechanisms.length === 0) {
    return res.status(400).json({ error: "Request body must contain 'rootName', 'mechName', and non-empty 'submechanisms' array." });
  }

  const uid = resolveEffectiveJobUid(req);
  const sessionId = req.body.sessionId || req.headers['x-session-id'] || 'default_session';
  const activeTempSessionId = req.body.tempSessionId || req.headers['x-react-temp-session'] || null;
  if (activeTempSessionId && tempMoleculeStore) {
    try {
      const touchCtx = resolveScopeContext(req);
      tempMoleculeStore.touchSession(touchCtx.personalUid, activeTempSessionId).catch(() => {});
    } catch (_) {}
  }
  const jobId = resolveJobId(req, 'job');
  const workspaceDir = path.join('/tmp', 'reactcloud', 'users', uid, jobId);
  const jobHandle = jobControl.registerJob({
    jobId,
    uid,
    label: `Combine Mechanisms: ${mechName}`,
    isAdmin: Boolean(req.user?.isAdmin),
    softCheckpointMs: req.effectiveQuota?.softCheckpointSec ? req.effectiveQuota.softCheckpointSec * 1000 : undefined,
    hardTimeoutMs: req.effectiveQuota?.hardJobTimeoutSec ? req.effectiveQuota.hardJobTimeoutSec * 1000 : undefined
  });
  jobHandle.attachHttpDisconnect(res);

  try {
    await hydrateUserWorkspace(uid, workspaceDir);

    const cleanSubmechs = submechanisms.map(s => String(s || '').trim()).filter(Boolean);
    if (cleanSubmechs.length === 0) {
      jobHandle.finish('error');
      cleanupWorkspace(workspaceDir);
      return res.status(400).json({ error: "No valid non-empty mechanism names in 'submechanisms'." });
    }
    const cleanRootName = String(rootName || 'combine').trim().replace(/[^A-Za-z0-9._-]/g, '_') || 'combine';
    const cleanMechName = String(mechName || '').trim();

    // Pre-flight check: verify every requested submechanism exists in databases/RxnMechanism/records
    const scopeCtx = resolveScopeContext(req);
    const existenceChecks = await Promise.all(
      cleanSubmechs.map(async (name) => {
        const chk = await scopedResolver.recordExists(scopeCtx, { dbName: 'RxnMechanism', key: name });
        return { name, exists: chk.exists };
      })
    );
    const missingFromDb = existenceChecks.filter(c => !c.exists).map(c => c.name);
    if (missingFromDb.length > 0) {
      jobHandle.finish('error');
      cleanupWorkspace(workspaceDir);
      return res.status(400).json({
        error: `Cannot combine: ${missingFromDb.length} mechanism(s) are missing their RxnMechanism database record (${missingFromDb.join(', ')}). Regenerate them via 'Generate Missing Mechanisms' or 'Submechanism from Path' first so their full database records are stored.`,
        missingDbMechanisms: missingFromDb
      });
    }

    const initialWorkspaceFiles = new Set(fs.readdirSync(workspaceDir));

    // Write <cleanRootName>.lst (one submechanism name per line, read by RetrieveMechanismsFromDatabase)
    const listFilePath = path.join(workspaceDir, `${cleanRootName}.lst`);
    fs.writeFileSync(listFilePath, cleanSubmechs.join('\n') + '\n', 'utf8');

    const templatePath = path.join(REACTROOT, 'programs', 'inputs', 'CombineMechanisms.inp');
    let templateContent = fs.readFileSync(templatePath, 'utf8');
    // XXXXXXXXXX = RootMechName (prefix of <RootMechName>.lst), YYYYYYYYYY = target MechanismName
    templateContent = templateContent.split('XXXXXXXXXX').join(cleanRootName);
    templateContent = templateContent.split('YYYYYYYYYY').join(cleanMechName);

    const jobInpFile = path.join(workspaceDir, 'combine.inp');
    fs.writeFileSync(jobInpFile, templateContent, 'utf8');

    let stdout = '';
    let stderr = '';
    const logFilePath = path.join(workspaceDir, 'execution.log');
    const logStream = fs.createWriteStream(logFilePath, { flags: 'a' });

    const commandDir = path.join(REACTROOT, 'command');
    const staticFile = path.join(REACTROOT, 'data', 'stat-inf.dat');
    const startTime = Date.now();
    const MAX_MEM_LOG_BYTES = 5 * 1024 * 1024;

    const chemdbEnv = {
      ...process.env,
      REACTROOT,
      CCROOT: REACTROOT,
      REACT_USER_ID: uid,
      REACT_USER_UID: uid,
      REACT_SESSION_ID: sessionId,
      REACT_IPC_SECRET: INTERNAL_IPC_SECRET,
      GCS_BUCKET: BUCKET_NAME
    };

    const runChemdbStep = (stepName, stdinText) => new Promise((resolve) => {
      if (jobHandle.isTerminated()) {
        return resolve({ exitCode: 130, signal: 'SIGTERM' });
      }
      const banner = `\n=== [CombineMechanisms Step: ${stepName}] ===\n`;
      if (stdout.length < MAX_MEM_LOG_BYTES) stdout += banner;
      logStream.write(banner);

      const child = spawn(CHEMDB_BIN, ['read', '0', commandDir, staticFile], {
        cwd: workspaceDir,
        detached: true,
        env: chemdbEnv
      });
      jobHandle.attachChild(child);
      child.stdin.write(stdinText);
      child.stdin.end();

      child.stdout.on('data', data => {
        jobHandle.recordOutput(data.length);
        const str = data.toString();
        if (stdout.length < MAX_MEM_LOG_BYTES) {
          stdout += str.slice(0, MAX_MEM_LOG_BYTES - stdout.length);
        }
        logStream.write(str);
      });
      child.stderr.on('data', data => {
        jobHandle.recordOutput(data.length);
        const str = data.toString();
        if (stderr.length < MAX_MEM_LOG_BYTES) {
          stderr += str.slice(0, MAX_MEM_LOG_BYTES - stderr.length);
        }
        logStream.write(str);
      });
      child.on('error', err => {
        const msg = `\n[Process Spawn Error (${stepName})]: ${err.message}\n`;
        stderr += msg;
        logStream.write(msg);
        resolve({ exitCode: 1, signal: null });
      });
      child.on('close', (exitCode, signal) => {
        resolve({ exitCode, signal });
      });
    });

    // Step 1: Retrieve mechanisms listed in <cleanRootName>.lst and Combine into <cleanMechName> in DB
    const step1 = await runChemdbStep('Combine', templateContent);
    let effectiveExitCode = (step1.exitCode !== null) ? step1.exitCode : (step1.signal ? 139 : 1);
    let signal = step1.signal || null;

    if (signal) {
      const sigMsg = `\n[Process Error] chemdb (Combine) terminated by signal: ${signal}\n`;
      stderr += sigMsg;
      stdout += sigMsg;
      logStream.write(sigMsg);
    }

    // Step 2: Print out <cleanMechName>.{mech,thm,sdf,corrs} from DB (mirrors printoutmech.sh + StandardMeta)
    const combineActuallyRan = stdout.includes('Maximum Number of Molecules,Reactions:') || stdout.includes('StoreElement completed');
    let combineFailureReason = null;

    if (effectiveExitCode === 0 && !combineActuallyRan) {
      effectiveExitCode = 1;
      combineFailureReason = `Combine did not execute (chemdb exited during Retrieve). Check execution.log to verify all submechanisms exist in RxnMechanism.`;
      stderr += `\n[Combine Error] ${combineFailureReason}\n`;
      logStream.write(`\n[Combine Error] ${combineFailureReason}\n`);
    }

    if (effectiveExitCode === 0) {
      const printListPath = path.join(workspaceDir, `${cleanMechName}.lst`);
      fs.writeFileSync(printListPath, `${cleanMechName}\n`, 'utf8');
      const printInp = [
        'Mol',
        'Parameters',
        'RootMolName',
        'Input',
        'StandardMeta',
        'Quit',
        'Quit',
        'MetaAtoms',
        'Read',
        'Quit',
        'Quit',
        'CreateOpenClose',
        'Start',
        'Quit',
        'DbaseOps',
        'Mechanisms',
        'Parameters',
        'MechDirectory',
        'Input',
        '.',
        'Quit',
        'RootMechName',
        'Input',
        cleanMechName,
        'Quit',
        'Quit',
        'Retrieve',
        'Print',
        'Quit',
        'Quit',
        'Quit',
        ''
      ].join('\n');
      fs.writeFileSync(path.join(workspaceDir, 'print_combined.inp'), printInp, 'utf8');

      const step2 = await runChemdbStep('Print Combined Artifacts', printInp);
      const step2Code = (step2.exitCode !== null) ? step2.exitCode : (step2.signal ? 139 : 1);
      if (step2.signal) {
        signal = step2.signal;
        const sigMsg = `\n[Process Error] chemdb (Print) terminated by signal: ${step2.signal}\n`;
        stderr += sigMsg;
        stdout += sigMsg;
        logStream.write(sigMsg);
      }
      if (step2Code !== 0) {
        effectiveExitCode = step2Code;
      }
    }

    await new Promise(resolve => logStream.end(resolve));
    const term = jobHandle.getTermination();
    jobHandle.finish(term.terminated ? undefined : 'completed');
    if (term.terminated && term.message) {
      effectiveExitCode = term.reason === 'HARD_TIMEOUT' ? 124 : 130;
      combineFailureReason = term.message;
      stderr += `\n[JobControl] ${term.message}\n`;
    }
    const elapsed = Date.now() - startTime;

    // Upload generated artifacts to GCS under users/{uid}/mechanisms/combined/{cleanMechName}/
    const artifactResult = await uploadMechanismArtifacts(uid, cleanMechName, workspaceDir, 'combine', 'combined', null).catch(err => {
      console.warn(`[Combine Upload Warning]: ${err.message}`);
      return { storageDirectory: `users/${uid}/mechanisms/combined/${cleanMechName}`, gcsPrefix: '', files: [] };
    });

    // Verify mechanism files (.mech/.sdf/.thm/.corrs) were actually produced before marking success
    const producedMechFiles = (artifactResult.files || []).filter(f => ['mech', 'sdf', 'thm', 'corrs'].includes(f.fileType));
    if (effectiveExitCode === 0 && producedMechFiles.length === 0) {
      effectiveExitCode = 1;
      combineFailureReason = `Combined mechanism '${cleanMechName}' did not produce any mechanism files (.mech/.sdf/.thm/.corrs). Check execution.log for details.`;
      stderr += `\n[Combine Error] ${combineFailureReason}\n`;
    }

    console.log(`[Combine Run Complete] ${jobId} finished in ${elapsed}ms (effectiveExitCode: ${effectiveExitCode}, signal: ${signal}, mechFiles: ${producedMechFiles.length}, totalFiles: ${(artifactResult.files || []).length})`);

    if (effectiveExitCode === 0) {
      await registerStoredMechanism(uid, {
        mechName: cleanMechName,
        mechanismType: 'combined',
        source: 'combine_submechanisms',
        targetMolecule: 'combined',
        pathwayName: cleanRootName,
        submechanisms: cleanSubmechs,
        storageDirectory: artifactResult.storageDirectory,
        filesManifest: artifactResult.files,
        jobId,
        workspaceDir
      }).catch(err => console.warn(`[Register Combined Mechanism Warning]: ${err.message}`));
    }

    const resError = (effectiveExitCode !== 0)
      ? (combineFailureReason || stderr.trim() || `Combine submechanisms exited with code ${effectiveExitCode}${signal ? ` (Signal: ${signal})` : ''}`)
      : (stderr.trim() || undefined);

    const missingRxnPats = extractMissingReactionPatterns(stdout + '\n' + stderr);
    if (missingRxnPats.length > 0) {
      console.warn(`[CombineSubmechanisms] Missing reaction patterns found in log (${missingRxnPats.length}):`, missingRxnPats);
    }

    res.json({
      jobId,
      rootName: cleanRootName,
      mechName: cleanMechName,
      count: cleanSubmechs.length,
      exitCode: effectiveExitCode,
      signal: signal || null,
      terminated: term.terminated,
      terminationReason: term.reason,
      peakMemoryMB: term.peakMemoryMB,
      storageDirectory: artifactResult.storageDirectory,
      gcsPrefix: artifactResult.gcsPrefix,
      files: artifactResult.files,
      output: `[Combined Mechanism Generated: ${cleanMechName}] Artifacts stored in Cloud Storage: ${artifactResult.storageDirectory} (${artifactResult.files.length} files).`,
      executionLog: stdout,
      missingReactionPatterns: missingRxnPats,
      error: resError
    });

    const classification = classifyJob(req.body, templateContent, '');
    persistUserWorkspace(uid, sessionId, workspaceDir, jobId, classification, [], {
      mechName: cleanMechName,
      rootName: cleanRootName,
      submechanisms: cleanSubmechs,
      storageDirectory: artifactResult.storageDirectory,
      files: artifactResult.files
    }, initialWorkspaceFiles)
      .catch(e => console.warn(`[GCS Persist Warning] ${e.message}`))
      .finally(() => cleanupWorkspace(workspaceDir));
  } catch (err) {
    jobHandle.finish('error');
    cleanupWorkspace(workspaceDir);
    return res.status(500).json({ error: err.message });
  }
});

/**
 * Database Storage APIs (Phase 1 Firestore Integration)
 */
function convertBytesObjectsToBlobs(val) {
  if (val === null || val === undefined) return val;

  if (typeof val === 'object') {
    if (!Array.isArray(val) && val._type === 'bytes' && typeof val.base64 === 'string') {
      try {
        const buf = Buffer.from(val.base64, 'base64');
        if (admin.firestore && admin.firestore.Blob) {
          return admin.firestore.Blob.fromBuffer(buf);
        } else if (Firestore.Blob) {
          return Firestore.Blob.fromBuffer(buf);
        }
      } catch (e) {
        console.warn('[Orchestrator Blob conversion failed]', e.message);
      }
    }

    if (Array.isArray(val)) {
      return val.map(convertBytesObjectsToBlobs);
    }

    const newObj = {};
    for (const key of Object.keys(val)) {
      newObj[key] = convertBytesObjectsToBlobs(val[key]);
    }
    return newObj;
  }

  return val;
}

function convertBlobsToBytesObjects(val) {
  if (val === null || val === undefined) return val;

  if (typeof val === 'object') {
    if (val.constructor && val.constructor.name === 'Blob' && typeof val.toBase64 === 'function') {
      return {
        _type: 'bytes',
        base64: val.toBase64()
      };
    }
    if (val.toBase64 && typeof val.toBase64 === 'function') {
      return {
        _type: 'bytes',
        base64: val.toBase64()
      };
    }

    if (Array.isArray(val)) {
      return val.map(convertBlobsToBytesObjects);
    }

    const newObj = {};
    for (const key of Object.keys(val)) {
      newObj[key] = convertBlobsToBytesObjects(val[key]);
    }
    return newObj;
  }

  return val;
}

// Instantiate Centralized ScopedDatabaseResolver (System + Personal Data Layer + GCS Overflow)
const scopedResolver = createScopedDatabaseResolver({
  firestore,
  storage,
  bucketName: BUCKET_NAME,
  convertBytesObjectsToBlobs,
  convertBlobsToBytesObjects
});

// Session-Scoped Temporary Molecule Store & Unified Broken-Session Housekeeping
const tempMoleculeStore = createTempMoleculeStore({
  firestore,
  scopedResolver
});

const sessionHousekeeping = createSessionHousekeeping({
  tempMoleculeStore,
  jobControl,
  tmpRootDir: path.join('/tmp', 'reactcloud', 'users')
});
sessionHousekeeping.startPeriodicTimer();

/**
 * Allows REACT C backend and frontend services to store and retrieve
 * database records directly as JSON documents in Firestore.
 * Protected by authenticateUser (Firebase ID Token OR Internal C-Binary IPC Secret).
 */
app.post('/api/db/store', authenticateUser, async (req, res) => {
  try {
    const { dbName, key, keyId, jsonStr } = req.body;
    const ctx = resolveScopeContext(req);

    if (!dbName || !key) {
      return res.status(400).json({ error: 'Missing required parameters: dbName, key' });
    }

    const result = await scopedResolver.storeRecord(ctx, { dbName, key, keyId, jsonStr });
    console.log(`[Firestore DB Store] Saved record: ${result.path} (scope='${result.scope}')`);
    return res.json(result);
  } catch (err) {
    console.error('[Firestore DB Store Error]', err.message);
    return res.status(err.statusCode || 500).json({ error: err.message });
  }
});

app.post('/api/db/fetch', authenticateUser, async (req, res) => {
  try {
    const { dbName, type, key } = req.body;
    const ctx = resolveScopeContext(req);

    if (!dbName || key === undefined || key === null) {
      return res.status(400).json({ error: 'Missing required parameters: dbName, key' });
    }

    const result = await scopedResolver.fetchRecord(ctx, { dbName, type, key });
    return res.json(result);
  } catch (err) {
    console.error('[Firestore DB Fetch Error]', err.message);
    return res.status(err.statusCode || 500).json({ error: err.message });
  }
});

app.post('/api/db/listSummary', authenticateUser, async (req, res) => {
  try {
    const { dbName, fields = ['ID', 'Name'], forceRefresh = false } = req.body;
    const ctx = resolveScopeContext(req);

    if (!dbName) {
      return res.status(400).json({ error: 'Missing required parameter: dbName' });
    }

    const result = await scopedResolver.listSummary(ctx, { dbName, fields, forceRefresh: Boolean(forceRefresh) });
    console.log(`[Firestore DB ListSummary] dbName='${dbName}', count=${result.count}, cachedSys=${Boolean(result.systemFromCache)}, uid='${ctx.callerUid}', scope='${ctx.viewScope}'`);
    return res.json(result);
  } catch (err) {
    console.error('[Firestore DB ListSummary Error]', err.message);
    return res.status(err.statusCode || 500).json({ error: err.message });
  }
});

/**
 * Search Reaction Patterns by Reactive Center Encodings (with Personal + System resolution)
 */
app.post('/api/db/searchRxnPatternsByCenter', authenticateUser, async (req, res) => {
  try {
    const {
      reactionCenterKey,
      reactionBrokenBonds,
      reactionFormedBonds
    } = req.body;
    const ctx = resolveScopeContext(req);

    const bBond = Array.isArray(reactionBrokenBonds) ? reactionBrokenBonds[0] : reactionBrokenBonds;
    const fBond = Array.isArray(reactionFormedBonds) ? reactionFormedBonds[0] : reactionFormedBonds;

    if (!reactionCenterKey && !bBond && !fBond) {
      return res.status(400).json({
        error: 'Must provide at least one search parameter: reactionCenterKey, reactionBrokenBonds, or reactionFormedBonds'
      });
    }

    const searchInNamespace = async (targetUid, scopeLabel) => {
      const colRef = firestore.collection(`users/${targetUid}/databases/ReactionPatterns/records`);
      let querySnap;
      if (reactionCenterKey) {
        querySnap = await colRef.where('reactionCenterKey', '==', String(reactionCenterKey)).get();
      } else if (bBond) {
        querySnap = await colRef.where('reactionBrokenBonds', 'array-contains', String(bBond)).get();
      } else {
        querySnap = await colRef.where('reactionFormedBonds', 'array-contains', String(fBond)).get();
      }
      const list = [];
      querySnap.forEach(doc => list.push({ id: doc.id, scope: scopeLabel, ...doc.data() }));
      return list;
    };

    const byName = new Map();
    if (ctx.viewScope === 'all' || ctx.viewScope === 'system') {
      const sysRecs = await searchInNamespace(ctx.systemUid, 'system');
      sysRecs.forEach(r => byName.set(r.Name || r.key || r.id, r));
    }
    if (ctx.viewScope === 'all' || ctx.viewScope === 'personal') {
      const perRecs = await searchInNamespace(ctx.personalUid, 'personal');
      perRecs.forEach(r => byName.set(r.Name || r.key || r.id, { ...r, overridesSystem: byName.has(r.Name || r.key || r.id) }));
    }

    let records = Array.from(byName.values());

    if (!reactionCenterKey && bBond && fBond) {
      records = records.filter(d =>
        Array.isArray(d.reactionFormedBonds) && d.reactionFormedBonds.includes(String(fBond))
      );
    }

    console.log(`[Firestore SearchRxnPatternsByCenter] Query: center='${reactionCenterKey || ''}', broken='${bBond || ''}', formed='${fBond || ''}', count=${records.length}, uid='${ctx.callerUid}', scope='${ctx.viewScope}'`);

    return res.json({
      success: true,
      scope: ctx.viewScope,
      count: records.length,
      records: records
    });
  } catch (err) {
    console.error('[Firestore SearchRxnPatternsByCenter Error]', err.message);
    return res.status(err.statusCode || 500).json({ error: err.message });
  }
});

/**
 * Check dependencies for a catalog object before deletion or for general inspection.
 * POST/GET /api/db/dependencies
 */
app.all('/api/db/dependencies', authenticateUser, async (req, res) => {
  try {
    const dbName = req.body?.dbName || req.query?.dbName;
    const key = req.body?.key || req.query?.key;
    const keyId = req.body?.keyId !== undefined ? req.body.keyId : req.query?.keyId;
    const requestedUid = req.body?.uid || req.query?.uid;
    const uid = resolveAuthorizedTargetUid(req, requestedUid, false);

    if (!dbName || (!key && keyId === undefined)) {
      return res.status(400).json({ error: 'Missing required parameters: dbName, key/keyId' });
    }

    const keyStr = key ? String(key).trim() : '';
    const keyNum = keyId !== undefined ? Number(keyId) : (!isNaN(Number(key)) ? Number(key) : null);

    // 1. Locate target record to extract both canonical Name and ID
    const recordsCol = firestore.collection(`users/${uid}/databases/${dbName}/records`);
    let targetDocData = null;

    if (keyStr) {
      const directSnap = await recordsCol.doc(keyStr).get();
      if (directSnap.exists) {
        targetDocData = directSnap.data();
      }
    }
    if (!targetDocData && keyNum !== null) {
      let q = await recordsCol.where('ID', '==', keyNum).limit(1).get();
      if (q.empty) q = await recordsCol.where('keyId', '==', keyNum).limit(1).get();
      if (!q.empty) targetDocData = q.docs[0].data();
    }
    if (!targetDocData && keyStr) {
      let q = await recordsCol.where('Name', '==', keyStr).limit(1).get();
      if (q.empty) q = await recordsCol.where('key', '==', keyStr).limit(1).get();
      if (!q.empty) targetDocData = q.docs[0].data();
    }

    const targetName = targetDocData?.Name || targetDocData?.key || keyStr;
    const targetId = Number(targetDocData?.ID || targetDocData?.keyId || keyNum || 0);

    const dependencies = [];
    const normalizedDb = dbName.toLowerCase().replace(/[^a-z]/g, '');

    // Helper to query MechanismPathway records (checks MechanismPathway, falls back to MechanismPathways)
    const getPathwayDocs = async () => {
      let snap = await firestore.collection(`users/${uid}/databases/MechanismPathway/records`).get();
      if (snap.empty) {
        snap = await firestore.collection(`users/${uid}/databases/MechanismPathways/records`).get();
      }
      return snap;
    };

    // Case A: Substructures
    if (normalizedDb === 'substructures' || normalizedDb === 'substructure') {
      // 1. Check ReactionPatterns
      const rxnPatSnap = await firestore.collection(`users/${uid}/databases/ReactionPatterns/records`).get();
      rxnPatSnap.forEach(doc => {
        const d = doc.data();
        let matched = false;
        let role = 'Reaction Pattern Reference';

        // Check Reactants
        if (Array.isArray(d.Reactants)) {
          if (d.Reactants.some(r => r === targetName || r === targetId || String(r) === String(targetId) || r?.name === targetName || r?.id === targetId)) {
            matched = true;
            role = 'Reactant Substructure';
          }
        }
        // Check Products
        if (!matched && Array.isArray(d.Products)) {
          if (d.Products.some(p => p === targetName || p === targetId || String(p) === String(targetId) || p?.name === targetName || p?.id === targetId)) {
            matched = true;
            role = 'Product Substructure';
          }
        }
        // Check generic string references
        if (!matched) {
          const raw = d.rawBlock || d.rawString || d.equation || '';
          if (raw && (raw.includes(targetName) || (targetId > 0 && raw.includes(String(targetId))))) {
            matched = true;
            role = 'Substructure Equation Match';
          }
        }

        if (matched) {
          dependencies.push({
            type: 'ReactionPattern',
            name: d.Name || d.key || doc.id,
            id: Number(d.ID || d.keyId || 0),
            role
          });
        }
      });

      // 2. Check Molecules
      const molSnap = await firestore.collection(`users/${uid}/databases/Molecules/records`).get();
      molSnap.forEach(doc => {
        const d = doc.data();
        const subs = d.substructures || d.Substructures || d.substructureIds || [];
        if (Array.isArray(subs) && subs.some(s => s === targetName || s === targetId || String(s) === String(targetId) || s?.name === targetName || s?.id === targetId)) {
          dependencies.push({
            type: 'Molecule',
            name: d.Name || d.key || doc.id,
            id: Number(d.ID || d.keyId || 0),
            role: 'Constituent Substructure'
          });
        }
      });
    }

    // Case B: ReactionPatterns
    else if (normalizedDb === 'reactionpatterns' || normalizedDb === 'reactionpattern' || normalizedDb === 'rxnpattern' || normalizedDb === 'rxnpatterns') {
      // 1. Check MechanismPathway records
      const pathSnap = await getPathwayDocs();
      pathSnap.forEach(doc => {
        const d = doc.data();
        let matched = false;

        // Check nested Steps
        const steps = Array.isArray(d.Steps) ? d.Steps : (Array.isArray(d.steps) ? d.steps : []);
        if (steps.length > 0) {
          matched = steps.some(st => {
            const rxns = Array.isArray(st.Reactions?.Reactions) ? st.Reactions.Reactions : (Array.isArray(st.reactions) ? st.reactions : []);
            if (rxns.some(r => r === targetName || r === targetId || r?.Name === targetName || r?.name === targetName || r?.ID === targetId || r?.id === targetId)) {
              return true;
            }
            const pats = Array.isArray(st.patterns) ? st.patterns : (st.pattern ? [st.pattern] : []);
            return pats.some(p => p === targetName || p === targetId || p?.name === targetName || p?.id === targetId);
          });
        }

        // Check top-level Reactions
        if (!matched && Array.isArray(d.Reactions?.Reactions)) {
          matched = d.Reactions.Reactions.some(r => r === targetName || r === targetId || r?.Name === targetName || r?.name === targetName || r?.ID === targetId || r?.id === targetId);
        }

        // Check top-level reactionPatterns
        if (!matched && Array.isArray(d.reactionPatterns)) {
          matched = d.reactionPatterns.some(p => p === targetName || p === targetId);
        }

        // Deep fallback check in full pathway JSON
        if (!matched) {
          const raw = JSON.stringify(d);
          if (raw.includes(targetName) || (targetId > 0 && (raw.includes(`"ID":${targetId}`) || raw.includes(`"ID": ${targetId}`)))) {
            matched = true;
          }
        }

        if (matched) {
          dependencies.push({
            type: 'MechanismPathway',
            name: d.Name || d.name || d.key || doc.id,
            id: Number(d.ID || d.id || d.keyId || 0),
            role: 'Mechanism Pathway Step'
          });
        }
      });

      // 2. Check top-level mechanisms collection
      const mechSnap = await firestore.collection(`users/${uid}/mechanisms`).get();
      mechSnap.forEach(doc => {
        const d = doc.data();
        const raw = JSON.stringify(d);
        if (raw.includes(targetName) || (targetId > 0 && raw.includes(String(targetId)))) {
          dependencies.push({
            type: 'Mechanism',
            name: doc.id,
            id: 0,
            role: 'Mechanism Definition'
          });
        }
      });
    }

    // Case C: Molecules
    else if (normalizedDb === 'molecules' || normalizedDb === 'molecule') {
      // 1. Check Reactions
      const rxnSnap = await firestore.collection(`users/${uid}/databases/Reactions/records`).get();
      rxnSnap.forEach(doc => {
        const d = doc.data();
        const rList = Array.isArray(d.Reactants) ? d.Reactants : [];
        const pList = Array.isArray(d.Products) ? d.Products : [];
        if (rList.includes(targetName) || pList.includes(targetName) || (targetId > 0 && (rList.includes(targetId) || pList.includes(targetId)))) {
          dependencies.push({
            type: 'Reaction',
            name: d.Name || d.key || doc.id,
            id: Number(d.ID || d.keyId || 0),
            role: 'Reactant/Product Molecule'
          });
        }
      });

      // 2. Check MechanismPathways
      const pathSnap = await getPathwayDocs();
      pathSnap.forEach(doc => {
        const d = doc.data();
        const raw = JSON.stringify(d);
        if (raw.includes(targetName) || (targetId > 0 && raw.includes(String(targetId)))) {
          dependencies.push({
            type: 'MechanismPathway',
            name: d.name || d.Name || d.key || doc.id,
            id: Number(d.id || d.ID || 0),
            role: 'Pathway Molecule Reference'
          });
        }
      });
    }

    // Case D: Reactions
    else if (normalizedDb === 'reactions' || normalizedDb === 'reaction') {
      const pathSnap = await getPathwayDocs();
      pathSnap.forEach(doc => {
        const d = doc.data();
        const raw = JSON.stringify(d);
        if (raw.includes(targetName) || (targetId > 0 && raw.includes(String(targetId)))) {
          dependencies.push({
            type: 'MechanismPathway',
            name: d.name || d.Name || d.key || doc.id,
            id: Number(d.id || d.ID || 0),
            role: 'Pathway Reaction Reference'
          });
        }
      });
    }

    console.log(`[Firestore DB Dependencies] dbName='${dbName}', key='${targetName}', id=${targetId}, count=${dependencies.length}, uid='${uid}'`);
    return res.json({
      success: true,
      hasDependencies: dependencies.length > 0,
      count: dependencies.length,
      targetName,
      targetId,
      dependencies
    });
  } catch (err) {
    console.error('[Firestore DB Dependencies Error]', err.message);
    return res.status(err.statusCode || 500).json({ error: err.message });
  }
});

/**
 * Safe Record Deletion + Classification Node Cleanup
 */
async function executeRecordDeletion(req, res) {
  try {
    const { dbName, key, keyId } = req.body;
    const ctx = resolveScopeContext(req);
    const uid = ctx.targetWriteUid;

    if (!dbName || (!key && keyId === undefined)) {
      return res.status(400).json({ error: 'Missing required parameters: dbName, key/keyId' });
    }

    const keyStr = key ? String(key).trim() : '';
    const keyNum = keyId !== undefined ? Number(keyId) : (!isNaN(Number(key)) ? Number(key) : null);

    const recordsCol = firestore.collection(`users/${uid}/databases/${dbName}/records`);
    let primaryDoc = null;

    if (keyStr) {
      const directSnap = await recordsCol.doc(keyStr).get();
      if (directSnap.exists) {
        primaryDoc = directSnap;
      }
    }
    if (!primaryDoc && keyNum !== null) {
      let q = await recordsCol.where('ID', '==', keyNum).limit(1).get();
      if (q.empty) q = await recordsCol.where('keyId', '==', keyNum).limit(1).get();
      if (!q.empty) primaryDoc = q.docs[0];
    }
    if (!primaryDoc && keyStr) {
      let q = await recordsCol.where('Name', '==', keyStr).limit(1).get();
      if (q.empty) q = await recordsCol.where('key', '==', keyStr).limit(1).get();
      if (!q.empty) primaryDoc = q.docs[0];
    }

    if (!primaryDoc) {
      return res.status(404).json({
        error: `Record not found in ${ctx.isSystemWrite ? 'System' : 'Personal'} ${dbName}: key='${keyStr}', keyId='${keyNum}'`
      });
    }

    const data = primaryDoc.data();
    const targetName = String(data.Name || data.key || primaryDoc.id);
    const targetId = Number(data.ID || data.keyId || keyNum || 0);

    // Classification lookup
    const classMap = {
      'substructures': 'DB-Index-SubStructureIDs',
      'substructure': 'DB-Index-SubStructureIDs',
      'molecules': 'DB-Index-MoleculeIDs',
      'molecule': 'DB-Index-MoleculeIDs',
      'reactionpatterns': 'DB-Index-ReactionPatternIDs',
      'reactionpattern': 'DB-Index-ReactionPatternIDs',
      'rxnpatterns': 'DB-Index-ReactionPatternIDs',
      'rxnpattern': 'DB-Index-ReactionPatternIDs',
      'reactions': 'DB-Index-ReactionIDs',
      'reaction': 'DB-Index-ReactionIDs',
      'thermodynamics': 'DB-Index-ThermodynamicsIDs'
    };
    const normalizedDb = dbName.toLowerCase().replace(/[^a-z]/g, '');
    const classificationName = classMap[normalizedDb];

    const classOps = [];
    if (classificationName) {
      const classCol = firestore.collection(`users/${uid}/classifications/database/${classificationName}`);
      const classSnap = await classCol.get();

      for (const cDoc of classSnap.docs) {
        const cData = cDoc.data();
        const keys = Array.isArray(cData.Keys) ? cData.Keys : [];
        const matchIdx = keys.findIndex(k =>
          (targetId > 0 && (k.ID === targetId || k.keyId === targetId)) ||
          (k.Name && k.Name.toLowerCase() === targetName.toLowerCase())
        );

        if (matchIdx !== -1) {
          const updatedKeys = keys.filter((_, idx) => idx !== matchIdx);
          classOps.push({
            docRef: cDoc.ref,
            docKey: cDoc.id,
            updatedKeys,
            shouldDelete: updatedKeys.length === 0
          });
        }
      }
    }

    // Check for alias doc (e.g. integer doc if primary was string, or vice versa)
    let aliasDocRef = null;
    if (targetId > 0 && String(targetId) !== primaryDoc.id) {
      const aSnap = await recordsCol.doc(String(targetId)).get();
      if (aSnap.exists) {
        aliasDocRef = aSnap.ref;
      }
    }

    // Atomic batch delete
    const batch = firestore.batch();
    batch.delete(primaryDoc.ref);
    if (aliasDocRef) {
      batch.delete(aliasDocRef);
    }

    for (const op of classOps) {
      if (op.shouldDelete) {
        console.log(`[Firestore DB Delete] Pruning empty classification node: ${op.docRef.path}`);
        batch.delete(op.docRef);
      } else {
        console.log(`[Firestore DB Delete] Updating classification node (keys remaining: ${op.updatedKeys.length}): ${op.docRef.path}`);
        batch.update(op.docRef, {
          Keys: op.updatedKeys,
          NumberOfKeys: op.updatedKeys.length,
          updatedAt: new Date().toISOString()
        });
      }
    }

    await batch.commit();
    // Prune SearchKeys for the deleted record so stale name/ID search keys never linger
    let prunedSearchKeysCount = 0;
    try {
      const skRes = await scopedResolver.pruneSearchKeysDoc(uid, dbName, {
        ids: targetId > 0 ? [targetId] : [],
        names: targetName ? [targetName] : []
      });
      prunedSearchKeysCount = skRes.prunedCount || 0;
    } catch (skErr) {
      console.warn(`[Firestore DB Delete] SearchKeys prune warning for '${dbName}/${targetName}':`, skErr.message);
    }

    if (ctx.isSystemWrite) {
      scopedResolver.invalidateSystemSummaryCache(dbName);
      if (dbName === 'RxnMechanism' || dbName === 'Mechanisms') {
        invalidateSystemMechanismsCache();
      }
    }

    console.log(`[Firestore DB Delete Success] Deleted '${targetName}' (ID: ${targetId}) from '${dbName}' (scope='${ctx.isSystemWrite ? 'system' : 'personal'}', prunedSearchKeys=${prunedSearchKeysCount}).`);

    return res.json({
      success: true,
      deletedKey: targetName,
      deletedId: targetId,
      dbName,
      scope: ctx.isSystemWrite ? 'system' : 'personal',
      classificationUpdated: classOps.filter(o => !o.shouldDelete).map(o => o.docKey),
      classificationPruned: classOps.filter(o => o.shouldDelete).map(o => o.docKey),
      prunedSearchKeysCount
    });
  } catch (err) {
    console.error('[Firestore DB DeleteRecord Error]', err.message);
    return res.status(err.statusCode || 500).json({ error: err.message });
  }
}

app.post('/api/db/deleteRecord', authenticateUser, executeRecordDeletion);
app.delete('/api/db/record', authenticateUser, executeRecordDeletion);
app.post('/api/db/delete', authenticateUser, executeRecordDeletion);

/**
 * Atomic Unique ID Generator
 * Allocates monotonically increasing unique integer IDs per database collection.
 * System IDs: 10,000+ (< 1,000,000) | Personal IDs: 1,000,000+
 */
app.post('/api/db/generateNextID', authenticateUser, async (req, res) => {
  try {
    const { dbName, startAt } = req.body;
    const ctx = resolveScopeContext(req);

    if (!dbName) {
      return res.status(400).json({ error: 'Missing required parameter: dbName' });
    }

    const result = await scopedResolver.generateNextID(ctx, { dbName, startAt });
    console.log(`[Firestore GenerateNextID] dbName='${dbName}', allocatedId=${result.id}, uid='${result.targetUid}', scope='${result.scope}'`);
    return res.json(result);
  } catch (err) {
    console.error('[Firestore GenerateNextID Error]', err.message);
    return res.status(err.statusCode || 500).json({ error: err.message });
  }
});

/**
 * Purges all records and/or classifications for a database collection.
 */
app.post('/api/db/purgeCollection', authenticateUser, async (req, res) => {
  try {
    const {
      dbName,
      purgeClassifications = true,
      classificationName,
      resetCounter = true,
      startAt
    } = req.body;
    const ctx = resolveScopeContext(req);
    const uid = ctx.targetWriteUid;
    const defaultStart = ctx.isSystemWrite ? SYSTEM_ID_START : PERSONAL_ID_START;
    const effectiveStartAt = Number(startAt) || defaultStart;

    if (!dbName) {
      return res.status(400).json({ error: 'Missing required parameter: dbName' });
    }

    // 1. Delete all records under users/${uid}/databases/${dbName}/records
    const recordsCol = firestore.collection(`users/${uid}/databases/${dbName}/records`);
    const recordsSnap = await recordsCol.get();
    let deletedRecordsCount = 0;
    const batchSize = 400;
    for (let i = 0; i < recordsSnap.docs.length; i += batchSize) {
      const batch = firestore.batch();
      recordsSnap.docs.slice(i, i + batchSize).forEach(doc => batch.delete(doc.ref));
      await batch.commit();
      deletedRecordsCount += recordsSnap.docs.slice(i, i + batchSize).length;
    }

    // 2. Optionally delete classifications
    let deletedClassCount = 0;
    const classColName = classificationName || (
      dbName === 'ReactionPatterns' ? 'DB-Index-ReactionPatternIDs' :
      (dbName === 'Molecules' ? 'DB-Index-MoleculeIDs' :
      (dbName === 'Substructures' || dbName === 'SubStructures' ? 'DB-Index-SubStructureIDs' :
      (dbName === 'Reactions' ? 'DB-Index-ReactionIDs' : '')))
    );
    if (purgeClassifications && classColName) {
      const classCol = firestore.collection(`users/${uid}/classifications/database/${classColName}`);
      const classSnap = await classCol.get();
      for (let i = 0; i < classSnap.docs.length; i += batchSize) {
        const batch = firestore.batch();
        classSnap.docs.slice(i, i + batchSize).forEach(doc => batch.delete(doc.ref));
        await batch.commit();
        deletedClassCount += classSnap.docs.slice(i, i + batchSize).length;
      }
    }

    // 3. Reset counter & initialize metadata
    if (resetCounter) {
      const counterRef = firestore.doc(`users/${uid}/databases/${dbName}/metadata/counter`);
      await counterRef.set({
        nextID: effectiveStartAt,
        lastAllocatedID: 0,
        description: `Monotonically increasing unique integer ID counter for ${dbName} database`,
        updatedAt: new Date().toISOString()
      });

      const infoRef = firestore.doc(`users/${uid}/databases/${dbName}/metadata/databaseInfo`);
      await infoRef.set({
        dbName: String(dbName),
        classificationName: String(classColName || ''),
        startAt: effectiveStartAt,
        description: `REACTCLOUD ${dbName} database with unique sequential IDs`,
        status: 'INITIALIZED',
        recordCount: 0,
        classificationCount: 0,
        initializedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      }, { merge: true });
    }

    // 4. Optionally clear search keys
    try {
      const searchKeyRef = firestore.doc(`users/${uid}/searchkeys/${dbName}`);
      const skSnap = await searchKeyRef.get();
      if (skSnap.exists) {
        await searchKeyRef.delete();
      }
    } catch (e) {
      console.warn(`[Firestore PurgeCollection] SearchKeys cleanup warning for ${dbName}:`, e.message);
    }

    console.log(`[Firestore PurgeCollection] dbName='${dbName}', deletedRecords=${deletedRecordsCount}, deletedClassDocs=${deletedClassCount}`);
    return res.json({
      success: true,
      dbName,
      scope: ctx.isSystemWrite ? 'system' : 'personal',
      deletedRecords: deletedRecordsCount,
      deletedClassDocs: deletedClassCount,
      counterResetTo: effectiveStartAt
    });
  } catch (err) {
    console.error('[Firestore PurgeCollection Error]', err.message);
    return res.status(err.statusCode || 500).json({ error: err.message });
  }
});

app.post('/api/db/storeSearchKeys', authenticateUser, async (req, res) => {
  try {
    const { dbName, keyId = 0, jsonStr } = req.body;
    const ctx = resolveScopeContext(req);

    if (!dbName) {
      return res.status(400).json({ error: 'Missing required parameter: dbName' });
    }

    const result = await scopedResolver.storeSearchKeys(ctx, { dbName, keyId, jsonStr });
    console.log(`[Firestore SearchKeys Store] Saved search keys doc: ${result.path} (scope='${result.scope}')`);
    return res.json(result);
  } catch (err) {
    console.error('[Firestore SearchKeys Store Error]', err.message);
    return res.status(err.statusCode || 500).json({ error: err.message });
  }
});

app.post('/api/db/fetchSearchKeys', authenticateUser, async (req, res) => {
  try {
    const { dbName } = req.body;
    const ctx = resolveScopeContext(req);

    if (!dbName) {
      return res.status(400).json({ error: 'Missing required parameter: dbName' });
    }

    const result = await scopedResolver.fetchSearchKeys(ctx, { dbName });
    return res.json(result);
  } catch (err) {
    console.error('[Firestore SearchKeys Fetch Error]', err.message);
    return res.status(err.statusCode || 500).json({ error: err.message });
  }
});

app.post('/api/db/findOrCreateObjectIDClass', authenticateUser, async (req, res) => {
  try {
    const {
      sessionId = 'default_session',
      source = 'DATABASE',
      classificationName,
      objectIDs,
      defaultClassData
    } = req.body;
    const ctx = resolveScopeContext(req);

    if (!classificationName || !Array.isArray(objectIDs)) {
      return res.status(400).json({ error: 'Missing required parameters: classificationName, objectIDs array' });
    }

    const result = await scopedResolver.findOrCreateObjectIDClass(ctx, {
      sessionId,
      source,
      classificationName,
      objectIDs,
      defaultClassData
    });
    return res.json(result);
  } catch (err) {
    console.error('[Firestore findOrCreateObjectIDClass Error]', err.message);
    return res.status(err.statusCode || 500).json({ error: err.message });
  }
});

app.post('/api/db/storeObjectIDClass', authenticateUser, async (req, res) => {
  try {
    const {
      sessionId = 'default_session',
      source = 'DATABASE',
      classificationName,
      objectIDs,
      jsonStr
    } = req.body;
    const ctx = resolveScopeContext(req);

    if (!classificationName || !Array.isArray(objectIDs)) {
      return res.status(400).json({ error: 'Missing required parameters: classificationName, objectIDs array' });
    }

    const result = await scopedResolver.storeObjectIDClass(ctx, {
      sessionId,
      source,
      classificationName,
      objectIDs,
      jsonStr
    });
    console.log(`[Firestore Store ObjectIDClass] Saved path: ${result.path} (scope='${result.scope}')`);
    return res.json(result);
  } catch (err) {
    console.error('[Firestore Store ObjectIDClass Error]', err.message);
    return res.status(err.statusCode || 500).json({ error: err.message });
  }
});

app.get('/api/db/keys', authenticateUser, async (req, res) => {
  try {
    const { dbName } = req.query;
    const ctx = resolveScopeContext(req);

    if (!dbName) {
      return res.status(400).json({ error: 'Missing required query parameter: dbName' });
    }

    const keysSet = new Set();
    if (ctx.viewScope === 'all' || ctx.viewScope === 'system') {
      const sysSnap = await firestore.collection(`users/${ctx.systemUid}/databases/${dbName}/records`).get();
      sysSnap.docs.forEach(d => keysSet.add(d.id));
    }
    if (ctx.viewScope === 'all' || ctx.viewScope === 'personal') {
      const perSnap = await firestore.collection(`users/${ctx.personalUid}/databases/${dbName}/records`).get();
      perSnap.docs.forEach(d => keysSet.add(d.id));
    }

    const keys = Array.from(keysSet);
    return res.json({ dbName, scope: ctx.viewScope, count: keys.length, keys });
  } catch (err) {
    console.error('[Firestore DB Keys Error]', err.message);
    return res.status(err.statusCode || 500).json({ error: err.message });
  }
});

/**
 * POST /api/db/promoteToSystem
 * Promotes a personal record to the System database (Admin Only).
 */
app.post('/api/db/promoteToSystem', authenticateUser, requireAdmin, async (req, res) => {
  try {
    const { dbName, key, id } = req.body;
    const ctx = resolveScopeContext(req);
    if (!dbName || (key === undefined && id === undefined)) {
      return res.status(400).json({ error: 'Missing required parameters: dbName and key/id' });
    }
    const result = await scopedResolver.promoteToSystem(ctx, { dbName, key, id });
    return res.json(result);
  } catch (err) {
    console.error('[Firestore PromoteToSystem Error]', err.message);
    return res.status(err.statusCode || 500).json({ error: err.message });
  }
});

/**
 * POST /api/db/revertOverride
 * Deletes a personal record/override, restoring the System baseline if one exists.
 */
app.post('/api/db/revertOverride', authenticateUser, async (req, res) => {
  try {
    const { dbName, key, id } = req.body;
    const ctx = resolveScopeContext(req);
    if (!dbName || (key === undefined && id === undefined)) {
      return res.status(400).json({ error: 'Missing required parameters: dbName and key/id' });
    }
    const result = await scopedResolver.revertPersonalOverride(ctx, { dbName, key, id });
    return res.json(result);
  } catch (err) {
    console.error('[Firestore RevertOverride Error]', err.message);
    return res.status(err.statusCode || 500).json({ error: err.message });
  }
});

/**
 * GET /api/db/scopeInfo
 * Returns resolved System and Personal namespace metadata for the current authenticated user.
 */
app.get('/api/db/scopeInfo', authenticateUser, (req, res) => {
  try {
    const ctx = resolveScopeContext(req);
    return res.json({
      callerUid: ctx.callerUid,
      isAdmin: ctx.isAdmin,
      viewScope: ctx.viewScope,
      writeScope: ctx.writeScope,
      systemUid: ctx.systemUid,
      personalUid: ctx.personalUid,
      targetWriteUid: ctx.targetWriteUid,
      personalIdStart: PERSONAL_ID_START,
      systemIdStart: SYSTEM_ID_START,
      objectTypes: Object.keys(CATALOG_OBJECT_REGISTRY)
    });
  } catch (err) {
    return res.status(err.statusCode || 500).json({ error: err.message });
  }
});

/**
 * Active Job Control Endpoints (Status, Continue/Extend, Stop/Cancel)
 */
app.get('/api/jobs/active', authenticateUser, (req, res) => {
  return res.json({ ok: true, jobs: jobControl.listActiveJobs(req.user.uid, Boolean(req.user.isAdmin)) });
});

app.get('/api/jobs/:jobId/status', authenticateUser, (req, res) => {
  const out = jobControl.getStatus(req.params.jobId, req.user.uid, Boolean(req.user.isAdmin));
  if (!out.ok) return res.status(out.status || 400).json(out);
  return res.json(out);
});

app.post('/api/jobs/:jobId/extend', authenticateUser, (req, res) => {
  const out = jobControl.extendJob(req.params.jobId, req.user.uid, Boolean(req.user.isAdmin), {
    untilComplete: Boolean(req.body?.untilComplete)
  });
  if (!out.ok) return res.status(out.status || 400).json(out);
  return res.json(out);
});

app.post('/api/jobs/:jobId/cancel', authenticateUser, (req, res) => {
  const out = jobControl.cancelJob(req.params.jobId, req.user.uid, Boolean(req.user.isAdmin));
  if (!out.ok) return res.status(out.status || 400).json(out);
  return res.json(out);
});

/**
 * GET /api/billing/status & POST /api/admin/billing/mode
 * Expose and manage graceful read-only budget safety pause (system_config/billing).
 */
app.get('/api/billing/status', authenticateUser, async (_req, res) => {
  try {
    const billing = await getBillingConfig(true);
    return res.json({ ok: true, ...billing });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
});

app.post('/api/admin/billing/mode', authenticateUser, requireAdmin, async (req, res) => {
  try {
    const readOnlyMode = Boolean(req.body?.readOnlyMode);
    const pausedReason = readOnlyMode
      ? String(req.body?.pausedReason || 'Compute jobs temporarily paused by Administrator.')
      : null;
    const nowIso = new Date().toISOString();
    const payload = {
      readOnlyMode,
      pausedReason,
      pausedAt: readOnlyMode ? nowIso : null,
      updatedAt: nowIso,
      updatedBy: req.user.uid
    };
    await firestore.doc('system_config/billing').set(payload, { merge: true });
    billingConfigCache = { ...billingConfigCache, ...payload };
    billingConfigLoadedAt = Date.now();
    return res.json({ ok: true, ...billingConfigCache });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
});

// Admin Integrity and Catalog List Routes
const { setupAdminIntegrityRoutes } = require('./admin-integrity');
setupAdminIntegrityRoutes(app, {
  firestore,
  authenticateUser,
  requireAdmin,
  scopedResolver,
  resolveScopeContext,
  tempMoleculeStore,
  sessionHousekeeping
});

// Session-Scoped Temporary Molecule & Unified Housekeeping Routes
setupTempMoleculeRoutes(app, {
  authenticateUser,
  requireAdmin,
  scopedResolver,
  resolveScopeContext,
  setActiveJobScope,
  getActiveJobScope,
  tempMoleculeStore,
  sessionHousekeeping,
  hydrateUserWorkspace,
  cleanupWorkspace,
  CHEMDB_BIN,
  REACTROOT,
  INTERNAL_IPC_SECRET,
  BUCKET_NAME
});

// Account Lifecycle, GDPR Compliance (Consent/Export/Erasure) & Auth/Firestore/Storage Sync Engine
const accountLifecycle = createAccountLifecycle({
  admin,
  firestore,
  storage,
  bucketName: BUCKET_NAME,
  firebaseInitialized,
  systemUid: SYSTEM_UID,
  userProfileCache,
  userRateWindows,
  cancelUserJobs: (uid) => {
    const active = jobControl.listActiveJobs(uid, false);
    let cancelled = 0;
    for (const j of active) {
      if (j.uid === uid) {
        const res = jobControl.cancelJob(j.jobId, uid, true);
        if (res && res.ok) cancelled += 1;
      }
    }
    return cancelled;
  }
});

// Per-User Compute/RAM Metering, Allocation Requests & Global Access Control Routes
setupUserAdminRoutes(app, {
  firestore,
  authenticateUser,
  requireAdmin,
  usageMetering,
  getBillingConfig,
  userProfileCache,
  accountLifecycle
});

// GDPR Self-Service Account Routes + Admin Account Deletion & Identity Sync Routes
setupAccountRoutes(app, {
  firestore,
  authenticateUser,
  requireAdmin,
  accountLifecycle,
  userProfileCache
});

// Database Dump/Recover & Molecule Bundle Routes
const { setupDbBackupAndMoleculeBundleRoutes } = require('./db-backup-routes');
setupDbBackupAndMoleculeBundleRoutes(app, {
  firestore,
  storage,
  BUCKET_NAME,
  authenticateUser,
  scopedResolver,
  resolveScopeContext,
  setActiveJobScope,
  hydrateUserWorkspace,
  cleanupWorkspace,
  persistUserWorkspace,
  getSignedDownloadUrl,
  buildLogContentUrl,
  CHEMDB_BIN,
  REACTROOT,
  PORT
});

// ============================================================================
// Bundled Static Web Assets: Ketcher Standalone (/ketcher) & REACTInterface (/)
// ============================================================================
if (HAS_KETCHER_BUNDLE) {
  console.log(`[Orchestrator] Mounting Ketcher Standalone at /ketcher from ${KETCHER_PUBLIC_DIR}`);
  app.get('/ketcher', (req, res) => res.redirect(301, '/ketcher/'));
  app.use('/ketcher', express.static(KETCHER_PUBLIC_DIR, { maxAge: '1h' }));
  app.get('/ketcher/*', (req, res) => {
    res.sendFile(path.join(KETCHER_PUBLIC_DIR, 'index.html'));
  });
}

if (HAS_FRONTEND_BUNDLE) {
  console.log(`[Orchestrator] Mounting REACTInterface Frontend at / from ${FRONTEND_PUBLIC_DIR}`);
  app.use(express.static(FRONTEND_PUBLIC_DIR, { maxAge: '1h' }));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/') || req.path.startsWith('/ketcher')) {
      return next();
    }
    return res.sendFile(path.join(FRONTEND_PUBLIC_DIR, 'index.html'));
  });
}

app.use((err, req, res, next) => {
  console.error('[Orchestrator Global Error]', err);
  if (res.headersSent) {
    return next(err);
  }
  return res.status(500).json({ error: err.message || 'Internal Server Error' });
});

app.listen(PORT, () => {

  console.log(`================================───────────────────`);
  console.log(`REACTCLOUD High-Performance Orchestrator running on port ${PORT}`);
  console.log(`User Disk Cache enabled at: /tmp/reactcloud/users/<uid>/cache/`);
  console.log(`GCP Project: ${PROJECT_ID}`);
  console.log(`================================───────────────────`);
});
