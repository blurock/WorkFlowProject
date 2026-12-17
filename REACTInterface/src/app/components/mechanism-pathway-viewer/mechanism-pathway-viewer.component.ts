import { Component, EventEmitter, Input, OnChanges, OnInit, Output, SimpleChanges, effect } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatCardModule } from '@angular/material/card';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTabsModule } from '@angular/material/tabs';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { MatDividerModule } from '@angular/material/divider';

import {
  MechanismPathwaysService,
  ReadChainSet,
  PathwaySummaryItem,
  GroupedPathway,
  groupPathwayItems
} from '../../services/mechanism-pathways.service';
import { MechanismPathwayTreeComponent } from '../mechanism-pathway-tree/mechanism-pathway-tree.component';
import { RxnPatternInspectorComponent } from '../shared/rxn-pattern-inspector/rxn-pattern-inspector.component';
import { AuthService } from '../../services/auth.service';

export interface PathwayViewerStep {
  stepNumber: number;
  name: string;
  reactionPatterns: string[];
  auxMolecules: string[];
  isExpanded: boolean;
}

@Component({
  selector: 'app-mechanism-pathway-viewer',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    MatCardModule,
    MatButtonModule,
    MatIconModule,
    MatTabsModule,
    MatTooltipModule,
    MatDialogModule,
    MatSnackBarModule,
    MatProgressBarModule,
    MatFormFieldModule,
    MatSelectModule,
    MatDividerModule,
    RxnPatternInspectorComponent
  ],
  templateUrl: './mechanism-pathway-viewer.component.html',
  styleUrls: ['./mechanism-pathway-viewer.component.scss']
})
export class MechanismPathwayViewerComponent implements OnInit, OnChanges {
  /**
   * When embedded inside another multi-tab viewer (e.g. Examine Mechanism Path Sets),
   * hides the top pathway-picker bar and emits (patternSelected) instead of rendering
   * a nested tab bar so the host can display the Reaction Pattern in its own next tab.
   */
  @Input() embeddedMode: boolean = false;
  @Input() externalPathwayName: string | null = null;
  @Input() activePatternName: string | null = null;
  @Input() embeddedBackLabel: string = 'Back to Path Set';

  @Output() patternSelected = new EventEmitter<string>();
  @Output() backToParent = new EventEmitter<void>();

  // Stored pathways catalog for standalone picker & tree dialog
  public storedPathways: PathwaySummaryItem[] = [];
  public groupedStoredPathways: GroupedPathway[] = [];
  public selectedPathwayName: string = '';
  public isLoadingList: boolean = false;
  public isLoadingPathway: boolean = false;

  // Currently examined read-only pathway
  public loadedPathway: ReadChainSet | null = null;
  public overallAuxMolecules: string[] = [];
  public steps: PathwayViewerStep[] = [];

  // Standalone 2-tab state (0: Pathway Steps, 1: Reaction Pattern)
  public selectedTabIndex: number = 0;
  public selectedPatternName: string | null = null;

  private initialized = false;

  constructor(
    public authService: AuthService,
    private pathwayService: MechanismPathwaysService,
    private dialog: MatDialog,
    private snackBar: MatSnackBar
  ) {
    effect(() => {
      // Re-fetch pathway list automatically if user switches Combined / Personal / System view scope
      this.authService.activeViewScope();
      if (this.initialized && !this.embeddedMode) {
        this.loadStoredPathwaysList();
      }
    });
  }

  ngOnInit(): void {
    this.initialized = true;
    if (!this.embeddedMode) {
      this.loadStoredPathwaysList();
    } else if (this.externalPathwayName) {
      this.loadPathwayByName(this.externalPathwayName);
    }
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['externalPathwayName'] && this.embeddedMode) {
      const nextName = (this.externalPathwayName || '').trim();
      if (!nextName) {
        this.loadedPathway = null;
        this.overallAuxMolecules = [];
        this.steps = [];
        this.selectedPathwayName = '';
      } else if (nextName !== this.selectedPathwayName || !this.loadedPathway) {
        this.selectedPathwayName = nextName;
        this.loadPathwayByName(nextName);
      }
    }
  }

  public get highlightedPatternName(): string | null {
    return this.embeddedMode ? this.activePatternName : this.selectedPatternName;
  }

  public loadStoredPathwaysList(): void {
    this.isLoadingList = true;
    this.pathwayService.listPathways().subscribe({
      next: (list) => {
        this.storedPathways = list || [];
        this.groupedStoredPathways = groupPathwayItems(this.storedPathways);
        this.isLoadingList = false;
      },
      error: (err) => {
        console.error('[PathwayViewer] Failed to load stored pathways:', err);
        this.isLoadingList = false;
        this.snackBar.open('Failed to load stored mechanism pathways.', 'Close', { duration: 4000 });
      }
    });
  }

  /**
   * Opens the exact "Load Stored Pathway from Tree" modal dialog to pick a pathway.
   */
  public openPathwayTreeDialog(): void {
    const dialogRef = this.dialog.open(MechanismPathwayTreeComponent, {
      width: '680px',
      maxWidth: '95vw',
      data: {
        title: 'Load Stored Pathway from Tree',
        groupedPathways: this.groupedStoredPathways,
        pathways: this.storedPathways.map(p => p.Name),
        multiSelect: false,
        selected: this.selectedPathwayName
      }
    });

    dialogRef.afterClosed().subscribe((selected: string | null) => {
      if (selected) {
        this.selectedPathwayName = selected;
        this.loadPathwayByName(selected);
      }
    });
  }

  public onDropdownPathwayChange(name: string): void {
    if (name) {
      this.loadPathwayByName(name);
    }
  }

  public loadPathwayByName(name: string): void {
    const clean = (name || '').trim();
    if (!clean) return;

    this.selectedPathwayName = clean;
    this.isLoadingPathway = true;
    this.selectedTabIndex = 0;

    this.pathwayService.fetchPathway(clean).subscribe({
      next: (pathway) => {
        this.isLoadingPathway = false;
        if (!pathway) {
          this.loadedPathway = null;
          this.steps = [];
          this.overallAuxMolecules = [];
          this.snackBar.open(`Mechanism pathway '${clean}' was not found.`, 'Close', { duration: 3500 });
          return;
        }
        this.loadedPathway = pathway;
        this.overallAuxMolecules = (pathway.ExtraMolecules?.Molecules || [])
          .map(m => (m.Name || '').trim())
          .filter(Boolean);

        // Start every step condensed to a clean one-line summary with eye toggle
        this.steps = (pathway.Steps || []).map((s, idx) => ({
          stepNumber: idx + 1,
          name: (s.Name || '').trim() || `Step ${idx + 1}`,
          reactionPatterns: (s.Reactions?.Reactions || [])
            .map(r => (r.Name || '').trim())
            .filter(Boolean),
          auxMolecules: (s.Molecules?.Molecules || [])
            .map(m => (m.Name || '').trim())
            .filter(Boolean),
          isExpanded: false
        }));

        if (!this.embeddedMode) {
          this.selectedPatternName = null;
        }
      },
      error: (err) => {
        this.isLoadingPathway = false;
        this.snackBar.open(`Failed to load pathway '${clean}': ${err?.message || 'Server error'}`, 'Close', {
          duration: 4000
        });
      }
    });
  }

  public toggleStep(step: PathwayViewerStep): void {
    step.isExpanded = !step.isExpanded;
  }

  public expandAllSteps(): void {
    this.steps.forEach(s => (s.isExpanded = true));
  }

  public collapseAllSteps(): void {
    this.steps.forEach(s => (s.isExpanded = false));
  }

  public getTotalPatternsCount(): number {
    return this.steps.reduce((acc, s) => acc + s.reactionPatterns.length, 0);
  }

  public getUniquePatternsCount(): number {
    const uniq = new Set<string>();
    this.steps.forEach(s => s.reactionPatterns.forEach(p => uniq.add(p)));
    return uniq.size;
  }

  /**
   * Clicking a reaction pattern either emits to the host multi-tab viewer (embeddedMode)
   * or switches to standalone Tab 2 to render <app-rxn-pattern-inspector>.
   */
  public inspectReactionPattern(patternName: string): void {
    const cleanName = (patternName || '').trim();
    if (!cleanName) return;

    if (this.embeddedMode) {
      this.patternSelected.emit(cleanName);
    } else {
      this.selectedPatternName = cleanName;
      this.selectedTabIndex = 1;
    }
  }

  public backToStepsTab(): void {
    this.selectedTabIndex = 0;
  }
}
