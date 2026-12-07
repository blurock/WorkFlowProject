/**
 * Mechanism Graph Path & Cycle Analysis Helper (AnalysisCloud Orchestrator)
 *
 * Builds `.inp` / `.prg` files for RxnDataFindMechanismPaths inside Reaction.exe
 * and parses structured stdout sections into typed JSON for REACTInterface.
 */

const VALID_PATH_TYPES = ['ForwardPaths', 'FullPaths', 'OnlyCycles', 'AllPaths', 'Inspect', 'ListMechanisms'];

function sanitizeToken(raw, fallback = 'None') {
  const s = String(raw ?? '')
    .trim()
    .replace(/\s+/g, '_');
  return s || fallback;
}

function buildFindPathsInputs({
  mechanismName = 'None',
  startType = 'Molecule',
  startNode = 'None',
  pathType = 'ForwardPaths',
  maxIterations = 8,
  maxPaths = 500,
  maxSpeciesBranch = 10,
  excludeSpecies = [],
  includeReverse = false
} = {}) {
  const cleanPathType = VALID_PATH_TYPES.includes(pathType) ? pathType : 'ForwardPaths';
  const cleanStartType = startType === 'Reaction' ? 'Reaction' : 'Molecule';
  const cleanMech = sanitizeToken(mechanismName, 'None');
  const cleanStartNode = sanitizeToken(startNode, 'None');

  const cleanMaxIter = Number.isFinite(Number(maxIterations)) ? Math.trunc(Number(maxIterations)) : 8;
  const cleanMaxPaths = Number.isFinite(Number(maxPaths)) ? Math.trunc(Number(maxPaths)) : 500;
  const cleanMaxBranch = Number.isFinite(Number(maxSpeciesBranch)) ? Math.trunc(Number(maxSpeciesBranch)) : 10;

  const cleanExcludes = Array.isArray(excludeSpecies)
    ? Array.from(new Set(excludeSpecies.map((s) => String(s || '').trim()).filter(Boolean)))
    : [];

  const classInp = [
    'ObjectClasses:',
    'END',
    'ClassNamePairs:',
    'Mechanism        String',
    'StartType        String',
    'StartNode        String',
    'PathType         String',
    'MaxIterations    Integer',
    'MaxPaths         Integer',
    'MaxSpeciesBranch Integer',
    'ExcludeSpecies   KeyWords',
    'END',
    '%% -------------------------------------------------',
    'ObjectClasses:',
    'END',
    '%% -------------------------------------------------',
    'ClassNamePairs:',
    'END',
    '%% -------------------------------------------------'
  ].join('\n') + '\n';

  const excludeLine = cleanExcludes.length > 0 ? `${cleanExcludes.join(' ')} END` : 'END';

  const dataInp = [
    'FindPathsInput   1   Mechanism Path Analysis Parameters',
    'Attributes:',
    cleanMech,
    cleanStartType,
    cleanStartNode,
    cleanPathType,
    String(cleanMaxIter),
    String(cleanMaxPaths),
    String(cleanMaxBranch),
    excludeLine,
    '%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%',
    'END'
  ].join('\n') + '\n';

  const algName = includeReverse ? 'FindMechanismPathsWithReverse' : 'FindMechanismPaths';
  const prgScript = [
    'Read FindPathsClass.inp FindPaths.inp 0',
    `RunAlgorithm ${algName} 0`,
    'END'
  ].join('\n') + '\n';

  return {
    prgScript,
    files: {
      'FindPathsClass.inp': classInp,
      'FindPaths.inp': dataInp,
      'find-paths.prg': prgScript
    }
  };
}

function extractSectionLines(stdout, startMarker, endMarkers = []) {
  const lines = String(stdout || '').replace(/\r\n/g, '\n').split('\n');
  let capturing = false;
  const out = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed === startMarker) {
      capturing = true;
      continue;
    }
    if (capturing) {
      if (trimmed.startsWith('=== ') && (endMarkers.length === 0 || endMarkers.includes(trimmed))) {
        break;
      }
      if (trimmed.length > 0) {
        out.push(trimmed);
      }
    }
  }
  return out;
}

function parsePathLine(line) {
  return String(line || '')
    .split(/\s*->\s*/)
    .map((tok) => tok.trim())
    .filter(Boolean)
    .map((tok) => {
      if (tok.startsWith('R:')) {
        return { type: 'reaction', name: tok.slice(2).trim() };
      }
      if (tok.startsWith('M:')) {
        return { type: 'molecule', name: tok.slice(2).trim() };
      }
      return { type: 'molecule', name: tok };
    });
}

function parseProjectMechanismsOutput(stdout) {
  const lines = extractSectionLines(stdout, '=== PROJECT MECHANISMS ===');
  const mechanisms = [];
  for (const line of lines) {
    const parts = line.split('\t');
    if (parts.length >= 1 && parts[0].trim()) {
      mechanisms.push({
        name: parts[0].trim(),
        moleculeCount: Number(parts[1]) || 0,
        reactionCount: Number(parts[2]) || 0
      });
    }
  }
  return mechanisms;
}

function parseMechanismInspectOutput(stdout) {
  const headerLines = extractSectionLines(stdout, '=== MECHANISM INSPECT ===');
  const meta = {};
  for (const line of headerLines) {
    const idx = line.indexOf(':');
    if (idx > 0) {
      meta[line.slice(0, idx).trim()] = line.slice(idx + 1).trim();
    }
  }

  const molLines = extractSectionLines(stdout, '=== MECHANISM MOLECULES ===');
  const molecules = molLines
    .map((line) => {
      const [name, cnt, cCount, chemkin] = line.split('\t');
      const parsedCarbon =
        cCount !== undefined && cCount.trim() !== '' && Number.isFinite(Number(cCount))
          ? Number(cCount)
          : -1;
      return {
        name: (name || '').trim(),
        branchCount: Number(cnt) || 0,
        carbonCount: parsedCarbon,
        chemkinName: (chemkin || '').trim()
      };
    })
    .filter((m) => m.name);

  const rxnLines = extractSectionLines(stdout, '=== MECHANISM REACTIONS ===');
  const reactions = rxnLines
    .map((line) => {
      const [name, equation, rev] = line.split('\t');
      return {
        name: (name || '').trim(),
        equation: (equation || '').trim(),
        reversible: (rev || '').trim() === 'reversible'
      };
    })
    .filter((r) => r.name);

  return {
    mechanism: meta.Mechanism || '',
    totalMolecules: Number(meta.TotalMolecules) || molecules.length,
    totalReactions: Number(meta.TotalReactions) || reactions.length,
    molecules,
    reactions
  };
}

/**
 * Parse carbon atom count from the CHEMKIN NASA-7 line-1 atomic makeup field:
 * characters 25-44 (1-based) = 0-based indices 24..43, Fortran format 4(2A1,I3)
 * (four 5-char slots: 2-char element symbol + 3-char integer count).
 * If C is not listed in any slot, returns 0.
 */
function parseCarbonCountFromChemkinFormula(formula20) {
  const field = String(formula20 || '');
  let carbons = 0;
  for (let slot = 0; slot < 4; slot++) {
    const start = slot * 5;
    if (start >= field.length) break;
    const sym = field.slice(start, start + 2).trim().toUpperCase();
    const countStr = field.slice(start + 2, start + 5).trim();
    const count = parseInt(countStr, 10);
    if (sym === 'C' && Number.isFinite(count) && count > 0) {
      carbons += count;
    }
  }
  return carbons;
}

/**
 * Map normal species names -> CHEMKIN names (from .corrs) and parse carbon counts
 * from the CHEMKIN .thm file (line 1 characters 25-44, format 4(2A1,I3)).
 */
function parseCarbonCountsFromThmAndCorrs(thmText = '', corrsText = '') {
  const byChemkinLower = new Map(); // chemkinLower -> { chemkinName, carbonCount }

  const thmLines = String(thmText || '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n');

  let i = 0;
  while (i < thmLines.length) {
    const line = thmLines[i];
    const trimmed = line.trim();
    if (
      !trimmed ||
      trimmed.startsWith('!') ||
      trimmed.startsWith('%') ||
      /^THERM(O)?(\s+ALL)?$/i.test(trimmed) ||
      /^END$/i.test(trimmed)
    ) {
      i++;
      continue;
    }
    // Skip global temperature header line (e.g. "300.000  1000.000  5000.000")
    if (/^\s*\d+(\.\d+)?\s+\d+(\.\d+)?\s+\d+(\.\d+)?\s*$/.test(line)) {
      i++;
      continue;
    }
    const speciesName = line.slice(0, 18).trim();
    if (speciesName && line.length >= 26) {
      // Characters 25-44 (1-based) == slice(24, 44) (0-based)
      const formulaField = line.slice(24, 44);
      const carbonCount = parseCarbonCountFromChemkinFormula(formulaField);
      const key = speciesName.toLowerCase();
      if (!byChemkinLower.has(key)) {
        byChemkinLower.set(key, { chemkinName: speciesName, carbonCount });
      }
      i += 4;
    } else {
      i++;
    }
  }

  // Parse .corrs (normalName  chemkinName), handling END, blank lines, comments, no trailing newline
  const byNormalName = {}; // normalName -> { chemkinName, carbonCount }
  const corrsLines = String(corrsText || '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n');

  for (const rawLine of corrsLines) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('%') || trimmed.startsWith('#') || trimmed.startsWith('!')) continue;
    if (trimmed === 'END') break;
    const parts = trimmed.split(/\s+/);
    if (parts.length < 2) continue;
    const normalName = parts[0];
    const chemkinName = parts[1];
    const thmEntry = byChemkinLower.get(chemkinName.toLowerCase());
    byNormalName[normalName] = {
      chemkinName,
      carbonCount: thmEntry ? thmEntry.carbonCount : -1
    };
  }

  // Also include direct CHEMKIN species names as fallback entries
  const byChemkinName = {};
  for (const [, entry] of byChemkinLower.entries()) {
    byChemkinName[entry.chemkinName] = {
      chemkinName: entry.chemkinName,
      carbonCount: entry.carbonCount
    };
  }

  return { byNormalName, byChemkinName };
}

function enrichInspectedMoleculesWithSpeciesMeta(molecules, speciesMeta) {
  if (!Array.isArray(molecules) || !speciesMeta) return molecules;
  const byNormal = speciesMeta.byNormalName || {};
  const byChemkin = speciesMeta.byChemkinName || {};

  const normalLowerMap = new Map();
  for (const [k, v] of Object.entries(byNormal)) {
    normalLowerMap.set(k.toLowerCase(), v);
  }
  const chemkinLowerMap = new Map();
  for (const [k, v] of Object.entries(byChemkin)) {
    chemkinLowerMap.set(k.toLowerCase(), v);
  }

  return molecules.map((m) => {
    const match =
      byNormal[m.name] ||
      normalLowerMap.get(m.name.toLowerCase()) ||
      (m.chemkinName ? chemkinLowerMap.get(m.chemkinName.toLowerCase()) : null) ||
      chemkinLowerMap.get(m.name.toLowerCase()) ||
      null;

    if (!match) return m;
    return {
      ...m,
      carbonCount: match.carbonCount >= 0 ? match.carbonCount : m.carbonCount,
      chemkinName: match.chemkinName || m.chemkinName || ''
    };
  });
}

function parseMechanismPathsOutput(stdout) {
  const summaryLines = extractSectionLines(stdout, '=== MECHANISM PATHS SUMMARY ===');
  const rawSummary = {};
  for (const line of summaryLines) {
    const idx = line.indexOf(':');
    if (idx > 0) {
      rawSummary[line.slice(0, idx).trim()] = line.slice(idx + 1).trim();
    }
  }

  const highBranchSpecies = extractSectionLines(stdout, '=== HIGH BRANCH SPECIES ===')
    .map((line) => {
      const [name, cnt] = line.split('\t');
      return { name: (name || '').trim(), branchCount: Number(cnt) || 0 };
    })
    .filter((s) => s.name)
    .sort((a, b) => b.branchCount - a.branchCount || a.name.localeCompare(b.name));

  const excludedSpecies = extractSectionLines(stdout, '=== EXCLUDED SPECIES ===');

  const endOfPathMolecules = extractSectionLines(stdout, '=== END OF PATH MOLECULES ===')
    .map((line) => {
      const [name, rawStatus] = line.split('\t');
      const s = (rawStatus || 'terminal').trim();
      const status = s === 'excluded' ? 'excluded' : (s === 'depth-limit' ? 'depth-limit' : 'terminal');
      return {
        name: (name || '').trim(),
        status
      };
    })
    .filter((m) => m.name);

  const filteredEndOfPathMolecules = extractSectionLines(stdout, '=== FILTERED END OF PATH MOLECULES ===');

  const straightPaths = extractSectionLines(stdout, '=== STRAIGHT PATHS ===')
    .map(parsePathLine)
    .filter((steps) => steps.length > 0);

  const cycles = extractSectionLines(stdout, '=== CYCLES ===')
    .map(parsePathLine)
    .filter((steps) => steps.length > 0);

  return {
    summary: {
      mechanism: rawSummary.Mechanism || '',
      startType: rawSummary.StartType || 'Molecule',
      startNode: rawSummary.StartNode || '',
      pathType: rawSummary.PathType || 'ForwardPaths',
      includeReverse: rawSummary.IncludeReverse === 'true',
      maxIterations: Number(rawSummary.MaxIterations ?? 8),
      maxPaths: Number(rawSummary.MaxPaths ?? 500),
      maxSpeciesBranch: Number(rawSummary.MaxSpeciesBranch ?? 10),
      totalMolecules: Number(rawSummary.TotalMolecules ?? 0),
      totalReactions: Number(rawSummary.TotalReactions ?? 0),
      graphMoleculeNodes: Number(rawSummary.GraphMoleculeNodes ?? 0),
      graphReactionNodes: Number(rawSummary.GraphReactionNodes ?? 0),
      graphEdges: Number(rawSummary.GraphEdges ?? 0),
      highBranchSpeciesCount: Number(rawSummary.HighBranchSpeciesCount ?? highBranchSpecies.length),
      excludedSpeciesCount: Number(rawSummary.ExcludedSpeciesCount ?? excludedSpecies.length),
      straightPathCount: Number(rawSummary.StraightPathCount ?? straightPaths.length),
      cycleCount: Number(rawSummary.CycleCount ?? cycles.length),
      endOfPathMoleculeCount: Number(rawSummary.EndOfPathMoleculeCount ?? endOfPathMolecules.length),
      filteredEndOfPathMoleculeCount: Number(
        rawSummary.FilteredEndOfPathMoleculeCount ?? filteredEndOfPathMolecules.length
      ),
      truncated: rawSummary.Truncated === 'true'
    },
    highBranchSpecies,
    excludedSpecies,
    endOfPathMolecules,
    filteredEndOfPathMolecules,
    straightPaths,
    cycles
  };
}

module.exports = {
  VALID_PATH_TYPES,
  buildFindPathsInputs,
  parseProjectMechanismsOutput,
  parseMechanismInspectOutput,
  parseMechanismPathsOutput,
  parseCarbonCountFromChemkinFormula,
  parseCarbonCountsFromThmAndCorrs,
  enrichInspectedMoleculesWithSpeciesMeta
};
