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
import {
  AnalysisProject,
  AnalysisSuiteService,
  AnalysisTemplate,
  AnalysisTransferResponse,
  TransferObjectType,
  TransferPreviewRequest,
  TransferPreviewResponse
} from '../../services/analysis-suite.service';

interface TransferTypeOption {
  type: TransferObjectType;
  label: string;
  badge: string;
  icon: string;
  summary: string;
  inputs: Array<'mech' | 'sdf' | 'thm' | 'corrs' | 'rxn'>;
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
    MatButtonToggleModule
  ],
  templateUrl: './analysis-transfer.component.html',
  styleUrls: ['./analysis-transfer.component.scss']
})
export class AnalysisTransferComponent implements OnInit {
  private analysisService = inject(AnalysisSuiteService);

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
      summary: 'Translate REACT .mech reactions into ReadRxn (.rxn) format for AnalysisSuite ReactionDataBase.',
      inputs: ['mech']
    },
    {
      type: 'reaction_patterns',
      label: 'Reaction Patterns',
      badge: 'DB OBJECT',
      icon: 'schema',
      summary: 'Translate MDL $RXN reaction patterns into Substructure .sdf + ReadRxn Patterns (.rxn).',
      inputs: ['rxn']
    }
  ];

  public selectedType: TransferObjectType = 'mechanism_generated';
  public inputSourceMode: 'upload' | 'gcs' = 'upload';
  public rootName = 'TransferredMechanism';
  public runMode: 'Operate' | 'Change' | 'Experiment' = 'Operate';
  public energyUnit: 'kJ/mol' | 'cal/mol' = 'kJ/mol';
  public literatureReference = 'REACTCloud.Transfer Transfer to AnalysisSuite ; REACTCloud ; Transferred from REACTCLOUD';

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
  public showQuickCreate = false;
  public newProjectName = '';
  public newProjectTemplateId = '';
  public isCreatingProject = false;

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

  public selectTransferType(type: TransferObjectType): void {
    this.selectedType = type;
    this.previewResult = null;
    this.transferResult = null;
    this.errorMessage = '';
  }

  public loadProjectsAndTemplates(): void {
    this.isLoadingContext = true;
    this.errorMessage = '';

    this.analysisService.listProjects().subscribe({
      next: (res) => {
        this.projects = res.projects || [];
        if (!this.selectedProjectId && this.projects.length > 0) {
          this.selectedProjectId = this.analysisService.activeProjectId || this.projects[0].projectId;
        }
        this.isLoadingContext = false;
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
    if (
      baseName &&
      (this.rootName === 'TransferredMechanism' || !this.rootName.trim())
    ) {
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

  private buildRequestPayload(): TransferPreviewRequest {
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
    } else {
      if (this.mechGcsPath) base.mechGcsPath = this.mechGcsPath.trim();
      if (this.sdfGcsPath) base.sdfGcsPath = this.sdfGcsPath.trim();
      if (this.thmGcsPath) base.thmGcsPath = this.thmGcsPath.trim();
      if (this.corrsGcsPath) base.corrsGcsPath = this.corrsGcsPath.trim();
      if (this.rxnGcsPath) base.rxnGcsPath = this.rxnGcsPath.trim();
    }

    return base;
  }

  public runPreview(): void {
    this.isPreviewing = true;
    this.errorMessage = '';
    this.transferResult = null;

    this.analysisService.previewTransfer(this.buildRequestPayload()).subscribe({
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
        this.errorMessage = err?.error?.error || err.message;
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

    const payload = {
      ...this.buildRequestPayload(),
      mode: this.runMode,
      dbScope: this.analysisService.getCurrentWriteScope() === 'system'
        ? 'system' as const
        : this.analysisService.getCurrentReadScope(),
      prgScriptOverride: this.editablePrgOverride.trim() || undefined
    };

    this.analysisService.executeTransfer(this.selectedProjectId, payload).subscribe({
      next: (res) => {
        this.isTransferring = false;
        this.transferResult = res;
        this.analysisService.activeProjectId = this.selectedProjectId;
      },
      error: (err) => {
        this.isTransferring = false;
        this.errorMessage = err?.error?.error || err.message;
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
