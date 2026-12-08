/**
 * Job Lifecycle Controller, Runaway Watchdog & /tmp Orphan Sweeper
 *
 * Tracks active native child processes (`chemdb` / `Reaction.exe`), providing:
 *  - Explicit Stop/Cancel (`POST .../jobs/:jobId/cancel`) killing the full process group
 *  - Interactive "Continue?" soft checkpoint (`POST .../jobs/:jobId/extend`)
 *  - Objective runaway protection:
 *      * Output stall timeout (default 300s / 5 min with 0 stdout/stderr bytes; 600s / 10 min for Admin)
 *      * Infinite log flood cap (default 50 MB stdout+stderr)
 *      * Linux `/proc/<pid>/status` RSS memory watchdog (default 1600 MB on 2 GiB Cloud Run)
 *      * Hard per-job timeout ceiling
 *  - Client HTTP disconnect cleanup (kills abandoned tabs after a short grace window)
 *  - Periodic `/tmp` orphan workspace sweeper (protects Cloud Run tmpfs RAM)
 */

const fs = require('fs');
const path = require('path');

function readLinuxProcessRssKB(pid) {
  if (!pid || process.platform !== 'linux') return null;
  try {
    const statusText = fs.readFileSync(`/proc/${pid}/status`, 'utf8');
    let vmRssKB = 0;
    let vmHwmKB = 0;
    const rssMatch = statusText.match(/^VmRSS:\s+(\d+)\s+kB/m);
    if (rssMatch) vmRssKB = Number(rssMatch[1]) || 0;
    const hwmMatch = statusText.match(/^VmHWM:\s+(\d+)\s+kB/m);
    if (hwmMatch) vmHwmKB = Number(hwmMatch[1]) || 0;
    return { vmRssKB, vmHwmKB };
  } catch (_) {
    return null;
  }
}

function readLinuxProcessCpuSec(pid) {
  if (!pid || process.platform !== 'linux') return null;
  try {
    const statText = fs.readFileSync(`/proc/${pid}/stat`, 'utf8');
    const closeParen = statText.lastIndexOf(')');
    if (closeParen === -1) return null;
    const fields = statText.slice(closeParen + 2).trim().split(/\s+/);
    // After ')': index 11 = utime, index 12 = stime (in clock ticks, typically 100 Hz on Linux)
    const utime = Number(fields[11] || 0);
    const stime = Number(fields[12] || 0);
    const totalTicks = utime + stime;
    if (!Number.isFinite(totalTicks) || totalTicks < 0) return null;
    return Math.round((totalTicks / 100) * 100) / 100;
  } catch (_) {
    return null;
  }
}

function killProcessTree(child, signal = 'SIGTERM') {
  if (!child || !child.pid || child.killed) return;
  try {
    // Negative PID kills the entire detached process group (including subshells)
    process.kill(-child.pid, signal);
  } catch (_) {
    try {
      child.kill(signal);
    } catch (__) {
      // already exited
    }
  }
}

function sanitizeClientJobId(raw) {
  const clean = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9._-]/g, '')
    .slice(0, 80);
  return clean || null;
}

function createJobControlManager({
  serviceName = 'reactcloud',
  defaultSoftCheckpointMs = Number(process.env.JOB_SOFT_CHECKPOINT_MS || 180000),
  defaultHardTimeoutMs = Number(process.env.JOB_HARD_TIMEOUT_MS || 600000),
  adminHardTimeoutMs = Number(process.env.ADMIN_JOB_HARD_TIMEOUT_MS || 1800000),
  checkpointGraceMs = Number(process.env.JOB_CHECKPOINT_GRACE_MS || 90000),
  stallTimeoutMs = Number(process.env.JOB_STALL_TIMEOUT_MS || 300000),
  adminStallTimeoutMs = Number(process.env.ADMIN_JOB_STALL_TIMEOUT_MS || 600000),
  maxOutputBytes = Number(process.env.JOB_MAX_OUTPUT_BYTES || 50 * 1024 * 1024),
  maxRssMB = Number(process.env.JOB_MAX_RSS_MB || 1600),
  pollIntervalMs = Number(process.env.JOB_WATCHDOG_POLL_MS || 2000),
  disconnectGraceMs = Number(process.env.JOB_DISCONNECT_GRACE_MS || 5000),
  recentTtlMs = 60 * 1000,
  onJobFinished = null
} = {}) {
  const activeJobs = new Map();
  const recentJobs = new Map();

  function formatTerminationMessage(reason, job) {
    switch (reason) {
      case 'USER_CANCELLED':
        return `Job '${job.label}' was stopped by user.`;
      case 'CLIENT_DISCONNECTED':
        return `Job '${job.label}' was stopped because the browser session disconnected.`;
      case 'CHECKPOINT_EXPIRED':
        return `Job '${job.label}' was automatically stopped because the long-running continuation prompt was not confirmed in time.`;
      case 'OUTPUT_STALL':
        return `Job '${job.label}' was stopped as a stalled/runaway process (no output for ${Math.round(job.stallTimeoutMs / 1000)}s).`;
      case 'MAX_OUTPUT_EXCEEDED':
        return `Job '${job.label}' was stopped because its output exceeded ${Math.round(job.maxOutputBytes / (1024 * 1024))} MB.`;
      case 'MEMORY_LIMIT_EXCEEDED':
        return `Job '${job.label}' was stopped because memory usage (${job.currentRssMB} MB) exceeded the safety limit (${job.maxRssMB} MB).`;
      case 'HARD_TIMEOUT':
        return `Job '${job.label}' reached its maximum allowed runtime (${Math.round(job.hardTimeoutMs / 1000)}s).`;
      default:
        return `Job '${job.label}' was terminated (${reason}).`;
    }
  }

  function snapshotJob(job) {
    const now = Date.now();
    const elapsedMs = (job.finishedAt || now) - job.startedAt;
    return {
      jobId: job.jobId,
      service: serviceName,
      uid: job.uid,
      label: job.label,
      status: job.status,
      startedAt: new Date(job.startedAt).toISOString(),
      finishedAt: job.finishedAt ? new Date(job.finishedAt).toISOString() : null,
      elapsedMs,
      stdoutBytes: job.stdoutBytes,
      lastOutputAgeMs: Math.max(0, (job.finishedAt || now) - job.lastOutputAt),
      currentRssMB: job.currentRssMB,
      peakMemoryMB: job.peakMemoryMB,
      cpuSec: job.cpuSec || 0,
      softCheckpointMs: job.softCheckpointMs,
      nextCheckpointAtMs: job.nextCheckpointAtMs,
      hardTimeoutMs: job.hardTimeoutMs,
      checkpointPending: job.checkpointPending,
      checkpointDeadlineAt: job.checkpointDeadlineAt ? new Date(job.checkpointDeadlineAt).toISOString() : null,
      checkpointRemainingSec: job.checkpointPending && job.checkpointDeadlineAt
        ? Math.max(0, Math.ceil((job.checkpointDeadlineAt - now) / 1000))
        : 0,
      checkpointGraceSec: Math.max(1, Math.round(checkpointGraceMs / 1000)),
      canExtend: job.status === 'running' && (elapsedMs + 5000 < job.hardTimeoutMs),
      extendCount: job.extendCount,
      terminationReason: job.terminationReason,
      terminationMessage: job.terminationMessage
    };
  }

  function terminateJobInternal(job, reason) {
    if (!job || job.terminated) return false;
    job.terminated = true;
    job.terminationReason = reason;
    job.terminationMessage = formatTerminationMessage(reason, job);
    job.status = reason === 'USER_CANCELLED' ? 'cancelled' : 'killed';
    job.checkpointPending = false;
    job.checkpointDeadlineAt = null;

    if (job.disconnectTimer) {
      clearTimeout(job.disconnectTimer);
      job.disconnectTimer = null;
    }

    console.warn(`[JobControl:${serviceName}] Terminating job ${job.jobId} (uid=${job.uid}, reason=${reason}): ${job.terminationMessage}`);

    const child = job.child;
    if (child && !child.killed) {
      killProcessTree(child, 'SIGTERM');
      job.forceKillTimer = setTimeout(() => {
        killProcessTree(child, 'SIGKILL');
      }, 2500);
      if (job.forceKillTimer.unref) job.forceKillTimer.unref();
    }

    if (typeof job.onTerminate === 'function') {
      try {
        job.onTerminate(reason, job.terminationMessage);
      } catch (_) {}
    }
    return true;
  }

  function registerJob({
    jobId,
    uid,
    label = 'Compute Job',
    isAdmin = false,
    softCheckpointMs,
    hardTimeoutMs,
    stallTimeoutMs: customStallMs,
    maxOutputBytes: customMaxOut,
    maxRssMB: customMaxRss,
    onTerminate = null
  }) {
    const now = Date.now();
    const resolvedHard = Number(hardTimeoutMs || (isAdmin ? adminHardTimeoutMs : defaultHardTimeoutMs));
    const resolvedSoft = Number(softCheckpointMs || defaultSoftCheckpointMs);

    const job = {
      jobId: String(jobId),
      uid: String(uid || 'unknown'),
      label: String(label || 'Compute Job'),
      isAdmin: Boolean(isAdmin),
      status: 'running',
      startedAt: now,
      finishedAt: null,
      lastOutputAt: now,
      stdoutBytes: 0,
      currentRssMB: 0,
      peakMemoryMB: 0,
      cpuSec: 0,
      softCheckpointMs: resolvedSoft,
      nextCheckpointAtMs: resolvedSoft > 0 && resolvedSoft < resolvedHard ? resolvedSoft : resolvedHard,
      hardTimeoutMs: resolvedHard,
      stallTimeoutMs: Number(customStallMs !== undefined ? customStallMs : (isAdmin ? Math.max(stallTimeoutMs, adminStallTimeoutMs) : stallTimeoutMs)),
      maxOutputBytes: Number(customMaxOut || maxOutputBytes),
      maxRssMB: Number(customMaxRss || maxRssMB),
      checkpointPending: false,
      checkpointDeadlineAt: null,
      extendCount: 0,
      terminated: false,
      terminationReason: null,
      terminationMessage: null,
      child: null,
      onTerminate,
      watchdogTimer: null,
      forceKillTimer: null,
      disconnectTimer: null
    };

    activeJobs.set(job.jobId, job);

    job.watchdogTimer = setInterval(() => {
      if (job.status !== 'running' || job.terminated) return;
      const tickNow = Date.now();
      const elapsedMs = tickNow - job.startedAt;

      // 1. Sample Linux RSS memory & CPU time
      if (job.child && job.child.pid) {
        const mem = readLinuxProcessRssKB(job.child.pid);
        if (mem) {
          const curMB = Math.round((mem.vmRssKB / 1024) * 10) / 10;
          const hwmMB = Math.round((mem.vmHwmKB / 1024) * 10) / 10;
          job.currentRssMB = curMB;
          job.peakMemoryMB = Math.max(job.peakMemoryMB, curMB, hwmMB);
          if (job.maxRssMB > 0 && curMB > job.maxRssMB) {
            terminateJobInternal(job, 'MEMORY_LIMIT_EXCEEDED');
            return;
          }
        }
        const cpu = readLinuxProcessCpuSec(job.child.pid);
        if (cpu !== null && cpu > job.cpuSec) {
          job.cpuSec = cpu;
        }
      }

      // 2. Hard timeout ceiling
      if (job.hardTimeoutMs > 0 && elapsedMs >= job.hardTimeoutMs) {
        terminateJobInternal(job, 'HARD_TIMEOUT');
        return;
      }

      // 3. Output stall (deadlock/hang) watchdog — skip while waiting on user checkpoint
      if (!job.checkpointPending && job.stallTimeoutMs > 0 && (tickNow - job.lastOutputAt) >= job.stallTimeoutMs) {
        terminateJobInternal(job, 'OUTPUT_STALL');
        return;
      }

      // 4. Interactive "Continue?" soft checkpoint
      if (!job.checkpointPending && job.softCheckpointMs > 0 && elapsedMs >= job.nextCheckpointAtMs && job.nextCheckpointAtMs < job.hardTimeoutMs) {
        job.checkpointPending = true;
        job.checkpointDeadlineAt = tickNow + checkpointGraceMs;
        console.log(`[JobControl:${serviceName}] Soft checkpoint triggered for ${job.jobId} at ${Math.round(elapsedMs / 1000)}s (deadline in ${Math.round(checkpointGraceMs / 1000)}s)`);
      } else if (job.checkpointPending && job.checkpointDeadlineAt && tickNow >= job.checkpointDeadlineAt) {
        terminateJobInternal(job, 'CHECKPOINT_EXPIRED');
      }
    }, pollIntervalMs);
    if (job.watchdogTimer.unref) job.watchdogTimer.unref();

    return {
      job,
      attachChild(child) {
        job.child = child;
        if (job.terminated) {
          killProcessTree(child, 'SIGTERM');
          setTimeout(() => killProcessTree(child, 'SIGKILL'), 1500).unref?.();
        }
      },
      recordOutput(byteLen) {
        const n = Number(byteLen || 0);
        if (n <= 0) return;
        job.lastOutputAt = Date.now();
        job.stdoutBytes += n;
        if (job.maxOutputBytes > 0 && job.stdoutBytes > job.maxOutputBytes) {
          terminateJobInternal(job, 'MAX_OUTPUT_EXCEEDED');
        }
      },
      attachHttpDisconnect(res, customGraceMs = disconnectGraceMs) {
        if (!res || typeof res.on !== 'function') return;
        const onClose = () => {
          if (res.writableEnded || job.status !== 'running' || job.terminated) return;
          job.disconnectTimer = setTimeout(() => {
            if (!res.writableEnded && job.status === 'running' && !job.terminated) {
              terminateJobInternal(job, 'CLIENT_DISCONNECTED');
            }
          }, customGraceMs);
          if (job.disconnectTimer.unref) job.disconnectTimer.unref();
        };
        res.on('close', onClose);
      },
      isTerminated() {
        return job.terminated;
      },
      getTermination() {
        return {
          terminated: job.terminated,
          reason: job.terminationReason,
          message: job.terminationMessage,
          peakMemoryMB: job.peakMemoryMB,
          elapsedMs: Date.now() - job.startedAt
        };
      },
      finish(finalStatus) {
        if (job.watchdogTimer) {
          clearInterval(job.watchdogTimer);
          job.watchdogTimer = null;
        }
        if (job.forceKillTimer) {
          clearTimeout(job.forceKillTimer);
          job.forceKillTimer = null;
        }
        if (job.disconnectTimer) {
          clearTimeout(job.disconnectTimer);
          job.disconnectTimer = null;
        }
        job.finishedAt = Date.now();
        job.checkpointPending = false;
        job.checkpointDeadlineAt = null;
        if (!job.terminated) {
          job.status = finalStatus || 'completed';
        }
        activeJobs.delete(job.jobId);
        const snap = snapshotJob(job);
        recentJobs.set(job.jobId, snap);
        const cleanupTimer = setTimeout(() => recentJobs.delete(job.jobId), recentTtlMs);
        if (cleanupTimer.unref) cleanupTimer.unref();
        if (typeof onJobFinished === 'function') {
          try {
            Promise.resolve(onJobFinished(snap)).catch(() => {});
          } catch (_) {}
        }
        return snap;
      }
    };
  }

  function authorizeJobAccess(job, callerUid, isAdmin) {
    if (!job) return { ok: false, status: 404, error: 'Job not found or already expired.' };
    if (!isAdmin && job.uid !== String(callerUid || '')) {
      return { ok: false, status: 403, error: 'Forbidden: Cannot access or control another user’s job.' };
    }
    return { ok: true };
  }

  function getStatus(jobId, callerUid, isAdmin = false) {
    const active = activeJobs.get(String(jobId));
    if (active) {
      const auth = authorizeJobAccess(active, callerUid, isAdmin);
      if (!auth.ok) return auth;
      return { ok: true, found: true, job: snapshotJob(active) };
    }
    const recent = recentJobs.get(String(jobId));
    if (recent) {
      const auth = authorizeJobAccess(recent, callerUid, isAdmin);
      if (!auth.ok) return auth;
      return { ok: true, found: true, job: recent };
    }
    return { ok: true, found: false, job: null };
  }

  function extendJob(jobId, callerUid, isAdmin = false, options = {}) {
    const job = activeJobs.get(String(jobId));
    const auth = authorizeJobAccess(job, callerUid, isAdmin);
    if (!auth.ok) return auth;
    if (job.status !== 'running' || job.terminated) {
      return { ok: false, status: 409, error: 'Job is no longer running.' };
    }

    const now = Date.now();
    const elapsedMs = now - job.startedAt;
    const untilComplete = Boolean(options?.untilComplete);
    job.checkpointPending = false;
    job.checkpointDeadlineAt = null;
    job.lastOutputAt = now;
    job.extendCount += 1;

    if (untilComplete) {
      job.nextCheckpointAtMs = job.hardTimeoutMs;
    } else {
      // Extend by at least 5 minutes (or softCheckpointMs if testing with small values)
      const extendStepMs = job.softCheckpointMs >= 60000 ? Math.max(job.softCheckpointMs, 300000) : job.softCheckpointMs;
      job.nextCheckpointAtMs = Math.min(elapsedMs + extendStepMs, job.hardTimeoutMs);
    }

    console.log(`[JobControl:${serviceName}] Extended job ${job.jobId} (extendCount=${job.extendCount}, untilComplete=${untilComplete}, nextCheckpoint=${Math.round(job.nextCheckpointAtMs / 1000)}s)`);
    return { ok: true, extended: true, untilComplete, job: snapshotJob(job) };
  }

  function cancelJob(jobId, callerUid, isAdmin = false) {
    const job = activeJobs.get(String(jobId));
    if (!job) {
      const recent = recentJobs.get(String(jobId));
      if (recent) {
        const auth = authorizeJobAccess(recent, callerUid, isAdmin);
        if (!auth.ok) return auth;
        return { ok: true, cancelled: false, alreadyFinished: true, job: recent };
      }
      return { ok: false, status: 404, error: 'Active job not found.' };
    }
    const auth = authorizeJobAccess(job, callerUid, isAdmin);
    if (!auth.ok) return auth;

    terminateJobInternal(job, 'USER_CANCELLED');
    return { ok: true, cancelled: true, job: snapshotJob(job) };
  }

  function listActiveJobs(callerUid, isAdmin = false) {
    const list = [];
    for (const job of activeJobs.values()) {
      if (isAdmin || job.uid === String(callerUid || '')) {
        list.push(snapshotJob(job));
      }
    }
    return list;
  }

  function getActiveJobIds() {
    return new Set(activeJobs.keys());
  }

  /**
   * Periodic /tmp orphan workspace sweeper.
   * Scans `<root>/<uid>/job_*` and `<root>/<uid>/cjob_*` directories and deletes
   * abandoned folders older than `maxAgeMs` that are NOT in `activeJobs`.
   */
  function sweepTmpOrphans({ roots = [], maxAgeMs = 20 * 60 * 1000, purgeCacheDirs = false } = {}) {
    const activeIds = getActiveJobIds();
    const now = Date.now();
    let removedDirs = 0;

    for (const root of roots) {
      if (!root || !fs.existsSync(root)) continue;
      let userEntries = [];
      try {
        userEntries = fs.readdirSync(root, { withFileTypes: true });
      } catch (_) {
        continue;
      }

      for (const userEntry of userEntries) {
        if (!userEntry.isDirectory()) continue;
        const userDir = path.join(root, userEntry.name);
        let childEntries = [];
        try {
          childEntries = fs.readdirSync(userDir, { withFileTypes: true });
        } catch (_) {
          continue;
        }

        for (const child of childEntries) {
          const fullPath = path.join(userDir, child.name);
          if (child.name === 'cache') {
            if (purgeCacheDirs) {
              try {
                const st = fs.statSync(fullPath);
                if (now - st.mtimeMs > maxAgeMs) {
                  fs.rmSync(fullPath, { recursive: true, force: true });
                  removedDirs += 1;
                }
              } catch (_) {}
            }
            continue;
          }

          if (activeIds.has(child.name)) continue;

          try {
            const st = fs.statSync(fullPath);
            if (now - st.mtimeMs > maxAgeMs) {
              fs.rmSync(fullPath, { recursive: true, force: true });
              removedDirs += 1;
            }
          } catch (_) {}
        }
      }
    }

    if (removedDirs > 0) {
      console.log(`[TmpSweeper:${serviceName}] Purged ${removedDirs} orphaned workspace director(ies).`);
    }
    return removedDirs;
  }

  function startTmpSweeper({ roots = [], maxAgeMs = 20 * 60 * 1000, intervalMs = 5 * 60 * 1000, purgeCacheDirs = false } = {}) {
    // Immediate startup sweep for any leftovers from previous process crashes
    try {
      sweepTmpOrphans({ roots, maxAgeMs, purgeCacheDirs });
    } catch (_) {}

    const timer = setInterval(() => {
      try {
        sweepTmpOrphans({ roots, maxAgeMs, purgeCacheDirs });
      } catch (_) {}
    }, intervalMs);
    if (timer.unref) timer.unref();
    return timer;
  }

  function countActiveJobsForUser(uid) {
    const cleanUid = String(uid || '');
    let count = 0;
    for (const job of activeJobs.values()) {
      if (job.uid === cleanUid && job.status === 'running' && !job.terminated) {
        count += 1;
      }
    }
    return count;
  }

  return {
    registerJob,
    getStatus,
    extendJob,
    cancelJob,
    listActiveJobs,
    countActiveJobsForUser,
    getActiveJobIds,
    sweepTmpOrphans,
    startTmpSweeper,
    sanitizeClientJobId
  };
}

module.exports = {
  createJobControlManager,
  sanitizeClientJobId,
  readLinuxProcessRssKB,
  readLinuxProcessCpuSec,
  killProcessTree
};
