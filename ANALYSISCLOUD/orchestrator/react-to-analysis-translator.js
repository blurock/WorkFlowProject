/**
 * REACTCLOUD -> AnalysisSuite ("Transfer to AnalysisSuite") Format Translator
 *
 * Pure, deterministic translation layer converting ALL REACTCLOUD database
 * objects and generated mechanism bundles into AnalysisSuite (`Reaction.exe`)
 * compatible files and `.prg` command scripts.
 *
 * Supported Workspace Transfer Object Types (all load strictly into project .save Instances & Attributes):
 *   1. `molecules`            - .sdf (+ optional .thm & .corrs) -> ReadMol NoStore (+ MoveIt) -> workspace .save
 *   2. `substructures`        - .sdf -> ReadMol Substructure NoStore -> workspace .save
 *   3. `reactions`            - REACT .mech or JSON reactions (+ optional bundled molecules .sdf) -> ReadRxn -> workspace .save
 *   4. `reaction_patterns`    - MDL $RXN or JSON patterns -> ReadMol Substructure NoStore + ReadRxn Patterns -> workspace .save
 *   5. `mechanism_generated`  - REACT generated/combined (.mech + .sdf + .thm + .corrs) -> InputGenerated -> workspace .save
 *
 * Design Rule: Molecule names are preserved verbatim (no automatic aliasing).
 */

const TRANSFER_OBJECT_TYPES = [
  'molecules',
  'substructures',
  'reactions',
  'reaction_patterns',
  'mechanism_generated'
];

const DEFAULT_LITERATURE_REF =
  'REACTCloud.Transfer Transfer to AnalysisSuite ; REACTCloud ; Transferred from REACTCLOUD database';

function normalizeNewlines(text) {
  return String(text || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
}

function sanitizeRootName(raw, fallback = 'Transferred') {
  const clean = String(raw || '')
    .trim()
    .replace(/[^A-Za-z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return clean || fallback;
}

// =============================================================================
// 1. SDF / MOL Parser & Emitter (All 3 Dialects: $$$$, M END-only, V2000 SDF)
// =============================================================================
function parseReactSdf(sdfText, { preserveLeadingBlankLine = false } = {}) {
  const lines = normalizeNewlines(sdfText).split('\n');
  const records = [];
  const warnings = [];
  let i = 0;

  while (i < lines.length) {
    // Skip blank lines between SDF records (but preserve intentional blank line-1 title in MDL $MOL blocks)
    if (!preserveLeadingBlankLine || records.length > 0) {
      while (i < lines.length && lines[i].trim() === '') i++;
    }
    if (i >= lines.length) break;

    if (i + 3 >= lines.length) {
      warnings.push(`Trailing incomplete SDF header at line ${i + 1}`);
      break;
    }

    const line1 = lines[i];
    const line2 = lines[i + 1];
    const line3 = lines[i + 2];
    const countsLine = lines[i + 3];

    const numAtoms = parseInt(countsLine.slice(0, 3).trim(), 10);
    const numBonds = parseInt(countsLine.slice(3, 6).trim(), 10);
    if (Number.isNaN(numAtoms) || Number.isNaN(numBonds) || numAtoms < 0 || numBonds < 0) {
      warnings.push(`Could not parse atom/bond counts at line ${i + 4}: '${countsLine}'`);
      break;
    }

    const atomStart = i + 4;
    const bondStart = atomStart + numAtoms;
    const propStart = bondStart + numBonds;
    if (propStart > lines.length) {
      warnings.push(`Truncated atom/bond block for record starting at line ${i + 1}`);
      break;
    }

    const atomLines = lines.slice(atomStart, bondStart);
    const bondLines = lines.slice(bondStart, propStart);
    const mLines = [];
    const dataProperties = {};
    let idx = propStart;
    let sawMEnd = false;

    while (idx < lines.length) {
      const cur = lines[idx];
      if (cur.startsWith('$$$$')) {
        idx++;
        break;
      }
      if (cur.startsWith('M  END')) {
        sawMEnd = true;
        idx++;
        // Look ahead: if next line is $$$$ or > <PROP>, keep consuming SDF data tags;
        // otherwise it is REACT generated M END-only delimiter and next line is the next molecule.
        if (idx < lines.length && lines[idx].startsWith('$$$$')) {
          idx++;
        } else if (idx < lines.length && lines[idx].startsWith('>')) {
          // Parse SDF > <TAG> properties until $$$$
          while (idx < lines.length && !lines[idx].startsWith('$$$$')) {
            const tagLine = lines[idx++];
            const tagMatch = tagLine.match(/^>\s*<([^>]+)>/);
            if (tagMatch) {
              const tagName = tagMatch[1].trim();
              const valLines = [];
              while (idx < lines.length && lines[idx].trim() !== '' && !lines[idx].startsWith('$$$$')) {
                valLines.push(lines[idx++]);
              }
              dataProperties[tagName] = valLines.join('\n').trim();
            }
          }
          if (idx < lines.length && lines[idx].startsWith('$$$$')) {
            idx++;
          }
        }
        break;
      }
      if (cur.startsWith('M  ')) {
        mLines.push(cur);
        idx++;
      } else {
        // Fallback: unexpected line before $$$$ or M  END
        idx++;
      }
    }

    const rawId = parseInt(line1.trim(), 10);
    const id = Number.isNaN(rawId) ? records.length + 1 : rawId;
    const rawName =
      line3.trim() ||
      dataProperties.NAME ||
      dataProperties.Name ||
      dataProperties.name ||
      (Number.isNaN(rawId) && line1.trim() ? line1.trim() : `mol_${records.length + 1}`);

    records.push({
      index: records.length + 1,
      id,
      headerLine2: line2 || '  -REACT-  Transferred',
      name: rawName,
      countsLine,
      numAtoms,
      numBonds,
      atomLines,
      bondLines,
      mLines,
      dataProperties,
      sourceTerminator: sawMEnd ? 'M  END' : '$$$$'
    });

    i = idx;
  }

  return { records, warnings };
}

function emitAnalysisSdf(records) {
  const chunks = [];
  for (const rec of records) {
    const countsPadded =
      rec.countsLine && rec.countsLine.length >= 6
        ? rec.countsLine
        : `${String(rec.numAtoms).padStart(3, ' ')}${String(rec.numBonds).padStart(3, ' ')}  0  0  0  0  0  0  0  0  0`;
    const block = [
      String(rec.id),
      rec.headerLine2 || '  -REACT-  Transferred',
      rec.name,
      countsPadded,
      ...rec.atomLines,
      ...rec.bondLines,
      '$$$$'
    ];
    chunks.push(block.join('\n'));
  }
  return chunks.join('\n') + (chunks.length ? '\n' : '');
}

// =============================================================================
// 2. Correspondences (.corrs / -names.lst) Parser (Verbatim Names)
// =============================================================================
function parseReactCorrs(corrsText) {
  const longToShort = new Map();
  const shortToLong = new Map();
  const entries = [];
  const lines = normalizeNewlines(corrsText).split('\n');

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('%') || line.startsWith('#') || line.startsWith('!')) continue;
    const parts = line.split(/\s+/);
    if (parts.length < 2) continue;
    const longName = parts[0];
    const shortName = parts[1];
    longToShort.set(longName, shortName);
    if (!shortToLong.has(shortName)) {
      shortToLong.set(shortName, longName);
    }
    entries.push({ longName, shortName });
  }

  return { longToShort, shortToLong, entries };
}

// =============================================================================
// 3. NASA-7 CHEMKIN Thermodynamics (.thm) Parser
// =============================================================================
function parseReactThermo(thmText) {
  const rawLines = normalizeNewlines(thmText).split('\n');
  const blocks = [];
  const bySpecies = new Map();
  const warnings = [];

  let i = 0;
  while (i < rawLines.length) {
    const line = rawLines[i];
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

    // Skip global temperature range line (e.g. "300.000  1000.000  5000.000")
    if (/^\s*\d+(\.\d+)?\s+\d+(\.\d+)?\s+\d+(\.\d+)?\s*$/.test(line)) {
      i++;
      continue;
    }

    if (i + 3 >= rawLines.length) {
      warnings.push(`Incomplete NASA-7 block near line ${i + 1}: '${trimmed}'`);
      break;
    }

    const l1 = rawLines[i];
    const l2 = rawLines[i + 1];
    const l3 = rawLines[i + 2];
    const l4 = rawLines[i + 3];
    const speciesName = l1.slice(0, 18).trim();
    if (!speciesName) {
      warnings.push(`Empty species name in NASA block at line ${i + 1}`);
      i++;
      continue;
    }

    const block = {
      speciesName,
      lines: [l1, l2, l3, l4],
      rawBlock: [l1, l2, l3, l4].join('\n')
    };
    blocks.push(block);
    if (!bySpecies.has(speciesName)) {
      bySpecies.set(speciesName, block);
    }
    i += 4;
  }

  return { blocks, bySpecies, warnings };
}

// =============================================================================
// 4. REACT Generated Mechanism (.mech) Parser
// =============================================================================
function parseReactGeneratedMech(mechText) {
  const lines = normalizeNewlines(mechText).split('\n');
  const classCoefficients = new Map(); // className -> { fwdA, fwdN, fwdEa, revA, revN, revEa }
  const classEquivalents = [];
  const reactionClasses = []; // [{ className, reactions: [{ multiplicity, reactants, products }] }]
  const warnings = [];

  let section = null;
  let currentClass = null;

  for (let idx = 0; idx < lines.length; idx++) {
    const trimmed = lines[idx].trim();
    if (!trimmed || trimmed.startsWith('%') || trimmed.startsWith('!')) continue;

    if (trimmed === 'CLASSCOEFFICIENTS') {
      section = 'CLASSCOEFFICIENTS';
      continue;
    }
    if (trimmed === 'CLASSEQUIVALENT') {
      section = 'CLASSEQUIVALENT';
      continue;
    }
    if (trimmed.startsWith('REACTIONCLASS')) {
      const m = trimmed.match(/^REACTIONCLASS\s*=\s*(\S+)/);
      if (m) {
        section = 'REACTIONCLASS';
        currentClass = { className: m[1], reactions: [] };
        reactionClasses.push(currentClass);
      } else {
        warnings.push(`Malformed REACTIONCLASS header at line ${idx + 1}: '${trimmed}'`);
      }
      continue;
    }
    if (trimmed === 'END') {
      section = null;
      currentClass = null;
      continue;
    }

    if (section === 'CLASSCOEFFICIENTS') {
      const m = trimmed.match(/^(\S+)\s*=\s*(.+)$/);
      if (m) {
        const nums = m[2].trim().split(/\s+/).map(Number);
        if (nums.length >= 6 && nums.every((n) => !Number.isNaN(n))) {
          classCoefficients.set(m[1], {
            className: m[1],
            fwdA: nums[0],
            fwdN: nums[1],
            fwdEa: nums[2],
            revA: nums[3],
            revN: nums[4],
            revEa: nums[5]
          });
        } else {
          warnings.push(`Expected 6 rate numbers for class '${m[1]}' at line ${idx + 1}`);
        }
      }
    } else if (section === 'CLASSEQUIVALENT') {
      classEquivalents.push(trimmed);
    } else if (section === 'REACTIONCLASS' && currentClass) {
      // Format: <multiplicity> {r1} + {r2} = {p1} + {p2}
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx === -1) {
        warnings.push(`Missing '=' in reaction at line ${idx + 1}: '${trimmed}'`);
        continue;
      }
      const leftStr = trimmed.slice(0, eqIdx).trim();
      const rightStr = trimmed.slice(eqIdx + 1).trim();

      const multMatch = leftStr.match(/^([+-]?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)\s+(.*)$/);
      const multiplicity = multMatch ? Number(multMatch[1]) : 1;
      const reactantsRaw = multMatch ? multMatch[2] : leftStr;

      const extractSpecies = (sideStr) => {
        const braced = [];
        const re = /\{([^}]+)\}/g;
        let match;
        while ((match = re.exec(sideStr)) !== null) {
          braced.push(match[1].trim());
        }
        if (braced.length > 0) return braced;
        return sideStr
          .split('+')
          .map((s) => s.trim())
          .filter(Boolean);
      };

      const reactants = extractSpecies(reactantsRaw);
      const products = extractSpecies(rightStr);
      currentClass.reactions.push({ multiplicity, reactants, products });
    }
  }

  return { classCoefficients, classEquivalents, reactionClasses, warnings };
}

// =============================================================================
// 5. MDL $RXN Reaction Pattern Parser
// =============================================================================
function parseReactMdlRxn(rxnText) {
  const lines = normalizeNewlines(rxnText).split('\n');
  const warnings = [];
  if (!lines[0] || !lines[0].startsWith('$RXN')) {
    warnings.push('Input does not start with $RXN header');
    return { reactantCount: 0, productCount: 0, reactants: [], products: [], warnings };
  }

  const countsLine = lines[4] || '';
  const reactantCount = parseInt(countsLine.slice(0, 3).trim(), 10) || 0;
  const productCount = parseInt(countsLine.slice(3, 6).trim(), 10) || 0;

  const molBlocks = [];
  let i = 5;
  while (i < lines.length) {
    if (lines[i].startsWith('$MOL')) {
      i++;
      const blockLines = [];
      while (i < lines.length && !lines[i].startsWith('$MOL')) {
        blockLines.push(lines[i]);
        i++;
      }
      molBlocks.push(blockLines.join('\n'));
    } else {
      i++;
    }
  }

  const parsedMols = molBlocks.map((block, idx) => {
    const parsed = parseReactSdf(block, { preserveLeadingBlankLine: true });
    if (parsed.records.length > 0) {
      return parsed.records[0];
    }
    warnings.push(`Could not parse $MOL block #${idx + 1}`);
    return null;
  }).filter(Boolean);

  return {
    reactantCount,
    productCount,
    reactants: parsedMols.slice(0, reactantCount),
    products: parsedMols.slice(reactantCount, reactantCount + productCount),
    warnings
  };
}

// =============================================================================
// Helper: Align Molecule SDF Records with NASA-7 Thermo Blocks (Verbatim Names)
// =============================================================================
function matchThermoForMolecules(sdfRecords, thermoParsed, corrsParsed) {
  const matched = [];
  const unmatched = [];
  const bySpecies = thermoParsed ? thermoParsed.bySpecies : new Map();
  const blocks = thermoParsed ? thermoParsed.blocks : [];
  const longToShort = corrsParsed ? corrsParsed.longToShort : new Map();

  for (let i = 0; i < sdfRecords.length; i++) {
    const rec = sdfRecords[i];
    const molName = rec.name;
    let shortName = longToShort.get(molName) || rec.dataProperties?.CHEMKIN || rec.dataProperties?.ChemkinName || null;
    let block = null;

    if (shortName && bySpecies.has(shortName)) {
      block = bySpecies.get(shortName);
    } else if (bySpecies.has(molName)) {
      block = bySpecies.get(molName);
      shortName = molName;
    } else if (blocks.length === sdfRecords.length && !corrsParsed?.entries?.length && blocks[i]) {
      // Lockstep positional fallback when no .corrs was supplied and counts match 1-to-1
      block = blocks[i];
      shortName = block.speciesName;
    }

    if (block) {
      matched.push({ molecule: rec, shortName: shortName || block.speciesName, thermoBlock: block });
    } else {
      unmatched.push({ molecule: rec, expectedShortName: shortName });
    }
  }

  return { matched, unmatched };
}

// =============================================================================
// Helper: Emit AnalysisSuite InstanceSet chemkin.inp & MoleculeTransfer.inp
// =============================================================================
function emitChemkinInstanceSet(matchedItems, literatureReference = DEFAULT_LITERATURE_REF) {
  const lines = [
    'InstanceSet  =====================A Set of Instances==========================',
    'Attributes:'
  ];

  matchedItems.forEach((item, idx) => {
    const molName = item.molecule.name;
    const chemName = item.shortName || item.thermoBlock.speciesName || molName;
    lines.push('%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%');
    lines.push(`Instance: ${idx + 1} ${molName} ${molName}`);
    lines.push(` ${chemName}  ${chemName}  Transferred END`);
    lines.push(literatureReference);
    lines.push(item.thermoBlock.rawBlock);
  });

  lines.push('END');
  return lines.join('\n') + '\n';
}

function emitMoleculeTransferInp(moleculeNames, includeThermo = true) {
  const lines = [
    'InstanceSet  =====================A Set of Instances==========================',
    'Attributes:',
    '%%% ----------------------------------------------',
    '%%% InstanceNameList      KeyWords',
    '%%% ----------------------------------------------',
    ...moleculeNames.map((n) => ` ${n}`),
    'END'
  ];
  if (includeThermo) {
    lines.push(
      '%%% ----------------------------------------------',
      '%%% TransferList          KeyWords',
      '%%% ----------------------------------------------',
      'FromInstance   StoreMoleculeProperty Molecule',
      'Chemkin        MoleculeChemkin',
      'ShortName      ChemkinName',
      'ChemkinName    ShortName',
      'MoleculeKeys   Keys',
      'END'
    );
  }
  lines.push('END');
  return lines.join('\n') + '\n';
}

// =============================================================================
// Helper: Emit AnalysisSuite ReadRxn (.rxn) & ReadMech (.mech) Files
// =============================================================================
function emitAnalysisRxnFile(reactions, { energyUnit = 'kJ/mol', defaultReference = '[REACTCloud]' } = {}) {
  const rateClass = energyUnit === 'cal/mol' ? 'CalorieRateConstants' : 'StandardRateConstants';
  const lines = [];

  for (const rxn of reactions) {
    const lhs = rxn.reactants.join(' + ');
    const rhs = rxn.products.join(' + ');
    lines.push(`${rxn.name}  ${lhs} = ${rhs}`);
    if (rxn.forward) {
      lines.push(
        ` - ${rateClass}    Forward  ${rxn.forward.A}  ${rxn.forward.n}  ${rxn.forward.Ea}`
      );
    }
    if (rxn.reverse && Number(rxn.reverse.A) > 0) {
      lines.push(
        ` - ${rateClass}    Reverse  ${rxn.reverse.A}  ${rxn.reverse.n}  ${rxn.reverse.Ea}`
      );
    }
    if (Array.isArray(rxn.thirdBodies)) {
      for (const tb of rxn.thirdBodies) {
        lines.push(` - ThirdBody  ${tb.species}  ${tb.efficiency}  ${tb.b || 0.0}  ${tb.c || 0.0}`);
      }
    }
    if (rxn.low) {
      lines.push(` - Low  ${rxn.low.A}  ${rxn.low.n}  ${rxn.low.Ea}`);
    }
    if (rxn.troe) {
      lines.push(` - Troe  ${rxn.troe.join('  ')}`);
    }
    if (rxn.notes) {
      lines.push(` - Notes  ${rxn.notes}`);
    }
    lines.push(` - Reference  ${rxn.reference || defaultReference}`);
  }

  return lines.join('\n') + (lines.length ? '\n' : '');
}

function emitCatalogMechanismFile(mechName, moleculeNames, reactions) {
  const lines = [mechName];
  for (const molName of moleculeNames) {
    lines.push(`${molName}  MoleculeChemkin  ChemkinName`);
  }
  lines.push('END');
  for (const rxn of reactions) {
    const revTag = rxn.reverse && Number(rxn.reverse.A) > 0 ? 'Reverse' : 'Forward';
    lines.push(` ${rxn.name}  Forward  ${revTag}`);
  }
  lines.push('END', '', 'END');
  return lines.join('\n') + '\n';
}

function buildReactionsFromGeneratedMech(parsedMech, prefix = '') {
  const reactions = [];
  const referencedSpecies = new Set();
  const warnings = [...parsedMech.warnings];

  for (const cls of parsedMech.reactionClasses) {
    const coeff = parsedMech.classCoefficients.get(cls.className);
    if (!coeff) {
      warnings.push(`No CLASSCOEFFICIENTS entry found for reaction class '${cls.className}'`);
    }
    cls.reactions.forEach((r, idx) => {
      const rxnName = prefix
        ? `${prefix}-${cls.className}[${idx}]`
        : `${cls.className}[${idx}]`;
      r.reactants.forEach((s) => referencedSpecies.add(s));
      r.products.forEach((s) => referencedSpecies.add(s));
      reactions.push({
        name: rxnName,
        className: cls.className,
        multiplicity: r.multiplicity,
        reactants: r.reactants,
        products: r.products,
        forward: coeff
          ? {
              A: Number((coeff.fwdA * r.multiplicity).toPrecision(6)),
              n: coeff.fwdN,
              Ea: coeff.fwdEa
            }
          : null,
        reverse:
          coeff && coeff.revA > 1e-25
            ? {
                A: Number(coeff.revA.toPrecision(6)),
                n: coeff.revN,
                Ea: coeff.revEa
              }
            : null,
        reference: `[REACT:${cls.className}]`
      });
    });
  }

  return {
    reactions,
    referencedSpecies: Array.from(referencedSpecies),
    warnings
  };
}

// =============================================================================
// Public Translation Entry Points (All 6 Transfer Object Types)
// =============================================================================

function translateMolecules({
  rootName = 'TransferredMolecules',
  sdfText = '',
  thmText = '',
  corrsText = '',
  literatureReference = DEFAULT_LITERATURE_REF
}) {
  const cleanRoot = sanitizeRootName(rootName, 'TransferredMolecules');
  const sdfParsed = parseReactSdf(sdfText);
  const corrsParsed = corrsText ? parseReactCorrs(corrsText) : null;
  const thmParsed = thmText ? parseReactThermo(thmText) : null;

  const warnings = [...sdfParsed.warnings, ...(thmParsed?.warnings || [])];
  const files = {};
  const sdfFileName = `${cleanRoot}.sdf`;
  files[sdfFileName] = emitAnalysisSdf(sdfParsed.records);

  const moleculeNames = sdfParsed.records.map((r) => r.name);
  const prgLines = [`ReadMol Molecule ${sdfFileName} NoStore`];

  let matchedCount = 0;
  let unmatchedSpecies = [];

  if (thmParsed && thmParsed.blocks.length > 0) {
    const alignment = matchThermoForMolecules(sdfParsed.records, thmParsed, corrsParsed);
    matchedCount = alignment.matched.length;
    unmatchedSpecies = alignment.unmatched.map((u) => u.molecule.name);
    if (unmatchedSpecies.length > 0) {
      warnings.push(`Missing NASA thermo for ${unmatchedSpecies.length} molecule(s): ${unmatchedSpecies.join(', ')}`);
    }

    const chemkinFile = `${cleanRoot}-chemkin.inp`;
    const transferFile = `${cleanRoot}-transfer.inp`;
    files[chemkinFile] = emitChemkinInstanceSet(alignment.matched, literatureReference);
    files[transferFile] = emitMoleculeTransferInp(
      alignment.matched.map((m) => m.molecule.name),
      true
    );

    prgLines.push(
      `Read $REACTION_BASE/data/mol/inputs/MoleculeChemkinClass.inp ${chemkinFile} 0`,
      `Read $REACTION_BASE/data/mol/inputs/MoleculeTransferClass.inp ${transferFile} 0`,
      'RunAlgorithm MoveIt 0'
    );
  }

  prgLines.push('END');
  const prgScript = prgLines.join('\n') + '\n';
  files['transfer.prg'] = prgScript;

  return {
    objectType: 'molecules',
    rootName: cleanRoot,
    files,
    prgScript,
    report: {
      moleculeCount: sdfParsed.records.length,
      moleculeNames,
      thermoMatchedCount: matchedCount,
      thermoUnmatchedSpecies: unmatchedSpecies,
      warnings
    }
  };
}

function translateSubstructures({ rootName = 'TransferredSubstructures', sdfText = '' }) {
  const cleanRoot = sanitizeRootName(rootName, 'TransferredSubstructures');
  const sdfParsed = parseReactSdf(sdfText);
  const sdfFileName = `${cleanRoot}.sdf`;
  const files = {
    [sdfFileName]: emitAnalysisSdf(sdfParsed.records)
  };
  const prgScript = [`ReadMol Substructure ${sdfFileName} NoStore`, 'END'].join('\n') + '\n';
  files['transfer.prg'] = prgScript;

  return {
    objectType: 'substructures',
    rootName: cleanRoot,
    files,
    prgScript,
    report: {
      substructureCount: sdfParsed.records.length,
      substructureNames: sdfParsed.records.map((r) => r.name),
      warnings: sdfParsed.warnings
    }
  };
}

function translateReactions({
  rootName = 'TransferredReactions',
  mechText = '',
  sdfText = '',
  reactionsList = null,
  energyUnit = 'kJ/mol',
  rxnDbType = 'Reaction',
  molDbType = 'Molecule'
}) {
  const cleanRoot = sanitizeRootName(rootName, 'TransferredReactions');
  let reactions = [];
  let referencedSpecies = [];
  let warnings = [];

  if (Array.isArray(reactionsList) && reactionsList.length > 0) {
    const speciesSet = new Set();
    reactions = reactionsList.map((r, idx) => {
      const reactants = Array.isArray(r.reactants) ? r.reactants : [];
      const products = Array.isArray(r.products) ? r.products : [];
      reactants.forEach((s) => speciesSet.add(s));
      products.forEach((s) => speciesSet.add(s));
      return {
        name: r.name || `${cleanRoot}_${idx + 1}`,
        reactants,
        products,
        forward: r.forward || null,
        reverse: r.reverse || null,
        thirdBodies: r.thirdBodies || null,
        low: r.low || null,
        troe: r.troe || null,
        notes: r.notes || null,
        reference: r.reference || '[REACTCloud]'
      };
    });
    referencedSpecies = Array.from(speciesSet);
  } else if (mechText) {
    const parsedMech = parseReactGeneratedMech(mechText);
    const built = buildReactionsFromGeneratedMech(parsedMech, cleanRoot);
    reactions = built.reactions;
    referencedSpecies = built.referencedSpecies;
    warnings = built.warnings;
  } else {
    warnings.push('No mechText or reactionsList provided');
  }

  const rxnFileName = `${cleanRoot}.rxn`;
  const files = {
    [rxnFileName]: emitAnalysisRxnFile(reactions, { energyUnit })
  };
  const prgLines = [];
  let bundledMoleculeCount = 0;

  if (sdfText && sdfText.trim()) {
    const parsedMols = parseReactSdf(sdfText);
    warnings.push(...parsedMols.warnings);
    if (parsedMols.records.length > 0) {
      const molFileName = `${cleanRoot}-molecules.sdf`;
      files[molFileName] = emitAnalysisSdf(parsedMols.records);
      prgLines.push(`ReadMol Molecule ${molFileName} NoStore`);
      bundledMoleculeCount = parsedMols.records.length;
    }
  }

  prgLines.push(`ReadRxn ${rxnDbType} ${molDbType} ${rxnFileName} More`, 'END');
  const prgScript = prgLines.join('\n') + '\n';
  files['transfer.prg'] = prgScript;

  return {
    objectType: 'reactions',
    rootName: cleanRoot,
    files,
    prgScript,
    report: {
      reactionCount: reactions.length,
      referencedSpecies,
      bundledMoleculeCount,
      energyUnit,
      rxnDbType,
      molDbType,
      warnings
    }
  };
}

function translateReactionPatterns({
  rootName = 'TransferredPattern',
  rxnText = '',
  sdfText = '',
  patternsList = null,
  forward = { A: 1.0e12, n: 0.0, Ea: 0.0 },
  reverse = null,
  energyUnit = 'kJ/mol'
}) {
  const cleanRoot = sanitizeRootName(rootName, 'TransferredPattern');
  const files = {};
  const prgLines = [];
  const warnings = [];
  const extractedSubstructures = [];
  let reactions = [];

  if (Array.isArray(patternsList) && patternsList.length > 0) {
    if (sdfText && sdfText.trim()) {
      const parsedSubs = parseReactSdf(sdfText);
      warnings.push(...parsedSubs.warnings);
      parsedSubs.records.forEach((rec) => extractedSubstructures.push(rec));
      if (extractedSubstructures.length > 0) {
        const subFile = `${cleanRoot}-substructures.sdf`;
        files[subFile] = emitAnalysisSdf(extractedSubstructures);
        prgLines.push(`ReadMol Substructure ${subFile} NoStore`);
      }
    }
    reactions = patternsList.map((p, idx) => ({
      name: p.name || `${cleanRoot}_${idx + 1}`,
      reactants: p.reactants || [],
      products: p.products || [],
      forward: p.forward || forward,
      reverse: p.reverse || reverse,
      reference: p.reference || '[REACTPattern]'
    }));
  } else if (rxnText) {
    const parsed = parseReactMdlRxn(rxnText);
    warnings.push(...parsed.warnings);

    const rNames = parsed.reactants.map((mol, idx) => {
      const subName = `${cleanRoot}_R${idx + 1}`;
      extractedSubstructures.push({ ...mol, id: extractedSubstructures.length + 1, name: subName });
      return subName;
    });
    const pNames = parsed.products.map((mol, idx) => {
      const subName = `${cleanRoot}_P${idx + 1}`;
      extractedSubstructures.push({ ...mol, id: extractedSubstructures.length + 1, name: subName });
      return subName;
    });

    if (extractedSubstructures.length > 0) {
      const subFile = `${cleanRoot}-substructures.sdf`;
      files[subFile] = emitAnalysisSdf(extractedSubstructures);
      prgLines.push(`ReadMol Substructure ${subFile} NoStore`);
    }

    if (rNames.length > 0 && pNames.length > 0) {
      reactions.push({
        name: cleanRoot,
        reactants: rNames,
        products: pNames,
        forward,
        reverse,
        reference: '[REACTPattern]'
      });
    }
  } else {
    warnings.push('No MDL $RXN rxnText or patternsList provided');
  }

  const rxnFileName = `${cleanRoot}.rxn`;
  files[rxnFileName] = emitAnalysisRxnFile(reactions, { energyUnit });
  prgLines.push(`ReadRxn Patterns SubStructure ${rxnFileName} More`, 'END');
  const prgScript = prgLines.join('\n') + '\n';
  files['transfer.prg'] = prgScript;

  return {
    objectType: 'reaction_patterns',
    rootName: cleanRoot,
    files,
    prgScript,
    report: {
      patternCount: reactions.length,
      extractedSubstructureCount: extractedSubstructures.length,
      energyUnit,
      warnings
    }
  };
}

function translateGeneratedMechanism({
  rootName = 'GeneratedMech',
  mechText = '',
  sdfText = '',
  thmText = '',
  corrsText = '',
  literatureReference = 'Generated Mechanism ; REACTCloud ; Generated by chemdb'
}) {
  const cleanRoot = sanitizeRootName(rootName, 'GeneratedMech');
  const sdfParsed = parseReactSdf(sdfText);
  const thmParsed = parseReactThermo(thmText);
  const corrsParsed = corrsText ? parseReactCorrs(corrsText) : null;
  const mechParsed = parseReactGeneratedMech(mechText);

  const warnings = [
    ...sdfParsed.warnings,
    ...thmParsed.warnings,
    ...mechParsed.warnings
  ];

  // Align .sdf and .thm strictly 1-to-1 in lockstep for RxnDataGetGeneratedMechanism
  const alignment = matchThermoForMolecules(sdfParsed.records, thmParsed, corrsParsed);
  const alignedSdfRecords = alignment.matched.map((m) => m.molecule);
  const alignedThmText = alignment.matched.map((m) => m.thermoBlock.rawBlock).join('\n') + '\n';

  if (alignment.unmatched.length > 0) {
    warnings.push(
      `Skipped ${alignment.unmatched.length} molecule(s) lacking matching NASA thermo in lockstep .thm: ` +
        alignment.unmatched.map((u) => u.molecule.name).join(', ')
    );
  }

  const inputGenClassInp = [
    'ObjectClasses:',
    'END',
    'ClassNamePairs:',
    'Generated       KeyWords',
    'RefGenerated    LiteratureReference',
    'END',
    '%% -------------------------------------------------',
    'ObjectClasses:',
    'END',
    '%% -------------------------------------------------',
    'ClassNamePairs:',
    'END',
    '%% -------------------------------------------------'
  ].join('\n') + '\n';

  // Exact 10 parameters expected by RxnDataGetGeneratedMechanism::SetUpInput (Mechanism.cc:3781-3793)
  const inputGenInp = [
    'GeneratedInput   1   Input Generated Mechanism from REACTCLOUD',
    'Attributes:',
    '% ---------------------------------------',
    '% Generated    KeyWords (10 parameters)',
    '% ---------------------------------------',
    cleanRoot,
    'MolecularStructureDataBase',
    'Molecule',
    'Reaction',
    'Mechanisms',
    'StandardChemkin',
    'MoleculeChemkin',
    'ChemkinName',
    'RefGenerated',
    'StandardMoleculeSummary',
    'END',
    '% ---------------------------------------',
    '% RefGenerated    LiteratureReference',
    '% ---------------------------------------',
    literatureReference,
    '%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%',
    'END'
  ].join('\n') + '\n';

  const prgScript = [
    'Read InputGeneratedClass.inp InputGenerated.inp 0',
    'RunAlgorithm InputGenerated 0',
    'END'
  ].join('\n') + '\n';

  const files = {
    [`${cleanRoot}.sdf`]: emitAnalysisSdf(alignedSdfRecords),
    [`${cleanRoot}.thm`]: alignedThmText,
    [`${cleanRoot}.mech`]: normalizeNewlines(mechText).trimEnd() + '\n',
    'InputGeneratedClass.inp': inputGenClassInp,
    'InputGenerated.inp': inputGenInp,
    'transfer.prg': prgScript
  };

  const reactionCount = mechParsed.reactionClasses.reduce((sum, c) => sum + c.reactions.length, 0);

  return {
    objectType: 'mechanism_generated',
    rootName: cleanRoot,
    files,
    prgScript,
    report: {
      moleculeCount: sdfParsed.records.length,
      alignedMoleculeCount: alignedSdfRecords.length,
      unmatchedThermoSpecies: alignment.unmatched.map((u) => u.molecule.name),
      reactionClassCount: mechParsed.reactionClasses.length,
      reactionCount,
      energyUnit: 'kJ/mol',
      warnings
    }
  };
}

function translateMechanismToCatalog({
  rootName = 'CatalogMech',
  mechText = '',
  sdfText = '',
  thmText = '',
  corrsText = '',
  energyUnit = 'kJ/mol',
  literatureReference = DEFAULT_LITERATURE_REF
}) {
  const cleanRoot = sanitizeRootName(rootName, 'CatalogMech');
  const molRes = translateMolecules({
    rootName: cleanRoot,
    sdfText,
    thmText,
    corrsText,
    literatureReference
  });
  const parsedMech = parseReactGeneratedMech(mechText);
  const builtRxns = buildReactionsFromGeneratedMech(parsedMech, cleanRoot);

  const rxnFileName = `${cleanRoot}.rxn`;
  const mechFileName = `${cleanRoot}.mech`;
  const allSpecies = Array.from(
    new Set([...molRes.report.moleculeNames, ...builtRxns.referencedSpecies])
  );

  const files = {
    ...molRes.files,
    [rxnFileName]: emitAnalysisRxnFile(builtRxns.reactions, { energyUnit }),
    [mechFileName]: emitCatalogMechanismFile(cleanRoot, allSpecies, builtRxns.reactions)
  };

  // Combine molecule import + reaction import + mechanism catalog import into one .prg
  const molPrgWithoutEnd = molRes.prgScript
    .split('\n')
    .filter((l) => l.trim() !== '' && l.trim() !== 'END');
  const prgScript = [
    ...molPrgWithoutEnd,
    `ReadRxn Reaction Molecule ${rxnFileName} More`,
    `ReadMech Mechanisms ${mechFileName}`,
    'END'
  ].join('\n') + '\n';
  files['transfer.prg'] = prgScript;

  const missingInSdf = builtRxns.referencedSpecies.filter(
    (s) => !molRes.report.moleculeNames.includes(s)
  );
  const warnings = [...molRes.report.warnings, ...builtRxns.warnings];
  if (missingInSdf.length > 0) {
    warnings.push(
      `${missingInSdf.length} species referenced in reactions are not present in .sdf (must already exist in MoleculeDataBase): ${missingInSdf.join(', ')}`
    );
  }

  return {
    objectType: 'mechanism_catalog',
    rootName: cleanRoot,
    files,
    prgScript,
    report: {
      moleculeCount: molRes.report.moleculeCount,
      thermoMatchedCount: molRes.report.thermoMatchedCount,
      thermoUnmatchedSpecies: molRes.report.thermoUnmatchedSpecies,
      reactionClassCount: parsedMech.reactionClasses.length,
      reactionCount: builtRxns.reactions.length,
      referencedSpeciesCount: builtRxns.referencedSpecies.length,
      speciesNotInSdf: missingInSdf,
      energyUnit,
      warnings
    }
  };
}

function translateForAnalysisSuite(request = {}) {
  const objectType = String(request.objectType || 'mechanism_generated').trim().toLowerCase();
  switch (objectType) {
    case 'molecules':
      return translateMolecules(request);
    case 'substructures':
      return translateSubstructures(request);
    case 'reactions':
      return translateReactions(request);
    case 'reaction_patterns':
      return translateReactionPatterns(request);
    case 'mechanism_generated':
      return translateGeneratedMechanism(request);
    default: {
      const err = new Error(
        `Unsupported objectType '${objectType}'. Expected one of: ${TRANSFER_OBJECT_TYPES.join(', ')}`
      );
      err.statusCode = 400;
      throw err;
    }
  }
}

module.exports = {
  TRANSFER_OBJECT_TYPES,
  parseReactSdf,
  emitAnalysisSdf,
  parseReactCorrs,
  parseReactThermo,
  parseReactGeneratedMech,
  parseReactMdlRxn,
  translateMolecules,
  translateSubstructures,
  translateReactions,
  translateReactionPatterns,
  translateGeneratedMechanism,
  translateMechanismToCatalog,
  translateForAnalysisSuite
};
