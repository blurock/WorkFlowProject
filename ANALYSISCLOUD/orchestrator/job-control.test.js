const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { createJobControlManager, sanitizeClientJobId } = require('./job-control');

test('sanitizeClientJobId cleans unsafe characters and enforces max length', () => {
  assert.equal(sanitizeClientJobId('cjob_123-abc.1'), 'cjob_123-abc.1');
  assert.equal(sanitizeClientJobId('../../etc/passwd'), '....etcpasswd');
  assert.equal(sanitizeClientJobId(''), null);
});

test('soft checkpoint triggers, extendJob clears it, and cancelJob kills running process', async () => {
  const jc = createJobControlManager({
    serviceName: 'test-svc',
    defaultSoftCheckpointMs: 80,
    defaultHardTimeoutMs: 5000,
    checkpointGraceMs: 1000,
    stallTimeoutMs: 5000,
    pollIntervalMs: 25
  });

  const handle = jc.registerJob({ jobId: 'cjob_cp1', uid: 'userA', label: 'Long Mechanism' });
  const child = spawn(process.execPath, ['-e', 'setInterval(() => console.log("tick"), 30);'], {
    detached: true,
    stdio: ['ignore', 'pipe', 'pipe']
  });
  handle.attachChild(child);
  child.stdout.on('data', (d) => handle.recordOutput(d.length));

  // Wait for soft checkpoint to trigger
  await new Promise((r) => setTimeout(r, 140));
  const st1 = jc.getStatus('cjob_cp1', 'userA', false);
  assert.equal(st1.ok, true);
  assert.equal(st1.found, true);
  assert.equal(st1.job.checkpointPending, true);

  // Another non-admin user must be denied
  const denied = jc.cancelJob('cjob_cp1', 'userB', false);
  assert.equal(denied.ok, false);
  assert.equal(denied.status, 403);

  // Owner extends job -> clears checkpointPending
  const ext = jc.extendJob('cjob_cp1', 'userA', false);
  assert.equal(ext.ok, true);
  assert.equal(ext.job.checkpointPending, false);
  assert.equal(ext.job.extendCount, 1);

  // Owner cancels job -> process exits promptly
  const closed = new Promise((resolve) => child.on('close', () => resolve(true)));
  const cancelRes = jc.cancelJob('cjob_cp1', 'userA', false);
  assert.equal(cancelRes.ok, true);
  assert.equal(cancelRes.cancelled, true);
  await closed;

  const snap = handle.finish();
  assert.equal(snap.terminationReason, 'USER_CANCELLED');
});

test('runaway MAX_OUTPUT_EXCEEDED and OUTPUT_STALL auto-terminate jobs', async () => {
  const jc = createJobControlManager({
    serviceName: 'test-runaway',
    defaultSoftCheckpointMs: 5000,
    defaultHardTimeoutMs: 5000,
    stallTimeoutMs: 80,
    maxOutputBytes: 100,
    pollIntervalMs: 25
  });

  // 1. Output flood
  const h1 = jc.registerJob({ jobId: 'cjob_flood', uid: 'u1', label: 'Flood' });
  h1.recordOutput(150);
  assert.equal(h1.isTerminated(), true);
  assert.equal(h1.getTermination().reason, 'MAX_OUTPUT_EXCEEDED');
  h1.finish();

  // 2. Output stall
  const h2 = jc.registerJob({ jobId: 'cjob_stall', uid: 'u1', label: 'Stall' });
  await new Promise((r) => setTimeout(r, 150));
  assert.equal(h2.isTerminated(), true);
  assert.equal(h2.getTermination().reason, 'OUTPUT_STALL');
  h2.finish();
});

test('sweepTmpOrphans removes stale job directories while preserving active ones', () => {
  const jc = createJobControlManager({ serviceName: 'test-sweep' });
  const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'jc-sweep-'));
  const userDir = path.join(tmpBase, 'uid1');
  const staleDir = path.join(userDir, 'job_old');
  const activeDir = path.join(userDir, 'job_active');
  fs.mkdirSync(staleDir, { recursive: true });
  fs.mkdirSync(activeDir, { recursive: true });

  // Backdate both directories to 1 hour ago
  const oldDate = new Date(Date.now() - 3600 * 1000);
  fs.utimesSync(staleDir, oldDate, oldDate);
  fs.utimesSync(activeDir, oldDate, oldDate);

  const activeHandle = jc.registerJob({ jobId: 'job_active', uid: 'uid1', label: 'Active' });
  const purged = jc.sweepTmpOrphans({ roots: [tmpBase], maxAgeMs: 60 * 1000 });
  activeHandle.finish();

  assert.equal(purged, 1);
  assert.equal(fs.existsSync(staleDir), false);
  assert.equal(fs.existsSync(activeDir), true);

  fs.rmSync(tmpBase, { recursive: true, force: true });
});
