import { Injectable } from '@angular/core';
import { TaskCategory } from '../models/task-category.models';

@Injectable({
  providedIn: 'root'
})
export class TaskCategoryRegistry {

  public readonly CATEGORIES: TaskCategory[] = [
    {
      id: 'database-examine',
      title: 'Database Examine',
      description: 'Examine fundamental REACT database objects in read-only mode',
      tooltip: 'Examine fundamental REACT database objects in read-only mode: molecules, substructures, Benson rules, reaction patterns, pathways, path sets, and mechanisms.',
      icon: 'manage_search',
      badge: 'EXAMINE',
      badgeColor: 'primary',
      isExpanded: true,
      tasks: [
        {
          id: 'molecules',
          title: 'Molecules',
          inpFile: 'PrintMoleculeList.inp',
          description: 'Retrieve catalog of molecules from REACT database',
          tooltip: 'Inspect standard molecules in the database, typically forming the base mechanism hierarchy.',
          icon: 'science',
          type: 'catalog-view'
        },
        {
          id: 'substructures',
          title: 'Substructures',
          inpFile: 'PrintSubStructures.inp',
          description: 'Retrieve catalog of chemical sub-structures',
          tooltip: 'Inspect chemical substructures matched against species during reaction-pattern recognition.',
          icon: 'grain',
          type: 'catalog-view'
        },
        {
          id: 'benson-groups',
          title: 'Benson Groups',
          inpFile: 'PrintBensonList.inp',
          description: 'Retrieve catalog of Benson thermodynamic group contributions',
          tooltip: 'View Benson group additivity rules used by REACT to estimate thermodynamic properties.',
          icon: 'thermostat',
          type: 'catalog-view'
        },
        {
          id: 'rxn-patterns',
          title: 'Reaction Patterns',
          inpFile: 'PrintRxnPatternsList.inp',
          description: 'Retrieve catalog of reaction patterns and kinetics templates',
          tooltip: 'Inspect reaction patterns defining reactant substructure matching and structural changes within a reaction class.',
          icon: 'schema',
          type: 'catalog-view'
        },
        {
          id: 'examine-mechanism-path',
          title: 'Mechanism Pathways',
          description: 'Read-only inspection of stored mechanism pathways, condensed steps, and linked reaction pattern visualizations',
          tooltip: 'Examine stored sequential sets of reaction classes applied to a seed molecule to generate submechanisms (read-only).',
          icon: 'alt_route',
          type: 'examine-mechanism-path'
        },
        {
          id: 'examine-mechanism-path-sets',
          title: 'Mechanism Pathway Sets',
          description: 'Read-only inspection of stored mechanism path sets with progressive tabs into each pathway and its reaction patterns',
          tooltip: 'Examine standard sets of pathways grouped together to build consistent seed-molecule submechanisms (read-only).',
          icon: 'collections_bookmark',
          type: 'examine-mechanism-path-sets'
        },
        {
          id: 'mechanisms',
          title: 'Mechanisms',
          inpFile: 'PrintMechanismList.inp',
          description: 'Retrieve catalog of reaction mechanisms from REACT database',
          tooltip: 'Browse generated mechanisms stored in the database, including individual, intermediate combined, and final mechanisms.',
          icon: 'account_tree',
          type: 'catalog-view'
        }
      ]
    },
    {
      id: 'database-management',
      title: 'Database Management',
      description: 'Create and manage REACT database objects from files or visual editors',
      tooltip: 'Create and manage REACT database objects from standard input files or interactive visual editors.',
      icon: 'dns',
      badge: 'MANAGE',
      badgeColor: 'primary',
      isExpanded: false,
      tasks: [
        {
          id: 'read-check-store-db',
          title: 'Read, Check and Store',
          description: 'Upload source files, verify existence, and commit structures to database in 3 steps',
          tooltip: 'Upload standard input files to validate format, check for existing entries, and store new database objects.',
          icon: 'cloud_upload',
          type: 'read-check-store'
        },
        {
          id: 'create-molecule',
          title: 'Molecule Creator and Editor',
          description: 'Draw 2D chemical structures in Ketcher and register in REACT database',
          tooltip: 'Draw molecules or species in Ketcher and define names, alternate names, and thermodynamic information.',
          icon: 'add_circle',
          type: 'graphical-molecule-input'
        },
        {
          id: 'build-rxn-pattern',
          title: 'Reaction Pattern Generator',
          description: 'Draw reaction template in Ketcher, assign atom correspondences, generate class patterns & store in REACT database',
          tooltip: 'Define a reaction class using generic atoms (e.g., R), generate required substructures and rate rules, and approve atom correspondences.',
          icon: 'hub',
          type: 'rxn-pat-generator'
        }
      ]
    },
    {
      id: 'database-testing',
      title: 'Database Testing',
      description: 'Test database structures, reaction patterns, and pathways against seed molecules',
      tooltip: 'Test individual database structures, reaction patterns, and pathways against seed molecules to verify expected behavior.',
      icon: 'biotech',
      badge: 'TEST',
      badgeColor: 'accent',
      isExpanded: false,
      tasks: [
        {
          id: 'search-structure-db',
          title: 'Search Structure',
          description: 'Draw 2D chemical structure in Ketcher to query database for exact isomorphism and retrieve ID/Name',
          tooltip: 'Draw a molecule or substructure in Ketcher to check if it already exists in the database before creating it.',
          icon: 'saved_search',
          type: 'search-structure'
        },
        {
          id: 'test-reaction-pattern',
          title: 'Test Reaction Pattern',
          inpFile: 'CallChain.inp',
          description: 'Execute and test reaction patterns on a drawn molecule with auxiliary radicals',
          tooltip: 'Apply one or more reaction patterns to a seed molecule to verify that the expected reactions are generated.',
          icon: 'biotech',
          type: 'test-reaction-pattern'
        },
        {
          id: 'mechanism-pathway-creator',
          title: 'Mechanism Pathway Creator',
          description: 'Visually create, edit, check, and store reaction mechanism pathways in Firestore',
          tooltip: 'Create, modify, and test a mechanism pathway step-by-step against a seed molecule.',
          icon: 'polyline',
          type: 'mechanism-pathway-creator'
        }
      ]
    },
    {
      id: 'mechanism-creation',
      title: 'Mechanism Creation',
      description: 'Generate submechanisms from pathways or path sets and combine them into unified mechanisms',
      tooltip: 'Generate submechanisms from pathways or standard path sets and combine them into unified mechanisms.',
      icon: 'auto_awesome',
      badge: 'CREATE',
      badgeColor: 'accent',
      isExpanded: false,
      tasks: [
        {
          id: 'submechanism-from-path',
          title: 'Submechanism From a Path',
          inpFile: 'CallChain.inp',
          description: 'Generate complete mechanism from molecule and mechanism pathway in Firestore',
          tooltip: 'Apply a single mechanism pathway to a seed molecule to generate and verify a full submechanism.',
          icon: 'alt_route',
          type: 'submechanism-creator'
        },
        {
          id: 'manage-path-sets',
          title: 'Manage Path Sets',
          description: 'Create, examine, edit, and store reusable sets of mechanism pathways in Firestore',
          tooltip: 'Create and maintain standard sets of pathways (e.g., low- and high-temperature) used consistently across seed molecules.',
          icon: 'collections_bookmark',
          type: 'manage-path-sets'
        },
        {
          id: 'submechanism-path-set',
          title: 'Submechanism from Path Set',
          inpFile: 'CallChain.inp',
          description: 'Generate a set of submechanisms for a molecule across multiple mechanism pathways in Firestore',
          tooltip: 'Apply an entire standard path set to a seed molecule to generate its full suite of submechanisms.',
          icon: 'account_tree',
          type: 'submechanism-path-set'
        },
        {
          id: 'combine-submechanisms',
          title: 'Combine Submechanisms',
          inpFile: 'CombineMechanisms.inp',
          description: 'Combine a list of submechanisms (50-100+) into a single unified mechanism',
          tooltip: 'Merge selected submechanisms into a single consistent seed mechanism or final combined mechanism.',
          icon: 'merge_type',
          type: 'combine-submechanisms'
        }
      ]
    },
    {
      id: 'analysis-suite',
      title: 'Analysis Suite',
      description: 'Analyze generated mechanisms inside sequential versioned workspaces (.save)',
      tooltip: 'Analyze generated mechanisms inside sequential versioned workspaces (.save) rather than the persistent REACT database.',
      icon: 'analytics',
      badge: 'ANALYSIS',
      badgeColor: 'accent',
      isExpanded: false,
      tasks: [
        {
          id: 'analysis-setup',
          title: 'Workspace Pipeline Initialization',
          description: 'Initialize StandardMechanismSetup v0 base states and manage published workspace base templates',
          tooltip: 'Initialize the base AnalysisSuite workspace (typically run once) with the data structures required for mechanism analysis.',
          icon: 'tune',
          type: 'analysis-setup'
        },
        {
          id: 'analysis-transfer',
          title: 'Transfer to Analysis Suite',
          description: 'Translate REACT mechanisms, molecules, substructures, reactions, and reaction patterns into workspace .save Instances',
          tooltip: 'Load a generated mechanism or REACT database objects into a new versioned workspace in a project pipeline.',
          icon: 'swap_horiz',
          type: 'analysis-transfer'
        },
        {
          id: 'analysis-mechanism-paths',
          title: 'Find Mechanism Paths',
          description: 'Bipartite mechanism graph path & cycle search with hub pruning and end-of-path product discovery',
          tooltip: 'Trace forward reaction paths from a seed molecule to unreacted end products to verify completeness before combining mechanisms.',
          icon: 'timeline',
          type: 'analysis-mechanism-paths'
        },
        {
          id: 'analysis-workspace',
          title: 'AnalysisSuite Workspace & Projects',
          description: 'Manage versioned AnalysisSuite project states (v0 -> v1 -> v2)',
          tooltip: 'Inspect versioned AnalysisSuite projects and workspace snapshots, pin checkpoints, rollback, or prune old saves.',
          icon: 'analytics',
          type: 'analysis-workspace'
        },
        {
          id: 'analysis-native-import',
          title: 'Import Native AnalysisSuite Files',
          description: 'Read native .sdf, InstanceSet .inp (C1CO, barbieri), .rxn, .mech, and .prg bundles directly into workspace .save',
          tooltip: 'Advanced: Load native .sdf, InstanceSet .inp (C1CO, barbieri), .rxn, .mech files and execute custom .prg scripts directly in a workspace.',
          icon: 'upload_file',
          type: 'analysis-native-import'
        }
      ]
    }
  ];

  public getAllCategories(): TaskCategory[] {
    return this.CATEGORIES;
  }
}
