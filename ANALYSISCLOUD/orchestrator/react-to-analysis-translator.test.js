const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const {
  parseReactSdf,
  parseReactThermo,
  parseReactGeneratedMech,
  parseReactMdlRxn,
  translateForAnalysisSuite
} = require('./react-to-analysis-translator');

const WORKSPACE_ROOT = path.resolve(__dirname, '../..');

test('parseReactSdf handles all 3 dialects (M END-only, M END+$$$$, and $$$$-only) with verbatim names', () => {
  // 1. Real REACT generated SDF (M END-only, no $$$$)
  const reactGenSdf = fs.readFileSync(
    path.join(WORKSPACE_ROOT, 'REACTCLOUD/data/mechanisms/generated/butane-HAbstractionBySimpleRadical1.sdf'),
    'utf8'
  );
  const parsedGen = parseReactSdf(reactGenSdf);
  assert.ok(parsedGen.records.length >= 10, `Expected >=10 molecules, got ${parsedGen.records.length}`);
  assert.equal(parsedGen.records[0].name, 'butane');
  assert.equal(parsedGen.records[1].name, 'ethenyl-radical');
  assert.equal(parsedGen.records[2].name, 'ethyl-radical');

  // 2. Real REACT TestPatts.sdf (M END + $$$$)
  const testPattsSdf = fs.readFileSync(
    path.join(WORKSPACE_ROOT, 'REACTCLOUD/data/rxn/TestPatts.sdf'),
    'utf8'
  );
  const parsedPatts = parseReactSdf(testPattsSdf);
  assert.equal(parsedPatts.records.length, 2);
  assert.equal(parsedPatts.records[0].name, 'CNRadical');
  assert.equal(parsedPatts.records[1].name, 'HCN');

  // 3. Real REACTION C0CO/structure.sdf ($$$$-only, no M END)
  const reactionSdf = fs.readFileSync(
    path.join(WORKSPACE_ROOT, 'ANALYSISCLOUD/REACTION/data/mol/sets/C0CO/structure.sdf'),
    'utf8'
  );
  const parsedReaction = parseReactSdf(reactionSdf);
  assert.equal(parsedReaction.records.length, 8);
  assert.equal(parsedReaction.records[0].name, 'hydrogen-radical');
  assert.equal(parsedReaction.records[1].name, 'hydrogen');
  // Verbatim name preserved (no aliasing oxygen-radical -> oxygen-atom)
  assert.equal(parsedReaction.records[2].name, 'oxygen-radical');
});

test('translateForAnalysisSuite(molecules) produces uniform $$$$ SDF, chemkin.inp, and transfer.prg', () => {
  const sdfText = fs.readFileSync(
    path.join(WORKSPACE_ROOT, 'REACTCLOUD/data/mechanisms/generated/butane-HAbstractionBySimpleRadical1.sdf'),
    'utf8'
  );
  const thmText = fs.readFileSync(
    path.join(WORKSPACE_ROOT, 'REACTCLOUD/data/mechanisms/generated/butane-HighTemperatureRadical.thm'),
    'utf8'
  );
  const corrsText = [
    'butane C4H10',
    'ethenyl-radical C2H3',
    'ethyl-radical C2H5',
    'hydrogen-peroxide H2O2',
    'hydrogen-radical H',
    'hydroxyl-radical OH',
    'oxygen-radical O',
    'oxygen O2'
  ].join('\n');

  const res = translateForAnalysisSuite({
    objectType: 'molecules',
    rootName: 'ButaneMols',
    sdfText,
    thmText,
    corrsText
  });

  assert.equal(res.objectType, 'molecules');
  assert.ok(res.files['ButaneMols.sdf'].includes('$$$$'));
  assert.ok(!res.files['ButaneMols.sdf'].includes('M  END'));
  assert.ok(res.files['ButaneMols-chemkin.inp'].includes('Instance: 1 butane butane'));
  assert.ok(res.files['ButaneMols-chemkin.inp'].includes('oxygen-radical'));
  assert.ok(res.prgScript.includes('ReadMol Molecule ButaneMols.sdf'));
  assert.ok(res.prgScript.includes('RunAlgorithm MoveIt 0'));
  assert.ok(res.prgScript.includes('Store Molecule Molecule InstanceNameList'));
  assert.ok(res.report.thermoMatchedCount >= 8);
});

test('translateForAnalysisSuite(substructures) produces Substructure SDF and transfer.prg', () => {
  const sdfText = fs.readFileSync(
    path.join(WORKSPACE_ROOT, 'REACTCLOUD/data/rxn/TestPatts.sdf'),
    'utf8'
  );
  const res = translateForAnalysisSuite({
    objectType: 'substructures',
    rootName: 'CNPatterns',
    sdfText
  });
  assert.equal(res.report.substructureCount, 2);
  assert.deepEqual(res.report.substructureNames, ['CNRadical', 'HCN']);
  assert.ok(res.prgScript.includes('ReadMol Substructure CNPatterns.sdf'));
});

test('translateForAnalysisSuite(reaction_patterns) parses real MDL $RXN into substructures + ReadRxn', () => {
  const rxnText = fs.readFileSync(
    path.join(WORKSPACE_ROOT, 'REACTCLOUD/data/rxn/AldehydeHAbstraction.rxn'),
    'utf8'
  );
  const parsed = parseReactMdlRxn(rxnText);
  assert.equal(parsed.reactantCount, 2);
  assert.equal(parsed.productCount, 2);

  const res = translateForAnalysisSuite({
    objectType: 'reaction_patterns',
    rootName: 'AldehydeHAbs',
    rxnText,
    forward: { A: 2.5e12, n: 0.5, Ea: 45.0 }
  });

  assert.equal(res.report.patternCount, 1);
  assert.equal(res.report.extractedSubstructureCount, 4);
  assert.ok(res.files['AldehydeHAbs-substructures.sdf'].includes('AldehydeHAbs_R1'));
  assert.ok(res.files['AldehydeHAbs.rxn'].includes('AldehydeHAbs  AldehydeHAbs_R1 + AldehydeHAbs_R2 = AldehydeHAbs_P1 + AldehydeHAbs_P2'));
  assert.ok(res.prgScript.includes('ReadMol Substructure AldehydeHAbs-substructures.sdf'));
  assert.ok(res.prgScript.includes('ReadRxn Patterns SubStructure AldehydeHAbs.rxn More'));
});

test('translateForAnalysisSuite(mechanism_generated & mechanism_catalog) handles real REACT butane mechanism', () => {
  const mechText = fs.readFileSync(
    path.join(WORKSPACE_ROOT, 'REACTCLOUD/data/mechanisms/generated/butane-CyclicEtherFromQOOH.mech'),
    'utf8'
  );
  const sdfText = fs.readFileSync(
    path.join(WORKSPACE_ROOT, 'REACTCLOUD/data/mechanisms/generated/butane-HAbstractionBySimpleRadical1.sdf'),
    'utf8'
  );
  const thmText = fs.readFileSync(
    path.join(WORKSPACE_ROOT, 'REACTCLOUD/data/mechanisms/generated/butane-HighTemperatureRadical.thm'),
    'utf8'
  );
  const corrsText = [
    'butane C4H10',
    'ethenyl-radical C2H3',
    'ethyl-radical C2H5',
    'hydrogen-peroxide H2O2',
    'hydrogen-radical H',
    'hydroxyl-radical OH',
    'oxygen O2',
    'oxygen-radical O',
    'peroxyl-radical HO2'
  ].join('\n');

  const parsedMech = parseReactGeneratedMech(mechText);
  assert.equal(parsedMech.classCoefficients.size, 18);
  assert.equal(parsedMech.reactionClasses.length, 18);

  // Path A: InputGenerated (must have exact 10 parameters in InputGenerated.inp!)
  const genRes = translateForAnalysisSuite({
    objectType: 'mechanism_generated',
    rootName: 'ButaneCyclic',
    mechText,
    sdfText,
    thmText,
    corrsText
  });
  assert.equal(genRes.report.reactionClassCount, 18);
  assert.ok(genRes.report.reactionCount >= 20);
  assert.ok(genRes.files['InputGenerated.inp'].includes('StandardMoleculeSummary'));
  assert.ok(genRes.prgScript.includes('RunAlgorithm InputGenerated 0'));
  const alignedThm = parseReactThermo(genRes.files['ButaneCyclic.thm']);
  const alignedSdf = parseReactSdf(genRes.files['ButaneCyclic.sdf']);
  assert.equal(alignedThm.blocks.length, alignedSdf.records.length);

  // Path B: Catalog (.rxn with multiplicity-scaled Forward A + ReadMech .mech)
  const catRes = translateForAnalysisSuite({
    objectType: 'mechanism_catalog',
    rootName: 'ButaneCatalog',
    mechText,
    sdfText,
    thmText,
    corrsText
  });
  // Multiplicity 6 * 4.17e12 = 2.502e13 for H-Abstraction-Oxygen-Primary[0]
  assert.ok(catRes.files['ButaneCatalog.rxn'].includes('ButaneCatalog-H-Abstraction-Oxygen-Primary[0]  butane + oxygen = peroxyl-radical + 1-butyl-radical'));
  assert.ok(catRes.files['ButaneCatalog.rxn'].includes('25020000000000') || catRes.files['ButaneCatalog.rxn'].includes('2.502e+13'));
  assert.ok(catRes.files['ButaneCatalog.mech'].startsWith('ButaneCatalog\n'));
  assert.ok(catRes.prgScript.includes('ReadRxn Reaction Molecule ButaneCatalog.rxn More'));
  assert.ok(catRes.prgScript.includes('ReadMech Mechanisms ButaneCatalog.mech'));
});

test('translateForAnalysisSuite(reaction_patterns) handles DB patternsList + substructures sdfText', () => {
  const subsSdf = fs.readFileSync(
    path.join(WORKSPACE_ROOT, 'REACTCLOUD/data/rxn/TestPatts.sdf'),
    'utf8'
  );
  const res = translateForAnalysisSuite({
    objectType: 'reaction_patterns',
    rootName: 'DbPatterns_2',
    sdfText: subsSdf,
    patternsList: [
      {
        name: 'H-Abstraction-Test',
        reactants: ['methyl-radical', 'aldehyde-group'],
        products: ['methane', 'acyl-radical'],
        forward: { A: 1.5e12, n: 0.0, Ea: 35.2 },
        reverse: null,
        reference: '[REACTPattern:H-Abstraction-Test]'
      }
    ]
  });

  assert.equal(res.report.patternCount, 1);
  assert.ok(res.report.extractedSubstructureCount > 0);
  assert.ok(res.files['DbPatterns_2-substructures.sdf']);
  assert.ok(res.files['DbPatterns_2.rxn'].includes('H-Abstraction-Test  methyl-radical + aldehyde-group = methane + acyl-radical'));
  assert.ok(res.prgScript.includes('ReadMol Substructure DbPatterns_2-substructures.sdf'));
  assert.ok(res.prgScript.includes('ReadRxn Patterns SubStructure DbPatterns_2.rxn More'));
});
