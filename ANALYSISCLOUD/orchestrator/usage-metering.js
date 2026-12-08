/**
 * Per-User Compute/RAM Metering, Tier Allocations & Quota Enforcement (AnalysisCloud)
 *
 * Mirrors REACTCLOUD/orchestrator/usage-metering.js so both services share the exact
 * same Firestore usage documents (`users/{uid}/usage_monthly/{YYYY-MM}` & `usage_daily/{YYYY-MM-DD}`).
 */

const VALID_TIERS = ['free', 'academic', 'contract', 'admin'];

const TIER_DEFAULTS = {
  free: {
    tier: 'free',
    label: 'Free (Verified)',
    monthlyComputeSec: 60 * 60,
    dailyComputeSec: 15 * 60,
    softCheckpointSec: 180,
    hardJobTimeoutSec: 300,
    maxConcurrentJobs: 1,
    maxStorageMB: 100,
    readOnlyLogRetentionDays: 2
  },
  academic: {
    tier: 'academic',
    label: 'Academic (Research)',
    monthlyComputeSec: 5 * 60 * 60,
    dailyComputeSec: 60 * 60,
    softCheckpointSec: 300,
    hardJobTimeoutSec: 900,
    maxConcurrentJobs: 2,
    maxStorageMB: 500,
    readOnlyLogRetentionDays: 3
  },
  contract: {
    tier: 'contract',
    label: 'Contract (Custom)',
    monthlyComputeSec: 20 * 60 * 60,
    dailyComputeSec: 4 * 60 * 60,
    softCheckpointSec: 600,
    hardJobTimeoutSec: 1800,
    maxConcurrentJobs: 3,
    maxStorageMB: 2048,
    readOnlyLogRetentionDays: 7
  },
  admin: {
    tier: 'admin',
    label: 'Administrator',
    monthlyComputeSec: 0,
    dailyComputeSec: 0,
    softCheckpointSec: 180,
    hardJobTimeoutSec: 1800,
    maxConcurrentJobs: 4,
    maxStorageMB: 0,
    readOnlyLogRetentionDays: 7
  }
};

const DEFAULT_ACCESS_CONFIG = {
  globalMonthlyComputeSec: Number(process.env.GLOBAL_MONTHLY_COMPUTE_SEC || 50 * 60 * 60),
  requireAdminApprovalForNewUsers: process.env.REQUIRE_ADMIN_APPROVAL === 'true',
  requireEmailVerification: process.env.REQUIRE_EMAIL_VERIFICATION !== 'false'
};

function getMonthKey(date = new Date()) {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

function getDayKey(date = new Date()) {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function normalizeTier(rawTier, isAdmin = false) {
  if (isAdmin) return 'admin';
  const clean = String(rawTier || 'free').trim().toLowerCase();
  return VALID_TIERS.includes(clean) && clean !== 'admin' ? clean : 'free';
}

function resolveEffectiveQuota(userProfile = {}, nowMs = Date.now()) {
  const isAdmin = Boolean(userProfile?.isAdmin || userProfile?.role === 'admin');
  let rawTier = normalizeTier(userProfile?.tier, isAdmin);
  let contractExpired = false;

  if (rawTier === 'contract' && userProfile?.contractExpiresAt) {
    const expMs = Date.parse(userProfile.contractExpiresAt);
    if (!Number.isNaN(expMs) && expMs < nowMs) {
      rawTier = 'free';
      contractExpired = true;
    }
  }

  const base = { ...TIER_DEFAULTS[rawTier] };
  const custom = (userProfile?.customQuota && typeof userProfile.customQuota === 'object')
    ? userProfile.customQuota
    : null;

  if (custom && !contractExpired && !isAdmin) {
    for (const f of ['monthlyComputeSec', 'dailyComputeSec', 'softCheckpointSec', 'hardJobTimeoutSec', 'maxConcurrentJobs', 'maxStorageMB', 'readOnlyLogRetentionDays']) {
      if (custom[f] !== undefined && custom[f] !== null && custom[f] !== '') {
        const val = Number(custom[f]);
        if (Number.isFinite(val) && val >= 0) {
          base[f] = val;
        }
      }
    }
  }

  return {
    ...base,
    isAdmin,
    contractExpired,
    contractExpiresAt: userProfile?.contractExpiresAt || null,
    contractNotes: userProfile?.contractNotes || ''
  };
}

function createUsageMeteringManager({ firestore, serviceName = 'analysiscloud' }) {
  let accessConfigCache = { ...DEFAULT_ACCESS_CONFIG };
  let accessConfigLoadedAt = 0;

  async function getAccessConfig(forceRefresh = false) {
    if (!forceRefresh && (Date.now() - accessConfigLoadedAt) < 30000) {
      return accessConfigCache;
    }
    try {
      const snap = await firestore.doc('system_config/access').get();
      if (snap.exists) {
        const d = snap.data() || {};
        accessConfigCache = {
          globalMonthlyComputeSec: Number(d.globalMonthlyComputeSec ?? DEFAULT_ACCESS_CONFIG.globalMonthlyComputeSec),
          requireAdminApprovalForNewUsers: Boolean(d.requireAdminApprovalForNewUsers ?? DEFAULT_ACCESS_CONFIG.requireAdminApprovalForNewUsers),
          requireEmailVerification: d.requireEmailVerification !== undefined
            ? Boolean(d.requireEmailVerification)
            : DEFAULT_ACCESS_CONFIG.requireEmailVerification
        };
      }
      accessConfigLoadedAt = Date.now();
    } catch (_) {}
    return accessConfigCache;
  }

  async function loadUserProfile(uid, tokenDefaults = {}) {
    try {
      const snap = await firestore.doc(`users/${uid}`).get();
      const d = snap.exists ? (snap.data() || {}) : {};
      return {
        ...tokenDefaults,
        ...d,
        uid,
        isAdmin: Boolean(tokenDefaults.isAdmin || d.role === 'admin'),
        emailVerified: tokenDefaults.emailVerified !== undefined ? Boolean(tokenDefaults.emailVerified) : (d.emailVerified !== false)
      };
    } catch (_) {
      return { ...tokenDefaults, uid };
    }
  }

  async function getUserUsageSnapshot(uid, now = new Date()) {
    const monthKey = getMonthKey(now);
    const dayKey = getDayKey(now);
    const [mSnap, dSnap] = await Promise.all([
      firestore.doc(`users/${uid}/usage_monthly/${monthKey}`).get().catch(() => null),
      firestore.doc(`users/${uid}/usage_daily/${dayKey}`).get().catch(() => null)
    ]);
    const m = mSnap && mSnap.exists ? (mSnap.data() || {}) : {};
    const d = dSnap && dSnap.exists ? (dSnap.data() || {}) : {};
    return {
      monthKey,
      dayKey,
      monthly: {
        totalWallSec: Number(m.totalWallSec || 0),
        totalCpuSec: Number(m.totalCpuSec || 0),
        jobCount: Number(m.jobCount || 0),
        peakMemoryMB: Number(m.peakMemoryMB || 0)
      },
      daily: {
        totalWallSec: Number(d.totalWallSec || 0),
        totalCpuSec: Number(d.totalCpuSec || 0),
        jobCount: Number(d.jobCount || 0),
        peakMemoryMB: Number(d.peakMemoryMB || 0)
      }
    };
  }

  async function getGlobalMonthlyUsage(now = new Date()) {
    const monthKey = getMonthKey(now);
    try {
      const snap = await firestore.doc(`system_config/global_usage_${monthKey}`).get();
      if (snap.exists) {
        const d = snap.data() || {};
        return { monthKey, totalWallSec: Number(d.totalWallSec || 0) };
      }
    } catch (_) {}
    return { monthKey, totalWallSec: 0 };
  }

  async function checkComputeQuota({ uid, userProfile = {}, activeJobsCount = 0, now = new Date() }) {
    const quota = resolveEffectiveQuota(userProfile, now.getTime());
    if (quota.isAdmin) {
      return { allowed: true, quota, usage: null };
    }

    const accessCfg = await getAccessConfig();
    if (accessCfg.requireEmailVerification && userProfile.emailVerified === false) {
      return {
        allowed: false,
        status: 403,
        code: 'EMAIL_NOT_VERIFIED',
        error: 'Please verify your email address before running AnalysisSuite compute jobs.',
        quota
      };
    }
    if (quota.maxConcurrentJobs > 0 && activeJobsCount >= quota.maxConcurrentJobs) {
      return {
        allowed: false,
        status: 429,
        code: 'CONCURRENT_JOB_LIMIT',
        error: `Your ${quota.label} tier allows at most ${quota.maxConcurrentJobs} concurrent compute job(s).`,
        quota
      };
    }

    const [usage, globalUsage] = await Promise.all([
      getUserUsageSnapshot(uid, now),
      getGlobalMonthlyUsage(now)
    ]);

    if (accessCfg.globalMonthlyComputeSec > 0 && globalUsage.totalWallSec >= accessCfg.globalMonthlyComputeSec) {
      return {
        allowed: false,
        status: 503,
        code: 'GLOBAL_COMPUTE_LIMIT',
        error: 'Global monthly compute safety ceiling has been reached. Read-only browsing remains available.',
        quota,
        usage
      };
    }
    if (quota.dailyComputeSec > 0 && usage.daily.totalWallSec >= quota.dailyComputeSec) {
      return {
        allowed: false,
        status: 429,
        code: 'DAILY_COMPUTE_QUOTA',
        error: `Daily compute limit reached (${Math.round(usage.daily.totalWallSec / 60)} / ${Math.round(quota.dailyComputeSec / 60)} min).`,
        quota,
        usage
      };
    }
    if (quota.monthlyComputeSec > 0 && usage.monthly.totalWallSec >= quota.monthlyComputeSec) {
      return {
        allowed: false,
        status: 429,
        code: 'MONTHLY_COMPUTE_QUOTA',
        error: `Monthly compute limit reached (${Math.round(usage.monthly.totalWallSec / 60)} / ${Math.round(quota.monthlyComputeSec / 60)} min).`,
        quota,
        usage
      };
    }
    return { allowed: true, quota, usage };
  }

  async function recordJobUsage({
    uid,
    service = serviceName,
    jobId = '',
    label = '',
    wallMs = 0,
    cpuSec = 0,
    peakMemoryMB = 0,
    exitCode = 0,
    terminationReason = null,
    now = new Date()
  }) {
    if (!uid || uid === 'user_default_local') return null;
    const wallSec = Math.max(0, Math.round((Number(wallMs || 0) / 1000) * 100) / 100);
    const cleanCpuSec = Math.max(0, Math.round(Number(cpuSec || 0) * 100) / 100);
    const cleanPeakMB = Math.max(0, Math.round(Number(peakMemoryMB || 0) * 10) / 10);
    const monthKey = getMonthKey(now);
    const dayKey = getDayKey(now);
    const nowIso = now.toISOString();
    const svcField = service === 'analysiscloud' ? 'analysiscloudWallSec' : 'reactcloudWallSec';

    const updateDoc = async (docPath, extra = {}) => {
      const ref = firestore.doc(docPath);
      const snap = await ref.get();
      const prev = snap.exists ? (snap.data() || {}) : {};
      const next = {
        ...prev,
        ...extra,
        totalWallSec: Math.round((Number(prev.totalWallSec || 0) + wallSec) * 100) / 100,
        totalCpuSec: Math.round((Number(prev.totalCpuSec || 0) + cleanCpuSec) * 100) / 100,
        jobCount: Number(prev.jobCount || 0) + 1,
        peakMemoryMB: Math.max(Number(prev.peakMemoryMB || 0), cleanPeakMB),
        [svcField]: Math.round((Number(prev[svcField] || 0) + wallSec) * 100) / 100,
        lastJobAt: nowIso,
        lastJobId: String(jobId || ''),
        lastJobLabel: String(label || '').slice(0, 140),
        lastExitCode: Number(exitCode ?? 0),
        lastTerminationReason: terminationReason || null,
        updatedAt: nowIso
      };
      await ref.set(next, { merge: true });
      return next;
    };

    const [monthly, daily] = await Promise.all([
      updateDoc(`users/${uid}/usage_monthly/${monthKey}`, { uid, monthKey }),
      updateDoc(`users/${uid}/usage_daily/${dayKey}`, { uid, dayKey }),
      updateDoc(`system_config/global_usage_${monthKey}`, { monthKey }).catch(() => null)
    ]);
    return { monthKey, dayKey, wallSec, cpuSec: cleanCpuSec, peakMemoryMB: cleanPeakMB, monthly, daily };
  }

  return {
    TIER_DEFAULTS,
    VALID_TIERS,
    getMonthKey,
    getDayKey,
    normalizeTier,
    resolveEffectiveQuota,
    getAccessConfig,
    loadUserProfile,
    getUserUsageSnapshot,
    getGlobalMonthlyUsage,
    checkComputeQuota,
    recordJobUsage
  };
}

module.exports = {
  VALID_TIERS,
  TIER_DEFAULTS,
  DEFAULT_ACCESS_CONFIG,
  getMonthKey,
  getDayKey,
  normalizeTier,
  resolveEffectiveQuota,
  createUsageMeteringManager
};
