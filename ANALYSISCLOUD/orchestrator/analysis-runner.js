/**
 * Ephemeral Workspace Runner for AnalysisSuite (`Reaction.exe`)
 *
 * Workspace-only execution model:
 * Runs `.prg` command scripts (`Initial` | `Operate` | `Change` | `Experiment`)
 * inside an isolated temporary workspace under /tmp/analysiscloud/.
 * All chemical data lives strictly in the workspace `.save` Instances & Attributes
 * (zero libgdbm, zero Firestore `analysis_db`, zero runtime DB HTTP IPC).
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const VALID_RUN_MODES = new Set(['Initial', 'Operate', 'Change', 'Experiment']);

function expandEnvVariablesInPrg(prgText, envMap) {
  return String(prgText || '')
    .replace(/\$REACTION_BASE\b|\$\{REACTION_BASE\}/g, envMap.REACTION_BASE || '')
    .replace(/\$ANALYSIS_BASE\b|\$\{ANALYSIS_BASE\}/g, envMap.ANALYSIS_BASE || '')
    .replace(/\$REACTROOT\b|\$\{REACTROOT\}/g, envMap.REACTROOT || '');
}

function normalizePrgScript(prgText, envMap) {
  const expanded = expandEnvVariablesInPrg(prgText, envMap).replace(/\r\n/g, '\n');
  const trimmedLines = expanded
    .split('\n')
    .map((l) => l.trimEnd())
    .filter((l, idx, arr) => !(idx === arr.length - 1 && l === ''));
  const hasEnd = trimmedLines.some((l) => l.trim() === 'END');
  if (!hasEnd) {
    trimmedLines.push('END');
  }
  return trimmedLines.join('\n') + '\n';
}

function writeWorkspaceFiles(workspaceDir, filesMap = {}) {
  const written = [];
  if (!filesMap || typeof filesMap !== 'object') return written;
  for (const [relName, content] of Object.entries(filesMap)) {
    const cleanName = path.basename(String(relName || '').trim());
    if (!cleanName || cleanName === '.' || cleanName === '..') continue;
    const dest = path.join(workspaceDir, cleanName);
    const buf = Buffer.isBuffer(content) ? content : Buffer.from(String(content ?? ''), 'utf8');
    fs.writeFileSync(dest, buf);
    written.push({ name: cleanName, path: dest, size: buf.length });
  }
  return written;
}

/**
 * Default ordered StandardMechanismSetup pipeline broken into pure `.prg` steps
 * (mirrors REACTION/data/mech/scripts/StandardMechanismSetup.sh without tcsh).
 */
function buildStandardMechanismSetupSteps() {
  return [
    {
      stepId: 'step0_base_algorithms',
      name: 'Base Algorithms Initialization',
      mode: 'Initial',
      saveVersion: -1,
      prgScript: [
        'Read $REACTION_BASE/data/generic/BaseAlgorithmClass.inp $REACTION_BASE/data/generic/BaseAlgorithm.inp 0',
        'END'
      ].join('\n')
    },
    {
      stepId: 'step1_mech_algorithms',
      name: 'Molecule, Reaction & Mechanism Algorithms',
      mode: 'Operate',
      saveVersion: 0,
      prgScript: [
        'Read $REACTION_BASE/data/mol/inputs/MoleculeAlgorithmClass.inp $REACTION_BASE/data/mol/inputs/MoleculeAlgorithm.inp 0',
        'SetAlgorithmClass MoleculeAlgorithmRun',
        'Read $REACTION_BASE/data/rxn/inputs/RxnAlgorithmClass.inp $REACTION_BASE/data/rxn/inputs/RxnAlgorithm.inp 0',
        'SetAlgorithmClass RxnAlgorithmRun',
        'Read $REACTION_BASE/data/mech/inputs/MechanismAlgorithmClass.inp $REACTION_BASE/data/mech/inputs/MechanismAlgorithm.inp 0',
        'SetAlgorithmClass MechanismAlgorithmRun',
        'END'
      ].join('\n')
    },
    {
      stepId: 'step2_mech_setup_databases',
      name: 'Molecule, Reaction & Mechanism Classes & Databases',
      mode: 'Operate',
      saveVersion: 1,
      prgScript: [
        'Read $REACTION_BASE/data/mol/inputs/MoleculeClass.inp $REACTION_BASE/data/mol/inputs/Molecule.inp 0',
        'Read $REACTION_BASE/data/mol/inputs/MolDbaseClass.inp $REACTION_BASE/data/mol/inputs/MolDbase.inp 0',
        'Read $REACTION_BASE/data/mol/inputs/MoleculeChemkinClass.inp $REACTION_BASE/data/generic/empty.inp 0',
        'Read $REACTION_BASE/data/rxn/inputs/ReactionClass.inp $REACTION_BASE/data/rxn/inputs/Reaction.inp 0',
        'Read $REACTION_BASE/data/rxn/inputs/RxnDbaseClass.inp $REACTION_BASE/data/rxn/inputs/RxnDbase.inp 0',
        'Read $REACTION_BASE/data/mech/inputs/MechanismClass.inp $REACTION_BASE/data/mech/inputs/Mechanism.inp 0',
        'Read $REACTION_BASE/data/mech/inputs/MechDbaseClass.inp $REACTION_BASE/data/mech/inputs/MechDbase.inp 0',
        'END'
      ].join('\n')
    },
    {
      stepId: 'step3_equilibrium_init',
      name: 'Initialize Equilibrium Expressions',
      mode: 'Operate',
      saveVersion: 2,
      prgScript: [
        'Read $REACTION_BASE/data/mol/inputs/EquilibriumClass.inp $REACTION_BASE/data/mol/inputs/Equilibrium.inp 0',
        'END'
      ].join('\n')
    }
  ];
}

/**
 * Scans Reaction.exe stderr/stdout for explicit [WorkspaceError] diagnostics
 * (e.g., missing molecule/substructure/reaction in workspace .save Instances).
 */
function extractWorkspaceErrors(stderr = '', stdout = '') {
  const combined = `${stderr || ''}\n${stdout || ''}`;
  const lines = combined.split(/\r?\n/);
  const errors = [];
  for (const line of lines) {
    const idx = line.indexOf('[WorkspaceError]');
    if (idx !== -1) {
      const msg = line.slice(idx + '[WorkspaceError]'.length).trim();
      if (msg && !errors.includes(msg)) {
        errors.push(msg);
      }
    }
  }
  return errors;
}

function createAnalysisRunner({
  reactionBin = process.env.REACTION_BIN || '/opt/analysis/bin/Reaction.exe',
  reactionBase = process.env.REACTION_BASE || '/opt/analysis/reaction',
  analysisBase = process.env.ANALYSIS_BASE || '/opt/analysis/stable',
  reactRoot = process.env.REACTROOT || '/opt/react',
  tmpRoot = process.env.ANALYSIS_TMP_ROOT || path.join(os.tmpdir(), 'analysiscloud'),
  defaultTimeoutMs = Number(process.env.ANALYSIS_JOB_TIMEOUT_MS || 180000)
} = {}) {
  function createWorkspace(uid, jobId) {
    const ws = path.join(tmpRoot, String(uid || 'anon'), String(jobId));
    fs.mkdirSync(path.join(ws, 'saves'), { recursive: true });
    return ws;
  }

  function cleanupWorkspace(ws) {
    if (!ws) return;
    try {
      fs.rmSync(ws, { recursive: true, force: true });
    } catch (_) {
      // ignore cleanup errors
    }
  }

  /**
   * Execute a single Reaction.exe invocation feeding a `.prg` script via stdin.
   */
  function runPrgInWorkspace({
    workspaceDir,
    uid,
    dbScope = 'combined',
    mode = 'Operate',
    saveRoot = 'test',
    saveVersion = 0,
    prgScript,
    files = {},
    timeoutMs = defaultTimeoutMs,
    useIpc = true,
    jobHandle = null
  }) {
    return new Promise((resolve, reject) => {
      if (!VALID_RUN_MODES.has(mode)) {
        const err = new Error(`Invalid Reaction.exe mode '${mode}'. Expected Initial, Operate, Change, or Experiment.`);
        err.statusCode = 400;
        return reject(err);
      }

      if (jobHandle && jobHandle.isTerminated()) {
        const term = jobHandle.getTermination();
        return resolve({
          exitCode: 130,
          signal: 'SIGTERM',
          timedOut: term.reason === 'HARD_TIMEOUT',
          terminated: true,
          terminationReason: term.reason,
          terminationMessage: term.message,
          peakMemoryMB: term.peakMemoryMB,
          durationMs: 0,
          mode,
          saveRoot,
          inputVersion: Number(saveVersion),
          outputVersion: null,
          outputSavePath: null,
          prgScript: String(prgScript || ''),
          writtenInputs: [],
          stdout: '',
          stderr: term.message || 'Job cancelled before execution.',
          combinedLog: term.message || 'Job cancelled before execution.'
        });
      }

      const envVars = {
        ...process.env,
        REACTROOT: reactRoot,
        CCROOT: reactRoot,
        ANALYSIS_BASE: analysisBase,
        CodeBaseRoot: analysisBase,
        CodeBase: analysisBase,
        REACTION_BASE: reactionBase
      };
      // Strictly workspace-only: ensure Reaction.exe never attempts external DB IPC
      delete envVars.ANALYSIS_ORCHESTRATOR_PORT;
      delete envVars.ANALYSIS_IPC_SECRET;
      delete envVars.ANALYSIS_DB_SCOPE;

      fs.mkdirSync(path.join(workspaceDir, 'saves'), { recursive: true });
      const writtenInputs = writeWorkspaceFiles(workspaceDir, files);
      const normalizedPrg = normalizePrgScript(prgScript, envVars);
      const prgFilePath = path.join(workspaceDir, 'run.prg');
      fs.writeFileSync(prgFilePath, normalizedPrg, 'utf8');

      const args = ['xxx', mode, String(saveRoot), String(saveVersion)];
      const startedAt = Date.now();
      let stdout = '';
      let stderr = '';
      let timedOut = false;

      const child = spawn(reactionBin, args, {
        cwd: workspaceDir,
        env: envVars,
        detached: true,
        stdio: ['pipe', 'pipe', 'pipe']
      });

      if (jobHandle) {
        jobHandle.attachChild(child);
      }

      // Fallback hard timer if no external jobHandle watchdog is managing timeouts
      const timer = jobHandle
        ? null
        : setTimeout(() => {
            timedOut = true;
            try {
              process.kill(-child.pid, 'SIGKILL');
            } catch (_) {
              child.kill('SIGKILL');
            }
          }, timeoutMs);

      const MAX_MEM_LOG_BYTES = 10 * 1024 * 1024;
      child.stdout.on('data', (chunk) => {
        if (jobHandle) jobHandle.recordOutput(chunk.length);
        const s = chunk.toString('utf8');
        if (stdout.length < MAX_MEM_LOG_BYTES) {
          stdout += s.slice(0, MAX_MEM_LOG_BYTES - stdout.length);
        }
      });
      child.stderr.on('data', (chunk) => {
        if (jobHandle) jobHandle.recordOutput(chunk.length);
        const s = chunk.toString('utf8');
        if (stderr.length < MAX_MEM_LOG_BYTES) {
          stderr += s.slice(0, MAX_MEM_LOG_BYTES - stderr.length);
        }
      });

      child.on('error', (err) => {
        if (timer) clearTimeout(timer);
        reject(err);
      });

      child.on('close', (code, signal) => {
        if (timer) clearTimeout(timer);
        const durationMs = Date.now() - startedAt;
        const term = jobHandle ? jobHandle.getTermination() : { terminated: false, reason: null, message: null, peakMemoryMB: 0 };
        const effectiveTimedOut = timedOut || term.reason === 'HARD_TIMEOUT';
        if (term.terminated && term.message) {
          stderr = (stderr ? `${stderr}\n` : '') + `[JobControl] ${term.message}`;
        }

        const expectedVersion =
          mode === 'Initial'
            ? 0
            : mode === 'Operate'
            ? Number(saveVersion) + 1
            : mode === 'Change'
            ? Number(saveVersion)
            : null;

        const expectedSavePath =
          expectedVersion !== null
            ? path.join(workspaceDir, 'saves', `${saveRoot}.${expectedVersion}.save`)
            : null;
        const workspaceErrors = extractWorkspaceErrors(stderr, stdout);
        const hasWorkspaceError = workspaceErrors.length > 0;
        const workspaceError = hasWorkspaceError ? workspaceErrors.join(' | ') : null;

        const saveExists = Boolean(
          !term.terminated && !hasWorkspaceError && expectedSavePath && fs.existsSync(expectedSavePath)
        );
        const rawExitCode = term.terminated
          ? (effectiveTimedOut ? 124 : 130)
          : (code === null ? (effectiveTimedOut ? 124 : 1) : code);
        const effectiveExitCode = hasWorkspaceError && rawExitCode === 0 ? 1 : rawExitCode;

        resolve({
          exitCode: effectiveExitCode,
          workspaceError,
          workspaceErrors,
          signal: signal || null,
          timedOut: effectiveTimedOut,
          terminated: term.terminated,
          terminationReason: term.reason,
          terminationMessage: term.message,
          peakMemoryMB: term.peakMemoryMB,
          durationMs,
          mode,
          saveRoot,
          inputVersion: Number(saveVersion),
          outputVersion: expectedVersion,
          outputSavePath: saveExists ? expectedSavePath : null,
          prgScript: normalizedPrg,
          writtenInputs,
          stdout,
          stderr,
          combinedLog: [
            `=== Reaction.exe ${args.join(' ')} ===`,
            `--- run.prg ---\n${normalizedPrg}`,
            `--- stdout ---\n${stdout}`,
            stderr ? `--- stderr ---\n${stderr}` : ''
          ]
            .filter(Boolean)
            .join('\n')
        });
      });

      child.stdin.write(normalizedPrg);
      child.stdin.end();
    });
  }

  return {
    reactionBase,
    createWorkspace,
    cleanupWorkspace,
    runPrgInWorkspace,
    buildStandardMechanismSetupSteps
  };
}

module.exports = {
  VALID_RUN_MODES,
  expandEnvVariablesInPrg,
  normalizePrgScript,
  buildStandardMechanismSetupSteps,
  createAnalysisRunner
};
