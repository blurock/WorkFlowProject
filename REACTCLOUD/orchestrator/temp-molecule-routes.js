/**
 * Express Routes for Session-Scoped Temporary Molecules & Unified Broken-Session Housekeeping
 */

const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { buildBatchSdfPayload, sanitizeTempMoleculeName } = require('./temp-molecule-store');
const { sanitizeTempSessionId } = require('./scoped-db-resolver');

function buildStoreMoleculesCommands(rootName, outName) {
  return [
    'Mol', 'Parameters', 'RootMolName', 'Input', 'StandardMeta', 'Quit', 'Quit',
    'MetaAtoms', 'Read', 'Quit', 'Quit',
    'CreateOpenClose', 'Initialize', 'Quit',
    'Mol', 'Parameters', 'MolOutName', 'Input', outName, 'Quit',
    'RootMolName', 'Input', rootName, 'Quit',
    'MolDirectory', 'Input', '.', 'Quit', 'Quit',
    'Read', 'Molecules', 'SDF', 'Quit', 'Quit',
    'Calculations', 'Molecules', 'SemiEmpirical', 'Quit', 'Quit',
    'Output', 'Molecules', 'Print', 'Quit', 'Quit', 'Quit',
    'DbaseOps', 'Molecules', 'Current', 'Store', 'Quit', 'Quit', 'Quit',
    'Quit', 'Quit', 'Quit'
  ];
}

function normalizeSinglePermanentSdf(sdfContent, permanentName) {
  const cleanName = String(permanentName || '').trim();
  const body = String(sdfContent || '').trim().replace(/\n?\$\$\$\$\s*$/, '');
  const lines = body.split(/\r?\n/);
  if (lines.length >= 3) {
    if (!/^\s*\d+\s*$/.test(lines[0])) {
      lines[0] = '1';
    }
    if (!lines[1] || !lines[1].trim()) {
      lines[1] = '  -REACTCLOUD-  Molecule';
    }
    lines[2] = cleanName;
  }
  let block = lines.join('\n').trimEnd();
  if (!/M\s+END\s*$/i.test(block)) {
    block += '\nM  END';
  }
  return `${block}\n$$$$\n`;
}

function setupTempMoleculeRoutes(app, deps) {
  const {
    authenticateUser,
    requireAdmin,
    scopedResolver,
    resolveScopeContext,
    setActiveJobScope,
    getActiveJobScope,
    tempMoleculeStore,
    sessionHousekeeping,
    hydrateUserWorkspace,
    cleanupWorkspace,
    CHEMDB_BIN,
    REACTROOT,
    INTERNAL_IPC_SECRET,
    BUCKET_NAME
  } = deps;

  async function runChemdbStoreSdf({ uid, sessionId, sdfContent, rootName, activeScope }) {
    const jobId = `tmpstore_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const workspaceDir = path.join('/tmp', 'reactcloud', 'users', uid, jobId);
    const prevScope = getActiveJobScope(uid);

    if (!fs.existsSync(CHEMDB_BIN)) {
      throw new Error(`chemdb binary missing at ${CHEMDB_BIN}.`);
    }

    await hydrateUserWorkspace(uid, workspaceDir);
    const sdfPath = path.join(workspaceDir, `${rootName}.sdf`);
    fs.writeFileSync(sdfPath, sdfContent, 'utf8');

    const commands = buildStoreMoleculesCommands(rootName, `${rootName}_out`);
    const commandDir = path.join(REACTROOT, 'command');
    const staticFile = path.join(REACTROOT, 'data', 'stat-inf.dat');

    setActiveJobScope(uid, activeScope);

    try {
      return await new Promise((resolve, reject) => {
        let stdout = '';
        let stderr = '';
        const child = spawn(CHEMDB_BIN, [rootName, '0', commandDir, staticFile], {
          cwd: workspaceDir,
          env: {
            ...process.env,
            REACTROOT,
            CCROOT: REACTROOT,
            REACT_USER_ID: uid,
            REACT_USER_UID: uid,
            REACT_SESSION_ID: sessionId || 'default_session',
            REACT_IPC_SECRET: INTERNAL_IPC_SECRET,
            GCS_BUCKET: BUCKET_NAME
          }
        });

        child.on('error', reject);
        child.stdout.on('data', d => { stdout += d.toString(); });
        child.stderr.on('data', d => { stderr += d.toString(); });
        child.on('close', code => {
          resolve({ exitCode: code ?? 0, stdout, stderr });
        });

        child.stdin.write(`${commands.join('\n')}\n`);
        child.stdin.end();
      });
    } finally {
      // Always restore scope with tempWrite=false so subsequent jobs cannot accidentally write to temp
      setActiveJobScope(uid, {
        viewScope: prevScope?.viewScope || activeScope.viewScope || 'all',
        writeScope: prevScope?.writeScope || 'personal',
        isAdmin: Boolean(prevScope?.isAdmin ?? activeScope.isAdmin),
        tempSessionId: activeScope.tempSessionId || prevScope?.tempSessionId || null,
        tempWrite: false
      });
      cleanupWorkspace(workspaceDir);
    }
  }

  /**
   * POST /api/db/checkNamesExist
   * Fast batch existence check by molecule Name across Personal + System (+ optional tempSessionId).
   */
  app.post('/api/db/checkNamesExist', authenticateUser, async (req, res) => {
    try {
      const { dbName = 'Molecules', names = [] } = req.body || {};
      const ctx = resolveScopeContext(req);
      const result = await scopedResolver.checkNamesExist(ctx, { dbName, names });
      return res.json({ ok: true, ...result });
    } catch (err) {
      console.error('[CheckNamesExist Error]', err.message);
      return res.status(err.statusCode || 500).json({ ok: false, error: err.message });
    }
  });

  /**
   * POST /api/temp-molecules/stage
   * Batch-stages 1..N uncataloged molecules into users/{personalUid}/temp_sessions/{tempSessionId}
   * using a single chemdb storeMoleculesInDatabase invocation (never writes to permanent DB or System DB).
   */
  app.post('/api/temp-molecules/stage', authenticateUser, async (req, res) => {
    try {
      const ctx = resolveScopeContext(req);
      const tempSessionId = sanitizeTempSessionId(req.body?.tempSessionId || ctx.tempSessionId);
      if (!tempSessionId) {
        return res.status(400).json({ ok: false, error: 'Missing or invalid tempSessionId.' });
      }

      const molecules = Array.isArray(req.body?.molecules) ? req.body.molecules : [];
      if (molecules.length === 0) {
        return res.status(400).json({ ok: false, error: 'molecules array must contain at least one item.' });
      }

      const source = String(req.body?.source || 'pathway_step');
      const label = String(req.body?.label || '');
      const { combinedSdf, normalized } = buildBatchSdfPayload(molecules);
      if (!combinedSdf || normalized.length === 0) {
        return res.status(400).json({ ok: false, error: 'No valid SDF structures found in molecules payload.' });
      }

      // Opportunistic throttled background sweep for expired sessions (handles Cloud Run cold starts)
      if (sessionHousekeeping) {
        sessionHousekeeping.maybeTriggerBackgroundSweep('stage');
      }

      await tempMoleculeStore.ensureSession(ctx.personalUid, tempSessionId, { source, label });

      // Skip molecules already present in this temp session unless forceRestage=true
      const forceRestage = Boolean(req.body?.forceRestage);
      let toStage = normalized;
      if (!forceRestage) {
        const existingList = await tempMoleculeStore.listSessionMolecules(ctx.personalUid, tempSessionId);
        const existingNames = new Set(existingList.molecules.map(m => m.name.toLowerCase()));
        toStage = normalized.filter(m => !existingNames.has(m.name.toLowerCase()));
      }

      let execResult = { exitCode: 0, stdout: '', stderr: '' };
      if (toStage.length > 0) {
        const batchPayload = buildBatchSdfPayload(toStage);
        const rootName = `tmpbatch_${Date.now()}`;
        execResult = await runChemdbStoreSdf({
          uid: ctx.callerUid,
          sessionId: tempSessionId,
          sdfContent: batchPayload.combinedSdf,
          rootName,
          activeScope: {
            viewScope: ctx.viewScope,
            writeScope: 'personal',
            isAdmin: ctx.isAdmin,
            tempSessionId,
            tempWrite: true
          }
        });
        await tempMoleculeStore.attachStagedMetadata(ctx.personalUid, tempSessionId, batchPayload.normalized);
      } else {
        await tempMoleculeStore.touchSession(ctx.personalUid, tempSessionId);
      }

      const updated = await tempMoleculeStore.listSessionMolecules(ctx.personalUid, tempSessionId);
      console.log(
        `[TempMolecules Stage] uid=${ctx.personalUid} session=${tempSessionId} staged=${toStage.length} total=${updated.molecules.length} exitCode=${execResult.exitCode}`
      );

      return res.json({
        ok: execResult.exitCode === 0,
        tempSessionId,
        stagedCount: toStage.length,
        skippedCount: normalized.length - toStage.length,
        stagedNames: toStage.map(m => m.name),
        molecules: updated.molecules,
        exitCode: execResult.exitCode,
        error: execResult.exitCode !== 0 ? (execResult.stderr || 'chemdb exited with non-zero code') : undefined
      });
    } catch (err) {
      console.error('[TempMolecules Stage Error]', err.message);
      return res.status(err.statusCode || 500).json({ ok: false, error: err.message });
    }
  });

  /**
   * GET /api/temp-molecules/session/:sessionId
   */
  app.get('/api/temp-molecules/session/:sessionId', authenticateUser, async (req, res) => {
    try {
      const ctx = resolveScopeContext(req);
      const data = await tempMoleculeStore.listSessionMolecules(ctx.personalUid, req.params.sessionId);
      return res.json({ ok: true, ...data });
    } catch (err) {
      return res.status(err.statusCode || 500).json({ ok: false, error: err.message });
    }
  });

  /**
   * DELETE /api/temp-molecules/session/:sessionId (?fromStep=k optional)
   * + POST alias for sendBeacon / keepalive tab-close cleanup
   */
  const handleDeleteSession = async (req, res) => {
    try {
      const ctx = resolveScopeContext(req);
      const fromStep = req.query.fromStep ?? req.body?.fromStep;
      const result = (fromStep !== undefined && fromStep !== null && fromStep !== '')
        ? await tempMoleculeStore.deleteSessionFromStep(ctx.personalUid, req.params.sessionId, Number(fromStep))
        : await tempMoleculeStore.deleteSession(ctx.personalUid, req.params.sessionId);
      return res.json({ ok: true, ...result });
    } catch (err) {
      return res.status(err.statusCode || 500).json({ ok: false, error: err.message });
    }
  };
  app.delete('/api/temp-molecules/session/:sessionId', authenticateUser, handleDeleteSession);
  app.post('/api/temp-molecules/session/:sessionId/delete', authenticateUser, handleDeleteSession);

  /**
   * DELETE /api/temp-molecules/session/:sessionId/:moleculeName
   */
  app.delete('/api/temp-molecules/session/:sessionId/:moleculeName', authenticateUser, async (req, res) => {
    try {
      const ctx = resolveScopeContext(req);
      const result = await tempMoleculeStore.deleteSingleTempMolecule(
        ctx.personalUid,
        req.params.sessionId,
        req.params.moleculeName
      );
      return res.json({ ok: true, ...result });
    } catch (err) {
      return res.status(err.statusCode || 500).json({ ok: false, error: err.message });
    }
  });

  /**
   * POST /api/temp-molecules/promote
   * Promotes a temporary molecule into the permanent Personal (or System for Admin) Molecules database
   * under a permanent name, then removes it from the temp session.
   */
  app.post('/api/temp-molecules/promote', authenticateUser, async (req, res) => {
    try {
      const ctx = resolveScopeContext(req);
      const tempSessionId = sanitizeTempSessionId(req.body?.tempSessionId || ctx.tempSessionId);
      const tempName = String(req.body?.tempName || '').trim();
      const permanentName = String(req.body?.permanentName || '').trim();
      const targetScope = String(req.body?.targetScope || ctx.writeScope || 'personal').trim().toLowerCase();

      if (!permanentName) {
        return res.status(400).json({ ok: false, error: 'permanentName is required.' });
      }
      if (targetScope === 'system' && !ctx.isAdmin) {
        return res.status(403).json({ ok: false, error: 'Forbidden: only Administrators can promote directly to System.' });
      }

      let sdfContent = String(req.body?.sdfContent || '').trim();
      if (!sdfContent && tempSessionId && tempName) {
        const list = await tempMoleculeStore.listSessionMolecules(ctx.personalUid, tempSessionId);
        const found = list.molecules.find(
          m => m.name.toLowerCase() === tempName.toLowerCase() || m.displayAlias.toLowerCase() === tempName.toLowerCase()
        );
        if (found?.sdfContent) {
          sdfContent = found.sdfContent;
        }
      }
      if (!sdfContent) {
        return res.status(400).json({ ok: false, error: 'SDF structure content not found for molecule to promote.' });
      }

      const normalizedSdf = normalizeSinglePermanentSdf(sdfContent, permanentName);
      const rootName = `promote_${Date.now()}`;
      const execResult = await runChemdbStoreSdf({
        uid: ctx.callerUid,
        sessionId: 'promote_session',
        sdfContent: normalizedSdf,
        rootName,
        activeScope: {
          viewScope: ctx.viewScope,
          writeScope: targetScope === 'system' ? 'system' : 'personal',
          isAdmin: ctx.isAdmin,
          tempSessionId: null,
          tempWrite: false
        }
      });

      if (execResult.exitCode !== 0) {
        return res.status(500).json({
          ok: false,
          error: execResult.stderr || `Failed to store permanent molecule '${permanentName}' (exit ${execResult.exitCode}).`
        });
      }

      if (tempSessionId && tempName) {
        await tempMoleculeStore.deleteSingleTempMolecule(ctx.personalUid, tempSessionId, tempName);
      }

      return res.json({
        ok: true,
        permanentName,
        scope: targetScope === 'system' ? 'system' : 'personal',
        removedTempName: tempName || null
      });
    } catch (err) {
      console.error('[TempMolecules Promote Error]', err.message);
      return res.status(err.statusCode || 500).json({ ok: false, error: err.message });
    }
  });

  /**
   * GET /api/admin/temp-sessions
   * Lists active/expired temp sessions (all users for Admin; own sessions for regular user).
   */
  app.get('/api/admin/temp-sessions', authenticateUser, async (req, res) => {
    try {
      const ctx = resolveScopeContext(req);
      const allUsers = Boolean(ctx.isAdmin && String(req.query.allUsers || 'true') !== 'false');
      const sessions = await tempMoleculeStore.listTempSessions({
        personalUid: allUsers ? null : ctx.personalUid
      });
      return res.json({
        ok: true,
        count: sessions.length,
        expiredCount: sessions.filter(s => s.isExpired).length,
        sessions
      });
    } catch (err) {
      return res.status(err.statusCode || 500).json({ ok: false, error: err.message });
    }
  });

  /**
   * POST /api/admin/housekeeping/sweep
   * Unified broken-session cleanup job: sweeps expired temp_sessions + orphaned /tmp workspaces.
   * Authorized via Firebase Admin JWT OR optional X-Housekeeping-Secret header (for Cloud Scheduler).
   */
  app.post('/api/admin/housekeeping/sweep', async (req, res, next) => {
    const expectedSecret = process.env.HOUSEKEEPING_SECRET;
    const providedSecret = req.headers['x-housekeeping-secret'];
    if (expectedSecret && providedSecret && providedSecret === expectedSecret) {
      req.user = { uid: 'housekeeping-scheduler', isAdmin: true };
      return next();
    }
    return authenticateUser(req, res, () => requireAdmin(req, res, next));
  }, async (req, res) => {
    try {
      const forceAllTemp = Boolean(req.body?.forceAllTemp);
      const reason = req.user?.uid === 'housekeeping-scheduler'
        ? 'scheduler'
        : String(req.body?.reason || 'manual');
      const report = await sessionHousekeeping.runHousekeepingSweep({
        reason,
        forceAllTemp
      });
      return res.json(report);
    } catch (err) {
      console.error('[Housekeeping Sweep Error]', err.message);
      return res.status(err.statusCode || 500).json({ ok: false, error: err.message });
    }
  });

  app.get('/api/admin/housekeeping/status', authenticateUser, requireAdmin, (req, res) => {
    return res.json({ ok: true, ...sessionHousekeeping.getStatus() });
  });
}

module.exports = {
  setupTempMoleculeRoutes,
  normalizeSinglePermanentSdf,
  sanitizeTempMoleculeName
};
