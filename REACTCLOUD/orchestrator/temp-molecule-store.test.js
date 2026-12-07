const test = require('node:test');
const assert = require('node:assert/strict');
const {
  SYSTEM_UID,
  TEMP_ID_START,
  resolveScopeContext,
  createScopedDatabaseResolver
} = require('./scoped-db-resolver');
const {
  createTempMoleculeStore,
  buildBatchSdfPayload,
  sanitizeTempMoleculeName
} = require('./temp-molecule-store');
const { createSessionHousekeeping } = require('./session-housekeeping');

function createMockFirestore() {
  const docs = new Map();

  function makeDocRef(docPath) {
    return {
      path: docPath,
      id: docPath.split('/').pop(),
      async get() {
        const val = docs.get(docPath);
        return {
          exists: val !== undefined,
          id: docPath.split('/').pop(),
          ref: makeDocRef(docPath),
          data: () => (val !== undefined ? JSON.parse(JSON.stringify(val)) : undefined)
        };
      },
      async set(data, opts) {
        if (opts && opts.merge && docs.has(docPath)) {
          docs.set(docPath, { ...docs.get(docPath), ...JSON.parse(JSON.stringify(data)) });
        } else {
          docs.set(docPath, JSON.parse(JSON.stringify(data)));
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

  function makeCollectionRef(colPath, filters = []) {
    const applyQuery = () => {
      const prefix = `${colPath}/`;
      const matched = [];
      for (const [k, v] of docs.entries()) {
        if (k.startsWith(prefix) && !k.slice(prefix.length).includes('/')) {
          let ok = true;
          for (const f of filters) {
            if (f.op === '==' && v?.[f.field] !== f.value) ok = false;
          }
          if (ok) {
            matched.push({
              id: k.slice(prefix.length),
              ref: makeDocRef(k),
              data: () => JSON.parse(JSON.stringify(v))
            });
          }
        }
      }
      return {
        empty: matched.length === 0,
        docs: matched,
        forEach(fn) { matched.forEach(fn); }
      };
    };

    return {
      doc(id) {
        return makeDocRef(`${colPath}/${id}`);
      },
      where(field, op, value) {
        return makeCollectionRef(colPath, [...filters, { field, op, value }]);
      },
      limit() {
        return { get: async () => applyQuery() };
      },
      select() {
        return { get: async () => applyQuery() };
      },
      async get() {
        return applyQuery();
      }
    };
  }

  return {
    docs,
    doc(p) {
      return makeDocRef(p);
    },
    collection(p) {
      return makeCollectionRef(p);
    },
    collectionGroup(colName) {
      return {
        async get() {
          const matched = [];
          const segment = `/${colName}/`;
          for (const [k, v] of docs.entries()) {
            const idx = k.lastIndexOf(segment);
            if (idx !== -1 && !k.slice(idx + segment.length).includes('/')) {
              matched.push({
                id: k.slice(idx + segment.length),
                ref: makeDocRef(k),
                data: () => JSON.parse(JSON.stringify(v))
              });
            }
          }
          return {
            empty: matched.length === 0,
            docs: matched,
            forEach(fn) { matched.forEach(fn); }
          };
        }
      };
    },
    async runTransaction(fn) {
      const tx = {
        async get(ref) { return ref.get(); },
        set(ref, data, opts) { return ref.set(data, opts); }
      };
      return fn(tx);
    }
  };
}

test('tempWrite strictly isolates Admin & Personal writes from System DB and DB-Index-MoleculeIDs', async () => {
  const firestore = createMockFirestore();
  const resolver = createScopedDatabaseResolver({ firestore });

  // Even when System Admin has writeScope='system', tempWrite routes ONLY to personal temp_sessions
  const ctx = resolveScopeContext(
    { user: { uid: SYSTEM_UID, isAdmin: true }, headers: { 'x-react-write-scope': 'system' } },
    { tempSessionId: 'pw_OlefinDecomp_abc123', tempWrite: true }
  );
  assert.equal(ctx.isSystemWrite, false);
  assert.equal(ctx.targetWriteUid, `${SYSTEM_UID}_personal`);
  assert.equal(ctx.tempSessionId, 'pw_OlefinDecomp_abc123');
  assert.equal(ctx.tempWrite, true);

  // Allocate temp ID -> must be >= 9,000,000
  const idRes = await resolver.generateNextID(ctx, { dbName: 'Molecules' });
  assert.equal(idRes.id, TEMP_ID_START);
  assert.equal(idRes.scope, 'temporary');

  // Store temp molecule -> goes into temp_sessions, NOT databases/Molecules
  const storeRes = await resolver.storeRecord(ctx, {
    dbName: 'Molecules',
    key: String(idRes.id),
    keyId: idRes.id,
    jsonStr: JSON.stringify({ ID: idRes.id, Name: 'Tmp_OlefinDecomp_S1_PP2' })
  });
  assert.equal(storeRes.scope, 'temporary');
  assert.equal(storeRes.path, `users/${SYSTEM_UID}_personal/temp_sessions/pw_OlefinDecomp_abc123/molecules/${TEMP_ID_START}`);
  assert.equal(firestore.docs.has(`users/${SYSTEM_UID}/databases/Molecules/records/${TEMP_ID_START}`), false);

  // Classification write must be skipped for tempWrite
  const classRes = await resolver.storeObjectIDClass(ctx, {
    classificationName: 'DB-Index-MoleculeIDs',
    objectIDs: [1, 2],
    jsonStr: JSON.stringify({ Keys: [{ ID: TEMP_ID_START, Name: 'Tmp_OlefinDecomp_S1_PP2' }] })
  });
  assert.equal(classRes.skippedForTemp, true);
  assert.equal(firestore.docs.has(`users/${SYSTEM_UID}/classifications/database/DB-Index-MoleculeIDs/doc_1_2`), false);

  // SearchKeys write stores ONLY >= TEMP_ID_START keys in temp_sessions searchkeys
  await resolver.storeSearchKeys(ctx, {
    dbName: 'Molecules',
    keyId: 0,
    jsonStr: JSON.stringify({
      NumberOfKeys: 2,
      Keys: [
        { DBKey: { ID: 10001, Name: 'butane' }, Search: { Name: 'butane' } },
        { DBKey: { ID: TEMP_ID_START, Name: 'Tmp_OlefinDecomp_S1_PP2' }, Search: { Name: 'Tmp_OlefinDecomp_S1_PP2' } }
      ]
    })
  });
  const storedTempSk = firestore.docs.get(`users/${SYSTEM_UID}_personal/temp_sessions/pw_OlefinDecomp_abc123/searchkeys/Molecules`);
  assert.equal(storedTempSk.data.Keys.length, 1);
  assert.equal(storedTempSk.data.Keys[0].DBKey.ID, TEMP_ID_START);

  // Read with matching tempSessionId finds it; read with different or no tempSessionId does NOT
  const readCtx = resolveScopeContext(
    { user: { uid: SYSTEM_UID, isAdmin: true } },
    { tempSessionId: 'pw_OlefinDecomp_abc123' }
  );
  const fetched = await resolver.fetchRecord(readCtx, { dbName: 'Molecules', key: 'Tmp_OlefinDecomp_S1_PP2', type: 'string' });
  assert.equal(fetched.found, true);
  assert.equal(fetched.scope, 'temporary');

  const otherCtx = resolveScopeContext(
    { user: { uid: SYSTEM_UID, isAdmin: true } },
    { tempSessionId: 'pw_OtherPathway_xyz' }
  );
  const notFound = await resolver.fetchRecord(otherCtx, { dbName: 'Molecules', key: 'Tmp_OlefinDecomp_S1_PP2', type: 'string' });
  assert.equal(notFound.found, false);
});

test('buildBatchSdfPayload normalizes Line 1 numeric IDs and Line 3 temporary names cleanly', () => {
  const sampleSdf = [
    'PP2',
    '  -REACTCLOUD-  Molecule',
    'PP2',
    '  2  1  0  0  0  0  0  0  0  0999 V2000',
    'M  END',
    '$$$$'
  ].join('\n');

  const { combinedSdf, normalized } = buildBatchSdfPayload([
    { name: 'Tmp_OlefinDecomp_S1_PP2', displayAlias: 'PP2', stepIndex: 1, sdfContent: sampleSdf },
    { name: 'OlefinDecomp_S1_PP4', displayAlias: 'PP4', stepIndex: 1, sdfContent: sampleSdf }
  ]);

  assert.equal(normalized.length, 2);
  assert.equal(normalized[0].name, 'Tmp_OlefinDecomp_S1_PP2');
  assert.equal(normalized[1].name, 'Tmp_OlefinDecomp_S1_PP4');
  assert.equal(sanitizeTempMoleculeName('my alkene!'), 'Tmp_my-alkene');

  // combinedSdf must end each block with M  END ONLY (no $$$$ after M  END) for molread.c compatibility
  assert.equal(combinedSdf.includes('$$$$'), false);
  const blocks = combinedSdf.trim().split('M  END').map(b => b.trim()).filter(Boolean);
  assert.equal(blocks.length, 2);
  assert.equal(blocks[0].split('\n')[0], '1');
  assert.equal(blocks[0].split('\n')[2], 'Tmp_OlefinDecomp_S1_PP2');
  assert.equal(blocks[1].split('\n')[0], '2');
  assert.equal(blocks[1].split('\n')[2], 'Tmp_OlefinDecomp_S1_PP4');
});

test('checkNamesExist distinguishes catalog, temp, and missing molecules', async () => {
  const firestore = createMockFirestore();
  const resolver = createScopedDatabaseResolver({ firestore });

  // Seed 1 system catalog molecule + 1 temp molecule
  await firestore.doc(`users/${SYSTEM_UID}/databases/Molecules/records/10001`).set({ ID: 10001, Name: 'butane' });
  await firestore.doc(`users/userA/temp_sessions/sess1/molecules/9000000`).set({ ID: 9000000, Name: 'Tmp_Path_S1_PP2' });

  const ctx = resolveScopeContext({ user: { uid: 'userA', isAdmin: false } }, { tempSessionId: 'sess1' });
  const res = await resolver.checkNamesExist(ctx, {
    dbName: 'Molecules',
    names: ['butane', 'Tmp_Path_S1_PP2', 'PP4', 'PP5']
  });

  assert.deepEqual(res.existing, ['butane']);
  assert.deepEqual(res.tempMatches, ['Tmp_Path_S1_PP2']);
  assert.deepEqual(res.missing, ['PP4', 'PP5']);
});

test('deleteSessionFromStep, deleteSingleTempMolecule, pruneSearchKeysDoc, and unified housekeeping sweep work cleanly', async () => {
  const firestore = createMockFirestore();
  const resolver = createScopedDatabaseResolver({ firestore });
  const store = createTempMoleculeStore({ firestore, scopedResolver: resolver, ttlMs: 1000 });

  // Populate active session with Step 1 and Step 2 molecules
  await store.ensureSession('userA', 'sess_active', { source: 'pathway_step', label: 'OlefinDecomp' });
  await firestore.doc('users/userA/temp_sessions/sess_active/molecules/9000000').set({
    ID: 9000000, Name: 'Tmp_Olefin_S1_PP2', displayAlias: 'PP2', stepIndex: 1
  });
  await firestore.doc('users/userA/temp_sessions/sess_active/molecules/9000001').set({
    ID: 9000001, Name: 'Tmp_Olefin_S2_PP1', displayAlias: 'PP1', stepIndex: 2
  });
  await firestore.doc('users/userA/temp_sessions/sess_active/searchkeys/Molecules').set({
    data: {
      NumberOfKeys: 2,
      Keys: [
        { DBKey: { ID: 9000000, Name: 'Tmp_Olefin_S1_PP2' }, Search: { Name: 'Tmp_Olefin_S1_PP2' } },
        { DBKey: { ID: 9000001, Name: 'Tmp_Olefin_S2_PP1' }, Search: { Name: 'Tmp_Olefin_S2_PP1' } }
      ]
    }
  });

  // Invalidate from Step 2 -> removes Step 2 mol & its SearchKey, preserves Step 1 mol
  const stepDel = await store.deleteSessionFromStep('userA', 'sess_active', 2);
  assert.equal(stepDel.deletedCount, 1);
  assert.equal(stepDel.remainingCount, 1);
  const skAfterStepDel = firestore.docs.get('users/userA/temp_sessions/sess_active/searchkeys/Molecules');
  assert.equal(skAfterStepDel.data.Keys.length, 1);
  assert.equal(skAfterStepDel.data.Keys[0].DBKey.ID, 9000000);

  // Create an already-expired session for userB
  await firestore.doc('users/userB/temp_sessions/sess_expired').set({
    sessionId: 'sess_expired',
    personalUid: 'userB',
    source: 'reaction_pattern_test',
    moleculeCount: 1,
    expiresAtMs: Date.now() - 60_000,
    expiresAtIso: new Date(Date.now() - 60_000).toISOString()
  });
  await firestore.doc('users/userB/temp_sessions/sess_expired/molecules/9000000').set({
    ID: 9000000, Name: 'Tmp_Target', stepIndex: 0
  });

  // Run unified housekeeping sweeper -> removes sess_expired, keeps sess_active
  let tmpSweptCalled = false;
  const housekeeping = createSessionHousekeeping({
    tempMoleculeStore: store,
    jobControl: {
      sweepTmpOrphans() {
        tmpSweptCalled = true;
        return { purgedCount: 2 };
      }
    }
  });

  const report = await housekeeping.runHousekeepingSweep({ reason: 'test' });
  assert.equal(tmpSweptCalled, true);
  assert.equal(report.tempSessions.sweptSessions, 1);
  assert.equal(report.tempSessions.deletedMolecules, 1);
  assert.equal(report.tmpOrphans.purgedCount, 2);
  assert.equal(firestore.docs.has('users/userB/temp_sessions/sess_expired'), false);
  assert.equal(firestore.docs.has('users/userA/temp_sessions/sess_active'), true);

  // Permanent SearchKeys pruning bugfix check
  await firestore.doc('users/userA/searchkeys/Molecules').set({
    data: {
      NumberOfKeys: 2,
      Keys: [
        { DBKey: { ID: 1000001, Name: 'keep-mol' }, Search: { Name: 'keep-mol' } },
        { DBKey: { ID: 1000002, Name: 'deleted-mol' }, Search: { Name: 'deleted-mol' } }
      ]
    }
  });
  const pruneRes = await resolver.pruneSearchKeysDoc('userA', 'Molecules', { ids: [1000002], names: ['deleted-mol'] });
  assert.equal(pruneRes.prunedCount, 1);
  assert.equal(firestore.docs.get('users/userA/searchkeys/Molecules').data.Keys.length, 1);
});
