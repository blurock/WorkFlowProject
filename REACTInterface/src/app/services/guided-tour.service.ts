import { Injectable, computed, signal } from '@angular/core';

export interface GuidedTourQuickAction {
  label: string;
  icon: string;
  taskId: string;
  context: GuidedTourTargetContext;
}

export interface GuidedTourTargetContext {
  pathSetName?: string;
  pathwayName?: string;
  patternName?: string;
  seedMolecule?: string;
  nonce?: number;
}

export interface GuidedTourStep {
  id: string;
  stepNumber: number;
  title: string;
  paperRef: string;
  taskId: string;
  taskLabel: string;
  summary: string;
  instructions: string[];
  defaultContext: GuidedTourTargetContext;
  quickActions?: GuidedTourQuickAction[];
}

export interface GuidedTourDefinition {
  id: string;
  title: string;
  subtitle: string;
  guideRoute: string;
  steps: GuidedTourStep[];
}

const STORAGE_KEY = 'reactcloud_guided_tour_state_v1';

interface PersistedTourState {
  activeTourId: string | null;
  currentStepIndex: number;
  isCollapsed: boolean;
  completedStepIds: string[];
}

export const HEXADECANE_V1_TOUR: GuidedTourDefinition = {
  id: 'hexadecane-v1',
  title: 'StandardLowTemperatureHexadecaneV1 Walkthrough',
  subtitle: 'Mersin, Blurock, Soyhan & Konnov (Fuel 115, 2014) • Fast Demo Seed: hexane',
  guideRoute: '/guide/hexadecane-v1',
  steps: [
    {
      id: 'hx-step-1-pathset',
      stepNumber: 1,
      title: 'Inspect the 9-Pathway Blueprint',
      paperRef: 'Section 2.1 • 9 Pathways & 4 Rules of Thumb',
      taskId: 'examine-mechanism-path-sets',
      taskLabel: 'Mechanism Pathway Sets',
      summary:
        'Start inside the read-only Mechanism Pathway Sets viewer with StandardLowTemperatureHexadecaneV1 pre-selected.',
      instructions: [
        'Confirm all 9 pathways (High-T, H-Abstraction, Low-T Core RO2→QOOH→O2QOOH, Side Rxns, Cyclic Ethers, Aldehydes, and Olefins) appear in Tab 1.',
        'Click "Inspect Pathway" on BasicLowTemperatureV3 to open its 8 condensed steps in Tab 2, then click any pattern to view its 2D Ketcher representation in Tab 3.'
      ],
      defaultContext: {
        pathSetName: 'StandardLowTemperatureHexadecaneV1'
      }
    },
    {
      id: 'hx-step-2-patterns',
      stepNumber: 2,
      title: 'Inspect Landmark Reaction Patterns & 1-Based Atom Maps',
      paperRef: 'Tables 1–3 • Modified Arrhenius Rules & Ketcher 2D',
      taskId: 'rxn-patterns',
      taskLabel: 'Reaction Patterns',
      summary:
        'Verify that the exact reaction patterns published in Tables 1–3 exist in the System Catalog with 2D substructures, 1-based reactant/product atom numbering, and Arrhenius rate rules.',
      instructions: [
        'Click any landmark pattern chip below to open its 2D Ketcher viewer, 1-based Reactant (green) / Product (blue) atom correspondences, and Forward/Reverse kinetics directly in Tab 2.',
        'Notice that System scope is read-only; you can switch to Combined scope at any time to layer your own custom rates.'
      ],
      defaultContext: {
        patternName: 'RO2-Isomerization-6RingSecondary'
      },
      quickActions: [
        {
          label: 'Table 1: OH H-Abstraction',
          icon: 'biotech',
          taskId: 'rxn-patterns',
          context: { patternName: 'H-Abstraction-Hydroxyl-Radical-Primary' }
        },
        {
          label: 'Table 2: RO2 → QOOH (6-Ring)',
          icon: 'biotech',
          taskId: 'rxn-patterns',
          context: { patternName: 'RO2-Isomerization-6RingSecondary' }
        },
        {
          label: 'Table 2: Cyclic Ether (5-Ring)',
          icon: 'biotech',
          taskId: 'rxn-patterns',
          context: { patternName: 'CyclicEtherFromQOOH-5Ring' }
        },
        {
          label: 'Table 2: KHP Decomposition',
          icon: 'biotech',
          taskId: 'rxn-patterns',
          context: { patternName: 'KetoHydroPeroxideDecompToAldRadical-RHH' }
        }
      ]
    },
    {
      id: 'hx-step-3-test-pattern',
      stepNumber: 3,
      title: 'Run a Single Reaction Class Live on Hexane',
      paperRef: 'Table 1 Class 2 • Substructure Matching Demo',
      taskId: 'test-reaction-pattern',
      taskLabel: 'Test Reaction Pattern',
      summary:
        'Apply a single reaction pattern from the paper against hexane (a fast C6 stand-in for n-hexadecane) to watch chemdb match primary vs. secondary C–H sites in seconds.',
      instructions: [
        'We pre-filled seed molecule "hexane" and pattern "H-Abstraction-Hydroxyl-Radical-Secondary".',
        'Click Run Test to see REACTCLOUD automatically generate the distinct secondary hexyl radical isomers with 2D structures.'
      ],
      defaultContext: {
        seedMolecule: 'hexane',
        patternName: 'H-Abstraction-Hydroxyl-Radical-Secondary'
      }
    },
    {
      id: 'hx-step-4-submechanism',
      stepNumber: 4,
      title: 'Generate a Live Submechanism (BasicLowTemperatureV3)',
      paperRef: 'Section 2.1 • Low-T RO2 → QOOH → KHP Cascade',
      taskId: 'submechanism-from-path',
      taskLabel: 'Submechanism From a Path',
      summary:
        'Execute one full pathway from StandardLowTemperatureHexadecaneV1 on hexane to produce CHEMKIN .mech, 2D .sdf structures, and Benson group .thm thermodynamics.',
      instructions: [
        'Seed "hexane" and pathway "BasicLowTemperatureV3" (or switch to "HighTemperatureRadical" for an even faster 10-second run) are pre-selected.',
        'After generation completes, open the .mech artifact to browse condensed expandable reaction classes or toggle raw CHEMKIN ASCII view.'
      ],
      defaultContext: {
        seedMolecule: 'hexane',
        pathwayName: 'BasicLowTemperatureV3'
      },
      quickActions: [
        {
          label: 'Pre-fill HighTemperatureRadical (Fastest)',
          icon: 'bolt',
          taskId: 'submechanism-from-path',
          context: { seedMolecule: 'hexane', pathwayName: 'HighTemperatureRadical' }
        },
        {
          label: 'Pre-fill BasicLowTemperatureV3',
          icon: 'alt_route',
          taskId: 'submechanism-from-path',
          context: { seedMolecule: 'hexane', pathwayName: 'BasicLowTemperatureV3' }
        }
      ]
    },
    {
      id: 'hx-step-5-pathset-combine',
      stepNumber: 5,
      title: 'Scale to the Full 9-Pathway Set & Combine',
      paperRef: 'Section 2.2 • C4–C16 Generation + C0–C4 Base',
      taskId: 'submechanism-path-set',
      taskLabel: 'Submechanism from Path Set',
      summary:
        'Run all 9 pathways in StandardLowTemperatureHexadecaneV1 on hexane, then merge them in Combine Submechanisms. Repeating across C4–C16 and merging with the C0–C4 base reproduces the 2,176-species paper mechanism.',
      instructions: [
        'In Submechanism from Path Set, "hexane" and "StandardLowTemperatureHexadecaneV1" are pre-selected.',
        'Once the 9 submechanisms finish, click "Jump to Combine Submechanisms" below to merge the path set into one unified mechanism.'
      ],
      defaultContext: {
        seedMolecule: 'hexane',
        pathSetName: 'StandardLowTemperatureHexadecaneV1'
      },
      quickActions: [
        {
          label: 'Jump to Combine Submechanisms',
          icon: 'merge_type',
          taskId: 'combine-submechanisms',
          context: { seedMolecule: 'hexane', pathSetName: 'StandardLowTemperatureHexadecaneV1' }
        }
      ]
    },
    {
      id: 'hx-step-6-analysis',
      stepNumber: 6,
      title: 'Audit Completeness & Dead-Ends in AnalysisSuite',
      paperRef: 'Section 2.1 Rule 1 • Verify No Unconsumed Dead-End Species',
      taskId: 'analysis-transfer',
      taskLabel: 'Transfer to Analysis Suite',
      summary:
        'Mersin et al. Rule #1 requires that every terminal product react further in another pathway or enter the C0–C4 base. Transfer your combined mechanism into an AnalysisSuite .save workspace and trace its bipartite graph.',
      instructions: [
        'Use Transfer to Analysis Suite to load your generated/combined hexane mechanism into a self-contained versioned .save workspace.',
        'Then click "Jump to Find Mechanism Paths" to run bipartite path & cycle tracing from hexane and inspect any terminal end products.'
      ],
      defaultContext: {
        seedMolecule: 'hexane',
        pathSetName: 'StandardLowTemperatureHexadecaneV1'
      },
      quickActions: [
        {
          label: 'Jump to Find Mechanism Paths',
          icon: 'timeline',
          taskId: 'analysis-mechanism-paths',
          context: { seedMolecule: 'hexane' }
        }
      ]
    }
  ]
};

@Injectable({
  providedIn: 'root'
})
export class GuidedTourService {
  private readonly tours: Record<string, GuidedTourDefinition> = {
    'hexadecane-v1': HEXADECANE_V1_TOUR
  };

  public readonly activeTourId = signal<string | null>(null);
  public readonly currentStepIndex = signal<number>(0);
  public readonly isCollapsed = signal<boolean>(false);
  public readonly completedStepIds = signal<string[]>([]);
  public readonly tourTargetContext = signal<GuidedTourTargetContext | null>(null);

  public readonly activeTour = computed<GuidedTourDefinition | null>(() => {
    const id = this.activeTourId();
    return id ? (this.tours[id] ?? null) : null;
  });

  public readonly currentStep = computed<GuidedTourStep | null>(() => {
    const tour = this.activeTour();
    if (!tour) return null;
    const idx = Math.max(0, Math.min(this.currentStepIndex(), tour.steps.length - 1));
    return tour.steps[idx] ?? null;
  });

  constructor() {
    this.restoreState();
  }

  public startTour(
    tourId: string = 'hexadecane-v1',
    stepOneBased?: number,
    overrideContext?: Partial<GuidedTourTargetContext>
  ): GuidedTourStep | null {
    const tour = this.tours[tourId];
    if (!tour) return null;

    const idx = stepOneBased
      ? Math.max(0, Math.min(stepOneBased - 1, tour.steps.length - 1))
      : 0;

    this.activeTourId.set(tourId);
    this.currentStepIndex.set(idx);
    this.isCollapsed.set(false);

    const step = tour.steps[idx];
    this.setTargetContext({
      ...step.defaultContext,
      ...(overrideContext || {})
    });
    this.persistState();
    return step;
  }

  public goToStep(index: number): GuidedTourStep | null {
    const tour = this.activeTour();
    if (!tour) return null;
    const bounded = Math.max(0, Math.min(index, tour.steps.length - 1));
    this.currentStepIndex.set(bounded);
    const step = tour.steps[bounded];
    this.setTargetContext({ ...step.defaultContext });
    this.persistState();
    return step;
  }

  public nextStep(): GuidedTourStep | null {
    const step = this.currentStep();
    if (step) {
      this.markStepCompleted(step.id);
    }
    return this.goToStep(this.currentStepIndex() + 1);
  }

  public prevStep(): GuidedTourStep | null {
    return this.goToStep(this.currentStepIndex() - 1);
  }

  public markStepCompleted(stepId: string): void {
    const existing = this.completedStepIds();
    if (!existing.includes(stepId)) {
      this.completedStepIds.set([...existing, stepId]);
      this.persistState();
    }
  }

  public isStepCompleted(stepId: string): boolean {
    return this.completedStepIds().includes(stepId);
  }

  public applyQuickAction(action: GuidedTourQuickAction): string {
    this.setTargetContext({ ...action.context });
    return action.taskId;
  }

  public toggleCollapsed(): void {
    this.isCollapsed.set(!this.isCollapsed());
    this.persistState();
  }

  public exitTour(): void {
    this.activeTourId.set(null);
    this.tourTargetContext.set(null);
    this.persistState();
  }

  public setTargetContext(ctx: GuidedTourTargetContext): void {
    this.tourTargetContext.set({
      ...ctx,
      nonce: Date.now()
    });
  }

  private persistState(): void {
    try {
      const payload: PersistedTourState = {
        activeTourId: this.activeTourId(),
        currentStepIndex: this.currentStepIndex(),
        isCollapsed: this.isCollapsed(),
        completedStepIds: this.completedStepIds()
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors
    }
  }

  private restoreState(): void {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as PersistedTourState;
      if (parsed.activeTourId && this.tours[parsed.activeTourId]) {
        this.activeTourId.set(parsed.activeTourId);
        this.currentStepIndex.set(parsed.currentStepIndex || 0);
        this.isCollapsed.set(Boolean(parsed.isCollapsed));
        this.completedStepIds.set(Array.isArray(parsed.completedStepIds) ? parsed.completedStepIds : []);
        const step = this.currentStep();
        if (step) {
          this.setTargetContext({ ...step.defaultContext });
        }
      }
    } catch {
      // Ignore malformed storage
    }
  }
}
