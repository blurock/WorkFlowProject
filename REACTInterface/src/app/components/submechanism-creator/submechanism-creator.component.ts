import { Component, OnInit, effect } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatAutocompleteModule, MatAutocompleteSelectedEvent } from '@angular/material/autocomplete';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { MatTabsModule } from '@angular/material/tabs';
import { MatChipsModule } from '@angular/material/chips';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';

import { ReactCloudApiService, CatalogItem, MechanismStorageFile } from '../../services/react-cloud-api.service';
import { MoleculesService } from '../../services/catalog/molecules.service';
import { GuidedTourService } from '../../services/guided-tour.service';
import { GroupedPathway, groupPathwayItems, filterGroupedPathways } from '../../services/mechanism-pathways.service';
import { MechanismOutputViewerComponent } from '../mechanism-output-viewer/mechanism-output-viewer.component';
import { DatabaseStructureSelectorComponent } from '../database-structure-selector/database-structure-selector.component';
import { MechanismPathwayTreeComponent } from '../mechanism-pathway-tree/mechanism-pathway-tree.component';

@Component({
  selector: 'app-submechanism-creator',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    MatCardModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatAutocompleteModule,
    MatButtonModule,
    MatIconModule,
    MatProgressBarModule,
    MatSnackBarModule,
    MatTabsModule,
    MatChipsModule,
    MatDialogModule,
    MechanismPathwayTreeComponent,
    MechanismOutputViewerComponent,
    DatabaseStructureSelectorComponent
  ],
  templateUrl: './submechanism-creator.component.html',
  styleUrls: ['./submechanism-creator.component.scss']
})
export class SubmechanismCreatorComponent implements OnInit {
  public molecule: string = 'propane';
  public supplement: string = 'oxygen';
  public rootName: string = 'BasicLowTemp';

  public availableMolecules: CatalogItem[] = [];
  public filteredMolecules: CatalogItem[] = [];
  public isMoleculesLoading: boolean = false;

  public availablePaths: string[] = [];
  public filteredPaths: string[] = [];
  public groupedPaths: GroupedPathway[] = [];
  public filteredGroupedPaths: GroupedPathway[] = [];
  public isPathsLoading: boolean = false;

  public presetPaths: string[] = [
    'BasicLowTemperature',
    'BasicLowTemp',
    'AlkeneFromRadical',
    'PeroxyFromHydrogenPeroxide',
    'ROOHFromPeroxylRadical',
    'BetaHPeroxyToOlefin',
    'CyclicEtherFromQOOH',
    'OlefinCarbonylFromPeroxy',
    'AlkoxyFromPeroxy',
    'AlphaHHydroPeroxylIsomerization'
  ];

  public presetSupplements: string[] = [
    'oxygen',
    'oxygen,hydrogen-peroxide',
    'oxygen,peroxyl-radical'
  ];

  public isLoading: boolean = false;
  public hasExecuted: boolean = false;
  public errorMessage: string | null = null;
  public executionLog: string | null = null;

  public mechName: string = 'propane-BasicLowTemp';
  public selectedTabIndex: number = 0;

  public storageDirectory: string = '';
  public storageFiles: MechanismStorageFile[] = [];
  public missingReactionPatterns: string[] = [];

  private lastTourNonce: number | null = null;

  constructor(
    private apiService: ReactCloudApiService,
    private moleculesService: MoleculesService,
    private guidedTourService: GuidedTourService,
    private snackBar: MatSnackBar,
    private dialog: MatDialog
  ) {
    this.updateMechName();
    effect(() => {
      const ctx = this.guidedTourService.tourTargetContext();
      if (!ctx || (ctx.nonce && ctx.nonce === this.lastTourNonce)) return;
      if (ctx.seedMolecule || ctx.pathwayName) {
        this.lastTourNonce = ctx.nonce ?? Date.now();
        if (ctx.seedMolecule) {
          this.molecule = ctx.seedMolecule;
        }
        if (ctx.pathwayName) {
          this.rootName = ctx.pathwayName;
        }
        this.updateMechName();
      }
    });
  }

  public openPathwayTreeDialog(): void {
    const dialogRef = this.dialog.open(MechanismPathwayTreeComponent, {
      width: '680px',
      data: {
        title: 'Select Mechanism Pathway from Tree',
        pathways: this.availablePaths,
        multiSelect: false,
        selected: this.rootName
      }
    });

    dialogRef.afterClosed().subscribe((selected: string | null) => {
      if (selected) {
        this.rootName = selected;
        this.onPathInputChange(selected);
      }
    });
  }

  ngOnInit(): void {
    this.loadDatabaseMolecules();
    this.loadSubmechanismPaths();
  }

  public loadDatabaseMolecules(): void {
    this.isMoleculesLoading = true;
    this.moleculesService.getCatalogList().subscribe({
      next: (items) => {
        this.availableMolecules = items || [];
        this.filterMolecules(this.molecule);
        this.isMoleculesLoading = false;
      },
      error: () => {
        this.isMoleculesLoading = false;
      }
    });
  }

  public loadSubmechanismPaths(): void {
    this.isPathsLoading = true;
    this.apiService.getSubmechanismPaths().subscribe({
      next: (paths) => {
        this.availablePaths = paths || [];
        this.groupedPaths = groupPathwayItems(this.availablePaths);
        this.filterPaths(this.rootName);
        this.isPathsLoading = false;
      },
      error: () => {
        this.isPathsLoading = false;
      }
    });
  }

  public filterMolecules(query: string): void {
    const q = (query || '').trim().toLowerCase();
    if (!q) {
      this.filteredMolecules = this.availableMolecules.slice(0, 15);
      return;
    }
    this.filteredMolecules = this.availableMolecules
      .filter(item => item.name.toLowerCase().includes(q))
      .slice(0, 15);
  }

  public filterPaths(query: string): void {
    const q = (query || '').trim().toLowerCase();
    this.filteredGroupedPaths = filterGroupedPathways(this.groupedPaths, q);
    if (!q) {
      this.filteredPaths = this.availablePaths.slice(0, 15);
      return;
    }
    this.filteredPaths = this.availablePaths
      .filter(p => p.toLowerCase().includes(q))
      .slice(0, 15);
  }

  public onMoleculeInputChange(value: string): void {
    this.molecule = value;
    this.filterMolecules(value);
    this.updateMechName();
  }

  public onMoleculeSelected(event: MatAutocompleteSelectedEvent): void {
    this.molecule = event.option.value;
    this.filterMolecules(this.molecule);
    this.updateMechName();
  }

  public onCatalogMoleculeSelected(item: CatalogItem): void {
    this.molecule = item.name;
    this.updateMechName();
  }

  public onPathInputChange(value: string): void {
    this.rootName = value;
    this.filterPaths(value);
    this.updateMechName();
  }

  public onPathSelected(event: MatAutocompleteSelectedEvent): void {
    this.rootName = event.option.value;
    this.filterPaths(this.rootName);
    this.updateMechName();
  }

  public selectPresetMolecule(molName: string): void {
    this.molecule = molName;
    this.filterMolecules(this.molecule);
    this.updateMechName();
  }

  public selectPresetPath(path: string): void {
    this.rootName = path;
    this.filterPaths(this.rootName);
    this.updateMechName();
  }

  public isMoleculeInDatabase(name: string): boolean {
    const trimmed = (name || '').trim().toLowerCase();
    if (!trimmed) return false;
    return this.availableMolecules.some(item => item.name.toLowerCase() === trimmed);
  }

  public isPathInDatabase(name: string): boolean {
    const trimmed = (name || '').trim().toLowerCase();
    if (!trimmed) return false;
    return this.availablePaths.some(p => p.toLowerCase() === trimmed);
  }

  public updateMechName(): void {
    const mol = (this.molecule || '').trim();
    const root = (this.rootName || '').trim();
    if (mol && root) {
      this.mechName = `${mol}-${root}`;
    } else {
      this.mechName = mol || root || '';
    }
  }

  public selectPresetSupplement(supp: string): void {
    this.supplement = supp;
  }

  public getFullInitialMolecules(): string {
    const mol = (this.molecule || '').trim();
    const supp = (this.supplement || '').trim();
    return supp ? `${mol},${supp}` : mol;
  }

  public executeSubmechanismTask(): void {
    if (!this.molecule || !this.molecule.trim()) {
      this.snackBar.open('Please enter a molecule name (MOLECULE)', 'Close', { duration: 3000 });
      return;
    }
    if (!this.rootName || !this.rootName.trim()) {
      this.snackBar.open('Please select or enter a mechanism path (ROOTNAME)', 'Close', { duration: 3000 });
      return;
    }

    this.updateMechName();
    this.isLoading = true;
    this.errorMessage = null;
    this.executionLog = null;
    this.missingReactionPatterns = [];
    this.storageFiles = [];
    this.storageDirectory = '';
    this.hasExecuted = false;

    this.snackBar.open(`Generating submechanism ${this.mechName}...`, 'Dismiss', { duration: 3000 });

    this.apiService.runSubmechanismFromPath(this.molecule.trim(), this.rootName.trim(), (this.supplement || '').trim()).subscribe({
      next: (res) => {
        this.isLoading = false;
        this.hasExecuted = true;
        this.mechName = res.mechName || `${this.molecule}-${this.rootName}`;
        this.executionLog = res.executionLog || res.output;
        this.storageDirectory = res.storageDirectory || '';
        this.storageFiles = res.files || [];
        this.missingReactionPatterns = res.missingReactionPatterns ||
          this.apiService.extractMissingReactionPatterns(res.output || res.executionLog || '');

        if (res.exitCode !== 0 && res.error) {
          this.errorMessage = res.error;
          this.snackBar.open(`Task returned error: ${res.error}`, 'Close', { duration: 5000 });
        } else {
          this.snackBar.open(`Submechanism ${this.mechName} artifacts saved to Storage!`, 'OK', { duration: 3000 });
          this.selectedTabIndex = 1;
        }
      },
      error: (err) => {
        this.isLoading = false;
        this.hasExecuted = true;
        this.errorMessage = err?.error?.error || 'Failed to execute submechanism generation task. Is REACTCLOUD API running?';
        this.snackBar.open(`Error: ${this.errorMessage}`, 'Close', { duration: 5000 });
      }
    });
  }
}
