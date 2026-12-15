import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { MatToolbarModule } from '@angular/material/toolbar';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';

@Component({
  selector: 'app-engineering-ops-guide',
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
          <a routerLink="/guide/engineering/user-interface">01 &bull; UI</a>
          <a routerLink="/guide/engineering/codebase-docker">02 &bull; Codebase &amp; Docker</a>
          <a routerLink="/guide/engineering/cloud-data">03 &bull; Cloud Data</a>
          <a routerLink="/guide/engineering/production-ops" class="active-pillar">04 &bull; Production Ops</a>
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
            <mat-icon>security</mat-icon>
            AI Modernization Deep-Dive &bull; Pillar 04
          </span>
          <h1>Production Operations: Zero-Trust Auth, Compute/RAM Metering, Quotas &amp; GDPR Lifecycle</h1>
          <p class="eng-lead">
            How single-user laboratory binaries were hardened into a multi-tenant public cloud platform with Firebase
            OAuth/JWT verification, real-time GNU <code>time</code>/RSS compute metering, interactive runaway-process
            watchdogs, Admin Auth&harr;Firestore&harr;Storage sync auditing, and GDPR compliance.
          </p>
          <div class="eng-meta-pills">
            <span>Firebase Auth &amp; Admin SDK</span>
            <span>Bearer JWT &amp; RBAC</span>
            <span>GNU time / Peak RSS Metering</span>
            <span>Tiered Fair-Use Quotas</span>
            <span>Interactive Job Watchdog</span>
            <span>GDPR Export &amp; Deletion</span>
          </div>
        </section>

        <!-- Architectural SVG Diagram -->
        <section class="diagram-card">
          <div class="diagram-header">
            <h2><mat-icon>verified_user</mat-icon> Zero-Trust Request Admission, Metering &amp; Governance Pipeline</h2>
            <span>Every Compute Request Passes Through 5 Automated Security &amp; Resource Gates</span>
          </div>
          <div class="diagram-scroll">
            <svg viewBox="0 0 980 315" width="100%" role="img" aria-label="Zero-trust request pipeline from Firebase Auth JWT validation through Quota Gate, Monitored Process Execution, Firestore Usage Ledger, and GDPR Admin Sync Audit">
              <defs>
                <marker id="op-arr-blue" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto">
                  <path d="M 0 1 L 9 5 L 0 9 z" fill="#1d4ed8"></path>
                </marker>
                <marker id="op-arr-purple" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto">
                  <path d="M 0 1 L 9 5 L 0 9 z" fill="#6d28d9"></path>
                </marker>
                <marker id="op-arr-teal" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto">
                  <path d="M 0 1 L 9 5 L 0 9 z" fill="#0f766e"></path>
                </marker>
              </defs>

              <!-- Gate 1: Identity -->
              <rect x="14" y="24" width="174" height="156" rx="12" fill="#eff6ff" stroke="#1d4ed8" stroke-width="2"></rect>
              <rect x="14" y="24" width="174" height="34" rx="12" fill="#1d4ed8"></rect>
              <rect x="14" y="44" width="174" height="14" fill="#1d4ed8"></rect>
              <text x="101" y="45" text-anchor="middle" fill="#ffffff" font-size="11.2" font-weight="700">1. Identity &amp; Auth</text>
              <text x="26" y="76" fill="#334155" font-size="9.8">&bull; Google / GitHub OAuth</text>
              <text x="26" y="93" fill="#334155" font-size="9.8">&bull; Email + Verification</text>
              <text x="26" y="110" fill="#334155" font-size="9.8">&bull; Signed Bearer JWT</text>
              <text x="26" y="127" fill="#334155" font-size="9.8">&bull; GDPR Consent Gate</text>
              <text x="26" y="156" fill="#1d4ed8" font-size="9.2" font-weight="700">Firebase Auth SDK</text>

              <line x1="188" y1="102" x2="216" y2="102" stroke="#1d4ed8" stroke-width="2.2" marker-end="url(#op-arr-blue)"></line>

              <!-- Gate 2: JWT + RBAC -->
              <rect x="222" y="24" width="176" height="156" rx="12" fill="#f5f3ff" stroke="#6d28d9" stroke-width="2"></rect>
              <rect x="222" y="24" width="176" height="34" rx="12" fill="#6d28d9"></rect>
              <rect x="222" y="44" width="176" height="14" fill="#6d28d9"></rect>
              <text x="310" y="45" text-anchor="middle" fill="#ffffff" font-size="11.2" font-weight="700">2. Token &amp; RBAC</text>
              <text x="234" y="76" fill="#334155" font-size="9.8">&bull; verifyIdToken() check</text>
              <text x="234" y="93" fill="#334155" font-size="9.8">&bull; Blocklist / Authorized</text>
              <text x="234" y="110" fill="#334155" font-size="9.8">&bull; email_verified check</text>
              <text x="234" y="127" fill="#334155" font-size="9.8">&bull; researcher vs. admin</text>
              <text x="234" y="156" fill="#6d28d9" font-size="9.2" font-weight="700">Firebase Admin SDK</text>

              <line x1="398" y1="102" x2="426" y2="102" stroke="#6d28d9" stroke-width="2.2" marker-end="url(#op-arr-purple)"></line>

              <!-- Gate 3: Quota Admission -->
              <rect x="432" y="24" width="178" height="156" rx="12" fill="#fffbeb" stroke="#d97706" stroke-width="2"></rect>
              <rect x="432" y="24" width="178" height="34" rx="12" fill="#d97706"></rect>
              <rect x="432" y="44" width="178" height="14" fill="#d97706"></rect>
              <text x="521" y="45" text-anchor="middle" fill="#ffffff" font-size="11.2" font-weight="700">3. Quota Admission</text>
              <text x="444" y="76" fill="#334155" font-size="9.8">&bull; Tier: Free / Academic</text>
              <text x="444" y="93" fill="#334155" font-size="9.8">&bull; Daily &amp; Monthly wall-s</text>
              <text x="444" y="110" fill="#334155" font-size="9.8">&bull; Concurrency cap (1-4)</text>
              <text x="444" y="127" fill="#334155" font-size="9.8">&bull; GCS byte allowance</text>
              <text x="444" y="156" fill="#b45309" font-size="9.2" font-weight="700">usage-metering.js</text>

              <line x1="610" y1="102" x2="638" y2="102" stroke="#0f766e" stroke-width="2.2" marker-end="url(#op-arr-teal)"></line>

              <!-- Gate 4: Monitored Runner -->
              <rect x="644" y="24" width="178" height="156" rx="12" fill="#f0fdfa" stroke="#0f766e" stroke-width="2"></rect>
              <rect x="644" y="24" width="178" height="34" rx="12" fill="#0f766e"></rect>
              <rect x="644" y="44" width="178" height="14" fill="#0f766e"></rect>
              <text x="733" y="45" text-anchor="middle" fill="#ffffff" font-size="11.2" font-weight="700">4. Job Watchdog</text>
              <text x="656" y="76" fill="#334155" font-size="9.8">&bull; GNU time / Peak RSS</text>
              <text x="656" y="93" fill="#334155" font-size="9.8">&bull; Soft continuation ask</text>
              <text x="656" y="110" fill="#334155" font-size="9.8">&bull; Stall/runaway detect</text>
              <text x="656" y="127" fill="#334155" font-size="9.8">&bull; SIGTERM/SIGKILL grp</text>
              <text x="656" y="156" fill="#0f766e" font-size="9.2" font-weight="700">job-control.js</text>

              <line x1="822" y1="102" x2="848" y2="102" stroke="#0f766e" stroke-width="2.2" marker-end="url(#op-arr-teal)"></line>

              <!-- Gate 5: Telemetry -->
              <rect x="854" y="24" width="112" height="156" rx="12" fill="#0f172a" stroke="#38bdf8" stroke-width="1.8"></rect>
              <text x="910" y="54" text-anchor="middle" fill="#ffffff" font-size="11" font-weight="700">5. Ledger</text>
              <text x="910" y="80" text-anchor="middle" fill="#7dd3fc" font-size="9.5">CPU &amp; Wall-s</text>
              <text x="910" y="98" text-anchor="middle" fill="#7dd3fc" font-size="9.5">Peak RAM MB</text>
              <text x="910" y="116" text-anchor="middle" fill="#cbd5e1" font-size="9.5">Job History</text>
              <text x="910" y="134" text-anchor="middle" fill="#cbd5e1" font-size="9.5">UI Quota Pill</text>
              <text x="910" y="160" text-anchor="middle" fill="#5eead4" font-size="9" font-weight="700">Firestore</text>

              <!-- Bottom Governance Bar -->
              <rect x="14" y="204" width="952" height="94" rx="14" fill="#ffffff" stroke="#cbd5e1" stroke-width="2"></rect>
              <text x="34" y="228" fill="#0f172a" font-size="12" font-weight="800">GOVERNANCE, SECURITY RULES &amp; GDPR LIFECYCLE PLANE</text>

              <rect x="34" y="240" width="290" height="44" rx="8" fill="#f8fafc" stroke="#cbd5e1"></rect>
              <text x="179" y="258" text-anchor="middle" fill="#1e3a8a" font-size="10.5" font-weight="700">Audited firestore.rules &amp; storage.rules</text>
              <text x="179" y="274" text-anchor="middle" fill="#475569" font-size="9.3">Immutable quotas/consent &bull; Zero direct GCS writes</text>

              <rect x="344" y="240" width="292" height="44" rx="8" fill="#f8fafc" stroke="#cbd5e1"></rect>
              <text x="490" y="258" text-anchor="middle" fill="#5b21b6" font-size="10.5" font-weight="700">GDPR Self-Service (account-lifecycle.js)</text>
              <text x="490" y="274" text-anchor="middle" fill="#475569" font-size="9.3">Consent log &bull; JSON export &bull; Full erasure</text>

              <rect x="656" y="240" width="290" height="44" rx="8" fill="#f8fafc" stroke="#cbd5e1"></rect>
              <text x="801" y="258" text-anchor="middle" fill="#0f766e" font-size="10.5" font-weight="700">Admin Identity &amp; Storage Sync Audit</text>
              <text x="801" y="274" text-anchor="middle" fill="#475569" font-size="9.3">Detects &amp; purges Auth &harr; Firestore &harr; GCS drift</text>
            </svg>
          </div>
        </section>

        <!-- Technical Breakdown -->
        <section class="eng-section">
          <h2 class="eng-section-title"><mat-icon>admin_panel_settings</mat-icon> Multi-Tenant Security, Metering &amp; Operations</h2>
          <div class="detail-grid-2">
            <article class="detail-card card-accent-blue">
              <h3><mat-icon>fingerprint</mat-icon> Zero-Trust Auth &amp; Security Rules</h3>
              <p>
                Authentication uses <strong>Firebase Authentication</strong> (Google OAuth 2.0, GitHub OAuth, and
                Email/Password) with mandatory email verification before compute endpoints unlock.
              </p>
              <ul>
                <li><strong>Server-side token verification:</strong> Express middleware validates every <code>Authorization: Bearer &lt;JWT&gt;</code> via Firebase Admin SDK and checks live block/authorization status.</li>
                <li><strong>Red-team audited rules:</strong> <code>firestore.rules</code> enforces strict schema validation and prevents users from elevating their own <code>role</code>, <code>tier</code>, or <code>usage</code> fields; <code>storage.rules</code> denies all direct client writes.</li>
              </ul>
            </article>

            <article class="detail-card card-accent-amber">
              <h3><mat-icon>speed</mat-icon> Compute Wall-Time, CPU &amp; Peak RAM Metering</h3>
              <p>
                Running native C/C++ chemical kinetics on shared cloud infrastructure requires precise resource
                accounting to prevent cost spikes or noisy-neighbor memory exhaustion.
              </p>
              <ul>
                <li><strong>OS-level telemetry:</strong> <code>usage-metering.js</code> wraps executions with GNU <code>time</code> / process metrics to capture exact wall-clock seconds, user/sys CPU time, and peak resident set size (RSS MB).</li>
                <li><strong>Tiered admission control:</strong> Enforces daily/monthly wall-time caps, single-job hard timeouts, concurrent job slots, and GCS storage budgets across <strong>Free</strong>, <strong>Academic</strong>, and <strong>Contract</strong> tiers.</li>
                <li><strong>Live UI transparency:</strong> The Dashboard Quota Pill updates immediately after each job finishes and lets researchers request tier upgrades in-app.</li>
              </ul>
            </article>

            <article class="detail-card card-accent-teal">
              <h3><mat-icon>timer</mat-icon> Soft Checkpoints &amp; Runaway Process Watchdogs</h3>
              <p>
                Complex hydrocarbon generation (such as C<sub>10</sub>&ndash;C<sub>16</sub> low-temperature pathways) can
                legitimately run for minutes, whereas a bad reaction rule can loop indefinitely.
              </p>
              <ul>
                <li><strong>Interactive continuation prompts:</strong> <code>job-control.js</code> pauses at a soft checkpoint and prompts the user in the browser to confirm continuing, separating intentional long runs from abandoned sessions.</li>
                <li><strong>Deterministic teardown:</strong> Stall/no-output detectors and hard-limit timers terminate entire subprocess trees cleanly and release concurrency slots immediately.</li>
              </ul>
            </article>

            <article class="detail-card card-accent-purple">
              <h3><mat-icon>gavel</mat-icon> GDPR Lifecycle &amp; Auth&harr;Firestore&harr;GCS Sync</h3>
              <p>
                Hosted in EU (<code>europe-west1</code>), the platform implements full GDPR user rights and operational
                hygiene for administrators.
              </p>
              <ul>
                <li><strong>Self-service data rights:</strong> <code>account-lifecycle.js</code> and <code>account-routes.js</code> power first-login Privacy/Terms consent, one-click JSON account data export, and complete account erasure.</li>
                <li><strong>Cross-store drift detection:</strong> The Admin User Administration Console runs an <strong>Identity &amp; Storage Sync Audit</strong> comparing Firebase Auth UIDs, Firestore profiles, and GCS <code>users/&#123;uid&#125;/</code> prefixes to clean orphaned data safely.</li>
                <li><strong>Automated log pruning:</strong> <code>POST /api/logs/prune</code> and single-job delete remove expired execution logs across Firestore and GCS in lockstep.</li>
              </ul>
            </article>
          </div>
        </section>

        <!-- Operational Modules Table -->
        <section class="eng-section">
          <h2 class="eng-section-title"><mat-icon>checklist</mat-icon> Operations, Security &amp; Compliance Modules</h2>
          <div class="spec-table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Module / Artifact</th>
                  <th>Scope</th>
                  <th>Verified Capabilities</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td><code>usage-metering.js</code> + <code>usage-metering.test.js</code></td>
                  <td>REACTCLOUD &amp; ANALYSISCLOUD</td>
                  <td>Tier resolution, daily/monthly wall-time &amp; peak RSS accounting, concurrency &amp; storage admission gates.</td>
                </tr>
                <tr>
                  <td><code>job-control.js</code> + <code>job-control.test.js</code></td>
                  <td>Both Orchestrators</td>
                  <td>Interactive soft-timeout continuation, stall detection, cancellation API, and process-group termination.</td>
                </tr>
                <tr>
                  <td><code>account-lifecycle.js</code> + <code>account-lifecycle.test.js</code></td>
                  <td>REACTCLOUD (11/11 tests)</td>
                  <td>GDPR consent tracking, full JSON data export, cascading Auth + Firestore + GCS deletion, and orphan cleanup.</td>
                </tr>
                <tr>
                  <td><code>user-admin-routes.js</code> + <code>UserAdministrationComponent</code></td>
                  <td>Admin Panel</td>
                  <td>Live tier/quota editing, affiliation &amp; purpose review, Identity/Storage Sync Audit, and Danger Zone deletion.</td>
                </tr>
                <tr>
                  <td><code>firestore.rules</code> &amp; <code>storage.rules</code></td>
                  <td>Firebase Platform</td>
                  <td>Audited rule sets protecting system catalogs, quota ledgers, GDPR consent records, and server-only GCS writes.</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <!-- AI Role Reflection -->
        <section class="eng-section">
          <div class="ai-role-box">
            <div class="ai-box-icon"><mat-icon>auto_awesome</mat-icon></div>
            <div>
              <h3>How AI Accelerated Production Operations &amp; Security</h3>
              <p>
                Taking research software from "runs on my laptop" to a GDPR-compliant, metered, multi-tenant cloud
                service is often the hardest 80% of software engineering. AI implemented the Express JWT middleware,
                GNU <code>time</code>/RSS metering, interactive watchdog protocols, unit test suites, admin dashboards,
                and security-rule audits step by step under Dr. Blurock's operational requirements &mdash; turning a
                solo-researcher project into a maintainable production service.
                <a href="https://github.com/blurock/WorkFlowProject/wiki/REACTCLOUD" target="_blank" rel="noopener noreferrer">
                  Read the full prompt chronicle on GitHub Wiki &rarr;
                </a>
              </p>
            </div>
          </div>
        </section>

        <!-- Pillar Pager -->
        <nav class="pillar-pager" aria-label="Engineering series navigation">
          <a routerLink="/guide/engineering/cloud-data" class="pager-link">
            <mat-icon>arrow_back</mat-icon> Prev: 03 &bull; Cloud Data Migration
          </a>
          <a routerLink="/guide/accounts" class="pager-link">
            View User-Facing Account Tiers &amp; Limits <mat-icon>workspace_premium</mat-icon>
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
export class EngineeringOpsGuideComponent {}
