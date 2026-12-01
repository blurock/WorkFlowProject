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
import { MatTooltipModule } from '@angular/material/tooltip';
import {
  AnalysisProject,
  AnalysisProjectVersion,
  AnalysisRunResponse,
  AnalysisSuiteService,
  AnalysisTemplate
} from '../../services/analysis-suite.service';

interface CompanionFile {
  name: string;
  content: string;
}

@Component({
  selector: 'app-analysis-workspace',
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
    MatTooltipModule
  ],
  templateUrl: './analysis-workspace.component.html',
  styleUrls: ['./analysis-workspace.component.scss']
})
export class AnalysisWorkspaceComponent implements OnInit {
  private analysisService = inject(AnalysisSuiteService);

  @Output() openTransfer = new EventEmitter<void>();

  public projects: AnalysisProject[] = [];
  public templates: AnalysisTemplate[] = [];
  public selectedProject: AnalysisProject | null = null;
  public selectedProjectId = '';

  // Create project panel
  public showCreateForm = false;
  public newProjectName = '';
  public newProjectDesc = '';
  public newProjectTemplateId = '';
  public isCreating = false;

  // .prg execution form
  public runMode: 'Operate' | 'Change' | 'Experiment' | 'Initial' = 'Experiment';
  public baseVersion = 0;
  public operationLabel = 'Inspect Project Summary';
  public prgScript = 'Summary\nEND\n';
  public companionFiles: CompanionFile[] = [];
  public newFileName = '';

  // Status
  public isLoading = false;
  public isRunning = false;
  public isPruning = false;
  public isDeleting = false;
  public isRollingBack = false;
  public errorMessage = '';
  public statusMessage = '';
  public lastRun: AnalysisRunResponse | null = null;

  public readonly prgSnippets: Array<{ label: string; line: string }> = [
    { label: 'Summary', line: 'Summary' },
    { label: 'Print Instances', line: 'Print' },
    { label: 'RunAlgorithm', line: 'RunAlgorithm <AlgorithmName> 0' },
    { label: 'Read Class + Data', line: 'Read MyClass.inp MyData.inp 0' },
    { label: 'FetchMolecule', line: 'FetchMolecule Molecule InstanceNameList' },
    { label: 'Exists', line: 'Exists Molecule InstanceNameList' }
  ];

  public ngOnInit(): void {
    this.refreshAll();
  }

  public refreshAll(): void {
    this.isLoading = true;
    this.errorMessage = '';

    this.analysisService.listTemplates().subscribe({
      next: (res) => {
        this.templates = res.templates || [];
        const firstCompat = this.templates.find((t) => t.engineCompatible);
        if (!this.newProjectTemplateId && firstCompat) {
          this.newProjectTemplateId = firstCompat.templateId;
        }
      },
      error: () => {}
    });

    this.analysisService.listProjects().subscribe({
      next: (res) => {
        this.projects = res.projects || [];
        this.isLoading = false;
        const targetId =
          this.analysisService.activeProjectId ||
          this.selectedProjectId ||
          this.projects[0]?.projectId ||
          '';
        if (targetId && this.projects.some((p) => p.projectId === targetId)) {
          this.selectProject(targetId);
        }
      },
      error: (err) => {
        this.isLoading = false;
        this.errorMessage = `Could not reach AnalysisCloud Orchestrator: ${err?.error?.error || err.message}`;
      }
    });
  }

  public selectProject(projectId: string): void {
    this.selectedProjectId = projectId;
    this.analysisService.activeProjectId = projectId;
    this.isLoading = true;
    this.errorMessage = '';

    this.analysisService.getProject(projectId).subscribe({
      next: (res) => {
        this.isLoading = false;
        this.selectedProject = res.project;
        if (res.project.latestVersion >= 0) {
          this.baseVersion = res.project.latestVersion;
        }
      },
      error: (err) => {
        this.isLoading = false;
        this.errorMessage = err?.error?.error || err.message;
      }
    });
  }

  public createProject(): void {
    const name = this.newProjectName.trim();
    if (!name) {
      this.errorMessage = 'Please enter a project name.';
      return;
    }
    const tpl = this.templates.find((t) => t.templateId === this.newProjectTemplateId);
    this.isCreating = true;
    this.errorMessage = '';

    this.analysisService
      .createProject({
        name,
        description: this.newProjectDesc.trim(),
        templateId: tpl ? tpl.templateId : null,
        templateScope: tpl ? tpl.scope : null,
        dbScope: this.analysisService.getCurrentReadScope()
      })
      .subscribe({
        next: (res) => {
          this.isCreating = false;
          this.showCreateForm = false;
          this.newProjectName = '';
          this.newProjectDesc = '';
          this.projects = [res.project, ...this.projects];
          this.selectProject(res.project.projectId);
        },
        error: (err) => {
          this.isCreating = false;
          this.errorMessage = err?.error?.error || err.message;
        }
      });
  }

  public insertSnippet(line: string): void {
    const lines = this.prgScript.replace(/\r\n/g, '\n').split('\n');
    const endIdx = lines.findIndex((l) => l.trim() === 'END');
    if (endIdx >= 0) {
      lines.splice(endIdx, 0, line);
    } else {
      lines.push(line, 'END');
    }
    this.prgScript = lines.join('\n') + '\n';
  }

  public addCompanionFile(): void {
    const name = this.newFileName.trim();
    if (!name) return;
    if (!this.companionFiles.some((f) => f.name === name)) {
      this.companionFiles.push({ name, content: '' });
    }
    this.newFileName = '';
  }

  public onUploadCompanionFile(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      const existing = this.companionFiles.find((f) => f.name === file.name);
      if (existing) {
        existing.content = content;
      } else {
        this.companionFiles.push({ name: file.name, content });
      }
    };
    reader.readAsText(file);
  }

  public removeCompanionFile(index: number): void {
    this.companionFiles.splice(index, 1);
  }

  public runProgram(): void {
    if (!this.selectedProject) return;
    this.isRunning = true;
    this.errorMessage = '';
    this.statusMessage = '';
    this.lastRun = null;

    const filesMap: Record<string, string> = {};
    for (const f of this.companionFiles) {
      if (f.name.trim()) filesMap[f.name.trim()] = f.content;
    }

    this.analysisService
      .runProjectPrg(this.selectedProject.projectId, {
        mode: this.runMode,
        baseVersion: this.runMode === 'Initial' ? -1 : this.baseVersion,
        operationLabel: this.operationLabel.trim() || `${this.runMode} run`,
        prgScript: this.prgScript,
        files: filesMap,
        dbScope: this.analysisService.getCurrentWriteScope() === 'system'
          ? 'system'
          : this.analysisService.getCurrentReadScope()
      })
      .subscribe({
        next: (res) => {
          this.isRunning = false;
          this.lastRun = res;
          if (res.ok && res.version) {
            this.statusMessage = `Committed version v${res.version.version} (${res.durationMs} ms).`;
            this.selectProject(this.selectedProject!.projectId);
          } else if (res.ok) {
            this.statusMessage = `Experiment completed (${res.durationMs} ms, no state saved).`;
          }
        },
        error: (err) => {
          this.isRunning = false;
          if (err?.error && (err.error.stdout !== undefined || err.error.stderr !== undefined)) {
            this.lastRun = err.error as AnalysisRunResponse;
          }
          this.errorMessage = err?.error?.error || err?.error?.stderr || err.message;
        }
      });
  }

  public deleteSelectedProject(): void {
    if (!this.selectedProject || this.isDeleting) return;
    const proj = this.selectedProject;
    const verCount = proj.versions?.length ?? Math.max(0, proj.latestVersion + 1);
    const confirmed = window.confirm(
      `Delete workspace "${proj.name}" and all ${verCount} saved state(s) from Firestore & Cloud Storage?\n\nThis cannot be undone.`
    );
    if (!confirmed) return;

    this.isDeleting = true;
    this.errorMessage = '';
    this.statusMessage = '';

    this.analysisService.deleteProject(proj.projectId).subscribe({
      next: (res) => {
        this.isDeleting = false;
        this.projects = this.projects.filter((p) => p.projectId !== proj.projectId);
        this.selectedProject = null;
        this.selectedProjectId = '';
        this.lastRun = null;
        if (this.analysisService.activeProjectId === proj.projectId) {
          this.analysisService.activeProjectId = null;
        }
        this.statusMessage = `Deleted workspace "${res.name || proj.name}" (${res.deletedVersionsCount} saved version(s) removed).`;
        const nextProj =
          this.projects.find((p) => p.engineCompatible !== false) || this.projects[0];
        if (nextProj) {
          this.selectProject(nextProj.projectId);
        }
      },
      error: (err) => {
        this.isDeleting = false;
        this.errorMessage = err?.error?.error || err.message || 'Could not delete workspace.';
      }
    });
  }

  public rollbackToVersion(v: AnalysisProjectVersion): void {
    if (!this.selectedProject || this.isRollingBack) return;
    const proj = this.selectedProject;
    const laterCount = (proj.versions || []).filter((x) => x.version > v.version).length;
    if (laterCount === 0) return;

    const confirmed = window.confirm(
      `Roll back "${proj.name}" to v${v.version} (${v.operationLabel})?\n\nThis will discard ${laterCount} later save version(s) (v${v.version + 1}+).`
    );
    if (!confirmed) return;

    this.isRollingBack = true;
    this.errorMessage = '';
    this.statusMessage = '';

    this.analysisService.rollbackProjectToVersion(proj.projectId, v.version).subscribe({
      next: (res) => {
        this.isRollingBack = false;
        this.baseVersion = res.activeVersion;
        this.statusMessage = `Rolled back to v${res.activeVersion} (removed ${res.deletedVersions.length} later save version(s): ${res.deletedVersions.map((n) => 'v' + n).join(', ')}).`;
        this.selectProject(proj.projectId);
      },
      error: (err) => {
        this.isRollingBack = false;
        this.errorMessage = err?.error?.error || err.message || 'Rollback failed.';
      }
    });
  }

  public togglePin(v: AnalysisProjectVersion): void {
    if (!this.selectedProject) return;
    this.analysisService.pinVersion(this.selectedProject.projectId, v.version, !v.pinned).subscribe({
      next: (res) => {
        v.pinned = res.version.pinned;
      },
      error: (err) => {
        this.errorMessage = err?.error?.error || err.message;
      }
    });
  }

  public useAsBase(v: AnalysisProjectVersion): void {
    this.baseVersion = v.version;
    this.statusMessage = `Base version set to v${v.version} (${v.operationLabel}).`;
  }

  public pruneUnpinned(): void {
    if (!this.selectedProject) return;
    this.isPruning = true;
    this.errorMessage = '';
    this.analysisService.pruneStates(this.selectedProject.projectId).subscribe({
      next: (res) => {
        this.isPruning = false;
        this.statusMessage = `Pruned ${res.prunedVersions.length} intermediate version(s); kept [${res.keptVersions.join(', ')}].`;
        this.selectProject(this.selectedProject!.projectId);
      },
      error: (err) => {
        this.isPruning = false;
        this.errorMessage = err?.error?.error || err.message;
      }
    });
  }

  public formatBytes(bytes: number): string {
    if (!bytes) return '0 B';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }
}
