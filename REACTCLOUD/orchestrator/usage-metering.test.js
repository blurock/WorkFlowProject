const test = require('node:test');
const assert = require('node:assert/strict');
const {
  TIER_DEFAULTS,
  resolveEffectiveQuota,
  createUsageMeteringManager
} = require('./usage-metering');

function createMockFirestore() {
  const docs = new Map();
  function makeDocRef(docPath) {
    return {
      path: docPath,
      async get() {
        const val = docs.get(docPath);
        return {
          exists: val !== undefined,
          id: docPath.split('/').pop(),
          data: () => (val !== undefined ? JSON.parse(JSON.stringify(val)) : undefined)
        };
      },
      async set(data, opts) {
        if (opts && opts.merge && docs.has(docPath)) {
          docs.set(docPath, { ...docs.get(docPath), ...JSON.parse(JSON.stringify(data)) });
        } else {
          docs.set(docPath, JSON.parse(JSON.stringify(data)));
        }
      }
    };
  }
  return {
    docs,
    doc(p) { return makeDocRef(p); }
  };
}

test('resolveEffectiveQuota applies tier defaults, customQuota overrides, and contract expiration fallback', () => {
  const freeQ = resolveEffectiveQuota({ tier: 'free' });
  assert.equal(freeQ.monthlyComputeSec, TIER_DEFAULTS.free.monthlyComputeSec);
  assert.equal(freeQ.maxConcurrentJobs, 1);

  const academicCustom = resolveEffectiveQuota({
    tier: 'academic',
    customQuota: { monthlyComputeSec: 36000, hardJobTimeoutSec: 1200 }
  });
  assert.equal(academicCustom.tier, 'academic');
  assert.equal(academicCustom.monthlyComputeSec, 36000);
  assert.equal(academicCustom.hardJobTimeoutSec, 1200);
  assert.equal(academicCustom.dailyComputeSec, TIER_DEFAULTS.academic.dailyComputeSec);

  const expiredContract = resolveEffectiveQuota({
    tier: 'contract',
    contractExpiresAt: '2020-01-01T00:00:00Z',
    customQuota: { monthlyComputeSec: 999999 }
  }, Date.parse('2026-12-08T00:00:00Z'));
  assert.equal(expiredContract.tier, 'free');
  assert.equal(expiredContract.contractExpired, true);
  assert.equal(expiredContract.monthlyComputeSec, TIER_DEFAULTS.free.monthlyComputeSec);

  const adminQ = resolveEffectiveQuota({ role: 'admin', tier: 'free' });
  assert.equal(adminQ.tier, 'admin');
  assert.equal(adminQ.monthlyComputeSec, 0);
});

test('recordJobUsage rolls up wall-time, CPU-time, peak RAM across REACTCLOUD & ANALYSISCLOUD and enforces quotas', async () => {
  const firestore = createMockFirestore();
  const metering = createUsageMeteringManager({ firestore, serviceName: 'reactcloud' });
  const now = new Date('2026-12-08T12:00:00Z');

  // Unverified email blocked on compute
  const unverifiedCheck = await metering.checkComputeQuota({
    uid: 'u1',
    userProfile: { tier: 'free', emailVerified: false },
    activeJobsCount: 0,
    now
  });
  assert.equal(unverifiedCheck.allowed, false);
  assert.equal(unverifiedCheck.code, 'EMAIL_NOT_VERIFIED');

  // Concurrent job limit enforced for Free tier (max 1)
  const concCheck = await metering.checkComputeQuota({
    uid: 'u1',
    userProfile: { tier: 'free', emailVerified: true },
    activeJobsCount: 1,
    now
  });
  assert.equal(concCheck.allowed, false);
  assert.equal(concCheck.code, 'CONCURRENT_JOB_LIMIT');

  // Record 10 min REACTCLOUD + 6 min ANALYSISCLOUD = 16 min (> 15 min free daily limit)
  await metering.recordJobUsage({
    uid: 'u1',
    service: 'reactcloud',
    jobId: 'j1',
    label: 'Submechanism: butane',
    wallMs: 600_000,
    cpuSec: 420.5,
    peakMemoryMB: 210.4,
    now
  });
  await metering.recordJobUsage({
    uid: 'u1',
    service: 'analysiscloud',
    jobId: 'j2',
    label: 'FindPaths',
    wallMs: 360_000,
    cpuSec: 310.2,
    peakMemoryMB: 485.0,
    now
  });

  const snap = await metering.getUserUsageSnapshot('u1', now);
  assert.equal(snap.monthly.totalWallSec, 960);
  assert.equal(snap.monthly.totalCpuSec, 730.7);
  assert.equal(snap.monthly.peakMemoryMB, 485);
  assert.equal(snap.monthly.reactcloudWallSec, 600);
  assert.equal(snap.monthly.analysiscloudWallSec, 360);
  assert.equal(snap.monthly.jobCount, 2);

  // Free user now exceeds daily limit (960s >= 900s)
  const dailyCheck = await metering.checkComputeQuota({
    uid: 'u1',
    userProfile: { tier: 'free', emailVerified: true },
    activeJobsCount: 0,
    now
  });
  assert.equal(dailyCheck.allowed, false);
  assert.equal(dailyCheck.code, 'DAILY_COMPUTE_QUOTA');

  // Academic user with same usage is allowed (960s < 3600s daily)
  const academicCheck = await metering.checkComputeQuota({
    uid: 'u1',
    userProfile: { tier: 'academic', emailVerified: true },
    activeJobsCount: 1,
    now
  });
  assert.equal(academicCheck.allowed, true);

  // Global monthly ceiling blocks non-admin when exceeded
  await metering.updateAccessConfig({ globalMonthlyComputeSec: 900 }, 'admin1');
  const globalCheck = await metering.checkComputeQuota({
    uid: 'u1',
    userProfile: { tier: 'academic', emailVerified: true },
    activeJobsCount: 0,
    now
  });
  assert.equal(globalCheck.allowed, false);
  assert.equal(globalCheck.code, 'GLOBAL_COMPUTE_LIMIT');

  // Admin always bypasses compute ceilings
  const adminCheck = await metering.checkComputeQuota({
    uid: 'admin1',
    userProfile: { role: 'admin', emailVerified: true },
    activeJobsCount: 0,
    now
  });
  assert.equal(adminCheck.allowed, true);
});
