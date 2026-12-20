import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { MatToolbarModule } from '@angular/material/toolbar';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';

import { AuthService } from '../../../services/auth.service';
import {
  HexadecanePathway,
  HexadecaneShowcaseData,
  HexadecaneShowcaseService
} from './hexadecane-showcase.service';

@Component({
  selector: 'app-hexadecane-pathways-guide',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    MatToolbarModule,
    MatButtonModule,
    MatIconModule,
    MatTooltipModule,
    MatProgressSpinnerModule
  ],
  styleUrls: ['./hexadecane-guide.shared.scss'],
  styles: [`
    .pathway-card {
      background: #ffffff;
      border: 1px solid #cbd5e1;
      border-radius: 16px;
      padding: 20px 22px;
      margin-bottom: 18px;
      box-shadow: 0 3px 12px rgba(15, 23, 42, 0.04);
    }

    .pathway-header {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: flex-start;
      gap: 12px;
      margin-bottom: 10px;
    }

    .pathway-title-wrap {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 10px;

      .order-circle {
        width: 28px;
        height: 28px;
        border-radius: 50%;
        background: #0f172a;
        color: #ffffff;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        font-size: 0.82rem;
        font-weight: 800;
        flex-shrink: 0;
      }

      h2 {
        margin: 0;
        font-size: 1.18rem;
        font-weight: 800;
        color: #0f172a;
        font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      }
    }

    .pathway-metrics {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
      font-size: 0.78rem;
      color: #475569;

      span.metric-pill {
        background: #f1f5f9;
        border: 1px solid #e2e8f0;
        border-radius: 999px;
        padding: 3px 10px;
        font-weight: 600;
      }
    }

    .pathway-summary {
      margin: 0 0 12px;
      font-size: 0.92rem;
      line-height: 1.6;
      color: #334155;
    }

    .aux-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
      margin-bottom: 14px;
      font-size: 0.78rem;
      color: #475569;

      .aux-label {
        font-weight: 700;
        color: #1e293b;
        margin-right: 4px;
      }

      .aux-chip {
        background: #eff6ff;
        border: 1px solid #bfdbfe;
        color: #1e40af;
        border-radius: 999px;
        padding: 2px 9px;
        font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
        font-size: 0.74rem;
      }
    }

    .steps-list {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .step-box {
      border: 1px solid #e2e8f0;
      border-radius: 10px;
      background: #f8fafc;
      overflow: hidden;
    }

    .step-summary-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 9px 14px;
      cursor: pointer;
      user-select: none;
      transition: background 0.14s ease;

      &:hover {
        background: #eef2ff;
      }

      .step-left {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 10px;
      }

      .step-num-tag {
        background: #1d4ed8;
        color: #ffffff;
        font-size: 0.72rem;
        font-weight: 800;
        padding: 2px 8px;
        border-radius: 6px;
      }

      .step-title {
        font-weight: 700;
        font-size: 0.88rem;
        color: #0f172a;
      }

      .step-count {
        font-size: 0.78rem;
        color: #64748b;
      }

      .eye-btn {
        color: #1d4ed8;
      }
    }

    .step-body {
      background: #ffffff;
      border-top: 1px solid #e2e8f0;
      padding: 12px 14px;
    }

    .patterns-wrap {
      display: flex;
      flex-wrap: wrap;
      gap: 7px;
    }

    .pattern-chip-group {
      display: inline-flex;
      align-items: center;
      background: #f8fafc;
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      overflow: hidden;
      font-size: 0.77rem;

      .pat-link {
        padding: 4px 9px;
        text-decoration: none;
        color: #0f172a;
        font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
        display: inline-flex;
        align-items: center;
        gap: 5px;

        &:hover {
          background: #eff6ff;
          color: #1d4ed8;
        }

        .verified-dot {
          width: 7px;
          height: 7px;
          border-radius: 50%;
          background: #10b981;
          flex-shrink: 0;
        }
      }

      .pat-2d-btn {
        border: none;
        border-left: 1px solid #e2e8f0;
        background: #f1f5f9;
        color: #0f766e;
        padding: 4px 7px;
        cursor: pointer;
        display: inline-flex;
        align-items: center;

        &:hover {
          background: #ccfbf1;
        }

        mat-icon {
          font-size: 15px;
          width: 15px;
          height: 15px;
        }
      }
    }
  `],
  template: `
    <div class="hex-guide-shell">
      <mat-toolbar class="hex-toolbar">
        <a routerLink="/landing" class="brand-link">
          <mat-icon>science</mat-icon>
          <span>REACTCLOUD</span>
        </a>

        <nav class="series-nav" aria-label="Hexadecane V1 Showcase Navigation">
          <a mat-button routerLink="/guide/hexadecane-v1">1. Overview</a>
          <a mat-button routerLink="/guide/hexadecane-v1/pathways" class="active-tab">2. The 9 Pathways</a>
          <a mat-button routerLink="/guide/hexadecane-v1/reaction-classes">3. Tables 1&ndash;3 Rates</a>
          <a mat-button routerLink="/guide/hexadecane-v1/validation">4. Validation &amp; Refs</a>
        </nav>

        <span class="spacer"></span>

        <div class="toolbar-actions">
          <button mat-flat-button class="tour-launch-btn" type="button" (click)="launchGuidedTour()">
            <mat-icon>explore</mat-icon> Guided Tour
          </button>
          <a mat-stroked-button routerLink="/guide/hexadecane-v1" class="back-btn">
            <mat-icon>arrow_back</mat-icon> Overview
          </a>
        </div>
      </mat-toolbar>

      <main class="hex-content">
        <section class="hex-hero">
          <div class="hex-eyebrow">
            <mat-icon>account_tree</mat-icon>
            <span>StandardLowTemperatureHexadecaneV1 &bull; Step-by-Step Blueprint</span>
          </div>
          <h1>The 9 Automated Oxidation Pathways</h1>
          <p class="hex-lead">
            Inspect the exact step sequences, auxiliary radical pools, and 500 verified System Catalog reaction patterns
            comprising <code>StandardLowTemperatureHexadecaneV1</code>. Click the eye icon on any step to expand its
            reaction patterns, click a pattern name to inspect its Arrhenius rates, or click the
            <strong>2D icon</strong> to open it live in Ketcher inside the Guided Tour.
          </p>
        </section>

        @if (loading) {
          <div class="loading-state">
            <mat-spinner diameter="24"></mat-spinner>
            <span>Loading pathway definitions&hellip;</span>
          </div>
        } @else if (data) {
          <!-- Filter & Search Bar -->
          <div class="filter-bar">
            <div class="search-input-wrap">
              <mat-icon>search</mat-icon>
              <input
                type="text"
                [(ngModel)]="searchText"
                (ngModelChange)="applyFilters()"
                placeholder="Filter pathways or reaction pattern names (e.g., RO2-Isomerization, CyclicEther, Aldehyde)..."
              />
            </div>

            <div class="filter-chips">
              @for (reg of regimes; track reg) {
                <button
                  type="button"
                  class="filter-chip"
                  [class.active]="selectedRegime === reg"
                  (click)="selectRegime(reg)"
                >
                  {{ reg }}
                </button>
              }
            </div>

            <button mat-stroked-button type="button" (click)="toggleAllSteps(true)">
              <mat-icon>visibility</mat-icon> Expand All Steps
            </button>
            <button mat-stroked-button type="button" (click)="toggleAllSteps(false)">
              <mat-icon>visibility_off</mat-icon> Collapse All
            </button>
          </div>

          @for (pw of filteredPathways; track pw.name) {
            <article class="pathway-card">
              <div class="pathway-header">
                <div class="pathway-title-wrap">
                  <span class="order-circle">{{ pw.order }}</span>
                  <h2>{{ pw.name }}</h2>
                  <span class="regime-badge" [ngClass]="getRegimeClass(pw.regime)">{{ pw.regime }}</span>
                  <span class="status-pill status-exact">
                    <mat-icon>check_circle</mat-icon> Verified in System DB
                  </span>
                </div>

                <div class="pathway-metrics">
                  <span class="metric-pill">{{ pw.steps.length }} Steps</span>
                  <span class="metric-pill">{{ pw.uniquePatterns }} Unique Patterns</span>
                </div>
              </div>

              <p class="pathway-summary">{{ pw.summary }}</p>

              @if (pw.globalAuxMolecules.length > 0) {
                <div class="aux-row">
                  <span class="aux-label">Global Auxiliary Species:</span>
                  @for (mol of pw.globalAuxMolecules; track mol) {
                    <span class="aux-chip">{{ mol }}</span>
                  }
                </div>
              }

              <div class="steps-list">
                @for (step of pw.steps; track step.stepNumber) {
                  <div class="step-box">
                    <div class="step-summary-bar" (click)="toggleStep(pw.name, step.stepNumber)">
                      <div class="step-left">
                        <span class="step-num-tag">Step {{ step.stepNumber }}</span>
                        <span class="step-title">{{ step.name }}</span>
                        <span class="step-count">
                          {{ step.patterns.length }} reaction patterns
                          @if (step.auxMolecules.length > 0) {
                            &bull; {{ step.auxMolecules.length }} step auxiliaries
                          }
                        </span>
                      </div>

                      <button
                        mat-icon-button
                        type="button"
                        class="eye-btn"
                        [matTooltip]="isStepExpanded(pw.name, step.stepNumber) ? 'Hide patterns' : 'Show patterns'"
                        (click)="$event.stopPropagation(); toggleStep(pw.name, step.stepNumber)"
                      >
                        <mat-icon>{{ isStepExpanded(pw.name, step.stepNumber) ? 'visibility_off' : 'visibility' }}</mat-icon>
                      </button>
                    </div>

                    @if (isStepExpanded(pw.name, step.stepNumber)) {
                      <div class="step-body">
                        @if (step.auxMolecules.length > 0) {
                          <div class="aux-row">
                            <span class="aux-label">Step Auxiliary Radicals / Molecules:</span>
                            @for (mol of step.auxMolecules; track mol) {
                              <span class="aux-chip">{{ mol }}</span>
                            }
                          </div>
                        }

                        <div class="patterns-wrap">
                          @for (pat of step.patterns; track pat.name + '_' + $index) {
                            <span class="pattern-chip-group">
                              <a
                                class="pat-link"
                                [routerLink]="['/guide/hexadecane-v1/reaction-classes']"
                                [queryParams]="{ q: pat.name }"
                                matTooltip="Look up Arrhenius rate rules & table entry"
                              >
                                <span class="verified-dot" *ngIf="pat.foundInSystem"></span>
                                <span>{{ pat.name }}</span>
                              </a>
                              <button
                                type="button"
                                class="pat-2d-btn"
                                matTooltip="Inspect 2D Ketcher pattern in live Guided Tour"
                                (click)="inspectPatternInApp(pat.systemName || pat.name)"
                              >
                                <mat-icon>biotech</mat-icon>
                              </button>
                            </span>
                          }
                        </div>
                      </div>
                    }
                  </div>
                }
              </div>
            </article>
          }

          @if (filteredPathways.length === 0) {
            <div class="info-card">
              <h3>No matching pathways or patterns</h3>
              <p>Try clearing the filter text or switching the regime filter back to <strong>All</strong>.</p>
            </div>
          }
        }

        <div class="series-pager">
          <a mat-stroked-button routerLink="/guide/hexadecane-v1">
            <mat-icon>arrow_back</mat-icon> Prev: Overview
          </a>
          <a mat-raised-button color="primary" routerLink="/guide/hexadecane-v1/reaction-classes">
            Next: Tables 1&ndash;3 Reaction Classes <mat-icon>arrow_forward</mat-icon>
          </a>
        </div>
      </main>
    </div>
  `
})
export class HexadecanePathwaysGuideComponent implements OnInit {
  public data: HexadecaneShowcaseData | null = null;
  public loading = true;
  public searchText = '';
  public selectedRegime = 'All';
  public regimes: string[] = ['All'];
  public filteredPathways: HexadecanePathway[] = [];
  private expandedSteps = new Set<string>();

  constructor(
    private showcaseService: HexadecaneShowcaseService,
    private authService: AuthService,
    private router: Router
  ) {}

  public ngOnInit(): void {
    this.showcaseService.getData().subscribe({
      next: (payload) => {
        this.data = payload;
        const regSet = new Set<string>(payload.pathways.map(p => p.regime));
        this.regimes = ['All', ...Array.from(regSet)];
        // Default: expand Step 1 of BasicLowTemperatureV3 so visitors immediately see the eye-toggle pattern
        this.expandedSteps.add('BasicLowTemperatureV3::1');
        this.applyFilters();
        this.loading = false;
      },
      error: () => {
        this.loading = false;
      }
    });
  }

  public selectRegime(regime: string): void {
    this.selectedRegime = regime;
    this.applyFilters();
  }

  public applyFilters(): void {
    if (!this.data) {
      this.filteredPathways = [];
      return;
    }
    const q = this.searchText.trim().toLowerCase();
    this.filteredPathways = this.data.pathways.filter(pw => {
      if (this.selectedRegime !== 'All' && pw.regime !== this.selectedRegime) {
        return false;
      }
      if (!q) return true;
      if (pw.name.toLowerCase().includes(q) || pw.summary.toLowerCase().includes(q)) {
        return true;
      }
      return pw.steps.some(s =>
        s.name.toLowerCase().includes(q) ||
        s.patterns.some(p => p.name.toLowerCase().includes(q))
      );
    });
  }

  public toggleStep(pathwayName: string, stepNumber: number): void {
    const key = `${pathwayName}::${stepNumber}`;
    if (this.expandedSteps.has(key)) {
      this.expandedSteps.delete(key);
    } else {
      this.expandedSteps.add(key);
    }
  }

  public isStepExpanded(pathwayName: string, stepNumber: number): boolean {
    return this.expandedSteps.has(`${pathwayName}::${stepNumber}`);
  }

  public toggleAllSteps(expand: boolean): void {
    this.expandedSteps.clear();
    if (expand && this.data) {
      for (const pw of this.data.pathways) {
        for (const s of pw.steps) {
          this.expandedSteps.add(`${pw.name}::${s.stepNumber}`);
        }
      }
    }
  }

  public getRegimeClass(regime: string): string {
    const r = regime.toLowerCase();
    if (r.includes('high')) return 'regime-high';
    if (r.includes('core')) return 'regime-low-core';
    if (r.includes('side')) return 'regime-low-side';
    if (r.includes('cyclic')) return 'regime-cyclic';
    if (r.includes('oxygen')) return 'regime-oxy';
    if (r.includes('olefin')) return 'regime-olefin';
    return 'regime-default';
  }

  public launchGuidedTour(): void {
    if (this.authService.currentUser()) {
      this.router.navigate(['/dashboard'], { queryParams: { tour: 'hexadecane-v1', step: 1 } });
    } else {
      this.router.navigate(['/landing'], { queryParams: { tour: 'hexadecane-v1', step: 1 }, fragment: 'auth-card' });
    }
  }

  public inspectPatternInApp(patternName: string): void {
    const qp = { tour: 'hexadecane-v1', step: 2, pattern: patternName };
    if (this.authService.currentUser()) {
      this.router.navigate(['/dashboard'], { queryParams: qp });
    } else {
      this.router.navigate(['/landing'], { queryParams: qp, fragment: 'auth-card' });
    }
  }
}
