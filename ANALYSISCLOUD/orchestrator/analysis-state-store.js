/**
 * AnalysisSuite State Snapshot, Template & Project Lineage Store
 *
 * Persists versioned binary Reaction.exe save files (saves/<root>.<N>.save) in GCS
 * and structured project/template/version lineage metadata in Firestore, stamped
 * with `engineBuildId` for ABI safety.
 *
 * Firestore layout:
 *   users/{nsUid}/analysis_templates/{templateId}
 *   users/{nsUid}/analysis_definitions/{defId}
 *   users/{uid}/analysis_projects/{projectId}
 *   users/{uid}/analysis_projects/{projectId}/versions/{versionNum}
 */

const crypto = require('crypto');
const fs = require('fs');
const { DEFAULT_SYSTEM_UID, getPersonalNamespaceUid } = require('./analysis-db-store');

function sanitizeSlug(raw, fieldName = 'id') {
  const clean = String(raw || '').trim();
  if (!clean || !/^[A-Za-z0-9._-]{1,128}$/.test(clean) || clean === '.' || clean === '..') {
    const err = new Error(`Invalid ${fieldName}: '${clean}'`);
    err.statusCode = 400;
    throw err;
  }
  return clean;
}

function generateId(prefix = 'anl') {
  return `${prefix}_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;
}

function createAnalysisStateStore({
  firestore,
  storage,
  bucketName,
  systemUid = DEFAULT_SYSTEM_UID,
  engineBuildId = 'local-dev'
}) {
  if (!firestore) {
    throw new Error('createAnalysisStateStore requires a firestore instance');
  }

  async function uploadSaveBuffer(gcsPath, buffer) {
    if (!storage || !bucketName) {
      const err = new Error('GCS storage is required to store state snapshots');
      err.statusCode = 500;
      throw err;
    }
    await storage.bucket(bucketName).file(gcsPath).save(buffer, {
      resumable: false,
      contentType: 'application/octet-stream'
    });
  }

  async function downloadSaveBuffer(gcsPath) {
    if (!storage || !bucketName) {
      const err = new Error('GCS storage is required to download state snapshots');
      err.statusCode = 500;
      throw err;
    }
    const [buf] = await storage.bucket(bucketName).file(gcsPath).download();
    return Buffer.isBuffer(buf) ? buf : Buffer.from(buf);
  }

  async function deleteGcsObject(gcsPath) {
    if (!storage || !bucketName || !gcsPath) return;
    try {
      await storage.bucket(bucketName).file(gcsPath).delete({ ignoreNotFound: true });
    } catch (_) {
      // ignore missing blob
    }
  }

  // ---------------------------------------------------------------------------
  // Templates (v0 Base States: System + Personal)
  // ---------------------------------------------------------------------------
  async function publishTemplate({
    uid,
    isAdmin = false,
    scope = 'personal',
    templateId,
    name,
    description = '',
    saveRoot = 'test',
    saveVersion = 0,
    saveFilePath,
    saveBuffer,
    setupSteps = []
  }) {
    const cleanScope = String(scope || 'personal').trim().toLowerCase() === 'system' ? 'system' : 'personal';
    if (cleanScope === 'system' && !isAdmin) {
      const err = new Error('Forbidden: only Administrators can publish System base-state templates');
      err.statusCode = 403;
      throw err;
    }
    const nsUid = cleanScope === 'system' ? systemUid : getPersonalNamespaceUid(uid, systemUid);
    const cleanId = sanitizeSlug(templateId || generateId('tpl'), 'templateId');
    const cleanRoot = sanitizeSlug(saveRoot, 'saveRoot');
    const buf = saveBuffer
      ? Buffer.isBuffer(saveBuffer) ? saveBuffer : Buffer.from(saveBuffer)
      : fs.readFileSync(saveFilePath);

    const gcsSavePath = `users/${nsUid}/analysis-templates/${cleanId}/saves/${cleanRoot}.${saveVersion}.save`;
    await uploadSaveBuffer(gcsSavePath, buf);

    const nowIso = new Date().toISOString();
    const docData = {
      templateId: cleanId,
      name: String(name || cleanId).trim().slice(0, 200),
      description: String(description || '').slice(0, 1000),
      scope: cleanScope,
      ownerUid: nsUid,
      saveRoot: cleanRoot,
      saveVersion: Number(saveVersion),
      gcsSavePath,
      sizeBytes: buf.length,
      engineBuildId,
      setupSteps: Array.isArray(setupSteps) ? setupSteps : [],
      updatedAt: nowIso,
      updatedBy: String(uid)
    };

    await firestore
      .collection('users')
      .doc(nsUid)
      .collection('analysis_templates')
      .doc(cleanId)
      .set(docData);

    return { ...docData, engineCompatible: true };
  }

  async function listTemplates({ uid }) {
    const personalNs = getPersonalNamespaceUid(uid, systemUid);
    const [sysSnap, personalSnap] = await Promise.all([
      firestore.collection('users').doc(systemUid).collection('analysis_templates').get(),
      firestore.collection('users').doc(personalNs).collection('analysis_templates').get()
    ]);

    const items = [];
    const append = (snap, scopeLabel) => {
      snap.forEach((doc) => {
        const d = doc.data() || {};
        items.push({
          ...d,
          templateId: d.templateId || doc.id,
          scope: d.scope || scopeLabel,
          engineCompatible: d.engineBuildId === engineBuildId
        });
      });
    };
    append(sysSnap, 'system');
    append(personalSnap, 'personal');

    return items.sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
  }

  async function getTemplate({ uid, templateId, scope }) {
    const cleanId = sanitizeSlug(templateId, 'templateId');
    const personalNs = getPersonalNamespaceUid(uid, systemUid);
    const order =
      scope === 'system'
        ? [systemUid]
        : scope === 'personal'
        ? [personalNs]
        : [personalNs, systemUid];

    for (const ns of order) {
      const snap = await firestore
        .collection('users')
        .doc(ns)
        .collection('analysis_templates')
        .doc(cleanId)
        .get();
      if (snap.exists) {
        const d = snap.data() || {};
        return {
          ...d,
          templateId: d.templateId || snap.id,
          engineCompatible: d.engineBuildId === engineBuildId
        };
      }
    }
    return null;
  }

  async function deleteTemplate({ uid, isAdmin = false, templateId, scope = 'personal' }) {
    const cleanScope = String(scope || 'personal').trim().toLowerCase() === 'system' ? 'system' : 'personal';
    if (cleanScope === 'system' && !isAdmin) {
      const err = new Error('Forbidden: only Administrators can delete System base-state templates');
      err.statusCode = 403;
      throw err;
    }
    const nsUid = cleanScope === 'system' ? systemUid : getPersonalNamespaceUid(uid, systemUid);
    const cleanId = sanitizeSlug(templateId, 'templateId');
    const docRef = firestore
      .collection('users')
      .doc(nsUid)
      .collection('analysis_templates')
      .doc(cleanId);

    const snap = await docRef.get();
    if (!snap.exists) {
      const err = new Error(`Template '${cleanId}' (${cleanScope}) not found`);
      err.statusCode = 404;
      throw err;
    }

    const data = snap.data() || {};
    if (data.gcsSavePath) {
      await deleteGcsObject(data.gcsSavePath);
    }
    await docRef.delete();

    return {
      templateId: cleanId,
      scope: cleanScope,
      deleted: true
    };
  }

  // ---------------------------------------------------------------------------
  // Editable Setup / .prg Definitions (System + Personal Overlay)
  // ---------------------------------------------------------------------------
  async function saveDefinition({ uid, isAdmin = false, scope = 'personal', defId, category = 'prg', name, content, files = {} }) {
    const cleanScope = String(scope || 'personal').trim().toLowerCase() === 'system' ? 'system' : 'personal';
    if (cleanScope === 'system' && !isAdmin) {
      const err = new Error('Forbidden: only Administrators can edit System definitions');
      err.statusCode = 403;
      throw err;
    }
    const nsUid = cleanScope === 'system' ? systemUid : getPersonalNamespaceUid(uid, systemUid);
    const cleanId = sanitizeSlug(defId || generateId('def'), 'defId');
    const nowIso = new Date().toISOString();
    const docData = {
      defId: cleanId,
      category: String(category || 'prg').slice(0, 64),
      name: String(name || cleanId).slice(0, 200),
      scope: cleanScope,
      content: String(content || ''),
      files: files && typeof files === 'object' ? files : {},
      updatedAt: nowIso,
      updatedBy: String(uid)
    };
    await firestore
      .collection('users')
      .doc(nsUid)
      .collection('analysis_definitions')
      .doc(cleanId)
      .set(docData);
    return docData;
  }

  async function listDefinitions({ uid }) {
    const personalNs = getPersonalNamespaceUid(uid, systemUid);
    const [sysSnap, personalSnap] = await Promise.all([
      firestore.collection('users').doc(systemUid).collection('analysis_definitions').get(),
      firestore.collection('users').doc(personalNs).collection('analysis_definitions').get()
    ]);
    const byId = new Map();
    sysSnap.forEach((doc) => byId.set(doc.id, { ...doc.data(), defId: doc.id, scope: 'system' }));
    personalSnap.forEach((doc) => byId.set(doc.id, { ...doc.data(), defId: doc.id, scope: 'personal' }));
    return Array.from(byId.values()).sort((a, b) => a.name.localeCompare(b.name));
  }

  // ---------------------------------------------------------------------------
  // Analysis Projects & Versioned Save-State Chain (v0 -> v1 -> v2 ...)
  // ---------------------------------------------------------------------------
  async function createProject({
    uid,
    name,
    description = '',
    templateId = null,
    templateScope = null,
    saveRoot = 'project',
    dbScope = 'combined'
  }) {
    const cleanUid = String(uid || '').trim();
    if (!cleanUid) {
      const err = new Error('Authenticated user UID is required');
      err.statusCode = 401;
      throw err;
    }
    const projectId = generateId('proj');
    const nowIso = new Date().toISOString();
    let resolvedRoot = sanitizeSlug(saveRoot, 'saveRoot');
    let initialVersion = null;

    if (templateId) {
      const tpl = await getTemplate({ uid: cleanUid, templateId, scope: templateScope });
      if (!tpl) {
        const err = new Error(`Template '${templateId}' not found`);
        err.statusCode = 404;
        throw err;
      }
      if (!tpl.engineCompatible) {
        const err = new Error(
          `Template '${templateId}' was built with engineBuildId '${tpl.engineBuildId}', ` +
            `which does not match current engine '${engineBuildId}'. Rebuild the template first.`
        );
        err.statusCode = 409;
        throw err;
      }
      resolvedRoot = tpl.saveRoot || resolvedRoot;
      // Copy template save bytes into the project's own v0 snapshot so template edits never mutate the project
      const tplBuf = await downloadSaveBuffer(tpl.gcsSavePath);
      const projectV0Path = `users/${cleanUid}/analysis-projects/${projectId}/saves/${resolvedRoot}.0.save`;
      await uploadSaveBuffer(projectV0Path, tplBuf);

      initialVersion = {
        version: 0,
        parentVersion: null,
        mode: 'Initial',
        operationLabel: `Forked from template '${tpl.name}'`,
        prgScript: '',
        inputFiles: [],
        gcsSavePath: projectV0Path,
        sizeBytes: tplBuf.length,
        engineBuildId,
        pinned: true,
        jobId: null,
        exitCode: 0,
        durationMs: 0,
        createdAt: nowIso
      };
    }

    const projectDoc = {
      projectId,
      userId: cleanUid,
      name: String(name || projectId).trim().slice(0, 200),
      description: String(description || '').slice(0, 1000),
      saveRoot: resolvedRoot,
      templateId: templateId || null,
      latestVersion: initialVersion ? 0 : -1,
      engineBuildId,
      dbScope: String(dbScope || 'combined'),
      createdAt: nowIso,
      updatedAt: nowIso
    };

    const projRef = firestore.collection('users').doc(cleanUid).collection('analysis_projects').doc(projectId);
    await projRef.set(projectDoc);
    if (initialVersion) {
      await projRef.collection('versions').doc('0').set(initialVersion);
    }

    return {
      ...projectDoc,
      versions: initialVersion ? [initialVersion] : []
    };
  }

  async function listProjects({ uid }) {
    const snap = await firestore.collection('users').doc(uid).collection('analysis_projects').get();
    const list = [];
    snap.forEach((doc) => {
      const d = doc.data() || {};
      list.push({
        ...d,
        projectId: d.projectId || doc.id,
        engineCompatible: d.engineBuildId === engineBuildId
      });
    });
    return list.sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
  }

  async function getProject({ uid, projectId }) {
    const cleanId = sanitizeSlug(projectId, 'projectId');
    const projRef = firestore.collection('users').doc(uid).collection('analysis_projects').doc(cleanId);
    const snap = await projRef.get();
    if (!snap.exists) return null;
    const versionsSnap = await projRef.collection('versions').get();
    const versions = [];
    versionsSnap.forEach((vDoc) => {
      const vd = vDoc.data() || {};
      versions.push({
        ...vd,
        engineCompatible: vd.engineBuildId === engineBuildId
      });
    });
    versions.sort((a, b) => Number(a.version) - Number(b.version));
    const data = snap.data() || {};
    return {
      ...data,
      projectId: data.projectId || snap.id,
      engineCompatible: data.engineBuildId === engineBuildId,
      versions
    };
  }

  async function hydrateVersionToDisk({ uid, projectId, version, targetSavesDir }) {
    const project = await getProject({ uid, projectId });
    if (!project) {
      const err = new Error(`Project '${projectId}' not found`);
      err.statusCode = 404;
      throw err;
    }
    const verNum = version !== undefined && version !== null ? Number(version) : Number(project.latestVersion);
    const verDoc = project.versions.find((v) => Number(v.version) === verNum);
    if (!verDoc) {
      const err = new Error(`Version ${verNum} not found in project '${projectId}'`);
      err.statusCode = 404;
      throw err;
    }
    if (verDoc.engineBuildId && verDoc.engineBuildId !== engineBuildId) {
      const err = new Error(
        `ABI mismatch: version ${verNum} was created with engine '${verDoc.engineBuildId}', ` +
          `but current engine is '${engineBuildId}'.`
      );
      err.statusCode = 409;
      throw err;
    }

    fs.mkdirSync(targetSavesDir, { recursive: true });
    const buf = await downloadSaveBuffer(verDoc.gcsSavePath);
    const localPath = `${targetSavesDir}/${project.saveRoot}.${verNum}.save`;
    fs.writeFileSync(localPath, buf);
    return { project, versionDoc: verDoc, localPath, saveVersion: verNum };
  }

  async function commitVersion({
    uid,
    projectId,
    version,
    parentVersion,
    mode,
    operationLabel,
    prgScript,
    inputFiles = [],
    saveFilePath,
    saveBuffer,
    jobId,
    exitCode = 0,
    durationMs = 0,
    pinned = false
  }) {
    const cleanId = sanitizeSlug(projectId, 'projectId');
    const projRef = firestore.collection('users').doc(uid).collection('analysis_projects').doc(cleanId);
    const projSnap = await projRef.get();
    if (!projSnap.exists) {
      const err = new Error(`Project '${cleanId}' not found`);
      err.statusCode = 404;
      throw err;
    }
    const projData = projSnap.data() || {};
    const saveRoot = projData.saveRoot || 'project';
    const verNum = Number(version);
    const buf = saveBuffer
      ? Buffer.isBuffer(saveBuffer) ? saveBuffer : Buffer.from(saveBuffer)
      : fs.readFileSync(saveFilePath);

    const gcsSavePath = `users/${uid}/analysis-projects/${cleanId}/saves/${saveRoot}.${verNum}.save`;
    await uploadSaveBuffer(gcsSavePath, buf);

    const nowIso = new Date().toISOString();
    const versionDoc = {
      version: verNum,
      parentVersion: parentVersion !== undefined ? parentVersion : null,
      mode: String(mode || 'Operate'),
      operationLabel: String(operationLabel || `${mode} v${verNum}`).slice(0, 200),
      prgScript: String(prgScript || ''),
      inputFiles: Array.isArray(inputFiles) ? inputFiles : [],
      gcsSavePath,
      sizeBytes: buf.length,
      engineBuildId,
      pinned: Boolean(pinned || verNum === 0),
      jobId: jobId || null,
      exitCode: Number(exitCode),
      durationMs: Number(durationMs) || 0,
      createdAt: nowIso
    };

    // If continuing from an earlier baseVersion (rewinding), remove superseded versions > verNum
    // so latestVersion accurately reflects the newly committed linear save chain.
    const existingVersionsSnap = await projRef.collection('versions').get();
    const supersededVersions = [];
    const staleDeletes = [];
    existingVersionsSnap.forEach((vDoc) => {
      const vd = vDoc.data() || {};
      const existingNum = Number(vd.version !== undefined ? vd.version : vDoc.id);
      if (Number.isFinite(existingNum) && existingNum > verNum) {
        supersededVersions.push(existingNum);
        staleDeletes.push(
          Promise.all([
            deleteGcsObject(vd.gcsSavePath),
            projRef.collection('versions').doc(vDoc.id).delete()
          ])
        );
      }
    });
    if (staleDeletes.length > 0) {
      await Promise.all(staleDeletes);
    }

    await projRef.collection('versions').doc(String(verNum)).set(versionDoc);
    await projRef.set(
      {
        ...projData,
        latestVersion: verNum,
        engineBuildId,
        updatedAt: nowIso
      },
      { merge: true }
    );

    return {
      ...versionDoc,
      supersededVersions: supersededVersions.sort((a, b) => a - b)
    };
  }

  async function rollbackToVersion({ uid, projectId, version }) {
    const project = await getProject({ uid, projectId });
    if (!project) {
      const err = new Error(`Project '${projectId}' not found`);
      err.statusCode = 404;
      throw err;
    }
    const targetVer = Number(version);
    const targetDoc = project.versions.find((v) => Number(v.version) === targetVer);
    if (!Number.isFinite(targetVer) || !targetDoc) {
      const err = new Error(`Version ${version} not found in project '${project.projectId}'`);
      err.statusCode = 404;
      throw err;
    }

    const projRef = firestore
      .collection('users')
      .doc(uid)
      .collection('analysis_projects')
      .doc(project.projectId);

    const deletedVersions = [];
    for (const v of project.versions) {
      const vNum = Number(v.version);
      if (vNum > targetVer) {
        await deleteGcsObject(v.gcsSavePath);
        await projRef.collection('versions').doc(String(vNum)).delete();
        deletedVersions.push(vNum);
      }
    }

    const nowIso = new Date().toISOString();
    await projRef.set(
      {
        latestVersion: targetVer,
        updatedAt: nowIso
      },
      { merge: true }
    );

    return {
      projectId: project.projectId,
      activeVersion: targetVer,
      deletedVersions: deletedVersions.sort((a, b) => a - b)
    };
  }

  async function deleteProject({ uid, projectId }) {
    const project = await getProject({ uid, projectId });
    if (!project) {
      const err = new Error(`Project '${projectId}' not found`);
      err.statusCode = 404;
      throw err;
    }

    const projRef = firestore
      .collection('users')
      .doc(uid)
      .collection('analysis_projects')
      .doc(project.projectId);

    let deletedVersionsCount = 0;
    let deletedGcsCount = 0;
    for (const v of project.versions) {
      if (v.gcsSavePath) {
        await deleteGcsObject(v.gcsSavePath);
        deletedGcsCount++;
      }
      await projRef.collection('versions').doc(String(v.version)).delete();
      deletedVersionsCount++;
    }

    await projRef.delete();

    return {
      projectId: project.projectId,
      name: project.name,
      deletedVersionsCount,
      deletedGcsCount
    };
  }

  async function saveProjectMechanismSpeciesMeta({ uid, projectId, mechName, speciesMeta }) {
    const cleanId = sanitizeSlug(projectId, 'projectId');
    const cleanMech = String(mechName || '').trim();
    if (!cleanMech || !speciesMeta) return;
    const projRef = firestore
      .collection('users')
      .doc(uid)
      .collection('analysis_projects')
      .doc(cleanId);
    const snap = await projRef.get();
    if (!snap.exists) return;
    const existing = snap.data()?.mechanismSpeciesMeta || {};
    await projRef.set(
      {
        mechanismSpeciesMeta: {
          ...existing,
          [cleanMech]: speciesMeta
        }
      },
      { merge: true }
    );
  }

  async function setVersionPinned({ uid, projectId, version, pinned }) {
    const cleanId = sanitizeSlug(projectId, 'projectId');
    const verRef = firestore
      .collection('users')
      .doc(uid)
      .collection('analysis_projects')
      .doc(cleanId)
      .collection('versions')
      .doc(String(version));
    const snap = await verRef.get();
    if (!snap.exists) {
      const err = new Error(`Version ${version} not found`);
      err.statusCode = 404;
      throw err;
    }
    const updated = { ...snap.data(), pinned: Boolean(pinned) };
    await verRef.set(updated, { merge: true });
    return updated;
  }

  async function pruneStates({ uid, projectId }) {
    const project = await getProject({ uid, projectId });
    if (!project) {
      const err = new Error(`Project '${projectId}' not found`);
      err.statusCode = 404;
      throw err;
    }
    const latest = Number(project.latestVersion);
    const pruned = [];
    const kept = [];

    for (const v of project.versions) {
      const vNum = Number(v.version);
      if (vNum === 0 || vNum === latest || v.pinned) {
        kept.push(vNum);
        continue;
      }
      await deleteGcsObject(v.gcsSavePath);
      await firestore
        .collection('users')
        .doc(uid)
        .collection('analysis_projects')
        .doc(project.projectId)
        .collection('versions')
        .doc(String(vNum))
        .delete();
      pruned.push(vNum);
    }

    return { projectId: project.projectId, prunedVersions: pruned, keptVersions: kept };
  }

  return {
    publishTemplate,
    listTemplates,
    getTemplate,
    deleteTemplate,
    saveDefinition,
    listDefinitions,
    createProject,
    listProjects,
    getProject,
    hydrateVersionToDisk,
    commitVersion,
    saveProjectMechanismSpeciesMeta,
    rollbackToVersion,
    deleteProject,
    setVersionPinned,
    pruneStates,
    downloadSaveBuffer,
    uploadSaveBuffer
  };
}

module.exports = {
  sanitizeSlug,
  generateId,
  createAnalysisStateStore
};
