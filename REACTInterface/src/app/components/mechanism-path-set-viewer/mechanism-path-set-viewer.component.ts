import { Component, OnInit, effect } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatCardModule } from '@angular/material/card';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTabsModule } from '@angular/material/tabs';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { MatInputModule } from '@angular/material/input';

import {
  MechanismPathSetsService,
  MechanismPathSet,
  PathSetSummaryItem
} from '../../services/mechanism-path-sets.service';
import { AuthService } from '../../services/auth.service';
import { GuidedTourService } from '../../services/guided-tour.service';
import { MechanismPathwayViewerComponent } from '../mechanism-pathway-viewer/mechanism-pathway-viewer.component';
import { RxnPatternInspectorComponent } from '../shared/rxn-pattern-inspector/rxn-pattern-inspector.component';

@Component({
  selector: 'app-mechanism-path-set-viewer',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    MatCardModule,
    MatButtonModule,
    MatIconModule,
    MatTabsModule,
    MatTooltipModule,
    MatSnackBarModule,
    MatProgressBarModule,
    MatFormFieldModule,
    MatSelectModule,
    MatInputModule,
    MechanismPathwayViewerComponent,
    RxnPatternInspectorComponent
  ],
  templateUrl: './mechanism-path-set-viewer.component.html',
  styleUrls: ['./mechanism-path-set-viewer.component.scss']
})
export class MechanismPathSetViewerComponent implements OnInit {
  // Stored Path Sets list
  public pathSets: PathSetSummaryItem[] = [];
  public selectedSetName: string = '';
  public isLoadingList: boolean = false;
  public isLoadingSet: boolean = false;

  // Currently loaded read-only Path Set
  public loadedSet: MechanismPathSet | null = null;
  public pathFilterQuery: string = '';
  public filteredPaths: { index: number; name: string }[] = [];

  // 3-Tab drill-down state:
  // 0: Path Set (list of mechanism paths)
  // 1: Mechanism Pathway (embedded <app-mechanism-pathway-viewer>)
  // 2: Reaction Pattern (<app-rxn-pattern-inspector> -> <app-rxn-pattern-detail>)
  public selectedTabIndex: number = 0;
  public selectedPathwayName: string | null = null;
  public selectedPatternName: string | null = null;

  private initialized = false;

  constructor(
    public authService: AuthService,
    private pathSetsService: MechanismPathSetsService,
    private guidedTourService: GuidedTourService,
    private snackBar: MatSnackBar
  ) {
    effect(() => {
      // Automatically refresh list when user changes Combined / Personal / System view scope
      this.authService.activeViewScope();
      if (this.initialized) {
        this.loadPathSetsList(true);
      }
    });

    effect(() => {
      const ctx = this.guidedTourService.tourTargetContext();
      if (ctx?.pathSetName && this.pathSets.some(s => s.Name === ctx.pathSetName) && this.selectedSetName !== ctx.pathSetName) {
        this.selectedSetName = ctx.pathSetName;
        this.loadPathSetByName(ctx.pathSetName);
      }
    });
  }

  ngOnInit(): void {
    this.initialized = true;
    this.loadPathSetsList(false);
  }

  public loadPathSetsList(forceRefresh: boolean = false): void {
    this.isLoadingList = true;
    this.pathSetsService.listPathSets(forceRefresh).subscribe({
      next: (items) => {
        this.pathSets = items || [];
        this.isLoadingList = false;

        const tourPreferred = this.guidedTourService.tourTargetContext()?.pathSetName;
        if (tourPreferred && this.pathSets.some(s => s.Name === tourPreferred)) {
          this.selectedSetName = tourPreferred;
          this.loadPathSetByName(this.selectedSetName);
        } else if (this.selectedSetName && this.pathSets.some(s => s.Name === this.selectedSetName)) {
          this.loadPathSetByName(this.selectedSetName);
        } else if (!this.selectedSetName && this.pathSets.length > 0) {
          this.selectedSetName = this.pathSets[0].Name;
          this.loadPathSetByName(this.selectedSetName);
        } else if (this.pathSets.length === 0) {
          this.selectedSetName = '';
          this.loadedSet = null;
          this.filteredPaths = [];
          this.selectedPathwayName = null;
          this.selectedPatternName = null;
        }
      },
      error: (err) => {
        console.error('[PathSetViewer] Failed to load path sets:', err);
        this.isLoadingList = false;
        this.snackBar.open('Failed to load stored mechanism path sets.', 'Close', { duration: 4000 });
      }
    });
  }

  public onPathSetSelectChange(name: string): void {
    if (name) {
      this.loadPathSetByName(name);
    }
  }

  public loadPathSetByName(name: string): void {
    const clean = (name || '').trim();
    if (!clean) return;

    this.isLoadingSet = true;
    this.pathFilterQuery = '';
    this.selectedTabIndex = 0;
    this.selectedPathwayName = null;
    this.selectedPatternName = null;

    this.pathSetsService.fetchPathSet(clean).subscribe({
      next: (set) => {
        this.isLoadingSet = false;
        if (!set) {
          this.loadedSet = null;
          this.filteredPaths = [];
          this.snackBar.open(`Mechanism path set '${clean}' was not found.`, 'Close', { duration: 3500 });
          return;
        }
        this.loadedSet = set;
        this.updateFilteredPaths();
      },
      error: (err) => {
        this.isLoadingSet = false;
        this.snackBar.open(`Failed to load path set '${clean}': ${err?.message || 'Server error'}`, 'Close', {
          duration: 4000
        });
      }
    });
  }

  public updateFilteredPaths(): void {
    const all = (this.loadedSet?.Paths || []).map((name, idx) => ({ index: idx + 1, name }));
    const q = (this.pathFilterQuery || '').trim().toLowerCase();
    this.filteredPaths = q
      ? all.filter(entry => entry.name.toLowerCase().includes(q))
      : all;
  }

  public clearPathFilter(): void {
    this.pathFilterQuery = '';
    this.updateFilteredPaths();
  }

  public trackByPath(_idx: number, entry: { index: number; name: string }): string {
    return `${entry.index}:${entry.name}`;
  }

  public selectMechanismPath(pathName: string): void {
    const clean = (pathName || '').trim();
    if (!clean) return;
    if (this.selectedPathwayName !== clean) {
      this.selectedPatternName = null;
    }
    this.selectedPathwayName = clean;
    this.selectedTabIndex = 1;
  }

  public onPatternSelected(patternName: string): void {
    const clean = (patternName || '').trim();
    if (!clean) return;
    this.selectedPatternName = clean;
    this.selectedTabIndex = 2;
  }

  public backToPathSetTab(): void {
    this.selectedTabIndex = 0;
  }

  public backToPathwayTab(): void {
    this.selectedTabIndex = 1;
  }
}
