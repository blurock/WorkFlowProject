/**
 * Administration, Integrity Verification, and Hierarchical List Generation Module
 * For REACTCLOUD Node.js Orchestrator.
 */

const {
  SYSTEM_UID,
  PERSONAL_ID_START,
  SYSTEM_ID_START,
  getPersonalNamespaceUid,
  createScopedDatabaseResolver
} = require('./scoped-db-resolver');

const DATABASE_INDEX_MAP = {
  Substructures: {
    dbName: 'Substructures',
    classIndex: 'DB-Index-SubStructureIDs',
    label: 'Substructures'
  },
  Molecules: {
    dbName: 'Molecules',
    classIndex: 'DB-Index-MoleculeIDs',
    label: 'Molecules'
  },
  ReactionPatterns: {
    dbName: 'ReactionPatterns',
    classIndex: 'DB-Index-PatternIDs',
    label: 'Reaction Patterns'
  },
  BensonTables: {
    dbName: 'BensonTables',
    classIndex: 'DB-Index-BensonIDs',
    label: 'Benson Tables'
  }
};

/**
 * Replace specific substituents (h), (r), (q) with wildcard (X) to determine functional family
 */
function getSubstructureFamily(name) {
  if (!name) return 'Other';
  return name.replace(/\([hrq]+\)/gi, '(X)')
             .replace(/\([hrq]{2}\)/gi, '(XX)')
             .replace(/\([hrq]{3}\)/gi, '(XXX)');
}

/**
 * Parse base name and version for mechanism pathway
 */
function parsePathwayVersion(name) {
  if (!name) return { baseName: 'Other', versionNum: 1.0, versionLabel: 'Base' };
  const match = name.match(/^(.*?)(?:[_-]?[Vv](\d+(?:\.\d+)*))?$/);
  if (match && match[2]) {
    const baseName = (match[1] || name).replace(/[-_]$/, '');
    const versionNum = parseFloat(match[2]) || 1.0;
    const versionLabel = `V${match[2]}`;
    return { baseName, versionNum, versionLabel };
  }
  return { baseName: name, versionNum: 1.0, versionLabel: 'Base' };
}

/**
 * Runs integrity audit for a specific database collection against its classification index
 */
async function auditDatabase(firestore, uid, dbKey) {
  const cfg = DATABASE_INDEX_MAP[dbKey];
  if (!cfg) {
    throw new Error(`Unknown database key: ${dbKey}. Valid choices: ${Object.keys(DATABASE_INDEX_MAP).join(', ')}`);
  }

  const isSystemScope = (uid === SYSTEM_UID);
  const scopeLabel = isSystemScope ? 'system' : 'personal';

  const recordsCol = firestore.collection(`users/${uid}/databases/${cfg.dbName}/records`);
  const classCol = firestore.collection(`users/${uid}/classifications/database/${cfg.classIndex}`);
  const sysRecordsCol = !isSystemScope
    ? firestore.collection(`users/${SYSTEM_UID}/databases/${cfg.dbName}/records`)
    : null;

  const [recordsSnap, classSnap, sysRecordsSnap] = await Promise.all([
    recordsCol.get(),
    classCol.get(),
    sysRecordsCol ? sysRecordsCol.get() : Promise.resolve(null)
  ]);

  const sysRecordsByName = new Map();
  if (sysRecordsSnap) {
    sysRecordsSnap.forEach(sDoc => {
      const sData = sDoc.data() || {};
      const sId = sData.ID ?? sData.keyId ?? (sData.key ? parseInt(sData.key, 10) : null);
      const sName = (sData.Name ?? sData.name ?? '').trim();
      if (sName) {
        sysRecordsByName.set(sName, { id: sId, docId: sDoc.id, name: sName });
      }
    });
  }

  const recordsById = new Map();
  const recordsByName = new Map();
  const allRecordsById = new Map();
  const allRecordsByName = new Map();
  const duplicateRecordIds = [];
  const duplicateRecordNames = [];
  const missingIdDocs = [];
  const missingNameDocs = [];

  recordsSnap.forEach(doc => {
    const data = doc.data();
    const id = data.ID ?? data.keyId ?? (data.key ? parseInt(data.key, 10) : null);
    const name = (data.Name ?? data.name ?? '').trim();

    if (!id && id !== 0) missingIdDocs.push(doc.id);
    if (!name) missingNameDocs.push(doc.id);

    if (!recordsById.has(id)) {
      recordsById.set(id, { docId: doc.id, id, name, data });
    }
    if (!allRecordsById.has(id)) {
      allRecordsById.set(id, []);
    }
    allRecordsById.get(id).push({ docId: doc.id, id, name, data });

    if (!recordsByName.has(name)) {
      recordsByName.set(name, { docId: doc.id, id, name, data });
    }
    if (!allRecordsByName.has(name)) {
      allRecordsByName.set(name, []);
    }
    allRecordsByName.get(name).push({ docId: doc.id, id, name, data });
  });

  allRecordsById.forEach((recs, id) => {
    if (id !== null && id !== undefined && recs.length > 1) {
      duplicateRecordIds.push({
        id,
        docs: recs.map(r => r.docId),
        names: recs.map(r => r.name)
      });
    }
  });

  allRecordsByName.forEach((recs, name) => {
    if (name && recs.length > 1) {
      duplicateRecordNames.push({
        name,
        docs: recs.map(r => r.docId),
        ids: recs.map(r => r.id)
      });
    }
  });

  // Traverse classification keys
  const classKeysById = new Map();
  const classKeysByName = new Map();
  const allClassKeysById = new Map();
  const allClassKeysByName = new Map();
  const duplicateClassIds = [];
  const duplicateClassNames = [];
  let totalClassKeys = 0;

  classSnap.forEach(doc => {
    const data = doc.data();
    const keys = data.Keys || data.keys || [];
    totalClassKeys += keys.length;

    keys.forEach(k => {
      const id = k.ID;
      const name = (k.Name || '').trim();

      if (!classKeysById.has(id)) {
        classKeysById.set(id, { id, name, docId: doc.id, keyObj: k });
      }
      if (!allClassKeysById.has(id)) {
        allClassKeysById.set(id, []);
      }
      allClassKeysById.get(id).push({ id, name, docId: doc.id, keyObj: k });

      if (!classKeysByName.has(name)) {
        classKeysByName.set(name, { id, name, docId: doc.id, keyObj: k });
      }
      if (!allClassKeysByName.has(name)) {
        allClassKeysByName.set(name, []);
      }
      allClassKeysByName.get(name).push({ id, name, docId: doc.id, keyObj: k });
    });
  });

  allClassKeysById.forEach((keys, id) => {
    if (id !== null && id !== undefined && keys.length > 1) {
      duplicateClassIds.push({
        id,
        name: keys[0].name,
        names: keys.map(k => k.name),
        docs: keys.map(k => k.docId)
      });
    }
  });

  allClassKeysByName.forEach((keys, name) => {
    if (name && keys.length > 1) {
      duplicateClassNames.push({
        name,
        id: keys[0].id,
        ids: keys.map(k => k.id),
        docs: keys.map(k => k.docId)
      });
    }
  });

  // Cross-reconciliation:
  // 1. Orphan records (exist in DB records, missing from classification keys)
  const orphans = [];
  recordsById.forEach((rec, id) => {
    if (!classKeysById.has(id)) {
      const rawName = (rec.name || '').trim();
      const docIdStr = String(rec.docId || '').trim();
      const isTemp = (
        rawName.toLowerCase() === 'temporary' ||
        /^(_?tmp(_.*)?|_?temp(_.*)?|target_molecule)$/i.test(rawName) ||
        /^(_?tmp(_.*)?|_?temp(_.*)?|temporary|target_molecule)$/i.test(docIdStr) ||
        rec.data?.isTemporary === true
      );
      if (!isTemp) {
        orphans.push({
          id,
          name: rec.name,
          docId: rec.docId,
          suggestedFix: 'sync_to_classification'
        });
      }
    }
  });

  // 2. Ghost index keys (exist in classification keys, missing DB record)
  const ghosts = [];
  classKeysById.forEach((k, id) => {
    if (!recordsById.has(id)) {
      ghosts.push({
        id,
        name: k.name,
        classDocId: k.docId,
        suggestedFix: 'prune_ghost_key'
      });
    }
  });

  // 3. Name mismatches
  const nameMismatches = [];
  recordsById.forEach((rec, id) => {
    if (classKeysById.has(id)) {
      const c = classKeysById.get(id);
      if (c.name !== rec.name) {
        nameMismatches.push({
          id,
          recordName: rec.name,
          className: c.name,
          recordDocId: rec.docId,
          classDocId: c.docId,
          suggestedFix: 'sync_name_to_classification'
        });
      }
    }
  });

  // Assemble complete issues list
  const issues = [];

  duplicateRecordNames.forEach(dup => {
    issues.push({
      type: 'DUPLICATE_RECORD_NAME',
      database: dbKey,
      classIndex: cfg.classIndex,
      severity: 'error',
      message: `Duplicate Name in database records: '${dup.name}' appears in ${dup.docs.length} documents (${dup.docs.join(', ')}) with IDs [${dup.ids.join(', ')}]`,
      name: dup.name,
      id: dup.ids?.[0] || dup.name,
      docs: dup.docs,
      ids: dup.ids,
      safeToAutoSync: false,
      suggestedFix: 'delete_or_rename'
    });
  });

  duplicateRecordIds.forEach(dup => {
    issues.push({
      type: 'DUPLICATE_RECORD_ID',
      database: dbKey,
      classIndex: cfg.classIndex,
      severity: 'error',
      message: `Duplicate ID in database records: ID ${dup.id} shared by documents (${dup.docs.join(', ')})`,
      id: dup.id,
      docs: dup.docs,
      names: dup.names,
      safeToAutoSync: false,
      suggestedFix: 'delete_or_reassign'
    });
  });

  duplicateClassNames.forEach(dup => {
    issues.push({
      type: 'DUPLICATE_INDEX_NAME',
      database: dbKey,
      classIndex: cfg.classIndex,
      severity: 'warn',
      message: `Duplicate Name in classification index '${cfg.classIndex}': '${dup.name}' appears in docs (${dup.docs.join(', ')}) with IDs [${dup.ids.join(', ')}]`,
      name: dup.name,
      id: dup.id || dup.ids?.[0] || dup.name,
      ids: dup.ids,
      docs: dup.docs,
      safeToAutoSync: false,
      suggestedFix: 'prune_duplicate_index_key'
    });
  });

  duplicateClassIds.forEach(dup => {
    issues.push({
      type: 'DUPLICATE_INDEX_ID',
      database: dbKey,
      classIndex: cfg.classIndex,
      severity: 'error',
      message: `Duplicate ID in classification index '${cfg.classIndex}': ID ${dup.id} appears in docs (${dup.docs.join(', ')})`,
      id: dup.id,
      name: dup.names?.[0] || '',
      docs: dup.docs,
      safeToAutoSync: false,
      suggestedFix: 'prune_duplicate_index_key'
    });
  });

  orphans.forEach(orp => {
    issues.push({
      type: 'ORPHAN_RECORD',
      database: dbKey,
      classIndex: cfg.classIndex,
      severity: 'warn',
      message: `Record '${orp.name}' (ID: ${orp.id}, Doc: ${orp.docId}) exists in DB but is missing from classification index '${cfg.classIndex}'`,
      id: orp.id,
      name: orp.name,
      docId: orp.docId,
      safeToAutoSync: true,
      suggestedFix: 'sync_to_classification'
    });
  });

  ghosts.forEach(gh => {
    issues.push({
      type: 'GHOST_INDEX_KEY',
      database: dbKey,
      classIndex: cfg.classIndex,
      severity: 'warn',
      message: `Classification index doc '${gh.classDocId}' has Key for ID ${gh.id} ('${gh.name}'), but no record document exists in '${cfg.dbName}'`,
      id: gh.id,
      name: gh.name,
      classDocId: gh.classDocId,
      safeToAutoSync: true,
      suggestedFix: 'prune_ghost_key'
    });
  });

  nameMismatches.forEach(mis => {
    issues.push({
      type: 'NAME_MISMATCH',
      database: dbKey,
      classIndex: cfg.classIndex,
      severity: 'info',
      message: `Name mismatch for ID ${mis.id}: Record doc has '${mis.recordName}', but classification key has '${mis.className}'`,
      id: mis.id,
      recordName: mis.recordName,
      className: mis.className,
      recordDocId: mis.recordDocId,
      classDocId: mis.classDocId,
      safeToAutoSync: true,
      suggestedFix: 'sync_name_to_classification'
    });
  });

  // 4. Temporary / Scratch Records detection (Option 3A)
  const temporaryRecords = [];
  recordsById.forEach((rec, id) => {
    const rawName = (rec.name || '').trim();
    const docIdStr = String(rec.docId || '').trim();
    const isTemp = (
      rawName.toLowerCase() === 'temporary' ||
      /^(_?tmp(_.*)?|_?temp(_.*)?|target_molecule)$/i.test(rawName) ||
      /^(_?tmp(_.*)?|_?temp(_.*)?|temporary|target_molecule)$/i.test(docIdStr) ||
      rec.data?.isTemporary === true
    );
    if (isTemp) {
      temporaryRecords.push({
        id,
        name: rec.name,
        docId: rec.docId,
        database: dbKey,
        suggestedFix: 'purge_temporary_record'
      });
      issues.push({
        type: 'TEMPORARY_SCRATCH_RECORD',
        database: dbKey,
        classIndex: cfg.classIndex,
        severity: 'info',
        message: `Temporary / Scratch record '${rec.name}' (ID: ${id}, Doc: ${rec.docId}) found in ${cfg.dbName} records`,
        id,
        name: rec.name,
        docId: rec.docId,
        safeToAutoSync: true,
        suggestedFix: 'purge_temporary_record'
      });
    }
  });

  // 5. Personal Overrides of System Objects & ID Range Partition Checks
  const personalOverrides = [];
  if (!isSystemScope) {
    recordsById.forEach((rec, id) => {
      const cleanName = (rec.name || '').trim();
      const sysMatch = cleanName ? sysRecordsByName.get(cleanName) : null;
      if (sysMatch) {
        personalOverrides.push({
          id,
          name: cleanName,
          docId: rec.docId,
          systemId: sysMatch.id,
          systemDocId: sysMatch.docId,
          database: dbKey,
          scope: 'personal'
        });
      }
      if (typeof id === 'number' && !isNaN(id) && id > 0 && id < PERSONAL_ID_START) {
        issues.push({
          type: 'PERSONAL_RECORD_IN_SYSTEM_ID_RANGE',
          database: dbKey,
          classIndex: cfg.classIndex,
          severity: 'warning',
          message: `Personal record '${rec.name}' (ID: ${id}) is below the personal ID range (${PERSONAL_ID_START}+)`,
          id,
          name: rec.name,
          docId: rec.docId,
          safeToAutoSync: false,
          suggestedFix: 'promote_to_system'
        });
      }
    });
  }

  // Side-by-side reconciliation list
  const allIds = new Set([...recordsById.keys(), ...classKeysById.keys()]);
  const reconciliation = [];
  allIds.forEach(id => {
    if (id === null || id === undefined) return;
    const r = recordsById.get(id);
    const c = classKeysById.get(id);
    let status = 'MATCH';
    if (r && !c) status = 'MISSING_IN_INDEX';
    else if (!r && c) status = 'MISSING_IN_RECORDS';
    else if (r && c && r.name !== c.name) status = 'NAME_MISMATCH';

    const rName = r?.name || c?.name || null;
    const sysMatch = (!isSystemScope && rName) ? sysRecordsByName.get(rName) : null;

    reconciliation.push({
      id,
      recordDocId: r?.docId || null,
      recordName: r?.name || null,
      classDocId: c?.docId || null,
      className: c?.name || null,
      scope: scopeLabel,
      overridesSystem: Boolean(sysMatch),
      overriddenSystemId: sysMatch ? sysMatch.id : null,
      status
    });
  });

  reconciliation.sort((a, b) => {
    if (typeof a.id === 'number' && typeof b.id === 'number') return a.id - b.id;
    return String(a.id).localeCompare(String(b.id));
  });

  return {
    database: dbKey,
    dbName: cfg.dbName,
    classIndex: cfg.classIndex,
    label: cfg.label,
    scope: scopeLabel,
    targetUid: uid,
    auditedAt: new Date().toISOString(),
    summary: {
      totalRecords: recordsSnap.size,
      totalClassificationKeys: totalClassKeys,
      totalClassificationDocs: classSnap.size,
      duplicateRecordNamesCount: duplicateRecordNames.length,
      duplicateRecordIdsCount: duplicateRecordIds.length,
      duplicateClassNamesCount: duplicateClassNames.length,
      duplicateClassIdsCount: duplicateClassIds.length,
      orphanRecordsCount: orphans.length,
      ghostIndexKeysCount: ghosts.length,
      nameMismatchesCount: nameMismatches.length,
      temporaryRecordsCount: temporaryRecords.length,
      personalOverridesCount: personalOverrides.length,
      totalIssuesCount: issues.length
    },
    issues,
    temporaryRecords,
    personalOverrides,
    reconciliation
  };
}

/**
 * Executes an individual remediation action
 */
async function remediateIssue(firestore, uid, action, params = {}) {
  const { dbKey, recordDocId, classDocId, id, name, newName } = params;
  const cfg = DATABASE_INDEX_MAP[dbKey];
  if (!cfg) throw new Error(`Invalid dbKey: ${dbKey}`);

  switch (action) {
    case 'promote_to_system': {
      const resolver = createScopedDatabaseResolver({ firestore });
      const ctx = {
        callerUid: SYSTEM_UID,
        isAdmin: true,
        systemUid: SYSTEM_UID,
        personalUid: uid === SYSTEM_UID ? `${SYSTEM_UID}_personal` : uid,
        targetWriteUid: SYSTEM_UID,
        isSystemWrite: true
      };
      const lookupKey = recordDocId || id || name;
      return resolver.promoteToSystem(ctx, {
        dbName: cfg.dbName,
        key: lookupKey,
        id
      });
    }

    case 'revert_personal_override': {
      const resolver = createScopedDatabaseResolver({ firestore });
      const ctx = {
        callerUid: uid,
        isAdmin: true,
        systemUid: SYSTEM_UID,
        personalUid: uid === SYSTEM_UID ? `${SYSTEM_UID}_personal` : uid,
        targetWriteUid: uid === SYSTEM_UID ? `${SYSTEM_UID}_personal` : uid,
        isSystemWrite: false
      };
      const lookupKey = recordDocId || id || name;
      return resolver.revertPersonalOverride(ctx, {
        dbName: cfg.dbName,
        key: lookupKey,
        id
      });
    }

    case 'delete_record': {
      const colRef = firestore.collection(`users/${uid}/databases/${cfg.dbName}/records`);
      let deletedDocId = null;

      const targetId = id !== undefined && id !== null ? id : params.id;
      const targetIdStr = targetId !== undefined && targetId !== null ? String(targetId).trim() : '';
      const targetIdNum = targetIdStr !== '' ? Number(targetIdStr) : NaN;
      const targetName = (name || params.name || '').trim();

      // 1. If explicit recordDocId is provided, delete it
      if (recordDocId) {
        const docRef = colRef.doc(recordDocId);
        const snap = await docRef.get();
        if (snap.exists) {
          await docRef.delete();
          deletedDocId = recordDocId;
        }
      }

      // 2. If not yet deleted, find doc by ID
      if (!deletedDocId && targetIdStr) {
        const directSnap = await colRef.doc(targetIdStr).get();
        if (directSnap.exists) {
          await directSnap.ref.delete();
          deletedDocId = targetIdStr;
        } else {
          let q = await colRef.where('ID', '==', !isNaN(targetIdNum) ? targetIdNum : targetIdStr).limit(1).get();
          if (q.empty && !isNaN(targetIdNum)) q = await colRef.where('ID', '==', targetIdStr).limit(1).get();
          if (q.empty) q = await colRef.where('keyId', '==', !isNaN(targetIdNum) ? targetIdNum : targetIdStr).limit(1).get();
          if (!q.empty) {
            await q.docs[0].ref.delete();
            deletedDocId = q.docs[0].id;
          }
        }
      }

      // 3. If still not deleted and name is provided, find doc by Name
      if (!deletedDocId && targetName) {
        let q = await colRef.where('Name', '==', targetName).limit(1).get();
        if (q.empty) q = await colRef.where('name', '==', targetName).limit(1).get();
        if (!q.empty) {
          await q.docs[0].ref.delete();
          deletedDocId = q.docs[0].id;
        }
      }

      // 4. ALWAYS prune from classification index by ID or Name
      let prunedKeys = 0;
      if (targetIdStr) {
        prunedKeys += await pruneIndexKey(firestore, uid, cfg.classIndex, targetId, classDocId);
      }
      if (targetName && prunedKeys === 0) {
        prunedKeys += await pruneIndexKeyByName(firestore, uid, cfg.classIndex, targetName, classDocId);
      }

      return {
        success: true,
        deletedDocId,
        prunedKeys,
        message: `Deleted record '${deletedDocId || targetIdStr || targetName}' from ${cfg.dbName} and pruned ${prunedKeys} key(s) from ${cfg.classIndex}`
      };
    }

    case 'rename_record': {
      if (!recordDocId || !newName) throw new Error('recordDocId and newName required for rename_record');
      const cleanNewName = newName.trim();
      const docRef = firestore.collection(`users/${uid}/databases/${cfg.dbName}/records`).doc(recordDocId);
      await docRef.set({ Name: cleanNewName, name: cleanNewName, updatedAt: new Date().toISOString() }, { merge: true });

      // Also sync to classification key
      if (id !== undefined) {
        await syncNameToClassification(firestore, uid, cfg.classIndex, id, cleanNewName, classDocId);
      }
      return { success: true, message: `Renamed record '${recordDocId}' to '${cleanNewName}' and synced index` };
    }

    case 'prune_ghost_key': {
      if (id === undefined) throw new Error('id required for prune_ghost_key');
      const pruned = await pruneIndexKey(firestore, uid, cfg.classIndex, id, classDocId);
      return { success: true, message: `Pruned ghost key ${id} from classification '${cfg.classIndex}' (${pruned} doc(s) updated)` };
    }

    case 'sync_name_to_classification': {
      const targetId = id !== undefined ? id : params.id;
      const targetName = name || params.name || params.recordName || params.newName;
      if (targetId === undefined || !targetName) {
        throw new Error('id and name required for sync_name_to_classification');
      }
      const updated = await syncNameToClassification(firestore, uid, cfg.classIndex, targetId, targetName.trim(), classDocId);
      return { success: true, message: `Updated classification key ${targetId} to '${targetName.trim()}' in index '${cfg.classIndex}'` };
    }

    case 'sync_to_classification':
    case 'add_key_to_classification': {
      const targetId = id !== undefined ? id : params.id;
      const targetName = name || params.name;
      if (targetId === undefined || !targetName) {
        throw new Error('id and name required for sync_to_classification');
      }
      // Add key to classification index
      const synced = await addKeyToClassification(firestore, uid, cfg.classIndex, targetId, targetName.trim(), classDocId);
      return { success: true, message: `Added key ${targetId} ('${targetName.trim()}') to classification index '${cfg.classIndex}' (doc: ${synced.classDocId})` };
    }

    case 'purge_temporary_record': {
      // Direct alias to delete_record
      const deleteResult = await remediateIssue(firestore, uid, 'delete_record', { ...params, dbKey });
      return {
        ...deleteResult,
        message: `Purged temporary record '${params.name || params.id || params.recordDocId}'`
      };
    }

    case 'purge_all_temporary_records': {
      const colRef = firestore.collection(`users/${uid}/databases/${cfg.dbName}/records`);
      const snap = await colRef.get();

      let purgedCount = 0;
      let prunedKeysTotal = 0;
      const purgedDetails = [];
      const purgedIds = [];
      const purgedNames = [];

      for (const doc of snap.docs) {
        const data = doc.data() || {};
        const rawName = (data.Name || data.name || doc.id || '').trim();
        const idVal = data.ID !== undefined ? data.ID : (data.keyId !== undefined ? data.keyId : doc.id);
        const docIdStr = String(doc.id || '').trim();
        const isTemp = (
          rawName.toLowerCase() === 'temporary' ||
          /^(_?tmp(_.*)?|_?temp(_.*)?|target_molecule)$/i.test(rawName) ||
          /^(_?tmp(_.*)?|_?temp(_.*)?|temporary|target_molecule)$/i.test(docIdStr) ||
          data.isTemporary === true
        );

        if (isTemp) {
          await doc.ref.delete();
          purgedCount++;
          const numId = Number(idVal);
          if (!isNaN(numId) && numId > 0) purgedIds.push(numId);
          if (rawName) purgedNames.push(rawName);

          let pruned = 0;
          if (idVal !== undefined && idVal !== null) {
            pruned += await pruneIndexKey(firestore, uid, cfg.classIndex, idVal);
          }
          if (rawName && pruned === 0) {
            pruned += await pruneIndexKeyByName(firestore, uid, cfg.classIndex, rawName);
          }
          prunedKeysTotal += pruned;
          purgedDetails.push({ docId: doc.id, id: idVal, name: rawName, prunedKeys: pruned });
        }
      }

      let prunedSearchKeysTotal = 0;
      if (purgedCount > 0) {
        try {
          const resolver = createScopedDatabaseResolver({ firestore });
          const skRes = await resolver.pruneSearchKeysDoc(uid, cfg.dbName, {
            ids: purgedIds,
            names: purgedNames
          });
          prunedSearchKeysTotal = skRes.prunedCount || 0;
        } catch (skErr) {
          console.warn(`[AdminIntegrity] SearchKeys prune warning:`, skErr.message);
        }
      }

      return {
        success: true,
        database: dbKey,
        purgedCount,
        prunedKeysTotal,
        prunedSearchKeysTotal,
        purgedDetails,
        message: `Successfully purged ${purgedCount} temporary record(s), pruned ${prunedKeysTotal} index key(s) and ${prunedSearchKeysTotal} search key(s) from ${cfg.dbName}`
      };
    }

    default:
      throw new Error(`Unknown remediation action: ${action}`);
  }
}

/**
 * Helper to remove a key from a classification doc's Keys array (handles both string and number comparison)
 */
async function pruneIndexKey(firestore, uid, classIndex, id, classDocId) {
  const classCol = firestore.collection(`users/${uid}/classifications/database/${classIndex}`);
  let count = 0;
  const idStr = String(id).trim();
  const idNum = Number(id);

  const matchesKey = (k) => {
    if (!k) return false;
    const kId = k.ID !== undefined ? k.ID : (k.keyId !== undefined ? k.keyId : k.id);
    if (kId === undefined || kId === null) return false;
    if (String(kId).trim() === idStr) return true;
    if (!isNaN(idNum) && Number(kId) === idNum) return true;
    return false;
  };

  const processDoc = async (docRef, snap) => {
    if (!snap.exists) return;
    const data = snap.data();
    const keys = data.Keys || data.keys || [];
    const filtered = keys.filter(k => !matchesKey(k));
    if (filtered.length !== keys.length) {
      await docRef.update({ Keys: filtered, keys: filtered });
      count++;
    }
  };

  if (classDocId) {
    const docRef = classCol.doc(classDocId);
    const snap = await docRef.get();
    await processDoc(docRef, snap);
  } else {
    const snap = await classCol.get();
    for (const d of snap.docs) {
      await processDoc(d.ref, d);
    }
  }
  return count;
}

/**
 * Helper to remove a key by Name from a classification doc's Keys array
 */
async function pruneIndexKeyByName(firestore, uid, classIndex, name, classDocId) {
  const classCol = firestore.collection(`users/${uid}/classifications/database/${classIndex}`);
  let count = 0;
  const targetName = String(name).trim().toLowerCase();

  const processDoc = async (docRef, snap) => {
    if (!snap.exists) return;
    const data = snap.data();
    const keys = data.Keys || data.keys || [];
    const filtered = keys.filter(k => (k.Name || k.name || '').trim().toLowerCase() !== targetName);
    if (filtered.length !== keys.length) {
      await docRef.update({ Keys: filtered, keys: filtered });
      count++;
    }
  };

  if (classDocId) {
    const docRef = classCol.doc(classDocId);
    const snap = await docRef.get();
    await processDoc(docRef, snap);
  } else {
    const snap = await classCol.get();
    for (const d of snap.docs) {
      await processDoc(d.ref, d);
    }
  }
  return count;
}

/**
 * Helper to update key name in classification document
 */
async function syncNameToClassification(firestore, uid, classIndex, id, newName, classDocId) {
  const classCol = firestore.collection(`users/${uid}/classifications/database/${classIndex}`);
  let updated = false;
  const idStr = String(id).trim();
  const idNum = Number(id);

  const matchesKey = (k) => {
    if (!k) return false;
    const kId = k.ID !== undefined ? k.ID : (k.keyId !== undefined ? k.keyId : k.id);
    if (kId === undefined || kId === null) return false;
    if (String(kId).trim() === idStr) return true;
    if (!isNaN(idNum) && Number(kId) === idNum) return true;
    return false;
  };

  const updateDocKeys = async (docRef, d) => {
    const data = d.data();
    const keys = data.Keys || data.keys || [];
    let changed = false;
    for (const k of keys) {
      if (matchesKey(k)) {
        k.Name = newName;
        changed = true;
      }
    }
    if (changed) {
      await docRef.update({ Keys: keys, keys: keys });
      updated = true;
    }
  };

  if (classDocId) {
    const docRef = classCol.doc(classDocId);
    const snap = await docRef.get();
    if (snap.exists) {
      await updateDocKeys(docRef, snap);
    }
  } else {
    const snap = await classCol.get();
    for (const d of snap.docs) {
      await updateDocKeys(d.ref, d);
    }
  }
  return updated;
}

/**
 * Helper to add a missing key to classification index
 */
async function addKeyToClassification(firestore, uid, classIndex, id, name, preferredClassDocId) {
  const classCol = firestore.collection(`users/${uid}/classifications/database/${classIndex}`);
  let targetDocRef = null;
  let targetDocId = preferredClassDocId;

  const idNum = Number(id);
  const idStr = String(id).trim();
  const keyId = !isNaN(idNum) ? idNum : id;

  if (targetDocId) {
    targetDocRef = classCol.doc(targetDocId);
  } else {
    // Intelligently find existing doc with matching prefix
    const snap = await classCol.get();
    let bestDoc = null;
    let longestPrefixMatch = 0;

    snap.forEach(d => {
      const data = d.data();
      const keys = data.Keys || data.keys || [];
      for (const k of keys) {
        const kId = k.ID !== undefined ? k.ID : (k.keyId !== undefined ? k.keyId : k.id || '');
        const kIdStr = String(kId).trim();
        let matchLen = 0;
        while (matchLen < idStr.length && matchLen < kIdStr.length && idStr[matchLen] === kIdStr[matchLen]) {
          matchLen++;
        }
        if (matchLen > longestPrefixMatch) {
          longestPrefixMatch = matchLen;
          bestDoc = d;
        }
      }
    });

    if (bestDoc && longestPrefixMatch >= 3) {
      targetDocRef = bestDoc.ref;
      targetDocId = bestDoc.id;
    } else if (!snap.empty) {
      targetDocRef = snap.docs[0].ref;
      targetDocId = snap.docs[0].id;
    } else {
      targetDocId = 'doc_0_0_0_1';
      targetDocRef = classCol.doc(targetDocId);
    }
  }

  const snap = await targetDocRef.get();
  let keys = [];
  if (snap.exists) {
    const data = snap.data();
    keys = data.Keys || data.keys || [];
  }

  const matchesKey = (k) => {
    if (!k) return false;
    const kId = k.ID !== undefined ? k.ID : (k.keyId !== undefined ? k.keyId : k.id);
    return String(kId).trim() === idStr || (!isNaN(idNum) && Number(kId) === idNum);
  };

  if (!keys.some(matchesKey)) {
    keys.push({
      ID: keyId,
      Name: name,
      Size: 4,
      KeyWord: keyId
    });
    // Sort keys by numeric ID
    keys.sort((a, b) => {
      const aId = Number(a.ID !== undefined ? a.ID : a.keyId || 0);
      const bId = Number(b.ID !== undefined ? b.ID : b.keyId || 0);
      return aId - bId;
    });
    await targetDocRef.set({ Keys: keys, keys: keys }, { merge: true });
  }

  return { classDocId: targetDocId };
}

/**
 * Executes Auto-Sync Safe Inconsistencies (Option 2B):
 * 1. Prunes ghost keys (where record doc is gone)
 * 2. Syncs mismatched names (updates index key name to record name)
 * 3. Syncs orphan records into classification index
 */
async function autoSyncSafe(firestore, uid, dbKey) {
  const audit = await auditDatabase(firestore, uid, dbKey);
  let prunedGhosts = 0;
  let syncedNames = 0;
  let syncedOrphans = 0;

  // 1. Prune ghosts
  for (const gh of audit.issues.filter(i => i.type === 'GHOST_INDEX_KEY')) {
    await pruneIndexKey(firestore, uid, audit.classIndex, gh.id, gh.classDocId);
    prunedGhosts++;
  }

  // 2. Sync name mismatches
  for (const mis of audit.issues.filter(i => i.type === 'NAME_MISMATCH')) {
    await syncNameToClassification(firestore, uid, audit.classIndex, mis.id, mis.recordName, mis.classDocId);
    syncedNames++;
  }

  // 3. Sync orphans
  for (const orp of audit.issues.filter(i => i.type === 'ORPHAN_RECORD')) {
    await addKeyToClassification(firestore, uid, audit.classIndex, orp.id, orp.name);
    syncedOrphans++;
  }

  return {
    database: dbKey,
    prunedGhosts,
    syncedNames,
    syncedOrphans,
    totalFixed: prunedGhosts + syncedNames + syncedOrphans,
    remainingIssues: audit.issues.length - (prunedGhosts + syncedNames + syncedOrphans)
  };
}

/**
 * Generates all structured catalog lists and hierarchies as specified in AdministrationPanel.md
 * Supports scope: 'system' | 'personal' | 'all' (combined)
 */
async function generateCatalogLists(firestore, uid, options = {}) {
  const startTime = Date.now();
  const requestedScope = String(options.scope || (uid === SYSTEM_UID ? 'system' : 'personal')).toLowerCase();
  const personalUid = uid.endsWith('_personal') ? uid : getPersonalNamespaceUid(uid);
  const systemUid = SYSTEM_UID;

  // Helper to load and merge collection snapshots according to scope
  const loadScopedDocs = async (subPath) => {
    const needSys = requestedScope === 'all' || requestedScope === 'combined' || requestedScope === 'system';
    const needPer = requestedScope === 'all' || requestedScope === 'combined' || requestedScope === 'personal';

    const [sysSnap, perSnap] = await Promise.all([
      needSys ? firestore.collection(`users/${systemUid}/${subPath}`).get() : Promise.resolve(null),
      needPer ? firestore.collection(`users/${personalUid}/${subPath}`).get() : Promise.resolve(null)
    ]);

    const byName = new Map();
    const sysNames = new Set();

    if (sysSnap) {
      sysSnap.forEach(d => {
        const data = d.data() || {};
        const name = String(data.Name ?? data.name ?? data.mechName ?? d.id).trim();
        sysNames.add(name);
        byName.set(name, {
          id: d.id,
          data: { ...data, scope: 'system', overridesSystem: false }
        });
      });
    }

    if (perSnap) {
      perSnap.forEach(d => {
        const data = d.data() || {};
        const name = String(data.Name ?? data.name ?? data.mechName ?? d.id).trim();
        byName.set(name, {
          id: d.id,
          data: { ...data, scope: 'personal', overridesSystem: sysNames.has(name) }
        });
      });
    }

    const docs = Array.from(byName.values()).map(entry => ({
      id: entry.id,
      data: () => entry.data
    }));

    return {
      size: docs.length,
      docs,
      forEach: (cb) => docs.forEach(cb)
    };
  };

  const [molSnap, subSnap, rxnSnap, pathSnap, mechMetaSnap, pathSetSnap] = await Promise.all([
    loadScopedDocs('databases/Molecules/records'),
    loadScopedDocs('databases/Substructures/records'),
    loadScopedDocs('databases/ReactionPatterns/records'),
    loadScopedDocs('databases/MechanismPathway/records'),
    loadScopedDocs('mechanisms'),
    loadScopedDocs('databases/MechanismPathSet/records')
  ]);

  // 1. Molecules Simple List
  const moleculeNamesSet = new Set();
  const moleculesList = [];
  molSnap.forEach(d => {
    const data = d.data();
    const id = data.ID ?? data.keyId ?? d.id;
    const name = (data.Name ?? data.name ?? d.id).trim();
    moleculeNamesSet.add(name.toLowerCase());
    moleculesList.push({
      id,
      name,
      docId: d.id,
      scope: data.scope || 'system',
      overridesSystem: Boolean(data.overridesSystem)
    });
  });
  moleculesList.sort((a, b) => a.name.localeCompare(b.name));

  // 2. Substructures
  // a) Functional group clustering: Option 3A
  const subFamiliesMap = new Map();
  const substructuresMoleculeIntersection = [];
  const substructureMasterMap = {};

  subSnap.forEach(d => {
    const data = d.data();
    const id = data.ID ?? data.keyId ?? d.id;
    const name = (data.Name ?? data.name ?? d.id).trim();
    const family = getSubstructureFamily(name);
    const isMolecule = moleculeNamesSet.has(name.toLowerCase());
    const itemScope = data.scope || 'system';
    const overridesSystem = Boolean(data.overridesSystem);

    if (isMolecule) {
      substructuresMoleculeIntersection.push({ id, name, family, scope: itemScope, overridesSystem });
    }

    substructureMasterMap[id] = {
      id,
      name,
      family,
      isMolecule,
      scope: itemScope,
      overridesSystem,
      atomCount: data.Molfile?.NAtoms,
      bondCount: data.Molfile?.NBonds
    };

    if (!subFamiliesMap.has(family)) {
      subFamiliesMap.set(family, []);
    }
    subFamiliesMap.get(family).push({ id, name, isMolecule, scope: itemScope, overridesSystem });
  });

  const substructureFamilies = [];
  subFamiliesMap.forEach((items, family) => {
    items.sort((a, b) => a.name.localeCompare(b.name));
    substructureFamilies.push({
      family,
      count: items.length,
      items
    });
  });
  substructureFamilies.sort((a, b) => a.family.localeCompare(b.family));
  substructuresMoleculeIntersection.sort((a, b) => a.name.localeCompare(b.name));

  // 3. Reaction Patterns
  // a) Name prefix grouping
  const rxnPrefixMap = new Map();
  // b) Substructure-based grouping (Reactant vs Product -> non-molecule substructure family)
  const rxnSubstructReactantsMap = new Map();
  const rxnSubstructProductsMap = new Map();

  rxnSnap.forEach(d => {
    const data = d.data();
    const id = data.ID ?? data.keyId ?? d.id;
    const name = (data.Name ?? data.name ?? d.id).trim();
    const itemScope = data.scope || 'system';
    const overridesSystem = Boolean(data.overridesSystem);

    // Prefix group
    const prefix = name.split('-')[0] || 'Other';
    if (!rxnPrefixMap.has(prefix)) rxnPrefixMap.set(prefix, []);
    rxnPrefixMap.get(prefix).push({ id, name, scope: itemScope, overridesSystem });

    // Substructures mapping
    const reactants = data.Reactants || [];
    const products = data.Products || [];

    // Map reactants
    reactants.forEach(rId => {
      const subInfo = substructureMasterMap[rId];
      if (subInfo && !subInfo.isMolecule) {
        const fam = subInfo.family || 'Other';
        if (!rxnSubstructReactantsMap.has(fam)) rxnSubstructReactantsMap.set(fam, []);
        rxnSubstructReactantsMap.get(fam).push({ id, name, substructureName: subInfo.name, scope: itemScope, overridesSystem });
      }
    });

    // Map products
    products.forEach(pId => {
      const subInfo = substructureMasterMap[pId];
      if (subInfo && !subInfo.isMolecule) {
        const fam = subInfo.family || 'Other';
        if (!rxnSubstructProductsMap.has(fam)) rxnSubstructProductsMap.set(fam, []);
        rxnSubstructProductsMap.get(fam).push({ id, name, substructureName: subInfo.name, scope: itemScope, overridesSystem });
      }
    });
  });

  const rxnPatternsByName = [];
  rxnPrefixMap.forEach((patterns, prefix) => {
    patterns.sort((a, b) => a.name.localeCompare(b.name));
    rxnPatternsByName.push({ prefix, count: patterns.length, patterns });
  });
  rxnPatternsByName.sort((a, b) => a.prefix.localeCompare(b.prefix));

  const rxnPatternsBySubstructure = {
    reactants: Array.from(rxnSubstructReactantsMap.entries()).map(([family, patterns]) => ({
      family,
      count: patterns.length,
      patterns
    })).sort((a, b) => a.family.localeCompare(b.family)),
    products: Array.from(rxnSubstructProductsMap.entries()).map(([family, patterns]) => ({
      family,
      count: patterns.length,
      patterns
    })).sort((a, b) => a.family.localeCompare(b.family))
  };

  // 4. Mechanism Pathways Version Clustering
  const pathwayBaseMap = new Map();
  pathSnap.forEach(d => {
    const data = d.data() || {};
    const name = data.Name || data.key || d.id;
    const parsed = parsePathwayVersion(name);
    if (!pathwayBaseMap.has(parsed.baseName)) {
      pathwayBaseMap.set(parsed.baseName, []);
    }
    pathwayBaseMap.get(parsed.baseName).push({
      name,
      versionLabel: parsed.versionLabel,
      versionNum: parsed.versionNum,
      scope: data.scope || 'system',
      overridesSystem: Boolean(data.overridesSystem)
    });
  });

  const pathwayGroups = [];
  pathwayBaseMap.forEach((versions, baseName) => {
    versions.sort((a, b) => a.versionNum - b.versionNum);
    pathwayGroups.push({
      baseName,
      count: versions.length,
      versions
    });
  });
  pathwayGroups.sort((a, b) => a.baseName.localeCompare(b.baseName));

  // 5. Mechanisms Grouping (by target molecule)
  const mechanismTargetMap = new Map();
  mechMetaSnap.forEach(d => {
    const data = d.data();
    const mechName = data.mechName || d.id;
    const targetMolecule = data.targetMolecule || mechName.split('-')[0] || 'General';
    if (!mechanismTargetMap.has(targetMolecule)) {
      mechanismTargetMap.set(targetMolecule, []);
    }
    mechanismTargetMap.get(targetMolecule).push({
      mechName,
      type: data.type || 'submechanism',
      pathwayName: data.pathwayName || null,
      filesCount: data.files?.length || 0,
      createdAt: data.createdAt || null,
      scope: data.scope || 'system',
      overridesSystem: Boolean(data.overridesSystem)
    });
  });

  const mechanismGroups = [];
  mechanismTargetMap.forEach((mechanisms, targetMolecule) => {
    mechanisms.sort((a, b) => a.mechName.localeCompare(b.mechName));
    mechanismGroups.push({
      targetMolecule,
      count: mechanisms.length,
      mechanisms
    });
  });
  mechanismGroups.sort((a, b) => a.targetMolecule.localeCompare(b.targetMolecule));

  // Build simple substructure map of ID -> Name
  const simpleSubstructureMap = {};
  Object.keys(substructureMasterMap).forEach(id => {
    simpleSubstructureMap[id] = substructureMasterMap[id].name;
  });

  // Flatten reaction patterns by substructure
  const flattenedRxnBySubstructure = [
    ...rxnPatternsBySubstructure.reactants.map(r => ({
      substructure: r.family,
      count: r.count,
      patterns: r.patterns.map(p => ({ id: p.id, name: p.name, role: 'reactant', scope: p.scope, overridesSystem: p.overridesSystem }))
    })),
    ...rxnPatternsBySubstructure.products.map(p => ({
      substructure: p.family,
      count: p.count,
      patterns: p.patterns.map(p => ({ id: p.id, name: p.name, role: 'product', scope: p.scope, overridesSystem: p.overridesSystem }))
    }))
  ];

  // Flatten pathway clusters
  const pathwayClusters = pathwayGroups.map(g => ({
    baseName: g.baseName,
    count: g.count,
    pathways: g.versions.map(v => ({ id: v.name, name: v.name, version: v.versionLabel, scope: v.scope, overridesSystem: v.overridesSystem }))
  }));

  // Flatten mechanism clusters
  const mechanismClusters = mechanismGroups.map(g => ({
    targetMolecule: g.targetMolecule,
    count: g.count,
    mechanisms: g.mechanisms.map(m => ({ id: m.mechName, name: m.mechName, scope: m.scope, overridesSystem: m.overridesSystem }))
  }));

  // 6. Mechanism Path Sets
  const pathSetsList = [];
  pathSetSnap.forEach(d => {
    const data = d.data();
    const name = (data.Name ?? data.name ?? d.id).trim();
    const paths = Array.isArray(data.Paths) ? data.Paths : [];
    pathSetsList.push({
      name,
      title: data.Title || name,
      description: data.Description || '',
      paths,
      count: paths.length,
      docId: d.id,
      targetMolecule: data.TargetMolecule || null,
      createdAt: data.CreatedAt || null,
      scope: data.scope || 'system',
      overridesSystem: Boolean(data.overridesSystem)
    });
  });
  pathSetsList.sort((a, b) => a.name.localeCompare(b.name));

  const generatedPayload = {
    generatedAt: new Date().toISOString(),
    generationTimeMs: Date.now() - startTime,
    targetUid: uid,
    scope: requestedScope,
    // Top-level direct arrays for frontend
    molecules: moleculesList,
    moleculesTotal: moleculesList.length,
    substructures: {
      total: subSnap.size,
      totalFamilies: substructureFamilies.length,
      families: substructureFamilies,
      moleculesInSubstructures: substructuresMoleculeIntersection.map(m => ({
        id: m.id,
        name: m.name,
        moleculeId: m.id,
        scope: m.scope
      })),
      moleculesIntersection: substructuresMoleculeIntersection,
      substructureMap: simpleSubstructureMap,
      masterMap: substructureMasterMap
    },
    reactionPatterns: {
      total: rxnSnap.size,
      byPrefix: rxnPatternsByName,
      byName: rxnPatternsByName,
      bySubstructure: flattenedRxnBySubstructure,
      rawBySubstructure: rxnPatternsBySubstructure
    },
    pathways: {
      total: pathSnap.size,
      totalClusters: pathwayClusters.length,
      clusters: pathwayClusters,
      groups: pathwayGroups
    },
    mechanismPathways: {
      total: pathSnap.size,
      totalGroups: pathwayGroups.length,
      groups: pathwayGroups,
      clusters: pathwayClusters
    },
    mechanismPathSets: {
      total: pathSetsList.length,
      pathSets: pathSetsList
    },
    mechanisms: {
      total: mechMetaSnap.size,
      totalTargets: mechanismClusters.length,
      clusters: mechanismClusters,
      groups: mechanismGroups
    }
  };

  // Cache to Firestore under users/{uid}/cached_lists/master_catalog_lists_{scope}
  const cacheDocId = requestedScope === 'system' ? 'master_catalog_lists' : `master_catalog_lists_${requestedScope}`;
  await firestore.collection(`users/${uid}/cached_lists`).doc(cacheDocId).set(generatedPayload);

  return generatedPayload;
}

/**
 * Setup Admin & Integrity REST Endpoints on Express App
 */
function setupAdminIntegrityRoutes(app, { firestore, authenticateUser, requireAdmin, tempMoleculeStore, sessionHousekeeping }) {
  // Helper to resolve target UID and requested scope ('system' | 'personal' | 'all')
  const resolveRequestedScope = (req) => {
    const raw = (
      req.body?.scope ||
      req.query?.scope ||
      req.headers?.['x-react-data-scope'] ||
      req.headers?.['x-react-view-scope'] ||
      'system'
    ).toLowerCase();
    if (raw === 'personal' || raw === 'user') return 'personal';
    if (raw === 'all' || raw === 'combined') return 'all';
    return 'system';
  };

  const resolveTargetUid = (req) => {
    const explicitTarget = req.body?.targetUid || req.query?.targetUid;
    if (explicitTarget && req.user?.isAdmin) {
      return explicitTarget;
    }
    const scope = resolveRequestedScope(req);
    const callerUid = req.user?.uid || SYSTEM_UID;
    if (scope === 'personal') {
      return getPersonalNamespaceUid(callerUid);
    }
    return SYSTEM_UID;
  };

  /**
   * POST /api/admin/integrity/audit
   * Audits specified database ('Substructures', 'Molecules', 'ReactionPatterns', 'BensonTables', or 'all')
   */
  app.post('/api/admin/integrity/audit', authenticateUser, requireAdmin, async (req, res) => {
    try {
      const targetUid = resolveTargetUid(req);
      const rawDb = req.body?.database || req.query?.database || 'Substructures';
      const database = String(rawDb).trim();

      if (database.toLowerCase() === 'all') {
        const resultsArray = await Promise.all(
          Object.keys(DATABASE_INDEX_MAP).map(k => auditDatabase(firestore, targetUid, k))
        );
        const resultsMap = {};
        for (const r of resultsArray) {
          resultsMap[r.database] = r;
        }
        return res.json({ success: true, targetUid, results: resultsMap });
      }

      const result = await auditDatabase(firestore, targetUid, database);
      return res.json({ 
        success: true, 
        targetUid, 
        result, 
        results: { [result.database]: result } 
      });
    } catch (err) {
      console.error('[POST /api/admin/integrity/audit Error]', err);
      return res.status(500).json({ error: err.message });
    }
  });

  /**
   * POST /api/admin/integrity/remediate
   * Executes remediation action (delete_record, rename_record, sync_to_classification, prune_ghost_key, auto_sync_safe)
   */
  app.post('/api/admin/integrity/remediate', authenticateUser, requireAdmin, async (req, res) => {
    try {
      const targetUid = resolveTargetUid(req);
      const { action, database, ...params } = req.body || {};

      if (!action) {
        return res.status(400).json({ error: 'Missing remediation action' });
      }

      if (action === 'auto_sync_safe') {
        const result = await autoSyncSafe(firestore, targetUid, database || 'Substructures');
        return res.json({ success: true, targetUid, result });
      }

      if (action === 'purge_expired_temp_sessions' || action === 'purge_all_temp_sessions') {
        const forceAll = action === 'purge_all_temp_sessions';
        if (sessionHousekeeping) {
          const report = await sessionHousekeeping.runHousekeepingSweep({
            reason: action,
            forceAllTemp: forceAll
          });
          return res.json({
            success: true,
            targetUid,
            result: {
              ...report,
              message: `Swept ${report.tempSessions?.sweptSessions ?? 0} temp session(s) (${report.tempSessions?.deletedMolecules ?? 0} molecule(s)) and ${report.tmpOrphans?.purgedCount ?? 0} orphaned /tmp workspace(s).`
            }
          });
        }
        if (tempMoleculeStore) {
          const resSweep = await tempMoleculeStore.sweepExpiredTempSessions({ forceAll });
          return res.json({
            success: true,
            targetUid,
            result: {
              ...resSweep,
              message: `Swept ${resSweep.sweptSessions} temp session(s) (${resSweep.deletedMolecules} molecule(s)).`
            }
          });
        }
        return res.status(500).json({ error: 'Temporary molecule store is not initialized.' });
      }

      const result = await remediateIssue(firestore, targetUid, action, { ...params, dbKey: database });
      return res.json({ success: true, targetUid, result });
    } catch (err) {
      console.error('[POST /api/admin/integrity/remediate Error]', err);
      return res.status(500).json({ error: err.message });
    }
  });

  /**
   * POST /api/admin/substructures/migrate
   * Substitutes old Substructure ID with new Substructure ID across all dependent ReactionPatterns,
   * then optionally deletes the old Substructure record and prunes it from the index.
   */
  app.post('/api/admin/substructures/migrate', authenticateUser, requireAdmin, async (req, res) => {
    try {
      const targetUid = resolveTargetUid(req);
      const { oldId, newId, deleteOld = true } = req.body || {};

      if (!oldId || !newId) {
        return res.status(400).json({ error: 'Missing required parameters: oldId, newId' });
      }

      const oldIdNum = Number(oldId);
      const newIdNum = Number(newId);
      const oldIdStr = String(oldId).trim();
      const newIdStr = String(newId).trim();

      // 1. Verify target record exists
      const subCol = firestore.collection(`users/${targetUid}/databases/Substructures/records`);
      const targetSnap = await subCol.doc(newIdStr).get();
      if (!targetSnap.exists) {
        return res.status(404).json({ error: `Replacement substructure #${newId} not found in Substructures database` });
      }

      // 2. Query all ReactionPatterns
      const rxnCol = firestore.collection(`users/${targetUid}/databases/ReactionPatterns/records`);
      const rxnSnap = await rxnCol.get();
      const updatedPatterns = [];

      for (const doc of rxnSnap.docs) {
        const data = doc.data();
        let changed = false;

        // Check Reactants
        const reactants = Array.isArray(data.Reactants) ? [...data.Reactants] : [];
        const newReactants = reactants.map(r => {
          if (r === oldIdNum || r === oldIdStr || String(r) === oldIdStr) {
            changed = true;
            return typeof r === 'number' ? newIdNum : newIdStr;
          }
          return r;
        });

        // Check Products
        const products = Array.isArray(data.Products) ? [...data.Products] : [];
        const newProducts = products.map(p => {
          if (p === oldIdNum || p === oldIdStr || String(p) === oldIdStr) {
            changed = true;
            return typeof p === 'number' ? newIdNum : newIdStr;
          }
          return p;
        });

        // Check raw equation strings if present
        let equation = data.equation || data.Equation || '';
        if (equation && (equation.includes(oldIdStr) || equation.includes(String(oldIdNum)))) {
          changed = true;
          equation = equation.replace(new RegExp(`\\b${oldIdStr}\\b`, 'g'), newIdStr);
        }

        if (changed) {
          const updatePayload = {
            Reactants: newReactants,
            Products: newProducts,
            updatedAt: new Date().toISOString()
          };
          if (equation) {
            updatePayload.equation = equation;
            if (data.Equation) updatePayload.Equation = equation;
          }
          await doc.ref.set(updatePayload, { merge: true });
          updatedPatterns.push({
            id: Number(data.ID || data.keyId || doc.id),
            name: data.Name || data.key || doc.id
          });
        }
      }

      // 3. Delete old substructure if deleteOld is true
      if (deleteOld) {
        // Delete record document
        await subCol.doc(oldIdStr).delete();

        // Prune from classification index
        const classCol = firestore.collection(`users/${targetUid}/classifications/database/DB-Index-SubStructureIDs`);
        const classSnap = await classCol.get();
        for (const cDoc of classSnap.docs) {
          const cData = cDoc.data();
          const rawKeys = cData.Keys || cData.keys || [];
          const filteredKeys = rawKeys.filter(k => String(k.ID) !== oldIdStr && String(k.KeyWord) !== oldIdStr);
          if (filteredKeys.length !== rawKeys.length) {
            await cDoc.ref.set({ Keys: filteredKeys, keys: filteredKeys }, { merge: true });
          }
        }
      }

      return res.json({
        success: true,
        targetUid,
        oldId: oldIdNum,
        newId: newIdNum,
        updatedPatterns,
        countUpdated: updatedPatterns.length,
        deletedOld: Boolean(deleteOld)
      });
    } catch (err) {
      console.error('[POST /api/admin/substructures/migrate Error]', err);
      return res.status(500).json({ error: err.message });
    }
  });

  /**
   * POST /api/admin/lists/generate
   * Generates all structured hierarchical lists and caches to Firestore
   */
  app.post('/api/admin/lists/generate', authenticateUser, requireAdmin, async (req, res) => {
    try {
      const targetUid = resolveTargetUid(req);
      const scope = resolveRequestedScope(req);
      const payload = await generateCatalogLists(firestore, targetUid, { scope });
      return res.json({ success: true, targetUid, scope, lists: payload });
    } catch (err) {
      console.error('[POST /api/admin/lists/generate Error]', err);
      return res.status(500).json({ error: err.message });
    }
  });

  /**
   * GET /api/admin/lists/:listType
   * Retrieves cached lists (or generates if missing)
   */
  app.get('/api/admin/lists/:listType', authenticateUser, async (req, res) => {
    try {
      const targetUid = resolveTargetUid(req);
      const scope = resolveRequestedScope(req);
      const listType = req.params.listType;
      const cacheDocId = scope === 'system' ? 'master_catalog_lists' : `master_catalog_lists_${scope}`;

      const cacheDoc = await firestore.collection(`users/${targetUid}/cached_lists`).doc(cacheDocId).get();
      let payload = null;

      if (cacheDoc.exists) {
        payload = cacheDoc.data();
      } else {
        payload = await generateCatalogLists(firestore, targetUid, { scope });
      }

      if (listType === 'all') {
        return res.json({ success: true, scope, lists: payload });
      }

      if (payload[listType]) {
        return res.json({ success: true, scope, listType, data: payload[listType] });
      }

      return res.status(404).json({ error: `List type '${listType}' not found in catalog lists` });
    } catch (err) {
      console.error('[GET /api/admin/lists/:listType Error]', err);
      return res.status(500).json({ error: err.message });
    }
  });
}

module.exports = {
  DATABASE_INDEX_MAP,
  getSubstructureFamily,
  parsePathwayVersion,
  auditDatabase,
  remediateIssue,
  autoSyncSafe,
  generateCatalogLists,
  setupAdminIntegrityRoutes
};

