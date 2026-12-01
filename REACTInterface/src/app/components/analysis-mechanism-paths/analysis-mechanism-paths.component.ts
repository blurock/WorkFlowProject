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
import { MatTabsModule } from '@angular/material/tabs';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatExpansionModule } from '@angular/material/expansion';
import {
  AnalysisProject,
  AnalysisProjectVersion,
  AnalysisSuiteService,
  MechanismInspectResponse,
  MechanismPathSearchType,
  MechanismPathStep,
  MechanismPathsResponse,
  ProjectMechanismSummary
} from '../../services/analysis-suite.service';

@Component({
  selector: 'app-analysis-mechanism-paths',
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
    MatTabsModule,
    MatCheckboxModule,
    MatTooltipModule,
    MatSlideToggleModule,
    MatExpansionModule
  ],
  templateUrl: './analysis-mechanism-paths.component.html',
  styleUrls: ['./analysis-mechanism-paths.component.scss']
})
export class AnalysisMechanismPathsComponent implements OnInit {
  private analysisService = inject(AnalysisSuiteService);

  @Output() openTransfer = new EventEmitter<void>();

  // Project & Mechanism selection
  public projects: AnalysisProject[] = [];
  public selectedProjectId = '';
  public selectedProjectVersions: AnalysisProjectVersion[] = [];
  public selectedBaseVersion: number | null = null;
  public isDeletingProject = false;
  public projectMechanisms: ProjectMechanismSummary[] = [];
  public selectedMechanismName = '';
  public inspected: MechanismInspectResponse | null = null;

  // Search parameters
  public startType: 'Molecule' | 'Reaction' = 'Molecule';
  public startNode = '';
  public startNodeFilter = '';
  public pathType: MechanismPathSearchType = 'ForwardPaths';
  public maxIterations = 8;
  public maxPaths = 500;
  public maxSpeciesBranch = 10;
  public includeReverse = false;
  public saveResults = false;

  // ExcludeSpecies (reachable as terminal nodes, but NOT branched further)
  public excludeSpecies: string[] = [];
  public excludeSearchQuery = '';

  // Results & UI state
  public isLoadingProjects = false;
  public isLoadingMechanisms = false;
  public isInspecting = false;
  public isRunning = false;
  public errorMessage = '';
  public result: MechanismPathsResponse | null = null;
  public pathFilterQuery = '';

  public readonly pathTypeOptions: Array<{ value: MechanismPathSearchType; label: string; hint: string }> = [
    { value: 'ForwardPaths', label: 'ForwardPaths', hint: 'Full forward directed paths from StartNode' },
    { value: 'FullPaths', label: 'FullPaths', hint: 'All complete forward & parent-traversal paths' },
    { value: 'OnlyCycles', label: 'OnlyCycles', hint: 'Detect closed cycles returning to StartNode' },
    { value: 'AllPaths', label: 'AllPaths', hint: 'All forward, reverse, and intermediate prefix paths' }
  ];

  public ngOnInit(): void {
    this.loadProjects();
  }

  public loadProjects(): void {
    this.isLoadingProjects = true;
    this.errorMessage = '';
    this.analysisService.listProjects().subscribe({
      next: (res) => {
        this.projects = res.projects || [];
        this.isLoadingProjects = false;
        const compatible = this.projects.filter((p) => p.engineCompatible !== false);
        const preferred =
          compatible.find((p) => p.projectId === this.analysisService.activeProjectId) ||
          compatible[0] ||
          this.projects.find((p) => p.projectId === this.analysisService.activeProjectId) ||
          this.projects[0];
        if (!this.selectedProjectId && preferred) {
          this.selectedProjectId = preferred.projectId;
        }
        if (this.selectedProjectId) {
          this.onProjectChanged();
        }
      },
      error: (err) => {
        this.isLoadingProjects = false;
        this.errorMessage = `Could not reach AnalysisCloud Orchestrator: ${err?.error?.error || err.message}`;
      }
    });
  }

  public onProjectChanged(): void {
    if (!this.selectedProjectId) {
      this.selectedProjectVersions = [];
      this.selectedBaseVersion = null;
      this.projectMechanisms = [];
      this.selectedMechanismName = '';
      this.inspected = null;
      this.result = null;
      return;
    }
    this.analysisService.activeProjectId = this.selectedProjectId;
    this.selectedProjectVersions = [];
    this.selectedBaseVersion = null;
    this.projectMechanisms = [];
    this.selectedMechanismName = '';
    this.inspected = null;
    this.result = null;
    this.excludeSpecies = [];
    this.startNode = '';
    this.errorMessage = '';
    this.isLoadingMechanisms = true;

    this.analysisService.getProject(this.selectedProjectId).subscribe({
      next: (projRes) => {
        const proj = projRes.project;
        this.selectedProjectVersions = proj.versions || [];
        this.selectedBaseVersion = proj.latestVersion >= 0 ? proj.latestVersion : null;
        this.loadMechanismsForSelectedVersion();
      },
      error: () => {
        this.loadMechanismsForSelectedVersion();
      }
    });
  }

  public onVersionChanged(): void {
    this.loadMechanismsForSelectedVersion();
  }

  private loadMechanismsForSelectedVersion(): void {
    if (!this.selectedProjectId) return;
    this.projectMechanisms = [];
    this.selectedMechanismName = '';
    this.inspected = null;
    this.result = null;
    this.excludeSpecies = [];
    this.startNode = '';
    this.errorMessage = '';
    this.isLoadingMechanisms = true;

    const ver = this.selectedBaseVersion !== null ? this.selectedBaseVersion : undefined;
    this.analysisService.listProjectMechanisms(this.selectedProjectId, ver).subscribe({
      next: (res) => {
        this.projectMechanisms = res.mechanisms || [];
        this.isLoadingMechanisms = false;
        if (this.projectMechanisms.length > 0) {
          this.selectedMechanismName = this.projectMechanisms[0].name;
          this.onMechanismChanged();
        }
      },
      error: (err) => {
        this.isLoadingMechanisms = false;
        this.errorMessage = err?.error?.error || err.message || 'Could not list mechanisms in this project.';
      }
    });
  }

  public deleteSelectedProject(): void {
    const proj = this.projects.find((p) => p.projectId === this.selectedProjectId);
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
        this.onProjectChanged();
      },
      error: (err) => {
        this.isDeletingProject = false;
        this.errorMessage = err?.error?.error || err.message || 'Could not delete workspace.';
      }
    });
  }

  public onMechanismChanged(): void {
    if (!this.selectedProjectId || !this.selectedMechanismName) return;
    this.inspected = null;
    this.result = null;
    this.startNode = '';
    this.excludeSpecies = [];
    this.errorMessage = '';
    this.isInspecting = true;

    const ver = this.selectedBaseVersion !== null ? this.selectedBaseVersion : undefined;
    this.analysisService.inspectProjectMechanism(this.selectedProjectId, this.selectedMechanismName, ver).subscribe({
      next: (res) => {
        this.inspected = res;
        this.isInspecting = false;
        if (this.startType === 'Molecule' && res.molecules.length > 0) {
          this.startNode = res.molecules[0].name;
        } else if (this.startType === 'Reaction' && res.reactions.length > 0) {
          this.startNode = res.reactions[0].name;
        }
      },
      error: (err) => {
        this.isInspecting = false;
        this.errorMessage = err?.error?.error || err.message || 'Could not inspect mechanism species and reactions.';
      }
    });
  }

  public onStartTypeChanged(): void {
    this.startNodeFilter = '';
    if (!this.inspected) return;
    if (this.startType === 'Molecule') {
      this.startNode = this.inspected.molecules[0]?.name || '';
    } else {
      this.startNode = this.inspected.reactions[0]?.name || '';
    }
  }

  public get filteredStartMolecules(): Array<{ name: string; branchCount: number }> {
    const list = this.inspected?.molecules || [];
    const q = (this.startNodeFilter || '').trim().toLowerCase();
    if (!q) return list;
    return list.filter((m) => m.name.toLowerCase().includes(q));
  }

  public get filteredStartReactions(): Array<{ name: string; equation: string; reversible: boolean }> {
    const list = this.inspected?.reactions || [];
    const q = (this.startNodeFilter || '').trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (r) => r.name.toLowerCase().includes(q) || r.equation.toLowerCase().includes(q)
    );
  }

  public get predictedHighBranchSpecies(): Array<{ name: string; branchCount: number }> {
    if (!this.inspected || this.maxSpeciesBranch <= 0) return [];
    return this.inspected.molecules
      .filter((m) => m.branchCount > this.maxSpeciesBranch && !(this.startType === 'Molecule' && m.name === this.startNode))
      .sort((a, b) => b.branchCount - a.branchCount || a.name.localeCompare(b.name));
  }

  public get filteredExcludeCandidates(): Array<{ name: string; branchCount: number }> {
    const list = (this.inspected?.molecules || [])
      .slice()
      .sort((a, b) => b.branchCount - a.branchCount || a.name.localeCompare(b.name));
    const q = (this.excludeSearchQuery || '').trim().toLowerCase();
    if (!q) return list;
    return list.filter((m) => m.name.toLowerCase().includes(q));
  }

  public isExcluded(name: string): boolean {
    return this.excludeSpecies.includes(name);
  }

  public isPredictedHighBranch(name: string): boolean {
    return this.predictedHighBranchSpecies.some((m) => m.name === name);
  }

  public toggleExcludeSpecies(name: string): void {
    if (this.excludeSpecies.includes(name)) {
      this.excludeSpecies = this.excludeSpecies.filter((s) => s !== name);
    } else {
      this.excludeSpecies = [...this.excludeSpecies, name];
    }
  }

  public removeExcludeSpecies(name: string): void {
    this.excludeSpecies = this.excludeSpecies.filter((s) => s !== name);
  }

  public clearExcludeSpecies(): void {
    this.excludeSpecies = [];
  }

  public runFindPaths(): void {
    if (!this.selectedProjectId || !this.selectedMechanismName || !this.startNode.trim()) {
      this.errorMessage = 'Please select a project, mechanism, and start node.';
      return;
    }

    this.isRunning = true;
    this.errorMessage = '';
    this.result = null;

    this.analysisService
      .findMechanismPaths(this.selectedProjectId, {
        mechanismName: this.selectedMechanismName,
        startType: this.startType,
        startNode: this.startNode.trim(),
        pathType: this.pathType,
        maxIterations: Number(this.maxIterations),
        maxPaths: Number(this.maxPaths),
        maxSpeciesBranch: Number(this.maxSpeciesBranch),
        excludeSpecies: this.excludeSpecies,
        includeReverse: this.includeReverse,
        saveResults: this.saveResults,
        mode: this.saveResults ? 'Operate' : 'Experiment',
        baseVersion: this.selectedBaseVersion !== null ? this.selectedBaseVersion : undefined,
        dbScope: this.analysisService.getCurrentReadScope()
      })
      .subscribe({
        next: (res) => {
          this.isRunning = false;
          this.result = res;
          if (res.version) {
            this.analysisService.getProject(this.selectedProjectId).subscribe({
              next: (projRes) => {
                this.selectedProjectVersions = projRes.project.versions || [];
                this.selectedBaseVersion = projRes.project.latestVersion >= 0 ? projRes.project.latestVersion : null;
              }
            });
          }
        },
        error: (err) => {
          this.isRunning = false;
          this.errorMessage = err?.error?.error || err.message || 'Path search failed.';
        }
      });
  }

  public get filteredStraightPaths(): MechanismPathStep[][] {
    const list = this.result?.straightPaths || [];
    const q = (this.pathFilterQuery || '').trim().toLowerCase();
    if (!q) return list;
    return list.filter((steps) => steps.some((s) => s.name.toLowerCase().includes(q)));
  }

  public isPathEndingInExcluded(steps: MechanismPathStep[]): boolean {
    const excluded = this.result?.excludedSpecies || [];
    if (excluded.length === 0) return false;
    const terminal = this.getTerminalMolecule(steps);
    return Boolean(terminal && excluded.includes(terminal));
  }

  public get filteredNonExcludedStraightPaths(): MechanismPathStep[][] {
    return this.filteredStraightPaths.filter((steps) => !this.isPathEndingInExcluded(steps));
  }

  public get filteredExcludedStraightPaths(): MechanismPathStep[][] {
    return this.filteredStraightPaths.filter((steps) => this.isPathEndingInExcluded(steps));
  }

  public get filteredCycles(): MechanismPathStep[][] {
    const list = this.result?.cycles || [];
    const q = (this.pathFilterQuery || '').trim().toLowerCase();
    if (!q) return list;
    return list.filter((steps) => steps.some((s) => s.name.toLowerCase().includes(q)));
  }

  public getTerminalMolecule(steps: MechanismPathStep[]): string {
    for (let i = steps.length - 1; i >= 0; i--) {
      if (steps[i].type === 'molecule') return steps[i].name;
    }
    return '';
  }

  public copyList(items: string[]): void {
    if (!items || items.length === 0) return;
    navigator.clipboard?.writeText(items.join('\n')).catch(() => {});
  }

  public goToTransfer(): void {
    this.openTransfer.emit();
  }
}
