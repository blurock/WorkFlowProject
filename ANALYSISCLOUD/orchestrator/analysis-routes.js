/**
 * Express Router for AnalysisSuite Projects, Templates, Setup Pipeline,
 * .prg Execution, and "Transfer to AnalysisSuite" Hydration.
 *
 * Mounted at `/api/analysis`.
 */

const express = require('express');
const path = require('path');
const { generateId } = require('./analysis-state-store');
const { getPersonalNamespaceUid } = require('./namespace-utils');
const {
  TRANSFER_OBJECT_TYPES,
  translateForAnalysisSuite
} = require('./react-to-analysis-translator');
const {
  listNativeImportCatalog,
  loadBundledDataset,
  buildNativeImportPrg
} = require('./native-import-helper');
const {
  buildFindPathsInputs,
  parseProjectMechanismsOutput,
  parseMechanismInspectOutput,
  parseMechanismPathsOutput,
  parseCarbonCountsFromThmAndCorrs,
  enrichInspectedMoleculesWithSpeciesMeta
} = require('./mechanism-paths-helper');

const { sanitizeClientJobId } = require('./job-control');

function createAnalysisRouter({
  stateStore,
  runner,
  logWriter,
  jobControl = null,
  firestore = null,
  storage,
  bucketName,
  systemUid = 'UOqk0KtFtaXma5TGsi8Seh9RMbx1'
}) {
  const router = express.Router();

  function resolveJobId(req, prefix) {
    return sanitizeClientJobId(req.headers['x-client-job-id'] || req.body?.clientJobId) || generateId(prefix);
  }

  // ---------------------------------------------------------------------------
  // Active Job Control Endpoints (Status, Continue/Extend, Stop/Cancel)
  // ---------------------------------------------------------------------------
  router.get('/jobs/active', (req, res) => {
    if (!jobControl) return res.json({ ok: true, jobs: [] });
    return res.json({ ok: true, jobs: jobControl.listActiveJobs(req.user.uid, Boolean(req.user.isAdmin)) });
  });

  router.get('/jobs/:jobId/status', (req, res) => {
    if (!jobControl) return res.json({ ok: true, found: false, job: null });
    const out = jobControl.getStatus(req.params.jobId, req.user.uid, Boolean(req.user.isAdmin));
    if (!out.ok) return res.status(out.status || 400).json(out);
    return res.json(out);
  });

  router.post('/jobs/:jobId/extend', (req, res) => {
    if (!jobControl) return res.status(404).json({ ok: false, error: 'Job control unavailable' });
    const out = jobControl.extendJob(req.params.jobId, req.user.uid, Boolean(req.user.isAdmin), {
      untilComplete: Boolean(req.body?.untilComplete)
    });
    if (!out.ok) return res.status(out.status || 400).json(out);
    return res.json(out);
  });

  router.post('/jobs/:jobId/cancel', (req, res) => {
    if (!jobControl) return res.status(404).json({ ok: false, error: 'Job control unavailable' });
    const out = jobControl.cancelJob(req.params.jobId, req.user.uid, Boolean(req.user.isAdmin));
    if (!out.ok) return res.status(out.status || 400).json(out);
    return res.json(out);
  });

  async function resolveTextOrGcs(inlineText, gcsPath, uid, isAdmin) {
    if (inlineText !== undefined && inlineText !== null && String(inlineText).length > 0) {
      return String(inlineText);
    }
    if (!gcsPath) return '';
    if (!storage || !bucketName) {
      const err = new Error('GCS storage is not configured to download REACT artifacts');
      err.statusCode = 500;
      throw err;
    }
    const normalized = String(gcsPath)
      .replace(`gs://${bucketName}/`, '')
      .replace(/^\/+/, '');
    // Tenant boundary guard: non-admins may read their own users/{uid}/ prefix
    // OR shared read-only System mechanism catalog artifacts under users/{systemUid}/mechanisms/
    const isOwnPath = normalized.startsWith(`users/${uid}/`);
    const isSharedSystemMech = Boolean(systemUid) && normalized.startsWith(`users/${systemUid}/mechanisms/`);
    if (!isAdmin && !isOwnPath && !isSharedSystemMech) {
      const err = new Error(`Forbidden: cannot read GCS artifact outside users/${uid}/`);
      err.statusCode = 403;
      throw err;
    }
    const [buf] = await storage.bucket(bucketName).file(normalized).download();
    return buf.toString('utf8');
  }

  /**
   * Fallback lookup for workspaces transferred before speciesMeta caching:
   * locate the mechanism document in Firestore (personal -> system), read its
   * .corrs and .thm artifacts from GCS, and compute exact carbon counts via
   * CHEMKIN NASA-7 line-1 cols 25-44 format 4(2A1,I3).
   */
  async function resolveMechanismSpeciesMetaFromCatalog({ uid, isAdmin, mechName }) {
    if (!firestore || !storage || !bucketName || !mechName) return null;
    const cleanMech = String(mechName).trim();
    const namespaces = Array.from(new Set([uid, systemUid].filter(Boolean)));

    for (const nsUid of namespaces) {
      try {
        const colRef = firestore.collection('users').doc(nsUid).collection('mechanisms');
        let mechDoc = null;
        const directSnap = await colRef.doc(cleanMech).get();
        if (directSnap.exists) {
          mechDoc = directSnap.data();
        } else {
          const allSnap = await colRef.get();
          allSnap.forEach((d) => {
            if (mechDoc) return;
            const data = d.data() || {};
            const docMechName = String(data.mechName || d.id || '');
            const sanitized = docMechName.replace(/[^A-Za-z0-9._-]/g, '_');
            if (docMechName === cleanMech || sanitized === cleanMech) {
              mechDoc = data;
            }
          });
        }
        if (!mechDoc || !Array.isArray(mechDoc.files)) continue;

        const thmFile = mechDoc.files.find((f) => f.fileType === 'thm' || String(f.filename || '').endsWith('.thm'));
        const corrsFile = mechDoc.files.find(
          (f) => f.fileType === 'corrs' || String(f.filename || '').endsWith('.corrs')
        );
        if (!thmFile?.gcsPath) continue;

        const [thmText, corrsText] = await Promise.all([
          resolveTextOrGcs('', thmFile.gcsPath, uid, isAdmin),
          corrsFile?.gcsPath ? resolveTextOrGcs('', corrsFile.gcsPath, uid, isAdmin) : Promise.resolve('')
        ]);
        if (thmText) {
          return parseCarbonCountsFromThmAndCorrs(thmText, corrsText);
        }
      } catch (_) {
        // Ignore lookup errors and continue to next namespace
      }
    }
    return null;
  }

  // ---------------------------------------------------------------------------
  // Templates & Editable Definitions
  // ---------------------------------------------------------------------------
  router.get('/templates', async (req, res) => {
    try {
      const templates = await stateStore.listTemplates({ uid: req.user.uid });
      res.json({ ok: true, templates });
    } catch (err) {
      res.status(err.statusCode || 500).json({ ok: false, error: err.message });
    }
  });

  router.delete('/templates/:templateId', async (req, res) => {
    try {
      const scope = req.query.scope || req.body?.scope || 'personal';
      const result = await stateStore.deleteTemplate({
        uid: req.user.uid,
        isAdmin: Boolean(req.user.isAdmin),
        templateId: req.params.templateId,
        scope
      });
      res.json({ ok: true, ...result });
    } catch (err) {
      res.status(err.statusCode || 500).json({ ok: false, error: err.message });
    }
  });

  router.get('/definitions', async (req, res) => {
    try {
      const definitions = await stateStore.listDefinitions({ uid: req.user.uid });
      res.json({ ok: true, definitions });
    } catch (err) {
      res.status(err.statusCode || 500).json({ ok: false, error: err.message });
    }
  });

  router.post('/definitions', async (req, res) => {
    try {
      const def = await stateStore.saveDefinition({
        uid: req.user.uid,
        isAdmin: Boolean(req.user.isAdmin),
        scope: req.body?.scope || 'personal',
        defId: req.body?.defId,
        category: req.body?.category,
        name: req.body?.name,
        content: req.body?.content,
        files: req.body?.files
      });
      res.json({ ok: true, definition: def });
    } catch (err) {
      res.status(err.statusCode || 500).json({ ok: false, error: err.message });
    }
  });

  // ---------------------------------------------------------------------------
  // Setup Pipeline (StandardMechanismSetup broken into editable .prg steps)
  // ---------------------------------------------------------------------------
  router.get('/setup/default-steps', (_req, res) => {
    res.json({ ok: true, steps: runner.buildStandardMechanismSetupSteps() });
  });

  router.post('/setup/run', async (req, res) => {
    const uid = req.user.uid;
    const isAdmin = Boolean(req.user.isAdmin);
    const sessionId = req.body?.sessionId || 'default_session';
    const publishScope = String(req.body?.publishScope || 'personal').toLowerCase();
    const dbScope = String(req.body?.dbScope || (publishScope === 'system' ? 'system' : 'personal')).toLowerCase();
    const saveRoot = req.body?.saveRoot || 'test';
    const templateId = req.body?.templateId || 'standard-mechanism-v0';
    const templateName = req.body?.templateName || 'Standard Mechanism Base State';
    const description = req.body?.description || 'Initialized via AnalysisSuite Setup Pipeline';
    const publishTemplateFlag = req.body?.publishTemplate !== false;
    const steps =
      Array.isArray(req.body?.steps) && req.body.steps.length > 0
        ? req.body.steps
        : runner.buildStandardMechanismSetupSteps();

    if ((publishScope === 'system' || dbScope === 'system') && !isAdmin) {
      return res.status(403).json({
        ok: false,
        error: 'Forbidden: only Administrators can run setup against System scope'
      });
    }

    const jobId = resolveJobId(req, 'setup');
    const ws = runner.createWorkspace(uid, jobId);
    const startedAt = Date.now();
    const jobHandle = jobControl
      ? jobControl.registerJob({ jobId, uid, label: 'AnalysisSuite Setup Pipeline', isAdmin })
      : null;
    if (jobHandle) jobHandle.attachHttpDisconnect(res);

    try {
      const stepResults = [];
      const fullLogParts = [];
      let lastSavePath = null;
      let lastSaveVersion = 0;

      for (const step of steps) {
        if (jobHandle && jobHandle.isTerminated()) break;
        const result = await runner.runPrgInWorkspace({
          workspaceDir: ws,
          uid,
          dbScope,
          mode: step.mode || 'Operate',
          saveRoot,
          saveVersion: step.saveVersion !== undefined ? Number(step.saveVersion) : lastSaveVersion,
          prgScript: step.prgScript,
          files: step.files || {},
          jobHandle
        });

        fullLogParts.push(result.combinedLog);
        stepResults.push({
          stepId: step.stepId || step.name,
          name: step.name || step.stepId,
          mode: result.mode,
          inputVersion: result.inputVersion,
          outputVersion: result.outputVersion,
          exitCode: result.exitCode,
          durationMs: result.durationMs,
          saveProduced: Boolean(result.outputSavePath)
        });

        if (result.outputSavePath) {
          lastSavePath = result.outputSavePath;
          lastSaveVersion = result.outputVersion;
        }
        if (result.exitCode !== 0) {
          break;
        }
      }

      const allSucceeded = stepResults.every((s) => s.exitCode === 0) && Boolean(lastSavePath);
      let publishedTemplate = null;

      if (allSucceeded && publishTemplateFlag) {
        publishedTemplate = await stateStore.publishTemplate({
          uid,
          isAdmin,
          scope: publishScope,
          templateId,
          name: templateName,
          description,
          saveRoot,
          saveVersion: lastSaveVersion,
          saveFilePath: lastSavePath,
          setupSteps: steps.map((s) => ({ stepId: s.stepId, name: s.name, mode: s.mode }))
        });
      }

      const totalDurationMs = Date.now() - startedAt;
      const combinedLog = fullLogParts.join('\n\n');

      const logDoc = await logWriter.persistJobLog({
        uid,
        userEmail: req.user.email || null,
        sessionId,
        jobId,
        jobCategory: 'analysis_setup',
        accessMode: 'db-modifying',
        status: allSucceeded ? 'SUCCESS' : 'FAILED',
        exitCode: allSucceeded ? 0 : 1,
        durationMs: totalDurationMs,
        commandSummary: `Setup Pipeline (${steps.length} steps, root=${saveRoot})`,
        logText: combinedLog,
        taxonomyContext: {
          templateName,
          saveRoot,
          stepName: steps.length === 1 ? steps[0].name : 'full-setup'
        },
        inputFiles: steps.map((s, idx) => ({
          name: `${idx}_${s.stepId || 'step'}.prg`,
          content: s.prgScript || ''
        })),
        extraMetadata: { templateId: publishedTemplate?.templateId || templateId, publishScope }
      });

      res.status(allSucceeded ? 200 : 500).json({
        ok: allSucceeded,
        jobId,
        durationMs: totalDurationMs,
        steps: stepResults,
        template: publishedTemplate,
        logDoc,
        logTail: combinedLog.slice(-4000)
      });
    } catch (err) {
      res.status(err.statusCode || 500).json({ ok: false, jobId, error: err.message });
    } finally {
      if (jobHandle) jobHandle.finish();
      runner.cleanupWorkspace(ws);
    }
  });

  // ---------------------------------------------------------------------------
  // Analysis Projects & Versioned Save-State Chain (v0 -> v1 -> v2 ...)
  // ---------------------------------------------------------------------------
  router.get('/projects', async (req, res) => {
    try {
      const projects = await stateStore.listProjects({ uid: req.user.uid });
      res.json({ ok: true, projects });
    } catch (err) {
      res.status(err.statusCode || 500).json({ ok: false, error: err.message });
    }
  });

  router.post('/projects', async (req, res) => {
    try {
      const project = await stateStore.createProject({
        uid: req.user.uid,
        name: req.body?.name,
        description: req.body?.description,
        templateId: req.body?.templateId || null,
        templateScope: req.body?.templateScope || null,
        saveRoot: req.body?.saveRoot || 'project',
        dbScope: req.body?.dbScope || 'combined'
      });
      res.status(201).json({ ok: true, project });
    } catch (err) {
      res.status(err.statusCode || 500).json({ ok: false, error: err.message });
    }
  });

  router.get('/projects/:id', async (req, res) => {
    try {
      const project = await stateStore.getProject({ uid: req.user.uid, projectId: req.params.id });
      if (!project) {
        return res.status(404).json({ ok: false, error: `Project '${req.params.id}' not found` });
      }
      res.json({ ok: true, project });
    } catch (err) {
      res.status(err.statusCode || 500).json({ ok: false, error: err.message });
    }
  });

  router.delete('/projects/:id', async (req, res) => {
    try {
      const summary = await stateStore.deleteProject({
        uid: req.user.uid,
        projectId: req.params.id
      });
      res.json({ ok: true, ...summary });
    } catch (err) {
      res.status(err.statusCode || 500).json({ ok: false, error: err.message });
    }
  });

  router.post('/projects/:id/rollback', async (req, res) => {
    try {
      const targetVersion = Number(req.body?.version);
      if (!Number.isFinite(targetVersion)) {
        return res.status(400).json({ ok: false, error: 'A numeric version is required for rollback.' });
      }
      const summary = await stateStore.rollbackToVersion({
        uid: req.user.uid,
        projectId: req.params.id,
        version: targetVersion
      });
      res.json({ ok: true, ...summary });
    } catch (err) {
      res.status(err.statusCode || 500).json({ ok: false, error: err.message });
    }
  });

  router.post('/projects/:id/run', async (req, res) => {
    const uid = req.user.uid;
    const isAdmin = Boolean(req.user.isAdmin);
    const projectId = req.params.id;
    const sessionId = req.body?.sessionId || 'default_session';
    const mode = req.body?.mode || 'Operate';
    const prgScript = req.body?.prgScript || '';
    const files = req.body?.files || {};
    const operationLabel = req.body?.operationLabel || `${mode} step`;
    const baseVersion = req.body?.baseVersion;

    if (!prgScript.trim()) {
      return res.status(400).json({ ok: false, error: 'prgScript is required' });
    }

    const jobId = resolveJobId(req, 'run');
    const ws = runner.createWorkspace(uid, jobId);
    const jobHandle = jobControl
      ? jobControl.registerJob({ jobId, uid, label: operationLabel || 'AnalysisSuite Run', isAdmin })
      : null;
    if (jobHandle) jobHandle.attachHttpDisconnect(res);

    try {
      let project;
      let saveVersion;

      if (mode === 'Initial') {
        project = await stateStore.getProject({ uid, projectId });
        if (!project) {
          return res.status(404).json({ ok: false, error: `Project '${projectId}' not found` });
        }
        saveVersion = -1;
      } else {
        const hydrated = await stateStore.hydrateVersionToDisk({
          uid,
          projectId,
          version: baseVersion,
          targetSavesDir: path.join(ws, 'saves')
        });
        project = hydrated.project;
        saveVersion = hydrated.saveVersion;
      }

      const dbScope = req.body?.dbScope || project.dbScope || 'combined';
      if (dbScope === 'system' && !isAdmin) {
        return res.status(403).json({
          ok: false,
          error: 'Forbidden: only Administrators can execute against System write scope'
        });
      }

      const result = await runner.runPrgInWorkspace({
        workspaceDir: ws,
        uid,
        dbScope,
        mode,
        saveRoot: project.saveRoot,
        saveVersion,
        prgScript,
        files,
        jobHandle
      });

      let committedVersion = null;
      if (result.exitCode === 0 && result.outputSavePath && mode !== 'Experiment') {
        committedVersion = await stateStore.commitVersion({
          uid,
          projectId: project.projectId,
          version: result.outputVersion,
          parentVersion: mode === 'Initial' ? null : saveVersion,
          mode,
          operationLabel,
          prgScript: result.prgScript,
          inputFiles: Object.keys(files),
          saveFilePath: result.outputSavePath,
          jobId,
          exitCode: result.exitCode,
          durationMs: result.durationMs
        });
      }

      const logDoc = await logWriter.persistJobLog({
        uid,
        userEmail: req.user.email || null,
        sessionId,
        jobId,
        jobCategory: 'analysis_run_prg',
        accessMode: mode === 'Experiment' ? 'read-only' : 'db-modifying',
        status: result.exitCode === 0 ? 'SUCCESS' : 'FAILED',
        exitCode: result.exitCode,
        durationMs: result.durationMs,
        commandSummary: `Reaction.exe xxx ${mode} ${project.saveRoot} ${saveVersion}`,
        logText: result.combinedLog,
        taxonomyContext: {
          projectId: project.projectId,
          projectName: project.name,
          operationLabel,
          mode
        },
        inputFiles: [
          { name: 'run.prg', content: result.prgScript },
          ...Object.entries(files).map(([name, content]) => ({ name, content }))
        ],
        extraMetadata: {
          projectId: project.projectId,
          inputVersion: saveVersion,
          outputVersion: committedVersion?.version ?? null
        }
      });

      res.status(result.exitCode === 0 ? 200 : 500).json({
        ok: result.exitCode === 0,
        error: result.workspaceError || (result.exitCode !== 0 ? (result.terminationMessage || 'Reaction.exe exited with an error.') : undefined),
        workspaceError: result.workspaceError || null,
        jobId,
        exitCode: result.exitCode,
        durationMs: result.durationMs,
        version: committedVersion,
        logDoc,
        stdout: result.stdout,
        stderr: result.stderr,
        terminated: result.terminated || false,
        terminationReason: result.terminationReason || null,
        peakMemoryMB: result.peakMemoryMB || 0
      });
    } catch (err) {
      res.status(err.statusCode || 500).json({ ok: false, jobId, error: err.message });
    } finally {
      if (jobHandle) jobHandle.finish();
      runner.cleanupWorkspace(ws);
    }
  });

  router.post('/projects/:id/versions/:v/pin', async (req, res) => {
    try {
      const updated = await stateStore.setVersionPinned({
        uid: req.user.uid,
        projectId: req.params.id,
        version: Number(req.params.v),
        pinned: req.body?.pinned !== false
      });
      res.json({ ok: true, version: updated });
    } catch (err) {
      res.status(err.statusCode || 500).json({ ok: false, error: err.message });
    }
  });

  router.post('/projects/:id/prune-states', async (req, res) => {
    try {
      const summary = await stateStore.pruneStates({
        uid: req.user.uid,
        projectId: req.params.id
      });
      res.json({ ok: true, ...summary });
    } catch (err) {
      res.status(err.statusCode || 500).json({ ok: false, error: err.message });
    }
  });

  // ---------------------------------------------------------------------------
  // Transfer to AnalysisSuite (Preview + Guided Execution for All Object Types)
  // ---------------------------------------------------------------------------
  router.get('/transfer/types', (_req, res) => {
    res.json({ ok: true, objectTypes: TRANSFER_OBJECT_TYPES });
  });

  // ---------------------------------------------------------------------------
  // Native AnalysisSuite File Import (Class Presets, Bundled Sets like C1CO & barbieri, .prg Builder)
  // ---------------------------------------------------------------------------
  router.get('/native-import/catalog', (_req, res) => {
    try {
      const reactionBase = runner?.reactionBase || process.env.REACTION_BASE || path.resolve(__dirname, '../REACTION');
      const catalog = listNativeImportCatalog(reactionBase);
      res.json({ ok: true, ...catalog });
    } catch (err) {
      res.status(err.statusCode || 500).json({ ok: false, error: err.message });
    }
  });

  router.get('/native-import/bundle', (req, res) => {
    try {
      const reactionBase = runner?.reactionBase || process.env.REACTION_BASE || path.resolve(__dirname, '../REACTION');
      const category = String(req.query?.category || '').trim();
      const name = String(req.query?.name || '').trim();
      const bundle = loadBundledDataset(reactionBase, category, name);
      res.json({ ok: true, bundle });
    } catch (err) {
      res.status(err.statusCode || 500).json({ ok: false, error: err.message });
    }
  });

  router.post('/native-import/build-prg', (req, res) => {
    try {
      const prgScript = buildNativeImportPrg(req.body || {});
      res.json({ ok: true, prgScript });
    } catch (err) {
      res.status(err.statusCode || 500).json({ ok: false, error: err.message });
    }
  });

  router.post('/transfer/preview', async (req, res) => {
    try {
      const uid = req.user.uid;
      const isAdmin = Boolean(req.user.isAdmin);
      const body = req.body || {};

      let [sdfText, thmText, mechText, rxnText, corrsText] = await Promise.all([
        resolveTextOrGcs(body.sdfText, body.sdfGcsPath, uid, isAdmin),
        resolveTextOrGcs(body.thmText, body.thmGcsPath, uid, isAdmin),
        resolveTextOrGcs(body.mechText, body.mechGcsPath, uid, isAdmin),
        resolveTextOrGcs(body.rxnText, body.rxnGcsPath, uid, isAdmin),
        resolveTextOrGcs(body.corrsText, body.corrsGcsPath, uid, isAdmin)
      ]);

      // Option B auto-bundling: when transferring standalone `reactions` without an explicit
      // molecule SDF, automatically fetch referenced reactant/product molecules from REACT Firestore
      // so Reaction.exe loads them directly into the workspace .save Instances before ReadRxn.
      let translated = translateForAnalysisSuite({
        ...body,
        sdfText,
        thmText,
        mechText,
        rxnText,
        corrsText
      });

      if (
        translated.objectType === 'reactions' &&
        !String(sdfText || '').trim() &&
        Array.isArray(translated.report?.referencedSpecies) &&
        translated.report.referencedSpecies.length > 0
      ) {
        const bundledSdf = await fetchReactMoleculeSdfsForSpecies(translated.report.referencedSpecies, uid);
        if (bundledSdf) {
          sdfText = bundledSdf;
          translated = translateForAnalysisSuite({
            ...body,
            sdfText,
            thmText,
            mechText,
            rxnText,
            corrsText
          });
        }
      }

      res.json({
        ok: true,
        objectType: translated.objectType,
        rootName: translated.rootName,
        prgScript: translated.prgScript,
        fileNames: Object.keys(translated.files),
        files: body.includeFiles === false ? undefined : translated.files,
        report: translated.report
      });
    } catch (err) {
      res.status(err.statusCode || 500).json({ ok: false, error: err.message });
    }
  });

  /**
   * Builds an MDL V2000 SDF block from a REACT Firestore Molecules record
   * so standalone `reactions` transfers automatically bundle referenced species
   * into the workspace `.save` Instances (no external analysis_db required).
   */
  function buildSdfBlockFromReactRecord(name, recordId, raw) {
    if (raw?.sdfContent && typeof raw.sdfContent === 'string' && raw.sdfContent.includes('M  END')) {
      return raw.sdfContent.trimEnd() + '\n$$$$';
    }
    const molfile = raw?.Molfile || raw?.molfile || raw || {};
    const atoms = molfile.Atoms || raw?.atoms || [];
    const bonds = molfile.Bonds || raw?.bonds || [];
    if (!Array.isArray(atoms) || atoms.length === 0) return null;
    const atomicNumToSym = {
      1: 'H', 2: 'He', 6: 'C', 7: 'N', 8: 'O', 9: 'F',
      14: 'Si', 15: 'P', 16: 'S', 17: 'Cl', 35: 'Br', 53: 'I',
      221: 'Q', 320: 'R', 382: 'X'
    };
    const nAtoms = molfile.NAtoms || atoms.length;
    const nBonds = molfile.NBonds || bonds.length;
    const lines = [
      String(recordId || name),
      '  -REACTCloud-  Bundled',
      String(name),
      `${String(nAtoms).padStart(3, ' ')}${String(nBonds).padStart(3, ' ')}  0  0  0  0  0  0  0  0999 V2000`
    ];
    const rads = [];
    atoms.forEach((a, idx) => {
      const x = Number(a.X ?? a.x ?? 0).toFixed(4).padStart(10, ' ');
      const y = Number(a.Y ?? a.y ?? 0).toFixed(4).padStart(10, ' ');
      const z = Number(a.Z ?? a.z ?? 0).toFixed(4).padStart(10, ' ');
      const atNum = Number(a.AtomicNumber ?? a.atomicNumber ?? 6);
      const sym = String(a.symbol || atomicNumToSym[atNum] || 'C').padEnd(3, ' ');
      lines.push(`${x}${y}${z} ${sym} 0  0  0  0  0  0  0  0  0  0  0  0`);
      const r = a.Radical !== undefined ? Number(a.Radical) : (a.isRadical ? 2 : 0);
      if (r > 0) rads.push({ idx: idx + 1, rad: r });
    });
    bonds.forEach((b) => {
      const i = String(Number(b.I ?? b.i ?? 0) + 1).padStart(3, ' ');
      const j = String(Number(b.J ?? b.j ?? 0) + 1).padStart(3, ' ');
      const ord = String(Number(b.Order ?? b.order ?? 1)).padStart(3, ' ');
      lines.push(`${i}${j}${ord}  0  0  0  0`);
    });
    if (rads.length > 0) {
      let radLine = `M  RAD${String(rads.length).padStart(3, ' ')}`;
      rads.forEach((r) => {
        radLine += `${String(r.idx).padStart(4, ' ')}${String(r.rad).padStart(4, ' ')}`;
      });
      lines.push(radLine);
    }
    lines.push('M  END', '$$$$');
    return lines.join('\n');
  }

  async function fetchReactMoleculeSdfsForSpecies(speciesNames, uid) {
    if (!firestore || !Array.isArray(speciesNames) || speciesNames.length === 0) return '';
    const wanted = new Set(speciesNames.map((s) => String(s || '').trim()).filter(Boolean));
    if (wanted.size === 0) return '';

    const personalNs = getPersonalNamespaceUid(uid, systemUid);
    const namespaces = Array.from(new Set([personalNs, uid, systemUid].filter(Boolean)));
    const foundBlocks = new Map();

    for (const nsUid of namespaces) {
      if (foundBlocks.size >= wanted.size) break;
      try {
        const snap = await firestore.collection('users').doc(nsUid).collection('databases').doc('Molecules').collection('records').get();
        snap.forEach((doc) => {
          const d = doc.data() || {};
          const recName = String(d.Name || d.name || d.key || '').trim();
          if (recName && wanted.has(recName) && !foundBlocks.has(recName)) {
            const block = buildSdfBlockFromReactRecord(recName, d.ID || d.id || doc.id, d);
            if (block) foundBlocks.set(recName, block);
          }
        });
      } catch (_) {
        // ignore missing namespace
      }
    }

    return Array.from(foundBlocks.values()).join('\n');
  }

  router.post('/projects/:id/transfer-react', async (req, res) => {
    const uid = req.user.uid;
    const isAdmin = Boolean(req.user.isAdmin);
    const projectId = req.params.id;
    const body = req.body || {};
    const sessionId = body.sessionId || 'default_session';
    const mode = body.mode || 'Operate';
    const jobId = resolveJobId(req, 'xfer');
    const ws = runner.createWorkspace(uid, jobId);
    const jobHandle = jobControl
      ? jobControl.registerJob({ jobId, uid, label: `Transfer ${body.objectType || 'Object'}: ${body.rootName || ''}`.trim(), isAdmin })
      : null;
    if (jobHandle) jobHandle.attachHttpDisconnect(res);

    try {
      let [sdfText, thmText, mechText, rxnText, corrsText] = await Promise.all([
        resolveTextOrGcs(body.sdfText, body.sdfGcsPath, uid, isAdmin),
        resolveTextOrGcs(body.thmText, body.thmGcsPath, uid, isAdmin),
        resolveTextOrGcs(body.mechText, body.mechGcsPath, uid, isAdmin),
        resolveTextOrGcs(body.rxnText, body.rxnGcsPath, uid, isAdmin),
        resolveTextOrGcs(body.corrsText, body.corrsGcsPath, uid, isAdmin)
      ]);

      // Option B auto-bundling: when transferring standalone `reactions` without an explicit
      // molecule SDF, automatically fetch referenced reactant/product molecules from REACT Firestore
      // so Reaction.exe loads them directly into the workspace .save Instances before ReadRxn.
      let translated = translateForAnalysisSuite({
        ...body,
        sdfText,
        thmText,
        mechText,
        rxnText,
        corrsText
      });

      if (
        translated.objectType === 'reactions' &&
        !String(sdfText || '').trim() &&
        Array.isArray(translated.report?.referencedSpecies) &&
        translated.report.referencedSpecies.length > 0
      ) {
        const bundledSdf = await fetchReactMoleculeSdfsForSpecies(translated.report.referencedSpecies, uid);
        if (bundledSdf) {
          sdfText = bundledSdf;
          translated = translateForAnalysisSuite({
            ...body,
            sdfText,
            thmText,
            mechText,
            rxnText,
            corrsText
          });
        }
      }

      const hydrated = await stateStore.hydrateVersionToDisk({
        uid,
        projectId,
        version: body.baseVersion,
        targetSavesDir: path.join(ws, 'saves')
      });
      const project = hydrated.project;
      const saveVersion = hydrated.saveVersion;
      const dbScope = body.dbScope || project.dbScope || 'combined';

      if (dbScope === 'system' && !isAdmin) {
        return res.status(403).json({
          ok: false,
          error: 'Forbidden: only Administrators can transfer into System scope'
        });
      }

      const result = await runner.runPrgInWorkspace({
        workspaceDir: ws,
        uid,
        dbScope,
        mode,
        saveRoot: project.saveRoot,
        saveVersion,
        prgScript: body.prgScriptOverride || translated.prgScript,
        files: translated.files,
        jobHandle
      });

      let committedVersion = null;
      if (result.exitCode === 0 && result.outputSavePath && mode !== 'Experiment') {
        committedVersion = await stateStore.commitVersion({
          uid,
          projectId: project.projectId,
          version: result.outputVersion,
          parentVersion: saveVersion,
          mode,
          operationLabel: `Transfer ${translated.objectType}: ${translated.rootName}`,
          prgScript: result.prgScript,
          inputFiles: Object.keys(translated.files),
          saveFilePath: result.outputSavePath,
          jobId,
          exitCode: result.exitCode,
          durationMs: result.durationMs
        });
      }

      if (result.exitCode === 0 && thmText && typeof stateStore.saveProjectMechanismSpeciesMeta === 'function') {
        try {
          const speciesMeta = parseCarbonCountsFromThmAndCorrs(thmText, corrsText);
          await stateStore.saveProjectMechanismSpeciesMeta({
            uid,
            projectId: project.projectId,
            mechName: translated.rootName,
            speciesMeta
          });
        } catch (_) {
          // Non-fatal metadata enrichment cache error
        }
      }

      const logDoc = await logWriter.persistJobLog({
        uid,
        userEmail: req.user.email || null,
        sessionId,
        jobId,
        jobCategory: 'analysis_transfer_react',
        accessMode: mode === 'Experiment' ? 'read-only' : 'db-modifying',
        status: result.exitCode === 0 ? 'SUCCESS' : 'FAILED',
        exitCode: result.exitCode,
        durationMs: result.durationMs,
        commandSummary: `Transfer ${translated.objectType} (${translated.rootName}) -> ${project.name}`,
        logText: result.combinedLog,
        taxonomyContext: {
          objectType: translated.objectType,
          targetName: translated.rootName,
          projectName: project.name
        },
        inputFiles: Object.entries(translated.files).map(([name, content]) => ({ name, content })),
        extraMetadata: {
          projectId: project.projectId,
          objectType: translated.objectType,
          rootName: translated.rootName,
          translationReport: translated.report,
          outputVersion: committedVersion?.version ?? null
        }
      });

      res.status(result.exitCode === 0 ? 200 : 500).json({
        ok: result.exitCode === 0,
        error: result.workspaceError || (result.exitCode !== 0 ? (result.terminationMessage || 'Transfer execution failed.') : undefined),
        workspaceError: result.workspaceError || null,
        jobId,
        objectType: translated.objectType,
        rootName: translated.rootName,
        report: translated.report,
        exitCode: result.exitCode,
        durationMs: result.durationMs,
        version: committedVersion,
        logDoc,
        stdout: result.stdout,
        stderr: result.stderr,
        terminated: result.terminated || false,
        terminationReason: result.terminationReason || null,
        peakMemoryMB: result.peakMemoryMB || 0
      });
    } catch (err) {
      res.status(err.statusCode || 500).json({ ok: false, jobId, error: err.message });
    } finally {
      if (jobHandle) jobHandle.finish();
      runner.cleanupWorkspace(ws);
    }
  });

  // ---------------------------------------------------------------------------
  // Mechanism Graph Path & Cycle Analysis (Bipartite FindMechanismPaths)
  // ---------------------------------------------------------------------------
  router.get('/projects/:id/mechanisms', async (req, res) => {
    const uid = req.user.uid;
    const projectId = req.params.id;
    const baseVersion = req.query.version !== undefined ? Number(req.query.version) : undefined;
    const jobId = generateId('mlist');
    const ws = runner.createWorkspace(uid, jobId);

    try {
      const hydrated = await stateStore.hydrateVersionToDisk({
        uid,
        projectId,
        version: Number.isFinite(baseVersion) ? baseVersion : undefined,
        targetSavesDir: path.join(ws, 'saves')
      });
      const project = hydrated.project;
      const inputs = buildFindPathsInputs({ pathType: 'ListMechanisms' });
      const result = await runner.runPrgInWorkspace({
        workspaceDir: ws,
        uid,
        dbScope: project.dbScope || 'combined',
        mode: 'Experiment',
        saveRoot: project.saveRoot,
        saveVersion: hydrated.saveVersion,
        prgScript: inputs.prgScript,
        files: inputs.files
      });

      const mechanisms = parseProjectMechanismsOutput(result.stdout);
      res.status(result.exitCode === 0 ? 200 : 500).json({
        ok: result.exitCode === 0,
        projectId: project.projectId,
        version: hydrated.saveVersion,
        mechanisms,
        error: result.exitCode === 0 ? undefined : (result.stderr || 'Failed to enumerate project mechanisms (re-run Setup Pipeline to refresh template if FindMechanismPaths is missing)')
      });
    } catch (err) {
      res.status(err.statusCode || 500).json({ ok: false, error: err.message });
    } finally {
      runner.cleanupWorkspace(ws);
    }
  });

  router.get('/projects/:id/mechanisms/:mechName/inspect', async (req, res) => {
    const uid = req.user.uid;
    const projectId = req.params.id;
    const mechName = req.params.mechName;
    const baseVersion = req.query.version !== undefined ? Number(req.query.version) : undefined;
    const jobId = generateId('minsp');
    const ws = runner.createWorkspace(uid, jobId);

    try {
      const hydrated = await stateStore.hydrateVersionToDisk({
        uid,
        projectId,
        version: Number.isFinite(baseVersion) ? baseVersion : undefined,
        targetSavesDir: path.join(ws, 'saves')
      });
      const project = hydrated.project;
      const inputs = buildFindPathsInputs({
        mechanismName: mechName,
        pathType: 'Inspect',
        includeReverse: true
      });
      const result = await runner.runPrgInWorkspace({
        workspaceDir: ws,
        uid,
        dbScope: project.dbScope || 'combined',
        mode: 'Experiment',
        saveRoot: project.saveRoot,
        saveVersion: hydrated.saveVersion,
        prgScript: inputs.prgScript,
        files: inputs.files
      });

      const inspected = parseMechanismInspectOutput(result.stdout);
      if (result.exitCode === 0) {
        let speciesMeta = project.mechanismSpeciesMeta?.[mechName] || null;
        if (!speciesMeta) {
          speciesMeta = await resolveMechanismSpeciesMetaFromCatalog({
            uid,
            isAdmin: Boolean(req.user.isAdmin),
            mechName
          });
          if (speciesMeta && typeof stateStore.saveProjectMechanismSpeciesMeta === 'function') {
            stateStore
              .saveProjectMechanismSpeciesMeta({
                uid,
                projectId: project.projectId,
                mechName,
                speciesMeta
              })
              .catch(() => {});
          }
        }
        if (speciesMeta) {
          inspected.molecules = enrichInspectedMoleculesWithSpeciesMeta(inspected.molecules, speciesMeta);
        }
      }
      res.status(result.exitCode === 0 ? 200 : 500).json({
        ok: result.exitCode === 0,
        projectId: project.projectId,
        version: hydrated.saveVersion,
        ...inspected,
        error: result.exitCode === 0 ? undefined : (result.stderr || result.stdout || 'Failed to inspect mechanism')
      });
    } catch (err) {
      res.status(err.statusCode || 500).json({ ok: false, error: err.message });
    } finally {
      runner.cleanupWorkspace(ws);
    }
  });

  router.post('/projects/:id/mechanism-paths', async (req, res) => {
    const uid = req.user.uid;
    const isAdmin = Boolean(req.user.isAdmin);
    const projectId = req.params.id;
    const body = req.body || {};
    const sessionId = body.sessionId || 'default_session';
    const mechanismName = String(body.mechanismName || '').trim();
    const startType = body.startType === 'Reaction' ? 'Reaction' : 'Molecule';
    const startNode = String(body.startNode || '').trim();
    const pathType = String(body.pathType || 'ForwardPaths').trim();
    const maxIterations = body.maxIterations !== undefined ? Number(body.maxIterations) : 8;
    const maxPaths = body.maxPaths !== undefined ? Number(body.maxPaths) : 500;
    const maxSpeciesBranch = body.maxSpeciesBranch !== undefined ? Number(body.maxSpeciesBranch) : 10;
    const excludeSpecies = Array.isArray(body.excludeSpecies) ? body.excludeSpecies : [];
    const includeReverse = Boolean(body.includeReverse);
    const saveResults = Boolean(body.saveResults);
    const mode = saveResults ? (body.mode === 'Change' ? 'Change' : 'Operate') : 'Experiment';

    if (!mechanismName || !startNode) {
      return res.status(400).json({
        ok: false,
        error: 'Both mechanismName and startNode are required.'
      });
    }

    const jobId = resolveJobId(req, 'paths');
    const ws = runner.createWorkspace(uid, jobId);
    const jobHandle = jobControl
      ? jobControl.registerJob({ jobId, uid, label: `Find Mechanism Paths: ${mechanismName}`, isAdmin })
      : null;
    if (jobHandle) jobHandle.attachHttpDisconnect(res);

    try {
      const hydrated = await stateStore.hydrateVersionToDisk({
        uid,
        projectId,
        version: body.baseVersion,
        targetSavesDir: path.join(ws, 'saves')
      });
      const project = hydrated.project;
      const saveVersion = hydrated.saveVersion;
      const dbScope = body.dbScope || project.dbScope || 'combined';

      const inputs = buildFindPathsInputs({
        mechanismName,
        startType,
        startNode,
        pathType,
        maxIterations,
        maxPaths,
        maxSpeciesBranch,
        excludeSpecies,
        includeReverse
      });

      const result = await runner.runPrgInWorkspace({
        workspaceDir: ws,
        uid,
        dbScope,
        mode,
        saveRoot: project.saveRoot,
        saveVersion,
        prgScript: inputs.prgScript,
        files: inputs.files,
        jobHandle
      });

      const parsed = parseMechanismPathsOutput(result.stdout);

      let committedVersion = null;
      if (result.exitCode === 0 && result.outputSavePath && mode !== 'Experiment') {
        committedVersion = await stateStore.commitVersion({
          uid,
          projectId: project.projectId,
          version: result.outputVersion,
          parentVersion: saveVersion,
          mode,
          operationLabel: `FindPaths ${mechanismName}: ${startNode} (${pathType})`,
          prgScript: result.prgScript,
          inputFiles: Object.keys(inputs.files),
          saveFilePath: result.outputSavePath,
          jobId,
          exitCode: result.exitCode,
          durationMs: result.durationMs
        });
      }

      const logDoc = await logWriter.persistJobLog({
        uid,
        userEmail: req.user.email || null,
        sessionId,
        jobId,
        jobCategory: 'analysis_run_prg',
        accessMode: mode === 'Experiment' ? 'read-only' : 'db-modifying',
        status: result.exitCode === 0 ? 'SUCCESS' : 'FAILED',
        exitCode: result.exitCode,
        durationMs: result.durationMs,
        commandSummary: `FindMechanismPaths ${mechanismName} start=${startType}:${startNode} (${pathType}, maxBranch=${maxSpeciesBranch})`,
        logText: result.combinedLog,
        taxonomyContext: {
          projectName: project.name,
          operationLabel: `FindPaths_${mechanismName}_${startNode}`
        },
        inputFiles: Object.entries(inputs.files).map(([name, content]) => ({ name, content })),
        extraMetadata: {
          projectId: project.projectId,
          mechanismName,
          startType,
          startNode,
          pathType,
          maxIterations,
          maxPaths,
          maxSpeciesBranch,
          includeReverse,
          straightPathCount: parsed.straightPaths.length,
          cycleCount: parsed.cycles.length,
          endOfPathMoleculeCount: parsed.endOfPathMolecules.length,
          filteredEndOfPathMoleculeCount: parsed.filteredEndOfPathMolecules.length,
          highBranchSpeciesCount: parsed.highBranchSpecies.length,
          outputVersion: committedVersion?.version ?? null
        }
      });

      res.status(result.exitCode === 0 ? 200 : 500).json({
        ok: result.exitCode === 0,
        jobId,
        exitCode: result.exitCode,
        durationMs: result.durationMs,
        version: committedVersion,
        logDoc,
        ...parsed,
        stdout: result.stdout,
        stderr: result.stderr,
        terminated: result.terminated || false,
        terminationReason: result.terminationReason || null,
        peakMemoryMB: result.peakMemoryMB || 0
      });
    } catch (err) {
      res.status(err.statusCode || 500).json({ ok: false, jobId, error: err.message });
    } finally {
      if (jobHandle) jobHandle.finish();
      runner.cleanupWorkspace(ws);
    }
  });

  return router;
}

module.exports = { createAnalysisRouter };
