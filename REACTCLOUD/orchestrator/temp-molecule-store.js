/**
 * Session-Scoped Temporary Molecule Store for REACTCLOUD
 *
 * Isolates ephemeral molecules (e.g. uncataloged Mechanism Pathway step intermediates
 * like Tmp_OlefinDecomp_S1_PP2, or drawn Test Reaction Pattern targets like Tmp_Target)
 * inside each user's Personal namespace:
 *   users/{personalUid}/temp_sessions/{sessionId}
 *     ├── molecules/{id}          (IDs 9,000,000+)
 *     ├── searchkeys/Molecules    (session-only SearchKeys delta)
 *     └── meta/counter            (session ID allocator)
 *
 * Never writes to System databases, permanent Personal Molecules, or DB-Index-MoleculeIDs.
 */

const { sanitizeTempSessionId } = require('./scoped-db-resolver');

const DEFAULT_TEMP_TTL_MS = Number(process.env.TEMP_SESSION_TTL_MS || 24 * 60 * 60 * 1000); // 24 hours

/**
 * Sanitizes a pathway or molecule name token for safe use in chemdb & CHEMKIN identifiers.
 */
function sanitizeTempMoleculeName(rawName, fallback = 'Tmp_Target') {
  const clean = String(rawName || '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[^A-Za-z0-9_-]/g, '')
    .slice(0, 64);
  if (!clean) return fallback;
  return /^tmp_/i.test(clean) ? clean : `Tmp_${clean}`;
}

/**
 * Normalizes a list of SDF blocks into a single valid multi-molecule REACT SDF payload
 * matching REACTCLOUD/molprops/molread.c rules:
 *   - Line 1 (index 0): sequential numeric ID ("1", "2", ...)
 *   - Line 2 (index 1): program/type header ("  -REACTCLOUD-  Molecule")
 *   - Line 3 (index 2): molecule Name (exact temporary molecule name)
 *   - Single terminator per block ("M  END" ONLY, NO trailing "$$$$"):
 *     molread.c stops on the FIRST "M  END" OR "$$$$"; having both leaves "$$$$"
 *     unread in the FILE stream and breaks Molecule #2+!
 */
function buildBatchSdfPayload(molecules = []) {
  const chemdbBlocks = [];
  const normalized = [];

  molecules.forEach((mol, idx) => {
    const rawSdf = String(mol?.sdfContent || '').trim();
    if (!rawSdf) return;

    const cleanName = sanitizeTempMoleculeName(mol.name || mol.displayAlias || `Mol${idx + 1}`);
    const displayAlias = String(mol.displayAlias || mol.name || cleanName).trim();

    // Strip any trailing $$$$ markers (and trailing blank lines) so we never emit both M  END and $$$$
    const body = rawSdf.replace(/(?:\r?\n\s*\$\$\$\$\s*)+$/g, '').trimEnd();
    const lines = body.split(/\r?\n/);

    if (lines.length >= 3) {
      lines[0] = String(idx + 1);
      if (!lines[1] || !lines[1].trim()) {
        lines[1] = '  -REACTCLOUD-  Molecule';
      }
      lines[2] = cleanName;
    }

    let chemdbBlock = lines.join('\n').trimEnd();
    if (!/M\s+END\s*$/i.test(chemdbBlock)) {
      chemdbBlock += '\nM  END';
    }

    chemdbBlocks.push(chemdbBlock);
    normalized.push({
      name: cleanName,
      displayAlias,
      stepIndex: Number.isFinite(Number(mol.stepIndex)) ? Number(mol.stepIndex) : 0,
      // Retain standard V2000 + $$$$ for Ketcher 2D preview / permanent promotion
      sdfContent: `${chemdbBlock}\n$$$$`
    });
  });

  return {
    combinedSdf: chemdbBlocks.length > 0 ? `${chemdbBlocks.join('\n')}\n` : '',
    normalized
  };
}

function createTempMoleculeStore({ firestore, scopedResolver, ttlMs = DEFAULT_TEMP_TTL_MS }) {
  function getSessionRef(personalUid, rawSessionId) {
    const sessionId = sanitizeTempSessionId(rawSessionId);
    if (!personalUid || !sessionId) {
      const err = new Error('Valid personalUid and tempSessionId are required.');
      err.statusCode = 400;
      throw err;
    }
    return {
      sessionId,
      ref: firestore.doc(`users/${personalUid}/temp_sessions/${sessionId}`)
    };
  }

  async function ensureSession(personalUid, rawSessionId, { source = 'pathway_step', label = '' } = {}) {
    const { sessionId, ref } = getSessionRef(personalUid, rawSessionId);
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const expiresAtMs = nowMs + ttlMs;
    const expiresAtIso = new Date(expiresAtMs).toISOString();

    const snap = await ref.get();
    const existing = snap.exists ? (snap.data() || {}) : null;

    const payload = {
      sessionId,
      personalUid: String(personalUid),
      source: String(source || existing?.source || 'pathway_step'),
      label: String(label || existing?.label || '').slice(0, 120),
      createdAt: existing?.createdAt || nowIso,
      lastUsedAt: nowIso,
      expiresAt: new Date(expiresAtMs),
      expiresAtIso,
      expiresAtMs,
      moleculeCount: typeof existing?.moleculeCount === 'number' ? existing.moleculeCount : 0
    };

    await ref.set(payload, { merge: true });
    return payload;
  }

  async function touchSession(personalUid, rawSessionId) {
    const sessionId = sanitizeTempSessionId(rawSessionId);
    if (!personalUid || !sessionId) return null;
    const ref = firestore.doc(`users/${personalUid}/temp_sessions/${sessionId}`);
    const snap = await ref.get();
    if (!snap.exists) return null;

    const nowMs = Date.now();
    const expiresAtMs = nowMs + ttlMs;
    await ref.set({
      lastUsedAt: new Date(nowMs).toISOString(),
      expiresAt: new Date(expiresAtMs),
      expiresAtIso: new Date(expiresAtMs).toISOString(),
      expiresAtMs
    }, { merge: true });
    return { sessionId, expiresAtMs };
  }

  async function attachStagedMetadata(personalUid, rawSessionId, normalizedMolecules = []) {
    const { sessionId, ref } = getSessionRef(personalUid, rawSessionId);
    const molsCol = firestore.collection(`users/${personalUid}/temp_sessions/${sessionId}/molecules`);
    const snap = await molsCol.get();

    const byName = new Map();
    for (const m of normalizedMolecules) {
      byName.set(String(m.name || '').trim().toLowerCase(), m);
    }

    const nowIso = new Date().toISOString();
    let matchedCount = 0;

    for (const doc of snap.docs) {
      const d = doc.data() || {};
      const recName = String(d.Name || d.key || doc.id).trim();
      const meta = byName.get(recName.toLowerCase());
      if (meta) {
        matchedCount++;
        await doc.ref.set({
          displayAlias: meta.displayAlias,
          stepIndex: meta.stepIndex,
          sdfContent: meta.sdfContent,
          stagedAt: nowIso,
          isTemporary: true,
          tempSessionId: sessionId
        }, { merge: true });
      }
    }

    const nowMs = Date.now();
    const expiresAtMs = nowMs + ttlMs;
    await ref.set({
      moleculeCount: snap.docs.length,
      lastUsedAt: nowIso,
      expiresAt: new Date(expiresAtMs),
      expiresAtIso: new Date(expiresAtMs).toISOString(),
      expiresAtMs
    }, { merge: true });

    return {
      sessionId,
      totalInSession: snap.docs.length,
      matchedCount
    };
  }

  async function listSessionMolecules(personalUid, rawSessionId) {
    const { sessionId, ref } = getSessionRef(personalUid, rawSessionId);
    const [sessionSnap, molsSnap] = await Promise.all([
      ref.get(),
      firestore.collection(`users/${personalUid}/temp_sessions/${sessionId}/molecules`).get()
    ]);

    const molecules = [];
    molsSnap.forEach(doc => {
      const d = doc.data() || {};
      const name = String(d.Name || d.key || doc.id).trim();
      molecules.push({
        docId: doc.id,
        id: Number(d.ID ?? d.keyId ?? 0),
        name,
        displayAlias: String(d.displayAlias || name),
        stepIndex: Number.isFinite(Number(d.stepIndex)) ? Number(d.stepIndex) : 0,
        sdfContent: d.sdfContent || '',
        updatedAt: d.updatedAt || d.stagedAt || null,
        tempSessionId: sessionId
      });
    });

    molecules.sort((a, b) => (a.stepIndex - b.stepIndex) || a.name.localeCompare(b.name));

    return {
      sessionId,
      exists: sessionSnap.exists,
      session: sessionSnap.exists ? sessionSnap.data() : null,
      molecules
    };
  }

  async function deleteSingleTempMolecule(personalUid, rawSessionId, moleculeNameOrId) {
    const { sessionId, ref } = getSessionRef(personalUid, rawSessionId);
    const molsCol = firestore.collection(`users/${personalUid}/temp_sessions/${sessionId}/molecules`);
    const snap = await molsCol.get();

    const targetLower = String(moleculeNameOrId || '').trim().toLowerCase();
    const targetNum = Number(moleculeNameOrId);
    const idsToPrune = [];
    const namesToPrune = [];
    let deletedCount = 0;

    for (const doc of snap.docs) {
      const d = doc.data() || {};
      const name = String(d.Name || d.key || doc.id).trim();
      const id = Number(d.ID ?? d.keyId ?? NaN);
      const matches =
        doc.id.toLowerCase() === targetLower ||
        name.toLowerCase() === targetLower ||
        (!isNaN(targetNum) && !isNaN(id) && id === targetNum);
      if (matches) {
        await doc.ref.delete();
        deletedCount++;
        if (!isNaN(id) && id > 0) idsToPrune.push(id);
        if (name) namesToPrune.push(name);
      }
    }

    if (deletedCount > 0 && scopedResolver?.pruneSearchKeysDoc) {
      await scopedResolver.pruneSearchKeysDoc(personalUid, 'Molecules', {
        ids: idsToPrune,
        names: namesToPrune,
        docPathOverride: `users/${personalUid}/temp_sessions/${sessionId}/searchkeys/Molecules`
      });
    }

    const remaining = Math.max(0, snap.docs.length - deletedCount);
    const sessionSnap = await ref.get();
    if (sessionSnap.exists) {
      await ref.set({
        moleculeCount: remaining,
        lastUsedAt: new Date().toISOString()
      }, { merge: true });
    }

    return {
      sessionId,
      deletedCount,
      remainingCount: remaining,
      deletedNames: namesToPrune
    };
  }

  async function deleteSessionFromStep(personalUid, rawSessionId, fromStepIndex) {
    const { sessionId, ref } = getSessionRef(personalUid, rawSessionId);
    const threshold = Number(fromStepIndex);
    if (!Number.isFinite(threshold)) {
      return deleteSession(personalUid, sessionId);
    }

    const molsCol = firestore.collection(`users/${personalUid}/temp_sessions/${sessionId}/molecules`);
    const snap = await molsCol.get();

    const idsToPrune = [];
    const namesToPrune = [];
    let deletedCount = 0;

    for (const doc of snap.docs) {
      const d = doc.data() || {};
      const stepIdx = Number.isFinite(Number(d.stepIndex)) ? Number(d.stepIndex) : 0;
      if (stepIdx >= threshold) {
        const name = String(d.Name || d.key || doc.id).trim();
        const id = Number(d.ID ?? d.keyId ?? NaN);
        await doc.ref.delete();
        deletedCount++;
        if (!isNaN(id) && id > 0) idsToPrune.push(id);
        if (name) namesToPrune.push(name);
      }
    }

    if (deletedCount > 0 && scopedResolver?.pruneSearchKeysDoc) {
      await scopedResolver.pruneSearchKeysDoc(personalUid, 'Molecules', {
        ids: idsToPrune,
        names: namesToPrune,
        docPathOverride: `users/${personalUid}/temp_sessions/${sessionId}/searchkeys/Molecules`
      });
    }

    const remaining = Math.max(0, snap.docs.length - deletedCount);
    const sessionSnap = await ref.get();
    if (sessionSnap.exists) {
      await ref.set({
        moleculeCount: remaining,
        lastUsedAt: new Date().toISOString()
      }, { merge: true });
    }

    return {
      sessionId,
      fromStepIndex: threshold,
      deletedCount,
      remainingCount: remaining,
      deletedNames: namesToPrune
    };
  }

  async function deleteSession(personalUid, rawSessionId) {
    const { sessionId, ref } = getSessionRef(personalUid, rawSessionId);
    const basePath = `users/${personalUid}/temp_sessions/${sessionId}`;

    const subcollections = ['molecules', 'searchkeys', 'meta'];
    let deletedMolecules = 0;
    let deletedDocs = 0;

    for (const sub of subcollections) {
      const colSnap = await firestore.collection(`${basePath}/${sub}`).get();
      for (const doc of colSnap.docs) {
        await doc.ref.delete();
        deletedDocs++;
        if (sub === 'molecules') deletedMolecules++;
      }
    }

    const sessionSnap = await ref.get();
    if (sessionSnap.exists) {
      await ref.delete();
      deletedDocs++;
    }

    return {
      sessionId,
      personalUid,
      deleted: true,
      deletedMolecules,
      deletedDocs
    };
  }

  async function listTempSessions({ personalUid = null, nowMs = Date.now() } = {}) {
    const sessions = [];

    if (personalUid) {
      const snap = await firestore.collection(`users/${personalUid}/temp_sessions`).get();
      snap.forEach(doc => {
        const d = doc.data() || {};
        const expMs = Number(d.expiresAtMs || (d.expiresAtIso ? Date.parse(d.expiresAtIso) : 0) || 0);
        sessions.push({
          sessionId: d.sessionId || doc.id,
          personalUid: d.personalUid || personalUid,
          source: d.source || 'unknown',
          label: d.label || '',
          moleculeCount: Number(d.moleculeCount || 0),
          createdAt: d.createdAt || null,
          lastUsedAt: d.lastUsedAt || null,
          expiresAtIso: d.expiresAtIso || (expMs ? new Date(expMs).toISOString() : null),
          expiresAtMs: expMs,
          isExpired: expMs > 0 ? expMs <= nowMs : false
        });
      });
    } else if (typeof firestore.collectionGroup === 'function') {
      const snap = await firestore.collectionGroup('temp_sessions').get();
      snap.forEach(doc => {
        const d = doc.data() || {};
        // Derive personalUid from document path users/{uid}/temp_sessions/{sessionId} if missing
        let derivedUid = d.personalUid || '';
        const docPath = doc.ref?.path || '';
        if (!derivedUid && docPath) {
          const parts = docPath.split('/');
          if (parts.length >= 4 && parts[0] === 'users') {
            derivedUid = parts[1];
          }
        }
        const expMs = Number(d.expiresAtMs || (d.expiresAtIso ? Date.parse(d.expiresAtIso) : 0) || 0);
        sessions.push({
          sessionId: d.sessionId || doc.id,
          personalUid: derivedUid,
          source: d.source || 'unknown',
          label: d.label || '',
          moleculeCount: Number(d.moleculeCount || 0),
          createdAt: d.createdAt || null,
          lastUsedAt: d.lastUsedAt || null,
          expiresAtIso: d.expiresAtIso || (expMs ? new Date(expMs).toISOString() : null),
          expiresAtMs: expMs,
          isExpired: expMs > 0 ? expMs <= nowMs : false
        });
      });
    }

    sessions.sort((a, b) => String(b.lastUsedAt || '').localeCompare(String(a.lastUsedAt || '')));
    return sessions;
  }

  async function sweepExpiredTempSessions({ nowMs = Date.now(), forceAll = false, personalUid = null } = {}) {
    const sessions = await listTempSessions({ personalUid, nowMs });
    const targets = forceAll ? sessions : sessions.filter(s => s.isExpired);

    let sweptSessions = 0;
    let deletedMolecules = 0;
    const errors = [];

    for (const s of targets) {
      if (!s.personalUid || !s.sessionId) continue;
      try {
        const res = await deleteSession(s.personalUid, s.sessionId);
        sweptSessions++;
        deletedMolecules += res.deletedMolecules || 0;
      } catch (err) {
        errors.push({ sessionId: s.sessionId, personalUid: s.personalUid, error: err.message });
      }
    }

    return {
      scannedSessions: sessions.length,
      sweptSessions,
      deletedMolecules,
      remainingSessions: sessions.length - sweptSessions,
      errors
    };
  }

  return {
    DEFAULT_TEMP_TTL_MS,
    sanitizeTempMoleculeName,
    buildBatchSdfPayload,
    ensureSession,
    touchSession,
    attachStagedMetadata,
    listSessionMolecules,
    deleteSingleTempMolecule,
    deleteSessionFromStep,
    deleteSession,
    listTempSessions,
    sweepExpiredTempSessions
  };
}

module.exports = {
  DEFAULT_TEMP_TTL_MS,
  sanitizeTempMoleculeName,
  buildBatchSdfPayload,
  createTempMoleculeStore
};
