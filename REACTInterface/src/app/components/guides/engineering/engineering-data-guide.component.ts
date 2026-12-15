import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { MatToolbarModule } from '@angular/material/toolbar';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';

@Component({
  selector: 'app-engineering-data-guide',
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
          <a routerLink="/guide/engineering/cloud-data" class="active-pillar">03 &bull; Cloud Data</a>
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
            <mat-icon>storage</mat-icon>
            AI Modernization Deep-Dive &bull; Pillar 03
          </span>
          <h1>Cloud Data Migration: From libgdbm &amp; Flat Files to Firestore Overlays, GCS &amp; .save Workspaces</h1>
          <p class="eng-lead">
            How single-machine binary <code>libgdbm</code> (<code>.dbf</code>) databases and local filesystem trees were
            replaced with partitioned multi-tenant Firestore System/Personal overlay catalogs, server-mediated Google Cloud
            Storage artifacts, and deterministic, self-contained AnalysisSuite <code>.save</code> state snapshots.
          </p>
          <div class="eng-meta-pills">
            <span>Cloud Firestore</span>
            <span>System + Personal Overlays</span>
            <span>Google Cloud Storage</span>
            <span>Zero-GDBM C++ Runtime</span>
            <span>Versioned .save Engine</span>
            <span>Native .sdf/.rxn/.inp Import</span>
          </div>
        </section>

        <!-- Architectural SVG Diagram -->
        <section class="diagram-card">
          <div class="diagram-header">
            <h2><mat-icon>account_tree</mat-icon> Multi-Tenant Catalog Overlay, Transfer &amp; .save State Engine</h2>
            <span>Firestore Scoped Resolution &rarr; Translator / Bundler &rarr; Versioned GCS .save Snapshots</span>
          </div>
          <div class="diagram-scroll">
            <svg viewBox="0 0 980 320" width="100%" role="img" aria-label="Cloud data architecture showing Firestore System and Personal catalog overlay, GCS artifact store, REACT-to-AnalysisSuite translator, and self-contained versioned .save workspaces">
              <defs>
                <marker id="dm-arr-blue" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto">
                  <path d="M 0 1 L 9 5 L 0 9 z" fill="#1d4ed8"></path>
                </marker>
                <marker id="dm-arr-teal" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto">
                  <path d="M 0 1 L 9 5 L 0 9 z" fill="#0f766e"></path>
                </marker>
                <marker id="dm-arr-amber" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto">
                  <path d="M 0 1 L 9 5 L 0 9 z" fill="#d97706"></path>
                </marker>
              </defs>

              <!-- Column 1: Firestore Overlay + GCS -->
              <rect x="14" y="16" width="318" height="176" rx="14" fill="#eff6ff" stroke="#1d4ed8" stroke-width="2"></rect>
              <rect x="14" y="16" width="318" height="36" rx="14" fill="#1d4ed8"></rect>
              <rect x="14" y="38" width="318" height="14" fill="#1d4ed8"></rect>
              <text x="173" y="39" text-anchor="middle" fill="#ffffff" font-size="12.5" font-weight="700">Cloud Firestore &mdash; Scoped Overlay Catalog</text>

              <rect x="26" y="62" width="142" height="72" rx="8" fill="#ffffff" stroke="#bfdbfe"></rect>
              <text x="97" y="80" text-anchor="middle" fill="#1e3a8a" font-size="10.8" font-weight="700">System Baseline</text>
              <text x="97" y="96" text-anchor="middle" fill="#475569" font-size="9.5">Read-only curated IDs</text>
              <text x="97" y="110" text-anchor="middle" fill="#475569" font-size="9.5">Molecules, Patterns,</text>
              <text x="97" y="124" text-anchor="middle" fill="#475569" font-size="9.5">Pathways &amp; Thermo</text>

              <rect x="178" y="62" width="142" height="72" rx="8" fill="#ffffff" stroke="#99f6e4"></rect>
              <text x="249" y="80" text-anchor="middle" fill="#115e59" font-size="10.8" font-weight="700">Personal Overlay</text>
              <text x="249" y="96" text-anchor="middle" fill="#475569" font-size="9.5">User-writable IDs</text>
              <text x="249" y="110" text-anchor="middle" fill="#475569" font-size="9.5">Isolated per UID +</text>
              <text x="249" y="124" text-anchor="middle" fill="#475569" font-size="9.5">Temp Session Store</text>

              <rect x="26" y="142" width="294" height="38" rx="8" fill="#ffffff" stroke="#93c5fd"></rect>
              <text x="173" y="160" text-anchor="middle" fill="#0f172a" font-size="10.5" font-weight="700">scoped-db-resolver.js</text>
              <text x="173" y="173" text-anchor="middle" fill="#475569" font-size="9.3">Partitioned ID ranges + merged classification index</text>

              <!-- GCS Artifact Bucket -->
              <rect x="14" y="206" width="318" height="100" rx="14" fill="#fffbeb" stroke="#d97706" stroke-width="2"></rect>
              <text x="173" y="229" text-anchor="middle" fill="#92400e" font-size="12" font-weight="700">Google Cloud Storage (GCS)</text>
              <text x="28" y="249" fill="#334155" font-size="10">&bull; Generated artifacts: .sdf, .mech, .thm, .lst, logs</text>
              <text x="28" y="266" fill="#334155" font-size="10">&bull; Versioned .save snapshots: users/&#123;uid&#125;/analysis/</text>
              <text x="28" y="283" fill="#92400e" font-size="9.5" font-weight="700">&bull; storage.rules: allow write: if false (server-only)</text>

              <!-- Arrow Col 1 -> Col 2 -->
              <line x1="332" y1="104" x2="386" y2="136" stroke="#1d4ed8" stroke-width="2.3" marker-end="url(#dm-arr-blue)"></line>
              <line x1="332" y1="252" x2="386" y2="210" stroke="#d97706" stroke-width="2.3" marker-end="url(#dm-arr-amber)"></line>

              <!-- Column 2: Translation & Import Bridge -->
              <rect x="392" y="64" width="234" height="196" rx="14" fill="#ffffff" stroke="#0f766e" stroke-width="2"></rect>
              <rect x="392" y="64" width="234" height="36" rx="14" fill="#0f766e"></rect>
              <rect x="392" y="86" width="234" height="14" fill="#0f766e"></rect>
              <text x="509" y="87" text-anchor="middle" fill="#ffffff" font-size="12" font-weight="700">Transfer &amp; Import Bridge</text>

              <rect x="406" y="112" width="206" height="62" rx="8" fill="#f0fdfa" stroke="#99f6e4"></rect>
              <text x="509" y="130" text-anchor="middle" fill="#115e59" font-size="10.5" font-weight="700">react-to-analysis-translator.js</text>
              <text x="509" y="146" text-anchor="middle" fill="#334155" font-size="9.5">Auto-bundles referenced REACT</text>
              <text x="509" y="160" text-anchor="middle" fill="#334155" font-size="9.5">molecules into .sdf before ReadRxn</text>

              <rect x="406" y="184" width="206" height="62" rx="8" fill="#f8fafc" stroke="#cbd5e1"></rect>
              <text x="509" y="202" text-anchor="middle" fill="#0f172a" font-size="10.5" font-weight="700">native-import-helper.js</text>
              <text x="509" y="218" text-anchor="middle" fill="#334155" font-size="9.5">Ingests external .sdf, .rxn, .inp,</text>
              <text x="509" y="232" text-anchor="middle" fill="#334155" font-size="9.5">InstanceSet &amp; .prg into .save</text>

              <!-- Arrow Col 2 -> Col 3 -->
              <line x1="626" y1="162" x2="674" y2="162" stroke="#0f766e" stroke-width="2.5" marker-end="url(#dm-arr-teal)"></line>

              <!-- Column 3: Self-Contained .save Engine -->
              <rect x="680" y="24" width="286" height="276" rx="14" fill="#f0fdfa" stroke="#0f766e" stroke-width="2"></rect>
              <rect x="680" y="24" width="286" height="36" rx="14" fill="#115e59"></rect>
              <rect x="680" y="46" width="286" height="14" fill="#115e59"></rect>
              <text x="823" y="47" text-anchor="middle" fill="#ffffff" font-size="12" font-weight="700">Self-Contained .save Workspace</text>

              <rect x="694" y="72" width="258" height="66" rx="8" fill="#ffffff" stroke="#99f6e4"></rect>
              <text x="823" y="90" text-anchor="middle" fill="#0f172a" font-size="10.8" font-weight="700">analysis-state-store.js</text>
              <text x="823" y="106" text-anchor="middle" fill="#334155" font-size="9.6">Downloads vN.save from GCS &rarr; /tmp</text>
              <text x="823" y="122" text-anchor="middle" fill="#0f766e" font-size="9.6" font-weight="700">Commits immutable vN+1.save back</text>

              <rect x="694" y="148" width="258" height="72" rx="8" fill="#ffffff" stroke="#99f6e4"></rect>
              <text x="823" y="166" text-anchor="middle" fill="#115e59" font-size="10.8" font-weight="700">Reaction.exe (Zero Network IPC)</text>
              <text x="823" y="182" text-anchor="middle" fill="#334155" font-size="9.5">SetWorkspaceResolver() reads solely</text>
              <text x="823" y="196" text-anchor="middle" fill="#334155" font-size="9.5">from .save Instances &amp; Attributes</text>
              <text x="823" y="210" text-anchor="middle" fill="#b91c1c" font-size="9.3" font-weight="700">Missing item &rarr; clean [WorkspaceError]</text>

              <rect x="694" y="230" width="258" height="56" rx="8" fill="#0f172a"></rect>
              <text x="823" y="250" text-anchor="middle" fill="#5eead4" font-size="10.5" font-weight="700">Version Lineage: v0 &rarr; v1 &rarr; v2</text>
              <text x="823" y="268" text-anchor="middle" fill="#cbd5e1" font-size="9.5">100% deterministic &bull; Rollback-safe</text>
            </svg>
          </div>
        </section>

        <!-- Technical Breakdown -->
        <section class="eng-section">
          <h2 class="eng-section-title"><mat-icon>dns</mat-icon> Core Data Architecture Patterns</h2>
          <div class="detail-grid-2">
            <article class="detail-card card-accent-blue">
              <h3><mat-icon>layers</mat-icon> Scoped System + Personal Firestore Overlay</h3>
              <p>
                Every researcher needs read access to the curated chemical reference library without risking corruption
                for other users, while simultaneously adding custom fuels, substructures, and reaction rules.
              </p>
              <ul>
                <li><strong>Partitioned ID ranges:</strong> <code>scoped-db-resolver.js</code> assigns non-overlapping numeric ID bands to System baseline objects vs. Personal user objects so merged catalogs never collide.</li>
                <li><strong>Classification index merging:</strong> Hierarchical trees (molecules, substructures, reaction patterns, mechanisms) merge System + Personal entries dynamically per authenticated UID.</li>
                <li><strong>Integrity verification:</strong> <code>admin-integrity.js</code> and <code>db-backup-routes.js</code> verify catalog invariants and provide JSON snapshot export/restore.</li>
              </ul>
            </article>

            <article class="detail-card card-accent-teal">
              <h3><mat-icon>save</mat-icon> Retiring libgdbm (.dbf) for Pure .save Workspaces</h3>
              <p>
                Legacy <code>REACTION</code> relied on GNU DBM (<code>libgdbm</code> <code>.dbf</code> files) on local
                disks, which do not scale across stateless Cloud Run containers. Rather than adding fragile runtime HTTP
                callbacks inside C++, we returned to the original philosophy of self-contained workspace state.
              </p>
              <ul>
                <li><strong>C++ workspace resolver:</strong> <code>Molecule.cc</code> (<code>SetWorkspaceResolver</code>) resolves molecules directly against in-memory <code>.save</code> <code>Instances</code> &amp; <code>Attributes</code> with zero runtime socket/HTTP calls.</li>
                <li><strong>Clean error contracts:</strong> Missing elements emit structured <code>[WorkspaceError]</code> markers caught by <code>analysis-runner.js</code> and returned clearly to the user.</li>
                <li><strong>Transfer-time auto-bundling:</strong> When transferring standalone reactions from REACT, the orchestrator automatically fetches referenced molecules and bundles them into <code>.sdf</code> before <code>ReadRxn</code>.</li>
              </ul>
            </article>

            <article class="detail-card card-accent-purple">
              <h3><mat-icon>hourglass_top</mat-icon> Ephemeral Temp Sessions &amp; Native File Import</h3>
              <p>
                Exploratory mechanism generation creates hundreds of intermediate radical structures that should not
                permanently clutter a user's curated catalog until explicitly promoted.
              </p>
              <ul>
                <li><strong>Temporary molecule store:</strong> <code>temp-molecule-store.js</code> and <code>session-housekeeping.js</code> isolate draft generated species per session and reclaim stale temporary data automatically.</li>
                <li><strong>Native AnalysisSuite importer:</strong> <code>native-import-helper.js</code> ingests legacy/external <code>.sdf</code>, <code>.rxn</code>, <code>.inp</code> (<code>InstanceSet</code>), and <code>.prg</code> bundles (such as <code>C1CO</code> or <code>barbieri</code> datasets) directly into versioned <code>.save</code> workspaces.</li>
              </ul>
            </article>

            <article class="detail-card card-accent-amber">
              <h3><mat-icon>lock</mat-icon> Server-Mediated GCS &amp; Zero Direct Client Writes</h3>
              <p>
                Binary files, <code>.mech</code> outputs, execution logs, and <code>.save</code> snapshots live in Google
                Cloud Storage under strictly namespaced per-user prefixes (<code>users/&#123;uid&#125;/...</code>).
              </p>
              <ul>
                <li><strong>Hardened storage rules:</strong> <code>storage.rules</code> sets <code>allow write: if false;</code> across all client paths; every write flows through authenticated Node.js orchestrators via <code>&#64;google-cloud/storage</code> so quota accounting cannot be bypassed.</li>
                <li><strong>Single-job &amp; bulk pruning:</strong> Coordinated 5-step <code>hardDeleteJobRecord</code> removes both Firestore job metadata and matching GCS log/artifact prefixes atomically.</li>
              </ul>
            </article>
          </div>
        </section>

        <!-- Data Store Reference Table -->
        <section class="eng-section">
          <h2 class="eng-section-title"><mat-icon>table_chart</mat-icon> Storage Engine &amp; Module Matrix</h2>
          <div class="spec-table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Data Domain</th>
                  <th>Backing Store</th>
                  <th>Key Orchestrator Modules &amp; Tests</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>Curated + Personal Chemical Catalogs</td>
                  <td>Cloud Firestore (System + Personal overlay)</td>
                  <td><code>scoped-db-resolver.js</code>, <code>scoped-db-resolver.test.js</code>, <code>admin-integrity.js</code></td>
                </tr>
                <tr>
                  <td>Draft Generated Species</td>
                  <td>Firestore Temp Session Collections</td>
                  <td><code>temp-molecule-store.js</code>, <code>temp-molecule-store.test.js</code>, <code>session-housekeeping.js</code></td>
                </tr>
                <tr>
                  <td>Mechanism Artifacts &amp; Execution Logs</td>
                  <td>GCS + Firestore <code>users/&#123;uid&#125;/jobs</code></td>
                  <td><code>server.js</code>, <code>analysis-log-writer.js</code>, <code>db-backup-routes.js</code></td>
                </tr>
                <tr>
                  <td>AnalysisSuite Versioned Workspaces</td>
                  <td>GCS Versioned <code>.save</code> Snapshots</td>
                  <td><code>analysis-state-store.js</code>, <code>react-to-analysis-translator.js</code>, <code>native-import-helper.js</code> (22/22 unit tests)</td>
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
              <h3>How AI Accelerated the Cloud Data Migration</h3>
              <p>
                Migrating legacy C/C++ scientific persistence to multi-tenant cloud storage requires touching every layer
                simultaneously: C++ serialization classes, Node.js translation services, Firestore schema design, GCS
                lifecycle scripts, and security rules. Guided step by step by Dr. Blurock's domain constraints (including
                the strategic pivot to strictly self-contained <code>.save</code> workspaces), AI audited every legacy
                <code>libgdbm</code> and deprecated collection reference, authored unit tests across all stores, and
                shipped safe cleanup tooling.
                <a href="https://github.com/blurock/WorkFlowProject/wiki/REACTCLOUD" target="_blank" rel="noopener noreferrer">
                  Explore the migration chronicle on GitHub Wiki &rarr;
                </a>
              </p>
            </div>
          </div>
        </section>

        <!-- Pillar Pager -->
        <nav class="pillar-pager" aria-label="Engineering series navigation">
          <a routerLink="/guide/engineering/codebase-docker" class="pager-link">
            <mat-icon>arrow_back</mat-icon> Prev: 02 &bull; Codebase &amp; Docker
          </a>
          <a routerLink="/guide/engineering/production-ops" class="pager-link">
            Next: 04 &bull; Production Operations <mat-icon>arrow_forward</mat-icon>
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
export class EngineeringDataGuideComponent {}
