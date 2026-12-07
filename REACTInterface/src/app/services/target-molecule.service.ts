import { Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ChemStructureParserService } from './chem-structure-parser.service';
import { ExistenceCheckService } from './existence-check.service';
import { ReactCloudApiService } from './react-cloud-api.service';
import { CommandTemplatesRegistry } from '../templates/command-templates.registry';

export interface TargetMoleculeCheckResult {
  effectiveName: string;
  requestedName: string;
  isExisting: boolean;
  matchedDbName?: string;
  sdfContent: string;
  rawLog: string;
  isTemporary?: boolean;
}

export interface StagedTempMolecule {
  id: number;
  name: string;
  displayAlias: string;
  stepIndex: number;
  sdfContent: string;
  updatedAt: string | null;
  tempSessionId: string;
}

export const TEMP_MOLECULE_NAME_REGEX = /^(_?tmp(_.*)?|_?temp(_.*)?|temporary|target_molecule)$/i;

@Injectable({
  providedIn: 'root'
})
export class TargetMoleculeService {
  public pendingMolfileForEditor: string | null = null;
  public pendingStructureNameForEditor: string | null = null;
  public pendingStructureTypeForEditor: 'Molecule' | 'Substructure' = 'Molecule';

  constructor(
    private chemParser: ChemStructureParserService,
    private existenceCheckService: ExistenceCheckService,
    private reactCloudApi: ReactCloudApiService
  ) { }

  /**
   * Translates drawn molfile to canonical REACT SDF and checks database existence.
   * If molecule exists, returns existing database name.
   * If molecule does not exist, returns requested name (defaults to 'Temporary').
   */
  public async checkTargetMolecule(
    molfile: string,
    requestedName: string = 'Temporary'
  ): Promise<TargetMoleculeCheckResult> {
    const cleanName = (requestedName || 'Temporary').trim() || 'Temporary';

    if (!molfile || !molfile.trim()) {
      throw new Error('No molecule structure provided in canvas.');
    }

    // 1. Translate Ketcher molfile to canonical REACT SDF format
    const translatedSdf = this.chemParser.translateKetcherToSdf(molfile, cleanName, 'Molecule');
    if (!translatedSdf) {
      throw new Error('Failed to parse and translate Ketcher molfile. Please verify drawing.');
    }

    // 2. Prepare upload payload for existence check
    const filesToUpload = [
      { filename: `${cleanName}.sdf`, content: translatedSdf }
    ];

    // 3. Execute existence check
    const result = await this.existenceCheckService.checkDatabaseExistence(
      'molecule',
      'sdf',
      cleanName,
      `${cleanName}_out`,
      filesToUpload
    );

    let isExisting = false;
    let matchedDbName: string | undefined = undefined;

    if (result.items && result.items.length > 0) {
      for (const item of result.items) {
        if (item.inDatabase || (item.exactMatch && item.exactMatch !== 'NONE' && item.exactMatch !== 'NOT_FOUND')) {
          const candidate = (item.exactMatch || item.dbId || '').trim();
          if (candidate && !TEMP_MOLECULE_NAME_REGEX.test(candidate) && !/^\d+$/.test(candidate)) {
            isExisting = true;
            matchedDbName = candidate;
            break;
          }
        }
      }
    }

    const effectiveName = isExisting && matchedDbName ? matchedDbName : cleanName;

    return {
      effectiveName,
      requestedName: cleanName,
      isExisting,
      matchedDbName,
      sdfContent: translatedSdf,
      rawLog: result.rawOutput || result.executionLogText || '',
      isTemporary: !isExisting
    };
  }

  /**
   * Registers/stores the target molecule into the REACT database under the given name.
   */
  public async storeTargetMolecule(
    moleculeName: string,
    sdfContent: string
  ): Promise<{ success: boolean; output: string; effectiveName: string; error?: string }> {
    const rawName = (moleculeName || '').trim();
    const isTemp = !rawName || rawName.toLowerCase() === 'temporary' || rawName.toLowerCase() === 'target_molecule';
    const cleanName = isTemp ? `Temp_${Date.now()}` : rawName;
    const sdfFilename = `${cleanName}.sdf`;

    // Ensure the canonical REACT SDF 3-line header matches cleanName:
    //   Line 1 (index 0): numeric ID (parsed via ConvertStringToInteger in molread.c)
    //   Line 2 (index 1): program/type (e.g. "  -REACTCLOUD-  Molecule")
    //   Line 3 (index 2): molecule Name (parsed via IsolateNextWord in molread.c)
    let adjustedSdf = sdfContent;
    if (adjustedSdf && adjustedSdf.trim()) {
      const lines = adjustedSdf.split(/\r?\n/);
      if (lines.length >= 3) {
        if (!/^\s*\d+\s*$/.test(lines[0])) {
          lines[0] = '1';
        }
        lines[2] = cleanName;
        adjustedSdf = lines.join('\n');
      }
    }

    // Ensure .sdf is available via Cloud Storage
    let fileUrl: string | undefined = undefined;
    try {
      const uploadRes = await firstValueFrom(
        this.reactCloudApi.uploadFileToStorage({ filename: sdfFilename, content: adjustedSdf }, '')
      );
      if (uploadRes?.gcsPath) fileUrl = uploadRes.gcsPath;
    } catch (e) {
      await firstValueFrom(
        this.reactCloudApi.uploadUserDataFiles('', [
          { filename: sdfFilename, content: adjustedSdf }
        ])
      );
    }

    const storeCommands = CommandTemplatesRegistry.storeMoleculesInDatabase(cleanName, `${cleanName}_out`);
    const res = await firstValueFrom(this.reactCloudApi.runCommands(storeCommands, cleanName, undefined, undefined, fileUrl, sdfFilename));

    const isSuccess = (res?.exitCode ?? 0) === 0;
    return {
      success: isSuccess,
      output: res?.output || '',
      effectiveName: cleanName,
      error: isSuccess ? undefined : (res?.error || 'Database store command exited with non-zero exit code')
    };
  }

  /**
   * Deletes a molecule from the database and prunes its classification key.
   */
  public async deleteTargetMolecule(moleculeName: string): Promise<boolean> {
    if (!moleculeName || !moleculeName.trim()) return false;
    try {
      const res = await firstValueFrom(this.reactCloudApi.deleteDatabaseRecord('Molecules', moleculeName.trim()));
      return res?.success ?? true;
    } catch (err) {
      console.warn(`[TargetMoleculeService] Error deleting target molecule '${moleculeName}':`, err);
      return false;
    }
  }

  /**
   * Promotes an ephemeral/scratch target molecule to a permanent named catalog molecule.
   * Stores the structure under newCleanName, and removes the old ephemeral record if different.
   */
  public async promoteTargetMolecule(
    ephemeralName: string,
    newCleanName: string,
    sdfContent: string
  ): Promise<{ success: boolean; error?: string }> {
    const targetName = (newCleanName || '').trim();
    if (!targetName) {
      return { success: false, error: 'Target catalog molecule name cannot be empty.' };
    }

    const storeRes = await this.storeTargetMolecule(targetName, sdfContent);
    if (!storeRes.success) {
      return { success: false, error: storeRes.error || 'Failed to store molecule under new name.' };
    }

    // Clean up old ephemeral record if different
    if (ephemeralName && ephemeralName !== targetName) {
      await this.deleteTargetMolecule(ephemeralName);
    }

    return { success: true };
  }

  // ---------------------------------------------------------------------------
  // Session-Scoped Temporary Molecule Management (Zero-Pollution Overlay)
  // ---------------------------------------------------------------------------

  public createTempSessionId(prefix: string = 'pw'): string {
    const cleanPrefix = (prefix || 'pw').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 16) || 'pw';
    return `${cleanPrefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  }

  /**
   * Builds a clear, step-scoped temporary name for Mechanism Pathway intermediates:
   *   Tmp_<PathwayShort>_S<stepNumber>_<rawMolName>
   * Example: Tmp_OlefinDecomp_S1_PP2
   */
  public buildPathwayTempName(pathwayName: string, stepNumber: number, rawMolName: string): string {
    const cleanMol = (rawMolName || 'Mol').trim().replace(/\s+/g, '-').replace(/[^A-Za-z0-9_-]/g, '');
    if (/^tmp_/i.test(cleanMol)) {
      return cleanMol.slice(0, 64);
    }
    const cleanPath = (pathwayName || 'Pathway')
      .trim()
      .replace(/\s+/g, '-')
      .replace(/[^A-Za-z0-9_-]/g, '')
      .slice(0, 28) || 'Pathway';
    return `Tmp_${cleanPath}_S${Math.max(1, stepNumber)}_${cleanMol}`.slice(0, 64);
  }

  /**
   * Builds a clean temporary name for drawn Test Reaction Pattern target molecules:
   *   Tmp_<alias> (or Tmp_Target if blank/default)
   */
  public buildPatternTestTempName(userAlias?: string): string {
    const raw = (userAlias || '').trim();
    if (!raw || TEMP_MOLECULE_NAME_REGEX.test(raw)) {
      return 'Tmp_Target';
    }
    const clean = raw.replace(/\s+/g, '-').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32);
    if (!clean) return 'Tmp_Target';
    return /^tmp_/i.test(clean) ? clean : `Tmp_${clean}`;
  }

  public isTemporaryName(name: string): boolean {
    return TEMP_MOLECULE_NAME_REGEX.test((name || '').trim());
  }

  public async checkNamesExist(names: string[], tempSessionId?: string) {
    return firstValueFrom(this.reactCloudApi.checkNamesExist(names, 'Molecules', tempSessionId));
  }

  public async stageTempMolecules(payload: {
    tempSessionId: string;
    source?: string;
    label?: string;
    forceRestage?: boolean;
    molecules: Array<{ name: string; displayAlias?: string; stepIndex?: number; sdfContent: string }>;
  }): Promise<{ ok: boolean; stagedCount: number; skippedCount: number; stagedNames: string[]; molecules: StagedTempMolecule[]; error?: string }> {
    return firstValueFrom(this.reactCloudApi.stageTempMolecules(payload));
  }

  public async clearTempSession(tempSessionId: string): Promise<void> {
    if (!tempSessionId) return;
    try {
      await firstValueFrom(this.reactCloudApi.deleteTempSession(tempSessionId));
    } catch (err) {
      console.warn(`[TargetMoleculeService] Failed to clear temp session '${tempSessionId}':`, err);
    }
  }

  public async clearTempFromStep(tempSessionId: string, fromStepIndex: number): Promise<void> {
    if (!tempSessionId) return;
    try {
      await firstValueFrom(this.reactCloudApi.deleteTempSession(tempSessionId, fromStepIndex));
    } catch (err) {
      console.warn(`[TargetMoleculeService] Failed to clear temp session '${tempSessionId}' from step ${fromStepIndex}:`, err);
    }
  }

  public async deleteSingleTempMolecule(tempSessionId: string, moleculeName: string): Promise<boolean> {
    if (!tempSessionId || !moleculeName) return false;
    try {
      const res = await firstValueFrom(this.reactCloudApi.deleteSingleTempMolecule(tempSessionId, moleculeName));
      return Boolean(res?.ok);
    } catch (err) {
      console.warn(`[TargetMoleculeService] Failed to delete temp molecule '${moleculeName}':`, err);
      return false;
    }
  }

  public async promoteFromTempSession(payload: {
    tempSessionId?: string;
    tempName?: string;
    permanentName: string;
    sdfContent?: string;
    targetScope?: 'personal' | 'system';
  }): Promise<{ ok: boolean; permanentName: string; scope: string; error?: string }> {
    return firstValueFrom(this.reactCloudApi.promoteTempMolecule(payload));
  }
}
