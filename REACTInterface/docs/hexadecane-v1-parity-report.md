# StandardLowTemperatureHexadecaneV1 — Paper vs. System Catalog Parity Report

- **Generated:** 2026-12-20T14:49:29.098Z
- **Firestore Project:** `blurock-database` (System Catalog)
- **Reference Paper:** Mersin et al., *Fuel* 115 (2014) 132–144 (`10.1016/j.fuel.2013.06.055`)

## Summary Metrics

| Check | Result |
|---|---|
| Pathways in `StandardLowTemperatureHexadecaneV1` found in System DB | **9 / 9** |
| Unique patterns referenced across the 9 pathways | **500** (0 missing in System DB) |
| Paper Tables 1–3 patterns verified in System DB | **143 / 151** (137 exact, 6 spelling/punctuation alias, 8 not matched) |
| Additional patterns in pathways beyond Tables 1–3 | **362** |

## Pathways in `StandardLowTemperatureHexadecaneV1`

| # | Pathway Name | Found | Steps | Total Pattern Refs | Unique Patterns |
|---|---|---|---:|---:|---:|
| 1 | `HighTemperatureRadical` | Yes | 2 | 122 | 122 |
| 2 | `HAbstractionBySimpleRadical2` | Yes | 1 | 15 | 15 |
| 3 | `BasicLowTemperatureV3` | Yes | 8 | 219 | 132 |
| 4 | `BasicLowTemperatureSideRxnsRO2V4` | Yes | 5 | 44 | 29 |
| 5 | `BasicLowTemperatureSideRxnsQOOHV3.1` | Yes | 4 | 30 | 30 |
| 6 | `CyclicEtherFromQOOHV4` | Yes | 6 | 59 | 59 |
| 7 | `AldehydeDecompositionV6` | Yes | 8 | 176 | 144 |
| 8 | `AlphaOlefinDecomp` | Yes | 4 | 66 | 66 |
| 9 | `OlefinDecompToRadicalV3` | Yes | 6 | 157 | 141 |

## Spelling / Naming Aliases (Paper Tables 1–3 vs. System Catalog)

| Table | Class | Paper Name (2014) | System Catalog Name | ID |
|---|---|---|---|---:|
| Table 1 | Class 1: Unimolecular decomposition | `HlossDecomposition-(rhh)` | `HLossDecomposition-(rhh)` | 10365 |
| Table 1 | Class 4: Alkyl radical oxidation to Olefin | `Ethyl-Radical(rh)(hhh)-Oxidation-to-Olefin` | `ethyl-radical(rh)(hhh)-oxidation-to-olefin` | 10037 |
| Table 1 | Class 4: Alkyl radical oxidation to Olefin | `Ethyl-Radical(hh)(rhh)-Oxidation-to-Olefin` | `ethyl-radical(hh)(rhh)-oxidation-to-olefin` | 10038 |
| Table 1 | Class 4: Alkyl radical oxidation to Olefin | `Ethyl-Radical(rh)(rhh)-Oxidation-to-Olefin` | `ethyl-radical(rh)(rhh)-oxidation-to-olefin` | 10040 |
| Table 2 | Class 22: Addition of QOOH to O2 | `Activated-Secondary-Carbon-Radical-(R + O2 -> RO2)` | `Activated-Secondary-Carbon-Radical-(R.+O2-->RO2.)` | 10031 |
| Table 2 | Class 22: Addition of QOOH to O2 | `Activated-Primary-Carbon-Radical-(R + O2 -> RO2)` | `Activated-Primary-Carbon-Radical-(R.+O2-->RO2.)` | 10030 |

## Paper Table 1–3 Patterns Not Automatically Matched in System Catalog

| Table | Class | Paper Name (2014) |
|---|---|---|
| Table 1 | Class 7: Addition of radical species to Olefin | `OlefinToAldehydeDecomp-(hh)(rh)` |
| Table 2 | Class 10: Addition of Alkyl Radicals to O2 | `Primary-Carbon-Radical-(R + O2 -> RO2)` |
| Table 2 | Class 10: Addition of Alkyl Radicals to O2 | `Secondary-Carbon-Radical-(R + O2 -> RO2)` |
| Table 2 | Class 15: RO2 + CH3O2 = RO + CH3O + O2 | `RO2ToAlkoxy-(hhh)(rhh)` |
| Table 2 | Class 15: RO2 + CH3O2 = RO + CH3O + O2 | `RO2ToAlkoxy-(hhh)(rrh)` |
| Table 2 | Class 16: RO2 + RO2 = RO + RO + O2 | `RO2ToAlkoxy-(rhh)(rhh)` |
| Table 2 | Class 16: RO2 + RO2 = RO + RO + O2 | `RO2ToAlkoxy-(rhh)(rrh)` |
| Table 2 | Class 16: RO2 + RO2 = RO + RO + O2 | `RO2ToAlkoxy-(rrh)(rrh)` |

## Pathway References Missing in System Catalog

_None — 100% of reaction patterns referenced by the pathways exist in the System Catalog!_
