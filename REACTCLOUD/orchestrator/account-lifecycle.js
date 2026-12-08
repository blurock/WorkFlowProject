/**
 * Account Lifecycle, GDPR Compliance (Consent, Export, Erasure) &
 * Firebase Auth <-> Firestore <-> Cloud Storage Consistency Engine.
 *
 * Guarantees deterministic, safe cascade deletion and reconciliation while
 * strictly protecting shared System & Admin baseline namespaces.
 */

const LEGAL_VERSIONS = Object.freeze({
  privacyVersion: '2026-12-08',
  termsVersion: '2026-12-08'
});

const DEFAULT_PROTECTED_UIDS = Object.freeze([
  'UOqk0KtFtaXma5TGsi8Seh9RMbx1',
  'UOqk0KtFtaXma5TGsi8Seh9RMbx1_personal',
  'system',
  'user_default_local'
]);

function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

function createAccountLifecycle({
  admin,
  firestore,
  storage,
  bucketName,
  firebaseInitialized = true,
  systemUid = 'UOqk0KtFtaXma5TGsi8Seh9RMbx1',
  userProfileCache = null,
  userRateWindows = null,
  cancelUserJobs = null
}) {
  const protectedSet = new Set(DEFAULT_PROTECTED_UIDS);
  if (systemUid) {
    protectedSet.add(systemUid);
    protectedSet.add(`${systemUid}_personal`);
  }

  function isProtectedUid(uid) {
    const clean = String(uid || '').trim();
    return !clean || protectedSet.has(clean);
  }

  function getProtectedUids() {
    return Array.from(protectedSet);
  }

  /**
   * Lists all DocumentReferences under a collection, including phantom/subcollection-only
   * documents that `.get()` omits. Falls back gracefully on mock Firestore instances.
   */
  async function listCollectionDocRefs(collectionRef) {
    if (typeof collectionRef.listDocuments === 'function') {
      return await collectionRef.listDocuments();
    }
    const snap = await collectionRef.get();
    return (snap.docs || []).map(d => d.ref);
  }

  /**
   * Lists subcollections directly under a DocumentReference.
   */
  async function listSubcollections(docRef) {
    if (typeof docRef.listCollections === 'function') {
      return await docRef.listCollections();
    }
    return [];
  }

  /**
   * Recursively deletes a Firestore DocumentReference and all nested subcollections.
   * Uses native `firestore.recursiveDelete` when available; falls back to manual recursion.
   */
  async function recursiveDeleteDoc(docRef) {
    let deletedDocs = 0;

    async function countAndWalkDelete(ref) {
      const subcols = await listSubcollections(ref);
      for (const subcol of subcols) {
        const subDocRefs = await listCollectionDocRefs(subcol);
        for (const subDocRef of subDocRefs) {
          await countAndWalkDelete(subDocRef);
        }
      }
      await ref.delete().catch(() => {});
      deletedDocs += 1;
    }

    if (typeof firestore.recursiveDelete === 'function') {
      await firestore.recursiveDelete(docRef);
      return { usedNativeRecursiveDelete: true, deletedDocs: null };
    }
    await countAndWalkDelete(docRef);
    return { usedNativeRecursiveDelete: false, deletedDocs };
  }

  /**
   * Recursively reads a Firestore DocumentReference and all nested subcollections
   * for GDPR Article 15 / 20 data portability export.
   */
  async function exportDocumentTree(docRef, depth = 0, maxDepth = 5, maxDocsPerCol = 500) {
    const snap = await docRef.get().catch(() => null);
    const result = {
      exists: Boolean(snap && snap.exists),
      data: snap && snap.exists ? sanitizeExportData(snap.data()) : null,
      subcollections: {}
    };
    if (depth >= maxDepth) return result;

    const subcols = await listSubcollections(docRef);
    for (const subcol of subcols) {
      const subRefs = await listCollectionDocRefs(subcol);
      const colItems = {};
      const slice = subRefs.slice(0, maxDocsPerCol);
      for (const sRef of slice) {
        colItems[sRef.id] = await exportDocumentTree(sRef, depth + 1, maxDepth, maxDocsPerCol);
      }
      if (subRefs.length > maxDocsPerCol) {
        colItems._truncated = { totalCount: subRefs.length, exportedCount: maxDocsPerCol };
      }
      result.subcollections[subcol.id] = colItems;
    }
    return result;
  }

  function sanitizeExportData(obj) {
    if (obj === null || obj === undefined) return obj;
    if (Buffer.isBuffer(obj)) {
      return { _type: 'Buffer', byteLength: obj.length, base64Preview: obj.slice(0, 64).toString('base64') };
    }
    if (obj instanceof Uint8Array) {
      return { _type: 'Bytes', byteLength: obj.byteLength };
    }
    if (typeof obj.toDate === 'function') {
      try {
        return obj.toDate().toISOString();
      } catch (_) {
        return String(obj);
      }
    }
    if (Array.isArray(obj)) {
      return obj.map(sanitizeExportData);
    }
    if (typeof obj === 'object') {
      const out = {};
      for (const [k, v] of Object.entries(obj)) {
        out[k] = sanitizeExportData(v);
      }
      return out;
    }
    return obj;
  }

  /**
   * Lists top-level `users/<uid>/` prefixes currently present in Cloud Storage.
   */
  async function listStorageUserPrefixes() {
    if (!storage || !bucketName) return [];
    const bucket = storage.bucket(bucketName);
    try {
      const [files, , apiResponse] = await bucket.getFiles({
        prefix: 'users/',
        delimiter: '/',
        autoPaginate: false
      });
      const prefixes = new Set();
      if (apiResponse && Array.isArray(apiResponse.prefixes)) {
        for (const p of apiResponse.prefixes) {
          const match = /^users\/([^/]+)\/$/.exec(p);
          if (match) prefixes.add(match[1]);
        }
      }
      if (prefixes.size === 0 && Array.isArray(files) && files.length > 0) {
        for (const f of files) {
          const match = /^users\/([^/]+)\//.exec(f.name || '');
          if (match) prefixes.add(match[1]);
        }
      }
      return Array.from(prefixes);
    } catch (err) {
      console.warn(`[AccountLifecycle] listStorageUserPrefixes warning: ${err.message}`);
      return [];
    }
  }

  /**
   * Inspects GCS objects under `users/<uid>/` returning file count, total bytes, and sample paths.
   */
  async function inspectUserStoragePrefix(uid, maxSample = 10) {
    if (!storage || !bucketName) {
      return { fileCount: 0, totalBytes: 0, sampleFiles: [] };
    }
    const bucket = storage.bucket(bucketName);
    const prefix = `users/${uid}/`;
    try {
      const [files] = await bucket.getFiles({ prefix });
      let totalBytes = 0;
      const sampleFiles = [];
      for (const f of files || []) {
        const size = Number(f.metadata?.size || f.size || 0);
        totalBytes += size;
        if (sampleFiles.length < maxSample) {
          sampleFiles.push({
            path: f.name,
            sizeBytes: size,
            updated: f.metadata?.updated || null
          });
        }
      }
      return {
        fileCount: (files || []).length,
        totalBytes,
        totalMB: Math.round((totalBytes / (1024 * 1024)) * 100) / 100,
        sampleFiles
      };
    } catch (err) {
      console.warn(`[AccountLifecycle] inspectUserStoragePrefix(${uid}) warning: ${err.message}`);
      return { fileCount: 0, totalBytes: 0, totalMB: 0, sampleFiles: [], error: err.message };
    }
  }

  /**
   * Lists all Firebase Auth users (paginated up to maxUsers).
   */
  async function listAllAuthUsers(maxUsers = 2000) {
    if (!firebaseInitialized || !admin || typeof admin.auth !== 'function') return [];
    const auth = admin.auth();
    const users = [];
    let pageToken;
    try {
      do {
        const res = await auth.listUsers(Math.min(1000, maxUsers - users.length), pageToken);
        for (const u of res.users || []) {
          users.push(u);
        }
        pageToken = res.pageToken;
      } while (pageToken && users.length < maxUsers);
    } catch (err) {
      console.warn(`[AccountLifecycle] listAllAuthUsers warning: ${err.message}`);
    }
    return users;
  }

  /**
   * Dry-run preview of everything that will be removed for a given UID.
   */
  async function previewAccountDeletion(uid) {
    const cleanUid = String(uid || '').trim();
    if (!cleanUid) throw new Error('Missing UID');

    const protectedFlag = isProtectedUid(cleanUid);
    let authUser = null;
    if (firebaseInitialized && admin && typeof admin.auth === 'function') {
      try {
        const u = await admin.auth().getUser(cleanUid);
        authUser = {
          uid: u.uid,
          email: u.email || '',
          displayName: u.displayName || '',
          disabled: Boolean(u.disabled),
          providers: (u.providerData || []).map(p => p.providerId),
          createdAt: u.metadata?.creationTime || null,
          lastSignInAt: u.metadata?.lastSignInTime || null
        };
      } catch (err) {
        if (err?.code !== 'auth/user-not-found') {
          console.warn(`[AccountLifecycle] getUser(${cleanUid}) warning: ${err.message}`);
        }
      }
    }

    const userDocRef = firestore.collection('users').doc(cleanUid);
    const allocDocRef = firestore.collection('allocation_requests').doc(cleanUid);
    const [userSnap, subcols, allocSnap, storageInfo] = await Promise.all([
      userDocRef.get().catch(() => null),
      listSubcollections(userDocRef).catch(() => []),
      allocDocRef.get().catch(() => null),
      inspectUserStoragePrefix(cleanUid)
    ]);

    return {
      uid: cleanUid,
      isProtected: protectedFlag,
      protectedReason: protectedFlag
        ? 'Protected shared System or Admin baseline namespace — cannot be deleted.'
        : null,
      authExists: Boolean(authUser),
      authUser,
      firestoreProfileExists: Boolean(userSnap && userSnap.exists),
      firestoreSubcollections: subcols.map(c => c.id),
      firestoreIsPhantom: Boolean(!(userSnap && userSnap.exists) && subcols.length > 0),
      allocationRequestExists: Boolean(allocSnap && allocSnap.exists),
      storage: storageInfo
    };
  }

  /**
   * GDPR Article 15 & 20: Exports all personal data held for a user across Auth, Firestore, and GCS inventory.
   */
  async function exportUserData(uid, reqUser = {}) {
    const cleanUid = String(uid || '').trim();
    if (!cleanUid) throw new Error('Missing UID');

    const userDocRef = firestore.collection('users').doc(cleanUid);
    const allocDocRef = firestore.collection('allocation_requests').doc(cleanUid);

    const [firestoreTree, allocSnap, storageInfo] = await Promise.all([
      exportDocumentTree(userDocRef),
      allocDocRef.get().catch(() => null),
      inspectUserStoragePrefix(cleanUid, 500)
    ]);

    return {
      exportVersion: '1.0',
      exportedAt: new Date().toISOString(),
      gdprNotice: 'Generated under GDPR Articles 15 & 20 (Right of Access & Data Portability).',
      account: {
        uid: cleanUid,
        email: reqUser.email || firestoreTree.data?.email || '',
        displayName: reqUser.displayName || reqUser.name || firestoreTree.data?.displayName || '',
        emailVerified: Boolean(reqUser.emailVerified),
        providerId: reqUser.providerId || firestoreTree.data?.providerId || null
      },
      firestoreUserTree: firestoreTree,
      allocationRequest: allocSnap && allocSnap.exists ? sanitizeExportData(allocSnap.data()) : null,
      cloudStorageInventory: {
        bucket: bucketName || null,
        prefix: `users/${cleanUid}/`,
        fileCount: storageInfo.fileCount,
        totalBytes: storageInfo.totalBytes,
        totalMB: storageInfo.totalMB || 0,
        files: storageInfo.sampleFiles
      }
    };
  }

  /**
   * Deterministic 4-step cascade deletion of a user account and/or orphaned inconsistent data:
   *  1. Cancel active compute jobs & freeze/revoke Firebase Auth tokens (if Auth user exists & purgeAuth)
   *  2. Purge GCS prefix `users/<uid>/`
   *  3. Recursively delete Firestore `users/<uid>` (including phantom subcollections) & `allocation_requests/<uid>`
   *  4. Delete Firebase Auth record last (so any failure in steps 2-3 can be safely retried)
   */
  async function deleteAccountCascade({
    uid,
    actingUid = null,
    isSelfDelete = false,
    purgeAuth = true,
    purgeFirestore = true,
    purgeStorage = true
  }) {
    const cleanUid = String(uid || '').trim();
    if (!cleanUid) {
      const err = new Error('Missing target UID.');
      err.statusCode = 400;
      throw err;
    }

    if (isProtectedUid(cleanUid)) {
      const err = new Error(`Refusing to delete protected system namespace '${cleanUid}'.`);
      err.statusCode = 403;
      throw err;
    }

    if (!isSelfDelete && actingUid && cleanUid === actingUid) {
      const err = new Error('Administrators cannot delete their own active account from the Admin drawer.');
      err.statusCode = 400;
      throw err;
    }

    const summary = {
      uid: cleanUid,
      deletedAt: new Date().toISOString(),
      actingUid,
      isSelfDelete: Boolean(isSelfDelete),
      steps: {
        cancelledJobs: 0,
        authRevoked: false,
        storageFilesDeleted: 0,
        firestoreDeleted: false,
        allocationRequestDeleted: false,
        authDeleted: false
      },
      warnings: []
    };

    // Step 1: Stop active compute jobs & disable/revoke Auth tokens first
    if (typeof cancelUserJobs === 'function') {
      try {
        summary.steps.cancelledJobs = Number(await cancelUserJobs(cleanUid)) || 0;
      } catch (err) {
        summary.warnings.push(`cancelUserJobs warning: ${err.message}`);
      }
    }

    let authExists = false;
    if (purgeAuth && firebaseInitialized && admin && typeof admin.auth === 'function') {
      try {
        await admin.auth().getUser(cleanUid);
        authExists = true;
        await admin.auth().updateUser(cleanUid, { disabled: true }).catch(() => {});
        await admin.auth().revokeRefreshTokens(cleanUid).catch(() => {});
        summary.steps.authRevoked = true;
      } catch (err) {
        if (err?.code !== 'auth/user-not-found') {
          summary.warnings.push(`Auth pre-freeze warning: ${err.message}`);
        }
      }
    }

    // Step 2: Purge Cloud Storage prefix `users/<uid>/`
    if (purgeStorage && storage && bucketName) {
      try {
        const bucket = storage.bucket(bucketName);
        const prefix = `users/${cleanUid}/`;
        const [files] = await bucket.getFiles({ prefix });
        summary.steps.storageFilesDeleted = (files || []).length;
        if ((files || []).length > 0) {
          await bucket.deleteFiles({ prefix });
        }
      } catch (err) {
        summary.warnings.push(`Cloud Storage purge warning: ${err.message}`);
      }
    }

    // Step 3: Recursively delete Firestore `users/<uid>` and `allocation_requests/<uid>`
    if (purgeFirestore && firestore) {
      try {
        await recursiveDeleteDoc(firestore.collection('users').doc(cleanUid));
        summary.steps.firestoreDeleted = true;
      } catch (err) {
        summary.warnings.push(`Firestore recursiveDelete warning: ${err.message}`);
      }
      try {
        const allocRef = firestore.collection('allocation_requests').doc(cleanUid);
        const allocSnap = await allocRef.get().catch(() => null);
        if (allocSnap && allocSnap.exists) {
          await allocRef.delete();
          summary.steps.allocationRequestDeleted = true;
        }
      } catch (err) {
        summary.warnings.push(`allocation_requests delete warning: ${err.message}`);
      }
    }

    // Clear in-memory caches
    if (userProfileCache && typeof userProfileCache.delete === 'function') {
      userProfileCache.delete(cleanUid);
    }
    if (userRateWindows && typeof userRateWindows.delete === 'function') {
      userRateWindows.delete(cleanUid);
    }

    // Step 4: Delete Firebase Authentication user LAST
    if (purgeAuth && authExists && firebaseInitialized && admin && typeof admin.auth === 'function') {
      try {
        await admin.auth().deleteUser(cleanUid);
        summary.steps.authDeleted = true;
      } catch (err) {
        if (err?.code !== 'auth/user-not-found') {
          const authErr = new Error(`Firestore/Storage purged, but Firebase Auth deletion failed: ${err.message}`);
          authErr.statusCode = 500;
          throw authErr;
        }
      }
    }

    return summary;
  }

  /**
   * Audits consistency across Firebase Auth, Firestore (`users/*` including phantom subcollection docs,
   * plus `allocation_requests/*`), and Cloud Storage (`users/<uid>/`).
   * Also detects duplicate email addresses across multiple Firebase Auth UIDs.
   */
  async function auditIdentityConsistency() {
    const [authUsers, fsUserDocRefs, allocDocRefs, gcsUserUids] = await Promise.all([
      listAllAuthUsers(2000),
      listCollectionDocRefs(firestore.collection('users')).catch(() => []),
      listCollectionDocRefs(firestore.collection('allocation_requests')).catch(() => []),
      listStorageUserPrefixes()
    ]);

    const authByUid = new Map();
    const emailGroupsMap = new Map();
    for (const u of authUsers) {
      const info = {
        uid: u.uid,
        email: u.email || '',
        displayName: u.displayName || '',
        emailVerified: Boolean(u.emailVerified),
        disabled: Boolean(u.disabled),
        providers: (u.providerData || []).map(p => p.providerId),
        createdAt: u.metadata?.creationTime || null,
        lastSignInAt: u.metadata?.lastSignInTime || null,
        isProtected: isProtectedUid(u.uid)
      };
      authByUid.set(u.uid, info);
      const normEmail = normalizeEmail(u.email);
      if (normEmail) {
        if (!emailGroupsMap.has(normEmail)) emailGroupsMap.set(normEmail, []);
        emailGroupsMap.get(normEmail).push(info);
      }
    }

    const duplicateEmailGroups = [];
    for (const [email, accounts] of emailGroupsMap.entries()) {
      if (accounts.length > 1) {
        accounts.sort((a, b) => {
          if (a.isProtected !== b.isProtected) return a.isProtected ? -1 : 1;
          return new Date(b.lastSignInAt || 0).getTime() - new Date(a.lastSignInAt || 0).getTime();
        });
        duplicateEmailGroups.push({ email, count: accounts.length, accounts });
      }
    }

    const fsUidSet = new Set(fsUserDocRefs.map(r => r.id));
    const allocUidSet = new Set(allocDocRefs.map(r => r.id));
    const gcsUidSet = new Set(gcsUserUids);

    const allDiscoveredUids = new Set([
      ...authByUid.keys(),
      ...fsUidSet,
      ...allocUidSet,
      ...gcsUidSet
    ]);

    const protectedNamespaces = [];
    const inconsistentEntries = [];
    let inSyncCount = 0;

    // Inspect Firestore existence + subcollections for non-protected UIDs
    const candidateUids = Array.from(allDiscoveredUids);
    await Promise.all(candidateUids.map(async (uid) => {
      const hasAuth = authByUid.has(uid);
      const hasGcs = gcsUidSet.has(uid);
      const hasAlloc = allocUidSet.has(uid);

      if (isProtectedUid(uid)) {
        protectedNamespaces.push({
          uid,
          inAuth: hasAuth,
          inFirestore: fsUidSet.has(uid),
          inStorage: hasGcs,
          reason: uid.endsWith('_personal')
            ? 'Admin Personal Overlay Namespace'
            : (uid === systemUid ? 'Primary System Catalog & Admin UID' : 'Shared Reference Catalog Namespace')
        });
        return;
      }

      let fsProfileExists = false;
      let fsSubcollections = [];
      let fsEmail = '';
      if (fsUidSet.has(uid)) {
        const ref = firestore.collection('users').doc(uid);
        const [snap, subcols] = await Promise.all([
          ref.get().catch(() => null),
          listSubcollections(ref).catch(() => [])
        ]);
        fsProfileExists = Boolean(snap && snap.exists);
        fsSubcollections = subcols.map(c => c.id);
        fsEmail = snap && snap.exists ? (snap.data()?.email || '') : '';
      }
      const hasAnyFirestore = fsProfileExists || fsSubcollections.length > 0 || hasAlloc;

      if (hasAuth && fsProfileExists) {
        inSyncCount += 1;
        return;
      }

      let storageSummary = { fileCount: 0, totalBytes: 0, totalMB: 0 };
      if (hasGcs) {
        storageSummary = await inspectUserStoragePrefix(uid, 5);
      }

      let status = 'unknown';
      let recommendation = '';
      if (!hasAuth && hasAnyFirestore && hasGcs) {
        status = 'orphan_firestore_and_storage';
        recommendation = 'User missing from Firebase Auth. Purge orphaned Firestore & Cloud Storage data.';
      } else if (!hasAuth && hasAnyFirestore) {
        status = 'orphan_firestore_only';
        recommendation = 'User missing from Firebase Auth. Purge orphaned Firestore document/subcollections.';
      } else if (!hasAuth && hasGcs) {
        status = 'orphan_storage_only';
        recommendation = 'User missing from Firebase Auth & Firestore. Purge orphaned Cloud Storage folder.';
      } else if (hasAuth && !fsProfileExists) {
        status = 'auth_without_firestore';
        recommendation = 'User exists in Firebase Auth without a Firestore profile doc. Provision profile or delete unused Auth account.';
      }

      inconsistentEntries.push({
        uid,
        status,
        recommendation,
        inAuth: hasAuth,
        authUser: authByUid.get(uid) || null,
        email: authByUid.get(uid)?.email || fsEmail || '',
        firestoreProfileExists: fsProfileExists,
        firestoreSubcollections: fsSubcollections,
        firestoreIsPhantom: !fsProfileExists && fsSubcollections.length > 0,
        allocationRequestExists: hasAlloc,
        inStorage: hasGcs,
        storageFileCount: storageSummary.fileCount,
        storageTotalBytes: storageSummary.totalBytes,
        storageTotalMB: storageSummary.totalMB || 0
      });
    }));

    const severityOrder = {
      orphan_firestore_and_storage: 0,
      orphan_firestore_only: 1,
      orphan_storage_only: 2,
      auth_without_firestore: 3
    };
    inconsistentEntries.sort((a, b) => (severityOrder[a.status] ?? 9) - (severityOrder[b.status] ?? 9));

    return {
      auditedAt: new Date().toISOString(),
      totals: {
        authUsers: authUsers.length,
        firestoreNamespaces: fsUidSet.size,
        storageNamespaces: gcsUidSet.size,
        inSyncCount,
        inconsistentCount: inconsistentEntries.length,
        orphanCount: inconsistentEntries.filter(e => e.status.startsWith('orphan_')).length,
        authWithoutFirestoreCount: inconsistentEntries.filter(e => e.status === 'auth_without_firestore').length,
        duplicateEmailGroupCount: duplicateEmailGroups.length
      },
      duplicateEmailGroups,
      inconsistentEntries,
      protectedNamespaces
    };
  }

  /**
   * Provisions a minimal Firestore `users/{uid}` document from Firebase Auth metadata
   * for an `auth_without_firestore` user so both stores are back in sync.
   */
  async function provisionFirestoreProfileFromAuth(uid, actingUid = null) {
    const cleanUid = String(uid || '').trim();
    if (!cleanUid) throw new Error('Missing UID');
    if (!firebaseInitialized || !admin || typeof admin.auth !== 'function') {
      throw new Error('Firebase Auth Admin SDK unavailable.');
    }
    const authUser = await admin.auth().getUser(cleanUid);
    const claims = authUser.customClaims || {};
    const nowIso = new Date().toISOString();
    const docData = {
      uid: cleanUid,
      email: authUser.email || '',
      displayName: authUser.displayName || authUser.email || cleanUid,
      photoURL: authUser.photoURL || null,
      emailVerified: Boolean(authUser.emailVerified),
      providerId: (authUser.providerData && authUser.providerData[0]?.providerId) || 'firebase',
      role: claims.role || (claims.admin ? 'admin' : 'researcher'),
      tier: (claims.role === 'admin' || claims.admin) ? 'admin' : 'free',
      authorized: claims.authorized !== false && !claims.blocked && !authUser.disabled,
      blocked: Boolean(claims.blocked || authUser.disabled),
      createdAt: authUser.metadata?.creationTime || nowIso,
      lastLoginAt: authUser.metadata?.lastSignInTime || null,
      updatedAt: nowIso,
      updatedBy: actingUid || 'identity-sync'
    };
    await firestore.collection('users').doc(cleanUid).set(docData, { merge: true });
    if (userProfileCache) userProfileCache.delete(cleanUid);
    return docData;
  }

  return {
    LEGAL_VERSIONS,
    isProtectedUid,
    getProtectedUids,
    previewAccountDeletion,
    exportUserData,
    deleteAccountCascade,
    auditIdentityConsistency,
    provisionFirestoreProfileFromAuth
  };
}

module.exports = {
  LEGAL_VERSIONS,
  DEFAULT_PROTECTED_UIDS,
  createAccountLifecycle
};
