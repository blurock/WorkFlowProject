const test = require('node:test');
const assert = require('node:assert/strict');
const {
  buildFindPathsInputs,
  parseProjectMechanismsOutput,
  parseMechanismInspectOutput,
  parseMechanismPathsOutput,
  parseCarbonCountFromChemkinFormula,
  parseCarbonCountsFromThmAndCorrs,
  enrichInspectedMoleculesWithSpeciesMeta
} = require('./mechanism-paths-helper');

test('buildFindPathsInputs builds valid FindPathsClass.inp, FindPaths.inp, and .prg', () => {
  const res = buildFindPathsInputs({
    mechanismName: 'ButaneCyclic',
    startType: 'Molecule',
    startNode: 'butane',
    pathType: 'ForwardPaths',
    maxIterations: 8,
    maxPaths: 500,
    maxSpeciesBranch: 10,
    excludeSpecies: ['oxygen', 'hydroxyl-radical'],
    includeReverse: true
  });

  assert.ok(res.files['FindPathsClass.inp'].includes('MaxSpeciesBranch Integer'));
  assert.ok(res.files['FindPathsClass.inp'].includes('ExcludeSpecies   KeyWords'));
  assert.ok(res.files['FindPaths.inp'].includes('ButaneCyclic\nMolecule\nbutane\nForwardPaths\n8\n500\n10\noxygen hydroxyl-radical END'));
  assert.ok(res.prgScript.includes('RunAlgorithm FindMechanismPathsWithReverse 0'));
});

test('parseProjectMechanismsOutput & parseMechanismInspectOutput parse C++ sections', () => {
  const listOut = [
    'some banner',
    '=== PROJECT MECHANISMS ===',
    'ButaneCyclic\t24\t31',
    'PropaneMech\t15\t18',
    '=== END PROJECT MECHANISMS ==='
  ].join('\n');

  const mechs = parseProjectMechanismsOutput(listOut);
  assert.deepEqual(mechs, [
    { name: 'ButaneCyclic', moleculeCount: 24, reactionCount: 31 },
    { name: 'PropaneMech', moleculeCount: 15, reactionCount: 18 }
  ]);

  const inspectOut = [
    '=== MECHANISM INSPECT ===',
    'Mechanism: ButaneCyclic',
    'TotalMolecules: 3',
    'TotalReactions: 1',
    '=== MECHANISM MOLECULES ===',
    'butane\t4\t4\tC4H10',
    'oxygen\t18\t0\tO2',
    '1-butyl-radical\t3\t4\tpC4H9',
    '=== MECHANISM REACTIONS ===',
    'H-Abs-1\tbutane + oxygen = 1-butyl-radical + peroxyl-radical\treversible',
    '=== END MECHANISM INSPECT ==='
  ].join('\n');

  const insp = parseMechanismInspectOutput(inspectOut);
  assert.equal(insp.mechanism, 'ButaneCyclic');
  assert.equal(insp.molecules.length, 3);
  assert.equal(insp.molecules[0].carbonCount, 4);
  assert.equal(insp.molecules[0].chemkinName, 'C4H10');
  assert.equal(insp.molecules[1].branchCount, 18);
  assert.equal(insp.molecules[1].carbonCount, 0);
  assert.equal(insp.molecules[1].chemkinName, 'O2');
  assert.equal(insp.reactions[0].reversible, true);
});

test('parseMechanismPathsOutput parses paths, cycles, high-branch hubs, and filtered end-of-path products', () => {
  const stdout = [
    '=== MECHANISM PATHS SUMMARY ===',
    'Mechanism: ButaneCyclic',
    'StartType: Molecule',
    'StartNode: butane',
    'PathType: ForwardPaths',
    'IncludeReverse: false',
    'MaxIterations: 8',
    'MaxPaths: 500',
    'MaxSpeciesBranch: 10',
    'TotalMolecules: 24',
    'TotalReactions: 31',
    'GraphMoleculeNodes: 22',
    'GraphReactionNodes: 31',
    'GraphEdges: 98',
    'HighBranchSpeciesCount: 2',
    'ExcludedSpeciesCount: 1',
    'StraightPathCount: 2',
    'CycleCount: 1',
    'EndOfPathMoleculeCount: 2',
    'FilteredEndOfPathMoleculeCount: 1',
    'Truncated: false',
    '=== HIGH BRANCH SPECIES ===',
    'hydroxyl-radical\t19',
    'oxygen\t14',
    '=== EXCLUDED SPECIES ===',
    'peroxyl-radical',
    '=== END OF PATH MOLECULES ===',
    '1-butene\tterminal',
    'peroxyl-radical\texcluded',
    '=== FILTERED END OF PATH MOLECULES ===',
    '1-butene',
    '=== STRAIGHT PATHS ===',
    'M:butane -> R:H-Abs-1 -> M:1-butyl-radical -> R:BetaScission -> M:1-butene',
    'M:butane -> R:H-Abs-1 -> M:peroxyl-radical',
    '=== CYCLES ===',
    'M:butane -> R:H-Abs-1 -> M:1-butyl-radical -> R:Rev:H-Abs-1',
    '=== END MECHANISM PATHS ==='
  ].join('\n');

  const parsed = parseMechanismPathsOutput(stdout);
  assert.equal(parsed.summary.mechanism, 'ButaneCyclic');
  assert.equal(parsed.summary.truncated, false);
  assert.equal(parsed.highBranchSpecies.length, 2);
  assert.equal(parsed.highBranchSpecies[0].name, 'hydroxyl-radical');
  assert.equal(parsed.highBranchSpecies[0].branchCount, 19);
  assert.deepEqual(parsed.filteredEndOfPathMolecules, ['1-butene']);
  assert.equal(parsed.endOfPathMolecules.length, 2);
  assert.equal(parsed.straightPaths.length, 2);
  assert.deepEqual(parsed.straightPaths[0][1], { type: 'reaction', name: 'H-Abs-1' });
  assert.equal(parsed.cycles.length, 1);
});

test('parseCarbonCountFromChemkinFormula & parseCarbonCountsFromThmAndCorrs parse 4(2A1,I3) cols 25-44', () => {
  assert.equal(parseCarbonCountFromChemkinFormula('C   4H  10    0    0'), 4);
  assert.equal(parseCarbonCountFromChemkinFormula('c   4h   9o   2    0'), 4);
  assert.equal(parseCarbonCountFromChemkinFormula('H   1O   2    0    0'), 0);
  assert.equal(parseCarbonCountFromChemkinFormula('O   2    0    0    0'), 0);
  assert.equal(parseCarbonCountFromChemkinFormula('CA  1O   1    0    0'), 0);

  const thmText = [
    'C4H10                   C   4H  10    0    0G   300.000  4000.0001500.000      1',
    ' 1.0 2.0 3.0 4.0 5.0    2',
    ' 1.0 2.0 3.0 4.0 5.0    3',
    ' 1.0 2.0 3.0 4.0        4',
    'pc4h9o2                 c   4h   9o   2    0G   300.000  5000.0001388.000      1',
    ' 1.0 2.0 3.0 4.0 5.0    2',
    ' 1.0 2.0 3.0 4.0 5.0    3',
    ' 1.0 2.0 3.0 4.0        4',
    'HO2                     H   1O   2    0    0G   300.000  5000.0001000.000      1',
    ' 1.0 2.0 3.0 4.0 5.0    2',
    ' 1.0 2.0 3.0 4.0 5.0    3',
    ' 1.0 2.0 3.0 4.0        4',
    'CH3O                    C   1H   3O   1    0G   300.000  3000.0001000.000      1',
    ' 1.0 2.0 3.0 4.0 5.0    2',
    ' 1.0 2.0 3.0 4.0 5.0    3',
    ' 1.0 2.0 3.0 4.0        4'
  ].join('\n');

  const corrsText = [
    '',
    'butane   C4H10',
    '1-butylperoxy-radical   pc4h9o2',
    'peroxyl-radical   HO2',
    'methoxy-radical   CH3O',
    'END'
  ].join('\n');

  const meta = parseCarbonCountsFromThmAndCorrs(thmText, corrsText);
  assert.equal(meta.byNormalName['butane'].carbonCount, 4);
  assert.equal(meta.byNormalName['1-butylperoxy-radical'].carbonCount, 4);
  assert.equal(meta.byNormalName['peroxyl-radical'].carbonCount, 0);
  assert.equal(meta.byNormalName['methoxy-radical'].carbonCount, 1);

  const enriched = enrichInspectedMoleculesWithSpeciesMeta(
    [
      { name: 'butane', branchCount: 2, carbonCount: -1, chemkinName: '' },
      { name: '1-butylperoxy-radical', branchCount: 4, carbonCount: -1, chemkinName: '' },
      { name: 'peroxyl-radical', branchCount: 2, carbonCount: -1, chemkinName: '' }
    ],
    meta
  );
  assert.deepEqual(
    enriched.map((m) => [m.name, m.carbonCount, m.chemkinName]),
    [
      ['butane', 4, 'C4H10'],
      ['1-butylperoxy-radical', 4, 'pc4h9o2'],
      ['peroxyl-radical', 0, 'HO2']
    ]
  );
});
