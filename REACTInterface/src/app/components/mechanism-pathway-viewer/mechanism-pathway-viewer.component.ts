import { Component, OnInit, effect } from '@angular/core';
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
import { forkJoin, of } from 'rxjs';
import { catchError, map, switchMap } from 'rxjs/operators';

import {
  MechanismPathwaysService,
  ReadChainSet,
  PathwaySummaryItem,
  GroupedPathway,
  groupPathwayItems
} from '../../services/mechanism-pathways.service';
import { MechanismPathwayTreeComponent } from '../mechanism-pathway-tree/mechanism-pathway-tree.component';
import { RxnPatternDetailComponent } from '../task-list-view/details/rxn-pattern-detail.component';
import { CatalogItem } from '../../services/react-cloud-api.service';
import { RxnPatternsService } from '../../services/catalog/rxn-patterns.service';
import { MoleculesService } from '../../services/catalog/molecules.service';
import { SubstructuresService } from '../../services/catalog/substructures.service';
import { TaskOutputParserService } from '../../services/task-output-parser.service';
import { ChemStructureParserService } from '../../services/chem-structure-parser.service';
import { MoleculeSection } from '../../models/task-list.models';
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
    RxnPatternDetailComponent
  ],
  templateUrl: './mechanism-pathway-viewer.component.html',
  styleUrls: ['./mechanism-pathway-viewer.component.scss']
})
export class MechanismPathwayViewerComponent implements OnInit {
  // Stored pathways catalog for picker & tree dialog
  public storedPathways: PathwaySummaryItem[] = [];
  public groupedStoredPathways: GroupedPathway[] = [];
  public selectedPathwayName: string = '';
  public isLoadingList: boolean = false;
  public isLoadingPathway: boolean = false;

  // Currently examined read-only pathway
  public loadedPathway: ReadChainSet | null = null;
  public overallAuxMolecules: string[] = [];
  public steps: PathwayViewerStep[] = [];

  // Tab navigation (0: Pathway Steps, 1: Reaction Pattern Visualization)
  public selectedTabIndex: number = 0;

  // Reaction Pattern visualization state (for <app-rxn-pattern-detail>)
  public rxnPatternCatalog: CatalogItem[] = [];
  public selectedPatternItem: CatalogItem | null = null;
  public patternDetailOutput: string | null = null;
  public patternSections: MoleculeSection[] = [];
  public patternSdfContent: string | null = null;
  public isPatternLoading: boolean = false;

  private initialized = false;

  constructor(
    public authService: AuthService,
    private pathwayService: MechanismPathwaysService,
    private rxnPatternsService: RxnPatternsService,
    private moleculesService: MoleculesService,
    private substructuresService: SubstructuresService,
    private taskOutputParser: TaskOutputParserService,
    private chemParser: ChemStructureParserService,
    private dialog: MatDialog,
    private snackBar: MatSnackBar
  ) {
    effect(() => {
      // Re-fetch pathway list automatically if user switches Combined / Personal / System view scope
      this.authService.activeViewScope();
      if (this.initialized) {
        this.loadStoredPathwaysList();
        this.loadRxnPatternCatalog(true);
      }
    });
  }

  ngOnInit(): void {
    this.initialized = true;
    this.loadStoredPathwaysList();
    this.loadRxnPatternCatalog(false);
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

  private loadRxnPatternCatalog(forceRefresh: boolean = false): void {
    this.rxnPatternsService.getCatalogList('job1', forceRefresh).subscribe({
      next: (items) => {
        this.rxnPatternCatalog = items || [];
      },
      error: () => {
        this.rxnPatternCatalog = [];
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

    this.isLoadingPathway = true;
    this.selectedTabIndex = 0;

    this.pathwayService.fetchPathway(clean).subscribe({
      next: (pathway) => {
        this.isLoadingPathway = false;
        if (!pathway) {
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

        // Clear previously selected reaction pattern when switching pathways
        this.selectedPatternItem = null;
        this.patternDetailOutput = null;
        this.patternSections = [];
        this.patternSdfContent = null;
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
   * Opens the clicked Reaction Pattern in Tab 2 using <app-rxn-pattern-detail>.
   */
  public inspectReactionPattern(patternName: string, forceRefresh: boolean = false): void {
    const cleanName = (patternName || '').trim();
    if (!cleanName) return;

    const matched = this.rxnPatternCatalog.find(
      item => (item.name || '').toLowerCase() === cleanName.toLowerCase()
    );

    const catalogItem: CatalogItem = matched || {
      id: '',
      name: cleanName,
      rawLine: cleanName
    };

    this.selectedPatternItem = catalogItem;
    this.patternDetailOutput = null;
    this.patternSections = [];
    this.patternSdfContent = null;
    this.isPatternLoading = true;
    this.selectedTabIndex = 1;

    this.rxnPatternsService.getItemDetails(cleanName, 'job1', forceRefresh).subscribe({
      next: (detailOutput) => {
        this.patternDetailOutput = detailOutput;
        this.patternSdfContent = this.chemParser.extractSdfContent(detailOutput, cleanName);
        this.patternSections = this.taskOutputParser.parseSectionsFromOutput(
          detailOutput,
          'rxn-patterns',
          this.patternSdfContent
        );
        this.isPatternLoading = false;

        // If the backend did not embed a $RXN block directly, assemble it from constituent reactant/product SDFs
        const rxnHeader = this.chemParser.parseReactionHeader(detailOutput);
        if (
          rxnHeader &&
          (!this.patternSdfContent || !this.patternSdfContent.includes('$RXN')) &&
          (rxnHeader.reactantIds.length > 0 || rxnHeader.productIds.length > 0)
        ) {
          this.loadReactionMoleculeSdfs(rxnHeader, cleanName);
        }
      },
      error: (err) => {
        this.isPatternLoading = false;
        this.patternDetailOutput = `Failed to load reaction pattern '${cleanName}': ${err?.error?.error || err?.message || 'Unknown error'}`;
        this.patternSections = [
          {
            id: 1,
            title: 'Error Output',
            icon: 'error',
            content: this.patternDetailOutput,
            isExpanded: true
          }
        ];
      }
    });
  }

  private loadReactionMoleculeSdfs(
    rxnHeader: { reactantIds: string[]; productIds: string[] },
    patternName: string
  ): void {
    const sdfMap = this.chemParser.extractSdfBlockMap(this.patternDetailOutput || '');

    const fetchStructure = (id: string) => {
      if (sdfMap.has(id)) {
        return of(sdfMap.get(id)!);
      }
      return this.moleculesService.getItemDetails(id).pipe(
        map(output => this.chemParser.extractSdfContent(output) || ''),
        catchError(() => of('')),
        switchMap(sdf => {
          if (sdf) return of(sdf);
          return this.substructuresService.getItemDetails(id).pipe(
            map(output => this.chemParser.extractSdfContent(output) || ''),
            catchError(() => of(''))
          );
        })
      );
    };

    const reactantRequests = rxnHeader.reactantIds.map(fetchStructure);
    const productRequests = rxnHeader.productIds.map(fetchStructure);

    forkJoin({
      reactants: forkJoin(reactantRequests.length > 0 ? reactantRequests : [of('')]),
      products: forkJoin(productRequests.length > 0 ? productRequests : [of('')])
    }).subscribe(({ reactants, products }) => {
      const validReactants = reactants.filter(s => s && s.includes('M  END'));
      const validProducts = products.filter(s => s && s.includes('M  END'));

      if (validReactants.length > 0 || validProducts.length > 0) {
        const rxnFile = this.chemParser.buildRxnFileFromSdfBlocks(validReactants, validProducts, patternName);
        this.patternSdfContent = rxnFile;
        this.patternSections = this.taskOutputParser.parseSectionsFromOutput(
          this.patternDetailOutput || '',
          'rxn-patterns',
          this.patternSdfContent
        );
      }
    });
  }

  public backToStepsTab(): void {
    this.selectedTabIndex = 0;
  }

  public toggleAllPatternSections(expanded: boolean): void {
    this.patternSections.forEach(sec => (sec.isExpanded = expanded));
  }

  public copyPatternOutput(): void {
    if (!this.patternDetailOutput) return;
    navigator.clipboard.writeText(this.patternDetailOutput).then(() => {
      this.snackBar.open('Copied reaction pattern output to clipboard.', 'OK', { duration: 2500 });
    });
  }
}
