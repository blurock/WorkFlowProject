const test = require('node:test');
const assert = require('node:assert/strict');
const {
  buildFindPathsInputs,
  parseProjectMechanismsOutput,
  parseMechanismInspectOutput,
  parseMechanismPathsOutput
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
    'butane\t4',
    'oxygen\t18',
    '1-butyl-radical\t3',
    '=== MECHANISM REACTIONS ===',
    'H-Abs-1\tbutane + oxygen = 1-butyl-radical + peroxyl-radical\treversible',
    '=== END MECHANISM INSPECT ==='
  ].join('\n');

  const insp = parseMechanismInspectOutput(inspectOut);
  assert.equal(insp.mechanism, 'ButaneCyclic');
  assert.equal(insp.molecules.length, 3);
  assert.equal(insp.molecules[1].branchCount, 18);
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
