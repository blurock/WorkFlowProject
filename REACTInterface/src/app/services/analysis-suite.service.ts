import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { AuthService } from './auth.service';

export type AnalysisDbScope = 'combined' | 'personal' | 'system';

export type TransferObjectType =
  | 'mechanism_generated'
  | 'mechanism_catalog'
  | 'molecules'
  | 'substructures'
  | 'reactions'
  | 'reaction_patterns';

export interface AnalysisHealthResponse {
  ok: boolean;
  service: string;
  port: number;
  projectId: string;
  bucket: string;
  gdbm: boolean;
  engineBuildId: string;
}

export interface AnalysisDbRootSummary {
  dbRoot: string;
  count: number;
}

export interface AnalysisDbItem {
  key: string;
  docId: string;
  dbRoot: string;
  dataType: number;
  storage: 'inline' | 'gcs';
  sizeBytes: number;
  scope: 'personal' | 'system';
  engineBuildId: string | null;
  updatedAt: string | null;
}

export interface AnalysisSetupStep {
  stepId: string;
  name: string;
  mode: 'Initial' | 'Operate' | 'Change' | 'Experiment';
  saveVersion?: number;
  prgScript: string;
  files?: Record<string, string>;
}

export interface AnalysisTemplate {
  templateId: string;
  name: string;
  description: string;
  scope: 'system' | 'personal';
  ownerUid: string;
  saveRoot: string;
  saveVersion: number;
  gcsSavePath: string;
  sizeBytes: number;
  engineBuildId: string;
  engineCompatible: boolean;
  updatedAt: string;
}

export interface AnalysisProjectVersion {
  version: number;
  parentVersion: number | null;
  mode: 'Initial' | 'Operate' | 'Change' | 'Experiment';
  operationLabel: string;
  prgScript: string;
  inputFiles: string[];
  gcsSavePath: string;
  sizeBytes: number;
  engineBuildId: string;
  engineCompatible?: boolean;
  pinned: boolean;
  jobId: string | null;
  exitCode: number;
  durationMs: number;
  createdAt: string;
}

export interface AnalysisProject {
  projectId: string;
  userId: string;
  name: string;
  description: string;
  saveRoot: string;
  templateId: string | null;
  latestVersion: number;
  engineBuildId: string;
  engineCompatible?: boolean;
  dbScope: AnalysisDbScope;
  createdAt: string;
  updatedAt: string;
  versions?: AnalysisProjectVersion[];
}

export interface TransferPreviewRequest {
  objectType: TransferObjectType;
  rootName?: string;
  sdfText?: string;
  thmText?: string;
  mechText?: string;
  rxnText?: string;
  corrsText?: string;
  sdfGcsPath?: string;
  thmGcsPath?: string;
  mechGcsPath?: string;
  rxnGcsPath?: string;
  corrsGcsPath?: string;
  energyUnit?: 'kJ/mol' | 'cal/mol';
  literatureReference?: string;
  reactionsList?: unknown[];
  patternsList?: unknown[];
}

export interface TransferPreviewResponse {
  ok: boolean;
  objectType: TransferObjectType;
  rootName: string;
  prgScript: string;
  fileNames: string[];
  files?: Record<string, string>;
  report: Record<string, unknown> & { warnings?: string[] };
}

export interface AnalysisRunResponse {
  ok: boolean;
  jobId: string;
  exitCode: number;
  durationMs: number;
  version: AnalysisProjectVersion | null;
  stdout: string;
  stderr: string;
  error?: string;
}

export interface AnalysisTransferResponse extends AnalysisRunResponse {
  objectType: TransferObjectType;
  rootName: string;
  report: Record<string, unknown> & { warnings?: string[] };
}

export interface AnalysisSetupRunResponse {
  ok: boolean;
  jobId: string;
  durationMs: number;
  steps: Array<{
    stepId: string;
    name: string;
    mode: string;
    inputVersion: number;
    outputVersion: number | null;
    exitCode: number;
    durationMs: number;
    saveProduced: boolean;
  }>;
  template: AnalysisTemplate | null;
  logTail: string;
  error?: string;
}

export interface ProjectMechanismSummary {
  name: string;
  moleculeCount: number;
  reactionCount: number;
}

export interface MechanismInspectResponse {
  ok: boolean;
  projectId: string;
  version: number;
  mechanism: string;
  totalMolecules: number;
  totalReactions: number;
  molecules: Array<{ name: string; branchCount: number; carbonCount?: number; chemkinName?: string }>;
  reactions: Array<{ name: string; equation: string; reversible: boolean }>;
  error?: string;
}

export type MechanismPathSearchType = 'ForwardPaths' | 'FullPaths' | 'OnlyCycles' | 'AllPaths';

export interface MechanismPathStep {
  type: 'molecule' | 'reaction';
  name: string;
}

export interface MechanismPathsRequest {
  mechanismName: string;
  startType: 'Molecule' | 'Reaction';
  startNode: string;
  pathType: MechanismPathSearchType;
  maxIterations: number;
  maxPaths: number;
  maxSpeciesBranch: number;
  excludeSpecies: string[];
  includeReverse: boolean;
  saveResults?: boolean;
  mode?: 'Operate' | 'Change' | 'Experiment';
  baseVersion?: number;
  dbScope?: AnalysisDbScope;
}

export interface MechanismPathsResponse {
  ok: boolean;
  jobId: string;
  exitCode: number;
  durationMs: number;
  version: AnalysisProjectVersion | null;
  summary: {
    mechanism: string;
    startType: string;
    startNode: string;
    pathType: string;
    includeReverse: boolean;
    maxIterations: number;
    maxPaths: number;
    maxSpeciesBranch: number;
    totalMolecules: number;
    totalReactions: number;
    graphMoleculeNodes: number;
    graphReactionNodes: number;
    graphEdges: number;
    highBranchSpeciesCount: number;
    excludedSpeciesCount: number;
    straightPathCount: number;
    cycleCount: number;
    endOfPathMoleculeCount: number;
    filteredEndOfPathMoleculeCount: number;
    truncated: boolean;
  };
  highBranchSpecies: Array<{ name: string; branchCount: number }>;
  excludedSpecies: string[];
  endOfPathMolecules: Array<{ name: string; status: 'terminal' | 'excluded' | 'depth-limit' }>;
  filteredEndOfPathMolecules: string[];
  straightPaths: MechanismPathStep[][];
  cycles: MechanismPathStep[][];
  stdout: string;
  stderr: string;
  error?: string;
}

@Injectable({
  providedIn: 'root'
})
export class AnalysisSuiteService {
  private http = inject(HttpClient);
  private authService = inject(AuthService);

  private readonly baseUrl = (environment as { analysisApiBaseUrl?: string }).analysisApiBaseUrl ?? 'http://localhost:8086';

  /** Tracks a project ID when navigating from Transfer -> Workspace */
  public activeProjectId: string | null = null;

  public getCurrentReadScope(): AnalysisDbScope {
    const view = this.authService.activeViewScope();
    if (view === 'personal') return 'personal';
    if (view === 'system') return 'system';
    return 'combined';
  }

  public getCurrentWriteScope(): 'personal' | 'system' {
    return this.authService.isAdmin() && this.authService.activeWriteScope() === 'system'
      ? 'system'
      : 'personal';
  }

  private getHeaders(scope?: AnalysisDbScope): HttpHeaders {
    const token = this.authService.getToken() || '';
    const resolvedScope = scope || this.getCurrentReadScope();
    return new HttpHeaders({
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'X-Analysis-Db-Scope': resolvedScope
    });
  }

  public checkHealth(): Observable<AnalysisHealthResponse> {
    return this.http.get<AnalysisHealthResponse>(`${this.baseUrl}/api/analysis/health`);
  }

  // ---------------------------------------------------------------------------
  // Firebase Analysis Databases (/api/analysis-db)
  // ---------------------------------------------------------------------------
  public getDbRoots(scope?: AnalysisDbScope): Observable<{ ok: boolean; scope: AnalysisDbScope; roots: AnalysisDbRootSummary[] }> {
    const sc = scope || this.getCurrentReadScope();
    return this.http.get<{ ok: boolean; scope: AnalysisDbScope; roots: AnalysisDbRootSummary[] }>(
      `${this.baseUrl}/api/analysis-db/roots`,
      { headers: this.getHeaders(sc), params: new HttpParams().set('scope', sc) }
    );
  }

  public listDbItems(dbRoot: string, scope?: AnalysisDbScope): Observable<{ ok: boolean; dbRoot: string; scope: AnalysisDbScope; count: number; items: AnalysisDbItem[] }> {
    const sc = scope || this.getCurrentReadScope();
    return this.http.get<{ ok: boolean; dbRoot: string; scope: AnalysisDbScope; count: number; items: AnalysisDbItem[] }>(
      `${this.baseUrl}/api/analysis-db/${encodeURIComponent(dbRoot)}`,
      { headers: this.getHeaders(sc), params: new HttpParams().set('scope', sc) }
    );
  }

  public deleteDbItem(dbRoot: string, key: string, scope: 'personal' | 'system'): Observable<{ ok: boolean; deleted: boolean }> {
    return this.http.delete<{ ok: boolean; deleted: boolean }>(
      `${this.baseUrl}/api/analysis-db/${encodeURIComponent(dbRoot)}/${encodeURIComponent(key)}`,
      { headers: this.getHeaders(scope), params: new HttpParams().set('scope', scope) }
    );
  }

  // ---------------------------------------------------------------------------
  // Setup Pipeline & Base Templates (/api/analysis/setup, /templates)
  // ---------------------------------------------------------------------------
  public getDefaultSetupSteps(): Observable<{ ok: boolean; steps: AnalysisSetupStep[] }> {
    return this.http.get<{ ok: boolean; steps: AnalysisSetupStep[] }>(
      `${this.baseUrl}/api/analysis/setup/default-steps`,
      { headers: this.getHeaders() }
    );
  }

  public runSetupPipeline(payload: {
    publishScope: 'personal' | 'system';
    dbScope?: AnalysisDbScope;
    saveRoot: string;
    templateId: string;
    templateName: string;
    description?: string;
    publishTemplate?: boolean;
    steps: AnalysisSetupStep[];
  }): Observable<AnalysisSetupRunResponse> {
    return this.http.post<AnalysisSetupRunResponse>(
      `${this.baseUrl}/api/analysis/setup/run`,
      payload,
      { headers: this.getHeaders(payload.dbScope || payload.publishScope) }
    );
  }

  public listTemplates(): Observable<{ ok: boolean; templates: AnalysisTemplate[] }> {
    return this.http.get<{ ok: boolean; templates: AnalysisTemplate[] }>(
      `${this.baseUrl}/api/analysis/templates`,
      { headers: this.getHeaders() }
    );
  }

  public deleteTemplate(
    templateId: string,
    scope: 'personal' | 'system'
  ): Observable<{ ok: boolean; templateId: string; scope: string; deleted: boolean }> {
    return this.http.delete<{ ok: boolean; templateId: string; scope: string; deleted: boolean }>(
      `${this.baseUrl}/api/analysis/templates/${encodeURIComponent(templateId)}`,
      { headers: this.getHeaders(scope), params: new HttpParams().set('scope', scope) }
    );
  }

  // ---------------------------------------------------------------------------
  // Analysis Projects & .prg Execution (/api/analysis/projects)
  // ---------------------------------------------------------------------------
  public listProjects(): Observable<{ ok: boolean; projects: AnalysisProject[] }> {
    return this.http.get<{ ok: boolean; projects: AnalysisProject[] }>(
      `${this.baseUrl}/api/analysis/projects`,
      { headers: this.getHeaders() }
    );
  }

  public createProject(payload: {
    name: string;
    description?: string;
    templateId?: string | null;
    templateScope?: 'system' | 'personal' | null;
    saveRoot?: string;
    dbScope?: AnalysisDbScope;
  }): Observable<{ ok: boolean; project: AnalysisProject }> {
    return this.http.post<{ ok: boolean; project: AnalysisProject }>(
      `${this.baseUrl}/api/analysis/projects`,
      payload,
      { headers: this.getHeaders() }
    );
  }

  public getProject(projectId: string): Observable<{ ok: boolean; project: AnalysisProject }> {
    return this.http.get<{ ok: boolean; project: AnalysisProject }>(
      `${this.baseUrl}/api/analysis/projects/${encodeURIComponent(projectId)}`,
      { headers: this.getHeaders() }
    );
  }

  public deleteProject(
    projectId: string
  ): Observable<{ ok: boolean; projectId: string; name: string; deletedVersionsCount: number; deletedGcsCount: number }> {
    return this.http.delete<{
      ok: boolean;
      projectId: string;
      name: string;
      deletedVersionsCount: number;
      deletedGcsCount: number;
    }>(`${this.baseUrl}/api/analysis/projects/${encodeURIComponent(projectId)}`, {
      headers: this.getHeaders()
    });
  }

  public rollbackProjectToVersion(
    projectId: string,
    version: number
  ): Observable<{ ok: boolean; projectId: string; activeVersion: number; deletedVersions: number[] }> {
    return this.http.post<{ ok: boolean; projectId: string; activeVersion: number; deletedVersions: number[] }>(
      `${this.baseUrl}/api/analysis/projects/${encodeURIComponent(projectId)}/rollback`,
      { version },
      { headers: this.getHeaders() }
    );
  }

  public runProjectPrg(
    projectId: string,
    payload: {
      mode: 'Initial' | 'Operate' | 'Change' | 'Experiment';
      baseVersion?: number;
      operationLabel?: string;
      prgScript: string;
      files?: Record<string, string>;
      dbScope?: AnalysisDbScope;
    }
  ): Observable<AnalysisRunResponse> {
    return this.http.post<AnalysisRunResponse>(
      `${this.baseUrl}/api/analysis/projects/${encodeURIComponent(projectId)}/run`,
      payload,
      { headers: this.getHeaders(payload.dbScope) }
    );
  }

  public pinVersion(projectId: string, version: number, pinned: boolean): Observable<{ ok: boolean; version: AnalysisProjectVersion }> {
    return this.http.post<{ ok: boolean; version: AnalysisProjectVersion }>(
      `${this.baseUrl}/api/analysis/projects/${encodeURIComponent(projectId)}/versions/${version}/pin`,
      { pinned },
      { headers: this.getHeaders() }
    );
  }

  public pruneStates(projectId: string): Observable<{ ok: boolean; prunedVersions: number[]; keptVersions: number[] }> {
    return this.http.post<{ ok: boolean; prunedVersions: number[]; keptVersions: number[] }>(
      `${this.baseUrl}/api/analysis/projects/${encodeURIComponent(projectId)}/prune-states`,
      {},
      { headers: this.getHeaders() }
    );
  }

  // ---------------------------------------------------------------------------
  // Transfer to AnalysisSuite (/api/analysis/transfer/*)
  // ---------------------------------------------------------------------------
  public previewTransfer(payload: TransferPreviewRequest): Observable<TransferPreviewResponse> {
    return this.http.post<TransferPreviewResponse>(
      `${this.baseUrl}/api/analysis/transfer/preview`,
      payload,
      { headers: this.getHeaders() }
    );
  }

  public executeTransfer(
    projectId: string,
    payload: TransferPreviewRequest & {
      mode?: 'Operate' | 'Change' | 'Experiment';
      baseVersion?: number;
      dbScope?: AnalysisDbScope;
      prgScriptOverride?: string;
    }
  ): Observable<AnalysisTransferResponse> {
    return this.http.post<AnalysisTransferResponse>(
      `${this.baseUrl}/api/analysis/projects/${encodeURIComponent(projectId)}/transfer-react`,
      payload,
      { headers: this.getHeaders(payload.dbScope) }
    );
  }

  // ---------------------------------------------------------------------------
  // Mechanism Graph Path & Cycle Analysis (Bipartite FindMechanismPaths)
  // ---------------------------------------------------------------------------
  public listProjectMechanisms(
    projectId: string,
    version?: number
  ): Observable<{ ok: boolean; projectId: string; version: number; mechanisms: ProjectMechanismSummary[]; error?: string }> {
    let params = new HttpParams();
    if (version !== undefined) params = params.set('version', String(version));
    return this.http.get<{ ok: boolean; projectId: string; version: number; mechanisms: ProjectMechanismSummary[]; error?: string }>(
      `${this.baseUrl}/api/analysis/projects/${encodeURIComponent(projectId)}/mechanisms`,
      { headers: this.getHeaders(), params }
    );
  }

  public inspectProjectMechanism(
    projectId: string,
    mechName: string,
    version?: number
  ): Observable<MechanismInspectResponse> {
    let params = new HttpParams();
    if (version !== undefined) params = params.set('version', String(version));
    return this.http.get<MechanismInspectResponse>(
      `${this.baseUrl}/api/analysis/projects/${encodeURIComponent(projectId)}/mechanisms/${encodeURIComponent(mechName)}/inspect`,
      { headers: this.getHeaders(), params }
    );
  }

  public findMechanismPaths(
    projectId: string,
    payload: MechanismPathsRequest
  ): Observable<MechanismPathsResponse> {
    return this.http.post<MechanismPathsResponse>(
      `${this.baseUrl}/api/analysis/projects/${encodeURIComponent(projectId)}/mechanism-paths`,
      payload,
      { headers: this.getHeaders(payload.dbScope) }
    );
  }
}
