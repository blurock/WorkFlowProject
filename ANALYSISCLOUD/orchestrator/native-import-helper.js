/**
 * Native AnalysisSuite File Import Helper
 *
 * Discovers built-in `$REACTION_BASE` Class-file presets and bundled reference datasets
 * (e.g., `data/mol/sets/C1CO`, `data/rxn/barbieri`), rewrites legacy `/home/reaction/cvs/Reaction/...`
 * paths into workspace-local or `$REACTION_BASE` paths, and builds workspace-only `.prg`
 * scripts for importing native `.sdf`, `InstanceSet` `.inp`, `.rxn`, `.mech`, and `.prg` bundles
 * directly into a project `.save` file (`Instances` & `Attributes`).
 */

const fs = require('fs');
const path = require('path');

const CLASS_FILE_PRESETS = [
  {
    id: 'mol_chemkin',
    label: 'Molecule CHEMKIN Thermo (MoleculeChemkinClass.inp)',
    category: 'Molecules',
    relPath: 'data/mol/inputs/MoleculeChemkinClass.inp',
    prgPath: '$REACTION_BASE/data/mol/inputs/MoleculeChemkinClass.inp',
    description: 'Reads CHEMKIN NASA-7 thermodynamic polynomial instances (e.g. chemkin.inp).'
  },
  {
    id: 'mol_warnatz_moldat',
    label: 'Warnatz MolDat Properties (WarnatzMoldatClass.inp)',
    category: 'Molecules',
    relPath: 'data/mol/inputs/WarnatzMoldatClass.inp',
    prgPath: '$REACTION_BASE/data/mol/inputs/WarnatzMoldatClass.inp',
    description: 'Reads Warnatz transport/molecular property instances (e.g. moldat.inp).'
  },
  {
    id: 'mol_transfer',
    label: 'Molecule Property Transfer (MoleculeTransferClass.inp)',
    category: 'Molecules',
    relPath: 'data/mol/inputs/MoleculeTransferClass.inp',
    prgPath: '$REACTION_BASE/data/mol/inputs/MoleculeTransferClass.inp',
    description: 'Defines InstanceNameList + TransferList for RunAlgorithm MoveIt 0.'
  },
  {
    id: 'mol_benson',
    label: 'Benson Thermodynamics (MoleculeBensonClass.inp)',
    category: 'Molecules',
    relPath: 'data/mol/inputs/MoleculeBensonClass.inp',
    prgPath: '$REACTION_BASE/data/mol/inputs/MoleculeBensonClass.inp',
    description: 'Reads Benson group additivity thermodynamic instances.'
  },
  {
    id: 'mol_class',
    label: 'Molecule Base Classes (MoleculeClass.inp)',
    category: 'Molecules',
    relPath: 'data/mol/inputs/MoleculeClass.inp',
    prgPath: '$REACTION_BASE/data/mol/inputs/MoleculeClass.inp',
    description: 'Core molecular structure & attribute class definitions.'
  },
  {
    id: 'rxn_class',
    label: 'Reaction Instance Classes (ReactionClass.inp)',
    category: 'Reactions',
    relPath: 'data/rxn/inputs/ReactionClass.inp',
    prgPath: '$REACTION_BASE/data/rxn/inputs/ReactionClass.inp',
    description: 'Reads reaction InstanceSet files (e.g. barbieri-C0.inp, Arrhenius kinetics).'
  },
  {
    id: 'rxn_transfer',
    label: 'C0 Reaction Transfer (C0RxnTransferClass.inp)',
    category: 'Reactions',
    relPath: 'data/rxn/inputs/C0RxnTransferClass.inp',
    prgPath: '$REACTION_BASE/data/rxn/inputs/C0RxnTransferClass.inp',
    description: 'Transfer class definitions for C0 reaction attribute sets.'
  },
  {
    id: 'rxn_reverse',
    label: 'Reverse Rate Calculation (CalculateReverseClass.inp)',
    category: 'Reactions',
    relPath: 'data/rxn/inputs/CalculateReverseClass.inp',
    prgPath: '$REACTION_BASE/data/rxn/inputs/CalculateReverseClass.inp',
    description: 'Class definitions for equilibrium-based reverse reaction rate computation.'
  },
  {
    id: 'mech_class',
    label: 'Mechanism Classes (MechanismClass.inp)',
    category: 'Mechanisms',
    relPath: 'data/mech/inputs/MechanismClass.inp',
    prgPath: '$REACTION_BASE/data/mech/inputs/MechanismClass.inp',
    description: 'Core mechanism & species summary class definitions.'
  }
];

const TEXT_EXTENSIONS = new Set(['.prg', '.sdf', '.inp', '.rxn', '.mech', '.thm', '.lst', '.corrs', '.txt']);
const MAX_BUNDLE_FILE_BYTES = 2 * 1024 * 1024; // 2 MB safety cap per bundled file

function sanitizeDatasetSegment(raw) {
  const clean = String(raw || '').trim();
  if (!clean || !/^[A-Za-z0-9._-]{1,128}$/.test(clean) || clean === '.' || clean === '..') {
    const err = new Error(`Invalid dataset segment: '${raw}'`);
    err.statusCode = 400;
    throw err;
  }
  return clean;
}

/**
 * Rewrites legacy hardcoded CVS paths (`/home/reaction/cvs/Reaction/...`) in a `.prg`
 * script so files present in the workspace resolve locally and standard class files
 * resolve through `$REACTION_BASE/...`. Also strips legacy `Store ...` commands
 * in workspace-only mode and ensures `ReadMol` uses `NoStore`.
 */
function rewriteLegacyPrgForWorkspace(prgText, workspaceFileNames = []) {
  const localSet = new Set(workspaceFileNames.map((n) => path.basename(String(n || ''))));
  const lines = String(prgText || '').replace(/\r\n/g, '\n').split('\n');
  const out = [];

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    // Skip legacy external DB Store commands (objects stay in workspace .save Instances)
    if (/^Store(?:Molecule)?\s+/i.test(trimmed)) {
      continue;
    }

    // Rewrite legacy CVS absolute paths token by token
    const rewritten = rawLine.replace(/\/home\/reaction\/cvs\/Reaction\/([^\s]+)/g, (_match, relTail) => {
      const base = path.basename(relTail);
      if (localSet.has(base)) {
        return base;
      }
      return `$REACTION_BASE/${relTail}`;
    });

    // Ensure ReadMol lines include NoStore cleanly
    if (/^ReadMol(?:ecule)?\s+\S+\s+\S+\s*$/i.test(rewritten.trim())) {
      out.push(`${rewritten.trim()} NoStore`);
    } else {
      out.push(rewritten);
    }
  }

  const nonEmpty = out.filter((l, idx) => !(idx === out.length - 1 && l.trim() === ''));
  if (!nonEmpty.some((l) => l.trim() === 'END')) {
    nonEmpty.push('END');
  }
  return nonEmpty.join('\n') + '\n';
}

/**
 * Lists available `$REACTION_BASE` Class-file presets and bundled reference datasets
 * (`mol_sets` under `data/mol/sets/*` and `rxn_sets` under `data/rxn/*` directories).
 */
function listNativeImportCatalog(reactionBase) {
  const baseDir = String(reactionBase || '');
  const classPresets = CLASS_FILE_PRESETS.map((p) => ({
    ...p,
    exists: Boolean(baseDir && fs.existsSync(path.join(baseDir, p.relPath)))
  }));

  const bundledDatasets = [];

  function scanCategory(category, subDir, labelPrefix) {
    const dirPath = path.join(baseDir, subDir);
    if (!baseDir || !fs.existsSync(dirPath)) return;
    let entries = [];
    try {
      entries = fs.readdirSync(dirPath, { withFileTypes: true });
    } catch (_) {
      return;
    }
    for (const ent of entries) {
      if (!ent.isDirectory()) continue;
      if (['old', 'tmp', 'inputs', 'scripts', 'new'].includes(ent.name)) continue;
      const fullSub = path.join(dirPath, ent.name);
      let fileNames = [];
      try {
        fileNames = fs.readdirSync(fullSub).filter((f) => {
          const ext = path.extname(f).toLowerCase();
          return TEXT_EXTENSIONS.has(ext);
        });
      } catch (_) {
        continue;
      }
      if (fileNames.length === 0) continue;
      bundledDatasets.push({
        category,
        name: ent.name,
        label: `${labelPrefix}: ${ent.name}`,
        relDir: `${subDir}/${ent.name}`,
        fileCount: fileNames.length,
        files: fileNames.sort(),
        hasPrg: fileNames.some((f) => f.toLowerCase().endsWith('.prg')),
        hasSdf: fileNames.some((f) => f.toLowerCase().endsWith('.sdf')),
        hasInp: fileNames.some((f) => f.toLowerCase().endsWith('.inp')),
        hasRxn: fileNames.some((f) => f.toLowerCase().endsWith('.rxn'))
      });
    }
  }

  scanCategory('mol_sets', 'data/mol/sets', 'Molecule Set');
  scanCategory('rxn_sets', 'data/rxn', 'Reaction Set');

  bundledDatasets.sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));

  return {
    reactionBase: baseDir,
    classPresets,
    bundledDatasets
  };
}

/**
 * Loads a bundled dataset directory (e.g. category='mol_sets', name='C1CO' or category='rxn_sets', name='barbieri')
 * safely, returning its text files and an auto-generated or rewritten workspace-only `.prg` script.
 */
function loadBundledDataset(reactionBase, category, name) {
  const cleanCat = String(category || '').trim();
  const cleanName = sanitizeDatasetSegment(name);
  const subDirMap = {
    mol_sets: 'data/mol/sets',
    rxn_sets: 'data/rxn'
  };
  const subDir = subDirMap[cleanCat];
  if (!subDir) {
    const err = new Error(`Unsupported dataset category '${cleanCat}'. Expected 'mol_sets' or 'rxn_sets'.`);
    err.statusCode = 400;
    throw err;
  }

  const targetDir = path.resolve(reactionBase, subDir, cleanName);
  const allowedRoot = path.resolve(reactionBase, subDir);
  if (!targetDir.startsWith(allowedRoot + path.sep) || !fs.existsSync(targetDir)) {
    const err = new Error(`Bundled dataset '${cleanCat}/${cleanName}' not found.`);
    err.statusCode = 404;
    throw err;
  }

  const files = {};
  const skipped = [];
  const entries = fs.readdirSync(targetDir, { withFileTypes: true });
  for (const ent of entries) {
    if (!ent.isFile()) continue;
    const ext = path.extname(ent.name).toLowerCase();
    if (!TEXT_EXTENSIONS.has(ext)) continue;
    const full = path.join(targetDir, ent.name);
    const stat = fs.statSync(full);
    if (stat.size > MAX_BUNDLE_FILE_BYTES) {
      skipped.push(`${ent.name} (${stat.size} bytes > 2 MB limit)`);
      continue;
    }
    files[ent.name] = fs.readFileSync(full, 'utf8');
  }

  const fileNames = Object.keys(files).sort();
  let prgScript = '';
  const prgFileName = fileNames.find((f) => f.toLowerCase().endsWith('.prg'));

  if (prgFileName) {
    prgScript = rewriteLegacyPrgForWorkspace(files[prgFileName], fileNames);
  } else {
    // Auto-build workspace-only .prg for datasets without an input.prg (e.g., rxn/barbieri)
    const prgLines = [];
    const sdfFiles = fileNames.filter((f) => f.toLowerCase().endsWith('.sdf'));
    const inpFiles = fileNames.filter((f) => f.toLowerCase().endsWith('.inp') && !/class\.inp$/i.test(f));
    const rxnFiles = fileNames.filter((f) => f.toLowerCase().endsWith('.rxn'));

    for (const s of sdfFiles) {
      prgLines.push(`ReadMol Molecule ${s} NoStore`);
    }
    const defaultClassPrg = cleanCat === 'rxn_sets'
      ? '$REACTION_BASE/data/rxn/inputs/ReactionClass.inp'
      : '$REACTION_BASE/data/mol/inputs/MoleculeChemkinClass.inp';

    for (const inp of inpFiles) {
      const lower = inp.toLowerCase();
      let cls = defaultClassPrg;
      if (lower.includes('chemkin')) cls = '$REACTION_BASE/data/mol/inputs/MoleculeChemkinClass.inp';
      else if (lower.includes('moldat')) cls = '$REACTION_BASE/data/mol/inputs/WarnatzMoldatClass.inp';
      else if (lower.includes('transfer')) cls = '$REACTION_BASE/data/mol/inputs/MoleculeTransferClass.inp';
      else if (lower.includes('benson')) cls = '$REACTION_BASE/data/mol/inputs/MoleculeBensonClass.inp';
      prgLines.push(`Read ${cls} ${inp} 0`);
    }
    if (inpFiles.some((f) => f.toLowerCase().includes('transfer'))) {
      prgLines.push('RunAlgorithm MoveIt 0');
    }
    for (const r of rxnFiles) {
      prgLines.push(`ReadRxn Reaction Molecule ${r} More`);
    }
    prgLines.push('END');
    prgScript = prgLines.join('\n') + '\n';
  }

  return {
    category: cleanCat,
    name: cleanName,
    relDir: `${subDir}/${cleanName}`,
    prgFileName: prgFileName || null,
    prgScript,
    files,
    fileNames,
    skipped
  };
}

/**
 * Generates a workspace-only `.prg` script for user-uploaded native AnalysisSuite files.
 */
function buildNativeImportPrg({
  importMode = 'instance_inp',
  classFilePath = '$REACTION_BASE/data/rxn/inputs/ReactionClass.inp',
  molType = 'Molecule',
  rxnType = 'Reaction',
  rxnMolType = 'Molecule',
  includeMoveIt = false,
  fileNames = [],
  customPrg = ''
}) {
  const cleanNames = (Array.isArray(fileNames) ? fileNames : []).map((n) => path.basename(String(n || '').trim())).filter(Boolean);

  if (importMode === 'custom_prg') {
    return rewriteLegacyPrgForWorkspace(customPrg || 'END\n', cleanNames);
  }

  const lines = [];
  const sdfFiles = cleanNames.filter((f) => f.toLowerCase().endsWith('.sdf'));
  const classFiles = cleanNames.filter((f) => /class\.inp$/i.test(f));
  const dataInpFiles = cleanNames.filter((f) => f.toLowerCase().endsWith('.inp') && !/class\.inp$/i.test(f));
  const rxnFiles = cleanNames.filter((f) => f.toLowerCase().endsWith('.rxn'));
  const mechFiles = cleanNames.filter((f) => f.toLowerCase().endsWith('.mech'));

  if (importMode === 'mol_bundle') {
    for (const s of sdfFiles) {
      lines.push(`ReadMol ${molType} ${s} NoStore`);
    }
    for (const inp of dataInpFiles) {
      const lower = inp.toLowerCase();
      let cls = classFiles[0] || classFilePath;
      if (lower.includes('chemkin')) cls = '$REACTION_BASE/data/mol/inputs/MoleculeChemkinClass.inp';
      else if (lower.includes('moldat')) cls = '$REACTION_BASE/data/mol/inputs/WarnatzMoldatClass.inp';
      else if (lower.includes('transfer')) cls = '$REACTION_BASE/data/mol/inputs/MoleculeTransferClass.inp';
      else if (lower.includes('benson')) cls = '$REACTION_BASE/data/mol/inputs/MoleculeBensonClass.inp';
      lines.push(`Read ${cls} ${inp} 0`);
    }
    if (includeMoveIt || dataInpFiles.some((f) => f.toLowerCase().includes('transfer'))) {
      lines.push('RunAlgorithm MoveIt 0');
    }
  } else if (importMode === 'instance_inp') {
    const resolvedClass = classFiles[0] || classFilePath || '$REACTION_BASE/data/rxn/inputs/ReactionClass.inp';
    for (const inp of dataInpFiles) {
      lines.push(`Read ${resolvedClass} ${inp} 0`);
    }
    if (includeMoveIt) {
      lines.push('RunAlgorithm MoveIt 0');
    }
  } else if (importMode === 'rxn_file') {
    for (const s of sdfFiles) {
      lines.push(`ReadMol ${rxnMolType === 'SubStructure' ? 'Substructure' : 'Molecule'} ${s} NoStore`);
    }
    for (const r of rxnFiles) {
      lines.push(`ReadRxn ${rxnType} ${rxnMolType} ${r} More`);
    }
    for (const m of mechFiles) {
      lines.push(`ReadMech Mechanisms ${m}`);
    }
  }

  lines.push('END');
  return lines.join('\n') + '\n';
}

module.exports = {
  CLASS_FILE_PRESETS,
  rewriteLegacyPrgForWorkspace,
  listNativeImportCatalog,
  loadBundledDataset,
  buildNativeImportPrg
};
