import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { MatToolbarModule } from '@angular/material/toolbar';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';

@Component({
  selector: 'app-engineering-ui-guide',
  standalone: true,
  imports: [CommonModule, RouterLink, MatToolbarModule, MatButtonModule, MatIconModule],
  styleUrls: ['./engineering-guide.shared.scss'],
  template: `
    <div class="eng-guide-shell">
      <!-- Top Series Toolbar -->
      <mat-toolbar class="eng-toolbar">
        <a routerLink="/landing" class="brand-link">
          <mat-icon>science</mat-icon>
          <span>REACTCLOUD</span>
        </a>
        <nav class="series-nav" aria-label="Engineering deep-dive series">
          <a routerLink="/guide/engineering/user-interface" class="active-pillar">01 &bull; UI</a>
          <a routerLink="/guide/engineering/codebase-docker">02 &bull; Codebase &amp; Docker</a>
          <a routerLink="/guide/engineering/cloud-data">03 &bull; Cloud Data</a>
          <a routerLink="/guide/engineering/production-ops">04 &bull; Production Ops</a>
        </nav>
        <span class="spacer"></span>
        <a mat-stroked-button routerLink="/landing" class="back-btn">
          <mat-icon>arrow_back</mat-icon> Landing Page
        </a>
      </mat-toolbar>

      <main class="eng-content">
        <!-- Hero -->
        <section class="eng-hero">
          <span class="eng-eyebrow">
            <mat-icon>web</mat-icon>
            AI Modernization Deep-Dive &bull; Pillar 01
          </span>
          <h1>User Interface: From Unix CLI &amp; .prg Scripts to Angular 18 + Ketcher Studio</h1>
          <p class="eng-lead">
            How terminal-driven <code>chemdb</code> commands, manual <code>.sdf</code> text authoring, and
            <code>tcsh</code> / <code>.prg</code> batch workflows were transformed into a reactive, browser-based
            chemistry workbench served at zero idle compute cost via Firebase Hosting CDN.
          </p>
          <div class="eng-meta-pills">
            <span>Angular 18 Standalone</span>
            <span>TypeScript 5.5</span>
            <span>Angular Material 18</span>
            <span>Ketcher 2D Standalone</span>
            <span>RxJS 7.8 &amp; Signals</span>
            <span>Firebase Hosting CDN</span>
          </div>
        </section>

        <!-- Architectural SVG Diagram -->
        <section class="diagram-card">
          <div class="diagram-header">
            <h2><mat-icon>schema</mat-icon> Frontend Component, Service &amp; Edge Routing Architecture</h2>
            <span>Browser SPA &rarr; Firebase Hosting Rewrites &rarr; Dual Cloud Run Orchestrators</span>
          </div>
          <div class="diagram-scroll">
            <svg viewBox="0 0 980 315" width="100%" role="img" aria-label="Frontend SPA architecture connecting Angular 18 components, Ketcher 2D editor, services, Firebase Hosting CDN, and Cloud Run APIs">
              <defs>
                <marker id="ui-arr-blue" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto">
                  <path d="M 0 1 L 9 5 L 0 9 z" fill="#1d4ed8"></path>
                </marker>
                <marker id="ui-arr-teal" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto">
                  <path d="M 0 1 L 9 5 L 0 9 z" fill="#0f766e"></path>
                </marker>
                <marker id="ui-arr-purple" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto">
                  <path d="M 0 1 L 9 5 L 0 9 z" fill="#6d28d9"></path>
                </marker>
              </defs>

              <!-- Box 1: Browser Angular 18 SPA -->
              <rect x="14" y="16" width="446" height="284" rx="14" fill="#f8fafc" stroke="#1d4ed8" stroke-width="2"></rect>
              <rect x="14" y="16" width="446" height="40" rx="14" fill="#1d4ed8"></rect>
              <rect x="14" y="42" width="446" height="14" fill="#1d4ed8"></rect>
              <text x="237" y="41" text-anchor="middle" fill="#ffffff" font-size="13.5" font-weight="700">Browser Client &mdash; REACTInterface (Angular 18 + Material)</text>

              <!-- Presentation Components -->
              <rect x="28" y="68" width="206" height="106" rx="10" fill="#ffffff" stroke="#bfdbfe"></rect>
              <text x="131" y="88" text-anchor="middle" fill="#1e3a8a" font-size="11.5" font-weight="700">Standalone UI Modules</text>
              <text x="40" y="106" fill="#334155" font-size="10.2">&bull; TaskDashboardComponent</text>
              <text x="40" y="122" fill="#334155" font-size="10.2">&bull; Mechanism &amp; Pathway Editors</text>
              <text x="40" y="138" fill="#334155" font-size="10.2">&bull; AnalysisSuite Workspace &amp; Paths</text>
              <text x="40" y="154" fill="#334155" font-size="10.2">&bull; Admin, Logs &amp; Quota Meter</text>

              <!-- Ketcher Iframe -->
              <rect x="246" y="68" width="200" height="106" rx="10" fill="#f5f3ff" stroke="#c4b5fd"></rect>
              <text x="346" y="88" text-anchor="middle" fill="#5b21b6" font-size="11.5" font-weight="700">Ketcher 2D Editor (/ketcher)</text>
              <text x="258" y="106" fill="#334155" font-size="10.2">&bull; Co-hosted static bundle</text>
              <text x="258" y="122" fill="#334155" font-size="10.2">&bull; SDF / Molfile V2000 I/O</text>
              <text x="258" y="138" fill="#334155" font-size="10.2">&bull; Meta-atom &amp; radical editing</text>
              <text x="258" y="154" fill="#334155" font-size="10.2">&bull; Atom-correspondence bridge</text>

              <!-- Service Layer -->
              <rect x="28" y="188" width="418" height="98" rx="10" fill="#ffffff" stroke="#cbd5e1"></rect>
              <text x="237" y="207" text-anchor="middle" fill="#0f172a" font-size="11.5" font-weight="700">Typed Domain &amp; API Service Layer (Signals + RxJS)</text>
              <text x="42" y="226" fill="#334155" font-size="10">&bull; ReactCloudApiService &amp; AnalysisSuiteService (Bearer JWT HTTP)</text>
              <text x="42" y="242" fill="#334155" font-size="10">&bull; JobMonitorService (polling, live logs, soft-checkpoint dialogs)</text>
              <text x="42" y="258" fill="#334155" font-size="10">&bull; ExistenceCheckService &amp; ChemStructureParserService (3-step Read-Check-Store)</text>
              <text x="42" y="274" fill="#334155" font-size="10">&bull; AuthService &amp; UserQuotaService (Firebase Auth + live allowance pill)</text>

              <!-- Arrow SPA -> CDN -->
              <line x1="460" y1="158" x2="512" y2="158" stroke="#1d4ed8" stroke-width="2.5" marker-end="url(#ui-arr-blue)"></line>
              <text x="486" y="146" text-anchor="middle" fill="#1d4ed8" font-size="9.5" font-weight="700">HTTPS</text>
              <text x="486" y="172" text-anchor="middle" fill="#475569" font-size="9">+ JWT</text>

              <!-- Box 2: Firebase Hosting CDN -->
              <rect x="518" y="48" width="186" height="220" rx="14" fill="#fffbeb" stroke="#d97706" stroke-width="2"></rect>
              <rect x="518" y="48" width="186" height="40" rx="14" fill="#d97706"></rect>
              <rect x="518" y="74" width="186" height="14" fill="#d97706"></rect>
              <text x="611" y="73" text-anchor="middle" fill="#ffffff" font-size="12.5" font-weight="700">Firebase Hosting CDN</text>

              <rect x="530" y="100" width="162" height="58" rx="8" fill="#ffffff" stroke="#fde68a"></rect>
              <text x="611" y="118" text-anchor="middle" fill="#92400e" font-size="10.8" font-weight="700">Static Edge Assets ($0)</text>
              <text x="611" y="134" text-anchor="middle" fill="#475569" font-size="9.5">SPA bundles + /ketcher/**</text>
              <text x="611" y="148" text-anchor="middle" fill="#475569" font-size="9.5">CSP / SAMEORIGIN headers</text>

              <rect x="530" y="170" width="162" height="84" rx="8" fill="#ffffff" stroke="#fde68a"></rect>
              <text x="611" y="188" text-anchor="middle" fill="#92400e" font-size="10.8" font-weight="700">Reverse-Proxy Rewrites</text>
              <text x="611" y="206" text-anchor="middle" fill="#334155" font-size="9.6">/api/** &rarr; reactcloud</text>
              <text x="611" y="222" text-anchor="middle" fill="#334155" font-size="9.6">/api/analysis/** &rarr; analysis</text>
              <text x="611" y="238" text-anchor="middle" fill="#64748b" font-size="9.2">/** &rarr; /index.html (SPA)</text>

              <!-- Arrows CDN -> Cloud Run -->
              <line x1="704" y1="120" x2="756" y2="96" stroke="#1d4ed8" stroke-width="2.2" marker-end="url(#ui-arr-blue)"></line>
              <line x1="704" y1="205" x2="756" y2="224" stroke="#0f766e" stroke-width="2.2" marker-end="url(#ui-arr-teal)"></line>

              <!-- Box 3a: REACTCLOUD -->
              <rect x="762" y="34" width="204" height="112" rx="12" fill="#eff6ff" stroke="#1d4ed8" stroke-width="2"></rect>
              <text x="864" y="60" text-anchor="middle" fill="#1e3a8a" font-size="12" font-weight="700">REACTCLOUD API</text>
              <text x="864" y="79" text-anchor="middle" fill="#475569" font-size="10">Cloud Run (europe-west1)</text>
              <text x="864" y="98" text-anchor="middle" fill="#334155" font-size="10">Node 20 + Express + chemdb</text>
              <text x="864" y="116" text-anchor="middle" fill="#1d4ed8" font-size="9.5" font-weight="700">/api/** &bull; Catalogs &amp; Gen</text>

              <!-- Box 3b: ANALYSISCLOUD -->
              <rect x="762" y="170" width="204" height="112" rx="12" fill="#f0fdfa" stroke="#0f766e" stroke-width="2"></rect>
              <text x="864" y="196" text-anchor="middle" fill="#115e59" font-size="12" font-weight="700">ANALYSISCLOUD API</text>
              <text x="864" y="215" text-anchor="middle" fill="#475569" font-size="10">Cloud Run (europe-west1)</text>
              <text x="864" y="234" text-anchor="middle" fill="#334155" font-size="10">Node 20 + Reaction.exe</text>
              <text x="864" y="252" text-anchor="middle" fill="#0f766e" font-size="9.5" font-weight="700">/api/analysis/** &bull; .save</text>
            </svg>
          </div>
        </section>

        <!-- Technical Breakdown -->
        <section class="eng-section">
          <h2 class="eng-section-title"><mat-icon>architecture</mat-icon> Key Frontend Engineering Decisions</h2>
          <div class="detail-grid-2">
            <article class="detail-card card-accent-blue">
              <h3><mat-icon>view_quilt</mat-icon> Declarative Task Registry Replacing CLI Scripts</h3>
              <p>
                Historically, running <code>chemdb</code> or <code>Reaction.exe</code> required memorizing positional
                command arguments and writing multi-line <code>.prg</code> or <code>tcsh</code> scripts. In
                <code>REACTInterface</code>, every task is described declaratively in
                <code>TaskCategoryRegistryService</code> and <code>CommandTemplatesRegistry</code>.
              </p>
              <ul>
                <li><strong>Structured input validation:</strong> Form controls verify molecules, substructures, and pathway sets before submitting a single API call.</li>
                <li><strong>Reusable structure picker:</strong> <code>DatabaseStructureSelectorComponent</code> queries both System and Personal catalogs with instant filtering.</li>
                <li><strong>Consistent preview UX:</strong> Shared one-line summary patterns toggle expandable cards for dense kinetic parameters and thermodynamics.</li>
              </ul>
            </article>

            <article class="detail-card card-accent-purple">
              <h3><mat-icon>hexagon</mat-icon> Co-Hosted Ketcher 2D &amp; Chemical Alignment</h3>
              <p>
                Rather than running a separate Node server for 2D structure drawing in production, the build pipeline
                (<code>npm run build:hosting</code>) bundles Ketcher Standalone directly into
                <code>dist/reactinterface/browser/ketcher/</code> on Firebase Hosting.
              </p>
              <ul>
                <li><strong>Bidirectional SDF/Molfile sync:</strong> Extracts clean V2000 structures and injects legacy meta-atom / radical annotations automatically.</li>
                <li><strong>Reaction pattern alignment:</strong> Dedicated services (<code>AtomCorrespondenceService</code>, <code>ReactiveCenterService</code>, <code>ReactionPatternAlignmentService</code>) map reactant-to-product atom indices visually.</li>
                <li><strong>3-Step Read-Check-Store:</strong> <code>ExistenceCheckService</code> detects collisions against System/Personal catalogs before writing.</li>
              </ul>
            </article>

            <article class="detail-card card-accent-teal">
              <h3><mat-icon>monitor_heart</mat-icon> Reactive Job Monitoring &amp; Output Parsing</h3>
              <p>
                Combustion mechanism generation (e.g., <em>n</em>-decane or hexadecane) can take several minutes and emit
                thousands of lines of native C/C++ stdout. The UI treats execution as an observable, interactive lifecycle.
              </p>
              <ul>
                <li><strong>Live status &amp; continuation checkpoints:</strong> <code>JobMonitorService</code> tracks running jobs, displays real-time elapsed time, and surfaces interactive continuation prompts before soft timeouts terminate long legitimate runs.</li>
                <li><strong>Typed output parsers:</strong> <code>ExecutionOutputParserService</code> and <code>TaskOutputParserService</code> transform raw engine stdout into clickable molecule previews, reaction tables, and downloadable artifact bundles.</li>
                <li><strong>Graph &amp; path diagnostics:</strong> Dedicated AnalysisSuite views render bipartite species-reaction paths, dead-end species, cycles, and interactive <code>.prg</code> command output.</li>
              </ul>
            </article>

            <article class="detail-card card-accent-amber">
              <h3><mat-icon>bolt</mat-icon> Edge-Cached Static Delivery &amp; Security Headers</h3>
              <p>
                <code>firebase.json</code> decouples static web browsing from backend Cloud Run compute so opening the
                app, reading documentation, or drawing molecules in Ketcher never cold-starts a container.
              </p>
              <ul>
                <li><strong>Immutable hashed bundles:</strong> <code>Cache-Control: public, max-age=31536000, immutable</code> for JS/CSS/fonts; <code>no-cache</code> on <code>index.html</code> for instant releases.</li>
                <li><strong>Hardened HTTP headers:</strong> <code>X-Frame-Options: SAMEORIGIN</code> (allowing same-origin Ketcher iframe while blocking clickjacking), <code>X-Content-Type-Options: nosniff</code>, and <code>strict-origin-when-cross-origin</code>.</li>
                <li><strong>Single-origin API routing:</strong> Rewrites map <code>/api/**</code> and <code>/api/analysis/**</code> cleanly to Cloud Run without browser CORS preflight overhead.</li>
              </ul>
            </article>
          </div>
        </section>

        <!-- Module Reference Table -->
        <section class="eng-section">
          <h2 class="eng-section-title"><mat-icon>code</mat-icon> Representative Frontend Modules &amp; Responsibilities</h2>
          <div class="spec-table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Module / Service</th>
                  <th>Technology Pattern</th>
                  <th>Engineering Responsibility</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td><code>ReactCloudApiService</code> / <code>AnalysisSuiteService</code></td>
                  <td>Angular <code>HttpClient</code> + Firebase ID Token</td>
                  <td>Typed REST clients attaching fresh Bearer JWTs to every <code>/api/**</code> and <code>/api/analysis/**</code> call.</td>
                </tr>
                <tr>
                  <td><code>JobMonitorService</code></td>
                  <td>Angular Signals + RxJS Polling</td>
                  <td>Tracks active background jobs, triggers soft-timeout continuation UI, and refreshes user quota metrics upon completion.</td>
                </tr>
                <tr>
                  <td><code>ExistenceCheckService</code></td>
                  <td>3-Step Read-Check-Store Workflow</td>
                  <td>Validates candidate molecules, substructures, and reactions against merged System/Personal catalogs before persistence.</td>
                </tr>
                <tr>
                  <td><code>ChemStructureParserService</code></td>
                  <td>Pure TypeScript SDF/Molfile Parser</td>
                  <td>Parses chemical connectivity tables, validates atom labels, and bridges Ketcher output to REACTCLOUD formats.</td>
                </tr>
                <tr>
                  <td><code>MechanismPathwaysService</code> / <code>MechanismPathSetsService</code></td>
                  <td>Typed Domain State &amp; Ordering</td>
                  <td>Manages multi-stage oxidation pathway sequences (e.g., <code>StandardLowTemperatureHexadecaneV1</code>) for automated submechanism generation.</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <!-- AI Co-Engineering Reflection -->
        <section class="eng-section">
          <div class="ai-role-box">
            <div class="ai-box-icon"><mat-icon>auto_awesome</mat-icon></div>
            <div>
              <h3>How AI Accelerated the User Interface</h3>
              <p>
                Building an Angular 18 + Material SPA with embedded Ketcher 2D chemistry editing, custom SDF/pattern
                parsers, bipartite mechanism graph viewers, and responsive layouts from scratch would typically require
                months of dedicated frontend engineering. Through iterative prompts guided by Dr. Blurock's chemical
                domain workflows, AI scaffolded, styled, refactored, and unit-tested (<code>*.spec.ts</code>) the entire
                frontend while keeping every interaction faithful to the underlying <code>chemdb</code> and
                <code>Reaction.exe</code> semantics.
                <a href="https://github.com/blurock/WorkFlowProject/wiki/REACTCLOUD" target="_blank" rel="noopener noreferrer">
                  Read the prompt chronicle on GitHub Wiki &rarr;
                </a>
              </p>
            </div>
          </div>
        </section>

        <!-- Pillar Pager -->
        <nav class="pillar-pager" aria-label="Engineering series navigation">
          <a routerLink="/landing" class="pager-link">
            <mat-icon>home</mat-icon> Back to Landing Page
          </a>
          <a routerLink="/guide/engineering/codebase-docker" class="pager-link">
            Next: 02 &bull; Codebase Reorganization &amp; Docker <mat-icon>arrow_forward</mat-icon>
          </a>
        </nav>
      </main>

      <footer class="eng-footer">
        <span>REACTCLOUD &amp; AnalysisSuite &bull; Software Engineering Deep-Dive</span>
        <a routerLink="/landing">Home</a>
        <a routerLink="/guide/accounts">Account Tiers</a>
        <a routerLink="/guide/storage">Storage Guide</a>
        <a routerLink="/privacy">Privacy</a>
        <a routerLink="/terms">Terms</a>
      </footer>
    </div>
  `
})
export class EngineeringUiGuideComponent {}
