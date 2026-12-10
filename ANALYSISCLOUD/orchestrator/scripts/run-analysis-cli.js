#!/usr/bin/env node
/**
 * Container-side CLI Runner for AnalysisSuite (`Reaction.exe`)
 *
 * Hydrates a Firestore/GCS Base Template (e.g. `standard-mechanism-v0`) or
 * Project Workspace (by ID or name, any saved version) into a clean `/tmp`
 * workspace inside `analysiscloud-orchestrator`, runs `Reaction.exe`
 * (non-interactively via --cmd / --prg or interactively via --interactive),
 * streams output directly to the terminal, and cleans up `/tmp` on exit.
 *
 * Invoked by `./run_analysis_cli.sh` from the host Mac terminal.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

// Resolve dependencies from /opt/analysis/orchestrator (container) or local orchestrator dirs
function requireOrchestratorModule(modName) {
  const searchPaths = [
    '/opt/analysis/orchestrator',
    path.resolve(__dirname, '..'),
    path.resolve(__dirname, '../../../REACTCLOUD/orchestrator')
  ];
  const resolved = require.resolve(modName, { paths: searchPaths });
  return require(resolved);
}

const { Firestore } = requireOrchestratorModule('@google-cloud/firestore');
const { Storage } = requireOrchestratorModule('@google-cloud/storage');

const PROJECT_ID = process.env.GCP_PROJECT || 'blurock-database';
const BUCKET_NAME = process.env.GCS_BUCKET || `${PROJECT_ID}.appspot.com`;
const SYSTEM_UID = process.env.REACT_SYSTEM_UID || 'UOqk0KtFtaXma5TGsi8Seh9RMbx1';
const REACTION_BIN = process.env.REACTION_BIN || '/opt/analysis/bin/Reaction.exe';
const REACTION_BASE = process.env.REACTION_BASE || '/opt/analysis/reaction';
const ANALYSIS_BASE = process.env.ANALYSIS_BASE || '/opt/analysis/stable';
const REACTROOT = process.env.REACTROOT || '/opt/react';

function getPersonalNamespaceUid(uid) {
  return uid === SYSTEM_UID ? `${SYSTEM_UID}_personal` : uid;
}

function parseArgs(argv) {
  const opts = {
    template: null,
    project: null,
    scope: 'system',
    uid: SYSTEM_UID,
    version: null,
    mode: 'Experiment',
    cmds: [],
    prgFile: null,
    attachDir: null,
    interactive: false,
    commit: false,
    listTemplates: false,
    listProjects: false,
    operationLabel: 'CLI Run'
  };

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--template' || a === '-t') opts.template = argv[++i];
    else if (a === '--project' || a === '-p') opts.project = argv[++i];
    else if (a === '--scope' || a === '-s') opts.scope = String(argv[++i] || 'system').toLowerCase();
    else if (a === '--uid' || a === '-u') opts.uid = argv[++i];
    else if (a === '--version' || a === '-v') opts.version = Number(argv[++i]);
    else if (a === '--mode' || a === '-m') opts.mode = argv[++i];
    else if (a === '--cmd' || a === '-c') opts.cmds.push(argv[++i]);
    else if (a === '--prg') opts.prgFile = argv[++i];
    else if (a === '--attach-dir') opts.attachDir = argv[++i];
    else if (a === '--interactive' || a === '-i') opts.interactive = true;
    else if (a === '--commit') opts.commit = true;
    else if (a === '--label') opts.operationLabel = argv[++i];
    else if (a === '--list-templates') opts.listTemplates = true;
    else if (a === '--list-projects') opts.listProjects = true;
  }
  return opts;
}

function expandEnvVars(text) {
  return String(text || '')
    .replace(/\$REACTION_BASE\b|\$\{REACTION_BASE\}/g, REACTION_BASE)
    .replace(/\$ANALYSIS_BASE\b|\$\{ANALYSIS_BASE\}/g, ANALYSIS_BASE)
    .replace(/\$REACTROOT\b|\$\{REACTROOT\}/g, REACTROOT);
}

function normalizePrg(prgText) {
  const expanded = expandEnvVars(prgText).replace(/\r\n/g, '\n');
  const lines = expanded.split('\n').map((l) => l.trimEnd());
  if (!lines.some((l) => l.trim() === 'END')) {
    lines.push('END');
  }
  return lines.join('\n') + '\n';
}

async function listTemplates(firestore, uid) {
  const namespaces = [
    { scope: 'system', ns: SYSTEM_UID },
    { scope: 'personal', ns: getPersonalNamespaceUid(uid) }
  ];
  console.log('Published AnalysisSuite Base Templates:');
  let found = 0;
  for (const { scope, ns } of namespaces) {
    const snap = await firestore.collection('users').doc(ns).collection('analysis_templates').get();
    snap.forEach((doc) => {
      const d = doc.data() || {};
      found++;
      console.log(`  [${scope}] ${d.templateId || doc.id}  (saveRoot=${d.saveRoot}, v${d.saveVersion}, name="${d.name || ''}")`);
    });
  }
  if (found === 0) console.log('  (none found)');
}

async function listProjects(firestore, uid) {
  console.log(`AnalysisSuite Projects for UID ${uid}:`);
  const snap = await firestore.collection('users').doc(uid).collection('analysis_projects').get();
  if (snap.empty) {
    console.log('  (none found)');
    return;
  }
  snap.forEach((doc) => {
    const d = doc.data() || {};
    console.log(`  ${doc.id}  name="${d.name || ''}"  latest=v${d.latestVersion}  saveRoot=${d.saveRoot}`);
  });
}

async function resolveTargetSave(firestore, opts) {
  if (opts.template) {
    const scope = opts.scope === 'personal' ? 'personal' : 'system';
    const nsUid = scope === 'system' ? SYSTEM_UID : getPersonalNamespaceUid(opts.uid);
    const ref = firestore.collection('users').doc(nsUid).collection('analysis_templates').doc(opts.template);
    let snap = await ref.get();
    if (!snap.exists && opts.scope === 'system') {
      // Fallback: check personal namespace too
      const altNs = getPersonalNamespaceUid(opts.uid);
      const altSnap = await firestore.collection('users').doc(altNs).collection('analysis_templates').doc(opts.template).get();
      if (altSnap.exists) snap = altSnap;
    }
    if (!snap.exists) {
      throw new Error(`Template '${opts.template}' not found in scope '${scope}' (or personal fallback). Run with --list-templates to inspect available IDs.`);
    }
    const d = snap.data();
    return {
      kind: 'template',
      label: `${d.templateId} (${d.scope})`,
      saveRoot: d.saveRoot || 'test',
      saveVersion: Number(d.saveVersion ?? 0),
      gcsSavePath: d.gcsSavePath,
      projectDoc: null
    };
  }

  if (opts.project) {
    const colRef = firestore.collection('users').doc(opts.uid).collection('analysis_projects');
    let projDoc = null;
    const direct = await colRef.doc(opts.project).get();
    if (direct.exists) {
      projDoc = { id: direct.id, ...direct.data() };
    } else {
      const all = await colRef.get();
      const needle = opts.project.trim().toLowerCase();
      all.forEach((doc) => {
        if (projDoc) return;
        const d = doc.data() || {};
        if (String(d.name || '').trim().toLowerCase() === needle) {
          projDoc = { id: doc.id, ...d };
        }
      });
    }
    if (!projDoc) {
      throw new Error(`Project '${opts.project}' not found for UID '${opts.uid}'. Run with --list-projects to inspect available projects.`);
    }
    const targetVer = Number.isFinite(opts.version) ? opts.version : Number(projDoc.latestVersion ?? 0);
    const verSnap = await colRef.doc(projDoc.id).collection('versions').doc(String(targetVer)).get();
    if (!verSnap.exists) {
      throw new Error(`Version v${targetVer} not found for project '${projDoc.name}' (${projDoc.id}).`);
    }
    const vData = verSnap.data();
    return {
      kind: 'project',
      label: `${projDoc.name} (${projDoc.id} v${targetVer})`,
      saveRoot: projDoc.saveRoot || 'test',
      saveVersion: targetVer,
      gcsSavePath: vData.gcsSavePath,
      projectDoc: projDoc
    };
  }

  throw new Error('Specify --template <templateId> or --project <projectId-or-name> (or --list-templates / --list-projects).');
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const firestore = new Firestore({ projectId: PROJECT_ID });
  const storage = new Storage({ projectId: PROJECT_ID });

  if (opts.listTemplates) {
    await listTemplates(firestore, opts.uid);
    return;
  }
  if (opts.listProjects) {
    await listProjects(firestore, opts.uid);
    return;
  }

  const target = await resolveTargetSave(firestore, opts);
  const wsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'analysis-cli-'));
  const savesDir = path.join(wsDir, 'saves');
  fs.mkdirSync(savesDir, { recursive: true });

  try {
    // Download .save snapshot from GCS
    const localSavePath = path.join(savesDir, `${target.saveRoot}.${target.saveVersion}.save`);
    console.error(`[AnalysisCLI] Hydrating ${target.label} from gs://${BUCKET_NAME}/${target.gcsSavePath} ...`);
    const [buf] = await storage.bucket(BUCKET_NAME).file(target.gcsSavePath).download();
    fs.writeFileSync(localSavePath, buf);

    // Copy any attached files from attachDir into workspace root
    if (opts.attachDir && fs.existsSync(opts.attachDir)) {
      for (const name of fs.readdirSync(opts.attachDir)) {
        const src = path.join(opts.attachDir, name);
        if (fs.statSync(src).isFile()) {
          fs.copyFileSync(src, path.join(wsDir, name));
        }
      }
    }

    const envVars = {
      ...process.env,
      REACTROOT,
      CCROOT: REACTROOT,
      ANALYSIS_BASE,
      CodeBaseRoot: ANALYSIS_BASE,
      CodeBase: ANALYSIS_BASE,
      REACTION_BASE
    };
    // Strictly workspace-only (zero external DB IPC)
    delete envVars.ANALYSIS_ORCHESTRATOR_PORT;
    delete envVars.ANALYSIS_IPC_SECRET;
    delete envVars.ANALYSIS_DB_SCOPE;

    const args = ['xxx', opts.mode, String(target.saveRoot), String(target.saveVersion)];
    console.error(`[AnalysisCLI] Running: ${REACTION_BIN} ${args.join(' ')}`);

    if (opts.interactive) {
      console.error(`[AnalysisCLI] Interactive mode ready. Type Reaction.exe commands (e.g. CommandList, Print Instances) and 'END' to quit.\n`);
      const child = spawn(REACTION_BIN, args, {
        cwd: wsDir,
        env: envVars,
        stdio: 'inherit'
      });
      await new Promise((resolve) => child.on('close', (code) => resolve(code)));
    } else {
      let prgRaw = '';
      if (opts.prgFile && fs.existsSync(opts.prgFile)) {
        prgRaw = fs.readFileSync(opts.prgFile, 'utf8');
      } else if (opts.cmds.length > 0) {
        prgRaw = opts.cmds
          .flatMap((c) => String(c).split(';'))
          .map((s) => s.trim())
          .filter(Boolean)
          .join('\n');
      } else {
        throw new Error('Provide --cmd "<command>", --prg <file>, or --interactive.');
      }

      const prgScript = normalizePrg(prgRaw);
      const child = spawn(REACTION_BIN, args, {
        cwd: wsDir,
        env: envVars,
        stdio: ['pipe', 'inherit', 'inherit']
      });
      child.stdin.write(prgScript);
      child.stdin.end();

      const exitCode = await new Promise((resolve) => child.on('close', (code) => resolve(code ?? 1)));

      if (exitCode === 0 && opts.commit && target.kind === 'project' && (opts.mode === 'Operate' || opts.mode === 'Change')) {
        const outVer = opts.mode === 'Operate' ? target.saveVersion + 1 : target.saveVersion;
        const outSavePath = path.join(savesDir, `${target.saveRoot}.${outVer}.save`);
        if (fs.existsSync(outSavePath)) {
          const outBuf = fs.readFileSync(outSavePath);
          const gcsOutPath = `users/${opts.uid}/analysis-projects/${target.projectDoc.id}/saves/${target.saveRoot}.${outVer}.save`;
          await storage.bucket(BUCKET_NAME).file(gcsOutPath).save(outBuf, {
            resumable: false,
            contentType: 'application/octet-stream'
          });
          const nowIso = new Date().toISOString();
          const projRef = firestore.collection('users').doc(opts.uid).collection('analysis_projects').doc(target.projectDoc.id);
          await projRef.collection('versions').doc(String(outVer)).set({
            version: outVer,
            parentVersion: target.saveVersion,
            mode: opts.mode,
            operationLabel: opts.operationLabel,
            prgScript,
            inputFiles: [],
            gcsSavePath: gcsOutPath,
            sizeBytes: outBuf.length,
            engineBuildId: target.projectDoc.engineBuildId || 'cli',
            pinned: false,
            jobId: null,
            exitCode: 0,
            durationMs: 0,
            createdAt: nowIso
          });
          await projRef.set({ latestVersion: outVer, updatedAt: nowIso }, { merge: true });
          console.error(`[AnalysisCLI] Committed new project snapshot v${outVer} -> gs://${BUCKET_NAME}/${gcsOutPath}`);
        }
      }

      process.exitCode = exitCode;
    }
  } finally {
    fs.rmSync(wsDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(`[AnalysisCLI Error] ${err.message}`);
  process.exit(1);
});
