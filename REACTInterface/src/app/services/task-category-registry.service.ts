import { Injectable } from '@angular/core';
import { TaskCategory } from '../models/task-category.models';

@Injectable({
  providedIn: 'root'
})
export class TaskCategoryRegistry {

  public readonly CATEGORIES: TaskCategory[] = [
    {
      id: 'explore',
      title: 'Explore & Inspect Data',
      description: 'Search and inspect database catalog items, chemical structures, and thermodynamic data',
      icon: 'manage_search',
      badge: 'EXPLORE',
      badgeColor: 'primary',
      isExpanded: true,
      tasks: [
        {
          id: 'molecules',
          title: 'Molecules List',
          inpFile: 'PrintMoleculeList.inp',
          description: 'Retrieve catalog of molecules from REACT database',
          icon: 'science',
          type: 'catalog-view'
        },
        {
          id: 'rxn-patterns',
          title: 'Reaction Patterns',
          inpFile: 'PrintRxnPatternsList.inp',
          description: 'Retrieve catalog of reaction patterns and kinetics templates',
          icon: 'schema',
          type: 'catalog-view'
        },
        {
          id: 'substructures',
          title: 'Sub-Structures',
          inpFile: 'PrintSubStructures.inp',
          description: 'Retrieve catalog of chemical sub-structures',
          icon: 'grain',
          type: 'catalog-view'
        },
        {
          id: 'benson-groups',
          title: 'Benson Groups',
          inpFile: 'PrintBensonList.inp',
          description: 'Retrieve catalog of Benson thermodynamic group contributions',
          icon: 'thermostat',
          type: 'catalog-view'
        },
        {
          id: 'mechanisms',
          title: 'Mechanisms List',
          inpFile: 'PrintMechanismList.inp',
          description: 'Retrieve catalog of reaction mechanisms from REACT database',
          icon: 'account_tree',
          type: 'catalog-view'
        },
        {
          id: 'examine-mechanism-path',
          title: 'Examine Mechanism Paths',
          description: 'Read-only inspection of stored mechanism pathways, condensed steps, and linked reaction pattern visualizations',
          icon: 'alt_route',
          type: 'examine-mechanism-path'
        },
        {
          id: 'examine-mechanism-path-sets',
          title: 'Examine Mechanism Path Sets',
          description: 'Read-only inspection of stored mechanism path sets with progressive tabs into each pathway and its reaction patterns',
          icon: 'collections_bookmark',
          type: 'examine-mechanism-path-sets'
        }
      ]
    },
    {
      id: 'db-operations',
      title: 'Database Operations',
      description: 'Search, verify, and register chemical structures and database records',
      icon: 'dns',
      badge: 'DATABASE',
      badgeColor: 'primary',
      isExpanded: true,
      tasks: [
        {
          id: 'search-structure-db',
          title: 'Search Structure in Database',
          description: 'Draw 2D chemical structure in Ketcher to query database for exact isomorphism and retrieve ID/Name',
          icon: 'saved_search',
          type: 'search-structure'
        },
        {
          id: 'read-check-store-db',
          title: 'Read, Check & Store Database Input',
          description: 'Upload source files, verify existence, and commit structures to database in 3 steps',
          icon: 'cloud_upload',
          type: 'read-check-store'
        },
        {
          id: 'admin-panel',
          title: 'Administration Panel',
          description: 'Database integrity verification, auto-synchronization, and catalog structural listings',
          icon: 'admin_panel_settings',
          type: 'admin-panel'
        }
      ]
    },
    {
      id: 'create',
      title: 'Create & Generate',
      description: 'Generate reaction mechanisms, build reaction pathways, and define custom species',
      icon: 'auto_awesome',
      badge: 'CREATE',
      badgeColor: 'accent',
      isExpanded: true,
      tasks: [
        {
          id: 'submechanism-from-path',
          title: 'Submechanism from Path',
          inpFile: 'CallChain.inp',
          description: 'Generate complete mechanism from molecule and mechanism pathway in Firestore',
          icon: 'alt_route',
          type: 'submechanism-creator'
        },
        {
          id: 'submechanism-path-set',
          title: 'Submechanism Path Set',
          inpFile: 'CallChain.inp',
          description: 'Generate a set of submechanisms for a molecule across multiple mechanism pathways in Firestore',
          icon: 'account_tree',
          type: 'submechanism-path-set'
        },
        {
          id: 'manage-path-sets',
          title: 'Manage Path Sets',
          description: 'Create, examine, edit, and store reusable sets of mechanism pathways in Firestore',
          icon: 'collections_bookmark',
          type: 'manage-path-sets'
        },
        {
          id: 'combine-submechanisms',
          title: 'Combine Submechanisms',
          inpFile: 'CombineMechanisms.inp',
          description: 'Combine a list of submechanisms (50-100+) into a single unified mechanism',
          icon: 'merge_type',
          type: 'combine-submechanisms'
        },
        {
          id: 'test-reaction-pattern',
          title: 'Test Reaction Pattern',
          inpFile: 'CallChain.inp',
          description: 'Execute and test reaction patterns on a drawn molecule with auxiliary radicals',
          icon: 'biotech',
          type: 'test-reaction-pattern'
        },
        {
          id: 'generate-mechanism',
          title: 'Mechanism Generator',
          description: 'Generate kinetic mechanisms from reactant sets and elementary rules',
          icon: 'account_tree',
          type: 'interactive-creator'
        },
        {
          id: 'build-rxn-pattern',
          title: 'Reaction Pattern Generator',
          description: 'Draw reaction template in Ketcher, assign atom correspondences, generate class patterns & store in REACT database',
          icon: 'hub',
          type: 'rxn-pat-generator'
        },
        {
          id: 'read-check-store-db',
          title: 'Read, Check & Store Database Input',
          description: 'Upload source files, verify existence, and commit structures to database in 3 steps',
          icon: 'cloud_upload',
          type: 'read-check-store'
        },
        {
          id: 'mechanism-pathway-creator',
          title: 'Mechanism Pathway Creator',
          description: 'Visually create, edit, check, and store reaction mechanism pathways in Firestore',
          icon: 'polyline',
          type: 'mechanism-pathway-creator'
        },
        {
          id: 'read-mol-properties',
          title: 'Read Molecule Properties from File',
          inpFile: 'ReadInMoleculeProperties.inp',
          description: 'Input molecule properties file (ROOTNAME.lst) to data/mol/molsdf and read properties into database',
          icon: 'upload_file',
          type: 'generic-file-input'
        },
        {
          id: 'read-sdf-molecules',
          title: 'Read SDF Molecules',
          inpFile: 'ReadMoleculesFromFile.inp',
          description: 'Input SDF molecule structure file (ROOTNAME.sdf) to data/mol/molsdf and read structures into database',
          icon: 'science',
          type: 'generic-file-input'
        },
        {
          id: 'create-molecule',
          title: 'Molecule Creator & Editor',
          description: 'Draw 2D chemical structures in Ketcher and register in REACT database',
          icon: 'add_circle',
          type: 'graphical-molecule-input'
        }
      ]
    },
    {
      id: 'analysis-suite',
      title: 'AnalysisSuite',
      description: 'Transfer REACT mechanisms and database objects, run .prg analysis workflows, and manage AnalysisSuite base states',
      icon: 'analytics',
      badge: 'ANALYSIS',
      badgeColor: 'accent',
      isExpanded: true,
      tasks: [
        {
          id: 'analysis-transfer',
          title: 'Transfer to AnalysisSuite',
          description: 'Stage 1: Translate REACT mechanisms, molecules, substructures, reactions, and reaction patterns into workspace .save Instances',
          icon: 'swap_horiz',
          type: 'analysis-transfer'
        },
        {
          id: 'analysis-native-import',
          title: 'Import Native AnalysisSuite Files',
          description: 'Stage 1b: Read native .sdf, InstanceSet .inp (C1CO, barbieri), .rxn, .mech, and .prg bundles directly into workspace .save',
          icon: 'upload_file',
          type: 'analysis-native-import'
        },
        {
          id: 'analysis-mechanism-paths',
          title: 'Find Mechanism Paths',
          description: 'Stage 2: Bipartite mechanism graph path & cycle search with hub pruning and end-of-path product discovery',
          icon: 'timeline',
          type: 'analysis-mechanism-paths'
        },
        {
          id: 'analysis-workspace',
          title: 'Analysis Workspace & Projects',
          description: 'Stage 2: Manage versioned AnalysisSuite project states (v0 -> v1 -> v2) and execute .prg workflows',
          icon: 'analytics',
          type: 'analysis-workspace'
        },
        {
          id: 'analysis-setup',
          title: 'Setup Pipeline & Base Templates',
          description: 'Initialize StandardMechanismSetup v0 base states and manage published workspace base templates',
          icon: 'tune',
          type: 'analysis-setup'
        }
      ]
    },
    {
      id: 'simulation',
      title: 'Simulation & Kinetics',
      description: 'Ignition delay, flame speed calculation, and kinetic modeling',
      icon: 'insights',
      badge: 'FUTURE',
      badgeColor: 'warn',
      isExpanded: false,
      tasks: [
        {
          id: 'ignition-delay',
          title: 'Ignition Delay Simulator',
          description: 'Simulate shock tube ignition delay times for chemical mechanisms',
          icon: 'timer',
          type: 'interactive-creator'
        },
        {
          id: 'flame-speed',
          title: 'Laminar Flame Speed',
          description: 'Calculate 1D laminar flame speeds across equivalence ratios',
          icon: 'local_fire_department',
          type: 'interactive-creator'
        }
      ]
    }
  ];

  public getAllCategories(): TaskCategory[] {
    return this.CATEGORIES;
  }
}
