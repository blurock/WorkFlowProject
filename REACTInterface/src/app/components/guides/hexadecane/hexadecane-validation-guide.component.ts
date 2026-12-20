import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { MatToolbarModule } from '@angular/material/toolbar';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';

import { AuthService } from '../../../services/auth.service';

interface Table4ComparisonRow {
  classNum: number;
  label: string;
  category: 'A' | 'B' | 'C';
  westbrookCount: string;
  reactionCount: string;
  notes: string;
}

interface Table5RateRow {
  fuel: string;
  A: string;
  n: string;
  Ea: string;
  ruleNote: string;
}

interface SensitivityItem {
  letter: string;
  groupName: string;
  regimeImpact: string;
}

interface ReferenceItem {
  citation: string;
  role: string;
  doiUrl?: string;
}

@Component({
  selector: 'app-hexadecane-validation-guide',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    MatToolbarModule,
    MatButtonModule,
    MatIconModule,
    MatSnackBarModule
  ],
  styleUrls: ['./hexadecane-guide.shared.scss'],
  styles: [`
    .cat-badge {
      display: inline-flex;
      align-items: center;
      padding: 2px 9px;
      border-radius: 999px;
      font-size: 0.73rem;
      font-weight: 800;

      &.cat-A { background: #dcfce7; color: #166534; }
      &.cat-B { background: #dbeafe; color: #1d4ed8; }
      &.cat-C { background: #fef3c7; color: #b45309; }
    }

    .sens-grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 12px;
    }

    .sens-card {
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-left: 4px solid #1d4ed8;
      border-radius: 10px;
      padding: 13px 15px;

      .sens-head {
        display: flex;
        align-items: center;
        gap: 8px;
        margin-bottom: 5px;

        .sens-letter {
          width: 24px;
          height: 24px;
          border-radius: 50%;
          background: #0f172a;
          color: #ffffff;
          font-size: 0.76rem;
          font-weight: 800;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
        }

        code {
          font-size: 0.8rem;
          font-weight: 700;
          color: #0f172a;
        }
      }

      p {
        margin: 0;
        font-size: 0.82rem;
        color: #475569;
        line-height: 1.45;
      }
    }

    .ref-list {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .ref-item {
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 12px;
      padding: 14px 18px;
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 16px;
      flex-wrap: wrap;

      .ref-text {
        flex: 1 1 520px;
        font-size: 0.89rem;
        line-height: 1.55;
        color: #1e293b;

        .ref-role {
          display: inline-block;
          margin-top: 4px;
          font-size: 0.75rem;
          font-weight: 700;
          color: #1d4ed8;
          background: #eff6ff;
          border-radius: 6px;
          padding: 2px 8px;
        }
      }
    }

    .bibtex-box {
      background: #0f172a;
      color: #e2e8f0;
      border-radius: 12px;
      padding: 16px 18px;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 0.8rem;
      line-height: 1.55;
      overflow-x: auto;
      white-space: pre;
      margin: 14px 0 0;
    }

    @media (max-width: 900px) {
      .sens-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    }

    @media (max-width: 640px) {
      .sens-grid { grid-template-columns: 1fr; }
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
          <a mat-button routerLink="/guide/hexadecane-v1/reaction-classes">3. Tables 1&ndash;3 Rates</a>
          <a mat-button routerLink="/guide/hexadecane-v1/validation" class="active-tab">4. Validation &amp; Refs</a>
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
            <mat-icon>insights</mat-icon>
            <span>Benchmark Validation &bull; Tables 4 &amp; 5 + Shock-Tube Sensitivity</span>
          </div>
          <h1>Hand-Generated vs. Automated Validation &amp; Citations</h1>
          <p class="hex-lead">
            A direct structural and kinetic comparison between the hand-built LLNL <em>n</em>-hexadecane mechanism
            (Westbrook et al., 2009: 2,115 species, 8,157 reactions) and the pathway-generated REACTION mechanism
            (Mersin et al., 2014: 2,176 species, 7,269 reversible reactions), validated against 13 bar shock-tube
            ignition-delay measurements (Pfahl et al., 1996).
          </p>
        </section>

        <!-- CLASS A/B/C OVERVIEW -->
        <section class="hex-section">
          <h2 class="hex-section-title">
            <mat-icon>compare_arrows</mat-icon>
            <span>Table 4: 25-Class Structural Comparison (Westbrook LLNL vs. REACTION)</span>
          </h2>
          <p class="hex-section-sub">
            Mersin et al. classify every reaction family into three comparison categories:
            <span class="cat-badge cat-A">Class A</span> One-to-one structural parity;
            <span class="cat-badge cat-B">Class B</span> Lumped alkenyl intermediates in Westbrook vs. fully detailed species in REACTION;
            <span class="cat-badge cat-C">Class C</span> Non-systematic hand-selected reactions in Westbrook vs. uniform rule-driven generation in REACTION.
          </p>

          <div class="table-card">
            <div class="table-scroll">
              <table class="hex-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Reaction Class</th>
                    <th>Category</th>
                    <th>Westbrook et al. (2009)</th>
                    <th>REACTION (Mersin 2014)</th>
                    <th>Structural Takeaway</th>
                  </tr>
                </thead>
                <tbody>
                  @for (row of table4Rows; track row.classNum) {
                    <tr>
                      <td><strong>{{ row.classNum }}</strong></td>
                      <td>{{ row.label }}</td>
                      <td><span class="cat-badge" [ngClass]="'cat-' + row.category">Class {{ row.category }}</span></td>
                      <td>{{ row.westbrookCount }}</td>
                      <td>{{ row.reactionCount }}</td>
                      <td>{{ row.notes }}</td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          </div>
        </section>

        <!-- TABLE 5 -->
        <section class="hex-section">
          <h2 class="hex-section-title">
            <mat-icon>tune</mat-icon>
            <span>Table 5: Uniform Rate Rules (C<sub>8</sub>&ndash;C<sub>16</sub>) vs. Optimized Small Alkanes (C<sub>4</sub>&ndash;C<sub>7</sub>)</span>
          </h2>
          <p class="hex-section-sub">
            Because REACTION applies uniform reaction-class rules across longer chains (C<sub>8</sub>&ndash;C<sub>16</sub>)
            while allowing individually tuned submechanism rules for C<sub>4</sub>&ndash;C<sub>7</sub>, rate updates stay
            transparent and maintainable. Example shown from Table 5 for <code>HLossDecomposition-(rhh)</code>:
          </p>

          <div class="table-card">
            <div class="table-scroll">
              <table class="hex-table">
                <thead>
                  <tr>
                    <th>Alkane Chain Length</th>
                    <th class="num-col">A</th>
                    <th class="num-col">n</th>
                    <th class="num-col">E<sub>a</sub> (kJ/mol)</th>
                    <th>Modeling Strategy</th>
                  </tr>
                </thead>
                <tbody>
                  @for (row of table5Rows; track row.fuel) {
                    <tr>
                      <td><strong>{{ row.fuel }}</strong></td>
                      <td class="num-col">{{ row.A }}</td>
                      <td class="num-col">{{ row.n }}</td>
                      <td class="num-col">{{ row.Ea }}</td>
                      <td>{{ row.ruleNote }}</td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          </div>
        </section>

        <!-- 0D SHOCK TUBE VALIDATION & 9 SENSITIVE GROUPS -->
        <section class="hex-section">
          <h2 class="hex-section-title">
            <mat-icon>local_fire_department</mat-icon>
            <span>0D Shock-Tube Validation (13 bar, &phi; = 1.0) &amp; Top 9 Sensitive Classes (Fig. 2)</span>
          </h2>
          <p class="hex-section-sub">
            Using stoichiometric <em>n</em>-hexadecane / air ignition-delay measurements at <strong>13 bar</strong>
            (Pfahl et al., 1996), the automatically generated mechanism reproduces high-temperature, negative-temperature-coefficient
            (NTC), and low-temperature cool-flame behavior closely aligned with the hand-built LLNL mechanism. Multiplying/dividing
            each reaction class by a factor of 10 identified the <strong>9 most sensitive reaction-class groups</strong>:
          </p>

          <div class="sens-grid">
            @for (item of sensitiveGroups; track item.letter) {
              <div class="sens-card">
                <div class="sens-head">
                  <span class="sens-letter">{{ item.letter }}</span>
                  <code>{{ item.groupName }}</code>
                </div>
                <p>{{ item.regimeImpact }}</p>
              </div>
            }
          </div>
        </section>

        <!-- REFERENCES & BIBTEX -->
        <section class="hex-section">
          <h2 class="hex-section-title">
            <mat-icon>library_books</mat-icon>
            <span>Key Scientific References</span>
          </h2>

          <div class="ref-list">
            @for (ref of references; track ref.citation) {
              <div class="ref-item">
                <div class="ref-text">
                  <div>{{ ref.citation }}</div>
                  <span class="ref-role">{{ ref.role }}</span>
                </div>
                @if (ref.doiUrl) {
                  <a mat-stroked-button color="primary" [href]="ref.doiUrl" target="_blank" rel="noopener noreferrer">
                    <mat-icon>open_in_new</mat-icon> DOI
                  </a>
                }
              </div>
            }
          </div>

          <div class="info-card accent-blue" style="margin-top: 20px;">
            <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px;">
              <h3 style="margin: 0;"><mat-icon>format_quote</mat-icon> Cite Mersin et al. (2014) — BibTeX</h3>
              <button mat-raised-button color="primary" type="button" (click)="copyBibtex()">
                <mat-icon>content_copy</mat-icon> Copy BibTeX
              </button>
            </div>
            <pre class="bibtex-box">{{ mersinBibtex }}</pre>
          </div>
        </section>

        <!-- FINAL CTA TO GUIDED TOUR -->
        <div class="callout-banner">
          <div class="callout-text">
            <mat-icon>explore</mat-icon>
            <div>
              <strong>Ready to test StandardLowTemperatureHexadecaneV1 live?</strong>
              <p>
                Launch the 6-step logged-in Guided Tour with <strong>hexane</strong> to inspect 2D Ketcher reaction
                patterns, execute live mechanism generation, and verify pathway graphs in AnalysisSuite.
              </p>
            </div>
          </div>
          <button mat-raised-button color="primary" type="button" (click)="launchGuidedTour()">
            <mat-icon>play_circle</mat-icon> Launch Guided Walkthrough
          </button>
        </div>

        <div class="series-pager">
          <a mat-stroked-button routerLink="/guide/hexadecane-v1/reaction-classes">
            <mat-icon>arrow_back</mat-icon> Prev: Tables 1&ndash;3 Rates
          </a>
          <a mat-raised-button color="primary" routerLink="/guide/hexadecane-v1">
            Back to Showcase Overview <mat-icon>home</mat-icon>
          </a>
        </div>
      </main>
    </div>
  `
})
export class HexadecaneValidationGuideComponent {
  public readonly table4Rows: Table4ComparisonRow[] = [
    { classNum: 1, label: 'Unimolecular fuel decomposition (C–C & C–H)', category: 'A', westbrookCount: 'Detailed C4–C16', reactionCount: 'Detailed C4–C16', notes: 'Direct 1:1 correspondence across alkane chains.' },
    { classNum: 2, label: 'Hydrogen abstraction from fuel', category: 'A', westbrookCount: 'Simple radicals + O2', reactionCount: 'Simple radicals + O2', notes: 'Full primary/secondary site-specific abstraction set.' },
    { classNum: 3, label: 'Alkyl radical decomposition (β-scission)', category: 'A', westbrookCount: 'Detailed C–C / C–H', reactionCount: 'Detailed C–C / C–H', notes: 'Matches β-scission & H-loss to olefins.' },
    { classNum: 4, label: 'Alkyl radical + O2 → alkene + HO2', category: 'A', westbrookCount: 'Direct oxidation', reactionCount: 'Direct oxidation', notes: 'Consistent across primary/secondary radical sites.' },
    { classNum: 5, label: 'Alkyl radical isomerization (H-shift)', category: 'A', westbrookCount: '1,4 / 1,5 / 1,6 shifts', reactionCount: '4-, 5-, 6-, 7-ring shifts', notes: 'Systematic ring-size pattern coverage.' },
    { classNum: 6, label: 'Abstraction from alkenes', category: 'B', westbrookCount: 'Lumped alkenyls', reactionCount: 'Detailed alkenyl isomers', notes: 'REACTION resolves distinct α, β, γ alkenyl radicals.' },
    { classNum: 7, label: 'Radical addition to alkenes', category: 'C', westbrookCount: 'Hand-selected subset', reactionCount: 'Systematic pattern set', notes: 'Includes OH/O/HO2/H addition to olefins.' },
    { classNum: 8, label: 'Alkenyl radical decomposition', category: 'B', westbrookCount: 'Lumped products', reactionCount: 'Alpha & distant pathways', notes: 'Split cleanly into Pathways 8 & 9.' },
    { classNum: 9, label: 'Alkene decomposition', category: 'C', westbrookCount: 'Selected reactions', reactionCount: 'Systematic rules', notes: 'Consistent thermal cracking across chain lengths.' },
    { classNum: 10, label: 'Addition of alkyl radicals to O2 (R + O2 ⇌ RO2)', category: 'A', westbrookCount: 'All R isomers', reactionCount: 'All R isomers', notes: 'Primary entry into low-T NTC cascade.' },
    { classNum: 11, label: 'R + R′O2 = RO + R′O', category: 'A', westbrookCount: 'Cross-radical reactions', reactionCount: 'Pathway 4 (RO2 side)', notes: 'Systematic peroxy-radical side chemistry.' },
    { classNum: 12, label: 'Alkyl peroxy radical isomerization (RO2 ⇌ QOOH)', category: 'A', westbrookCount: '5/6/7/8-membered rings', reactionCount: '5/6/7/8-membered rings', notes: 'Core low-T chain-branching gateway.' },
    { classNum: 13, label: 'RO2 + HO2 = ROOH + O2', category: 'A', westbrookCount: 'Hydroperoxide formation', reactionCount: 'ROOHFromPeroxy-*', notes: '1:1 parity in Pathway 4.' },
    { classNum: 14, label: 'RO2 + H2O2 = ROOH + HO2', category: 'A', westbrookCount: 'H-abstraction by RO2', reactionCount: 'PeroxyFromHydrogenPeroxide-*', notes: '1:1 parity in Pathway 4.' },
    { classNum: 15, label: 'RO2 + CH3O2 = RO + CH3O + O2', category: 'A', westbrookCount: 'Alkoxy formation', reactionCount: 'Pathway 4 (RO2 side)', notes: 'Generates alkoxy radicals entering AlkoxyDecomp.' },
    { classNum: 16, label: 'RO2 + RO2 = RO + RO + O2', category: 'A', westbrookCount: 'Self-reaction', reactionCount: 'Pathway 4 (RO2 side)', notes: 'Self-disproportionation to alkoxy radicals.' },
    { classNum: 17, label: 'ROOH decomposition (ROOH → RO + OH)', category: 'A', westbrookCount: 'O–O bond scission', reactionCount: 'AlkoxyFromPeroxy-*', notes: 'Key low-T chain branching source of OH.' },
    { classNum: 18, label: 'RO decomposition (alkoxy β-scission)', category: 'C', westbrookCount: 'Selected alkoxy paths', reactionCount: 'Full AlkoxyDecomp matrix', notes: 'Yields aldehydes + smaller alkyl radicals.' },
    { classNum: 19, label: 'QOOH → cyclic ether + OH', category: 'A', westbrookCount: '3/4/5/6-membered rings', reactionCount: 'Pathway 6 (CyclicEther)', notes: 'Major NTC chain-propagating competition channel.' },
    { classNum: 20, label: 'QOOH → alkene + HO2 (β-scission)', category: 'A', westbrookCount: 'Concerted elimination', reactionCount: 'Pathway 5 (QOOH side)', notes: 'Controls NTC turnover with cyclic ether channel.' },
    { classNum: 21, label: 'QOOH → alkene + carbonyl + OH (γ-scission)', category: 'A', westbrookCount: 'β/γ decomposition', reactionCount: 'Pathway 5 (QOOH side)', notes: 'Produces olefins and aldehydes directly.' },
    { classNum: 22, label: 'Addition of QOOH to O2 (QOOH + O2 ⇌ O2QOOH)', category: 'A', westbrookCount: 'Second O2 addition', reactionCount: 'Pathway 3 Step 4', notes: 'Drives cool-flame degenerate chain branching.' },
    { classNum: 23, label: 'Isomerization of O2QOOH → ketohydroperoxide + OH', category: 'A', westbrookCount: '5/6/7/8-ring H-shift', reactionCount: 'Pathway 3 Step 5', notes: 'High sensitivity across NTC and low-T regimes.' },
    { classNum: 24, label: 'Ketohydroperoxide decomposition → carbonyl + OH', category: 'A', westbrookCount: 'KHP O–O scission', reactionCount: 'Pathway 3 Steps 6–8', notes: 'Releases second OH radical + aldehydes/ketones.' },
    { classNum: 25, label: 'Cyclic ether reactions with OH / HO2 / O2', category: 'C', westbrookCount: 'Hand-lumped consumers', reactionCount: 'Pathway 6 Steps 2–6', notes: 'Explicit ring-opening to aldehydes, olefins & alkyls.' }
  ];

  public readonly table5Rows: Table5RateRow[] = [
    { fuel: 'n-C4 to n-C7 (Butane – Heptane)', A: 'Optimized per species', n: 'Fuel-specific', Ea: 'Tuned to C4–C7 data', ruleNote: 'Individually optimized in smaller submechanisms (Curran et al. 1998/2002).' },
    { fuel: 'n-C8 to n-C16 (Octane – Hexadecane)', A: '3.348e+19', n: '-0.89', Ea: '429.72', ruleNote: 'Single uniform rule (HLossDecomposition-(rhh)) applied cleanly across C8–C16.' }
  ];

  public readonly sensitiveGroups: SensitivityItem[] = [
    { letter: 'a', groupName: 'AlphaOlefinRadicalDecomp', regimeImpact: 'High-T & intermediate-T radical pool balance from α-alkenyl scission.' },
    { letter: 'b', groupName: 'AlphaHAbstractionFromOlefin', regimeImpact: 'Controls olefin consumption vs. resonantly stabilized allyl/alkenyl buildup.' },
    { letter: 'c', groupName: 'CarbonRadical', regimeImpact: 'Primary C–C β-scission controlling high-T chain breakdown & small radical yield.' },
    { letter: 'd', groupName: 'OlefinCarbonylFromPeroxy', regimeImpact: 'Directly modulates NTC turnover via QOOH decomposition.' },
    { letter: 'e', groupName: 'HLoss-EthylRadical-To-Olefin', regimeImpact: 'Competes with C–C β-scission in alkyl radical consumption.' },
    { letter: 'f', groupName: 'BetaOlefinDecomp', regimeImpact: 'Secondary olefin cracking feeding ethene and smaller alkyl radicals.' },
    { letter: 'g', groupName: 'CyclicEtherFromQOOH', regimeImpact: 'Chain-propagating competition against second O2 addition (strong NTC retarder).' },
    { letter: 'h', groupName: 'OOQOOH-Isomerization', regimeImpact: 'Rate-limiting gateway to ketohydroperoxides and low-T cool-flame ignition.' },
    { letter: 'i', groupName: 'RO2ToAlkoxy', regimeImpact: 'Peroxy-to-alkoxy branching affecting low- and intermediate-T radical multiplication.' }
  ];

  public readonly references: ReferenceItem[] = [
    {
      citation: 'Mersin IE, Blurock ES, Soyhan HS, Konnov AA. Hexadecane mechanisms: Comparison of hand-generated and automatically generated with pathways. Fuel 2014;115:132–144.',
      role: 'Primary Benchmark Paper (StandardLowTemperatureHexadecaneV1)',
      doiUrl: 'https://doi.org/10.1016/j.fuel.2013.06.055'
    },
    {
      citation: 'Westbrook CK, Pitz WJ, Herbinet O, Curran HJ, Silke EJ. A comprehensive detailed chemical kinetic reaction mechanism for combustion of n-alkane hydrocarbons from n-octane to n-hexadecane. Combustion and Flame 2009;156(1):181–199.',
      role: 'Hand-Generated LLNL Reference & C0–C4 Base Submechanism',
      doiUrl: 'https://doi.org/10.1016/j.combustflame.2008.07.014'
    },
    {
      citation: 'Pfahl U, Fieweger K, Adomeit G. Self-ignition of diesel-relevant hydrocarbon-air mixtures under engine conditions. Symposium (International) on Combustion 1996;26(1):781–789.',
      role: '13 bar Shock-Tube Ignition Delay Validation Data',
      doiUrl: 'https://doi.org/10.1016/S0082-0784(96)80287-6'
    },
    {
      citation: 'Moreac G, Blurock ES, Mauss F. Automatic generation of a detailed mechanism for the oxidation of n-decane. Combustion Science and Technology 2006;178(10–11):2025–2038.',
      role: 'Prior REACT Automated n-Decane Mechanism Study',
      doiUrl: 'https://doi.org/10.1080/00102200600793262'
    },
    {
      citation: 'Blurock ES, Battin-Leclerc F, Faravelli T, et al. Modeling Combustion with Detailed Kinetic Mechanisms. In: Battin-Leclerc F, Simmie JM, Blurock E (Eds.), Cleaner Combustion, Springer London, 2013, Ch. 2.',
      role: 'Methodological Reference Monograph',
      doiUrl: 'https://doi.org/10.1007/978-1-4471-5307-8_2'
    },
    {
      citation: 'Curran HJ, Gaffuri P, Pitz WJ, Westbrook CK. A comprehensive modeling study of n-heptane oxidation (1998) & iso-octane oxidation (2002). Combustion and Flame 114:149–177 & 129:253–280.',
      role: 'Foundational 25-Class Alkane Rate Rule Hierarchy'
    },
    {
      citation: 'Blurock ES. Reaction: System for modeling chemical reactions (J. Chem. Inf. Comput. Sci. 1995;35:607–616) & Detailed mechanism generation I/II (Energy & Fuels 2004;18:106–128).',
      role: 'Original REACTION / REACT System Architecture Papers'
    }
  ];

  public readonly mersinBibtex: string = [
    '@article{Mersin2014Hexadecane,',
    '  author  = {Mersin, Ismail E. and Blurock, Edward S. and Soyhan, Hakan S. and Konnov, Alexander A.},',
    '  title   = {Hexadecane mechanisms: Comparison of hand-generated and automatically generated with pathways},',
    '  journal = {Fuel},',
    '  volume  = {115},',
    '  pages   = {132--144},',
    '  year    = {2014},',
    '  doi     = {10.1016/j.fuel.2013.06.055}',
    '}'
  ].join('\n');

  constructor(
    private authService: AuthService,
    private router: Router,
    private snackBar: MatSnackBar
  ) {}

  public copyBibtex(): void {
    navigator.clipboard?.writeText(this.mersinBibtex).then(() => {
      this.snackBar.open('BibTeX citation copied to clipboard', 'Dismiss', { duration: 2500 });
    }).catch(() => {
      this.snackBar.open('Select and copy the BibTeX block manually', 'Dismiss', { duration: 3000 });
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
