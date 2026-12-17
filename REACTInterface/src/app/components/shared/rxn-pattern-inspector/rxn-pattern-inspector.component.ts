import { Component, EventEmitter, Input, OnChanges, OnInit, Output, SimpleChanges, effect } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatCardModule } from '@angular/material/card';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { forkJoin, of } from 'rxjs';
import { catchError, map, switchMap } from 'rxjs/operators';

import { RxnPatternDetailComponent } from '../../task-list-view/details/rxn-pattern-detail.component';
import { CatalogItem } from '../../../services/react-cloud-api.service';
import { RxnPatternsService } from '../../../services/catalog/rxn-patterns.service';
import { MoleculesService } from '../../../services/catalog/molecules.service';
import { SubstructuresService } from '../../../services/catalog/substructures.service';
import { TaskOutputParserService } from '../../../services/task-output-parser.service';
import { ChemStructureParserService } from '../../../services/chem-structure-parser.service';
import { MoleculeSection } from '../../../models/task-list.models';
import { AuthService } from '../../../services/auth.service';

@Component({
  selector: 'app-rxn-pattern-inspector',
  standalone: true,
  imports: [
    CommonModule,
    MatCardModule,
    MatButtonModule,
    MatIconModule,
    MatProgressBarModule,
    MatSnackBarModule,
    RxnPatternDetailComponent
  ],
  styles: [`
    :host {
      display: block;
      width: 100%;
    }
    .pattern-inspector-wrap {
      display: flex;
      flex-direction: column;
      gap: 14px;
    }
    .pattern-detail-header-card {
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 12px;
      padding: 14px 18px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .pattern-header-toolbar {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
    }
    .pattern-title-group {
      display: flex;
      align-items: center;
      gap: 12px;
    }
    .pattern-header-icon {
      font-size: 28px;
      width: 28px;
      height: 28px;
    }
    .pattern-title-group h3 {
      margin: 0;
      font-size: 1.12rem;
      font-weight: 700;
      color: #0f172a;
      word-break: break-word;
    }
    .pattern-id-sub {
      font-size: 0.82rem;
      color: #64748b;
    }
    .pattern-header-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .empty-state-card {
      text-align: center;
      padding: 46px 24px;
      border-radius: 12px;
      border: 1px dashed #cbd5e1;
      background: #ffffff;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 10px;
    }
    .empty-icon {
      font-size: 48px;
      width: 48px;
      height: 48px;
      color: #94a3b8;
    }
    .empty-state-card h3 {
      margin: 0;
      font-size: 1.15rem;
      font-weight: 700;
      color: #0f172a;
    }
    .empty-state-card p {
      margin: 0 0 8px;
      max-width: 520px;
      font-size: 0.9rem;
      color: #64748b;
      line-height: 1.55;
    }
    .rxn-pattern-detail-wrapper {
      width: 100%;
    }
  `],
  template: `
    <div class="pattern-inspector-wrap">
      <!-- Detail Toolbar Header -->
      <mat-card class="pattern-detail-header-card mat-elevation-z1" *ngIf="selectedPatternItem">
        <div class="pattern-header-toolbar">
          <div class="pattern-title-group">
            <mat-icon color="accent" class="pattern-header-icon">schema</mat-icon>
            <div>
              <h3>{{ selectedPatternItem.name }}</h3>
              <span class="pattern-id-sub" *ngIf="selectedPatternItem.id">
                Reaction Pattern ID: #{{ selectedPatternItem.id }}
              </span>
              <span class="pattern-id-sub" *ngIf="!selectedPatternItem.id">
                Reaction Pattern Details (Read-Only)
              </span>
            </div>
          </div>

          <div class="pattern-header-actions">
            <button mat-stroked-button type="button" (click)="back.emit()">
              <mat-icon>arrow_back</mat-icon> {{ backLabel }}
            </button>
            <button
              mat-stroked-button
              color="primary"
              type="button"
              (click)="loadPattern(selectedPatternItem.name, true)"
              [disabled]="isLoading">
              <mat-icon>refresh</mat-icon> Refresh
            </button>
            <button mat-stroked-button type="button" (click)="toggleAllSections(true)" [disabled]="isLoading">
              <mat-icon>unfold_more</mat-icon> Expand All
            </button>
            <button mat-stroked-button type="button" (click)="toggleAllSections(false)" [disabled]="isLoading">
              <mat-icon>unfold_less</mat-icon> Collapse All
            </button>
            <button mat-flat-button color="primary" type="button" (click)="copyOutput()" [disabled]="!detailOutput">
              <mat-icon>content_copy</mat-icon> Copy Output
            </button>
          </div>
        </div>

        <mat-progress-bar *ngIf="isLoading" mode="indeterminate" color="primary"></mat-progress-bar>
      </mat-card>

      <!-- Empty State -->
      <mat-card class="empty-state-card" *ngIf="!selectedPatternItem && !isLoading">
        <mat-icon class="empty-icon">touch_app</mat-icon>
        <h3>No Reaction Pattern Selected</h3>
        <p>{{ emptyHint }}</p>
        <button mat-raised-button color="primary" type="button" (click)="back.emit()">
          <mat-icon>arrow_back</mat-icon> {{ backLabel }}
        </button>
      </mat-card>

      <!-- Existing Reaction Pattern Detail Component -->
      <div *ngIf="selectedPatternItem && !isLoading" class="rxn-pattern-detail-wrapper">
        <app-rxn-pattern-detail
          [item]="selectedPatternItem"
          [sections]="sections"
          [rawOutput]="detailOutput"
          [sdfContent]="sdfContent"
          (toggleAll)="toggleAllSections($event)"
          (copyOutput)="copyOutput()"
          (backToList)="back.emit()">
        </app-rxn-pattern-detail>
      </div>
    </div>
  `
})
export class RxnPatternInspectorComponent implements OnInit, OnChanges {
  @Input() patternName: string | null = null;
  @Input() backLabel: string = 'Back to Steps';
  @Input() emptyHint: string = 'Expand a step in the Mechanism Pathway tab and click any reaction pattern to view its 2D Ketcher reaction structure, rate parameters, atom correspondences, and database dependencies.';

  @Output() back = new EventEmitter<void>();

  public rxnPatternCatalog: CatalogItem[] = [];
  public selectedPatternItem: CatalogItem | null = null;
  public detailOutput: string | null = null;
  public sections: MoleculeSection[] = [];
  public sdfContent: string | null = null;
  public isLoading: boolean = false;

  private initialized = false;

  constructor(
    private authService: AuthService,
    private rxnPatternsService: RxnPatternsService,
    private moleculesService: MoleculesService,
    private substructuresService: SubstructuresService,
    private taskOutputParser: TaskOutputParserService,
    private chemParser: ChemStructureParserService,
    private snackBar: MatSnackBar
  ) {
    effect(() => {
      this.authService.activeViewScope();
      if (this.initialized) {
        this.loadCatalog(true);
      }
    });
  }

  ngOnInit(): void {
    this.initialized = true;
    this.loadCatalog(false);
    if (this.patternName && !this.selectedPatternItem) {
      this.loadPattern(this.patternName, false);
    }
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['patternName']) {
      const nextName = (this.patternName || '').trim();
      if (!nextName) {
        this.selectedPatternItem = null;
        this.detailOutput = null;
        this.sections = [];
        this.sdfContent = null;
        this.isLoading = false;
      } else {
        this.loadPattern(nextName, false);
      }
    }
  }

  private loadCatalog(forceRefresh: boolean): void {
    this.rxnPatternsService.getCatalogList('job1', forceRefresh).subscribe({
      next: (items) => {
        this.rxnPatternCatalog = items || [];
        // Update ID on currently selected item if it was loaded before catalog arrived
        if (this.selectedPatternItem && !this.selectedPatternItem.id) {
          const matched = this.rxnPatternCatalog.find(
            c => (c.name || '').toLowerCase() === this.selectedPatternItem!.name.toLowerCase()
          );
          if (matched) {
            this.selectedPatternItem = matched;
          }
        }
      },
      error: () => {
        this.rxnPatternCatalog = [];
      }
    });
  }

  public loadPattern(name: string, forceRefresh: boolean = false): void {
    const cleanName = (name || '').trim();
    if (!cleanName) return;

    const matched = this.rxnPatternCatalog.find(
      item => (item.name || '').toLowerCase() === cleanName.toLowerCase()
    );

    this.selectedPatternItem = matched || {
      id: '',
      name: cleanName,
      rawLine: cleanName
    };
    this.detailOutput = null;
    this.sections = [];
    this.sdfContent = null;
    this.isLoading = true;

    this.rxnPatternsService.getItemDetails(cleanName, 'job1', forceRefresh).subscribe({
      next: (output) => {
        this.detailOutput = output;
        this.sdfContent = this.chemParser.extractSdfContent(output, cleanName);
        this.sections = this.taskOutputParser.parseSectionsFromOutput(output, 'rxn-patterns', this.sdfContent);
        this.isLoading = false;

        const rxnHeader = this.chemParser.parseReactionHeader(output);
        if (
          rxnHeader &&
          (!this.sdfContent || !this.sdfContent.includes('$RXN')) &&
          (rxnHeader.reactantIds.length > 0 || rxnHeader.productIds.length > 0)
        ) {
          this.loadReactionMoleculeSdfs(rxnHeader, cleanName);
        }
      },
      error: (err) => {
        this.isLoading = false;
        this.detailOutput = `Failed to load reaction pattern '${cleanName}': ${err?.error?.error || err?.message || 'Unknown error'}`;
        this.sections = [
          {
            id: 1,
            title: 'Error Output',
            icon: 'error',
            content: this.detailOutput,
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
    const sdfMap = this.chemParser.extractSdfBlockMap(this.detailOutput || '');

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
        this.sdfContent = rxnFile;
        this.sections = this.taskOutputParser.parseSectionsFromOutput(
          this.detailOutput || '',
          'rxn-patterns',
          this.sdfContent
        );
      }
    });
  }

  public toggleAllSections(expanded: boolean): void {
    this.sections.forEach(sec => (sec.isExpanded = expanded));
  }

  public copyOutput(): void {
    if (!this.detailOutput) return;
    navigator.clipboard.writeText(this.detailOutput).then(() => {
      this.snackBar.open('Copied reaction pattern output to clipboard.', 'OK', { duration: 2500 });
    });
  }
}
