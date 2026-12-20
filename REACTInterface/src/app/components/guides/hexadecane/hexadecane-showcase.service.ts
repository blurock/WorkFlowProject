import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, shareReplay } from 'rxjs';

export interface HexadecaneRateTriplet {
  A: string;
  n: string;
  Ea: string;
}

export interface HexadecanePatternRef {
  name: string;
  systemName: string | null;
  systemId: number | null;
  foundInSystem: boolean;
  matchType: 'exact' | 'normalized' | 'missing';
}

export interface HexadecanePathwayStep {
  stepNumber: number;
  name: string;
  auxMolecules: string[];
  patterns: HexadecanePatternRef[];
}

export interface HexadecanePathway {
  order: number;
  name: string;
  baseName: string;
  foundInSystem: boolean;
  regime: string;
  summary: string;
  description: string;
  globalAuxMolecules: string[];
  steps: HexadecanePathwayStep[];
  totalPatterns: number;
  uniquePatterns: number;
}

export interface HexadecaneTableRow {
  table: 1 | 2 | 3;
  regime: string;
  classNum: number | null;
  classTitle: string;
  paperName: string;
  systemName: string | null;
  systemId: number | null;
  matchStatus: 'exact' | 'alias' | 'missing';
  inPathwaySet: boolean;
  usedInPathways: string[];
  paperRates: {
    forward: HexadecaneRateTriplet;
    reverse: HexadecaneRateTriplet;
  };
  dbRates: {
    forward: HexadecaneRateTriplet | null;
    reverse: HexadecaneRateTriplet | null;
  } | null;
}

export interface HexadecaneExtraPattern {
  name: string;
  foundInSystem: boolean;
  systemId: number | null;
  usedInPathways: string[];
}

export interface HexadecaneShowcaseData {
  generatedAt: string;
  sourceProject: string;
  pathSet: {
    name: string;
    title: string;
    description: string;
    pathwayCount: number;
    foundPathwayCount: number;
  };
  paper: {
    title: string;
    authors: string;
    journal: string;
    volume: string;
    pages: string;
    year: number;
    doi: string;
    doiUrl: string;
    generatedSpecies: number;
    generatedReactions: number;
    westbrookSpecies: number;
    westbrookReactions: number;
    seedRange: string;
    baseMechanism: string;
  };
  systemCatalogStats: {
    molecules: number;
    substructures: number;
    reactionPatterns: number;
    thermodynamics: number;
    bensonTables?: number;
    pathways: number;
    pathSets: number;
  };
  paritySummary: {
    paperTablePatternsTotal: number;
    paperExactMatches: number;
    paperAliasMatches: number;
    paperVerifiedTotal: number;
    paperMissingTotal: number;
    pathwayUniquePatternsTotal: number;
    pathwayMissingPatternsTotal: number;
    extraPathwayPatternsCount: number;
  };
  pathways: HexadecanePathway[];
  reactionClassTables: HexadecaneTableRow[];
  extraPathwayPatterns: HexadecaneExtraPattern[];
}

@Injectable({
  providedIn: 'root'
})
export class HexadecaneShowcaseService {
  private cache$: Observable<HexadecaneShowcaseData> | null = null;

  constructor(private http: HttpClient) {}

  public getData(): Observable<HexadecaneShowcaseData> {
    if (!this.cache$) {
      this.cache$ = this.http
        .get<HexadecaneShowcaseData>('/docs/hexadecane-v1.json')
        .pipe(shareReplay(1));
    }
    return this.cache$;
  }
}
