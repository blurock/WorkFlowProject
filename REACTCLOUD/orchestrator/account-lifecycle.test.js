const test = require('node:test');
const assert = require('node:assert/strict');
const { createAccountLifecycle } = require('./account-lifecycle');

/**
 * In-memory mock supporting Firebase Auth, nested Firestore collections (including phantom docs),
 * and Cloud Storage prefixes/files.
 */
function createMocks({ authUsers = [], firestoreDocs = {}, gcsFiles = [] } = {}) {
  const authMap = new Map(authUsers.map(u => [u.uid, { ...u }]));
  const authRevoked = [];
  const authDeleted = [];

  const admin = {
    auth: () => ({
      async listUsers() {
        return { users: Array.from(authMap.values()), pageToken: undefined };
      },
      async getUser(uid) {
        if (!authMap.has(uid)) {
          const e = new Error('User not found');
          e.code = 'auth/user-not-found';
          throw e;
        }
        return authMap.get(uid);
      },
      async updateUser(uid, patch) {
        if (authMap.has(uid)) {
          Object.assign(authMap.get(uid), patch);
        }
      },
      async revokeRefreshTokens(uid) {
        authRevoked.push(uid);
      },
      async deleteUser(uid) {
        if (!authMap.has(uid)) {
          const e = new Error('User not found');
          e.code = 'auth/user-not-found';
          throw e;
        }
        authMap.delete(uid);
        authDeleted.push(uid);
      }
    })
  };

  // Firestore store keyed by full document path e.g. 'users/u1', 'users/u1/jobs/j1'
  const fsStore = new Map(Object.entries(firestoreDocs));

  function makeDocRef(docPath) {
    const parts = docPath.split('/');
    const id = parts[parts.length - 1];
    return {
      id,
      path: docPath,
      async get() {
        const exists = fsStore.has(docPath);
        return {
          id,
          exists,
          data: () => (exists ? fsStore.get(docPath) : undefined),
          ref: makeDocRef(docPath)
        };
      },
      async set(data, opts) {
        if (opts && opts.merge && fsStore.has(docPath)) {
          fsStore.set(docPath, { ...fsStore.get(docPath), ...data });
        } else {
          fsStore.set(docPath, { ...data });
        }
      },
      async delete() {
        fsStore.delete(docPath);
      },
      collection(subName) {
        return makeColRef(`${docPath}/${subName}`);
      },
      async listCollections() {
        const prefix = `${docPath}/`;
        const subNames = new Set();
        for (const k of fsStore.keys()) {
          if (k.startsWith(prefix)) {
            const rest = k.slice(prefix.length).split('/');
            if (rest.length >= 2) subNames.add(rest[0]);
          }
        }
        return Array.from(subNames).map(name => makeColRef(`${docPath}/${name}`));
      }
    };
  }

  function makeColRef(colPath) {
    const parts = colPath.split('/');
    const id = parts[parts.length - 1];
    return {
      id,
      path: colPath,
      doc(docId) {
        return makeDocRef(`${colPath}/${docId}`);
      },
      async listDocuments() {
        const prefix = `${colPath}/`;
        const ids = new Set();
        for (const k of fsStore.keys()) {
          if (k.startsWith(prefix)) {
            const rest = k.slice(prefix.length).split('/');
            if (rest[0]) ids.add(rest[0]);
          }
        }
        return Array.from(ids).map(docId => makeDocRef(`${colPath}/${docId}`));
      },
      async get() {
        const prefix = `${colPath}/`;
        const docs = [];
        for (const [k, v] of fsStore.entries()) {
          if (k.startsWith(prefix)) {
            const rest = k.slice(prefix.length).split('/');
            if (rest.length === 1) {
              docs.push({ id: rest[0], exists: true, data: () => v, ref: makeDocRef(k) });
            }
          }
        }
        return { docs };
      }
    };
  }

  const firestore = {
    collection: (name) => makeColRef(name),
    doc: (p) => makeDocRef(p)
  };

  // GCS store
  const gcsList = gcsFiles.map(f => ({ ...f }));
  const storage = {
    bucket: () => ({
      async getFiles({ prefix = '', delimiter } = {}) {
        const matched = gcsList.filter(f => f.name.startsWith(prefix));
        if (delimiter === '/') {
          const prefixes = new Set();
          for (const f of matched) {
            const rest = f.name.slice(prefix.length);
            const slash = rest.indexOf('/');
            if (slash >= 0) {
              prefixes.add(`${prefix}${rest.slice(0, slash + 1)}`);
            }
          }
          return [[], null, { prefixes: Array.from(prefixes) }];
        }
        return [matched.map(f => ({ name: f.name, metadata: { size: String(f.size || 0) } }))];
      },
      async deleteFiles({ prefix = '' } = {}) {
        for (let i = gcsList.length - 1; i >= 0; i--) {
          if (gcsList[i].name.startsWith(prefix)) gcsList.splice(i, 1);
        }
      }
    })
  };

  return { admin, firestore, storage, fsStore, gcsList, authMap, authRevoked, authDeleted };
}

test('protected System & Admin namespaces cannot be deleted', async () => {
  const mocks = createMocks();
  const lifecycle = createAccountLifecycle({
    admin: mocks.admin,
    firestore: mocks.firestore,
    storage: mocks.storage,
    bucketName: 'test-bucket',
    systemUid: 'UOqk0KtFtaXma5TGsi8Seh9RMbx1'
  });

  for (const uid of [
    'UOqk0KtFtaXma5TGsi8Seh9RMbx1',
    'UOqk0KtFtaXma5TGsi8Seh9RMbx1_personal',
    'system',
    'user_default_local'
  ]) {
    assert.equal(lifecycle.isProtectedUid(uid), true);
    await assert.rejects(
      () => lifecycle.deleteAccountCascade({ uid, actingUid: 'admin-1' }),
      /protected system namespace/i
    );
  }
});

test('deleteAccountCascade cancels jobs, revokes Auth, purges GCS, recursively deletes Firestore, and deletes Auth last', async () => {
  const mocks = createMocks({
    authUsers: [{ uid: 'user_del_1', email: 'del@example.com', displayName: 'Del User', providerData: [{ providerId: 'google.com' }] }],
    firestoreDocs: {
      'users/user_del_1': { uid: 'user_del_1', email: 'del@example.com', tier: 'free' },
      'users/user_del_1/jobs/job_1': { jobId: 'job_1' },
      'users/user_del_1/usage_monthly/2026-12': { totalWallSec: 120 },
      'allocation_requests/user_del_1': { status: 'pending' }
    },
    gcsFiles: [
      { name: 'users/user_del_1/logs/a.log', size: 1024 },
      { name: 'users/user_del_1/uploads/b.sdf', size: 2048 },
      { name: 'users/other_user/logs/keep.log', size: 500 }
    ]
  });

  let cancelledFor = null;
  const lifecycle = createAccountLifecycle({
    admin: mocks.admin,
    firestore: mocks.firestore,
    storage: mocks.storage,
    bucketName: 'test-bucket',
    cancelUserJobs: (uid) => {
      cancelledFor = uid;
      return 2;
    }
  });

  const preview = await lifecycle.previewAccountDeletion('user_del_1');
  assert.equal(preview.authExists, true);
  assert.equal(preview.firestoreProfileExists, true);
  assert.deepEqual(preview.firestoreSubcollections.sort(), ['jobs', 'usage_monthly']);
  assert.equal(preview.allocationRequestExists, true);
  assert.equal(preview.storage.fileCount, 2);

  const summary = await lifecycle.deleteAccountCascade({ uid: 'user_del_1', actingUid: 'admin_1' });
  assert.equal(cancelledFor, 'user_del_1');
  assert.equal(summary.steps.cancelledJobs, 2);
  assert.equal(summary.steps.authRevoked, true);
  assert.equal(summary.steps.storageFilesDeleted, 2);
  assert.equal(summary.steps.firestoreDeleted, true);
  assert.equal(summary.steps.allocationRequestDeleted, true);
  assert.equal(summary.steps.authDeleted, true);

  assert.equal(mocks.authMap.has('user_del_1'), false);
  assert.equal(mocks.fsStore.has('users/user_del_1'), false);
  assert.equal(mocks.fsStore.has('users/user_del_1/jobs/job_1'), false);
  assert.equal(mocks.fsStore.has('allocation_requests/user_del_1'), false);
  assert.equal(mocks.gcsList.length, 1);
  assert.equal(mocks.gcsList[0].name, 'users/other_user/logs/keep.log');
});

test('auditIdentityConsistency detects orphaned Firestore/Storage, phantom docs, auth-without-firestore, and duplicate emails', async () => {
  const mocks = createMocks({
    authUsers: [
      { uid: 'UOqk0KtFtaXma5TGsi8Seh9RMbx1', email: 'edward.blurock@esblurock.info', providerData: [{ providerId: 'google.com' }] },
      { uid: 'dup_edward_uid', email: 'Edward.Blurock@esblurock.info', providerData: [{ providerId: 'github.com' }] },
      { uid: 'auth_only_uid', email: 'newuser@example.com', providerData: [{ providerId: 'password' }] },
      { uid: 'healthy_uid', email: 'healthy@example.com', providerData: [{ providerId: 'google.com' }] }
    ],
    firestoreDocs: {
      'users/UOqk0KtFtaXma5TGsi8Seh9RMbx1': { email: 'edward.blurock@esblurock.info' },
      'users/healthy_uid': { email: 'healthy@example.com' },
      // Phantom Firestore doc (only subcollection exists, no parent users/orphan_phantom)
      'users/orphan_phantom/jobs/old_job': { jobId: 'old_job' },
      // Orphan in both Firestore & GCS
      'users/orphan_both': { email: 'gone@example.com' }
    },
    gcsFiles: [
      { name: 'users/UOqk0KtFtaXma5TGsi8Seh9RMbx1_personal/logs/x.log', size: 100 },
      { name: 'users/orphan_both/logs/old.log', size: 4096 },
      { name: 'users/orphan_gcs_only/uploads/stale.sdf', size: 8192 }
    ]
  });

  const lifecycle = createAccountLifecycle({
    admin: mocks.admin,
    firestore: mocks.firestore,
    storage: mocks.storage,
    bucketName: 'test-bucket',
    systemUid: 'UOqk0KtFtaXma5TGsi8Seh9RMbx1'
  });

  const audit = await lifecycle.auditIdentityConsistency();

  assert.equal(audit.totals.inSyncCount, 1); // healthy_uid
  assert.equal(audit.totals.duplicateEmailGroupCount, 1);
  assert.equal(audit.duplicateEmailGroups[0].email, 'edward.blurock@esblurock.info');
  assert.equal(audit.duplicateEmailGroups[0].accounts[0].uid, 'UOqk0KtFtaXma5TGsi8Seh9RMbx1'); // Protected first!
  assert.equal(audit.duplicateEmailGroups[0].accounts[1].uid, 'dup_edward_uid');

  const byUid = new Map(audit.inconsistentEntries.map(e => [e.uid, e]));
  assert.equal(byUid.get('orphan_both').status, 'orphan_firestore_and_storage');
  assert.equal(byUid.get('orphan_phantom').status, 'orphan_firestore_only');
  assert.equal(byUid.get('orphan_phantom').firestoreIsPhantom, true);
  assert.equal(byUid.get('orphan_gcs_only').status, 'orphan_storage_only');
  assert.equal(byUid.get('auth_only_uid').status, 'auth_without_firestore');
  assert.equal(byUid.get('dup_edward_uid').status, 'auth_without_firestore');
  // Protected namespaces must NOT appear in inconsistentEntries
  assert.equal(byUid.has('UOqk0KtFtaXma5TGsi8Seh9RMbx1'), false);
  assert.equal(byUid.has('UOqk0KtFtaXma5TGsi8Seh9RMbx1_personal'), false);
});

test('exportUserData returns GDPR Article 15/20 JSON bundle with Firestore tree and GCS inventory', async () => {
  const mocks = createMocks({
    firestoreDocs: {
      'users/u_export': { email: 'exp@example.com', affiliation: 'Lund University' },
      'users/u_export/usage_monthly/2026-12': { totalWallSec: 45 },
      'allocation_requests/u_export': { requestedTier: 'academic', status: 'approved' }
    },
    gcsFiles: [{ name: 'users/u_export/data/mol.sdf', size: 512 }]
  });

  const lifecycle = createAccountLifecycle({
    admin: mocks.admin,
    firestore: mocks.firestore,
    storage: mocks.storage,
    bucketName: 'test-bucket'
  });

  const bundle = await lifecycle.exportUserData('u_export', { email: 'exp@example.com' });
  assert.equal(bundle.account.uid, 'u_export');
  assert.equal(bundle.firestoreUserTree.data.affiliation, 'Lund University');
  assert.equal(bundle.firestoreUserTree.subcollections.usage_monthly['2026-12'].data.totalWallSec, 45);
  assert.equal(bundle.allocationRequest.requestedTier, 'academic');
  assert.equal(bundle.cloudStorageInventory.fileCount, 1);
});
