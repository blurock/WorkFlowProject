/**
 * Ephemeral Workspace Runner for AnalysisSuite (`Reaction.exe`)
 *
 * Runs `.prg` command scripts (`Initial` | `Operate` | `Change` | `Experiment`)
 * inside an isolated temporary workspace under /tmp/analysiscloud/, automatically
 * wiring loopback Firebase DB IPC environment variables (`ANALYSIS_ORCHESTRATOR_PORT`,
 * `ANALYSIS_IPC_SECRET`, `ANALYSIS_USER_ID`, `ANALYSIS_DB_SCOPE`).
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

function createAnalysisRunner({
  reactionBin = process.env.REACTION_BIN || '/opt/analysis/bin/Reaction.exe',
  orchestratorPort = Number(process.env.PORT || 8086),
  ipcSecret = process.env.ANALYSIS_IPC_SECRET || process.env.REACT_IPC_SECRET || 'react-cloud-internal-ipc-shared-secret',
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
    useIpc = true
  }) {
    return new Promise((resolve, reject) => {
      if (!VALID_RUN_MODES.has(mode)) {
        const err = new Error(`Invalid Reaction.exe mode '${mode}'. Expected Initial, Operate, Change, or Experiment.`);
        err.statusCode = 400;
        return reject(err);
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

      if (useIpc) {
        envVars.ANALYSIS_ORCHESTRATOR_PORT = String(orchestratorPort);
        envVars.ANALYSIS_IPC_SECRET = String(ipcSecret);
        envVars.ANALYSIS_USER_ID = String(uid);
        envVars.ANALYSIS_DB_SCOPE = String(dbScope || 'combined');
      } else {
        delete envVars.ANALYSIS_ORCHESTRATOR_PORT;
      }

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
        stdio: ['pipe', 'pipe', 'pipe']
      });

      const timer = setTimeout(() => {
        timedOut = true;
        child.kill('SIGKILL');
      }, timeoutMs);

      child.stdout.on('data', (chunk) => {
        stdout += chunk.toString('utf8');
      });
      child.stderr.on('data', (chunk) => {
        stderr += chunk.toString('utf8');
      });

      child.on('error', (err) => {
        clearTimeout(timer);
        reject(err);
      });

      child.on('close', (code, signal) => {
        clearTimeout(timer);
        const durationMs = Date.now() - startedAt;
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
        const saveExists = Boolean(expectedSavePath && fs.existsSync(expectedSavePath));

        resolve({
          exitCode: code === null ? (timedOut ? 124 : 1) : code,
          signal: signal || null,
          timedOut,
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
