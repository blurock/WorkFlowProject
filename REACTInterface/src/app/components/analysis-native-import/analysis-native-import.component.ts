import { Component, EventEmitter, OnInit, Output, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatCardModule } from '@angular/material/card';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatTabsModule } from '@angular/material/tabs';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import {
  AnalysisProject,
  AnalysisRunResponse,
  AnalysisSuiteService,
  NativeBundledDataset,
  NativeClassPreset
} from '../../services/analysis-suite.service';

@Component({
  selector: 'app-analysis-native-import',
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
    MatTabsModule,
    MatCheckboxModule,
    MatProgressBarModule,
    MatTooltipModule
  ],
  templateUrl: './analysis-native-import.component.html',
  styleUrls: ['./analysis-native-import.component.scss']
})
export class AnalysisNativeImportComponent implements OnInit {
  private analysisService = inject(AnalysisSuiteService);

  @Output() openWorkspace = new EventEmitter<string>();

  // Target project
  public projects: AnalysisProject[] = [];
  public selectedProjectId = '';
  public runMode: 'Operate' | 'Change' | 'Experiment' = 'Operate';
  public operationLabel = 'Native File Import';

  // Catalog (Class-file presets & bundled datasets)
  public classPresets: NativeClassPreset[] = [];
  public bundledDatasets: NativeBundledDataset[] = [];
  public bundleFilter = '';
  public selectedBundleCategoryFilter: 'all' | 'mol_sets' | 'rxn_sets' = 'all';

  // Upload / Builder configuration
  public importMode: 'instance_inp' | 'mol_bundle' | 'rxn_file' | 'custom_prg' = 'instance_inp';
  public selectedClassPresetPath = '$REACTION_BASE/data/rxn/inputs/ReactionClass.inp';
  public molType: 'Molecule' | 'Substructure' = 'Molecule';
  public rxnType: 'Reaction' | 'Patterns' = 'Reaction';
  public rxnMolType: 'Molecule' | 'SubStructure' = 'Molecule';
  public includeMoveIt = false;

  // Staged workspace files & editable .prg
  public stagedFiles: Record<string, string> = {};
  public selectedPreviewFile: string | null = null;
  public prgScript = 'END\n';
  public activeSourceSummary = '';

  // Execution status
  public isLoading = false;
  public isRunning = false;
  public errorMessage = '';
  public statusMessage = '';
  public runResult: AnalysisRunResponse | null = null;

  public ngOnInit(): void {
    this.refreshCatalogAndProjects();
  }

  public refreshCatalogAndProjects(): void {
    this.isLoading = true;
    this.errorMessage = '';

    this.analysisService.listProjects().subscribe({
      next: (res) => {
        this.projects = res.projects || [];
        if (!this.selectedProjectId && this.projects.length > 0) {
          this.selectedProjectId = this.projects[0].projectId;
        }
      },
      error: (err) => {
        this.errorMessage = `Failed to load projects: ${err?.error?.error || err.message}`;
      }
    });

    this.analysisService.getNativeImportCatalog().subscribe({
      next: (res) => {
        this.isLoading = false;
        this.classPresets = res.classPresets || [];
        this.bundledDatasets = res.bundledDatasets || [];
      },
      error: (err) => {
        this.isLoading = false;
        this.errorMessage = `Could not load AnalysisSuite native import catalog: ${err?.error?.error || err.message}`;
      }
    });
  }

  public get stagedFileNames(): string[] {
    return Object.keys(this.stagedFiles).sort();
  }

  public get filteredBundles(): NativeBundledDataset[] {
    const q = this.bundleFilter.trim().toLowerCase();
    return this.bundledDatasets.filter((b) => {
      if (this.selectedBundleCategoryFilter !== 'all' && b.category !== this.selectedBundleCategoryFilter) {
        return false;
      }
      if (!q) return true;
      return (
        b.name.toLowerCase().includes(q) ||
        b.label.toLowerCase().includes(q) ||
        b.files.some((f) => f.toLowerCase().includes(q))
      );
    });
  }

  public get selectedProject(): AnalysisProject | null {
    return this.projects.find((p) => p.projectId === this.selectedProjectId) || null;
  }

  public onLocalFilesSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (!input.files || input.files.length === 0) return;
    const filesArray = Array.from(input.files);

    let remaining = filesArray.length;
    let uploadedPrgText = '';

    for (const file of filesArray) {
      const reader = new FileReader();
      reader.onload = () => {
        const text = String(reader.result || '');
        this.stagedFiles[file.name] = text;
        if (file.name.toLowerCase().endsWith('.prg')) {
          uploadedPrgText = text;
        }
        remaining -= 1;
        if (remaining === 0) {
          this.selectedPreviewFile = this.stagedFileNames[0] || null;
          this.activeSourceSummary = `Uploaded ${filesArray.length} local file(s)`;
          if (uploadedPrgText) {
            this.importMode = 'custom_prg';
            this.prgScript = uploadedPrgText;
          }
          this.rebuildPrg();
        }
      };
      reader.readAsText(file);
    }
    input.value = '';
  }

  public loadBundledDataset(ds: NativeBundledDataset): void {
    this.isLoading = true;
    this.errorMessage = '';
    this.statusMessage = '';

    this.analysisService.loadNativeBundledDataset(ds.category, ds.name).subscribe({
      next: (res) => {
        this.isLoading = false;
        const b = res.bundle;
        this.stagedFiles = { ...(b.files || {}) };
        this.prgScript = b.prgScript || 'END\n';
        this.selectedPreviewFile = b.fileNames[0] || null;
        this.operationLabel = `Import Native Set: ${b.name}`;
        this.activeSourceSummary = `Bundled dataset ${b.relDir} (${b.fileNames.length} file(s))`;
        this.statusMessage = `Loaded bundled dataset '${b.name}' (${b.fileNames.length} files). Review the workspace-only .prg script below and click Run Import.`;
      },
      error: (err) => {
        this.isLoading = false;
        this.errorMessage = err?.error?.error || err.message || `Failed to load bundle '${ds.name}'.`;
      }
    });
  }

  public rebuildPrg(): void {
    const names = this.stagedFileNames;
    if (names.length === 0 && this.importMode !== 'custom_prg') return;

    this.analysisService.buildNativeImportPrg({
      importMode: this.importMode,
      classFilePath: this.selectedClassPresetPath,
      molType: this.molType,
      rxnType: this.rxnType,
      rxnMolType: this.rxnMolType,
      includeMoveIt: this.includeMoveIt,
      fileNames: names,
      customPrg: this.prgScript
    }).subscribe({
      next: (res) => {
        if (res?.prgScript) {
          this.prgScript = res.prgScript;
        }
      },
      error: () => {}
    });
  }

  public removeStagedFile(name: string): void {
    delete this.stagedFiles[name];
    if (this.selectedPreviewFile === name) {
      this.selectedPreviewFile = this.stagedFileNames[0] || null;
    }
    if (this.importMode !== 'custom_prg') {
      this.rebuildPrg();
    }
  }

  public clearStagedFiles(): void {
    this.stagedFiles = {};
    this.selectedPreviewFile = null;
    this.prgScript = 'END\n';
    this.activeSourceSummary = '';
    this.runResult = null;
  }

  public runNativeImport(): void {
    if (!this.selectedProjectId) {
      this.errorMessage = 'Please select a target AnalysisSuite project workspace first.';
      return;
    }
    if (!this.prgScript.trim()) {
      this.errorMessage = 'The .prg script cannot be empty.';
      return;
    }

    this.isRunning = true;
    this.errorMessage = '';
    this.statusMessage = '';
    this.runResult = null;

    this.analysisService.runProjectPrg(this.selectedProjectId, {
      mode: this.runMode,
      operationLabel: this.operationLabel.trim() || 'Native File Import',
      prgScript: this.prgScript,
      files: this.stagedFiles
    }).subscribe({
      next: (res: AnalysisRunResponse) => {
        this.isRunning = false;
        this.runResult = res;
        if (res.ok) {
          const vLabel = res.version ? `v${res.version.version}` : '(Experiment — unsaved)';
          this.statusMessage = `Import succeeded in ${res.durationMs} ms. Workspace state: ${vLabel}.`;
          this.refreshCatalogAndProjects();
        } else {
          this.errorMessage = res.error || `Reaction.exe exited with code ${res.exitCode}.`;
        }
      },
      error: (err) => {
        this.isRunning = false;
        this.runResult = err?.error || null;
        this.errorMessage = err?.error?.error || err.message || 'Native file import failed.';
      }
    });
  }

  public goToWorkspace(): void {
    this.openWorkspace.emit(this.selectedProjectId);
  }
}
