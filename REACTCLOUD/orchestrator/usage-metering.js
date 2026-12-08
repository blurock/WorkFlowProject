/**
 * Per-User Compute/RAM Metering, Tier Allocations & Quota Enforcement
 *
 * Shared logic used by both REACTCLOUD and ANALYSISCLOUD orchestrators so all
 * compute time (wall + CPU) and peak RAM roll up into unified Firestore docs:
 *   - users/{uid}/usage_monthly/{YYYY-MM}
 *   - users/{uid}/usage_daily/{YYYY-MM-DD}
 *   - system_config/global_usage_{YYYY-MM}
 *   - system_config/access
 */

const VALID_TIERS = ['free', 'academic', 'contract', 'admin'];

const TIER_DEFAULTS = {
  free: {
    tier: 'free',
    label: 'Free (Verified)',
    monthlyComputeSec: 60 * 60,     // 60 min / month
    dailyComputeSec: 15 * 60,       // 15 min / day
    softCheckpointSec: 180,         // 3 min
    hardJobTimeoutSec: 300,         // 5 min
    maxConcurrentJobs: 1,
    maxStorageMB: 100,
    readOnlyLogRetentionDays: 2
  },
  academic: {
    tier: 'academic',
    label: 'Academic (Research)',
    monthlyComputeSec: 5 * 60 * 60, // 5 hrs / month
    dailyComputeSec: 60 * 60,       // 60 min / day
    softCheckpointSec: 300,         // 5 min
    hardJobTimeoutSec: 900,         // 15 min
    maxConcurrentJobs: 2,
    maxStorageMB: 500,
    readOnlyLogRetentionDays: 3
  },
  contract: {
    tier: 'contract',
    label: 'Contract (Custom)',
    monthlyComputeSec: 20 * 60 * 60, // 20 hrs / month default (editable per contract)
    dailyComputeSec: 4 * 60 * 60,    // 4 hrs / day
    softCheckpointSec: 600,          // 10 min
    hardJobTimeoutSec: 1800,         // 30 min (hexadecane!)
    maxConcurrentJobs: 3,
    maxStorageMB: 2048,
    readOnlyLogRetentionDays: 7
  },
  admin: {
    tier: 'admin',
    label: 'Administrator',
    monthlyComputeSec: 0,           // 0 = unlimited
    dailyComputeSec: 0,             // 0 = unlimited
    softCheckpointSec: 180,         // 3 min interactive prompt with Run to Completion
    hardJobTimeoutSec: 1800,        // 30 min
    maxConcurrentJobs: 4,
    maxStorageMB: 0,                // 0 = unlimited
    readOnlyLogRetentionDays: 7
  }
};

const DEFAULT_ACCESS_CONFIG = {
  globalMonthlyComputeSec: Number(process.env.GLOBAL_MONTHLY_COMPUTE_SEC || 50 * 60 * 60), // 50 hrs/mo safety ceiling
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

/**
 * Resolves a user's effective quota combining tier defaults, contract expiration check,
 * and any Admin per-user customQuota overrides.
 */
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
    const numFields = [
      'monthlyComputeSec',
      'dailyComputeSec',
      'softCheckpointSec',
      'hardJobTimeoutSec',
      'maxConcurrentJobs',
      'maxStorageMB',
      'readOnlyLogRetentionDays'
    ];
    for (const f of numFields) {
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

function createUsageMeteringManager({ firestore, serviceName = 'reactcloud' }) {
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
            : DEFAULT_ACCESS_CONFIG.requireEmailVerification,
          updatedAt: d.updatedAt || null,
          updatedBy: d.updatedBy || null
        };
      }
      accessConfigLoadedAt = Date.now();
    } catch (_) {
      // fall back to cached config
    }
    return accessConfigCache;
  }

  async function updateAccessConfig(patch = {}, updatedBy = 'admin') {
    const current = await getAccessConfig(true);
    const next = {
      globalMonthlyComputeSec: patch.globalMonthlyComputeSec !== undefined
        ? Math.max(0, Number(patch.globalMonthlyComputeSec) || 0)
        : current.globalMonthlyComputeSec,
      requireAdminApprovalForNewUsers: patch.requireAdminApprovalForNewUsers !== undefined
        ? Boolean(patch.requireAdminApprovalForNewUsers)
        : current.requireAdminApprovalForNewUsers,
      requireEmailVerification: patch.requireEmailVerification !== undefined
        ? Boolean(patch.requireEmailVerification)
        : current.requireEmailVerification,
      updatedAt: new Date().toISOString(),
      updatedBy: String(updatedBy || 'admin')
    };
    await firestore.doc('system_config/access').set(next, { merge: true });
    accessConfigCache = next;
    accessConfigLoadedAt = Date.now();
    return next;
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
        peakMemoryMB: Number(m.peakMemoryMB || 0),
        reactcloudWallSec: Number(m.reactcloudWallSec || 0),
        analysiscloudWallSec: Number(m.analysiscloudWallSec || 0),
        lastJobAt: m.lastJobAt || null,
        lastJobLabel: m.lastJobLabel || null
      },
      daily: {
        totalWallSec: Number(d.totalWallSec || 0),
        totalCpuSec: Number(d.totalCpuSec || 0),
        jobCount: Number(d.jobCount || 0),
        peakMemoryMB: Number(d.peakMemoryMB || 0),
        lastJobAt: d.lastJobAt || null
      }
    };
  }

  async function getGlobalMonthlyUsage(now = new Date()) {
    const monthKey = getMonthKey(now);
    try {
      const snap = await firestore.doc(`system_config/global_usage_${monthKey}`).get();
      if (snap.exists) {
        const d = snap.data() || {};
        return {
          monthKey,
          totalWallSec: Number(d.totalWallSec || 0),
          totalCpuSec: Number(d.totalCpuSec || 0),
          jobCount: Number(d.jobCount || 0),
          peakMemoryMB: Number(d.peakMemoryMB || 0),
          updatedAt: d.updatedAt || null
        };
      }
    } catch (_) {}
    return { monthKey, totalWallSec: 0, totalCpuSec: 0, jobCount: 0, peakMemoryMB: 0, updatedAt: null };
  }

  /**
   * Pre-flight quota gate called before spawning a native compute job (`chemdb` / `Reaction.exe`).
   * Returns { allowed: true, quota, usage } or { allowed: false, status, code, error, quota, usage }.
   */
  async function checkComputeQuota({ uid, userProfile = {}, activeJobsCount = 0, now = new Date() }) {
    const quota = resolveEffectiveQuota(userProfile, now.getTime());
    if (quota.isAdmin) {
      return { allowed: true, quota, usage: null };
    }

    const accessCfg = await getAccessConfig();

    // 1. Verified email requirement for self-service compute jobs
    if (accessCfg.requireEmailVerification && userProfile.emailVerified === false) {
      return {
        allowed: false,
        status: 403,
        code: 'EMAIL_NOT_VERIFIED',
        error: 'Please verify your email address before running compute jobs. Read-only catalog browsing remains available.',
        quota
      };
    }

    // 2. Concurrent heavy jobs limit
    if (quota.maxConcurrentJobs > 0 && activeJobsCount >= quota.maxConcurrentJobs) {
      return {
        allowed: false,
        status: 429,
        code: 'CONCURRENT_JOB_LIMIT',
        error: `Your ${quota.label} tier allows at most ${quota.maxConcurrentJobs} concurrent compute job(s). Wait for your active job to finish or stop it first.`,
        quota
      };
    }

    // 3. Storage quota check
    const storageUsedBytes = Number(userProfile.storageUsedBytes || 0);
    if (quota.maxStorageMB > 0 && storageUsedBytes > quota.maxStorageMB * 1024 * 1024) {
      const usedMB = (storageUsedBytes / (1024 * 1024)).toFixed(1);
      return {
        allowed: false,
        status: 429,
        code: 'STORAGE_QUOTA_EXCEEDED',
        error: `Storage quota exceeded (${usedMB} MB / ${quota.maxStorageMB} MB). Please prune old logs or request a higher allocation.`,
        quota
      };
    }

    const [usage, globalUsage] = await Promise.all([
      getUserUsageSnapshot(uid, now),
      getGlobalMonthlyUsage(now)
    ]);

    // 4. Global monthly compute safety ceiling
    if (accessCfg.globalMonthlyComputeSec > 0 && globalUsage.totalWallSec >= accessCfg.globalMonthlyComputeSec) {
      return {
        allowed: false,
        status: 503,
        code: 'GLOBAL_COMPUTE_LIMIT',
        error: 'Global monthly compute safety ceiling has been reached. Read-only browsing and downloads remain available.',
        quota,
        usage
      };
    }

    // 5. Daily per-user compute quota
    if (quota.dailyComputeSec > 0 && usage.daily.totalWallSec >= quota.dailyComputeSec) {
      const minsUsed = Math.round(usage.daily.totalWallSec / 60);
      const minsLimit = Math.round(quota.dailyComputeSec / 60);
      return {
        allowed: false,
        status: 429,
        code: 'DAILY_COMPUTE_QUOTA',
        error: `Daily compute limit reached (${minsUsed} / ${minsLimit} min on ${quota.label} tier). Quotas reset daily at 00:00 UTC, or you can request a Research / Contract allocation.`,
        quota,
        usage
      };
    }

    // 6. Monthly per-user compute quota
    if (quota.monthlyComputeSec > 0 && usage.monthly.totalWallSec >= quota.monthlyComputeSec) {
      const minsUsed = Math.round(usage.monthly.totalWallSec / 60);
      const minsLimit = Math.round(quota.monthlyComputeSec / 60);
      return {
        allowed: false,
        status: 429,
        code: 'MONTHLY_COMPUTE_QUOTA',
        error: `Monthly compute limit reached (${minsUsed} / ${minsLimit} min on ${quota.label} tier). Request a Research / Contract allocation for higher limits.`,
        quota,
        usage
      };
    }

    return { allowed: true, quota, usage };
  }

  /**
   * Records completed/cancelled compute job wall-time, CPU-time, and peak RAM into Firestore.
   */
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

    const updateUsageDoc = async (docPath, extraFields = {}) => {
      const ref = firestore.doc(docPath);
      const snap = await ref.get();
      const prev = snap.exists ? (snap.data() || {}) : {};
      const next = {
        ...prev,
        ...extraFields,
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
      updateUsageDoc(`users/${uid}/usage_monthly/${monthKey}`, { uid, monthKey }),
      updateUsageDoc(`users/${uid}/usage_daily/${dayKey}`, { uid, dayKey }),
      updateUsageDoc(`system_config/global_usage_${monthKey}`, { monthKey }).catch(() => null)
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
    updateAccessConfig,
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
