const test = require('node:test');
const assert = require('node:assert/strict');
const {
  DEFAULT_SYSTEM_UID,
  encodeDocId,
  getPersonalNamespaceUid,
  createAnalysisDbStore
} = require('./analysis-db-store');

function createMockFirestore() {
  const docs = new Map(); // path -> object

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
      async set(data) {
        docs.set(docPath, { ...data });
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
    function buildQuery(selectedFields) {
      return {
        async get() {
          const prefix = `${colPath}/`;
          const matched = [];
          for (const [k, v] of docs.entries()) {
            if (k.startsWith(prefix) && !k.slice(prefix.length).includes('/')) {
              const id = k.slice(prefix.length);
              const projected = selectedFields
                ? Object.fromEntries(selectedFields.filter((f) => f in v).map((f) => [f, v[f]]))
                : { ...v };
              matched.push({ id, data: () => projected });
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
      doc(id) {
        return makeDocRef(`${colPath}/${id}`);
      },
      select(...fields) {
        return buildQuery(fields);
      },
      get() {
        return buildQuery(null).get();
      }
    };
  }

  return {
    docs,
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
              if (!b) throw new Error(`Blob not found: ${fullKey}`);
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

test('encodeDocId preserves clean names and escapes slashes/dots/reserved names', () => {
  assert.equal(encodeDocId('hydrogen-peroxide'), 'hydrogen-peroxide');
  assert.equal(encodeDocId('a/b.c'), 'a%2Fb%2Ec');
  assert.equal(encodeDocId('__reserved__'), 'k___reserved__');
});

test('getPersonalNamespaceUid isolates System Admin personal data', () => {
  assert.equal(getPersonalNamespaceUid('user_abc'), 'user_abc');
  assert.equal(
    getPersonalNamespaceUid(DEFAULT_SYSTEM_UID),
    `${DEFAULT_SYSTEM_UID}_personal`
  );
});

test('inline store, exists, and fetch round-trip binary payload losslessly', async () => {
  const firestore = createMockFirestore();
  const storage = createMockStorage();
  const store = createAnalysisDbStore({
    firestore,
    storage,
    bucketName: 'test-bucket',
    engineBuildId: 'sha256-test'
  });

  const payload = Buffer.from([0x00, 0x01, 0x7f, 0x80, 0xff, 0x42, 0x10]);
  const res = await store.storeElement({
    uid: 'user1',
    scope: 'combined',
    dbRoot: 'MoleculeDataBase',
    key: 'water',
    dataType: 10021,
    mode: 'replace',
    payloadBase64: payload.toString('base64')
  });

  assert.equal(res.ok, true);
  assert.equal(res.storage, 'inline');
  assert.equal(res.scope, 'personal');

  const ex = await store.elementExists({
    uid: 'user1',
    scope: 'combined',
    dbRoot: 'MoleculeDataBase',
    key: 'water'
  });
  assert.equal(ex.exists, true);
  assert.equal(ex.scope, 'personal');

  const fetched = await store.fetchElement({
    uid: 'user1',
    scope: 'combined',
    dbRoot: 'MoleculeDataBase',
    key: 'water'
  });
  assert.equal(fetched.found, true);
  assert.deepEqual(Buffer.from(fetched.payloadBase64, 'base64'), payload);
});

test('insert mode rejects duplicate keys without overwriting', async () => {
  const firestore = createMockFirestore();
  const store = createAnalysisDbStore({ firestore, storage: createMockStorage(), bucketName: 'b' });

  const first = await store.storeElement({
    uid: 'user1',
    scope: 'personal',
    dbRoot: 'MoleculeDataBase',
    key: 'methane',
    mode: 'insert',
    payloadBuffer: Buffer.from('v1')
  });
  assert.equal(first.ok, true);

  const dup = await store.storeElement({
    uid: 'user1',
    scope: 'personal',
    dbRoot: 'MoleculeDataBase',
    key: 'methane',
    mode: 'insert',
    payloadBuffer: Buffer.from('v2')
  });
  assert.equal(dup.ok, false);
  assert.equal(dup.alreadyExists, true);

  const fetched = await store.fetchElement({
    uid: 'user1',
    scope: 'personal',
    dbRoot: 'MoleculeDataBase',
    key: 'methane'
  });
  assert.equal(fetched.payloadBuffer.toString(), 'v1');
});

test('scoped overlay: combined resolves Personal over System and enforces Admin on system writes', async () => {
  const firestore = createMockFirestore();
  const store = createAnalysisDbStore({ firestore, storage: createMockStorage(), bucketName: 'b' });

  // Non-admin cannot write to system scope
  await assert.rejects(
    () =>
      store.storeElement({
        uid: 'regular_user',
        isAdmin: false,
        scope: 'system',
        dbRoot: 'MoleculeDataBase',
        key: 'hydrogen',
        payloadBuffer: Buffer.from('hack')
      }),
    (err) => err.statusCode === 403
  );

  // Admin seeds system scope
  await store.storeElement({
    uid: DEFAULT_SYSTEM_UID,
    isAdmin: true,
    scope: 'system',
    dbRoot: 'MoleculeDataBase',
    key: 'hydrogen',
    payloadBuffer: Buffer.from('sys-H2')
  });

  // Regular user reads from combined -> gets system baseline
  const sysHit = await store.fetchElement({
    uid: 'regular_user',
    scope: 'combined',
    dbRoot: 'MoleculeDataBase',
    key: 'hydrogen'
  });
  assert.equal(sysHit.found, true);
  assert.equal(sysHit.scope, 'system');
  assert.equal(sysHit.payloadBuffer.toString(), 'sys-H2');

  // Regular user stores override in combined -> writes to Personal only
  await store.storeElement({
    uid: 'regular_user',
    scope: 'combined',
    dbRoot: 'MoleculeDataBase',
    key: 'hydrogen',
    payloadBuffer: Buffer.from('personal-H2')
  });

  // Regular user now sees personal override
  const personalHit = await store.fetchElement({
    uid: 'regular_user',
    scope: 'combined',
    dbRoot: 'MoleculeDataBase',
    key: 'hydrogen'
  });
  assert.equal(personalHit.scope, 'personal');
  assert.equal(personalHit.payloadBuffer.toString(), 'personal-H2');

  // Another user still sees untouched system baseline
  const otherUserHit = await store.fetchElement({
    uid: 'other_user',
    scope: 'combined',
    dbRoot: 'MoleculeDataBase',
    key: 'hydrogen'
  });
  assert.equal(otherUserHit.scope, 'system');
  assert.equal(otherUserHit.payloadBuffer.toString(), 'sys-H2');

  // List returns merged metadata without binary payload
  const listed = await store.listItems({
    uid: 'regular_user',
    scope: 'combined',
    dbRoot: 'MoleculeDataBase'
  });
  assert.equal(listed.length, 1);
  assert.equal(listed[0].scope, 'personal');
  assert.equal('payload' in listed[0], false);
});

test('large payload overflows to GCS and cleans up blob on delete', async () => {
  const firestore = createMockFirestore();
  const storage = createMockStorage();
  const store = createAnalysisDbStore({
    firestore,
    storage,
    bucketName: 'my-bucket',
    inlineThresholdBytes: 64
  });

  const bigPayload = Buffer.alloc(200, 0xab);
  const stored = await store.storeElement({
    uid: 'user1',
    scope: 'personal',
    dbRoot: 'MechanismDataBase',
    key: 'BigMech',
    payloadBuffer: bigPayload
  });

  assert.equal(stored.ok, true);
  assert.equal(stored.storage, 'gcs');
  assert.ok(stored.gcsPath.endsWith('/MechanismDataBase/BigMech.bin'));
  assert.equal(storage.blobs.size, 1);

  store.clearCache();
  const fetched = await store.fetchElement({
    uid: 'user1',
    scope: 'personal',
    dbRoot: 'MechanismDataBase',
    key: 'BigMech'
  });
  assert.equal(fetched.found, true);
  assert.equal(fetched.storage, 'gcs');
  assert.deepEqual(fetched.payloadBuffer, bigPayload);

  const del = await store.deleteItem({
    uid: 'user1',
    scope: 'personal',
    dbRoot: 'MechanismDataBase',
    key: 'BigMech'
  });
  assert.equal(del.deleted, true);
  assert.equal(storage.blobs.size, 0);
});
