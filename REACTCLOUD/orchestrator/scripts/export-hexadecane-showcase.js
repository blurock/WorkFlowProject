#!/usr/bin/env node
/**
 * Export & Parity Audit Script for StandardLowTemperatureHexadecaneV1
 * (Mersin, Blurock, Soyhan & Konnov, Fuel 115 (2014) 132-144)
 *
 * Reads the authoritative System Catalog in Firestore:
 *   - MechanismPathSet: StandardLowTemperatureHexadecaneV1
 *   - All referenced MechanismPathway documents & step sequences
 *   - All System ReactionPatterns, Molecules, SubStructures, Thermodynamics counts
 *
 * Cross-checks every pattern in Tables 1, 2, and 3 of Mersin et al. (2014)
 * AND every pattern used in the 9 pathways against the live System Catalog.
 *
 * Outputs:
 *   1. REACTInterface/public/docs/hexadecane-v1.json (consumed by public /guide/hexadecane-v1 pages)
 *   2. REACTInterface/docs/hexadecane-v1-parity-report.md (internal Table 1-3 vs System DB audit)
 *
 * Usage:
 *   node REACTCLOUD/orchestrator/scripts/export-hexadecane-showcase.js
 */

const fs = require('fs');
const path = require('path');
const { Firestore } = require('@google-cloud/firestore');

const PROJECT_ID = process.env.GCP_PROJECT || 'blurock-database';
const SYSTEM_UID = process.env.REACT_SYSTEM_UID || 'UOqk0KtFtaXma5TGsi8Seh9RMbx1';
const PATH_SET_NAME = 'StandardLowTemperatureHexadecaneV1';

const REPO_ROOT = path.resolve(__dirname, '../../..');
const JSON_OUT_PATH = path.join(REPO_ROOT, 'REACTInterface/public/docs/hexadecane-v1.json');
const REPORT_OUT_PATH = path.join(REPO_ROOT, 'REACTInterface/docs/hexadecane-v1-parity-report.md');

// Authoritative Table 1, Table 2, and Table 3 entries transcribed from
// Mersin et al., Fuel 115 (2014) 132-144, pp. 134, 136-138.
const PAPER_TABLES = [
  // ================= TABLE 1: High-Temperature Reaction Classes (Classes 1-9) =================
  { table: 1, regime: 'High Temperature', classNum: 1, classTitle: 'Class 1: Unimolecular decomposition', paperName: 'Decomp-(rhh)(hhh)', fwdA: '5.895e+24', fwdN: '-2.33', fwdEa: '382.46', revA: '1.000e+13', revN: '0.00', revEa: '0.000' },
  { table: 1, regime: 'High Temperature', classNum: 1, classTitle: 'Class 1: Unimolecular decomposition', paperName: 'Decomp-(rhh)(rhh)', fwdA: '2.616e+22', fwdN: '-1.56', fwdEa: '367.77', revA: '4.000e+12', revN: '0.00', revEa: '-2.490' },
  { table: 1, regime: 'High Temperature', classNum: 1, classTitle: 'Class 1: Unimolecular decomposition', paperName: 'HlossDecomposition-(rhh)', fwdA: '3.348e+19', fwdN: '-0.89', fwdEa: '429.72', revA: '1.000e+14', revN: '0.00', revEa: '0.000' },
  { table: 1, regime: 'High Temperature', classNum: 1, classTitle: 'Class 1: Unimolecular decomposition', paperName: 'HLossDecomposition-(rrh)', fwdA: '2.269e+20', fwdN: '-1.34', fwdEa: '421.13', revA: '3.610e+13', revN: '0.00', revEa: '0.000' },

  { table: 1, regime: 'High Temperature', classNum: 2, classTitle: 'Class 2: Hydrogen abstraction', paperName: 'H-Abstraction-Hydroxyl-Radical-Primary', fwdA: '1.128e+06', fwdN: '2.75', fwdEa: '26.293', revA: '8.926e+03', revN: '2.70', revEa: '44.170' },
  { table: 1, regime: 'High Temperature', classNum: 2, classTitle: 'Class 2: Hydrogen abstraction', paperName: 'H-Abstraction-Hydroxyl-Radical-Secondary', fwdA: '1.040e+07', fwdN: '2.40', fwdEa: '18.719', revA: '3.928e+03', revN: '2.74', revEa: '47.143' },
  { table: 1, regime: 'High Temperature', classNum: 2, classTitle: 'Class 2: Hydrogen abstraction', paperName: 'H-Abstraction-Oxygen-Radical-Primary', fwdA: '1.158e+06', fwdN: '2.68', fwdEa: '15.558', revA: '4.025e+03', revN: '2.63', revEa: '24.670' },
  { table: 1, regime: 'High Temperature', classNum: 2, classTitle: 'Class 2: Hydrogen abstraction', paperName: 'H-Abstraction-Oxygen-Radical-Secondary', fwdA: '3.816e+05', fwdN: '2.71', fwdEa: '8.817', revA: '6.330e+01', revN: '3.05', revEa: '28.461' },
  { table: 1, regime: 'High Temperature', classNum: 2, classTitle: 'Class 2: Hydrogen abstraction', paperName: 'H-Abstraction-Oxygen-Primary', fwdA: '3.600e+14', fwdN: '0.00', fwdEa: '221.063', revA: '5.175e+10', revN: '0.28', revEa: '-1.699' },
  { table: 1, regime: 'High Temperature', classNum: 2, classTitle: 'Class 2: Hydrogen abstraction', paperName: 'H-Abstraction-Oxygen-Secondary', fwdA: '1.600e+14', fwdN: '0.00', fwdEa: '209.968', revA: '1.098e+09', revN: '0.67', revEa: '-2.265' },
  { table: 1, regime: 'High Temperature', classNum: 2, classTitle: 'Class 2: Hydrogen abstraction', paperName: 'H-Abstraction-PeroxylRadical-Primary', fwdA: '1.008e+14', fwdN: '0.00', fwdEa: '85.578', revA: '2.050e+13', revN: '-0.38', revEa: '35.164' },
  { table: 1, regime: 'High Temperature', classNum: 2, classTitle: 'Class 2: Hydrogen abstraction', paperName: 'H-Abstraction-PeroxylRadical-Secondary', fwdA: '4.480e+13', fwdN: '0.00', fwdEa: '74.064', revA: '4.348e+11', revN: '0.01', revEa: '34.185' },
  { table: 1, regime: 'High Temperature', classNum: 2, classTitle: 'Class 2: Hydrogen abstraction', paperName: 'H-Abstraction-Methoxy-Primary', fwdA: '1.896e+12', fwdN: '0.00', fwdEa: '29.307', revA: '1.200e+10', revN: '0.00', revEa: '38.518' },
  { table: 1, regime: 'High Temperature', classNum: 2, classTitle: 'Class 2: Hydrogen abstraction', paperName: 'H-Abstraction-Methoxy-Secondary', fwdA: '8.760e+11', fwdN: '0.00', fwdEa: '20.934', revA: '8.900e+09', revN: '0.00', revEa: '30.144' },
  { table: 1, regime: 'High Temperature', classNum: 2, classTitle: 'Class 2: Hydrogen abstraction', paperName: 'H-Abstraction-EthylRadical-Primary', fwdA: '6.000e+11', fwdN: '0.00', fwdEa: '56.103', revA: '3.200e+11', revN: '0.00', revEa: '51.497' },
  { table: 1, regime: 'High Temperature', classNum: 2, classTitle: 'Class 2: Hydrogen abstraction', paperName: 'H-Abstraction-EthylRadical-Secondary', fwdA: '4.000e+11', fwdN: '0.00', fwdEa: '43.542', revA: '1.000e+11', revN: '0.00', revEa: '54.009' },
  { table: 1, regime: 'High Temperature', classNum: 2, classTitle: 'Class 2: Hydrogen abstraction', paperName: 'H-Abstraction-EthenylRadical-Primary', fwdA: '6.000e+12', fwdN: '0.00', fwdEa: '75.362', revA: '2.570e+12', revN: '0.00', revEa: '106.344' },
  { table: 1, regime: 'High Temperature', classNum: 2, classTitle: 'Class 2: Hydrogen abstraction', paperName: 'H-Abstraction-EthenylRadical-Secondary', fwdA: '3.200e+12', fwdN: '0.00', fwdEa: '70.338', revA: '2.000e+12', revN: '0.00', revEa: '101.320' },
  { table: 1, regime: 'High Temperature', classNum: 2, classTitle: 'Class 2: Hydrogen abstraction', paperName: 'H-Abstraction-MethylPeroxyl-Primary', fwdA: '1.212e+13', fwdN: '0.00', fwdEa: '85.44', revA: '3.600e+12', revN: '0.00', revEa: '40.980' },
  { table: 1, regime: 'High Temperature', classNum: 2, classTitle: 'Class 2: Hydrogen abstraction', paperName: 'H-Abstraction-MethylPeroxyl-Secondary', fwdA: '8.080e+12', fwdN: '0.00', fwdEa: '74.02', revA: '2.376e+11', revN: '0.00', revEa: '15.470' },
  { table: 1, regime: 'High Temperature', classNum: 2, classTitle: 'Class 2: Hydrogen abstraction', paperName: 'H-Abstraction-Hydrogen-Radical-Primary', fwdA: '6.300e+10', fwdN: '0.97', fwdEa: '6.6570', revA: '1.500e+10', revN: '1.05', revEa: '97.678' },
  { table: 1, regime: 'High Temperature', classNum: 2, classTitle: 'Class 2: Hydrogen abstraction', paperName: 'H-Abstraction-Hydrogen-Radical-Secondary', fwdA: '3.760e+08', fwdN: '1.61', fwdEa: '-0.146', revA: '6.148e+05', revN: '1.95', revEa: '91.732' },
  { table: 1, regime: 'High Temperature', classNum: 2, classTitle: 'Class 2: Hydrogen abstraction', paperName: 'H-Abstraction-Methyl-Primary', fwdA: '5.424e+00', fwdN: '3.65', fwdEa: '29.952', revA: '1.121e+00', revN: '3.60', revEa: '49.864' },
  { table: 1, regime: 'High Temperature', classNum: 2, classTitle: 'Class 2: Hydrogen abstraction', paperName: 'H-Abstraction-Methyl-Secondary', fwdA: '2.164e+05', fwdN: '2.26', fwdEa: '30.509', revA: '2.135e+03', revN: '2.60', revEa: '60.917' },

  { table: 1, regime: 'High Temperature', classNum: 3, classTitle: 'Class 3: Radical decomposition', paperName: 'HLoss-ethyl-radical(rh)(hhh)-to-olefin', fwdA: '1.338e+15', fwdN: '-0.55', fwdEa: '162.09', revA: '1.000e+13', revN: '0.00', revEa: '5.020' },
  { table: 1, regime: 'High Temperature', classNum: 3, classTitle: 'Class 3: Radical decomposition', paperName: 'HLoss-ethyl-radical(hh)(rhh)-to-olefin', fwdA: '2.071e+16', fwdN: '-0.89', fwdEa: '158.71', revA: '1.000e+13', revN: '0.00', revEa: '12.130' },
  { table: 1, regime: 'High Temperature', classNum: 3, classTitle: 'Class 3: Radical decomposition', paperName: 'HLoss-ethyl-radical(rh)(rhh)-to-olefin', fwdA: '1.639e+14', fwdN: '-0.36', fwdEa: '153.61', revA: '1.000e+13', revN: '0.00', revEa: '12.130' },

  { table: 1, regime: 'High Temperature', classNum: 4, classTitle: 'Class 4: Alkyl radical oxidation to Olefin', paperName: 'Ethyl-Radical(rh)(hhh)-Oxidation-to-Olefin', fwdA: '3.000e-09', fwdN: '0.00', fwdEa: '12.57', revA: '2.747e-09', revN: '0.00', revEa: '81.79' },
  { table: 1, regime: 'High Temperature', classNum: 4, classTitle: 'Class 4: Alkyl radical oxidation to Olefin', paperName: 'Ethyl-Radical(hh)(rhh)-Oxidation-to-Olefin', fwdA: '3.000e-09', fwdN: '0.00', fwdEa: '12.57', revA: '2.747e-09', revN: '0.00', revEa: '81.79' },
  { table: 1, regime: 'High Temperature', classNum: 4, classTitle: 'Class 4: Alkyl radical oxidation to Olefin', paperName: 'Ethyl-Radical(rh)(rhh)-Oxidation-to-Olefin', fwdA: '3.000e-09', fwdN: '0.00', fwdEa: '12.57', revA: '2.747e-09', revN: '0.00', revEa: '81.79' },

  { table: 1, regime: 'High Temperature', classNum: 5, classTitle: 'Class 5: Alkyl radical isomerization', paperName: 'HShift-12-Alkyl-(rh)(hh)', fwdA: '1.740e+07', fwdN: '2.01', fwdEa: '172.63', revA: '—', revN: '—', revEa: '—' },
  { table: 1, regime: 'High Temperature', classNum: 5, classTitle: 'Class 5: Alkyl radical isomerization', paperName: 'HShift-12-Alkyl-(hh)(rh)', fwdA: '5.480e+08', fwdN: '1.62', fwdEa: '162.09', revA: '—', revN: '—', revEa: '—' },
  { table: 1, regime: 'High Temperature', classNum: 5, classTitle: 'Class 5: Alkyl radical isomerization', paperName: 'HShift-12-Alkyl-(rh)(rh)', fwdA: '9.587e+08', fwdN: '1.39', fwdEa: '166.03', revA: '—', revN: '—', revEa: '—' },
  { table: 1, regime: 'High Temperature', classNum: 5, classTitle: 'Class 5: Alkyl radical isomerization', paperName: 'AlkylIsomerization4Ring-(hh)(rh)', fwdA: '3.312e+11', fwdN: '0.39', fwdEa: '141.75', revA: '—', revN: '—', revEa: '—' },
  { table: 1, regime: 'High Temperature', classNum: 5, classTitle: 'Class 5: Alkyl radical isomerization', paperName: 'AlkylIsomerization4Ring-(rh)(hh)', fwdA: '1.386e+09', fwdN: '0.98', fwdEa: '141.346', revA: '—', revN: '—', revEa: '—' },
  { table: 1, regime: 'High Temperature', classNum: 5, classTitle: 'Class 5: Alkyl radical isomerization', paperName: 'AlkylIsomerization4Ring-(rh)(rh)', fwdA: '1.760e+09', fwdN: '0.76', fwdEa: '145.282', revA: '—', revN: '—', revEa: '—' },
  { table: 1, regime: 'High Temperature', classNum: 5, classTitle: 'Class 5: Alkyl radical isomerization', paperName: 'AlkylIsomerization5Ring-(hh)(rh)', fwdA: '3.433e+12', fwdN: '-0.39', fwdEa: '97.42', revA: '—', revN: '—', revEa: '—' },
  { table: 1, regime: 'High Temperature', classNum: 5, classTitle: 'Class 5: Alkyl radical isomerization', paperName: 'AlkylIsomerization5Ring-(rh)(hh)', fwdA: '2.541e+09', fwdN: '0.35', fwdEa: '82.731', revA: '—', revN: '—', revEa: '—' },
  { table: 1, regime: 'High Temperature', classNum: 5, classTitle: 'Class 5: Alkyl radical isomerization', paperName: 'AlkylIsomerization5Ring-(rh)(rh)', fwdA: '3.220e+09', fwdN: '0.13', fwdEa: '86.666', revA: '—', revN: '—', revEa: '—' },
  { table: 1, regime: 'High Temperature', classNum: 5, classTitle: 'Class 5: Alkyl radical isomerization', paperName: 'AlkylIsomerization6Ring-(hh)(rh)', fwdA: '4.280e+11', fwdN: '-1.05', fwdEa: '49.18', revA: '—', revN: '—', revEa: '—' },
  { table: 1, regime: 'High Temperature', classNum: 5, classTitle: 'Class 5: Alkyl radical isomerization', paperName: 'AlkylIsomerization6Ring-(rh)(hh)', fwdA: '4.280e+11', fwdN: '-1.05', fwdEa: '49.23', revA: '—', revN: '—', revEa: '—' },

  { table: 1, regime: 'High Temperature', classNum: 6, classTitle: 'Class 6: Abstraction from Olefin', paperName: 'AlphaHAbstractionFromOlefinH-(hh)', fwdA: '3.700e+14', fwdN: '0.00', fwdEa: '16.328', revA: '2.255e+14', revN: '-0.46', revEa: '100.441' },
  { table: 1, regime: 'High Temperature', classNum: 6, classTitle: 'Class 6: Abstraction from Olefin', paperName: 'AlphaHAbstractionFromOlefinH-(rh)', fwdA: '3.700e+14', fwdN: '0.00', fwdEa: '16.328', revA: '2.255e+14', revN: '-0.46', revEa: '100.441' },
  { table: 1, regime: 'High Temperature', classNum: 6, classTitle: 'Class 6: Abstraction from Olefin', paperName: 'AlphaHAbstractionFromOlefinO-(hh)', fwdA: '1.000e+13', fwdN: '0.00', fwdEa: '16.747', revA: '7.000e+11', revN: '0.00', revEa: '125.18' },
  { table: 1, regime: 'High Temperature', classNum: 6, classTitle: 'Class 6: Abstraction from Olefin', paperName: 'AlphaHAbstractionFromOlefinO-(rh)', fwdA: '1.000e+13', fwdN: '0.00', fwdEa: '16.747', revA: '7.000e+11', revN: '0.00', revEa: '125.18' },
  { table: 1, regime: 'High Temperature', classNum: 6, classTitle: 'Class 6: Abstraction from Olefin', paperName: 'AlphaHAbstractionFromOlefinOH-(hh)', fwdA: '3.000e+14', fwdN: '0.00', fwdEa: '5.149', revA: '7.917e+14', revN: '-0.46', revEa: '152.734' },
  { table: 1, regime: 'High Temperature', classNum: 6, classTitle: 'Class 6: Abstraction from Olefin', paperName: 'AlphaHAbstractionFromOlefinOH-(rh)', fwdA: '3.000e+14', fwdN: '0.00', fwdEa: '5.149', revA: '7.917e+14', revN: '-0.46', revEa: '152.734' },
  { table: 1, regime: 'High Temperature', classNum: 6, classTitle: 'Class 6: Abstraction from Olefin', paperName: 'AlphaOlefinRadicalDecompO-(hh)', fwdA: '1.800e+15', fwdN: '0.00', fwdEa: '0.00', revA: '—', revN: '—', revEa: '—' },
  { table: 1, regime: 'High Temperature', classNum: 6, classTitle: 'Class 6: Abstraction from Olefin', paperName: 'AlphaOlefinRadicalDecompOH-(hh)(h)(hh)', fwdA: '1.500e+14', fwdN: '0.00', fwdEa: '0.00', revA: '—', revN: '—', revEa: '—' },
  { table: 1, regime: 'High Temperature', classNum: 6, classTitle: 'Class 6: Abstraction from Olefin', paperName: 'AlphaOlefinRadicalDecompOH-(rh)(h)(hh)', fwdA: '1.500e+14', fwdN: '0.00', fwdEa: '0.00', revA: '—', revN: '—', revEa: '—' },
  { table: 1, regime: 'High Temperature', classNum: 6, classTitle: 'Class 6: Abstraction from Olefin', paperName: 'AlphaOlefinRadicalDecompOH-(hh)(h)(rh)', fwdA: '1.500e+14', fwdN: '0.00', fwdEa: '0.00', revA: '—', revN: '—', revEa: '—' },
  { table: 1, regime: 'High Temperature', classNum: 6, classTitle: 'Class 6: Abstraction from Olefin', paperName: 'AlphaOlefinRadicalDecompOH-(rh)(h)(rh)', fwdA: '1.500e+14', fwdN: '0.00', fwdEa: '0.00', revA: '—', revN: '—', revEa: '—' },
  { table: 1, regime: 'High Temperature', classNum: 6, classTitle: 'Class 6: Abstraction from Olefin', paperName: 'AlphaOlefinRadicalDecompHO2-(hh)(h)(hh)', fwdA: '5.000e+13', fwdN: '0.00', fwdEa: '0.00', revA: '—', revN: '—', revEa: '—' },
  { table: 1, regime: 'High Temperature', classNum: 6, classTitle: 'Class 6: Abstraction from Olefin', paperName: 'AlphaOlefinRadicalDecompHO2-(rh)(h)(hh)', fwdA: '5.000e+13', fwdN: '0.00', fwdEa: '0.00', revA: '—', revN: '—', revEa: '—' },
  { table: 1, regime: 'High Temperature', classNum: 6, classTitle: 'Class 6: Abstraction from Olefin', paperName: 'AlphaOlefinRadicalDecompHO2-(hh)(h)(rh)', fwdA: '5.000e+13', fwdN: '0.00', fwdEa: '0.00', revA: '—', revN: '—', revEa: '—' },
  { table: 1, regime: 'High Temperature', classNum: 6, classTitle: 'Class 6: Abstraction from Olefin', paperName: 'AlphaOlefinRadicalDecompHO2-(rh)(h)(rh)', fwdA: '5.000e+13', fwdN: '0.00', fwdEa: '0.00', revA: '—', revN: '—', revEa: '—' },

  { table: 1, regime: 'High Temperature', classNum: 7, classTitle: 'Class 7: Addition of radical species to Olefin', paperName: 'OlefinToAldehydeDecomp-(rh)(hh)', fwdA: '1.000e+11', fwdN: '0.00', fwdEa: '16.747', revA: '—', revN: '—', revEa: '—' },
  { table: 1, regime: 'High Temperature', classNum: 7, classTitle: 'Class 7: Addition of radical species to Olefin', paperName: 'OlefinToAldehydeDecomp-(hh)(rh)', fwdA: '1.000e+11', fwdN: '0.00', fwdEa: '16.747', revA: '—', revN: '—', revEa: '—' },

  { table: 1, regime: 'High Temperature', classNum: 8, classTitle: 'Class 8: Alkenyl radical decomposition', paperName: 'PropylRadicalToEthene-(rh)(hh)(hhh)', fwdA: '4.988e+11', fwdN: '0.42', fwdEa: '122.49', revA: '8.500e+10', revN: '0.00', revEa: '32.620' },
  { table: 1, regime: 'High Temperature', classNum: 8, classTitle: 'Class 8: Alkenyl radical decomposition', paperName: 'PropylRadicalToEthene-(hh)(hh)(rhh)', fwdA: '3.175e+17', fwdN: '-2.08', fwdEa: '130.50', revA: '8.500e+10', revN: '0.00', revEa: '32.620' },
  { table: 1, regime: 'High Temperature', classNum: 8, classTitle: 'Class 8: Alkenyl radical decomposition', paperName: 'PropylRadicalToEthene-(rh)(hh)(rhh)', fwdA: '1.885e+14', fwdN: '-0.89', fwdEa: '124.33', revA: '8.500e+10', revN: '0.00', revEa: '32.620' },

  { table: 1, regime: 'High Temperature', classNum: 9, classTitle: 'Class 9: Olefin decomposition', paperName: 'BetaOlefinDecomp(qq)(q)(hh)(hhh)', fwdA: '1.000e+17', fwdN: '0.00', fwdEa: '297.262', revA: '1.000e+13', revN: '0.00', revEa: '0.000' },
  { table: 1, regime: 'High Temperature', classNum: 9, classTitle: 'Class 9: Olefin decomposition', paperName: 'BetaOlefinDecomp(qq)(q)(hh)(rhh)', fwdA: '1.000e+17', fwdN: '0.00', fwdEa: '297.262', revA: '1.000e+13', revN: '0.00', revEa: '0.000' },
  { table: 1, regime: 'High Temperature', classNum: 9, classTitle: 'Class 9: Olefin decomposition', paperName: 'BetaOlefinRadicalDecomp(qq)(q)(hh)(hh)', fwdA: '2.000e+13', fwdN: '0.00', fwdEa: '148.46', revA: '—', revN: '—', revEa: '—' },

  // ================= TABLE 2: Low-Temperature Reaction Classes (Classes 10-25) =================
  { table: 2, regime: 'Low Temperature', classNum: 10, classTitle: 'Class 10: Addition of Alkyl Radicals to O2', paperName: 'Primary-Carbon-Radical-(R + O2 -> RO2)', fwdA: '4.520e+12', fwdN: '0.00', fwdEa: '0.00', revA: '2.657e+20', revN: '-1.67', revEa: '148.040' },
  { table: 2, regime: 'Low Temperature', classNum: 10, classTitle: 'Class 10: Addition of Alkyl Radicals to O2', paperName: 'Secondary-Carbon-Radical-(R + O2 -> RO2)', fwdA: '7.540e+12', fwdN: '0.00', fwdEa: '0.00', revA: '1.357e+23', revN: '-2.36', revEa: '157.540' },

  { table: 2, regime: 'Low Temperature', classNum: 12, classTitle: 'Class 12: Alkyl peroxy radical isomerization', paperName: 'RO2-Isomerization-5RingPrimary', fwdA: '3.000e+11', fwdN: '0.00', fwdEa: '123.091', revA: '8.060e+11', revN: '-0.52', revEa: '60.122' },
  { table: 2, regime: 'Low Temperature', classNum: 12, classTitle: 'Class 12: Alkyl peroxy radical isomerization', paperName: 'RO2-Isomerization-5RingSecondary', fwdA: '2.000e+11', fwdN: '0.00', fwdEa: '112.415', revA: '2.123e+10', revN: '-0.11', revEa: '59.620' },
  { table: 2, regime: 'Low Temperature', classNum: 12, classTitle: 'Class 12: Alkyl peroxy radical isomerization', paperName: 'RO2-Isomerization-6RingPrimary', fwdA: '3.750e+10', fwdN: '0.00', fwdEa: '102.157', revA: '1.384e+12', revN: '-0.91', revEa: '38.392' },
  { table: 2, regime: 'Low Temperature', classNum: 12, classTitle: 'Class 12: Alkyl peroxy radical isomerization', paperName: 'RO2-Isomerization-6RingSecondary', fwdA: '2.500e+10', fwdN: '0.00', fwdEa: '87.294', revA: '2.653e+09', revN: '-0.11', revEa: '34.499' },
  { table: 2, regime: 'Low Temperature', classNum: 12, classTitle: 'Class 12: Alkyl peroxy radical isomerization', paperName: 'RO2-Isomerization-7RingPrimary', fwdA: '9.376e+09', fwdN: '0.00', fwdEa: '93.574', revA: '2.518e+10', revN: '-0.52', revEa: '30.605' },
  { table: 2, regime: 'Low Temperature', classNum: 12, classTitle: 'Class 12: Alkyl peroxy radical isomerization', paperName: 'RO2-Isomerization-7RingSecondary', fwdA: '3.125e+09', fwdN: '0.00', fwdEa: '79.758', revA: '3.317e+08', revN: '-0.11', revEa: '26.962' },
  { table: 2, regime: 'Low Temperature', classNum: 12, classTitle: 'Class 12: Alkyl peroxy radical isomerization', paperName: 'RO2-Isomerization-8RingPrimary', fwdA: '5.860e+08', fwdN: '0.00', fwdEa: '106.972', revA: '2.163e+10', revN: '-0.91', revEa: '43.207' },
  { table: 2, regime: 'Low Temperature', classNum: 12, classTitle: 'Class 12: Alkyl peroxy radical isomerization', paperName: 'RO2-Isomerization-8RingSecondary', fwdA: '3.906e+08', fwdN: '0.00', fwdEa: '92.318', revA: '4.146e+07', revN: '-0.11', revEa: '39.523' },

  { table: 2, regime: 'Low Temperature', classNum: 13, classTitle: 'Class 13: RO2 + HO2 = RO2H + O2', paperName: 'ROOHFromPeroxy-RHH', fwdA: '1.750e+10', fwdN: '0.00', fwdEa: '-13.711', revA: '5.974e+13', revN: '-0.85', revEa: '146.119' },
  { table: 2, regime: 'Low Temperature', classNum: 13, classTitle: 'Class 13: RO2 + HO2 = RO2H + O2', paperName: 'ROOHFromPeroxy-RRH', fwdA: '1.750e+10', fwdN: '0.00', fwdEa: '-13.711', revA: '5.974e+13', revN: '-0.85', revEa: '146.119' },

  { table: 2, regime: 'Low Temperature', classNum: 14, classTitle: 'Class 14: RO2 + H2O2 = RO2H + HO2', paperName: 'PeroxyFromHydrogenPeroxide-RHH', fwdA: '2.400e+12', fwdN: '0.00', fwdEa: '41.868', revA: '2.400e+12', revN: '0.00', revEa: '41.868' },
  { table: 2, regime: 'Low Temperature', classNum: 14, classTitle: 'Class 14: RO2 + H2O2 = RO2H + HO2', paperName: 'PeroxyFromHydrogenPeroxide-RRH', fwdA: '2.400e+12', fwdN: '0.00', fwdEa: '41.868', revA: '2.400e+12', revN: '0.00', revEa: '41.868' },

  { table: 2, regime: 'Low Temperature', classNum: 15, classTitle: 'Class 15: RO2 + CH3O2 = RO + CH3O + O2', paperName: 'RO2ToAlkoxy-(hhh)(rhh)', fwdA: '1.400e+16', fwdN: '-1.61', fwdEa: '7.787', revA: '—', revN: '—', revEa: '—' },
  { table: 2, regime: 'Low Temperature', classNum: 15, classTitle: 'Class 15: RO2 + CH3O2 = RO + CH3O + O2', paperName: 'RO2ToAlkoxy-(hhh)(rrh)', fwdA: '1.400e+16', fwdN: '-1.61', fwdEa: '7.787', revA: '—', revN: '—', revEa: '—' },

  { table: 2, regime: 'Low Temperature', classNum: 16, classTitle: 'Class 16: RO2 + RO2 = RO + RO + O2', paperName: 'RO2ToAlkoxy-(rhh)(rhh)', fwdA: '1.400e+16', fwdN: '-1.61', fwdEa: '7.787', revA: '—', revN: '—', revEa: '—' },
  { table: 2, regime: 'Low Temperature', classNum: 16, classTitle: 'Class 16: RO2 + RO2 = RO + RO + O2', paperName: 'RO2ToAlkoxy-(rhh)(rrh)', fwdA: '1.400e+16', fwdN: '-1.61', fwdEa: '7.787', revA: '—', revN: '—', revEa: '—' },
  { table: 2, regime: 'Low Temperature', classNum: 16, classTitle: 'Class 16: RO2 + RO2 = RO + RO + O2', paperName: 'RO2ToAlkoxy-(rrh)(rrh)', fwdA: '1.400e+16', fwdN: '-1.61', fwdEa: '7.787', revA: '—', revN: '—', revEa: '—' },

  { table: 2, regime: 'Low Temperature', classNum: 17, classTitle: 'Class 17: RO2H = RO + OH', paperName: 'AlkoxyFromPeroxy-RHH', fwdA: '1.500e+16', fwdN: '0.00', fwdEa: '177.939', revA: '—', revN: '—', revEa: '—' },
  { table: 2, regime: 'Low Temperature', classNum: 17, classTitle: 'Class 17: RO2H = RO + OH', paperName: 'AlkoxyFromPeroxy-RRH', fwdA: '1.250e+16', fwdN: '0.00', fwdEa: '174.170', revA: '—', revN: '—', revEa: '—' },

  { table: 2, regime: 'Low Temperature', classNum: 18, classTitle: 'Class 18: RO decomposition', paperName: 'AlkoxyDecomp-(rh)(hhh)', fwdA: '—', fwdN: '—', fwdEa: '—', revA: '1.000e+11', revN: '0.00', revEa: '49.822' },
  { table: 2, regime: 'Low Temperature', classNum: 18, classTitle: 'Class 18: RO decomposition', paperName: 'AlkoxyDecomp-(hh)(rhh)', fwdA: '—', fwdN: '—', fwdEa: '—', revA: '1.000e+11', revN: '0.00', revEa: '49.822' },
  { table: 2, regime: 'Low Temperature', classNum: 18, classTitle: 'Class 18: RO decomposition', paperName: 'AlkoxyDecomp-(rh)(rhh)', fwdA: '—', fwdN: '—', fwdEa: '—', revA: '1.000e+11', revN: '0.00', revEa: '49.822' },

  { table: 2, regime: 'Low Temperature', classNum: 19, classTitle: 'Class 19: QOOH = QO(cyclic) + OH', paperName: 'CyclicEtherFromQOOH-3Ring', fwdA: '6.000e+11', fwdN: '0.00', fwdEa: '92.109', revA: '—', revN: '—', revEa: '—' },
  { table: 2, regime: 'Low Temperature', classNum: 19, classTitle: 'Class 19: QOOH = QO(cyclic) + OH', paperName: 'CyclicEtherFromQOOH-4Ring', fwdA: '7.500e+10', fwdN: '0.00', fwdEa: '63.848', revA: '—', revN: '—', revEa: '—' },
  { table: 2, regime: 'Low Temperature', classNum: 19, classTitle: 'Class 19: QOOH = QO(cyclic) + OH', paperName: 'CyclicEtherFromQOOH-5Ring', fwdA: '9.375e+09', fwdN: '0.00', fwdEa: '29.307', revA: '—', revN: '—', revEa: '—' },
  { table: 2, regime: 'Low Temperature', classNum: 19, classTitle: 'Class 19: QOOH = QO(cyclic) + OH', paperName: 'CyclicEtherFromQOOH-6Ring', fwdA: '1.172e+09', fwdN: '0.00', fwdEa: '7.5362', revA: '—', revN: '—', revEa: '—' },

  { table: 2, regime: 'Low Temperature', classNum: 20, classTitle: 'Class 20: QOOH = olefin + HO2', paperName: 'BetaHPeroxyToOlefin-HHRH', fwdA: '1.610e+20', fwdN: '-2.52', fwdEa: '89.388', revA: '1.000e+11', revN: '0.00', revEa: '48.273' },
  { table: 2, regime: 'Low Temperature', classNum: 20, classTitle: 'Class 20: QOOH = olefin + HO2', paperName: 'BetaHPeroxyToOlefin-RHHH', fwdA: '1.610e+20', fwdN: '-2.52', fwdEa: '89.388', revA: '1.000e+11', revN: '0.00', revEa: '48.273' },
  { table: 2, regime: 'Low Temperature', classNum: 20, classTitle: 'Class 20: QOOH = olefin + HO2', paperName: 'BetaHPeroxyToOlefin-RHRH', fwdA: '1.610e+20', fwdN: '-2.52', fwdEa: '89.388', revA: '1.000e+11', revN: '0.00', revEa: '48.273' },

  { table: 2, regime: 'Low Temperature', classNum: 21, classTitle: 'Class 21: QOOH = Olefin + carbonyl + OH', paperName: 'OlefinCarbonylFromPeroxy-HH', fwdA: '2.470e+18', fwdN: '-1.55', fwdEa: '113.127', revA: '—', revN: '—', revEa: '—' },
  { table: 2, regime: 'Low Temperature', classNum: 21, classTitle: 'Class 21: QOOH = Olefin + carbonyl + OH', paperName: 'OlefinCarbonylFromPeroxy-RH', fwdA: '2.470e+18', fwdN: '-1.55', fwdEa: '113.127', revA: '—', revN: '—', revEa: '—' },

  { table: 2, regime: 'Low Temperature', classNum: 22, classTitle: 'Class 22: Addition of QOOH to O2', paperName: 'Activated-Secondary-Carbon-Radical-(R + O2 -> RO2)', fwdA: '7.540e+12', fwdN: '0.00', fwdEa: '0.00', revA: '1.367e+23', revN: '-2.37', revEa: '157.591' },
  { table: 2, regime: 'Low Temperature', classNum: 22, classTitle: 'Class 22: Addition of QOOH to O2', paperName: 'Activated-Primary-Carbon-Radical-(R + O2 -> RO2)', fwdA: '4.520e+12', fwdN: '0.00', fwdEa: '0.00', revA: '1.668e+20', revN: '-1.65', revEa: '147.710' },

  { table: 2, regime: 'Low Temperature', classNum: 23, classTitle: 'Class 23: Isomerization of O2QOOH & ketohydroperoxide formation', paperName: 'OOQOOH-Isomerization-5Ring-Primary', fwdA: '2.000e+11', fwdN: '0.00', fwdEa: '110.531', revA: '1.384e+05', revN: '1.22', revEa: '195.900' },
  { table: 2, regime: 'Low Temperature', classNum: 23, classTitle: 'Class 23: Isomerization of O2QOOH & ketohydroperoxide formation', paperName: 'OOQOOH-Isomerization-5Ring-Secondary', fwdA: '1.000e+11', fwdN: '0.00', fwdEa: '99.855', revA: '1.179e+04', revN: '1.40', revEa: '198.245' },
  { table: 2, regime: 'Low Temperature', classNum: 23, classTitle: 'Class 23: Isomerization of O2QOOH & ketohydroperoxide formation', paperName: 'OOQOOH-Isomerization-6Ring-Primary', fwdA: '2.500e+10', fwdN: '0.00', fwdEa: '89.597', revA: '3.303e+03', revN: '1.41', revEa: '188.573' },
  { table: 2, regime: 'Low Temperature', classNum: 23, classTitle: 'Class 23: Isomerization of O2QOOH & ketohydroperoxide formation', paperName: 'OOQOOH-Isomerization-6Ring-Secondary', fwdA: '1.250e+10', fwdN: '0.00', fwdEa: '74.734', revA: '1.615e+02', revN: '1.83', revEa: '185.056' },
  { table: 2, regime: 'Low Temperature', classNum: 23, classTitle: 'Class 23: Isomerization of O2QOOH & ketohydroperoxide formation', paperName: 'OOQOOH-Isomerization-7Ring-Primary', fwdA: '3.125e+09', fwdN: '0.00', fwdEa: '81.014', revA: '4.128e+02', revN: '1.41', revEa: '179.990' },
  { table: 2, regime: 'Low Temperature', classNum: 23, classTitle: 'Class 23: Isomerization of O2QOOH & ketohydroperoxide formation', paperName: 'OOQOOH-Isomerization-7Ring-Secondary', fwdA: '1.563e+09', fwdN: '0.00', fwdEa: '67.198', revA: '2.019e+01', revN: '1.83', revEa: '177.520' },
  { table: 2, regime: 'Low Temperature', classNum: 23, classTitle: 'Class 23: Isomerization of O2QOOH & ketohydroperoxide formation', paperName: 'OOQOOH-Isomerization-8Ring-Primary', fwdA: '3.906e+08', fwdN: '0.00', fwdEa: '94.412', revA: '5.160e+01', revN: '1.41', revEa: '193.388' },
  { table: 2, regime: 'Low Temperature', classNum: 23, classTitle: 'Class 23: Isomerization of O2QOOH & ketohydroperoxide formation', paperName: 'OOQOOH-Isomerization-8Ring-Secondary', fwdA: '1.953e+08', fwdN: '0.00', fwdEa: '79.758', revA: '3.190e+00', revN: '1.75', revEa: '191.420' },

  { table: 2, regime: 'Low Temperature', classNum: 24, classTitle: 'Class 24: Decomposition of ketohydroperoxide', paperName: 'KetoHydroPeroxideDecompToAldRadical-HRH', fwdA: '1.050e+16', fwdN: '0.00', fwdEa: '174.170', revA: '—', revN: '—', revEa: '—' },
  { table: 2, regime: 'Low Temperature', classNum: 24, classTitle: 'Class 24: Decomposition of ketohydroperoxide', paperName: 'KetoHydroPeroxideDecompToAldRadical-RHH', fwdA: '1.500e+16', fwdN: '0.00', fwdEa: '175.845', revA: '—', revN: '—', revEa: '—' },
  { table: 2, regime: 'Low Temperature', classNum: 24, classTitle: 'Class 24: Decomposition of ketohydroperoxide', paperName: 'KetoHydroPeroxideDecompToAldRadical-RRH', fwdA: '1.050e+16', fwdN: '0.00', fwdEa: '174.170', revA: '—', revN: '—', revEa: '—' },
  { table: 2, regime: 'Low Temperature', classNum: 24, classTitle: 'Class 24: Decomposition of ketohydroperoxide', paperName: 'KetoHydroPeroxideDecompToAldRadical-CHHHH', fwdA: '1.500e+16', fwdN: '0.00', fwdEa: '175.845', revA: '—', revN: '—', revEa: '—' },
  { table: 2, regime: 'Low Temperature', classNum: 24, classTitle: 'Class 24: Decomposition of ketohydroperoxide', paperName: 'KetoHydroPeroxideDecompToAldRadical-CHHRH', fwdA: '1.050e+16', fwdN: '0.00', fwdEa: '174.170', revA: '—', revN: '—', revEa: '—' },
  { table: 2, regime: 'Low Temperature', classNum: 24, classTitle: 'Class 24: Decomposition of ketohydroperoxide', paperName: 'KetoHydroPeroxideDecompositionC4', fwdA: '1.000e+16', fwdN: '0.00', fwdEa: '179.83', revA: '—', revN: '—', revEa: '—' },
  { table: 2, regime: 'Low Temperature', classNum: 24, classTitle: 'Class 24: Decomposition of ketohydroperoxide', paperName: 'KetoHydroPeroxideDecompositionC5', fwdA: '1.000e+16', fwdN: '0.00', fwdEa: '179.83', revA: '—', revN: '—', revEa: '—' },

  { table: 2, regime: 'Low Temperature', classNum: 25, classTitle: 'Class 25: Cyclic ether reactions with OH and HO2', paperName: 'CyclicEther-3Ring-(hh)', fwdA: '2.500e+12', fwdN: '0.00', fwdEa: '0.00', revA: '1.000e-30', revN: '0.00', revEa: '0.00' },
  { table: 2, regime: 'Low Temperature', classNum: 25, classTitle: 'Class 25: Cyclic ether reactions with OH and HO2', paperName: 'CyclicEther-3Ring-(rh)', fwdA: '2.500e+12', fwdN: '0.00', fwdEa: '0.00', revA: '1.000e-30', revN: '0.00', revEa: '0.00' },
  { table: 2, regime: 'Low Temperature', classNum: 25, classTitle: 'Class 25: Cyclic ether reactions with OH and HO2', paperName: 'CyclicEther-4Ring-(h)', fwdA: '2.500e+12', fwdN: '0.00', fwdEa: '0.00', revA: '1.000e-30', revN: '0.00', revEa: '0.00' },
  { table: 2, regime: 'Low Temperature', classNum: 25, classTitle: 'Class 25: Cyclic ether reactions with OH and HO2', paperName: 'CyclicEther-4Ring-(r)', fwdA: '2.500e+12', fwdN: '0.00', fwdEa: '0.00', revA: '1.000e-30', revN: '0.00', revEa: '0.00' },
  { table: 2, regime: 'Low Temperature', classNum: 25, classTitle: 'Class 25: Cyclic ether reactions with OH and HO2', paperName: 'CyclicEther-5Ring-(h)', fwdA: '2.500e+12', fwdN: '0.00', fwdEa: '0.00', revA: '1.000e-30', revN: '0.00', revEa: '0.00' },
  { table: 2, regime: 'Low Temperature', classNum: 25, classTitle: 'Class 25: Cyclic ether reactions with OH and HO2', paperName: 'CyclicEther-5Ring-(r)', fwdA: '2.500e+12', fwdN: '0.00', fwdEa: '0.00', revA: '1.000e-30', revN: '0.00', revEa: '0.00' },
  { table: 2, regime: 'Low Temperature', classNum: 25, classTitle: 'Class 25: Cyclic ether reactions with OH and HO2', paperName: 'CyclicEther-6Ring-(h)', fwdA: '2.500e+12', fwdN: '0.00', fwdEa: '0.00', revA: '1.000e-30', revN: '0.00', revEa: '0.00' },
  { table: 2, regime: 'Low Temperature', classNum: 25, classTitle: 'Class 25: Cyclic ether reactions with OH and HO2', paperName: 'CyclicEther-6Ring-(r)', fwdA: '2.500e+12', fwdN: '0.00', fwdEa: '0.00', revA: '1.000e-30', revN: '0.00', revEa: '0.00' },

  // ================= TABLE 3: Additional Classes (Alkenes, Aldehydes, Ketones, Ketenes) =================
  { table: 3, regime: 'Oxygenates & Alkenes', classNum: 26, classTitle: 'Table 3: Aldehyde H-Abstraction', paperName: 'AldehydeHAbstractionOH-(rh)', fwdA: '1.000e+13', fwdN: '0.00', fwdEa: '0.00', revA: '2.000e+13', revN: '0.00', revEa: '154.73' },
  { table: 3, regime: 'Oxygenates & Alkenes', classNum: 26, classTitle: 'Table 3: Aldehyde H-Abstraction', paperName: 'AldehydeHAbstractionH-(rh)', fwdA: '4.000e+13', fwdN: '0.00', fwdEa: '17.56', revA: '1.800e+13', revN: '0.00', revEa: '100.37' },
  { table: 3, regime: 'Oxygenates & Alkenes', classNum: 26, classTitle: 'Table 3: Aldehyde H-Abstraction', paperName: 'AldehydeHAbstractionCH3-(rh)', fwdA: '1.700e+12', fwdN: '0.00', fwdEa: '35.30', revA: '1.500e+13', revN: '0.00', revEa: '117.10' },
  { table: 3, regime: 'Oxygenates & Alkenes', classNum: 26, classTitle: 'Table 3: Aldehyde H-Abstraction', paperName: 'AldehydeHAbstractionO-(rh)', fwdA: '5.000e+12', fwdN: '0.00', fwdEa: '7.49', revA: '1.000e+12', revN: '0.00', revEa: '79.46' },
  { table: 3, regime: 'Oxygenates & Alkenes', classNum: 26, classTitle: 'Table 3: Aldehyde H-Abstraction', paperName: 'AldehydeHAbstractionO2-(rh)', fwdA: '2.000e+13', fwdN: '0.50', fwdEa: '176.48', revA: '1.000e+07', revN: '0.00', revEa: '167.28' },
  { table: 3, regime: 'Oxygenates & Alkenes', classNum: 26, classTitle: 'Table 3: Aldehyde H-Abstraction', paperName: 'AldehydeHAbstractionHO2-(rh)', fwdA: '2.800e+12', fwdN: '0.00', fwdEa: '56.88', revA: '1.000e+12', revN: '0.00', revEa: '41.82' },
  { table: 3, regime: 'Oxygenates & Alkenes', classNum: 26, classTitle: 'Table 3: Aldehyde H-Abstraction', paperName: 'AldehydeHAbstractionCH3O-(rh)', fwdA: '1.150e+11', fwdN: '0.00', fwdEa: '5.35', revA: '3.000e+11', revN: '0.00', revEa: '75.28' },
  { table: 3, regime: 'Oxygenates & Alkenes', classNum: 26, classTitle: 'Table 3: Aldehyde H-Abstraction', paperName: 'AldehydeHAbstractionCH3O2-(rh)', fwdA: '1.000e+12', fwdN: '0.00', fwdEa: '39.73', revA: '2.500e+10', revN: '0.00', revEa: '41.82' },

  { table: 3, regime: 'Oxygenates & Alkenes', classNum: 27, classTitle: 'Table 3: Alpha-to-Ketone H-Abstraction', paperName: 'H-Abstraction-AlphaToKetoneOH-(h)(rh)', fwdA: '4.670e+07', fwdN: '1.61', fwdEa: '-0.15', revA: '3.317e+09', revN: '1.25', revEa: '128.97' },
  { table: 3, regime: 'Oxygenates & Alkenes', classNum: 27, classTitle: 'Table 3: Alpha-to-Ketone H-Abstraction', paperName: 'H-Abstraction-AlphaToKetoneO2-(h)(rh)', fwdA: '2.000e+13', fwdN: '0.50', fwdEa: '176.48', revA: '1.000e+07', revN: '0.00', revEa: '167.28' },
  { table: 3, regime: 'Oxygenates & Alkenes', classNum: 27, classTitle: 'Table 3: Alpha-to-Ketone H-Abstraction', paperName: 'H-Abstraction-AlphaToKetoneO-(h)(rh)', fwdA: '5.000e+12', fwdN: '0.00', fwdEa: '7.49', revA: '1.000e+12', revN: '0.00', revEa: '79.46' },
  { table: 3, regime: 'Oxygenates & Alkenes', classNum: 27, classTitle: 'Table 3: Alpha-to-Ketone H-Abstraction', paperName: 'H-Abstraction-AlphaToKetoneH-(h)(rh)', fwdA: '5.000e+12', fwdN: '0.00', fwdEa: '7.49', revA: '1.000e+12', revN: '0.00', revEa: '79.46' },
  { table: 3, regime: 'Oxygenates & Alkenes', classNum: 27, classTitle: 'Table 3: Alpha-to-Ketone H-Abstraction', paperName: 'H-Abstraction-AlphaToKetoneHO2-(h)(rh)', fwdA: '2.950e+04', fwdN: '2.60', fwdEa: '58.17', revA: '1.244e+07', revN: '1.91', revEa: '55.70' },
  { table: 3, regime: 'Oxygenates & Alkenes', classNum: 27, classTitle: 'Table 3: Alpha-to-Ketone H-Abstraction', paperName: 'H-Abstraction-AlphaToKetoneCH3-(h)(rh)', fwdA: '1.700e+12', fwdN: '0.00', fwdEa: '35.30', revA: '1.500e+13', revN: '0.00', revEa: '117.10' },
  { table: 3, regime: 'Oxygenates & Alkenes', classNum: 27, classTitle: 'Table 3: Alpha-to-Ketone H-Abstraction', paperName: 'H-Abstraction-AlphaToKetoneCH3O2-(h)(rh)', fwdA: '1.150e+11', fwdN: '0.00', fwdEa: '5.35', revA: '3.000e+11', revN: '0.00', revEa: '75.28' },
  { table: 3, regime: 'Oxygenates & Alkenes', classNum: 27, classTitle: 'Table 3: Alpha-to-Ketone H-Abstraction', paperName: 'H-Abstraction-AlphaToKetoneCH3O-(h)(rh)', fwdA: '3.980e+12', fwdN: '0.00', fwdEa: '71.30', revA: '6.897e+15', revN: '-0.86', revEa: '65.82' },

  { table: 3, regime: 'Oxygenates & Alkenes', classNum: 28, classTitle: 'Table 3: Alkenyl, Ketone & Ketene Decomposition', paperName: 'AlkenylDecompToAlkyne-(h)(h)(hhh)', fwdA: '1.260e+14', fwdN: '0.00', fwdEa: '139.64', revA: '6.310e+11', revN: '0.00', revEa: '32.20' },
  { table: 3, regime: 'Oxygenates & Alkenes', classNum: 28, classTitle: 'Table 3: Alkenyl, Ketone & Ketene Decomposition', paperName: 'AlkenylDecompToAlkyne-(h)(h)(rhh)', fwdA: '1.260e+14', fwdN: '0.00', fwdEa: '139.64', revA: '6.310e+11', revN: '0.00', revEa: '32.20' },
  { table: 3, regime: 'Oxygenates & Alkenes', classNum: 28, classTitle: 'Table 3: Alkenyl, Ketone & Ketene Decomposition', paperName: 'KetoneRadicalDecomp-RHH', fwdA: '1.000e+11', fwdN: '0.00', fwdEa: '40.15', revA: '1.000e+11', revN: '0.00', revEa: '0.00' },
  { table: 3, regime: 'Oxygenates & Alkenes', classNum: 28, classTitle: 'Table 3: Alkenyl, Ketone & Ketene Decomposition', paperName: 'KeteneFormationRadicalDecomp-(hh)(rhh)', fwdA: '1.570e+13', fwdN: '0.00', fwdEa: '125.46', revA: '2.110e+11', revN: '0.00', revEa: '30.74' },
  { table: 3, regime: 'Oxygenates & Alkenes', classNum: 28, classTitle: 'Table 3: Alkenyl, Ketone & Ketene Decomposition', paperName: 'KeteneDecompHToCO-(hh)', fwdA: '1.760e+13', fwdN: '0.00', fwdEa: '6.10', revA: '—', revN: '—', revEa: '—' },
  { table: 3, regime: 'Oxygenates & Alkenes', classNum: 28, classTitle: 'Table 3: Alkenyl, Ketone & Ketene Decomposition', paperName: 'KeteneDecompHToCO-(rh)', fwdA: '1.760e+13', fwdN: '0.00', fwdEa: '6.10', revA: '—', revN: '—', revEa: '—' },
  { table: 3, regime: 'Oxygenates & Alkenes', classNum: 28, classTitle: 'Table 3: Alkenyl, Ketone & Ketene Decomposition', paperName: 'PentenylDecompToPropenyl-(hh)(hh)(hh)', fwdA: '2.500e+13', fwdN: '0.00', fwdEa: '188.19', revA: '—', revN: '—', revEa: '—' },
  { table: 3, regime: 'Oxygenates & Alkenes', classNum: 28, classTitle: 'Table 3: Alkenyl, Ketone & Ketene Decomposition', paperName: 'KeteneDecompHOToCO2-(hhh)(h)', fwdA: '1.730e+12', fwdN: '0.00', fwdEa: '-4.22', revA: '—', revN: '—', revEa: '—' },
  { table: 3, regime: 'Oxygenates & Alkenes', classNum: 28, classTitle: 'Table 3: Alkenyl, Ketone & Ketene Decomposition', paperName: 'KeteneDecompHOToCO2-(rhh)(h)', fwdA: '1.730e+12', fwdN: '0.00', fwdEa: '-4.22', revA: '—', revN: '—', revEa: '—' },
  { table: 3, regime: 'Oxygenates & Alkenes', classNum: 28, classTitle: 'Table 3: Alkenyl, Ketone & Ketene Decomposition', paperName: 'AldehydeDecompToKetylAlkene-Alkyl-(h)(hh)(hhh)', fwdA: '3.174e+14', fwdN: '-0.39', fwdEa: '125.04', revA: '1.230e+11', revN: '0.00', revEa: '32.62' },
  { table: 3, regime: 'Oxygenates & Alkenes', classNum: 28, classTitle: 'Table 3: Alkenyl, Ketone & Ketene Decomposition', paperName: 'AldehydeDecompToKetylAlkene-Alkyl-(h)(hh)(rhh)', fwdA: '1.863e+18', fwdN: '-1.30', fwdEa: '128.93', revA: '1.000e+11', revN: '0.00', revEa: '32.62' },
  { table: 3, regime: 'Oxygenates & Alkenes', classNum: 28, classTitle: 'Table 3: Alkenyl, Ketone & Ketene Decomposition', paperName: 'KetoneDecompToAlkene-Alkyl-(hh)(hh)', fwdA: '5.398e+17', fwdN: '-1.45', fwdEa: '108.90', revA: '2.500e+11', revN: '0.00', revEa: '32.62' },
  { table: 3, regime: 'Oxygenates & Alkenes', classNum: 28, classTitle: 'Table 3: Alkenyl, Ketone & Ketene Decomposition', paperName: 'KetoneDecompToAlkeneAndch2co-Alkyl-(hh)(hh)(hh)', fwdA: '1.426e+18', fwdN: '-1.53', fwdEa: '102.17', revA: '2.500e+11', revN: '0.00', revEa: '32.62' }
];

// Paper Section 2.1 pathway narratives matched by base name
const PATHWAY_NARRATIVES = {
  HighTemperatureRadical: {
    paperIndex: 1,
    regime: 'High Temperature',
    summary: 'Primary high-temperature pyrolysis pathway: unimolecular C–C bond scission and H-loss in Step 1, followed by intramolecular H-shift / ring isomerizations and β-scission into olefins plus smaller alkyl radicals.'
  },
  HAbstractionBySimpleRadical: {
    paperIndex: 2,
    regime: 'Initiation / Abstraction',
    summary: 'Abstracts a hydrogen atom from the seed alkane using 10 small abstractor radicals (OH, O, O2, HO2, CH3O, C2H5, C2H3, CH3O2, H, CH3) to produce the primary and secondary alkyl radical pool.'
  },
  BasicLowTemperature: {
    paperIndex: 3,
    regime: 'Low Temperature Core',
    summary: 'Core low-temperature chain-branching sequence (R + O2 ⇌ RO2 ⇌ QOOH + O2 ⇌ O2QOOH → ketohydroperoxide + OH → aldehydes & ketones) with an additional step reacting the resulting ketones.'
  },
  BasicLowTemperatureSideRxnsRO2: {
    paperIndex: 4,
    regime: 'Low Temperature Side',
    summary: 'Side reactions branching immediately after the first O2 addition (RO2 + HO2 / H2O2 / CH3O2 / RO2, ROOH decomposition to RO + OH, and alkoxy β-scission).'
  },
  BasicLowTemperatureSideRxnsQOOH: {
    paperIndex: 5,
    regime: 'Low Temperature Side',
    summary: 'Side reactions branching from QOOH after the first intramolecular H-shift (direct concerted HO2 elimination to olefins, and β-scission to olefin + carbonyl + OH), excluding cyclic ethers.'
  },
  CyclicEtherFromQOOH: {
    paperIndex: 6,
    regime: 'Low Temperature Cyclic',
    summary: 'Formation of 3-, 4-, 5-, and 6-membered cyclic ethers (QO) from QOOH with OH release, followed by cyclic ether oxidation and decomposition with OH and HO2.'
  },
  AldehydeDecomposition: {
    paperIndex: 7,
    regime: 'Oxygenate Consumption',
    summary: 'H-abstraction from aldehydes (both acyl-H and α-position) followed by decarbonylation and ketyl-alkene decomposition down to smaller simple radicals and CO.'
  },
  AlphaOlefinDecomp: {
    paperIndex: 8,
    regime: 'Olefin Consumption',
    summary: 'Two-step pathway for α-alkenyl radicals: formation by H-abstraction α to the double bond (or β C–C scission), followed by reaction with O or OH into shorter alkenes/alkenyls and aldehydes.'
  },
  OlefinDecompToRadical: {
    paperIndex: 9,
    regime: 'Olefin Consumption',
    summary: 'Multi-step decomposition of alkenyl radicals where the radical center is distant from the double bond (β, γ, or >3 carbons), yielding ethene, alkynes, and smaller simple alkyl radicals.'
  }
};

function normKey(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function basePathwayName(name) {
  return String(name || '').replace(/([_-]?[Vv]\d+(?:\.\d+)*|\d+)$/, '');
}

function unwrapRecordData(docData) {
  if (!docData) return null;
  if (typeof docData.jsonStr === 'string') {
    try {
      return JSON.parse(docData.jsonStr);
    } catch {
      return docData;
    }
  }
  if (docData.data && typeof docData.data === 'object') {
    return docData.data;
  }
  return docData;
}

function extractRateSummary(rec) {
  if (!rec || typeof rec !== 'object') return null;
  // Support both structured JSON fields and raw ReactionPattern ASCII / lstContent
  const nested = rec.RateConstants || rec.Rates || rec.ReactionRates || rec;
  const fwd = nested.Forward || nested.ForwardRxn || nested.ForwardReaction || nested.forward || null;
  const rev = nested.Reverse || nested.ReverseRxn || nested.ReverseReaction || nested.reverse || null;
  const fmt = (r) => {
    if (!r || typeof r !== 'object') return null;
    const A = r.Aconstant ?? r.A ?? r.PreExponential ?? r.a ?? null;
    const n = r.TempExp ?? r.n ?? r.TemperatureExponent ?? null;
    const Ea = r.Energy ?? r.Ea ?? r.ActivationEnergy ?? r.ea ?? null;
    if (A === null && n === null && Ea === null) return null;
    return {
      A: A !== null ? String(A) : '—',
      n: n !== null ? String(n) : '—',
      Ea: Ea !== null ? String(Ea) : '—'
    };
  };
  let f = fmt(fwd);
  let b = fmt(rev);
  // Also check raw text / lstContent / Values if present
  const rawTxt = String(rec.lstContent || rec.rawText || rec.RawData || '');
  if (!f && rawTxt) {
    const fMatch = rawTxt.match(/Forward\s*:\s*([\deE.+\-]+)\s+([\deE.+\-]+)\s+([\deE.+\-]+)/i);
    if (fMatch) f = { A: fMatch[1], n: fMatch[2], Ea: fMatch[3] };
  }
  if (!b && rawTxt) {
    const rMatch = rawTxt.match(/Reverse\s*:\s*([\deE.+\-]+)\s+([\deE.+\-]+)\s+([\deE.+\-]+)/i);
    if (rMatch) b = { A: rMatch[1], n: rMatch[2], Ea: rMatch[3] };
  }
  return (f || b) ? { forward: f, reverse: b } : null;
}

async function main() {
  const firestore = new Firestore({ projectId: PROJECT_ID });
  console.log(`[Export] Connecting to Firestore project '${PROJECT_ID}', System UID '${SYSTEM_UID}'...`);

  const fetchDbMap = async (dbName) => {
    const snap = await firestore.collection(`users/${SYSTEM_UID}/databases/${dbName}/records`).get();
    const byName = new Map();
    const byNorm = new Map();
    for (const doc of snap.docs) {
      const raw = unwrapRecordData(doc.data());
      const name = String(raw?.Name || doc.id || '').trim();
      const id = Number(raw?.ID ?? doc.data()?.keyId ?? 0);
      if (!name || /^\d+$/.test(name)) continue;
      const entry = { docId: doc.id, id, name, data: raw };
      // Prefer named doc if both numeric and named docs exist; otherwise keep numeric-keyed record
      if (!byName.has(name) || !/^\d+$/.test(doc.id)) {
        byName.set(name, entry);
        byNorm.set(normKey(name), entry);
      }
    }
    const all = Array.from(byName.values());
    return { byName, byNorm, all, totalDocs: snap.size };
  };

  const countUniqueRecords = (snap) => {
    const seen = new Set();
    for (const doc of snap.docs) {
      const raw = unwrapRecordData(doc.data());
      const name = String(raw?.Name || doc.id || '').trim();
      if (name && !/^\d+$/.test(name)) {
        seen.add(name);
      }
    }
    return seen.size;
  };

  // 1. Fetch System Catalogs
  const [pathSetsDb, pathwaysDb, rxnPatternsDb, moleculesSnap, substructuresSnap, thermoSnap, bensonSnap] = await Promise.all([
    fetchDbMap('MechanismPathSet'),
    fetchDbMap('MechanismPathway'),
    fetchDbMap('ReactionPatterns'),
    firestore.collection(`users/${SYSTEM_UID}/databases/Molecules/records`).get(),
    firestore.collection(`users/${SYSTEM_UID}/databases/Substructures/records`).get(),
    firestore.collection(`users/${SYSTEM_UID}/databases/Thermodynamics/records`).get(),
    firestore.collection(`users/${SYSTEM_UID}/databases/BensonTables/records`).get()
  ]);

  const molCount = countUniqueRecords(moleculesSnap);
  const subCount = countUniqueRecords(substructuresSnap);
  const thmCount = countUniqueRecords(thermoSnap);
  const bensonCount = countUniqueRecords(bensonSnap);

  console.log(`[Export] System catalog counts: PathSets=${pathSetsDb.all.length}, Pathways=${pathwaysDb.all.length}, RxnPatterns=${rxnPatternsDb.all.length}, Molecules=${molCount}, Substructures=${subCount}, Thermodynamics=${thmCount}, BensonTables=${bensonCount}`);

  // 2. Locate StandardLowTemperatureHexadecaneV1
  const pathSetEntry = pathSetsDb.byName.get(PATH_SET_NAME) || pathSetsDb.byNorm.get(normKey(PATH_SET_NAME));
  if (!pathSetEntry) {
    console.error(`[Export] ERROR: '${PATH_SET_NAME}' not found in System MechanismPathSet! Available:`, pathSetsDb.all.map(x => x.name));
    process.exit(1);
  }

  const pathSetData = pathSetEntry.data;
  const pathNames = Array.isArray(pathSetData.Paths) ? pathSetData.Paths : [];
  console.log(`[Export] Found '${pathSetEntry.name}' with ${pathNames.length} pathways:`, pathNames);

  // Track which pathways use each reaction pattern (keyed by exact system pattern name)
  const patternUsedByPathways = new Map();
  const addUsage = (patName, pwName) => {
    const k = normKey(patName);
    if (!patternUsedByPathways.has(k)) patternUsedByPathways.set(k, new Set());
    patternUsedByPathways.get(k).add(pwName);
  };

  // 3. Extract all pathways and their step sequences
  const exportedPathways = [];
  const allPathwayPatterns = new Set();
  const missingPathwayPatterns = [];

  for (let i = 0; i < pathNames.length; i++) {
    const pwName = String(pathNames[i] || '').trim();
    const pwEntry = pathwaysDb.byName.get(pwName) || pathwaysDb.byNorm.get(normKey(pwName));
    const base = basePathwayName(pwName);
    const meta = PATHWAY_NARRATIVES[base] || {
      paperIndex: i + 1,
      regime: 'Mechanism Pathway',
      summary: `Controlled sequential reaction pathway (${pwName}) in the StandardLowTemperatureHexadecaneV1 path set.`
    };

    if (!pwEntry) {
      exportedPathways.push({
        order: i + 1,
        name: pwName,
        baseName: base,
        foundInSystem: false,
        regime: meta.regime,
        summary: meta.summary,
        globalAuxMolecules: [],
        steps: [],
        totalPatterns: 0,
        uniquePatterns: 0
      });
      continue;
    }

    const rawPw = pwEntry.data || {};
    const globalAux = (rawPw.ExtraMolecules?.Molecules || []).map(m => String(m.Name || '').trim()).filter(Boolean);
    const rawSteps = Array.isArray(rawPw.Steps) ? rawPw.Steps : [];
    const uniqInPw = new Set();
    let totalInPw = 0;

    const steps = rawSteps.map((s, sIdx) => {
      const patterns = (s.Reactions?.Reactions || []).map(r => String(r.Name || '').trim()).filter(Boolean);
      const stepAux = (s.Molecules?.Molecules || []).map(m => String(m.Name || '').trim()).filter(Boolean);

      const enrichedPatterns = patterns.map(pName => {
        totalInPw++;
        uniqInPw.add(pName);
        allPathwayPatterns.add(pName);
        addUsage(pName, pwName);

        const exact = rxnPatternsDb.byName.get(pName);
        const fuzzy = !exact ? rxnPatternsDb.byNorm.get(normKey(pName)) : null;
        const resolved = exact || fuzzy;
        if (!resolved) {
          missingPathwayPatterns.push({ pathway: pwName, step: sIdx + 1, pattern: pName });
        }
        return {
          name: pName,
          systemName: resolved ? resolved.name : null,
          systemId: resolved ? resolved.id : null,
          foundInSystem: Boolean(resolved),
          matchType: exact ? 'exact' : (fuzzy ? 'normalized' : 'missing')
        };
      });

      return {
        stepNumber: sIdx + 1,
        name: String(s.Name || '').trim() || `Step ${sIdx + 1}`,
        auxMolecules: stepAux,
        patterns: enrichedPatterns
      };
    });

    exportedPathways.push({
      order: i + 1,
      name: pwEntry.name,
      baseName: base,
      foundInSystem: true,
      regime: meta.regime,
      summary: meta.summary,
      description: rawPw.Description || '',
      globalAuxMolecules: globalAux,
      steps,
      totalPatterns: totalInPw,
      uniquePatterns: uniqInPw.size
    });
  }

  // 4. Audit Tables 1-3 from Mersin et al. (2014) against System ReactionPatterns
  const tableRows = [];
  let exactMatches = 0;
  let aliasMatches = 0;
  let unmatchedPaperRows = 0;
  const aliasFindings = [];
  const missingPaperFindings = [];

  for (const row of PAPER_TABLES) {
    const exact = rxnPatternsDb.byName.get(row.paperName);
    const fuzzy = !exact ? rxnPatternsDb.byNorm.get(normKey(row.paperName)) : null;
    const resolved = exact || fuzzy;

    let matchStatus = 'missing';
    if (exact) {
      matchStatus = 'exact';
      exactMatches++;
    } else if (fuzzy) {
      matchStatus = 'alias';
      aliasMatches++;
      aliasFindings.push({
        table: row.table,
        classTitle: row.classTitle,
        paperName: row.paperName,
        systemName: fuzzy.name,
        systemId: fuzzy.id
      });
    } else {
      unmatchedPaperRows++;
      missingPaperFindings.push({
        table: row.table,
        classTitle: row.classTitle,
        paperName: row.paperName
      });
    }

    const usedInSet = patternUsedByPathways.get(normKey(resolved ? resolved.name : row.paperName)) || new Set();
    const dbRates = resolved ? extractRateSummary(resolved.data) : null;

    tableRows.push({
      table: row.table,
      regime: row.regime,
      classNum: row.classNum,
      classTitle: row.classTitle,
      paperName: row.paperName,
      systemName: resolved ? resolved.name : null,
      systemId: resolved ? resolved.id : null,
      matchStatus,
      inPathwaySet: usedInSet.size > 0,
      usedInPathways: Array.from(usedInSet),
      paperRates: {
        forward: { A: row.fwdA, n: row.fwdN, Ea: row.fwdEa },
        reverse: { A: row.revA, n: row.revN, Ea: row.revEa }
      },
      dbRates
    });
  }

  // Identify patterns used in StandardLowTemperatureHexadecaneV1 that are NOT in Tables 1-3 (e.g., extra/updated patterns)
  const paperNormSet = new Set(PAPER_TABLES.map(r => normKey(r.paperName)));
  const extraPathwayPatterns = Array.from(allPathwayPatterns)
    .filter(p => !paperNormSet.has(normKey(p)))
    .sort((a, b) => a.localeCompare(b))
    .map(p => {
      const resolved = rxnPatternsDb.byName.get(p) || rxnPatternsDb.byNorm.get(normKey(p));
      return {
        name: p,
        foundInSystem: Boolean(resolved),
        systemId: resolved ? resolved.id : null,
        usedInPathways: Array.from(patternUsedByPathways.get(normKey(p)) || [])
      };
    });

  // 5. Assemble Static JSON Bundle for Angular Public Pages
  const showcasePayload = {
    generatedAt: new Date().toISOString(),
    sourceProject: PROJECT_ID,
    pathSet: {
      name: pathSetEntry.name,
      title: pathSetData.Title || pathSetEntry.name,
      description: pathSetData.Description || 'Standard low- and high-temperature n-alkane pathway set from Mersin et al., Fuel 115 (2014) 132-144.',
      pathwayCount: exportedPathways.length,
      foundPathwayCount: exportedPathways.filter(p => p.foundInSystem).length
    },
    paper: {
      title: 'Hexadecane mechanisms: Comparison of hand-generated and automatically generated with pathways',
      authors: 'Ismail E. Mersin, Edward S. Blurock, Hakan S. Soyhan, Alexander A. Konnov',
      journal: 'Fuel',
      volume: '115',
      pages: '132-144',
      year: 2014,
      doi: '10.1016/j.fuel.2013.06.055',
      doiUrl: 'https://doi.org/10.1016/j.fuel.2013.06.055',
      generatedSpecies: 2176,
      generatedReactions: 7269,
      westbrookSpecies: 2115,
      westbrookReactions: 8157,
      seedRange: 'n-butane (C4) through n-hexadecane (C16)',
      baseMechanism: 'Linear C0-C4 submechanism extracted from Westbrook et al. (2009)'
    },
    systemCatalogStats: {
      molecules: molCount,
      substructures: subCount,
      reactionPatterns: rxnPatternsDb.all.length,
      thermodynamics: thmCount,
      bensonTables: bensonCount,
      pathways: pathwaysDb.all.length,
      pathSets: pathSetsDb.all.length
    },
    paritySummary: {
      paperTablePatternsTotal: PAPER_TABLES.length,
      paperExactMatches: exactMatches,
      paperAliasMatches: aliasMatches,
      paperVerifiedTotal: exactMatches + aliasMatches,
      paperMissingTotal: unmatchedPaperRows,
      pathwayUniquePatternsTotal: allPathwayPatterns.size,
      pathwayMissingPatternsTotal: missingPathwayPatterns.length,
      extraPathwayPatternsCount: extraPathwayPatterns.length
    },
    pathways: exportedPathways,
    reactionClassTables: tableRows,
    extraPathwayPatterns
  };

  fs.mkdirSync(path.dirname(JSON_OUT_PATH), { recursive: true });
  fs.writeFileSync(JSON_OUT_PATH, JSON.stringify(showcasePayload, null, 2), 'utf8');
  console.log(`[Export] Wrote static showcase JSON to ${JSON_OUT_PATH} (${(fs.statSync(JSON_OUT_PATH).size / 1024).toFixed(1)} KB)`);

  // 6. Write Internal Markdown Parity Report
  const md = [
    `# StandardLowTemperatureHexadecaneV1 — Paper vs. System Catalog Parity Report`,
    ``,
    `- **Generated:** ${showcasePayload.generatedAt}`,
    `- **Firestore Project:** \`${PROJECT_ID}\` (System Catalog)`,
    `- **Reference Paper:** Mersin et al., *Fuel* 115 (2014) 132–144 (\`10.1016/j.fuel.2013.06.055\`)`,
    ``,
    `## Summary Metrics`,
    ``,
    `| Check | Result |`,
    `|---|---|`,
    `| Pathways in \`${PATH_SET_NAME}\` found in System DB | **${showcasePayload.pathSet.foundPathwayCount} / ${showcasePayload.pathSet.pathwayCount}** |`,
    `| Unique patterns referenced across the ${showcasePayload.pathSet.pathwayCount} pathways | **${allPathwayPatterns.size}** (${missingPathwayPatterns.length} missing in System DB) |`,
    `| Paper Tables 1–3 patterns verified in System DB | **${exactMatches + aliasMatches} / ${PAPER_TABLES.length}** (${exactMatches} exact, ${aliasMatches} spelling/punctuation alias, ${unmatchedPaperRows} not matched) |`,
    `| Additional patterns in pathways beyond Tables 1–3 | **${extraPathwayPatterns.length}** |`,
    ``,
    `## Pathways in \`${PATH_SET_NAME}\``,
    ``,
    `| # | Pathway Name | Found | Steps | Total Pattern Refs | Unique Patterns |`,
    `|---|---|---|---:|---:|---:|`,
    ...exportedPathways.map(p => `| ${p.order} | \`${p.name}\` | ${p.foundInSystem ? 'Yes' : 'NO'} | ${p.steps.length} | ${p.totalPatterns} | ${p.uniquePatterns} |`),
    ``,
    `## Spelling / Naming Aliases (Paper Tables 1–3 vs. System Catalog)`,
    ``,
    aliasFindings.length === 0
      ? `_None — all matched patterns had identical names._`
      : [
          `| Table | Class | Paper Name (2014) | System Catalog Name | ID |`,
          `|---|---|---|---|---:|`,
          ...aliasFindings.map(a => `| Table ${a.table} | ${a.classTitle} | \`${a.paperName}\` | \`${a.systemName}\` | ${a.systemId} |`)
        ].join('\n'),
    ``,
    `## Paper Table 1–3 Patterns Not Automatically Matched in System Catalog`,
    ``,
    missingPaperFindings.length === 0
      ? `_None — 100% of Table 1–3 patterns were found!_`
      : [
          `| Table | Class | Paper Name (2014) |`,
          `|---|---|---|`,
          ...missingPaperFindings.map(m => `| Table ${m.table} | ${m.classTitle} | \`${m.paperName}\` |`)
        ].join('\n'),
    ``,
    `## Pathway References Missing in System Catalog`,
    ``,
    missingPathwayPatterns.length === 0
      ? `_None — 100% of reaction patterns referenced by the pathways exist in the System Catalog!_`
      : [
          `| Pathway | Step | Missing Pattern Name |`,
          `|---|---:|---|`,
          ...missingPathwayPatterns.map(m => `| \`${m.pathway}\` | ${m.step} | \`${m.pattern}\` |`)
        ].join('\n'),
    ``
  ].join('\n');

  fs.mkdirSync(path.dirname(REPORT_OUT_PATH), { recursive: true });
  fs.writeFileSync(REPORT_OUT_PATH, md, 'utf8');
  console.log(`[Export] Wrote parity report to ${REPORT_OUT_PATH}`);
  console.log(`[Export] Parity Summary:`, showcasePayload.paritySummary);
}

main().catch(err => {
  console.error('[Export] Fatal error:', err);
  process.exit(1);
});
