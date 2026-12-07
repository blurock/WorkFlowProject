/**
 * Unified Broken-Session Housekeeping Sweeper for REACTCLOUD
 *
 * Centralizes cleanup of all broken / abandoned session artifacts in one job:
 *  1. Expired Firestore temporary molecule sessions (users/{uid}/temp_sessions/{sessionId})
 *  2. Orphaned /tmp job workspace directories (via jobControl.sweepTmpOrphans)
 *  3. Optional purge of legacy temporary records lingering in permanent Molecules
 *
 * Can be triggered in three ways (all invoking the same runHousekeepingSweep()):
 *  - Opportunistic throttled background sweep on incoming temp-session requests
 *    (handles Cloud Run cold starts seamlessly without adding request latency)
 *  - Periodic in-process timer while the container is warm (default every 30 min)
 *  - Explicit Admin / Cloud Scheduler endpoint: POST /api/admin/housekeeping/sweep
 */

const DEFAULT_SWEEP_INTERVAL_MS = Number(process.env.HOUSEKEEPING_SWEEP_INTERVAL_MS || 30 * 60 * 1000); // 30 minutes
const DEFAULT_TMP_ORPHAN_MAX_AGE_MS = Number(process.env.TMP_ORPHAN_MAX_AGE_MS || 60 * 60 * 1000); // 1 hour

function createSessionHousekeeping({
  tempMoleculeStore,
  jobControl = null,
  tmpRootDir = '/tmp/reactcloud/users',
  sweepIntervalMs = DEFAULT_SWEEP_INTERVAL_MS,
  tmpOrphanMaxAgeMs = DEFAULT_TMP_ORPHAN_MAX_AGE_MS
}) {
  let lastSweepStartedAt = 0;
  let lastSweepResult = null;
  let inFlightPromise = null;
  let intervalHandle = null;

  async function runHousekeepingSweep({
    reason = 'manual',
    forceAllTemp = false,
    personalUid = null,
    nowMs = Date.now()
  } = {}) {
    if (inFlightPromise && !forceAllTemp) {
      return inFlightPromise;
    }

    const startedAtIso = new Date(nowMs).toISOString();
    lastSweepStartedAt = nowMs;

    const execute = async () => {
      const report = {
        ok: true,
        reason,
        startedAt: startedAtIso,
        completedAt: null,
        durationMs: 0,
        tempSessions: null,
        tmpOrphans: null,
        errors: []
      };

      // 1. Sweep expired temporary molecule sessions in Firestore
      if (tempMoleculeStore) {
        try {
          report.tempSessions = await tempMoleculeStore.sweepExpiredTempSessions({
            nowMs,
            forceAll: Boolean(forceAllTemp),
            personalUid
          });
          if (report.tempSessions?.errors?.length) {
            report.errors.push(...report.tempSessions.errors);
          }
        } catch (err) {
          report.errors.push({ step: 'tempSessions', error: err.message });
        }
      }

      // 2. Sweep orphaned /tmp job workspace directories
      if (jobControl && typeof jobControl.sweepTmpOrphans === 'function') {
        try {
          report.tmpOrphans = jobControl.sweepTmpOrphans(tmpRootDir, tmpOrphanMaxAgeMs);
        } catch (err) {
          report.errors.push({ step: 'tmpOrphans', error: err.message });
        }
      }

      const endMs = Date.now();
      report.completedAt = new Date(endMs).toISOString();
      report.durationMs = endMs - nowMs;
      lastSweepResult = report;

      const sweptSess = report.tempSessions?.sweptSessions || 0;
      const sweptMols = report.tempSessions?.deletedMolecules || 0;
      const sweptDirs = report.tmpOrphans?.purgedCount || 0;
      if (sweptSess > 0 || sweptDirs > 0 || reason === 'manual' || reason === 'scheduler') {
        console.log(
          `[Housekeeping:${reason}] Swept ${sweptSess} temp session(s) (${sweptMols} molecule(s)), ` +
          `${sweptDirs} orphaned /tmp dir(s) in ${report.durationMs}ms.`
        );
      }

      return report;
    };

    inFlightPromise = execute().finally(() => {
      inFlightPromise = null;
    });
    return inFlightPromise;
  }

  /**
   * Non-blocking throttled trigger: invokes a background sweep if at least
   * sweepIntervalMs has elapsed since the previous sweep.
   */
  function maybeTriggerBackgroundSweep(reason = 'opportunistic') {
    const now = Date.now();
    if (inFlightPromise || (now - lastSweepStartedAt) < sweepIntervalMs) {
      return false;
    }
    runHousekeepingSweep({ reason, nowMs: now }).catch((err) => {
      console.warn(`[Housekeeping:${reason}] Background sweep error:`, err.message);
    });
    return true;
  }

  function startPeriodicTimer() {
    if (intervalHandle) return;
    intervalHandle = setInterval(() => {
      runHousekeepingSweep({ reason: 'periodic' }).catch((err) => {
        console.warn('[Housekeeping:periodic] Sweep error:', err.message);
      });
    }, sweepIntervalMs);
    if (typeof intervalHandle.unref === 'function') {
      intervalHandle.unref();
    }
  }

  function stopPeriodicTimer() {
    if (intervalHandle) {
      clearInterval(intervalHandle);
      intervalHandle = null;
    }
  }

  function getStatus() {
    return {
      sweepIntervalMs,
      lastSweepStartedAt: lastSweepStartedAt ? new Date(lastSweepStartedAt).toISOString() : null,
      inProgress: Boolean(inFlightPromise),
      lastSweepResult
    };
  }

  return {
    runHousekeepingSweep,
    maybeTriggerBackgroundSweep,
    startPeriodicTimer,
    stopPeriodicTimer,
    getStatus
  };
}

module.exports = {
  DEFAULT_SWEEP_INTERVAL_MS,
  createSessionHousekeeping
};
