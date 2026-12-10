import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { AuthService } from './auth.service';

export type AnalysisDbScope = 'combined' | 'personal' | 'system';

export type TransferObjectType =
  | 'mechanism_generated'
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
  workspaceOnly?: boolean;
  engineBuildId: string;
}

export interface NativeClassPreset {
  id: string;
  label: string;
  category: string;
  relPath: string;
  prgPath: string;
  description: string;
  exists: boolean;
}

export interface NativeBundledDataset {
  category: 'mol_sets' | 'rxn_sets' | string;
  name: string;
  label: string;
  relDir: string;
  fileCount: number;
  files: string[];
  hasPrg: boolean;
  hasSdf: boolean;
  hasInp: boolean;
  hasRxn: boolean;
}

export interface NativeBundlePayload {
  category: string;
  name: string;
  relDir: string;
  prgFileName: string | null;
  prgScript: string;
  files: Record<string, string>;
  fileNames: string[];
  skipped: string[];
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

  // ---------------------------------------------------------------------------
  // Native AnalysisSuite File Import (Class Presets, Bundled Sets & .prg Builder)
  // ---------------------------------------------------------------------------
  public getNativeImportCatalog(): Observable<{
    ok: boolean;
    reactionBase: string;
    classPresets: NativeClassPreset[];
    bundledDatasets: NativeBundledDataset[];
  }> {
    return this.http.get<any>(`${this.baseUrl}/api/analysis/native-import/catalog`, {
      headers: this.getHeaders()
    });
  }

  public loadNativeBundledDataset(
    category: string,
    name: string
  ): Observable<{ ok: boolean; bundle: NativeBundlePayload }> {
    const params = new HttpParams().set('category', category).set('name', name);
    return this.http.get<{ ok: boolean; bundle: NativeBundlePayload }>(
      `${this.baseUrl}/api/analysis/native-import/bundle`,
      { headers: this.getHeaders(), params }
    );
  }

  public buildNativeImportPrg(payload: {
    importMode: 'instance_inp' | 'mol_bundle' | 'rxn_file' | 'custom_prg';
    classFilePath?: string;
    molType?: 'Molecule' | 'Substructure';
    rxnType?: 'Reaction' | 'Patterns';
    rxnMolType?: 'Molecule' | 'SubStructure';
    includeMoveIt?: boolean;
    fileNames: string[];
    customPrg?: string;
  }): Observable<{ ok: boolean; prgScript: string }> {
    return this.http.post<{ ok: boolean; prgScript: string }>(
      `${this.baseUrl}/api/analysis/native-import/build-prg`,
      payload,
      { headers: this.getHeaders() }
    );
  }
}
