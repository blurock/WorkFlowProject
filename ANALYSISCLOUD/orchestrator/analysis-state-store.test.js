const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { DEFAULT_SYSTEM_UID } = require('./analysis-db-store');
const { createAnalysisStateStore } = require('./analysis-state-store');
const { createAnalysisLogWriter } = require('./analysis-log-writer');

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
          data: () => (val !== undefined ? { ...val } : undefined)
        };
      },
      async set(data, opts) {
        if (opts && opts.merge && docs.has(docPath)) {
          docs.set(docPath, { ...docs.get(docPath), ...data });
        } else {
          docs.set(docPath, { ...data });
        }
      },
      async delete() {
        docs.delete(docPath);
      },
      collection(name) {
        return makeCollectionRef(`${docPath}/${name}`);
      }
    };
  }

  function makeCollectionRef(colPath) {
    return {
      doc(id) {
        return makeDocRef(`${colPath}/${id}`);
      },
      async get() {
        const prefix = `${colPath}/`;
        const matched = [];
        for (const [k, v] of docs.entries()) {
          if (k.startsWith(prefix) && !k.slice(prefix.length).includes('/')) {
            matched.push({ id: k.slice(prefix.length), data: () => ({ ...v }) });
          }
        }
        return {
          forEach(fn) {
            matched.forEach(fn);
          }
        };
      }
    };
  }

  return {
    docs,
    doc(p) {
      return makeDocRef(p);
    },
    collection(name) {
      return makeCollectionRef(name);
    }
  };
}

function createMockStorage() {
  const blobs = new Map();
  return {
    blobs,
    bucket(bucketName) {
      return {
        file(filePath) {
          const fullKey = `${bucketName}/${filePath}`;
          return {
            async save(buffer) {
              blobs.set(fullKey, Buffer.from(buffer));
            },
            async download() {
              const b = blobs.get(fullKey);
              if (!b) throw new Error(`Missing blob: ${fullKey}`);
              return [Buffer.from(b)];
            },
            async delete() {
              blobs.delete(fullKey);
            }
          };
        }
      };
    }
  };
}

test('template publish enforces Admin on system scope, forks to project, and detects ABI mismatch', async () => {
  const firestore = createMockFirestore();
  const storage = createMockStorage();

  const storeV1 = createAnalysisStateStore({
    firestore,
    storage,
    bucketName: 'test-bucket',
    engineBuildId: 'engine-sha-v1'
  });

  // Non-admin rejected for system template
  await assert.rejects(
    () =>
      storeV1.publishTemplate({
        uid: 'user_regular',
        isAdmin: false,
        scope: 'system',
        templateId: 'std-base',
        name: 'Standard Base',
        saveRoot: 'test',
        saveVersion: 3,
        saveBuffer: Buffer.from('BINARY-SAVE-V0')
      }),
    (err) => err.statusCode === 403
  );

  // Admin publishes system template
  const tpl = await storeV1.publishTemplate({
    uid: DEFAULT_SYSTEM_UID,
    isAdmin: true,
    scope: 'system',
    templateId: 'std-base',
    name: 'Standard Base',
    saveRoot: 'test',
    saveVersion: 3,
    saveBuffer: Buffer.from('BINARY-SAVE-V0')
  });
  assert.equal(tpl.scope, 'system');
  assert.equal(tpl.engineCompatible, true);

  // Regular user lists and forks template into personal project
  const listed = await storeV1.listTemplates({ uid: 'user_regular' });
  assert.equal(listed.length, 1);
  assert.equal(listed[0].templateId, 'std-base');

  const proj = await storeV1.createProject({
    uid: 'user_regular',
    name: 'Butane Analysis',
    templateId: 'std-base'
  });
  assert.equal(proj.latestVersion, 0);
  assert.equal(proj.versions.length, 1);
  assert.equal(proj.versions[0].pinned, true);

  // Hydrate v0 to temp disk and verify exact bytes
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'anl-state-test-'));
  try {
    const hyd = await storeV1.hydrateVersionToDisk({
      uid: 'user_regular',
      projectId: proj.projectId,
      version: 0,
      targetSavesDir: tmpDir
    });
    assert.equal(fs.readFileSync(hyd.localPath).toString(), 'BINARY-SAVE-V0');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  // Commit v1, v2, v3; pin v2; prune -> keeps v0, v2 (pinned), v3 (latest), prunes v1
  await storeV1.commitVersion({
    uid: 'user_regular',
    projectId: proj.projectId,
    version: 1,
    parentVersion: 0,
    mode: 'Operate',
    operationLabel: 'Step 1',
    saveBuffer: Buffer.from('V1')
  });
  await storeV1.commitVersion({
    uid: 'user_regular',
    projectId: proj.projectId,
    version: 2,
    parentVersion: 1,
    mode: 'Operate',
    operationLabel: 'Step 2',
    saveBuffer: Buffer.from('V2'),
    pinned: true
  });
  await storeV1.commitVersion({
    uid: 'user_regular',
    projectId: proj.projectId,
    version: 3,
    parentVersion: 2,
    mode: 'Operate',
    operationLabel: 'Step 3',
    saveBuffer: Buffer.from('V3')
  });

  const pruned = await storeV1.pruneStates({ uid: 'user_regular', projectId: proj.projectId });
  assert.deepEqual(pruned.prunedVersions, [1]);
  assert.deepEqual(pruned.keptVersions, [0, 2, 3]);

  // New engine build detects ABI incompatibility on old template & project version
  const storeV2 = createAnalysisStateStore({
    firestore,
    storage,
    bucketName: 'test-bucket',
    engineBuildId: 'engine-sha-v2'
  });
  await assert.rejects(
    () =>
      storeV2.createProject({
        uid: 'user_regular',
        name: 'Should Fail ABI',
        templateId: 'std-base'
      }),
    (err) => err.statusCode === 409
  );
});

test('3-location Execution Log Writer writes mirrored, flat user, and session docs + GCS log', async () => {
  const firestore = createMockFirestore();
  const storage = createMockStorage();
  const writer = createAnalysisLogWriter({ firestore, storage, bucketName: 'test-bucket' });

  const doc = await writer.persistJobLog({
    uid: 'user1',
    sessionId: 'sess_42',
    jobId: 'xfer_123',
    jobCategory: 'analysis_transfer_react',
    status: 'completed',
    exitCode: 0,
    durationMs: 250,
    commandSummary: 'Transfer mechanism_generated',
    logText: 'All molecules loaded OK',
    taxonomyContext: { objectType: 'mechanism_generated', targetName: 'butane' },
    inputFiles: [{ name: 'transfer.prg', content: 'END\n' }]
  });

  assert.equal(doc.status, 'SUCCESS');
  assert.equal(doc.catalogLabel, 'Transfer to AnalysisSuite');
  assert.equal(doc.subCategory, 'mechanism_generated');
  assert.equal(doc.targetName, 'butane');
  assert.equal(doc.jobSignature, 'analysis_transfer_react::mechanism_generated::butane');
  assert.ok(doc.timestamp, 'timestamp field is required for Firestore orderBy("timestamp", "desc")');
  assert.equal(doc.executionLog.filename, 'execution.log');
  assert.ok(doc.executionLog.gcsPath.startsWith('gs://test-bucket/'));
  assert.equal(doc.files.length, 2);

  // Verify all 3 Firestore paths written
  assert.ok(firestore.docs.has(doc.docPath));
  assert.ok(firestore.docs.has('users/user1/jobs/xfer_123'));
  assert.ok(firestore.docs.has('users/user1/sessions/sess_42/jobs/xfer_123'));
  // Verify execution.log + input file uploaded to GCS
  assert.equal(storage.blobs.size, 2);
});

test('continuing from earlier save supersedes later versions, rollbackToVersion truncates, and deleteProject removes all saves', async () => {
  const firestore = createMockFirestore();
  const storage = createMockStorage();
  const store = createAnalysisStateStore({
    firestore,
    storage,
    bucketName: 'test-bucket',
    engineBuildId: 'engine-sha-v1'
  });

  const proj = await store.createProject({ uid: 'u1', name: 'Retry Study' });
  await store.commitVersion({ uid: 'u1', projectId: proj.projectId, version: 0, parentVersion: null, mode: 'Initial', operationLabel: 'v0', saveBuffer: Buffer.from('S0') });
  await store.commitVersion({ uid: 'u1', projectId: proj.projectId, version: 1, parentVersion: 0, mode: 'Operate', operationLabel: 'v1', saveBuffer: Buffer.from('S1') });
  await store.commitVersion({ uid: 'u1', projectId: proj.projectId, version: 2, parentVersion: 1, mode: 'Operate', operationLabel: 'v2-bad', saveBuffer: Buffer.from('S2-OLD') });
  await store.commitVersion({ uid: 'u1', projectId: proj.projectId, version: 3, parentVersion: 2, mode: 'Operate', operationLabel: 'v3-bad', saveBuffer: Buffer.from('S3-OLD') });

  // Continue from v0 -> produces new v1, supersedes v2 & v3
  const retried = await store.commitVersion({
    uid: 'u1',
    projectId: proj.projectId,
    version: 1,
    parentVersion: 0,
    mode: 'Operate',
    operationLabel: 'v1-retry',
    saveBuffer: Buffer.from('S1-NEW')
  });
  assert.deepEqual(retried.supersededVersions, [2, 3]);

  const afterRetry = await store.getProject({ uid: 'u1', projectId: proj.projectId });
  assert.equal(afterRetry.latestVersion, 1);
  assert.deepEqual(afterRetry.versions.map((v) => v.version), [0, 1]);
  assert.equal(storage.blobs.size, 2);

  // Explicit rollback to v0 removes v1
  const rb = await store.rollbackToVersion({ uid: 'u1', projectId: proj.projectId, version: 0 });
  assert.equal(rb.activeVersion, 0);
  assert.deepEqual(rb.deletedVersions, [1]);
  const afterRb = await store.getProject({ uid: 'u1', projectId: proj.projectId });
  assert.equal(afterRb.latestVersion, 0);
  assert.deepEqual(afterRb.versions.map((v) => v.version), [0]);
  assert.equal(storage.blobs.size, 1);

  // Delete entire project removes project doc, remaining version doc, and GCS blob
  const del = await store.deleteProject({ uid: 'u1', projectId: proj.projectId });
  assert.equal(del.deletedVersionsCount, 1);
  assert.equal(del.deletedGcsCount, 1);
  assert.equal(await store.getProject({ uid: 'u1', projectId: proj.projectId }), null);
  assert.equal(storage.blobs.size, 0);
});

test('deleteTemplate enforces Admin on system scope, deletes Firestore doc & GCS blob, and returns 404 when missing', async () => {
  const firestore = createMockFirestore();
  const storage = createMockStorage();
  const store = createAnalysisStateStore({
    firestore,
    storage,
    bucketName: 'test-bucket',
    engineBuildId: 'engine-sha-v1'
  });

  await store.publishTemplate({
    uid: DEFAULT_SYSTEM_UID,
    isAdmin: true,
    scope: 'system',
    templateId: 'sys-base',
    name: 'System Base',
    saveRoot: 'test',
    saveVersion: 0,
    saveBuffer: Buffer.from('SYS-SAVE')
  });

  await store.publishTemplate({
    uid: 'user_regular',
    isAdmin: false,
    scope: 'personal',
    templateId: 'my-base',
    name: 'Personal Base',
    saveRoot: 'test',
    saveVersion: 0,
    saveBuffer: Buffer.from('PERSONAL-SAVE')
  });

  assert.equal(storage.blobs.size, 2);

  // Regular user cannot delete system template
  await assert.rejects(
    () =>
      store.deleteTemplate({
        uid: 'user_regular',
        isAdmin: false,
        templateId: 'sys-base',
        scope: 'system'
      }),
    (err) => err.statusCode === 403
  );

  // Regular user can delete personal template
  const personalDel = await store.deleteTemplate({
    uid: 'user_regular',
    isAdmin: false,
    templateId: 'my-base',
    scope: 'personal'
  });
  assert.equal(personalDel.deleted, true);
  assert.equal(personalDel.scope, 'personal');
  assert.equal(storage.blobs.size, 1);
  assert.equal(await store.getTemplate({ uid: 'user_regular', templateId: 'my-base', scope: 'personal' }), null);

  // Admin can delete system template
  const sysDel = await store.deleteTemplate({
    uid: DEFAULT_SYSTEM_UID,
    isAdmin: true,
    templateId: 'sys-base',
    scope: 'system'
  });
  assert.equal(sysDel.deleted, true);
  assert.equal(sysDel.scope, 'system');
  assert.equal(storage.blobs.size, 0);
  assert.equal((await store.listTemplates({ uid: 'user_regular' })).length, 0);

  // Deleting an already-deleted template returns 404
  await assert.rejects(
    () =>
      store.deleteTemplate({
        uid: DEFAULT_SYSTEM_UID,
        isAdmin: true,
        templateId: 'sys-base',
        scope: 'system'
      }),
    (err) => err.statusCode === 404
  );
});
