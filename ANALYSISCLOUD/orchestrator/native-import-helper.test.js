const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const {
  rewriteLegacyPrgForWorkspace,
  listNativeImportCatalog,
  loadBundledDataset,
  buildNativeImportPrg
} = require('./native-import-helper');

const REACTION_BASE = path.resolve(__dirname, '../REACTION');

test('rewriteLegacyPrgForWorkspace rewrites /home/reaction/cvs/Reaction paths, adds NoStore, and strips Store', () => {
  const legacy = [
    'ReadMol Molecule /home/reaction/cvs/Reaction/data/mol/sets/C1HO/structure.sdf',
    'Read /home/reaction/cvs/Reaction/data/mol/inputs/MoleculeChemkinClass.inp /home/reaction/cvs/Reaction/data/mol/sets/C1HO/chemkin.inp 0',
    'RunAlgorithm MoveIt 0',
    'Store Molecule Molecule InstanceNameList',
    'END'
  ].join('\n');

  const out = rewriteLegacyPrgForWorkspace(legacy, ['structure.sdf', 'chemkin.inp']);
  assert.ok(out.includes('ReadMol Molecule structure.sdf NoStore'));
  assert.ok(out.includes('Read $REACTION_BASE/data/mol/inputs/MoleculeChemkinClass.inp chemkin.inp 0'));
  assert.ok(out.includes('RunAlgorithm MoveIt 0'));
  assert.ok(!out.includes('Store Molecule'));
});

test('listNativeImportCatalog discovers REACTION class presets and bundled C1CO & barbieri sets', () => {
  const catalog = listNativeImportCatalog(REACTION_BASE);
  assert.ok(catalog.classPresets.some((p) => p.id === 'mol_chemkin' && p.exists));
  assert.ok(catalog.classPresets.some((p) => p.id === 'rxn_class' && p.exists));
  assert.ok(catalog.bundledDatasets.some((d) => d.category === 'mol_sets' && d.name === 'C1CO' && d.hasPrg));
  assert.ok(catalog.bundledDatasets.some((d) => d.category === 'rxn_sets' && d.name === 'barbieri' && d.hasInp));
});

test('loadBundledDataset loads C1CO with rewritten .prg and barbieri with ReactionClass.inp Read lines', () => {
  const c1co = loadBundledDataset(REACTION_BASE, 'mol_sets', 'C1CO');
  assert.ok(c1co.files['structure.sdf']);
  assert.ok(c1co.files['chemkin.inp']);
  assert.ok(c1co.prgScript.includes('ReadMol Molecule structure.sdf NoStore'));
  assert.ok(!c1co.prgScript.includes('/home/reaction/cvs/Reaction'));
  assert.ok(!c1co.prgScript.includes('Store Molecule'));

  const barbieri = loadBundledDataset(REACTION_BASE, 'rxn_sets', 'barbieri');
  assert.ok(barbieri.files['barbieri-C0.inp']);
  assert.ok(barbieri.prgScript.includes('Read $REACTION_BASE/data/rxn/inputs/ReactionClass.inp barbieri-C0.inp 0'));
});

test('buildNativeImportPrg builds clean workspace-only scripts for instance_inp, mol_bundle, and rxn_file', () => {
  const instPrg = buildNativeImportPrg({
    importMode: 'instance_inp',
    classFilePath: '$REACTION_BASE/data/rxn/inputs/ReactionClass.inp',
    fileNames: ['barbieri-C0.inp', 'barbieri-C1.inp']
  });
  assert.ok(instPrg.includes('Read $REACTION_BASE/data/rxn/inputs/ReactionClass.inp barbieri-C0.inp 0'));
  assert.ok(instPrg.includes('Read $REACTION_BASE/data/rxn/inputs/ReactionClass.inp barbieri-C1.inp 0'));

  const molPrg = buildNativeImportPrg({
    importMode: 'mol_bundle',
    fileNames: ['structure.sdf', 'chemkin.inp', 'MoleculeTransfer.inp']
  });
  assert.ok(molPrg.includes('ReadMol Molecule structure.sdf NoStore'));
  assert.ok(molPrg.includes('Read $REACTION_BASE/data/mol/inputs/MoleculeChemkinClass.inp chemkin.inp 0'));
  assert.ok(molPrg.includes('RunAlgorithm MoveIt 0'));
});
