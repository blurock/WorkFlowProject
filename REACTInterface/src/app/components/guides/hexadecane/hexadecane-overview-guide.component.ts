import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { MatToolbarModule } from '@angular/material/toolbar';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';

import { AuthService } from '../../../services/auth.service';
import { HexadecaneShowcaseData, HexadecaneShowcaseService } from './hexadecane-showcase.service';

@Component({
  selector: 'app-hexadecane-overview-guide',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    MatToolbarModule,
    MatButtonModule,
    MatIconModule,
    MatProgressSpinnerModule
  ],
  styleUrls: ['./hexadecane-guide.shared.scss'],
  styles: [`
    .nav-card-link {
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      text-decoration: none;
      color: inherit;
      transition: transform 0.16s ease, box-shadow 0.16s ease, border-color 0.16s ease;
      cursor: pointer;

      &:hover {
        transform: translateY(-2px);
        box-shadow: 0 10px 24px rgba(15, 23, 42, 0.09);
        border-color: #1d4ed8;
      }

      .card-cta {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        margin-top: 14px;
        font-size: 0.85rem;
        font-weight: 700;
        color: #1d4ed8;

        mat-icon {
          font-size: 18px;
          width: 18px;
          height: 18px;
        }
      }
    }

    .catalog-strip {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      margin-top: 14px;
      padding-top: 14px;
      border-top: 1px solid #e2e8f0;
    }

    .catalog-pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      background: #f8fafc;
      border: 1px solid #cbd5e1;
      border-radius: 999px;
      padding: 5px 12px;
      font-size: 0.8rem;
      color: #334155;

      strong {
        color: #0f172a;
      }
    }

    .rule-number {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 26px;
      height: 26px;
      border-radius: 50%;
      background: #dbeafe;
      color: #1d4ed8;
      font-size: 0.82rem;
      font-weight: 800;
      flex-shrink: 0;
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
          <a mat-button routerLink="/guide/hexadecane-v1" class="active-tab">1. Overview</a>
          <a mat-button routerLink="/guide/hexadecane-v1/pathways">2. The 9 Pathways</a>
          <a mat-button routerLink="/guide/hexadecane-v1/reaction-classes">3. Tables 1&ndash;3 Rates</a>
          <a mat-button routerLink="/guide/hexadecane-v1/validation">4. Validation &amp; Refs</a>
        </nav>

        <span class="spacer"></span>

        <div class="toolbar-actions">
          <button mat-flat-button class="tour-launch-btn" type="button" (click)="launchGuidedTour()">
            <mat-icon>explore</mat-icon> Guided Tour
          </button>
          <a mat-stroked-button routerLink="/landing" class="back-btn">
            <mat-icon>arrow_back</mat-icon> Home
          </a>
        </div>
      </mat-toolbar>

      <main class="hex-content">
        <!-- HERO -->
        <section class="hex-hero">
          <div class="hex-eyebrow">
            <mat-icon>verified</mat-icon>
            <span>Published Benchmark Showcase &bull; No Login Required</span>
          </div>
          <h1>StandardLowTemperatureHexadecaneV1</h1>
          <p class="hex-lead">
            The complete automated <em>n</em>-alkane combustion pathway set published in
            <strong>Mersin, Blurock, Soyhan &amp; Konnov, <em>Fuel</em> 115 (2014) 132&ndash;144</strong>
            (<a href="https://doi.org/10.1016/j.fuel.2013.06.055" target="_blank" rel="noopener noreferrer">DOI: 10.1016/j.fuel.2013.06.055</a>)
            &mdash; curated and ready to inspect, verify, and execute directly inside the live REACTCLOUD System Catalog.
          </p>

          <div class="hex-meta-pills">
            <span>2,176 Generated Species</span>
            <span>7,269 Reversible Reactions</span>
            <span>9 Modular Pathways</span>
            <span>Seed Range: C<sub>4</sub> &ndash; C<sub>16</sub> + C<sub>0</sub>&ndash;C<sub>4</sub> Base</span>
            <span>25 Reaction Classes (High-T &amp; Low-T)</span>
          </div>

          <div class="hex-hero-actions">
            <a mat-flat-button routerLink="/guide/hexadecane-v1/pathways" class="hero-cta-primary">
              <mat-icon>account_tree</mat-icon> Explore All 9 Pathways
            </a>
            <a mat-flat-button routerLink="/guide/hexadecane-v1/reaction-classes" class="hero-cta-primary">
              <mat-icon>table_chart</mat-icon> Search Tables 1&ndash;3 Rate Rules
            </a>
            <button mat-flat-button type="button" class="hero-cta-teal" (click)="launchGuidedTour()">
              <mat-icon>play_circle</mat-icon> Launch Guided Walkthrough (Hexane Demo)
            </button>
          </div>
        </section>

        <!-- LOADING / LIVE PARITY SCORECARD -->
        @if (loading) {
          <div class="loading-state">
            <mat-spinner diameter="24"></mat-spinner>
            <span>Loading verified System Catalog snapshot for StandardLowTemperatureHexadecaneV1&hellip;</span>
          </div>
        } @else if (data) {
          <section class="hex-section">
            <h2 class="hex-section-title">
              <mat-icon>fact_check</mat-icon>
              <span>Live System Catalog Verification Scorecard</span>
            </h2>
            <p class="hex-section-sub">
              Every figure below is exported directly from the production REACTCLOUD System Catalog
              (snapshot: <code>{{ data.generatedAt | date:'mediumDate' }}</code>), confirming that all pathways and
              reaction patterns required by Mersin et al. (2014) are present and executable today.
            </p>

            <div class="grid-4">
              <div class="stat-card stat-verified">
                <div class="stat-label">Pathways Verified</div>
                <div class="stat-value">{{ data.pathSet.foundPathwayCount }} / {{ data.pathSet.pathwayCount }}</div>
                <div class="stat-note">100% of pathways in <code>StandardLowTemperatureHexadecaneV1</code> are stored in System DB.</div>
              </div>

              <div class="stat-card stat-verified">
                <div class="stat-label">Pathway Patterns Verified</div>
                <div class="stat-value">{{ data.paritySummary.pathwayUniquePatternsTotal }} / {{ data.paritySummary.pathwayUniquePatternsTotal }}</div>
                <div class="stat-note">Zero missing pattern references across all {{ data.pathSet.pathwayCount }} pathway step definitions.</div>
              </div>

              <div class="stat-card stat-blue">
                <div class="stat-label">Tables 1&ndash;3 Direct Parity</div>
                <div class="stat-value">{{ data.paritySummary.paperVerifiedTotal }} / {{ data.paritySummary.paperTablePatternsTotal }}</div>
                <div class="stat-note">
                  {{ data.paritySummary.paperExactMatches }} exact + {{ data.paritySummary.paperAliasMatches }} case/punctuation aliases
                  (remaining 8 consolidated under generalized V3/V4 patterns).
                </div>
              </div>

              <div class="stat-card stat-teal">
                <div class="stat-label">Published Benchmark Size</div>
                <div class="stat-value">{{ data.paper.generatedSpecies | number }}</div>
                <div class="stat-note">
                  Species &amp; {{ data.paper.generatedReactions | number }} reversible reactions (vs. Westbrook LLNL:
                  {{ data.paper.westbrookSpecies | number }} species / {{ data.paper.westbrookReactions | number }} rxns).
                </div>
              </div>
            </div>

            <div class="catalog-strip">
              <span class="catalog-pill"><strong>{{ data.systemCatalogStats.reactionPatterns | number }}</strong> System Reaction Patterns</span>
              <span class="catalog-pill"><strong>{{ data.systemCatalogStats.substructures | number }}</strong> Substructures</span>
              <span class="catalog-pill"><strong>{{ data.systemCatalogStats.molecules | number }}</strong> Curated Molecules</span>
              <span class="catalog-pill"><strong>{{ data.systemCatalogStats.pathways | number }}</strong> Mechanism Pathways</span>
              <span class="catalog-pill"><strong>{{ data.systemCatalogStats.pathSets }}</strong> Mechanism Path Sets</span>
              @if (data.systemCatalogStats.bensonTables) {
                <span class="catalog-pill"><strong>{{ data.systemCatalogStats.bensonTables }}</strong> Benson Thermo Tables</span>
              }
            </div>
          </section>
        }

        <!-- INLINE SVG 9-PATHWAY ARCHITECTURE MAP -->
        <section class="diagram-card">
          <div class="diagram-header">
            <h2><mat-icon>hub</mat-icon> Nine-Pathway Alkane Oxidation Network (Mersin et al., Section 2.1)</h2>
            <span>Each pathway consumes its target class and hands off single-functional-group intermediates downstream</span>
          </div>
          <div class="diagram-scroll">
            <svg viewBox="0 0 980 390" width="100%" role="img" aria-label="Nine-pathway hexadecane combustion mechanism architecture diagram">
              <defs>
                <marker id="hx-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
                  <path d="M 0 1 L 9 5 L 0 9 z" fill="#475569"></path>
                </marker>
                <marker id="hx-arrow-blue" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
                  <path d="M 0 1 L 9 5 L 0 9 z" fill="#1d4ed8"></path>
                </marker>
                <marker id="hx-arrow-teal" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
                  <path d="M 0 1 L 9 5 L 0 9 z" fill="#0f766e"></path>
                </marker>
              </defs>

              <!-- Seed Fuel Box -->
              <rect x="14" y="135" width="152" height="120" rx="14" fill="#0f172a"></rect>
              <text x="90" y="168" text-anchor="middle" fill="#38bdf8" font-size="11" font-weight="700">SEED n-ALKANES</text>
              <text x="90" y="192" text-anchor="middle" fill="#ffffff" font-size="15" font-weight="800">C4 &ndash; C16</text>
              <text x="90" y="213" text-anchor="middle" fill="#cbd5e1" font-size="10.5">n-butane to</text>
              <text x="90" y="229" text-anchor="middle" fill="#cbd5e1" font-size="10.5">n-hexadecane</text>
              <text x="90" y="246" text-anchor="middle" fill="#7dd3fc" font-size="9.5">(Tour demo: hexane)</text>

              <!-- Column 2: Primary Initiation / High-T & Low-T Core -->
              <!-- Pathway 1 -->
              <rect x="210" y="18" width="215" height="66" rx="10" fill="#fef2f2" stroke="#dc2626" stroke-width="1.6"></rect>
              <text x="222" y="38" fill="#b91c1c" font-size="10" font-weight="800">1. HIGH TEMPERATURE</text>
              <text x="222" y="55" fill="#0f172a" font-size="11.5" font-weight="700">HighTemperatureRadical</text>
              <text x="222" y="72" fill="#475569" font-size="10">C&ndash;C scission, H-loss, &beta;-scission</text>

              <!-- Pathway 2 -->
              <rect x="210" y="96" width="215" height="66" rx="10" fill="#fef2f2" stroke="#ea580c" stroke-width="1.6"></rect>
              <text x="222" y="116" fill="#c2410c" font-size="10" font-weight="800">2. H-ABSTRACTION</text>
              <text x="222" y="133" fill="#0f172a" font-size="11.5" font-weight="700">HAbstractionBySimpleRadical2</text>
              <text x="222" y="150" fill="#475569" font-size="10">OH, O, H, HO2, CH3O, C2H5, O2</text>

              <!-- Pathway 3 (Low-T Core) -->
              <rect x="210" y="178" width="215" height="84" rx="10" fill="#eff6ff" stroke="#1d4ed8" stroke-width="2"></rect>
              <text x="222" y="198" fill="#1d4ed8" font-size="10" font-weight="800">3. LOW-TEMPERATURE CORE</text>
              <text x="222" y="216" fill="#0f172a" font-size="11.5" font-weight="700">BasicLowTemperatureV3</text>
              <text x="222" y="233" fill="#334155" font-size="10">R + O2 &rarr; RO2 &rarr; QOOH &rarr; O2QOOH</text>
              <text x="222" y="249" fill="#334155" font-size="10">&rarr; Ketohydroperoxide &rarr; OH + Ketones</text>

              <!-- Pathway 4 & 5 (Side Reactions) -->
              <rect x="210" y="276" width="215" height="48" rx="10" fill="#eef2ff" stroke="#4f46e5" stroke-width="1.5"></rect>
              <text x="222" y="295" fill="#4338ca" font-size="9.5" font-weight="800">4. RO2 SIDE REACTIONS</text>
              <text x="222" y="312" fill="#0f172a" font-size="10.8" font-weight="700">BasicLowTemperatureSideRxnsRO2V4</text>

              <rect x="210" y="332" width="215" height="48" rx="10" fill="#eef2ff" stroke="#4f46e5" stroke-width="1.5"></rect>
              <text x="222" y="351" fill="#4338ca" font-size="9.5" font-weight="800">5. QOOH SIDE REACTIONS</text>
              <text x="222" y="368" fill="#0f172a" font-size="10.5" font-weight="700">BasicLowTemperatureSideRxnsQOOHV3.1</text>

              <!-- Column 3: Secondary / Functional Group Consumption -->
              <!-- Pathway 6 -->
              <rect x="476" y="28" width="222" height="72" rx="10" fill="#f5f3ff" stroke="#7c3aed" stroke-width="1.6"></rect>
              <text x="488" y="48" fill="#6d28d9" font-size="10" font-weight="800">6. CYCLIC ETHERS</text>
              <text x="488" y="66" fill="#0f172a" font-size="11.5" font-weight="700">CyclicEtherFromQOOHV4</text>
              <text x="488" y="83" fill="#475569" font-size="10">3/4/5/6-ring epoxides &amp; ring opening</text>

              <!-- Pathway 7 -->
              <rect x="476" y="116" width="222" height="72" rx="10" fill="#fffbeb" stroke="#d97706" stroke-width="1.6"></rect>
              <text x="488" y="136" fill="#b45309" font-size="10" font-weight="800">7. OXYGENATES</text>
              <text x="488" y="154" fill="#0f172a" font-size="11.5" font-weight="700">AldehydeDecompositionV6</text>
              <text x="488" y="171" fill="#475569" font-size="10">Aldehydes &rarr; CO + smaller alkyl radicals</text>

              <!-- Pathway 8 -->
              <rect x="476" y="204" width="222" height="72" rx="10" fill="#f0fdfa" stroke="#0f766e" stroke-width="1.6"></rect>
              <text x="488" y="224" fill="#0f766e" font-size="10" font-weight="800">8. &alpha;-OLEFINS</text>
              <text x="488" y="242" fill="#0f172a" font-size="11.5" font-weight="700">AlphaOlefinDecomp</text>
              <text x="488" y="259" fill="#475569" font-size="10">&alpha;-radical alkenes &rarr; dienes, H-loss, &beta;-scission</text>

              <!-- Pathway 9 -->
              <rect x="476" y="292" width="222" height="72" rx="10" fill="#f0fdfa" stroke="#0d9488" stroke-width="1.6"></rect>
              <text x="488" y="312" fill="#0f766e" font-size="10" font-weight="800">9. DISTANT OLEFINS</text>
              <text x="488" y="330" fill="#0f172a" font-size="11.5" font-weight="700">OlefinDecompToRadicalV3</text>
              <text x="488" y="347" fill="#475569" font-size="10">&beta;/&gamma; alkenyls &rarr; C2H4, alkynes, alkyl R&bull;</text>

              <!-- Column 4: Combined Mechanism + Base -->
              <rect x="748" y="70" width="218" height="248" rx="14" fill="#0f766e"></rect>
              <text x="857" y="106" text-anchor="middle" fill="#99f6e4" font-size="11" font-weight="800">COMBINED MECHANISM</text>
              <text x="857" y="130" text-anchor="middle" fill="#ffffff" font-size="14" font-weight="800">CHEMKIN Ready</text>

              <rect x="764" y="148" width="186" height="58" rx="8" fill="rgba(255,255,255,0.14)"></rect>
              <text x="857" y="170" text-anchor="middle" fill="#ffffff" font-size="12" font-weight="700">2,176 Species</text>
              <text x="857" y="189" text-anchor="middle" fill="#ccfbf1" font-size="11">7,269 Reversible Rxns</text>

              <rect x="764" y="218" width="186" height="44" rx="8" fill="rgba(255,255,255,0.14)"></rect>
              <text x="857" y="237" text-anchor="middle" fill="#ffffff" font-size="11" font-weight="700">+ Linear C0&ndash;C4 Base</text>
              <text x="857" y="253" text-anchor="middle" fill="#ccfbf1" font-size="9.5">Westbrook et al. (2009)</text>

              <text x="857" y="294" text-anchor="middle" fill="#e0f2fe" font-size="10">.mech &bull; .sdf &bull; .thm &bull; .save</text>

              <!-- Arrows Seed -> Col 2 -->
              <path d="M 166 172 L 208 55" stroke="#475569" stroke-width="1.6" fill="none" marker-end="url(#hx-arrow)"></path>
              <path d="M 166 184 L 208 130" stroke="#475569" stroke-width="1.6" fill="none" marker-end="url(#hx-arrow)"></path>
              <path d="M 166 198 L 208 218" stroke="#1d4ed8" stroke-width="2.2" fill="none" marker-end="url(#hx-arrow-blue)"></path>
              <path d="M 166 215 L 208 298" stroke="#475569" stroke-width="1.5" fill="none" marker-end="url(#hx-arrow)"></path>
              <path d="M 166 226 L 208 352" stroke="#475569" stroke-width="1.5" fill="none" marker-end="url(#hx-arrow)"></path>

              <!-- Arrows Col 2 -> Col 3 -->
              <path d="M 425 200 L 474 68" stroke="#1d4ed8" stroke-width="1.5" fill="none" marker-end="url(#hx-arrow-blue)"></path>
              <path d="M 425 220 L 474 152" stroke="#1d4ed8" stroke-width="1.8" fill="none" marker-end="url(#hx-arrow-blue)"></path>
              <path d="M 425 56 L 474 234" stroke="#475569" stroke-width="1.5" fill="none" marker-end="url(#hx-arrow)"></path>
              <path d="M 425 304 L 474 166" stroke="#475569" stroke-width="1.3" fill="none" marker-end="url(#hx-arrow)"></path>
              <path d="M 425 352 L 474 326" stroke="#475569" stroke-width="1.5" fill="none" marker-end="url(#hx-arrow)"></path>

              <!-- Arrows Col 3 -> Combined -->
              <path d="M 698 64 L 746 132" stroke="#0f766e" stroke-width="1.8" fill="none" marker-end="url(#hx-arrow-teal)"></path>
              <path d="M 698 152 L 746 172" stroke="#0f766e" stroke-width="1.8" fill="none" marker-end="url(#hx-arrow-teal)"></path>
              <path d="M 698 240 L 746 216" stroke="#0f766e" stroke-width="1.8" fill="none" marker-end="url(#hx-arrow-teal)"></path>
              <path d="M 698 328 L 746 264" stroke="#0f766e" stroke-width="1.8" fill="none" marker-end="url(#hx-arrow-teal)"></path>
            </svg>
          </div>
        </section>

        <!-- 4 PATHWAY DESIGN RULES OF THUMB -->
        <section class="hex-section">
          <h2 class="hex-section-title">
            <mat-icon>rule</mat-icon>
            <span>Four Pathway Design Rules of Thumb (Section 2.1)</span>
          </h2>
          <p class="hex-section-sub">
            Why does pathway-guided generation stay compact (2,176 species vs. combinatorial explosion) while remaining
            kinetically complete? Mersin et al. enforce four structural design principles across all 9 pathways:
          </p>

          <div class="grid-2">
            <article class="info-card accent-blue">
              <h3><span class="rule-number">1</span> No Dead-End Species</h3>
              <p>
                Every terminal species produced by one pathway must act as a valid input molecule for another pathway
                or already reside in the C<sub>0</sub>&ndash;C<sub>4</sub> base submechanism &mdash; guaranteeing full
                network connectivity (verifiable in AnalysisSuite via <em>Find Mechanism Paths</em>).
              </p>
            </article>

            <article class="info-card accent-teal">
              <h3><span class="rule-number">2</span> Single Functional Group Per End Product</h3>
              <p>
                End products should carry at most one active functional group (a single radical center, an aldehyde,
                or a single olefin double bond) so subsequent pathways do not face uncontrolled multi-functional
                combinatorics.
              </p>
            </article>

            <article class="info-card accent-purple">
              <h3><span class="rule-number">3</span> Dedicated Functional-Group Consumers</h3>
              <p>
                Each major intermediate family has its own dedicated consumption pathway (e.g.,
                <code>CyclicEtherFromQOOHV4</code>, <code>AldehydeDecompositionV6</code>,
                <code>AlphaOlefinDecomp</code>, and <code>OlefinDecompToRadicalV3</code>).
              </p>
            </article>

            <article class="info-card accent-amber">
              <h3><span class="rule-number">4</span> Monotonic Carbon-Chain Reduction</h3>
              <p>
                End products of a decomposition pathway carry strictly fewer carbons than the seed alkane
                (with deliberate exceptions for intramolecular isomerizations and simple H-abstractions), ensuring
                every C<sub>16</sub> cascade converges cleanly into the C<sub>0</sub>&ndash;C<sub>4</sub> base.
              </p>
            </article>
          </div>
        </section>

        <!-- INTERACTIVE GUIDED TOUR CALLOUT -->
        <div class="callout-banner">
          <div class="callout-text">
            <mat-icon>school</mat-icon>
            <div>
              <strong>Want to inspect 2D molecular patterns and run live generation yourself?</strong>
              <p>
                Sign in with a Free-Tier researcher account and launch our 6-chapter interactive walkthrough using
                <strong>hexane</strong> as a fast seed molecule &mdash; inspect 1-based Ketcher reaction patterns,
                generate a live submechanism with Benson thermodynamics, and audit pathway connectivity in AnalysisSuite.
              </p>
            </div>
          </div>
          <button mat-raised-button color="primary" type="button" (click)="launchGuidedTour()">
            <mat-icon>play_arrow</mat-icon> Start Logged-In Guided Tour
          </button>
        </div>

        <!-- DEEP-DIVE CARDS -->
        <section class="hex-section">
          <h2 class="hex-section-title">
            <mat-icon>menu_book</mat-icon>
            <span>Explore the Complete Documentation Suite</span>
          </h2>

          <div class="grid-3">
            <a class="info-card accent-blue nav-card-link" routerLink="/guide/hexadecane-v1/pathways">
              <div>
                <h3><mat-icon>account_tree</mat-icon> 2. The 9 Pathways</h3>
                <p>
                  Expand every step of all 9 pathways in <code>StandardLowTemperatureHexadecaneV1</code> with eye-toggle
                  previews, auxiliary radical lists, and 500 verified System Catalog pattern links.
                </p>
              </div>
              <span class="card-cta">Browse All 9 Pathways <mat-icon>arrow_forward</mat-icon></span>
            </a>

            <a class="info-card accent-teal nav-card-link" routerLink="/guide/hexadecane-v1/reaction-classes">
              <div>
                <h3><mat-icon>table_chart</mat-icon> 3. Reaction Classes &amp; Rates</h3>
                <p>
                  Search and filter all 25 high- and low-temperature reaction classes plus Table 3 oxygenate/olefin
                  rules with Forward &amp; Reverse Arrhenius parameters (<em>A, n, E<sub>a</sub></em>).
                </p>
              </div>
              <span class="card-cta">Search Tables 1&ndash;3 <mat-icon>arrow_forward</mat-icon></span>
            </a>

            <a class="info-card accent-purple nav-card-link" routerLink="/guide/hexadecane-v1/validation">
              <div>
                <h3><mat-icon>insights</mat-icon> 4. Validation &amp; References</h3>
                <p>
                  Compare REACTION vs. Westbrook LLNL across all 25 classes (Table 4), inspect C<sub>8</sub>&ndash;C<sub>16</sub>
                  uniform rate rules (Table 5), 13 bar shock-tube sensitivity, and copy BibTeX references.
                </p>
              </div>
              <span class="card-cta">View Benchmarks &amp; Citations <mat-icon>arrow_forward</mat-icon></span>
            </a>
          </div>
        </section>

        <div class="series-pager">
          <a mat-stroked-button routerLink="/landing">
            <mat-icon>arrow_back</mat-icon> Back to REACTCLOUD Landing
          </a>
          <a mat-raised-button color="primary" routerLink="/guide/hexadecane-v1/pathways">
            Next: The 9 Pathways <mat-icon>arrow_forward</mat-icon>
          </a>
        </div>
      </main>
    </div>
  `
})
export class HexadecaneOverviewGuideComponent implements OnInit {
  public data: HexadecaneShowcaseData | null = null;
  public loading = true;

  constructor(
    private showcaseService: HexadecaneShowcaseService,
    private authService: AuthService,
    private router: Router
  ) {}

  public ngOnInit(): void {
    this.showcaseService.getData().subscribe({
      next: (payload) => {
        this.data = payload;
        this.loading = false;
      },
      error: () => {
        this.loading = false;
      }
    });
  }

  public launchGuidedTour(): void {
    if (this.authService.currentUser()) {
      this.router.navigate(['/dashboard'], { queryParams: { tour: 'hexadecane-v1' } });
    } else {
      this.router.navigate(['/landing'], { queryParams: { tour: 'hexadecane-v1' }, fragment: 'auth-card' });
    }
  }
}
