import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { Observable, of, map, switchMap, tap, catchError, from } from 'rxjs';
import { CommandTemplatesRegistry } from '../templates/command-templates.registry';
import { AuthService } from './auth.service';
import { environment } from '../../environments/environment';

export interface CatalogItem {
  id: string;
  name: string;
  rawLine: string;
  scope?: 'system' | 'personal';
  overridesSystem?: boolean;
}

export interface CatalogTask {
  id: string;
  title: string;
  inpFile: string;
  description: string;
  icon: string;
}

export interface ApiRunInputResponse {
  inputFile: string;
  root: string;
  exitCode: number;
  output: string;
  error?: string;
  elapsedMs?: number;
}

export interface ApiRunCommandsResponse {
  root: string;
  exitCode: number;
  output: string;
  jobId?: string;
  status?: string;
  error?: string;
  elapsedMs?: number;
}

export interface MechanismStorageFile {
  filename: string;
  label: string;
  fileType: 'mech' | 'sdf' | 'thm' | 'corrs' | 'log' | 'lsr' | 'zip' | string;
  sizeBytes: number;
  downloadUrl: string;
  gcsPath?: string;
  content?: string;
  isLoading?: boolean;
}

export interface StoredMechanismDocument {
  mechName: string;
  mechanismType: 'submechanism' | 'combined';
  source: 'submechanism_from_path' | 'combine_submechanisms';
  targetMolecule: string;
  pathwayName?: string;
  supplement?: string;
  submechanisms?: string[];
  storageDirectory: string;
  gcsPrefix: string;
  files: MechanismStorageFile[];
  reactionCount: number;
  moleculeCount: number;
  jobId?: string;
  hasDbRecord?: boolean;
  scope?: 'system' | 'personal';
  overridesSystem?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface DbSummaryItem {
  ID: number;
  Name: string;
  docId?: string;
  scope?: 'system' | 'personal';
  isSystem?: boolean;
  isPersonal?: boolean;
  overridesSystem?: boolean;
}

export interface ExportForTransferResponse {
  ok: boolean;
  objectType: string;
  rootName: string;
  mechName?: string;
  mechGcsPath?: string;
  sdfGcsPath?: string;
  thmGcsPath?: string;
  corrsGcsPath?: string;
  sdfText?: string;
  thmText?: string;
  corrsText?: string;
  mechText?: string;
  rxnText?: string;
  reactionsList?: unknown[];
  patternsList?: unknown[];
  resolvedCount: number;
  thermoResolvedCount?: number;
  substructureCount?: number;
  missingNames: string[];
  warnings: string[];
  error?: string;
}

export interface ApiRunSubmechanismResponse {
  molecule: string;
  rootName: string;
  mechName: string;
  exitCode: number;
  signal?: string | null;
  output: string;
  combinedOutput?: string;
  executionLog?: string;
  error?: string;
  storageDirectory?: string;
  gcsPrefix?: string;
  files?: MechanismStorageFile[];
  missingReactionPatterns?: string[];
}

export interface ApiRunCombineSubmechanismResponse {
  rootName: string;
  mechName: string;
  count: number;
  exitCode: number;
  signal?: string | null;
  output: string;
  combinedOutput?: string;
  executionLog?: string;
  error?: string;
  storageDirectory?: string;
  gcsPrefix?: string;
  files?: MechanismStorageFile[];
  missingReactionPatterns?: string[];
}

export interface DependencyItem {
  type: string;
  name: string;
  id: number;
  role: string;
}

export interface DependencyCheckResponse {
  success: boolean;
  hasDependencies: boolean;
  count: number;
  targetName: string;
  targetId: number;
  dependencies: DependencyItem[];
}

export interface DeleteRecordResponse {
  success: boolean;
  deletedKey: string;
  deletedId: number;
  dbName: string;
  classificationUpdated: string[];
  classificationPruned: string[];
}

@Injectable({
  providedIn: 'root'
})
export class ReactCloudApiService {
  private readonly baseUrl = environment.apiBaseUrl ?? 'http://localhost:8085';

  public readonly CATALOG_TASKS: CatalogTask[] = [
    {
      id: 'molecules',
      title: 'Molecules List',
      inpFile: 'PrintMoleculeList.inp',
      description: 'Retrieve catalog of molecules from REACT database',
      icon: 'science'
    },
    {
      id: 'rxn-patterns',
      title: 'Reaction Patterns',
      inpFile: 'PrintRxnPatternsList.inp',
      description: 'Retrieve catalog of reaction patterns and kinetics templates',
      icon: 'schema'
    },
    {
      id: 'substructures',
      title: 'Sub-Structures',
      inpFile: 'PrintSubStructures.inp',
      description: 'Retrieve catalog of chemical sub-structures',
      icon: 'grain'
    },
    {
      id: 'benson-groups',
      title: 'Benson Groups',
      inpFile: 'PrintBensonList.inp',
      description: 'Retrieve catalog of Benson thermodynamic group contributions',
      icon: 'thermostat'
    },
    {
      id: 'mechanisms',
      title: 'Mechanisms List',
      inpFile: 'PrintMechanismList.inp',
      description: 'Retrieve catalog of reaction mechanisms from REACT database',
      icon: 'account_tree'
    }
  ];

  private authService = inject(AuthService);

  constructor(private http: HttpClient) {}

  /**
   * Request GCS V4 Signed Upload URL for direct frontend client file streaming obeying taxonomy path:
   * gs://<BUCKET>/users/<UID>/data/<category>/<subcategory>/<filename>
   */
  public getSignedUploadUrl(filename: string, targetDir?: string, contentType?: string): Observable<{
    success: boolean;
    uploadUrl: string;
    gcsPath: string;
    relativePath: string;
    category: string;
    subcategory: string;
    categoryPath: string;
    filename: string;
    fallback?: boolean;
    error?: string;
  }> {
    const payload = { filename, targetDir, contentType };
    return this.http.post<any>(`${this.baseUrl}/api/upload/get-signed-url`, payload);
  }

  /**
   * Modern Zero-POST Direct Cloud Storage Upload
   * Streams file or raw text content directly to Google Cloud Storage using pre-signed V4 PUT URL.
   * If direct GCS upload is unavailable (offline / mock / credentials), transparently falls back
   * to /api/upload-data-files.
   */
  public uploadFileToStorage(
    fileOrPayload: File | { filename: string; content: string },
    targetDir: string = '.'
  ): Observable<{
    success: boolean;
    gcsPath: string;
    relativePath: string;
    category?: string;
    subcategory?: string;
    filename: string;
    fallbackUsed?: boolean;
  }> {
    const isFile = fileOrPayload instanceof File;
    const filename = isFile ? fileOrPayload.name : fileOrPayload.filename;
    const contentType = isFile ? (fileOrPayload.type || 'text/plain') : 'text/plain;charset=utf-8';
    const body: any = isFile ? fileOrPayload : new Blob([fileOrPayload.content], { type: contentType });

    return this.getSignedUploadUrl(filename, targetDir, contentType).pipe(
      switchMap(res => {
        if (!res || !res.success || !res.uploadUrl || res.fallback) {
          throw new Error(res?.error || 'Direct GCS upload not supported by backend');
        }
        return this.http.put(res.uploadUrl, body, {
          headers: { 'Content-Type': contentType }
        }).pipe(
          map(() => ({
            success: true,
            gcsPath: res.gcsPath,
            relativePath: res.relativePath,
            category: res.category,
            subcategory: res.subcategory,
            filename: filename,
            fallbackUsed: false
          }))
        );
      }),
      catchError(err => {
        console.warn(`[ReactCloudApi] Direct GCS upload failed or unavailable (${err.message}). Falling back to /api/upload-data-files.`);
        if (isFile) {
          return from(fileOrPayload.text()).pipe(
            switchMap(text => {
              return this.uploadUserDataFiles(targetDir, [{ filename, content: text }]);
            }),
            map(uploadRes => {
              const fileInfo = uploadRes.files?.[0];
              return {
                success: true,
                gcsPath: fileInfo?.gcsPath || '',
                relativePath: fileInfo?.relativePath || filename,
                category: fileInfo?.category,
                subcategory: fileInfo?.subcategory,
                filename: filename,
                fallbackUsed: true
              };
            })
          );
        } else {
          return this.uploadUserDataFiles(targetDir, [fileOrPayload]).pipe(
            map(uploadRes => {
              const fileInfo = uploadRes.files?.[0];
              return {
                success: true,
                gcsPath: fileInfo?.gcsPath || '',
                relativePath: fileInfo?.relativePath || filename,
                category: fileInfo?.category,
                subcategory: fileInfo?.subcategory,
                filename: filename,
                fallbackUsed: true
              };
            })
          );
        }
      })
    );
  }

  /**
   * Direct Client-to-GCS File Upload via Signed Upload URL
   */
  public uploadFileDirectToGcs(file: File, targetDir?: string): Observable<{ gcsPath: string; relativePath: string; category: string; subcategory: string }> {
    return this.uploadFileToStorage(file, targetDir).pipe(
      map(res => ({
        gcsPath: res.gcsPath,
        relativePath: res.relativePath,
        category: res.category || '',
        subcategory: res.subcategory || ''
      }))
    );
  }

  /**
   * Legacy file-based template execution (/api/run-input)
   */
  public runInputTask(inpFile: string, rootName: string = 'job1'): Observable<CatalogItem[]> {
    const payload = {
      inputFile: inpFile,
      root: rootName,
      dataScope: this.authService.activeDataScope()
    };

    return this.http.post<ApiRunInputResponse>(`${this.baseUrl}/api/run-input`, payload).pipe(
      map(response => {
        if (response.output) {
          return this.parseCatalogOutput(response.output);
        }
        return [];
      })
    );
  }

  /**
   * Upload dataset files to user data directory in Cloud Storage (/api/upload-data-files)
   */
  public uploadUserDataFiles(targetDir: string, files: { filename: string; content: string }[]): Observable<{ success: boolean; targetDir: string; files: any[] }> {
    const payload = { targetDir, files };
    return this.http.post<{ success: boolean; targetDir: string; files: any[] }>(`${this.baseUrl}/api/upload-data-files`, payload);
  }


  /**
   * Run input file task with custom replacements map
   */
  public runInputTaskWithReplacements(inpFile: string, rootName: string, replacements: { [key: string]: string }): Observable<ApiRunInputResponse> {
    const payload = {
      inputFile: inpFile,
      root: rootName,
      replacements: replacements
    };
    return this.http.post<ApiRunInputResponse>(`${this.baseUrl}/api/run-input`, payload);
  }

  /**
   * New Option A Stateless Memory-Piped execution (/api/run-commands)
   */
  public runCommands(commands: string[], rootName: string = 'job1', targetItem?: string, taskId?: string, fileUrl?: string, fileName?: string): Observable<ApiRunCommandsResponse> {
    const payload: any = {
      commands: commands,
      root: rootName,
      dataScope: this.authService.activeDataScope()
    };
    if (targetItem) {
      payload.targetItem = targetItem;
    }
    if (taskId) {
      payload.taskId = taskId;
    }
    if (fileUrl) {
      payload.fileUrl = fileUrl;
    }
    if (fileName) {
      payload.fileName = fileName;
    }

    console.log(`[ReactCloudApi][runCommands] POST /api/run-commands with payload:`, {
      root: rootName,
      targetItem,
      taskId,
      commandCount: commands.length,
      firstCommands: commands.slice(0, 5)
    });

    return this.http.post<ApiRunCommandsResponse>(`${this.baseUrl}/api/run-commands`, payload).pipe(
      tap(res => {
        console.log(`[ReactCloudApi][runCommands] Response received: status=${res?.status}, jobId=${res?.jobId}, outputLength=${res?.output?.length}`);
      })
    );
  }

  /**
   * Resolve GCS URI (gs://...) or HTTPS URL and cache locally in user session disk
   */
  public resolveFileLink(fileUrl: string, fileName?: string): Observable<{ success: boolean; file: any }> {
    return this.http.post<{ success: boolean; file: any }>(`${this.baseUrl}/api/resolve-file-link`, { fileUrl, fileName });
  }

  /**
   * Run catalog task using Angular CommandTemplatesRegistry (Stateless memory-piped)
   */
  public runCatalogTaskWithRegistry(taskId: string, rootName: string = 'job1'): Observable<CatalogItem[]> {
    const commands = CommandTemplatesRegistry.getCatalogCommands(taskId);
    return this.runCommands(commands, rootName, undefined, taskId).pipe(
      map(response => {
        if (response.output) {
          return this.parseCatalogOutput(response.output);
        }
        return [];
      })
    );
  }

  /**
   * Run generic task using CommandTemplatesRegistry (Stateless memory-piped)
   */
  public runTaskWithRegistry(taskId: string, rootName: string = 'job1', fileUrl?: string, fileName?: string): Observable<ApiRunCommandsResponse> {
    const commands = CommandTemplatesRegistry.getTaskCommands(taskId, rootName);
    return this.runCommands(commands, rootName, undefined, taskId, fileUrl, fileName);
  }



  /**
   * Save LSR submechanism chain definition file (/api/save-lsr)
   */
  public saveLsrFile(rootName: string, content: string, category: string = 'submechanisms'): Observable<{ success: boolean; rootName: string; path: string; bytesWritten?: number }> {
    const payload = {
      rootName: rootName,
      content: content,
      category: category
    };
    return this.http.post<{ success: boolean; rootName: string; path: string; bytesWritten?: number }>(`${this.baseUrl}/api/save-lsr`, payload);
  }

  /**
   * Run submechanism from path task (/api/run-submechanism)
   */
  public runSubmechanismFromPath(
    molecule: string,
    rootName: string,
    supplement: string = '',
    runRoot: string = 'read',
    mechName?: string,
    lsrContent?: string,
    preferDisk?: boolean,
    category?: string,
    tempSessionId?: string
  ): Observable<ApiRunSubmechanismResponse> {
    const payload: any = {
      molecule: molecule,
      supplement: supplement,
      rootName: rootName,
      runRoot: runRoot
    };
    if (mechName) {
      payload.mechName = mechName;
    }
    if (lsrContent) {
      payload.lsrContent = lsrContent;
    }
    if (preferDisk !== undefined) {
      payload.preferDisk = preferDisk;
    }
    if (category) {
      payload.category = category;
    }
    if (tempSessionId) {
      payload.tempSessionId = tempSessionId;
    }
    const headers = tempSessionId ? new HttpHeaders({ 'X-React-Temp-Session': tempSessionId }) : undefined;
    return this.http.post<ApiRunSubmechanismResponse>(
      `${this.baseUrl}/api/run-submechanism`,
      payload,
      headers ? { headers } : undefined
    );
  }

  /**
   * Run combine submechanisms task (/api/run-combine-submechanisms)
   */
  public runCombineSubmechanisms(rootName: string, mechName: string, submechanisms: string[]): Observable<ApiRunCombineSubmechanismResponse> {
    const payload = {
      rootName: rootName,
      mechName: mechName,
      submechanisms: submechanisms
    };
    return this.http.post<ApiRunCombineSubmechanismResponse>(`${this.baseUrl}/api/run-combine-submechanisms`, payload);
  }

  /**
   * Fetch available submechanism path root names (.lsr files in data/mechs/submechanisms)
   */
  public getSubmechanismPaths(): Observable<string[]> {
    return this.http.get<string[]>(`${this.baseUrl}/api/submechanisms`);
  }

  /**
   * Get list of stored production mechanisms from Firestore, optionally filtered by type ('submechanism' | 'combined') or molecule
   */
  public getStoredMechanisms(type?: string, targetMolecule?: string, forceRefresh: boolean = false): Observable<StoredMechanismDocument[]> {
    let params = new HttpParams();
    if (type) params = params.set('type', type);
    if (targetMolecule) params = params.set('targetMolecule', targetMolecule);
    if (forceRefresh) params = params.set('forceRefresh', 'true');
    return this.http.get<any>(`${this.baseUrl}/api/mechanisms/list`, { params }).pipe(
      map(res => {
        if (Array.isArray(res)) return res;
        if (res && Array.isArray(res.mechanisms)) return res.mechanisms;
        return [];
      })
    );
  }

  /**
   * Get detailed stored mechanism metadata
   */
  public getStoredMechanismDetails(mechName: string): Observable<StoredMechanismDocument> {
    const params = new HttpParams().set('name', mechName);
    return this.http.get<any>(`${this.baseUrl}/api/mechanisms/details`, { params }).pipe(
      map(res => (res && res.mechanism ? res.mechanism : res) as StoredMechanismDocument)
    );
  }

  /**
   * Delete stored mechanism document and its GCS artifacts
   */
  public deleteStoredMechanism(mechName: string): Observable<any> {
    const params = new HttpParams().set('name', mechName);
    return this.http.delete<any>(`${this.baseUrl}/api/mechanisms`, { params });
  }

  /**
   * Parameterized lookup: fetch item detail output using CommandTemplatesRegistry (Stateless memory-piped)
   */
  public fetchItemDetails(taskId: string, itemName: string, rootName: string = 'job1'): Observable<string> {
    const commands = CommandTemplatesRegistry.getItemDetailCommands(taskId, itemName);
    console.log(`[ReactCloudApi][fetchItemDetails] Commands for taskId='${taskId}', itemName='${itemName}' (${commands.length} commands):`, commands);
    return this.runCommands(commands, rootName, itemName, taskId).pipe(
      map(response => {
        const out = response.output || 'No output returned.';
        console.log(`[ReactCloudApi][fetchItemDetails] Output for '${taskId}/${itemName}' (length=${out.length}, preview=${out.substring(0, 150).replace(/\n/g, ' ')})`);
        return out;
      })
    );
  }

  /**
   * Parses output stdout by isolating lines containing ': -->' or ':-->'
   */
  public parseCatalogOutput(output: string): CatalogItem[] {
    if (!output) return [];

    const lines = output.split(/\r?\n/);
    const matchingIndices: number[] = [];

    lines.forEach((line, index) => {
      if (line.includes(': -->') || line.includes(':-->')) {
        matchingIndices.push(index);
      }
    });

    if (matchingIndices.length === 0) {
      return [];
    }

    const firstIndex = matchingIndices[0];
    const lastIndex = matchingIndices[matchingIndices.length - 1];

    const catalogItems: CatalogItem[] = [];

    for (let i = firstIndex; i <= lastIndex; i++) {
      const line = lines[i];
      if (!line.includes(': -->') && !line.includes(':-->')) {
        continue;
      }

      // Format 1: " 24018: -->KetoHydroPeroxideDecompToAldRadical-CRRRH<--"
      const format1Match = line.match(/^\s*(\d+):\s*-->(.*)<--\s*$/);
      if (format1Match) {
        catalogItems.push({
          id: format1Match[1].trim(),
          name: format1Match[2].trim(),
          rawLine: line
        });
        continue;
      }

      // Format 2: ": -->          0: TableA.1"
      const format2Match = line.match(/: -->\s*(\d+):\s*(.+)$/);
      if (format2Match) {
        catalogItems.push({
          id: format2Match[1].trim(),
          name: format2Match[2].trim(),
          rawLine: line
        });
        continue;
      }

      // General Fallback
      const colonIndex = line.indexOf(':');
      const arrowStartIndex = line.indexOf('-->');
      const arrowEndIndex = line.indexOf('<--');

      if (arrowEndIndex !== -1 && colonIndex !== -1 && arrowStartIndex !== -1) {
        const id = line.substring(0, colonIndex).trim();
        const name = line.substring(arrowStartIndex + 3, arrowEndIndex).trim();
        catalogItems.push({ id, name, rawLine: line });
      } else if (arrowStartIndex !== -1) {
        const rest = line.substring(arrowStartIndex + 3).trim();
        const parts = rest.split(':');
        if (parts.length >= 2) {
          catalogItems.push({ id: parts[0].trim(), name: parts.slice(1).join(':').trim(), rawLine: line });
        } else {
          catalogItems.push({ id: `${i}`, name: rest, rawLine: line });
        }
      }
    }

    return catalogItems;
  }

  /**
   * Searches Reaction Patterns in Firestore matching reactive center encodings.
   */
  public searchRxnPatternsByCenter(params: {
    uid?: string;
    reactionCenterKey?: string;
    reactionBrokenBonds?: string | string[];
    reactionFormedBonds?: string | string[];
  }): Observable<{ success: boolean; count: number; records: any[] }> {
    return this.http.post<{ success: boolean; count: number; records: any[] }>(
      `${this.baseUrl}/api/db/searchRxnPatternsByCenter`,
      params
    );
  }

  /**
   * Check dependencies for a catalog object before deletion or for general inspection.
   */
  public checkDatabaseDependencies(dbName: string, key: string, keyId?: number): Observable<DependencyCheckResponse> {
    return this.http.post<DependencyCheckResponse>(`${this.baseUrl}/api/db/dependencies`, {
      dbName,
      key,
      keyId
    });
  }

  /**
   * Safely deletes a database record and updates/prunes its entry in the classification tree.
   */
  public deleteDatabaseRecord(dbName: string, key: string, keyId?: number): Observable<DeleteRecordResponse> {
    return this.http.post<DeleteRecordResponse>(`${this.baseUrl}/api/db/deleteRecord`, {
      dbName,
      key,
      keyId
    });
  }

  /**
   * Stores or updates a database record in Firestore via orchestrator API.
   */
  public storeDatabaseRecord(dbName: string, key: string, data: any, keyId?: number): Observable<{ status: string; path?: string }> {
    return this.http.post<{ status: string; path?: string }>(`${this.baseUrl}/api/db/store`, {
      dbName,
      key,
      keyId: keyId || (data?.ID || data?.keyId || 0),
      jsonStr: typeof data === 'string' ? data : JSON.stringify(data)
    });
  }

  /**
   * Fetches a database record from Firestore via orchestrator API.
   */
  public fetchDatabaseRecord(dbName: string, key: string | number, type: 'string' | 'int' = 'string'): Observable<{ found: boolean; data?: any }> {
    const isNum = type === 'int' || (typeof key === 'number') || (!isNaN(Number(key)) && Number.isInteger(Number(key)));
    return this.http.post<{ found: boolean; data?: any }>(`${this.baseUrl}/api/db/fetch`, {
      dbName,
      type: isNum ? 'int' : 'string',
      key: isNum ? Number(key) : String(key)
    });
  }

  /**
   * Fast batch check whether molecule names exist in Personal + System (+ optional tempSessionId).
   */
  public checkNamesExist(
    names: string[],
    dbName: string = 'Molecules',
    tempSessionId?: string
  ): Observable<{
    ok: boolean;
    dbName: string;
    existing: string[];
    missing: string[];
    tempMatches: string[];
    details: Record<string, { exists: boolean; scope: string | null; isTemp: boolean; id: number | null; matchedName?: string }>;
  }> {
    return this.http.post<any>(`${this.baseUrl}/api/db/checkNamesExist`, {
      dbName,
      names,
      tempSessionId
    });
  }

  /**
   * Batch-stages 1..N uncataloged molecules into an isolated personal temporary session.
   */
  public stageTempMolecules(payload: {
    tempSessionId: string;
    source?: string;
    label?: string;
    forceRestage?: boolean;
    molecules: Array<{ name: string; displayAlias?: string; stepIndex?: number; sdfContent: string }>;
  }): Observable<{
    ok: boolean;
    tempSessionId: string;
    stagedCount: number;
    skippedCount: number;
    stagedNames: string[];
    molecules: Array<{
      id: number;
      name: string;
      displayAlias: string;
      stepIndex: number;
      sdfContent: string;
      updatedAt: string | null;
      tempSessionId: string;
    }>;
    exitCode: number;
    error?: string;
  }> {
    return this.http.post<any>(`${this.baseUrl}/api/temp-molecules/stage`, payload);
  }

  /**
   * Lists staged molecules currently stored in a temporary session.
   */
  public listTempSessionMolecules(tempSessionId: string): Observable<{ ok: boolean; sessionId: string; exists: boolean; molecules: any[] }> {
    return this.http.get<any>(`${this.baseUrl}/api/temp-molecules/session/${encodeURIComponent(tempSessionId)}`);
  }

  /**
   * Deletes an entire temporary molecule session (or only molecules from step >= fromStep).
   */
  public deleteTempSession(tempSessionId: string, fromStep?: number): Observable<{ ok: boolean; deletedCount?: number; deletedMolecules?: number }> {
    const query = fromStep !== undefined && fromStep !== null ? `?fromStep=${encodeURIComponent(String(fromStep))}` : '';
    return this.http.delete<any>(`${this.baseUrl}/api/temp-molecules/session/${encodeURIComponent(tempSessionId)}${query}`);
  }

  /**
   * Best-effort keepalive cleanup used during window:beforeunload (tab close / refresh).
   */
  public deleteTempSessionKeepalive(tempSessionId: string, idToken?: string | null): void {
    if (!tempSessionId) return;
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (idToken) {
        headers['Authorization'] = `Bearer ${idToken}`;
      }
      fetch(`${this.baseUrl}/api/temp-molecules/session/${encodeURIComponent(tempSessionId)}/delete`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ tempSessionId }),
        keepalive: true
      }).catch(() => {});
    } catch (_) {}
  }

  /**
   * Deletes a single temporary molecule from a session and prunes its SearchKey.
   */
  public deleteSingleTempMolecule(tempSessionId: string, moleculeName: string): Observable<{ ok: boolean; deletedCount: number; remainingCount: number }> {
    return this.http.delete<any>(
      `${this.baseUrl}/api/temp-molecules/session/${encodeURIComponent(tempSessionId)}/${encodeURIComponent(moleculeName)}`
    );
  }

  /**
   * Promotes a temporary molecule into the permanent Personal (or System) Molecules catalog.
   */
  public promoteTempMolecule(payload: {
    tempSessionId?: string;
    tempName?: string;
    permanentName: string;
    sdfContent?: string;
    targetScope?: 'personal' | 'system';
  }): Observable<{ ok: boolean; permanentName: string; scope: string; removedTempName?: string | null; error?: string }> {
    return this.http.post<any>(`${this.baseUrl}/api/temp-molecules/promote`, payload);
  }

  /**
   * Lists active/expired temporary sessions (all users for Admin, or caller's own sessions).
   */
  public listAdminTempSessions(allUsers: boolean = true): Observable<{
    ok: boolean;
    count: number;
    expiredCount: number;
    sessions: Array<{
      sessionId: string;
      personalUid: string;
      source: string;
      label: string;
      moleculeCount: number;
      createdAt: string | null;
      lastUsedAt: string | null;
      expiresAtIso: string | null;
      isExpired: boolean;
    }>;
  }> {
    return this.http.get<any>(`${this.baseUrl}/api/admin/temp-sessions?allUsers=${allUsers ? 'true' : 'false'}`);
  }

  /**
   * Triggers the unified broken-session housekeeping sweep (Admin only).
   */
  public runHousekeepingSweep(forceAllTemp: boolean = false, reason: string = 'manual'): Observable<any> {
    return this.http.post<any>(`${this.baseUrl}/api/admin/housekeeping/sweep`, {
      forceAllTemp,
      reason
    });
  }

  /**
   * In-memory cache for downloaded ASCII artifact contents (URL -> text)
   */
  private asciiContentCache: Map<string, string> = new Map();

  /**
   * Clear in-memory ASCII content cache (all entries, or matching a specific URL / path pattern)
   */
  public clearAsciiCache(urlPattern?: string): void {
    if (!urlPattern) {
      this.asciiContentCache.clear();
      return;
    }
    for (const key of this.asciiContentCache.keys()) {
      if (key.includes(urlPattern)) {
        this.asciiContentCache.delete(key);
      }
    }
  }

  /**
   * Fetch ASCII file content from Cloud Storage via download URL with in-memory caching.
   * If forceRefresh is true, the cache is bypassed and re-populated.
   */
  public fetchAsciiFileContent(downloadUrl: string, forceRefresh: boolean = false): Observable<string> {
    if (!downloadUrl) return of('');
    if (!forceRefresh && this.asciiContentCache.has(downloadUrl)) {
      return of(this.asciiContentCache.get(downloadUrl)!);
    }
    return this.http.get(downloadUrl, { responseType: 'text' }).pipe(
      tap(content => {
        if (content) {
          this.asciiContentCache.set(downloadUrl, content);
        }
      }),
      catchError(err => {
        console.warn(`[ReactCloudApi] Failed to fetch ASCII content from ${downloadUrl}:`, err);
        return of(`[Error loading artifact content: ${err?.message || 'Download failed'}]`);
      })
    );
  }

  /**
   * Download any text or binary file (e.g. .zip, .mech, .sdf, execution.log) from Cloud Storage
   * or an authenticated REACTCLOUD proxy URL (/api/logs/content?gcsPath=...).
   * Uses HttpClient with responseType 'blob' so AuthInterceptor attaches the Firebase Bearer token.
   */
  public downloadFileFromUrl(downloadUrl: string, filename?: string): Observable<void> {
    if (!downloadUrl) {
      return of(undefined);
    }

    const triggerAnchor = (href: string, name: string, openInNewTab = false) => {
      const a = document.createElement('a');
      a.href = href;
      a.download = name;
      if (openInNewTab) {
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
      }
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    };

    const inferredName = filename || (() => {
      try {
        const parsed = new URL(downloadUrl, window.location.origin);
        const gcsPath = parsed.searchParams.get('gcsPath');
        if (gcsPath) {
          const parts = gcsPath.split('/');
          return parts[parts.length - 1] || 'download';
        }
        const pathParts = parsed.pathname.split('/');
        return pathParts[pathParts.length - 1] || 'download';
      } catch {
        return 'download';
      }
    })();

    // Direct external GCS signed URLs already carry a signature query param and must not include Bearer headers
    if (/^https:\/\/storage\.googleapis\.com\//i.test(downloadUrl)) {
      triggerAnchor(downloadUrl, inferredName, true);
      return of(undefined);
    }

    const sep = downloadUrl.includes('?') ? '&' : '?';
    const requestUrl = downloadUrl.includes('download=') ? downloadUrl : `${downloadUrl}${sep}download=1`;

    return this.http.get(requestUrl, { responseType: 'blob' }).pipe(
      map((blob: Blob) => {
        const objectUrl = URL.createObjectURL(blob);
        triggerAnchor(objectUrl, inferredName, false);
        setTimeout(() => URL.revokeObjectURL(objectUrl), 15000);
      })
    );
  }

  /**
   * Parse console/execution log for missing reaction patterns:
   * e.g. ERROR: Reaction Pattern Not Found: 'OlefinToAldehydeDecomp-(hh)(rh)'
   */
  public extractMissingReactionPatterns(logText: string): string[] {
    if (!logText) return [];
    const missing = new Set<string>();
    const regex = /ERROR:\s*Reaction\s+Pattern\s+Not\s+Found:\s*['"]?([^'"\r\n]+)['"]?/gi;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(logText)) !== null) {
      if (match[1] && match[1].trim()) {
        missing.add(match[1].trim());
      }
    }
    return Array.from(missing);
  }

  public validateMoleculeBundle(payload: {
    mode: 'single_sdf' | 'three_files';
    rootName: string;
    sdfContent: string;
    namesLstContent?: string;
    thmContent?: string;
  }): Observable<any> {
    return this.http.post<any>(
      `${this.baseUrl}/api/molecules/validate-bundle`,
      payload
    );
  }

  public storeMoleculeBundle(payload: {
    mode: 'single_sdf' | 'three_files';
    rootName: string;
    sdfContent: string;
    namesLstContent?: string;
    thmContent?: string;
  }): Observable<any> {
    return this.http.post<any>(
      `${this.baseUrl}/api/molecules/store-bundle`,
      payload
    );
  }

  /**
   * Lists database records (ID, Name, scope) for a given REACTCLOUD database collection
   * (e.g., 'Molecules', 'Substructures', 'ReactionPatterns', 'Reactions').
   */
  public listDbSummary(dbName: string, forceRefresh: boolean = false): Observable<{ count: number; items: DbSummaryItem[] }> {
    return this.http.post<{ count: number; items: DbSummaryItem[] }>(
      `${this.baseUrl}/api/db/listSummary`,
      { dbName, fields: ['ID', 'Name'], forceRefresh }
    ).pipe(
      map((res: any) => ({
        count: res?.count ?? (Array.isArray(res?.items) ? res.items.length : (Array.isArray(res?.records) ? res.records.length : 0)),
        items: (res?.items || res?.records || []) as DbSummaryItem[]
      }))
    );
  }

  /**
   * Exports selected REACTCLOUD database objects (single or multiple) into ready-to-translate
   * payloads for AnalysisSuite ("Transfer to AnalysisSuite").
   */
  public exportDbForTransfer(payload: {
    objectType: string;
    names?: string[];
    mechName?: string;
    rootName?: string;
  }): Observable<ExportForTransferResponse> {
    return this.http.post<ExportForTransferResponse>(
      `${this.baseUrl}/api/db/export-for-transfer`,
      payload
    );
  }
}

