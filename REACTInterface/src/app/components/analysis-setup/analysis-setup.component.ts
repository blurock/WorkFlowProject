import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatCardModule } from '@angular/material/card';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTabsModule } from '@angular/material/tabs';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { AuthService } from '../../services/auth.service';
import {
  AnalysisDbItem,
  AnalysisDbRootSummary,
  AnalysisHealthResponse,
  AnalysisSetupRunResponse,
  AnalysisSetupStep,
  AnalysisSuiteService,
  AnalysisTemplate
} from '../../services/analysis-suite.service';

@Component({
  selector: 'app-analysis-setup',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    MatCardModule,
    MatButtonModule,
    MatIconModule,
    MatTabsModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatProgressBarModule,
    MatTooltipModule
  ],
  templateUrl: './analysis-setup.component.html',
  styleUrls: ['./analysis-setup.component.scss']
})
export class AnalysisSetupComponent implements OnInit {
  public authService = inject(AuthService);
  private analysisService = inject(AnalysisSuiteService);

  public health: AnalysisHealthResponse | null = null;
  public healthError = '';

  // Setup pipeline
  public setupSteps: AnalysisSetupStep[] = [];
  public templates: AnalysisTemplate[] = [];
  public templateId = 'standard-mechanism-v0';
  public templateName = 'Standard Mechanism Base State';
  public saveRoot = 'test';
  public publishScope: 'personal' | 'system' = 'personal';
  public isRunningSetup = false;
  public setupRunResult: AnalysisSetupRunResponse | null = null;
  public deletingTemplateKey: string | null = null;
  public showStepsEditor = false;

  // Firebase DB Browser
  public dbRoots: AnalysisDbRootSummary[] = [];
  public selectedDbRoot = 'MoleculeDataBase';
  public dbItems: AnalysisDbItem[] = [];
  public dbFilter = '';
  public isLoadingDb = false;

  public errorMessage = '';
  public statusMessage = '';

  public ngOnInit(): void {
    this.publishScope = this.authService.isAdmin() ? 'system' : 'personal';
    this.refreshAll();
  }

  public refreshAll(): void {
    this.errorMessage = '';
    this.healthError = '';

    this.analysisService.checkHealth().subscribe({
      next: (h) => {
        this.health = h;
      },
      error: (err) => {
        this.health = null;
        this.healthError = `AnalysisCloud Orchestrator unreachable (${err.status || 'network error'}). Ensure port 8086 is running.`;
      }
    });

    this.analysisService.getDefaultSetupSteps().subscribe({
      next: (res) => {
        if (this.setupSteps.length === 0) {
          this.setupSteps = (res.steps || []).map((s) => ({ ...s }));
        }
      },
      error: () => {}
    });

    this.loadTemplates();
    this.loadDbRoots();
  }

  public loadTemplates(): void {
    this.analysisService.listTemplates().subscribe({
      next: (res) => {
        this.templates = res.templates || [];
      },
      error: () => {}
    });
  }

  public canDeleteTemplate(template: AnalysisTemplate): boolean {
    if (template.scope === 'system') return this.authService.isAdmin();
    return true;
  }

  public isDeletingTemplate(template: AnalysisTemplate): boolean {
    return this.deletingTemplateKey === `${template.scope}:${template.templateId}`;
  }

  public deleteTemplate(template: AnalysisTemplate): void {
    if (!this.canDeleteTemplate(template)) return;
    const confirmed = window.confirm(
      `Delete base-state template "${template.name}" (${template.templateId}, ${template.scope})?\n\nExisting projects already created from this template will not be affected.`
    );
    if (!confirmed) return;

    this.errorMessage = '';
    this.statusMessage = '';
    this.deletingTemplateKey = `${template.scope}:${template.templateId}`;

    this.analysisService.deleteTemplate(template.templateId, template.scope).subscribe({
      next: () => {
        this.deletingTemplateKey = null;
        this.statusMessage = `Deleted template '${template.name}' (${template.scope}).`;
        this.loadTemplates();
      },
      error: (err) => {
        this.deletingTemplateKey = null;
        this.errorMessage = err?.error?.error || err.message;
      }
    });
  }

  public resetDefaultSteps(): void {
    this.analysisService.getDefaultSetupSteps().subscribe({
      next: (res) => {
        this.setupSteps = (res.steps || []).map((s) => ({ ...s }));
        this.statusMessage = 'Reset setup steps to default StandardMechanismSetup sequence.';
      },
      error: (err) => {
        this.errorMessage = err?.error?.error || err.message;
      }
    });
  }

  public runSetupPipeline(): void {
    this.isRunningSetup = true;
    this.errorMessage = '';
    this.statusMessage = '';
    this.setupRunResult = null;

    const scope: 'personal' | 'system' =
      this.publishScope === 'system' && this.authService.isAdmin() ? 'system' : 'personal';

    this.analysisService
      .runSetupPipeline({
        publishScope: scope,
        dbScope: scope,
        saveRoot: this.saveRoot.trim() || 'test',
        templateId: this.templateId.trim() || 'standard-mechanism-v0',
        templateName: this.templateName.trim() || 'Standard Mechanism Base State',
        publishTemplate: true,
        steps: this.setupSteps
      })
      .subscribe({
        next: (res) => {
          this.isRunningSetup = false;
          this.setupRunResult = res;
          if (res.ok) {
            this.statusMessage = `Published '${res.template?.name}' (${scope}) in ${res.durationMs} ms.`;
            this.loadTemplates();
          }
        },
        error: (err) => {
          this.isRunningSetup = false;
          this.errorMessage = err?.error?.error || err.message;
        }
      });
  }

  public loadDbRoots(): void {
    this.isLoadingDb = true;
    const scope = this.analysisService.getCurrentReadScope();
    this.analysisService.getDbRoots(scope).subscribe({
      next: (res) => {
        this.dbRoots = res.roots || [];
        this.loadDbItems(this.selectedDbRoot);
      },
      error: (err) => {
        this.isLoadingDb = false;
        this.errorMessage = err?.error?.error || err.message;
      }
    });
  }

  public loadDbItems(dbRoot: string): void {
    this.selectedDbRoot = dbRoot;
    this.isLoadingDb = true;
    const scope = this.analysisService.getCurrentReadScope();
    this.analysisService.listDbItems(dbRoot, scope).subscribe({
      next: (res) => {
        this.isLoadingDb = false;
        this.dbItems = res.items || [];
      },
      error: (err) => {
        this.isLoadingDb = false;
        this.errorMessage = err?.error?.error || err.message;
      }
    });
  }

  public get filteredDbItems(): AnalysisDbItem[] {
    const q = this.dbFilter.trim().toLowerCase();
    if (!q) return this.dbItems;
    return this.dbItems.filter(
      (i) => i.key.toLowerCase().includes(q) || i.scope.toLowerCase().includes(q)
    );
  }

  public canDeleteItem(item: AnalysisDbItem): boolean {
    if (item.scope === 'system') return this.authService.isAdmin();
    return true;
  }

  public deleteItem(item: AnalysisDbItem): void {
    this.errorMessage = '';
    this.analysisService.deleteDbItem(item.dbRoot, item.key, item.scope).subscribe({
      next: () => {
        this.statusMessage = `Deleted '${item.key}' from ${item.dbRoot} (${item.scope}).`;
        this.loadDbRoots();
      },
      error: (err) => {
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
