import { Component, EventEmitter, OnInit, Output, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatCardModule } from '@angular/material/card';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatChipsModule } from '@angular/material/chips';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatExpansionModule } from '@angular/material/expansion';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { Observable, of, switchMap, tap } from 'rxjs';
import {
  AnalysisProject,
  AnalysisProjectVersion,
  AnalysisSuiteService,
  AnalysisTemplate,
  AnalysisTransferResponse,
  TransferObjectType,
  TransferPreviewRequest,
  TransferPreviewResponse
} from '../../services/analysis-suite.service';
import {
  CatalogItem,
  DbSummaryItem,
  ReactCloudApiService,
  StoredMechanismDocument
} from '../../services/react-cloud-api.service';
import { MechanismsService } from '../../services/catalog/mechanisms.service';
import { DatabaseStructureSelectorComponent } from '../database-structure-selector/database-structure-selector.component';
import {
  RxnPatternSelectionDialogComponent,
  RxnPatternSelectionDialogData
} from '../rxn-pattern-selection-dialog/rxn-pattern-selection-dialog.component';

interface TransferTypeOption {
  type: TransferObjectType;
  label: string;
  badge: string;
  icon: string;
  summary: string;
  inputs: Array<'mech' | 'sdf' | 'thm' | 'corrs' | 'rxn'>;
}

interface MechanismMoleculeGroup {
  molecule: string;
  mechanisms: StoredMechanismDocument[];
  isExpanded: boolean;
}

@Component({
  selector: 'app-analysis-transfer',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    MatCardModule,
    MatButtonModule,
    MatIconModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatProgressBarModule,
    MatChipsModule,
    MatTooltipModule,
    MatButtonToggleModule,
    MatExpansionModule,
    MatCheckboxModule,
    MatDialogModule,
    DatabaseStructureSelectorComponent
  ],
  templateUrl: './analysis-transfer.component.html',
  styleUrls: ['./analysis-transfer.component.scss']
})
export class AnalysisTransferComponent implements OnInit {
  private analysisService = inject(AnalysisSuiteService);
  private reactApi = inject(ReactCloudApiService);
  private mechanismsService = inject(MechanismsService);
  private dialog = inject(MatDialog);

  @Output() openWorkspace = new EventEmitter<string>();

  public readonly transferOptions: TransferTypeOption[] = [
    {
      type: 'mechanism_generated',
      label: 'Generated / Combined Mechanism',
      badge: 'PRIMARY',
      icon: 'account_tree',
      summary: 'Transfer REACT generated/combined (.mech + .sdf + .thm + .corrs) via InputGenerated into project instances.',
      inputs: ['mech', 'sdf', 'thm', 'corrs']
    },
    {
      type: 'mechanism_catalog',
      label: 'Mechanism to Catalog DBs',
      badge: 'CATALOG',
      icon: 'hub',
      summary: 'Translate REACT mechanism into ReadMol + chemkin.inp + ReadRxn (.rxn) + ReadMech (.mech) for Firebase DBs.',
      inputs: ['mech', 'sdf', 'thm', 'corrs']
    },
    {
      type: 'molecules',
      label: 'Molecules',
      badge: 'DB OBJECT',
      icon: 'science',
      summary: 'Transfer REACT .sdf structures (+ optional .thm & .corrs) into AnalysisSuite MoleculeDataBase.',
      inputs: ['sdf', 'thm', 'corrs']
    },
    {
      type: 'substructures',
      label: 'Substructures',
      badge: 'DB OBJECT',
      icon: 'grain',
      summary: 'Transfer REACT substructure .sdf definitions into AnalysisSuite SubstructureDataBase.',
      inputs: ['sdf']
    },
    {
      type: 'reactions',
      label: 'Reactions',
      badge: 'DB OBJECT',
      icon: 'compare_arrows',
      summary: 'Translate REACT .mech or DB reactions into ReadRxn (.rxn) format for AnalysisSuite ReactionDataBase.',
      inputs: ['mech']
    },
    {
      type: 'reaction_patterns',
      label: 'Reaction Patterns',
      badge: 'DB OBJECT',
      icon: 'schema',
      summary: 'Translate REACT reaction patterns into Substructure .sdf + ReadRxn Patterns (.rxn).',
      inputs: ['rxn']
    }
  ];

  public selectedType: TransferObjectType = 'mechanism_generated';
  public inputSourceMode: 'database' | 'upload' | 'gcs' = 'database';
  public rootName = 'TransferredMechanism';
  private rootNameAutoSet = true;
  public runMode: 'Operate' | 'Change' | 'Experiment' = 'Operate';
  public energyUnit: 'kJ/mol' | 'cal/mol' = 'kJ/mol';
  public literatureReference = 'REACTCloud.Transfer Transfer to AnalysisSuite ; REACTCloud ; Transferred from REACTCLOUD';

  // --- From REACT Database: Mechanisms List (mirrors Mechanism List) ---
  public storedMechanisms: StoredMechanismDocument[] = [];
  public mechanismMoleculeGroups: MechanismMoleculeGroup[] = [];
  public mechanismTypeFilter: 'submechanism' | 'combined' | 'all' = 'all';
  public mechanismSearchQuery = '';
  public selectedMechanism: StoredMechanismDocument | null = null;
  public isLoadingMechanisms = false;

  // --- From REACT Database: Multi-select Catalog Items (Molecules / Substructures / Reactions / Patterns) ---
  public reactionsDbSubMode: 'mechanism' | 'database' = 'mechanism';
  public dbCatalogItems: DbSummaryItem[] = [];
  public filteredDbCatalogItems: DbSummaryItem[] = [];
  public dbSearchQuery = '';
  public isLoadingDbCatalog = false;
  public selectedDbItemNames: string[] = [];
  public quickStructureQuery = '';

  // Cached hydrated payload from REACT DB export (reused across Preview -> Transfer)
  private cachedDbExportKey = '';
  private cachedDbExportPayload: Partial<TransferPreviewRequest> | null = null;
  public dbExportStatusNote = '';

  // Source text payloads (upload/paste mode)
  public mechText = '';
  public sdfText = '';
  public thmText = '';
  public corrsText = '';
  public rxnText = '';

  // Source GCS paths (GCS hydration mode)
  public mechGcsPath = '';
  public sdfGcsPath = '';
  public thmGcsPath = '';
  public corrsGcsPath = '';
  public rxnGcsPath = '';

  // Projects & quick-create
  public projects: AnalysisProject[] = [];
  public templates: AnalysisTemplate[] = [];
  public selectedProjectId = '';
  public selectedProjectVersions: AnalysisProjectVersion[] = [];
  public selectedBaseVersion: number | null = null;
  public showQuickCreate = false;
  public newProjectName = '';
  public newProjectTemplateId = '';
  public isCreatingProject = false;
  public isDeletingProject = false;

  // Preview & Execution state
  public isLoadingContext = false;
  public isPreviewing = false;
  public isTransferring = false;
  public errorMessage = '';
  public previewResult: TransferPreviewResponse | null = null;
  public selectedPreviewFile = 'transfer.prg';
  public editablePrgOverride = '';
  public transferResult: AnalysisTransferResponse | null = null;

  public ngOnInit(): void {
    this.loadProjectsAndTemplates();
    this.loadDatabaseSourceForCurrentType();
  }

  public get currentOption(): TransferTypeOption {
    return this.transferOptions.find((o) => o.type === this.selectedType) || this.transferOptions[0];
  }

  public requiresInput(kind: 'mech' | 'sdf' | 'thm' | 'corrs' | 'rxn'): boolean {
    return this.currentOption.inputs.includes(kind);
  }

  public showEnergyUnitOption(): boolean {
    return (
      this.selectedType === 'mechanism_catalog' ||
      this.selectedType === 'reactions' ||
      this.selectedType === 'reaction_patterns'
    );
  }

  public isMechanismPickerActive(): boolean {
    return (
      this.selectedType === 'mechanism_generated' ||
      this.selectedType === 'mechanism_catalog' ||
      (this.selectedType === 'reactions' && this.reactionsDbSubMode === 'mechanism')
    );
  }

  public isMultiSelectCatalogActive(): boolean {
    return (
      this.selectedType === 'molecules' ||
      this.selectedType === 'substructures' ||
      (this.selectedType === 'reactions' && this.reactionsDbSubMode === 'database')
    );
  }

  public getStructureCatalogType(): 'molecules' | 'substructures' | null {
    if (this.selectedType === 'molecules') return 'molecules';
    if (this.selectedType === 'substructures') return 'substructures';
    return null;
  }

  public onRootNameManualInput(): void {
    this.rootNameAutoSet = false;
  }

  public selectTransferType(type: TransferObjectType): void {
    if (this.selectedType === type) return;
    this.selectedType = type;
    this.previewResult = null;
    this.transferResult = null;
    this.errorMessage = '';
    this.dbExportStatusNote = '';
    this.selectedDbItemNames = [];
    this.dbSearchQuery = '';
    this.quickStructureQuery = '';
    this.invalidateDbExportCache();
    this.rootNameAutoSet = true;
    this.updateAutoRootName();
    if (this.inputSourceMode === 'database') {
      this.loadDatabaseSourceForCurrentType();
    }
  }

  public onInputSourceModeChange(): void {
    this.previewResult = null;
    this.transferResult = null;
    this.errorMessage = '';
    if (this.inputSourceMode === 'database') {
      this.loadDatabaseSourceForCurrentType();
    }
  }

  public onReactionsDbSubModeChange(): void {
    this.previewResult = null;
    this.transferResult = null;
    this.invalidateDbExportCache();
    this.loadDatabaseSourceForCurrentType();
  }

  private invalidateDbExportCache(): void {
    this.cachedDbExportKey = '';
    this.cachedDbExportPayload = null;
  }

  private updateAutoRootName(): void {
    if (!this.rootNameAutoSet) return;
    if (this.inputSourceMode === 'database') {
      if (this.isMechanismPickerActive()) {
        this.rootName = this.selectedMechanism?.mechName || 'TransferredMechanism';
        return;
      }
      if (this.selectedDbItemNames.length === 1) {
        this.rootName = this.selectedDbItemNames[0];
        return;
      }
      if (this.selectedDbItemNames.length > 1) {
        const prefix =
          this.selectedType === 'molecules'
            ? 'Molecules'
            : this.selectedType === 'substructures'
              ? 'Substructures'
              : this.selectedType === 'reaction_patterns'
                ? 'ReactionPatterns'
                : 'Reactions';
        this.rootName = `${prefix}_${this.selectedDbItemNames.length}`;
        return;
      }
    }
    if (this.selectedType === 'molecules') this.rootName = 'TransferredMolecules';
    else if (this.selectedType === 'substructures') this.rootName = 'TransferredSubstructures';
    else if (this.selectedType === 'reaction_patterns') this.rootName = 'TransferredPatterns';
    else if (this.selectedType === 'reactions') this.rootName = 'TransferredReactions';
    else this.rootName = 'TransferredMechanism';
  }

  // ---------------------------------------------------------------------------
  // Database Source Loaders
  // ---------------------------------------------------------------------------
  public loadDatabaseSourceForCurrentType(forceRefresh = false): void {
    if (this.isMechanismPickerActive()) {
      if (forceRefresh || this.storedMechanisms.length === 0) {
        this.loadStoredMechanisms();
      }
      return;
    }

    if (this.selectedType === 'molecules') {
      this.loadDbSummary('Molecules');
    } else if (this.selectedType === 'substructures') {
      this.loadDbSummary('Substructures');
    } else if (this.selectedType === 'reactions' && this.reactionsDbSubMode === 'database') {
      this.loadDbSummary('Reactions');
    }
  }

  public loadStoredMechanisms(): void {
    this.isLoadingMechanisms = true;
    this.errorMessage = '';
    this.mechanismsService.getStoredMechanisms().subscribe({
      next: (mechs) => {
        this.storedMechanisms = mechs || [];
        this.rebuildMechanismGroups();
        this.isLoadingMechanisms = false;
      },
      error: (err) => {
        this.isLoadingMechanisms = false;
        this.errorMessage = `Failed to load stored mechanisms from REACTCLOUD: ${err?.error?.error || err.message}`;
      }
    });
  }

  public getSubmechCount(): number {
    return this.storedMechanisms.filter((m) => m.mechanismType !== 'combined').length;
  }

  public getCombinedCount(): number {
    return this.storedMechanisms.filter((m) => m.mechanismType === 'combined').length;
  }

  public onMechanismTypeFilterChange(mode: 'submechanism' | 'combined' | 'all'): void {
    this.mechanismTypeFilter = mode;
    this.rebuildMechanismGroups();
  }

  public rebuildMechanismGroups(): void {
    const q = (this.mechanismSearchQuery || '').trim().toLowerCase();
    const filtered = this.storedMechanisms.filter((m) => {
      if (this.mechanismTypeFilter === 'submechanism' && m.mechanismType === 'combined') return false;
      if (this.mechanismTypeFilter === 'combined' && m.mechanismType !== 'combined') return false;
      if (!q) return true;
      return (
        (m.mechName || '').toLowerCase().includes(q) ||
        (m.targetMolecule || '').toLowerCase().includes(q) ||
        (m.pathwayName || '').toLowerCase().includes(q)
      );
    });

    const prevExpanded = new Map(this.mechanismMoleculeGroups.map((g) => [g.molecule, g.isExpanded]));
    const byMolecule = new Map<string, StoredMechanismDocument[]>();
    for (const m of filtered) {
      const key = (m.targetMolecule || 'Other').trim() || 'Other';
      if (!byMolecule.has(key)) byMolecule.set(key, []);
      byMolecule.get(key)!.push(m);
    }

    const keys = Array.from(byMolecule.keys()).sort((a, b) => a.localeCompare(b));
    this.mechanismMoleculeGroups = keys.map((mol, idx) => ({
      molecule: mol,
      mechanisms: byMolecule.get(mol)!,
      isExpanded: q ? true : (prevExpanded.has(mol) ? prevExpanded.get(mol)! : idx === 0)
    }));
  }

  public toggleAllMechanismGroups(expanded: boolean): void {
    this.mechanismMoleculeGroups.forEach((g) => (g.isExpanded = expanded));
  }

  public selectStoredMechanism(mech: StoredMechanismDocument): void {
    this.selectedMechanism = mech;
    this.previewResult = null;
    this.transferResult = null;
    this.errorMessage = '';
    this.invalidateDbExportCache();
    this.rootNameAutoSet = true;
    this.updateAutoRootName();
  }

  public getMechanismFileTags(mech: StoredMechanismDocument): string[] {
    const files = mech.files || [];
    const tags: string[] = [];
    for (const ext of ['.mech', '.sdf', '.thm', '.corrs']) {
      if (files.some((f) => f.filename?.toLowerCase().endsWith(ext) || f.fileType === ext.slice(1))) {
        tags.push(ext);
      }
    }
    return tags;
  }

  public loadDbSummary(dbName: string): void {
    this.isLoadingDbCatalog = true;
    this.errorMessage = '';
    this.dbCatalogItems = [];
    this.filteredDbCatalogItems = [];

    this.reactApi.listDbSummary(dbName).subscribe({
      next: (res) => {
        const items = (res.items || []).slice().sort((a, b) => a.Name.localeCompare(b.Name));
        this.dbCatalogItems = items;
        this.applyDbCatalogFilter();
        this.isLoadingDbCatalog = false;
      },
      error: (err) => {
        this.isLoadingDbCatalog = false;
        this.errorMessage = `Failed to load ${dbName} list from REACTCLOUD: ${err?.error?.error || err.message}`;
      }
    });
  }

  public applyDbCatalogFilter(): void {
    const q = (this.dbSearchQuery || '').trim().toLowerCase();
    if (!q) {
      this.filteredDbCatalogItems = this.dbCatalogItems;
      return;
    }
    this.filteredDbCatalogItems = this.dbCatalogItems.filter(
      (item) =>
        item.Name.toLowerCase().includes(q) || String(item.ID).includes(q)
    );
  }

  public isDbItemSelected(name: string): boolean {
    return this.selectedDbItemNames.includes(name);
  }

  public toggleDbItem(name: string): void {
    const idx = this.selectedDbItemNames.indexOf(name);
    if (idx >= 0) {
      this.selectedDbItemNames = this.selectedDbItemNames.filter((n) => n !== name);
    } else {
      this.selectedDbItemNames = [...this.selectedDbItemNames, name];
    }
    this.onDbSelectionMutated();
  }

  public onQuickStructureSelected(item: CatalogItem): void {
    const name = (item?.name || '').trim();
    if (!name) return;
    if (!this.selectedDbItemNames.includes(name)) {
      this.selectedDbItemNames = [...this.selectedDbItemNames, name];
      this.onDbSelectionMutated();
    }
    this.quickStructureQuery = '';
  }

  public selectAllFilteredDbItems(): void {
    const merged = new Set(this.selectedDbItemNames);
    for (const item of this.filteredDbCatalogItems) {
      merged.add(item.Name);
    }
    this.selectedDbItemNames = Array.from(merged);
    this.onDbSelectionMutated();
  }

  public clearSelectedDbItems(): void {
    this.selectedDbItemNames = [];
    this.onDbSelectionMutated();
  }

  public removeSelectedDbItem(name: string): void {
    this.selectedDbItemNames = this.selectedDbItemNames.filter((n) => n !== name);
    this.onDbSelectionMutated();
  }

  public openRxnPatternSelectionDialog(): void {
    const dialogData: RxnPatternSelectionDialogData = {
      preselectedPatterns: [...this.selectedDbItemNames],
      title: 'Select Reaction Patterns to Transfer to AnalysisSuite',
      initialTab: 'list'
    };

    const ref = this.dialog.open(RxnPatternSelectionDialogComponent, {
      width: '860px',
      maxWidth: '95vw',
      maxHeight: '88vh',
      data: dialogData
    });

    ref.afterClosed().subscribe((selected: string[] | undefined) => {
      if (Array.isArray(selected)) {
        this.selectedDbItemNames = Array.from(new Set(selected.map((s) => s.trim()).filter(Boolean)));
        this.onDbSelectionMutated();
      }
    });
  }

  private onDbSelectionMutated(): void {
    this.previewResult = null;
    this.transferResult = null;
    this.dbExportStatusNote = '';
    this.invalidateDbExportCache();
    this.updateAutoRootName();
  }

  // ---------------------------------------------------------------------------
  // Projects & Templates
  // ---------------------------------------------------------------------------
  public loadProjectsAndTemplates(): void {
    this.isLoadingContext = true;
    this.errorMessage = '';

    this.analysisService.listProjects().subscribe({
      next: (res) => {
        this.projects = res.projects || [];
        const compatible = this.projects.filter((p) => p.engineCompatible !== false);
        const preferred =
          compatible.find((p) => p.projectId === this.analysisService.activeProjectId) ||
          compatible[0] ||
          this.projects.find((p) => p.projectId === this.analysisService.activeProjectId) ||
          this.projects[0];
        if (preferred && (!this.selectedProjectId || !this.projects.some((p) => p.projectId === this.selectedProjectId))) {
          this.selectedProjectId = preferred.projectId;
        }
        this.isLoadingContext = false;
        if (this.selectedProjectId) {
          this.loadSelectedProjectVersions();
        } else {
          this.selectedProjectVersions = [];
          this.selectedBaseVersion = null;
        }
      },
      error: (err) => {
        this.isLoadingContext = false;
        this.errorMessage = `Could not reach AnalysisCloud Orchestrator: ${err?.error?.error || err.message}`;
      }
    });

    this.analysisService.listTemplates().subscribe({
      next: (res) => {
        this.templates = (res.templates || []).filter((t) => t.engineCompatible);
        if (!this.newProjectTemplateId && this.templates.length > 0) {
          this.newProjectTemplateId = this.templates[0].templateId;
        }
      },
      error: () => {
        // Handled by listProjects error banner
      }
    });
  }

  public get selectedProject(): AnalysisProject | null {
    return this.projects.find((p) => p.projectId === this.selectedProjectId) || null;
  }

  public isSelectedProjectIncompatible(): boolean {
    const p = this.selectedProject;
    return Boolean(p && p.engineCompatible === false);
  }

  public onSelectedProjectChanged(): void {
    this.analysisService.activeProjectId = this.selectedProjectId || null;
    this.loadSelectedProjectVersions();
  }

  public loadSelectedProjectVersions(): void {
    if (!this.selectedProjectId) {
      this.selectedProjectVersions = [];
      this.selectedBaseVersion = null;
      return;
    }
    this.analysisService.getProject(this.selectedProjectId).subscribe({
      next: (res) => {
        const proj = res.project;
        this.selectedProjectVersions = proj.versions || [];
        const idx = this.projects.findIndex((p) => p.projectId === proj.projectId);
        if (idx >= 0) {
          this.projects[idx] = { ...this.projects[idx], ...proj };
        }
        this.selectedBaseVersion = proj.latestVersion >= 0 ? proj.latestVersion : null;
      },
      error: () => {
        this.selectedProjectVersions = [];
        this.selectedBaseVersion = null;
      }
    });
  }

  public deleteSelectedProject(): void {
    const proj = this.selectedProject;
    if (!proj || this.isDeletingProject) return;
    const verCount = this.selectedProjectVersions.length || Math.max(0, proj.latestVersion + 1);
    const confirmed = window.confirm(
      `Delete workspace "${proj.name}" and all ${verCount} saved state(s)?\n\nThis cannot be undone.`
    );
    if (!confirmed) return;

    this.isDeletingProject = true;
    this.errorMessage = '';

    this.analysisService.deleteProject(proj.projectId).subscribe({
      next: () => {
        this.isDeletingProject = false;
        this.projects = this.projects.filter((p) => p.projectId !== proj.projectId);
        if (this.analysisService.activeProjectId === proj.projectId) {
          this.analysisService.activeProjectId = null;
        }
        const nextProj =
          this.projects.find((p) => p.engineCompatible !== false) || this.projects[0];
        this.selectedProjectId = nextProj ? nextProj.projectId : '';
        this.onSelectedProjectChanged();
      },
      error: (err) => {
        this.isDeletingProject = false;
        this.errorMessage = err?.error?.error || err.message || 'Could not delete workspace.';
      }
    });
  }

  public createQuickProject(): void {
    const name = this.newProjectName.trim() || `${this.rootName} Project`;
    const tpl = this.templates.find((t) => t.templateId === this.newProjectTemplateId);
    this.isCreatingProject = true;
    this.errorMessage = '';

    this.analysisService
      .createProject({
        name,
        templateId: tpl ? tpl.templateId : null,
        templateScope: tpl ? tpl.scope : null,
        dbScope: this.analysisService.getCurrentReadScope()
      })
      .subscribe({
        next: (res) => {
          this.isCreatingProject = false;
          this.projects = [res.project, ...this.projects];
          this.selectedProjectId = res.project.projectId;
          this.analysisService.activeProjectId = res.project.projectId;
          this.selectedProjectVersions = res.project.versions || [];
          this.selectedBaseVersion = res.project.latestVersion >= 0 ? res.project.latestVersion : null;
          this.showQuickCreate = false;
          this.newProjectName = '';
        },
        error: (err) => {
          this.isCreatingProject = false;
          this.errorMessage = err?.error?.error || err.message;
        }
      });
  }

  public onFileSelected(event: Event, kind: 'mech' | 'sdf' | 'thm' | 'corrs' | 'rxn'): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    const baseName = file.name.replace(/\.[^.]+$/, '');
    if (baseName && (this.rootNameAutoSet || !this.rootName.trim())) {
      this.rootName = baseName;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      if (kind === 'mech') this.mechText = text;
      else if (kind === 'sdf') this.sdfText = text;
      else if (kind === 'thm') this.thmText = text;
      else if (kind === 'corrs') this.corrsText = text;
      else if (kind === 'rxn') this.rxnText = text;
      this.previewResult = null;
    };
    reader.readAsText(file);
  }

  // ---------------------------------------------------------------------------
  // Resolve Request Payload (Database Export / Upload / GCS)
  // ---------------------------------------------------------------------------
  private resolveTransferRequestPayload(): Observable<TransferPreviewRequest> {
    const base: TransferPreviewRequest = {
      objectType: this.selectedType,
      rootName: this.rootName.trim() || 'Transferred',
      energyUnit: this.energyUnit,
      literatureReference: this.literatureReference
    };

    if (this.inputSourceMode === 'upload') {
      if (this.mechText) base.mechText = this.mechText;
      if (this.sdfText) base.sdfText = this.sdfText;
      if (this.thmText) base.thmText = this.thmText;
      if (this.corrsText) base.corrsText = this.corrsText;
      if (this.rxnText) base.rxnText = this.rxnText;
      return of(base);
    }

    if (this.inputSourceMode === 'gcs') {
      if (this.mechGcsPath) base.mechGcsPath = this.mechGcsPath.trim();
      if (this.sdfGcsPath) base.sdfGcsPath = this.sdfGcsPath.trim();
      if (this.thmGcsPath) base.thmGcsPath = this.thmGcsPath.trim();
      if (this.corrsGcsPath) base.corrsGcsPath = this.corrsGcsPath.trim();
      if (this.rxnGcsPath) base.rxnGcsPath = this.rxnGcsPath.trim();
      return of(base);
    }

    // --- From REACT Database ---
    if (this.isMechanismPickerActive()) {
      if (!this.selectedMechanism) {
        throw new Error('Please select a stored mechanism from the REACT Mechanism List first.');
      }
      const files = this.selectedMechanism.files || [];
      const findGcs = (type: string, ext: string): string => {
        const hit = files.find((f) => f.fileType === type || f.filename?.toLowerCase().endsWith(ext));
        return hit?.gcsPath || '';
      };

      const mechPath = findGcs('mech', '.mech');
      const sdfPath = findGcs('sdf', '.sdf');
      const thmPath = findGcs('thm', '.thm');
      const corrsPath = findGcs('corrs', '.corrs');

      if (!mechPath) {
        throw new Error(`Selected mechanism '${this.selectedMechanism.mechName}' does not have a stored .mech artifact.`);
      }

      base.mechGcsPath = mechPath;
      if (this.selectedType !== 'reactions') {
        if (sdfPath) base.sdfGcsPath = sdfPath;
        if (thmPath) base.thmGcsPath = thmPath;
        if (corrsPath) base.corrsGcsPath = corrsPath;
      }
      this.dbExportStatusNote = `Hydrating directly from stored mechanism '${this.selectedMechanism.mechName}' (${this.selectedMechanism.scope || 'database'})`;
      return of(base);
    }

    // Multi-select database objects (Molecules, Substructures, Reaction Patterns, Reactions DB)
    if (this.selectedDbItemNames.length === 0) {
      throw new Error(`Please select at least one item from the REACT database before previewing.`);
    }

    const cacheKey = `${this.selectedType}::${this.selectedDbItemNames.slice().sort().join('|')}`;
    if (this.cachedDbExportKey === cacheKey && this.cachedDbExportPayload) {
      return of({ ...base, ...this.cachedDbExportPayload });
    }

    return this.reactApi
      .exportDbForTransfer({
        objectType: this.selectedType,
        names: this.selectedDbItemNames,
        rootName: base.rootName
      })
      .pipe(
        tap((exported) => {
          if (!exported.ok) {
            throw new Error(exported.error || 'Could not export selected items from REACTCLOUD database.');
          }
          const extra: Partial<TransferPreviewRequest> = {};
          if (exported.sdfText) extra.sdfText = exported.sdfText;
          if (exported.thmText) extra.thmText = exported.thmText;
          if (exported.corrsText) extra.corrsText = exported.corrsText;
          if (exported.mechText) extra.mechText = exported.mechText;
          if (exported.rxnText) extra.rxnText = exported.rxnText;
          if (exported.patternsList) extra.patternsList = exported.patternsList;
          if (exported.reactionsList) extra.reactionsList = exported.reactionsList;

          this.cachedDbExportKey = cacheKey;
          this.cachedDbExportPayload = extra;

          const details: string[] = [`Exported ${exported.resolvedCount} item(s) from REACT database`];
          if (exported.thermoResolvedCount) details.push(`${exported.thermoResolvedCount} NASA thermo block(s)`);
          if (exported.substructureCount) details.push(`${exported.substructureCount} referenced substructure(s)`);
          this.dbExportStatusNote = details.join(' • ');
        }),
        switchMap(() => of({ ...base, ...(this.cachedDbExportPayload || {}) }))
      );
  }

  public canRunPreview(): boolean {
    if (this.isPreviewing) return false;
    if (this.inputSourceMode === 'database') {
      if (this.isMechanismPickerActive()) return Boolean(this.selectedMechanism);
      return this.selectedDbItemNames.length > 0;
    }
    return true;
  }

  public runPreview(): void {
    this.isPreviewing = true;
    this.errorMessage = '';
    this.transferResult = null;

    let payload$: Observable<TransferPreviewRequest>;
    try {
      payload$ = this.resolveTransferRequestPayload();
    } catch (err: any) {
      this.isPreviewing = false;
      this.errorMessage = err?.message || 'Invalid source selection.';
      return;
    }

    payload$
      .pipe(switchMap((reqPayload) => this.analysisService.previewTransfer(reqPayload)))
      .subscribe({
        next: (res) => {
          this.isPreviewing = false;
          this.previewResult = res;
          this.editablePrgOverride = res.prgScript;
          this.selectedPreviewFile = res.fileNames.includes('transfer.prg')
            ? 'transfer.prg'
            : res.fileNames[0] || '';
        },
        error: (err) => {
          this.isPreviewing = false;
          this.errorMessage = err?.error?.error || err.message || 'Translation preview failed.';
        }
      });
  }

  public executeTransfer(): void {
    if (!this.selectedProjectId) {
      this.errorMessage = 'Please select or create a target Analysis Project first.';
      return;
    }
    this.isTransferring = true;
    this.errorMessage = '';
    this.transferResult = null;

    let payload$: Observable<TransferPreviewRequest>;
    try {
      payload$ = this.resolveTransferRequestPayload();
    } catch (err: any) {
      this.isTransferring = false;
      this.errorMessage = err?.message || 'Invalid source selection.';
      return;
    }

    payload$
      .pipe(
        switchMap((reqPayload) =>
          this.analysisService.executeTransfer(this.selectedProjectId, {
            ...reqPayload,
            mode: this.runMode,
            baseVersion: this.selectedBaseVersion !== null ? this.selectedBaseVersion : undefined,
            dbScope:
              this.analysisService.getCurrentWriteScope() === 'system'
                ? ('system' as const)
                : this.analysisService.getCurrentReadScope(),
            prgScriptOverride: this.editablePrgOverride.trim() || undefined
          })
        )
      )
      .subscribe({
        next: (res) => {
          this.isTransferring = false;
          this.transferResult = res;
          this.analysisService.activeProjectId = this.selectedProjectId;
          this.loadSelectedProjectVersions();
        },
        error: (err) => {
          this.isTransferring = false;
          if (err?.error && (err.error.stdout !== undefined || err.error.stderr !== undefined)) {
            this.transferResult = err.error as AnalysisTransferResponse;
          }
          this.errorMessage =
            err?.error?.error ||
            (err?.status === 409
              ? 'Selected project was created with an older Reaction.exe build. Run Setup Pipeline once and create a new project.'
              : err?.error?.stderr || err.message || 'Transfer execution failed.');
        }
      });
  }

  public getReportEntries(): Array<{ key: string; value: string }> {
    if (!this.previewResult?.report) return [];
    return Object.entries(this.previewResult.report)
      .filter(([k]) => k !== 'warnings')
      .map(([k, v]) => ({
        key: k,
        value: Array.isArray(v)
          ? `${v.length} item(s)${v.length > 0 && v.length <= 6 ? ': ' + v.join(', ') : ''}`
          : String(v ?? '')
      }));
  }

  public goToWorkspace(): void {
    if (this.selectedProjectId) {
      this.analysisService.activeProjectId = this.selectedProjectId;
      this.openWorkspace.emit(this.selectedProjectId);
    }
  }
}
