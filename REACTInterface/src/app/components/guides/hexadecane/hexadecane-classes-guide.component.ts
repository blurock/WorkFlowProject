import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MatToolbarModule } from '@angular/material/toolbar';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';

import { AuthService } from '../../../services/auth.service';
import {
  HexadecaneExtraPattern,
  HexadecaneShowcaseData,
  HexadecaneShowcaseService,
  HexadecaneTableRow
} from './hexadecane-showcase.service';

@Component({
  selector: 'app-hexadecane-classes-guide',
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
    .table-meta-note {
      font-size: 0.82rem;
      color: #475569;
      margin: -4px 0 14px;
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: center;
      gap: 10px;
    }

    .pathway-chip {
      display: inline-block;
      background: #f1f5f9;
      border: 1px solid #cbd5e1;
      color: #334155;
      border-radius: 6px;
      padding: 1px 7px;
      font-size: 0.72rem;
      margin: 1px 3px 1px 0;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    }

    .alias-sub {
      display: block;
      margin-top: 3px;
      font-size: 0.74rem;
      color: #64748b;

      code {
        font-size: 0.72rem;
      }
    }

    .inspect-2d-mini {
      border: 1px solid #99f6e4;
      background: #f0fdfa;
      color: #0f766e;
      border-radius: 7px;
      padding: 4px 8px;
      font-size: 0.73rem;
      font-weight: 700;
      display: inline-flex;
      align-items: center;
      gap: 4px;
      cursor: pointer;
      white-space: nowrap;

      &:hover {
        background: #ccfbf1;
      }

      mat-icon {
        font-size: 15px;
        width: 15px;
        height: 15px;
      }
    }

    .extra-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(310px, 1fr));
      gap: 10px;
    }

    .extra-item {
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 10px;
      padding: 10px 12px;
      display: flex;
      flex-direction: column;
      gap: 6px;

      .extra-top {
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
        gap: 8px;

        code {
          font-size: 0.78rem;
          word-break: break-word;
          color: #0f172a;
          font-weight: 600;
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
          <a mat-button routerLink="/guide/hexadecane-v1/pathways">2. The 9 Pathways</a>
          <a mat-button routerLink="/guide/hexadecane-v1/reaction-classes" class="active-tab">3. Tables 1&ndash;3 Rates</a>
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
            <mat-icon>table_chart</mat-icon>
            <span>Mersin et al. (2014) &bull; Tables 1, 2 &amp; 3 + System Catalog Audit</span>
          </div>
          <h1>Reaction Classes &amp; Arrhenius Rate Rules</h1>
          <p class="hex-lead">
            Every reaction class and modified Arrhenius rate rule published in Tables 1&ndash;3 of Mersin et al.
            (<em>Fuel</em> 115, 2014), cross-checked live against the REACTCLOUD System Catalog. Rate units follow the
            paper convention: <strong>cm<sup>3</sup>, mol, s, kJ</strong>
            (<em>k = A &middot; T<sup>n</sup> &middot; exp(&minus;E<sub>a</sub> / RT)</em>).
          </p>
        </section>

        @if (loading) {
          <div class="loading-state">
            <mat-spinner diameter="24"></mat-spinner>
            <span>Loading Tables 1&ndash;3 rate catalog&hellip;</span>
          </div>
        } @else if (data) {
          <!-- Filter Bar -->
          <div class="filter-bar">
            <div class="search-input-wrap">
              <mat-icon>search</mat-icon>
              <input
                type="text"
                [(ngModel)]="searchText"
                (ngModelChange)="applyFilters()"
                placeholder="Search pattern name, reaction class, or pathway (e.g., RO2-Isomerization, CyclicEther, Class 11)..."
              />
              @if (searchText) {
                <button mat-icon-button type="button" (click)="clearSearch()" aria-label="Clear search">
                  <mat-icon>close</mat-icon>
                </button>
              }
            </div>

            <div class="filter-chips">
              <button type="button" class="filter-chip" [class.active]="activeView === 'all'" (click)="setView('all')">
                All Tables 1&ndash;3 ({{ data.reactionClassTables.length }})
              </button>
              <button type="button" class="filter-chip" [class.active]="activeView === 't1'" (click)="setView('t1')">
                Table 1: High-T (Classes 1&ndash;9)
              </button>
              <button type="button" class="filter-chip" [class.active]="activeView === 't2'" (click)="setView('t2')">
                Table 2: Low-T (Classes 10&ndash;25)
              </button>
              <button type="button" class="filter-chip" [class.active]="activeView === 't3'" (click)="setView('t3')">
                Table 3: Alkenes &amp; Oxygenates
              </button>
              <button type="button" class="filter-chip" [class.active]="activeView === 'extra'" (click)="setView('extra')">
                + Generalized V1 Patterns ({{ data.extraPathwayPatterns.length }})
              </button>
            </div>
          </div>

          @if (activeView !== 'extra') {
            <div class="table-meta-note">
              <span>
                Showing <strong>{{ filteredRows.length }}</strong> of {{ data.reactionClassTables.length }} published paper entries
                &bull; <strong>{{ data.paritySummary.paperVerifiedTotal }}</strong> directly matched in System DB
                ({{ data.paritySummary.paperExactMatches }} exact, {{ data.paritySummary.paperAliasMatches }} punctuation/case alias).
              </span>
              <span>Forward &amp; Reverse rates: <em>A</em> [cm<sup>3</sup>, mol, s], <em>n</em> [&ndash;], <em>E<sub>a</sub></em> [kJ/mol]</span>
            </div>

            <div class="table-card">
              <div class="table-scroll">
                <table class="hex-table">
                  <thead>
                    <tr>
                      <th>Table / Class</th>
                      <th>Reaction Pattern Name</th>
                      <th class="num-col">Fwd A</th>
                      <th class="num-col">Fwd n</th>
                      <th class="num-col">Fwd E<sub>a</sub></th>
                      <th class="num-col">Rev A</th>
                      <th class="num-col">Rev n</th>
                      <th class="num-col">Rev E<sub>a</sub></th>
                      <th>System DB &amp; Pathways</th>
                      <th>2D</th>
                    </tr>
                  </thead>
                  <tbody>
                    @for (row of filteredRows; track row.table + '_' + row.paperName) {
                      <tr>
                        <td>
                          <strong>Table {{ row.table }}</strong><br />
                          <span style="font-size: 0.76rem; color: #475569;">{{ row.classTitle }}</span>
                        </td>
                        <td>
                          <code>{{ row.paperName }}</code>
                          @if (row.matchStatus === 'alias' && row.systemName && row.systemName !== row.paperName) {
                            <span class="alias-sub">System DB alias: <code>{{ row.systemName }}</code></span>
                          }
                          @if (row.matchStatus === 'missing') {
                            <span class="alias-sub">Consolidated under generalized V3/V4 pattern in live pathway set</span>
                          }
                        </td>
                        <td class="num-col">{{ row.paperRates.forward.A }}</td>
                        <td class="num-col">{{ row.paperRates.forward.n }}</td>
                        <td class="num-col">{{ row.paperRates.forward.Ea }}</td>
                        <td class="num-col">{{ row.paperRates.reverse.A }}</td>
                        <td class="num-col">{{ row.paperRates.reverse.n }}</td>
                        <td class="num-col">{{ row.paperRates.reverse.Ea }}</td>
                        <td>
                          @if (row.matchStatus === 'exact') {
                            <span class="status-pill status-exact"><mat-icon>check_circle</mat-icon> Exact (#{{ row.systemId }})</span>
                          } @else if (row.matchStatus === 'alias') {
                            <span class="status-pill status-alias"><mat-icon>sync_alt</mat-icon> Alias (#{{ row.systemId }})</span>
                          } @else {
                            <span class="status-pill status-note"><mat-icon>info</mat-icon> Unified in V3/V4</span>
                          }
                          @if (row.usedInPathways.length > 0) {
                            <div style="margin-top: 4px;">
                              @for (pw of row.usedInPathways; track pw) {
                                <span class="pathway-chip">{{ pw }}</span>
                              }
                            </div>
                          }
                        </td>
                        <td>
                          @if (row.systemName) {
                            <button
                              type="button"
                              class="inspect-2d-mini"
                              matTooltip="Open 2D Ketcher pattern in live Guided Tour"
                              (click)="inspectPatternInApp(row.systemName)"
                            >
                              <mat-icon>biotech</mat-icon> 2D
                            </button>
                          }
                        </td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            </div>
          } @else {
            <div class="table-meta-note">
              <span>
                Showing <strong>{{ filteredExtra.length }}</strong> of {{ data.extraPathwayPatterns.length }}
                additional generalized patterns active inside <code>StandardLowTemperatureHexadecaneV1</code>
                (e.g., tertiary carbon centers, branched substitutions, and updated V3/V4 sub-rules beyond Tables 1&ndash;3).
              </span>
            </div>

            <div class="extra-grid">
              @for (item of filteredExtra; track item.name) {
                <div class="extra-item">
                  <div class="extra-top">
                    <code>{{ item.name }}</code>
                    <button
                      type="button"
                      class="inspect-2d-mini"
                      (click)="inspectPatternInApp(item.name)"
                    >
                      <mat-icon>biotech</mat-icon> 2D
                    </button>
                  </div>
                  <div>
                    <span class="status-pill status-exact" style="margin-right: 6px;">
                      <mat-icon>check_circle</mat-icon> #{{ item.systemId }}
                    </span>
                    @for (pw of item.usedInPathways; track pw) {
                      <span class="pathway-chip">{{ pw }}</span>
                    }
                  </div>
                </div>
              }
            </div>
          }
        }

        <div class="series-pager">
          <a mat-stroked-button routerLink="/guide/hexadecane-v1/pathways">
            <mat-icon>arrow_back</mat-icon> Prev: The 9 Pathways
          </a>
          <a mat-raised-button color="primary" routerLink="/guide/hexadecane-v1/validation">
            Next: Validation &amp; References <mat-icon>arrow_forward</mat-icon>
          </a>
        </div>
      </main>
    </div>
  `
})
export class HexadecaneClassesGuideComponent implements OnInit {
  public data: HexadecaneShowcaseData | null = null;
  public loading = true;
  public searchText = '';
  public activeView: 'all' | 't1' | 't2' | 't3' | 'extra' = 'all';
  public filteredRows: HexadecaneTableRow[] = [];
  public filteredExtra: HexadecaneExtraPattern[] = [];

  constructor(
    private showcaseService: HexadecaneShowcaseService,
    private authService: AuthService,
    private route: ActivatedRoute,
    private router: Router
  ) {}

  public ngOnInit(): void {
    this.route.queryParamMap.subscribe(params => {
      const q = params.get('q');
      if (q !== null) {
        this.searchText = q;
        if (this.data) {
          this.autoSwitchViewForQuery(q);
          this.applyFilters();
        }
      }
    });

    this.showcaseService.getData().subscribe({
      next: (payload) => {
        this.data = payload;
        if (this.searchText) {
          this.autoSwitchViewForQuery(this.searchText);
        }
        this.applyFilters();
        this.loading = false;
      },
      error: () => {
        this.loading = false;
      }
    });
  }

  private autoSwitchViewForQuery(query: string): void {
    if (!this.data || !query.trim()) return;
    const q = query.trim().toLowerCase();
    const inTables = this.data.reactionClassTables.some(r =>
      r.paperName.toLowerCase().includes(q) ||
      (r.systemName && r.systemName.toLowerCase().includes(q)) ||
      r.classTitle.toLowerCase().includes(q)
    );
    if (!inTables) {
      const inExtra = this.data.extraPathwayPatterns.some(e => e.name.toLowerCase().includes(q));
      if (inExtra) {
        this.activeView = 'extra';
      }
    }
  }

  public setView(view: 'all' | 't1' | 't2' | 't3' | 'extra'): void {
    this.activeView = view;
    this.applyFilters();
  }

  public clearSearch(): void {
    this.searchText = '';
    this.applyFilters();
  }

  public applyFilters(): void {
    if (!this.data) return;
    const q = this.searchText.trim().toLowerCase();

    this.filteredRows = this.data.reactionClassTables.filter(r => {
      if (this.activeView === 't1' && r.table !== 1) return false;
      if (this.activeView === 't2' && r.table !== 2) return false;
      if (this.activeView === 't3' && r.table !== 3) return false;
      if (!q) return true;
      return (
        r.paperName.toLowerCase().includes(q) ||
        (r.systemName && r.systemName.toLowerCase().includes(q)) ||
        r.classTitle.toLowerCase().includes(q) ||
        r.usedInPathways.some(pw => pw.toLowerCase().includes(q))
      );
    });

    this.filteredExtra = this.data.extraPathwayPatterns.filter(e => {
      if (!q) return true;
      return (
        e.name.toLowerCase().includes(q) ||
        e.usedInPathways.some(pw => pw.toLowerCase().includes(q))
      );
    });
  }

  public launchGuidedTour(): void {
    const qp = { tour: 'hexadecane-v1', step: 2 };
    if (this.authService.currentUser()) {
      this.router.navigate(['/dashboard'], { queryParams: qp });
    } else {
      this.router.navigate(['/landing'], { queryParams: qp, fragment: 'auth-card' });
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
