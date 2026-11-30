/**
 * Firebase (Firestore + GCS Overflow) Store for AnalysisSuite Databases
 *
 * Replaces legacy libgdbm (.dbf) files with a cloud-native, multi-tenant
 * System (read-only baseline) + Personal (user-writable overlay) database layer.
 *
 * Firestore layout:
 *   users/{namespaceUid}/analysis_db/{dbRoot}/items/{docId}
 *
 * Payloads <= 700 KB are stored inline as Firestore Bytes; payloads > 700 KB
 * overflow automatically to GCS under:
 *   users/{namespaceUid}/analysis-db-blobs/{dbRoot}/{docId}.bin
 */

const DEFAULT_SYSTEM_UID = process.env.REACT_SYSTEM_UID || 'UOqk0KtFtaXma5TGsi8Seh9RMbx1';
const DEFAULT_INLINE_THRESHOLD_BYTES = 700 * 1024; // 700 KB (safely below Firestore's 1 MiB doc limit)
const DEFAULT_CACHE_MAX_ENTRIES = 500;
const DEFAULT_CACHE_TTL_MS = 60 * 1000;

const KNOWN_DB_ROOTS = [
  'MoleculeDataBase',
  'SubstructureDataBase',
  'MoleculeClassDataBase',
  'ReactionDataBase',
  'RxnPatternsDataBase',
  'MechanismDataBase',
  'MechPatternsDataBase'
];

function normalizeScope(scope) {
  const s = String(scope || 'combined').trim().toLowerCase();
  if (s === 'personal' || s === 'system' || s === 'combined') {
    return s;
  }
  return 'combined';
}

function sanitizeDbRoot(dbRoot) {
  const raw = String(dbRoot || '').trim();
  if (!raw || !/^[A-Za-z0-9._-]{1,128}$/.test(raw) || raw === '.' || raw === '..') {
    const err = new Error(`Invalid dbRoot name: '${raw}'`);
    err.statusCode = 400;
    throw err;
  }
  return raw;
}

/**
 * Deterministic, collision-free, Firestore-safe document ID encoding.
 * Keeps readable keys like "hydrogen-peroxide" intact while escaping '/', '.',
 * '%', whitespace, or reserved '__' prefixes.
 */
function encodeDocId(key) {
  const raw = String(key || '');
  if (!raw) {
    const err = new Error('Database key must be non-empty');
    err.statusCode = 400;
    throw err;
  }
  let encoded = '';
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    const code = raw.charCodeAt(i);
    if (
      (code >= 48 && code <= 57) || // 0-9
      (code >= 65 && code <= 90) || // A-Z
      (code >= 97 && code <= 122) || // a-z
      ch === '-' || ch === '_'
    ) {
      encoded += ch;
    } else {
      encoded += '%' + code.toString(16).toUpperCase().padStart(2, '0');
    }
  }
  if (encoded.startsWith('__') && encoded.endsWith('__')) {
    encoded = 'k_' + encoded;
  }
  return encoded;
}

function getPersonalNamespaceUid(uid, systemUid = DEFAULT_SYSTEM_UID) {
  const clean = String(uid || '').trim();
  if (!clean) {
    const err = new Error('Authenticated user UID is required');
    err.statusCode = 401;
    throw err;
  }
  if (clean === systemUid) {
    return `${systemUid}_personal`;
  }
  return clean;
}

function toBuffer(rawPayload) {
  if (!rawPayload) return Buffer.alloc(0);
  if (Buffer.isBuffer(rawPayload)) return rawPayload;
  if (rawPayload instanceof Uint8Array) return Buffer.from(rawPayload);
  if (typeof rawPayload === 'string') return Buffer.from(rawPayload, 'base64');
  if (typeof rawPayload.toUint8Array === 'function') {
    return Buffer.from(rawPayload.toUint8Array());
  }
  return Buffer.from(rawPayload);
}

function createAnalysisDbStore({
  firestore,
  storage,
  bucketName,
  systemUid = DEFAULT_SYSTEM_UID,
  engineBuildId = 'unknown',
  inlineThresholdBytes = DEFAULT_INLINE_THRESHOLD_BYTES,
  cacheMaxEntries = DEFAULT_CACHE_MAX_ENTRIES,
  cacheTtlMs = DEFAULT_CACHE_TTL_MS
}) {
  if (!firestore) {
    throw new Error('createAnalysisDbStore requires a firestore instance');
  }

  // Simple LRU read cache: cacheKey -> { entry, expiresAt }
  const readCache = new Map();

  function makeCacheKey(nsUid, dbRoot, docId) {
    return `${nsUid}::${dbRoot}::${docId}`;
  }

  function cacheGet(nsUid, dbRoot, docId) {
    const k = makeCacheKey(nsUid, dbRoot, docId);
    const hit = readCache.get(k);
    if (!hit) return null;
    if (Date.now() > hit.expiresAt) {
      readCache.delete(k);
      return null;
    }
    // Refresh LRU order
    readCache.delete(k);
    readCache.set(k, hit);
    return hit.entry;
  }

  function cacheSet(nsUid, dbRoot, docId, entry) {
    if (cacheMaxEntries <= 0) return;
    const k = makeCacheKey(nsUid, dbRoot, docId);
    if (readCache.has(k)) {
      readCache.delete(k);
    } else if (readCache.size >= cacheMaxEntries) {
      const oldestKey = readCache.keys().next().value;
      if (oldestKey !== undefined) readCache.delete(oldestKey);
    }
    readCache.set(k, { entry, expiresAt: Date.now() + cacheTtlMs });
  }

  function cacheInvalidate(nsUid, dbRoot, docId) {
    readCache.delete(makeCacheKey(nsUid, dbRoot, docId));
  }

  function getItemDocRef(nsUid, dbRoot, docId) {
    return firestore
      .collection('users')
      .doc(nsUid)
      .collection('analysis_db')
      .doc(dbRoot)
      .collection('items')
      .doc(docId);
  }

  function getDbCollectionRef(nsUid, dbRoot) {
    return firestore
      .collection('users')
      .doc(nsUid)
      .collection('analysis_db')
      .doc(dbRoot)
      .collection('items');
  }

  function getOverflowGcsPath(nsUid, dbRoot, docId) {
    return `users/${nsUid}/analysis-db-blobs/${dbRoot}/${docId}.bin`;
  }

  async function uploadBlobToGcs(gcsPath, buffer) {
    if (!storage || !bucketName) {
      const err = new Error('GCS storage is not configured for large payload overflow');
      err.statusCode = 500;
      throw err;
    }
    const bucket = storage.bucket(bucketName);
    const file = bucket.file(gcsPath);
    await file.save(buffer, {
      resumable: false,
      contentType: 'application/octet-stream'
    });
  }

  async function downloadBlobFromGcs(gcsPath) {
    if (!storage || !bucketName) {
      const err = new Error('GCS storage is not configured to download overflow blob');
      err.statusCode = 500;
      throw err;
    }
    const bucket = storage.bucket(bucketName);
    const [contents] = await bucket.file(gcsPath).download();
    return Buffer.isBuffer(contents) ? contents : Buffer.from(contents);
  }

  async function deleteBlobFromGcs(gcsPath) {
    if (!storage || !bucketName || !gcsPath) return;
    try {
      await storage.bucket(bucketName).file(gcsPath).delete({ ignoreNotFound: true });
    } catch (err) {
      // Ignore missing blob cleanup errors
    }
  }

  function resolveWriteNamespace({ uid, isAdmin, scope }) {
    const normalized = normalizeScope(scope);
    if (normalized === 'system') {
      if (!isAdmin) {
        const err = new Error('Forbidden: only Administrators may write to system scope');
        err.statusCode = 403;
        throw err;
      }
      return { nsUid: systemUid, resolvedScope: 'system' };
    }
    return {
      nsUid: getPersonalNamespaceUid(uid, systemUid),
      resolvedScope: 'personal'
    };
  }

  function resolveReadNamespaces({ uid, scope }) {
    const normalized = normalizeScope(scope);
    if (normalized === 'system') {
      return [{ nsUid: systemUid, resolvedScope: 'system' }];
    }
    const personalNs = getPersonalNamespaceUid(uid, systemUid);
    if (normalized === 'personal') {
      return [{ nsUid: personalNs, resolvedScope: 'personal' }];
    }
    // combined: personal overlay first, then system baseline
    return [
      { nsUid: personalNs, resolvedScope: 'personal' },
      { nsUid: systemUid, resolvedScope: 'system' }
    ];
  }

  async function openDatabase({ uid, dbRoot, scope }) {
    const cleanRoot = sanitizeDbRoot(dbRoot);
    const normalized = normalizeScope(scope);
    // Validate UID
    getPersonalNamespaceUid(uid, systemUid);
    return {
      ok: true,
      dbRoot: cleanRoot,
      scope: normalized,
      engineBuildId
    };
  }

  async function storeElement({
    uid,
    isAdmin = false,
    scope = 'combined',
    dbRoot,
    key,
    dataType = 0,
    mode = 'replace',
    payloadBase64,
    payloadBuffer
  }) {
    const cleanRoot = sanitizeDbRoot(dbRoot);
    const cleanKey = String(key || '');
    const docId = encodeDocId(cleanKey);
    const { nsUid, resolvedScope } = resolveWriteNamespace({ uid, isAdmin, scope });

    const buf = payloadBuffer !== undefined
      ? toBuffer(payloadBuffer)
      : Buffer.from(String(payloadBase64 || ''), 'base64');

    const docRef = getItemDocRef(nsUid, cleanRoot, docId);
    const existingSnap = await docRef.get();
    const cleanMode = String(mode || 'replace').trim().toLowerCase();

    if (cleanMode === 'insert' && existingSnap.exists) {
      return {
        ok: false,
        alreadyExists: true,
        dbRoot: cleanRoot,
        key: cleanKey,
        scope: resolvedScope
      };
    }

    const previousGcsPath = existingSnap.exists ? existingSnap.data()?.gcsPath || null : null;
    const nowIso = new Date().toISOString();
    let storageType = 'inline';
    let inlinePayload = buf;
    let gcsPath = null;

    if (buf.length > inlineThresholdBytes) {
      storageType = 'gcs';
      inlinePayload = null;
      gcsPath = getOverflowGcsPath(nsUid, cleanRoot, docId);
      await uploadBlobToGcs(gcsPath, buf);
    }

    const docData = {
      key: cleanKey,
      dbRoot: cleanRoot,
      dataType: Number(dataType) || 0,
      storage: storageType,
      payload: inlinePayload,
      gcsPath,
      sizeBytes: buf.length,
      scope: resolvedScope,
      engineBuildId,
      updatedAt: nowIso,
      updatedBy: String(uid)
    };

    await docRef.set(docData);

    // Clean up obsolete GCS blob if the entry shrunk back to inline storage
    if (previousGcsPath && previousGcsPath !== gcsPath) {
      await deleteBlobFromGcs(previousGcsPath);
    }

    cacheInvalidate(nsUid, cleanRoot, docId);

    return {
      ok: true,
      dbRoot: cleanRoot,
      key: cleanKey,
      docId,
      scope: resolvedScope,
      storage: storageType,
      sizeBytes: buf.length,
      gcsPath
    };
  }

  async function fetchFromNamespace(nsUid, resolvedScope, cleanRoot, docId) {
    const cached = cacheGet(nsUid, cleanRoot, docId);
    if (cached) {
      return cached;
    }
    const snap = await getItemDocRef(nsUid, cleanRoot, docId).get();
    if (!snap.exists) {
      return null;
    }
    const data = snap.data() || {};
    let payloadBuffer;
    if (data.storage === 'gcs' && data.gcsPath) {
      payloadBuffer = await downloadBlobFromGcs(data.gcsPath);
    } else {
      payloadBuffer = toBuffer(data.payload);
    }
    const entry = {
      found: true,
      key: data.key || docId,
      dbRoot: cleanRoot,
      dataType: data.dataType || 0,
      scope: resolvedScope,
      storage: data.storage || 'inline',
      sizeBytes: payloadBuffer.length,
      engineBuildId: data.engineBuildId || null,
      updatedAt: data.updatedAt || null,
      payloadBuffer
    };
    cacheSet(nsUid, cleanRoot, docId, entry);
    return entry;
  }

  async function fetchElement({ uid, scope = 'combined', dbRoot, key }) {
    const cleanRoot = sanitizeDbRoot(dbRoot);
    const cleanKey = String(key || '');
    const docId = encodeDocId(cleanKey);
    const candidates = resolveReadNamespaces({ uid, scope });

    for (const { nsUid, resolvedScope } of candidates) {
      const hit = await fetchFromNamespace(nsUid, resolvedScope, cleanRoot, docId);
      if (hit) {
        return {
          ...hit,
          payloadBase64: hit.payloadBuffer.toString('base64')
        };
      }
    }
    return {
      found: false,
      dbRoot: cleanRoot,
      key: cleanKey
    };
  }

  async function elementExists({ uid, scope = 'combined', dbRoot, key }) {
    const cleanRoot = sanitizeDbRoot(dbRoot);
    const cleanKey = String(key || '');
    const docId = encodeDocId(cleanKey);
    const candidates = resolveReadNamespaces({ uid, scope });

    for (const { nsUid, resolvedScope } of candidates) {
      const cached = cacheGet(nsUid, cleanRoot, docId);
      if (cached) {
        return { exists: true, dbRoot: cleanRoot, key: cleanKey, scope: resolvedScope };
      }
      const snap = await getItemDocRef(nsUid, cleanRoot, docId).get();
      if (snap.exists) {
        return { exists: true, dbRoot: cleanRoot, key: cleanKey, scope: resolvedScope };
      }
    }
    return { exists: false, dbRoot: cleanRoot, key: cleanKey };
  }

  async function listItems({ uid, scope = 'combined', dbRoot }) {
    const cleanRoot = sanitizeDbRoot(dbRoot);
    const candidates = resolveReadNamespaces({ uid, scope });
    const mergedByKey = new Map();

    // Process from lowest priority (system) to highest (personal) so personal shadows system
    for (let i = candidates.length - 1; i >= 0; i--) {
      const { nsUid, resolvedScope } = candidates[i];
      const colRef = getDbCollectionRef(nsUid, cleanRoot);
      const queryRef = typeof colRef.select === 'function'
        ? colRef.select('key', 'dbRoot', 'dataType', 'storage', 'sizeBytes', 'engineBuildId', 'updatedAt', 'updatedBy')
        : colRef;
      const snap = await queryRef.get();
      snap.forEach((doc) => {
        const d = doc.data() || {};
        const itemKey = d.key || doc.id;
        mergedByKey.set(itemKey, {
          key: itemKey,
          docId: doc.id,
          dbRoot: cleanRoot,
          dataType: d.dataType || 0,
          storage: d.storage || 'inline',
          sizeBytes: d.sizeBytes || 0,
          scope: resolvedScope,
          engineBuildId: d.engineBuildId || null,
          updatedAt: d.updatedAt || null
        });
      });
    }

    return Array.from(mergedByKey.values()).sort((a, b) => a.key.localeCompare(b.key));
  }

  async function deleteItem({ uid, isAdmin = false, scope = 'personal', dbRoot, key }) {
    const cleanRoot = sanitizeDbRoot(dbRoot);
    const cleanKey = String(key || '');
    const docId = encodeDocId(cleanKey);
    const { nsUid, resolvedScope } = resolveWriteNamespace({ uid, isAdmin, scope });

    const docRef = getItemDocRef(nsUid, cleanRoot, docId);
    const snap = await docRef.get();
    if (!snap.exists) {
      return { deleted: false, dbRoot: cleanRoot, key: cleanKey, scope: resolvedScope };
    }
    const gcsPath = snap.data()?.gcsPath || null;
    await docRef.delete();
    if (gcsPath) {
      await deleteBlobFromGcs(gcsPath);
    }
    cacheInvalidate(nsUid, cleanRoot, docId);
    return { deleted: true, dbRoot: cleanRoot, key: cleanKey, scope: resolvedScope };
  }

  return {
    openDatabase,
    storeElement,
    fetchElement,
    elementExists,
    listItems,
    deleteItem,
    clearCache: () => readCache.clear()
  };
}

module.exports = {
  DEFAULT_SYSTEM_UID,
  DEFAULT_INLINE_THRESHOLD_BYTES,
  KNOWN_DB_ROOTS,
  normalizeScope,
  sanitizeDbRoot,
  encodeDocId,
  getPersonalNamespaceUid,
  createAnalysisDbStore
};
