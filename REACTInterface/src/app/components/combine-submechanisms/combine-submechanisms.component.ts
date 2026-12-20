import { Component, OnInit, effect } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { MatTabsModule } from '@angular/material/tabs';
import { MatChipsModule } from '@angular/material/chips';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';

import {
  ReactCloudApiService,
  CatalogItem,
  MechanismStorageFile
} from '../../services/react-cloud-api.service';
import {
  GroupedPathway,
  groupPathwayItems,
  filterGroupedPathways
} from '../../services/mechanism-pathways.service';
import {
  MechanismPathSetsService,
  PathSetSummaryItem
} from '../../services/mechanism-path-sets.service';
import { MechanismsService } from '../../services/catalog/mechanisms.service';
import { GuidedTourService } from '../../services/guided-tour.service';
import { MechanismPathwayTreeComponent } from '../mechanism-pathway-tree/mechanism-pathway-tree.component';
import { DatabaseStructureSelectorComponent } from '../database-structure-selector/database-structure-selector.component';
import { MechanismOutputViewerComponent } from '../mechanism-output-viewer/mechanism-output-viewer.component';

export interface CombineListItem {
  name: string;
  molecule?: string;
  pathName?: string;
  source: 'cartesian' | 'database' | 'manual' | 'json';
  inDatabase: boolean;
  checked: boolean;
  newlyGenerated?: boolean;
  generationStatus?: 'idle' | 'generating' | 'error';
  generationError?: string;
}

export interface MechanismRunOutputRecord {
  mechName: string;
  kind: 'submechanism' | 'combined';
  subtitle: string;
  storageDirectory: string;
  files: MechanismStorageFile[];
  executionLog: string;
  missingReactionPatterns: string[];
  errorMessage: string | null;
  exitCode: number;
}

@Component({
  selector: 'app-combine-submechanisms',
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
    MatCheckboxModule,
    MatTooltipModule,
    MatDialogModule,
    MechanismPathwayTreeComponent,
    DatabaseStructureSelectorComponent,
    MechanismOutputViewerComponent
  ],
  templateUrl: './combine-submechanisms.component.html',
  styleUrls: ['./combine-submechanisms.component.scss']
})
export class CombineSubmechanismsComponent implements OnInit {
  // Job identifier & combined target name (always prefixed with 'combined-')
  public rootName: string = `combine-job-${Date.now().toString().slice(-6)}`;
  public combinedNameSuffix: string = 'propane';
  private combinedNameAutoSet: boolean = true;

  // Master tracked mechanisms list (split in UI into Missing vs Existing lists)
  public combineList: CombineListItem[] = [];
  public listSearchFilter: string = '';

  // Method 1: Molecules x Mechanism Paths selection
  public moleculeInput: string = '';
  public selectedMolecules: string[] = ['propane'];

  public pathInput: string = '';
  public selectedPaths: string[] = [
    'BasicLowTemperature',
    'AlkeneFromRadical',
    'CyclicEtherFromQOOH',
    'ROOHFromPeroxylRadical'
  ];
  public supplement: string = 'oxygen';
  public readonly presetSupplements: string[] = [
    'oxygen',
    'oxygen,hydrogen-peroxide',
    'oxygen,peroxyl-radical'
  ];

  // Saved Path Sets quick-loader
  public availablePathSets: PathSetSummaryItem[] = [];
  public selectedPathSetName: string = '';
  public loadedPathSetDescription: string = '';
  public loadedPathSetTargetMolecule: string = '';
  public isPathSetsLoading: boolean = false;
  private moleculesCustomizedByUser: boolean = false;

  public availablePaths: string[] = [];
  public groupedPathsToAdd: GroupedPathway[] = [];
  public filteredGroupedPathsToAdd: GroupedPathway[] = [];
  public isPathsLoading: boolean = false;

  // Method 2: Direct Database Mechanism Picker
  public dbMechInput: string = '';
  public availableDbMechanisms: CatalogItem[] = [];
  public filteredDbMechanisms: CatalogItem[] = [];
  public isDbMechanismsLoading: boolean = false;
  public isDbCatalogLoaded: boolean = false;

  // Method 3: JSON Import / Export
  public jsonInputText: string = '';

  // Missing submechanism batch generation state
  public isGeneratingMissing: boolean = false;
  public generatingCurrentName: string = '';
  public generatingDoneCount: number = 0;
  public generatingTotalCount: number = 0;

  // Combine execution state
  public isCombining: boolean = false;
  public errorMessage: string | null = null;

  // Shared output records (for both generated submechanisms and combined mechanism)
  public outputRecords: MechanismRunOutputRecord[] = [];
  public activeOutputMechName: string = '';

  constructor(
    private apiService: ReactCloudApiService,
    private mechanismsService: MechanismsService,
    private pathSetsService: MechanismPathSetsService,
    private guidedTourService: GuidedTourService,
    private snackBar: MatSnackBar,
    private dialog: MatDialog
  ) {
    effect(() => {
      const ctx = this.guidedTourService.tourTargetContext();
      if (!ctx) return;
      if (ctx.seedMolecule && !this.moleculesCustomizedByUser) {
        this.selectedMolecules = [ctx.seedMolecule];
        this.maybeUpdateAutoCombinedName();
      }
      if (ctx.pathSetName && this.availablePathSets.some(s => s.Name === ctx.pathSetName) && this.selectedPathSetName !== ctx.pathSetName) {
        this.loadSelectedPathSet(ctx.pathSetName);
      }
    });
  }

  public ngOnInit(): void {
    this.loadSubmechanismPaths();
    this.loadSavedPathSets();
    this.loadDatabaseMechanisms();
  }

  // --- Computed Combined Name (Always begins with 'combined-') ---

  public get fullCombinedMechName(): string {
    const cleanSuffix = (this.combinedNameSuffix || '')
      .trim()
      .replace(/^combined-/i, '')
      .trim();
    return cleanSuffix ? `combined-${cleanSuffix}` : 'combined-';
  }

  public onCombinedSuffixChange(val: string): void {
    this.combinedNameAutoSet = false;
    this.combinedNameSuffix = (val || '').replace(/^combined-/i, '');
  }

  private maybeUpdateAutoCombinedName(): void {
    if (!this.combinedNameAutoSet) return;
    if (this.selectedMolecules.length === 1) {
      this.combinedNameSuffix = this.selectedMolecules[0];
    } else if (this.selectedMolecules.length > 1) {
      this.combinedNameSuffix = `${this.selectedMolecules[0]}-${this.selectedMolecules.length}mols`;
    }
  }

  // --- Split Lists (Missing vs Existing) ---

  public get missingMechanisms(): CombineListItem[] {
    const q = (this.listSearchFilter || '').trim().toLowerCase();
    return this.combineList.filter(
      (item) => !item.inDatabase && (!q || item.name.toLowerCase().includes(q))
    );
  }

  public get existingMechanisms(): CombineListItem[] {
    const q = (this.listSearchFilter || '').trim().toLowerCase();
    return this.combineList.filter(
      (item) => item.inDatabase && (!q || item.name.toLowerCase().includes(q))
    );
  }

  public get totalMissingCount(): number {
    return this.combineList.filter((item) => !item.inDatabase).length;
  }

  public get totalExistingCount(): number {
    return this.combineList.filter((item) => item.inDatabase).length;
  }

  public get checkedMissingMechanisms(): CombineListItem[] {
    return this.combineList.filter((item) => !item.inDatabase && item.checked);
  }

  public get checkedExistingMechanisms(): CombineListItem[] {
    return this.combineList.filter((item) => item.inDatabase && item.checked);
  }

  public setAllChecked(inDatabase: boolean, checked: boolean): void {
    this.combineList.forEach((item) => {
      if (item.inDatabase === inDatabase) {
        item.checked = checked;
      }
    });
  }

  public get activeOutputRecord(): MechanismRunOutputRecord | null {
    if (this.outputRecords.length === 0) return null;
    return (
      this.outputRecords.find((r) => r.mechName === this.activeOutputMechName) ||
      this.outputRecords[0]
    );
  }

  // --- Catalog Loaders ---

  public loadSubmechanismPaths(): void {
    this.isPathsLoading = true;
    this.apiService.getSubmechanismPaths().subscribe({
      next: (paths) => {
        this.availablePaths = paths || [];
        this.filterPathsToAdd(this.pathInput);
        this.isPathsLoading = false;
      },
      error: () => {
        this.isPathsLoading = false;
      }
    });
  }

  public loadSavedPathSets(forceRefresh: boolean = false): void {
    this.isPathSetsLoading = true;
    this.pathSetsService.listPathSets(forceRefresh).subscribe({
      next: (sets) => {
        this.availablePathSets = sets || [];
        this.isPathSetsLoading = false;
        const tourSet = this.guidedTourService.tourTargetContext()?.pathSetName;
        if (tourSet && this.availablePathSets.some(s => s.Name === tourSet) && !this.selectedPathSetName) {
          this.loadSelectedPathSet(tourSet);
        }
      },
      error: () => {
        this.isPathSetsLoading = false;
      }
    });
  }

  public loadSelectedPathSet(setName: string): void {
    if (!setName) return;
    this.selectedPathSetName = setName;
    this.pathSetsService.fetchPathSet(setName).subscribe({
      next: (ps) => {
        const paths = ps?.Paths || [];
        if (paths.length === 0) {
          this.snackBar.open(`Path set "${setName}" contains no pathways.`, 'Close', { duration: 3000 });
          return;
        }
        this.selectedPaths = [...paths];
        this.loadedPathSetDescription = ps?.Description || '';
        this.loadedPathSetTargetMolecule = (ps?.TargetMolecule || '').trim();

        // If the Path Set specifies a default TargetMolecule and user hasn't customized molecules yet, apply it
        if (
          this.loadedPathSetTargetMolecule &&
          !this.moleculesCustomizedByUser &&
          this.selectedMolecules.length === 1 &&
          this.selectedMolecules[0] === 'propane'
        ) {
          this.selectedMolecules = [this.loadedPathSetTargetMolecule];
          this.maybeUpdateAutoCombinedName();
        }

        this.filterPathsToAdd(this.pathInput);
        this.snackBar.open(
          `Loaded ${paths.length} pathway(s) from Path Set "${ps?.Title || setName}".`,
          'OK',
          { duration: 3000 }
        );
      },
      error: (err: any) => {
        this.snackBar.open(
          `Could not load path set "${setName}": ${err?.error?.error || err.message}`,
          'Close',
          { duration: 3500 }
        );
      }
    });
  }

  public applyPathSetTargetMolecule(): void {
    const mol = (this.loadedPathSetTargetMolecule || '').trim();
    if (!mol) return;
    if (!this.selectedMolecules.includes(mol)) {
      this.selectedMolecules = [mol];
      this.moleculesCustomizedByUser = true;
      this.maybeUpdateAutoCombinedName();
      this.snackBar.open(`Selected molecule set to "${mol}".`, 'OK', { duration: 2000 });
    }
  }

  public loadDatabaseMechanisms(recheckAfter = true): void {
    this.isDbMechanismsLoading = true;
    this.mechanismsService.getStoredMechanisms().subscribe({
      next: (mechs) => {
        // Only treat mechanisms with an actual RxnMechanism DB record as existing & ready to combine
        const combinableMechs = (mechs || []).filter((m) => m.hasDbRecord !== false);
        this.availableDbMechanisms = combinableMechs.map((m, idx) => ({
          id: String(idx + 1),
          name: m.mechName,
          rawLine: `${idx + 1} : --> ${m.mechName}`
        }));
        this.isDbCatalogLoaded = true;
        this.filterDbMechanisms(this.dbMechInput);
        this.isDbMechanismsLoading = false;
        if (recheckAfter) {
          this.validateCombineListAgainstDatabase();
        }
      },
      error: () => {
        this.isDbMechanismsLoading = false;
        this.isDbCatalogLoaded = true;
      }
    });
  }

  // --- Dialog & Filters ---

  public openPathwayTreeDialog(): void {
    const dialogRef = this.dialog.open(MechanismPathwayTreeComponent, {
      width: '680px',
      data: {
        title: 'Select Mechanism Pathways (Tree)',
        pathways: this.availablePaths,
        multiSelect: true,
        selected: this.selectedPaths
      }
    });

    dialogRef.afterClosed().subscribe((selected: string[] | string | null) => {
      if (selected) {
        const arr = Array.isArray(selected) ? selected : [selected];
        let addedCount = 0;
        arr.forEach((p) => {
          if (!this.selectedPaths.includes(p)) {
            this.selectedPaths.push(p);
            addedCount++;
          }
        });
        if (addedCount > 0) {
          this.filterPathsToAdd(this.pathInput);
          this.snackBar.open(
            `Added ${addedCount} pathway${addedCount === 1 ? '' : 's'}.`,
            'OK',
            { duration: 2200 }
          );
        }
      }
    });
  }

  public filterPathsToAdd(query: string): void {
    const q = (query || '').trim().toLowerCase();
    const remaining = this.availablePaths.filter((p) => !this.selectedPaths.includes(p));
    this.groupedPathsToAdd = groupPathwayItems(remaining);
    this.filteredGroupedPathsToAdd = filterGroupedPathways(this.groupedPathsToAdd, q);
  }

  public filterDbMechanisms(query: string): void {
    const q = (query || '').trim().toLowerCase();
    if (!q) {
      this.filteredDbMechanisms = this.availableDbMechanisms.slice(0, 20);
      return;
    }
    this.filteredDbMechanisms = this.availableDbMechanisms
      .filter((item) => item.name.toLowerCase().includes(q))
      .slice(0, 20);
  }

  // --- Method 1: Molecules x Mechanism Paths ---

  public onCatalogMoleculeSelected(item: CatalogItem): void {
    if (item?.name) {
      this.addMoleculeToGrid(item.name);
    }
  }

  public addMoleculeToGrid(molName?: string): void {
    const target = (molName || this.moleculeInput || '').trim();
    if (!target) return;
    if (!this.selectedMolecules.includes(target)) {
      this.selectedMolecules.push(target);
      this.moleculesCustomizedByUser = true;
      this.maybeUpdateAutoCombinedName();
      this.snackBar.open(`Added molecule "${target}".`, 'OK', { duration: 1800 });
    }
    this.moleculeInput = '';
  }

  public removeMoleculeFromGrid(molName: string): void {
    const idx = this.selectedMolecules.indexOf(molName);
    if (idx !== -1) {
      this.selectedMolecules.splice(idx, 1);
      this.moleculesCustomizedByUser = true;
      this.maybeUpdateAutoCombinedName();
    }
  }

  public addPathToGrid(pathName?: string): void {
    const target = (pathName || this.pathInput || '').trim();
    if (!target) return;
    if (!this.selectedPaths.includes(target)) {
      this.selectedPaths.push(target);
      this.snackBar.open(`Added path "${target}".`, 'OK', { duration: 1800 });
    }
    this.pathInput = '';
    this.filterPathsToAdd('');
  }

  public removePathFromGrid(pathName: string): void {
    const idx = this.selectedPaths.indexOf(pathName);
    if (idx !== -1) {
      this.selectedPaths.splice(idx, 1);
      this.filterPathsToAdd(this.pathInput);
    }
  }

  public addCartesianCombinations(): void {
    if (this.selectedMolecules.length === 0) {
      this.snackBar.open('Please add at least one molecule.', 'Close', { duration: 3000 });
      return;
    }
    if (this.selectedPaths.length === 0) {
      this.snackBar.open('Please add at least one mechanism path.', 'Close', { duration: 3000 });
      return;
    }

    let addedCount = 0;
    this.selectedMolecules.forEach((mol) => {
      this.selectedPaths.forEach((path) => {
        const cleanMol = mol.trim();
        const cleanPath = path.trim();
        const comboName = `${cleanMol}-${cleanPath}`;
        if (!this.combineList.some((item) => item.name === comboName)) {
          this.combineList.push({
            name: comboName,
            molecule: cleanMol,
            pathName: cleanPath,
            source: 'cartesian',
            inDatabase: this.isNameInDatabase(comboName),
            checked: true,
            generationStatus: 'idle'
          });
          addedCount++;
        }
      });
    });

    this.maybeUpdateAutoCombinedName();
    this.loadDatabaseMechanisms(true);
    this.snackBar.open(
      `Added ${addedCount} mechanism(s) and checked database existence.`,
      'OK',
      { duration: 2800 }
    );
  }

  // --- Method 2: Direct Database Mechanism Picker ---

  public addDatabaseMechanism(mechName?: string): void {
    const target = (mechName || this.dbMechInput || '').trim();
    if (!target) {
      this.snackBar.open('Please select or enter a mechanism name.', 'Close', { duration: 2500 });
      return;
    }
    if (this.combineList.some((item) => item.name === target)) {
      this.snackBar.open(`Mechanism "${target}" is already in your lists.`, 'Close', {
        duration: 2500
      });
      return;
    }

    const inferred = this.inferMoleculeAndPath(target);
    this.combineList.push({
      name: target,
      molecule: inferred?.molecule,
      pathName: inferred?.pathName,
      source: 'database',
      inDatabase: this.isNameInDatabase(target),
      checked: true,
      generationStatus: 'idle'
    });
    this.dbMechInput = '';
    this.filterDbMechanisms('');
    this.snackBar.open(`Added "${target}".`, 'OK', { duration: 2000 });
  }

  // --- Method 3: JSON Import / Export ---

  public importJsonList(): void {
    const text = (this.jsonInputText || '').trim();
    if (!text) {
      this.snackBar.open('Please paste a JSON array of mechanism names.', 'Close', {
        duration: 3000
      });
      return;
    }

    try {
      const parsed = JSON.parse(text);
      if (!Array.isArray(parsed)) {
        this.snackBar.open('JSON input must be an array of strings.', 'Close', { duration: 4000 });
        return;
      }

      let addedCount = 0;
      parsed.forEach((entry: unknown) => {
        if (typeof entry === 'string' && entry.trim()) {
          const name = entry.trim();
          if (!this.combineList.some((c) => c.name === name)) {
            const inferred = this.inferMoleculeAndPath(name);
            this.combineList.push({
              name,
              molecule: inferred?.molecule,
              pathName: inferred?.pathName,
              source: 'json',
              inDatabase: this.isNameInDatabase(name),
              checked: true,
              generationStatus: 'idle'
            });
            addedCount++;
          }
        }
      });

      this.loadDatabaseMechanisms(true);
      this.snackBar.open(`Imported ${addedCount} mechanism(s) from JSON array.`, 'OK', {
        duration: 3000
      });
      this.jsonInputText = '';
    } catch (err: any) {
      this.snackBar.open(`Invalid JSON format: ${err.message}`, 'Close', { duration: 4000 });
    }
  }

  public exportJsonList(): void {
    const jsonStr = JSON.stringify(
      this.combineList.map((i) => i.name),
      null,
      2
    );
    navigator.clipboard.writeText(jsonStr).then(() => {
      this.snackBar.open('Copied mechanism list JSON array to clipboard!', 'OK', { duration: 2500 });
    });
  }

  // --- Existence Check & Name Parsing Helpers ---

  public isNameInDatabase(name: string): boolean {
    if (!this.isDbCatalogLoaded) return false;
    const trimmed = (name || '').trim().toLowerCase();
    return this.availableDbMechanisms.some((m) => m.name.toLowerCase() === trimmed);
  }

  public validateCombineListAgainstDatabase(): void {
    if (!this.isDbCatalogLoaded) return;
    this.combineList.forEach((item) => {
      item.inDatabase = this.isNameInDatabase(item.name);
      if (item.inDatabase && item.generationStatus === 'error') {
        item.generationStatus = 'idle';
        item.generationError = undefined;
      }
    });
  }

  public inferMoleculeAndPath(mechName: string): { molecule: string; pathName: string } | null {
    const clean = (mechName || '').trim();
    if (!clean) return null;

    // Longest-suffix match against known pathways (handles hyphenated molecule names like 2,2,4-trimethylpentane)
    const sortedPaths = [...this.availablePaths].sort((a, b) => b.length - a.length);
    for (const p of sortedPaths) {
      const suffix = `-${p}`;
      if (clean.length > suffix.length && clean.endsWith(suffix)) {
        return {
          molecule: clean.slice(0, -suffix.length),
          pathName: p
        };
      }
    }

    // Fallback: split on last hyphen
    const lastDash = clean.lastIndexOf('-');
    if (lastDash > 0 && lastDash < clean.length - 1) {
      return {
        molecule: clean.slice(0, lastDash),
        pathName: clean.slice(lastDash + 1)
      };
    }
    return null;
  }

  public removeCombineItem(name: string): void {
    const idx = this.combineList.findIndex((item) => item.name === name);
    if (idx !== -1) {
      this.combineList.splice(idx, 1);
    }
  }

  public clearAllLists(): void {
    this.combineList = [];
    this.snackBar.open('Cleared mechanism lists.', 'OK', { duration: 2000 });
  }

  // --- Generate Missing Mechanisms (Sequential, Reuses Submechanism from Path pipeline) ---

  public async generateMissingMechanisms(): Promise<void> {
    const targets = this.checkedMissingMechanisms;
    if (targets.length === 0) {
      this.snackBar.open('Check at least one missing mechanism to generate.', 'Close', {
        duration: 3000
      });
      return;
    }

    this.isGeneratingMissing = true;
    this.errorMessage = null;
    this.generatingDoneCount = 0;
    this.generatingTotalCount = targets.length;

    let successCount = 0;
    let failCount = 0;

    for (const item of targets) {
      const resolved =
        item.molecule && item.pathName
          ? { molecule: item.molecule, pathName: item.pathName }
          : this.inferMoleculeAndPath(item.name);

      if (!resolved || !resolved.molecule || !resolved.pathName) {
        item.generationStatus = 'error';
        item.generationError = 'Could not determine molecule and pathway name from mechanism name.';
        failCount++;
        this.generatingDoneCount++;
        continue;
      }

      item.molecule = resolved.molecule;
      item.pathName = resolved.pathName;
      item.generationStatus = 'generating';
      item.generationError = undefined;
      this.generatingCurrentName = item.name;

      try {
        const res = await firstValueFrom(
          this.apiService.runSubmechanismFromPath(
            resolved.molecule,
            resolved.pathName,
            (this.supplement || '').trim(),
            'read',
            item.name
          )
        );

        const mechName = res.mechName || item.name;
        const execLog = res.executionLog || res.output || '';
        const missingPats =
          res.missingReactionPatterns ||
          this.apiService.extractMissingReactionPatterns(execLog);
        const succeeded = res.exitCode === 0;

        this.upsertOutputRecord({
          mechName,
          kind: 'submechanism',
          subtitle: `Submechanism (MOLECULE: ${resolved.molecule}, PATH: ${resolved.pathName})`,
          storageDirectory: res.storageDirectory || '',
          files: res.files || [],
          executionLog: execLog,
          missingReactionPatterns: missingPats,
          errorMessage: succeeded ? null : res.error || `Exited with code ${res.exitCode}`,
          exitCode: res.exitCode
        });

        if (succeeded) {
          // Move mechanism into the Existing Mechanisms list (stays checked!)
          item.inDatabase = true;
          item.checked = true;
          item.newlyGenerated = true;
          item.generationStatus = 'idle';
          if (!this.availableDbMechanisms.some((m) => m.name.toLowerCase() === mechName.toLowerCase())) {
            this.availableDbMechanisms.unshift({
              id: String(this.availableDbMechanisms.length + 1),
              name: mechName,
              rawLine: `: --> ${mechName}`
            });
          }
          successCount++;
        } else {
          item.generationStatus = 'error';
          item.generationError = res.error || `Generation failed (exit ${res.exitCode})`;
          failCount++;
        }
      } catch (err: any) {
        const errMsg =
          err?.error?.error || err?.message || 'Failed to generate submechanism.';
        item.generationStatus = 'error';
        item.generationError = errMsg;
        this.upsertOutputRecord({
          mechName: item.name,
          kind: 'submechanism',
          subtitle: `Submechanism (MOLECULE: ${resolved.molecule}, PATH: ${resolved.pathName})`,
          storageDirectory: '',
          files: [],
          executionLog: err?.error?.executionLog || err?.error?.output || '',
          missingReactionPatterns: [],
          errorMessage: errMsg,
          exitCode: 1
        });
        failCount++;
      }

      this.generatingDoneCount++;
    }

    this.isGeneratingMissing = false;
    this.generatingCurrentName = '';

    if (successCount > 0 && failCount === 0) {
      this.snackBar.open(
        `Generated ${successCount} mechanism(s) and moved them to Existing Mechanisms!`,
        'OK',
        { duration: 4000 }
      );
    } else if (successCount > 0) {
      this.snackBar.open(
        `Generated ${successCount} mechanism(s); ${failCount} failed (check output log).`,
        'Close',
        { duration: 5000 }
      );
    } else {
      this.snackBar.open(
        `Failed to generate ${failCount} mechanism(s). Inspect the output log below.`,
        'Close',
        { duration: 5000 }
      );
    }
  }

  // --- Generate Combined Mechanism (Uses checked items from Existing Mechanisms list) ---

  public generateCombinedMechanism(): void {
    const cleanSuffix = (this.combinedNameSuffix || '')
      .trim()
      .replace(/^combined-/i, '')
      .trim();
    if (!cleanSuffix) {
      this.snackBar.open('Please enter a name for the combined mechanism.', 'Close', {
        duration: 3000
      });
      return;
    }

    const checkedExisting = this.checkedExistingMechanisms;
    if (checkedExisting.length === 0) {
      this.snackBar.open(
        'Check at least one existing mechanism to combine.',
        'Close',
        { duration: 3000 }
      );
      return;
    }

    const targetMechName = this.fullCombinedMechName;
    const submechs = checkedExisting.map((item) => item.name);

    this.isCombining = true;
    this.errorMessage = null;

    this.snackBar.open(
      `Combining ${submechs.length} mechanism(s) into ${targetMechName}...`,
      'Dismiss',
      { duration: 3000 }
    );

    this.apiService
      .runCombineSubmechanisms(this.rootName.trim() || 'combine-job', targetMechName, submechs)
      .subscribe({
        next: (res) => {
          this.isCombining = false;
          const execLog = res.executionLog || res.output || '';
          const missingPats =
            res.missingReactionPatterns ||
            this.apiService.extractMissingReactionPatterns(execLog);
          const succeeded = res.exitCode === 0;

          this.upsertOutputRecord({
            mechName: res.mechName || targetMechName,
            kind: 'combined',
            subtitle: `Combined Mechanism (${submechs.length} submechanisms merged)`,
            storageDirectory: res.storageDirectory || '',
            files: res.files || [],
            executionLog: execLog,
            missingReactionPatterns: missingPats,
            errorMessage: succeeded ? null : res.error || `Exited with code ${res.exitCode}`,
            exitCode: res.exitCode
          });

          if (!succeeded && res.error) {
            this.errorMessage = res.error;
            this.snackBar.open(`Combine returned error: ${res.error}`, 'Close', { duration: 5000 });
          } else {
            this.snackBar.open(
              `Combined mechanism ${targetMechName} generated and saved to Storage!`,
              'OK',
              { duration: 4000 }
            );
            this.loadDatabaseMechanisms(false);
          }
        },
        error: (err) => {
          this.isCombining = false;
          const missingDb: string[] = Array.isArray(err?.error?.missingDbMechanisms)
            ? err.error.missingDbMechanisms
            : [];
          if (missingDb.length > 0) {
            const missingLower = new Set(missingDb.map((n) => String(n).toLowerCase()));
            this.combineList.forEach((item) => {
              if (missingLower.has(item.name.toLowerCase())) {
                item.inDatabase = false;
                item.checked = true;
                item.generationStatus = 'error';
                item.generationError = 'Missing RxnMechanism DB record — click Generate Missing Mechanisms to rebuild.';
              }
            });
          }
          const errMsg =
            err?.error?.error ||
            'Failed to generate combined mechanism. Is REACTCLOUD API running?';
          this.errorMessage = errMsg;
          this.upsertOutputRecord({
            mechName: targetMechName,
            kind: 'combined',
            subtitle: `Combined Mechanism (${submechs.length} submechanisms)`,
            storageDirectory: '',
            files: [],
            executionLog: err?.error?.executionLog || err?.error?.output || '',
            missingReactionPatterns: [],
            errorMessage: errMsg,
            exitCode: 1
          });
          this.snackBar.open(`Error: ${errMsg}`, 'Close', { duration: 5000 });
        }
      });
  }

  private upsertOutputRecord(record: MechanismRunOutputRecord): void {
    const idx = this.outputRecords.findIndex((r) => r.mechName === record.mechName);
    if (idx >= 0) {
      this.outputRecords[idx] = record;
    } else {
      this.outputRecords.unshift(record);
    }
    this.activeOutputMechName = record.mechName;
  }

  public selectOutputRecord(mechName: string): void {
    this.activeOutputMechName = mechName;
  }
}
