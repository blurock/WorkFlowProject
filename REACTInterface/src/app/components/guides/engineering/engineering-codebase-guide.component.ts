import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { MatToolbarModule } from '@angular/material/toolbar';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';

@Component({
  selector: 'app-engineering-codebase-guide',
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
          <a routerLink="/guide/engineering/codebase-docker" class="active-pillar">02 &bull; Codebase &amp; Docker</a>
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
            <mat-icon>deployed_code</mat-icon>
            AI Modernization Deep-Dive &bull; Pillar 02
          </span>
          <h1>Codebase Reorganization: Multi-Stage Docker, Legacy C/C++98 Toolchains &amp; Cloud Run</h1>
          <p class="eng-lead">
            How decades-old Unix C (<code>REACT</code>) and C++98 (<code>AnalysisDevelop</code> + <code>REACTION</code>)
            build trees were reorganized into deterministic multi-stage Ubuntu 22.04 Docker images, wrapped with
            Node.js 20 orchestrators, and deployed scale-to-zero on Google Cloud Run.
          </p>
          <div class="eng-meta-pills">
            <span>Docker BuildKit</span>
            <span>Ubuntu 22.04 Multi-Stage</span>
            <span>GCC / G++ (C &amp; C++98)</span>
            <span>Node.js 20 Runtime</span>
            <span>Non-Root UID 10001</span>
            <span>Google Cloud Build &amp; Run</span>
          </div>
        </section>

        <!-- Architectural SVG Diagram -->
        <section class="diagram-card">
          <div class="diagram-header">
            <h2><mat-icon>layers</mat-icon> Dual Multi-Stage Container Build &amp; Cloud Run Delivery Pipeline</h2>
            <span>Source Code &rarr; Native Static Archives &rarr; Slim Non-Root OCI Runtime Images</span>
          </div>
          <div class="diagram-scroll">
            <svg viewBox="0 0 980 330" width="100%" role="img" aria-label="Multi-stage Docker build pipeline for REACTCLOUD 2-stage and ANALYSISCLOUD 3-stage containers deploying to Google Cloud Run">
              <defs>
                <marker id="dk-arr-blue" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto">
                  <path d="M 0 1 L 9 5 L 0 9 z" fill="#1d4ed8"></path>
                </marker>
                <marker id="dk-arr-teal" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto">
                  <path d="M 0 1 L 9 5 L 0 9 z" fill="#0f766e"></path>
                </marker>
              </defs>

              <!-- TOP TRACK: REACTCLOUD (2-Stage) -->
              <text x="20" y="24" fill="#1e3a8a" font-size="12" font-weight="800">PIPELINE A &mdash; REACTCLOUD/Dockerfile (2-Stage Build)</text>

              <rect x="20" y="34" width="270" height="114" rx="12" fill="#eff6ff" stroke="#1d4ed8" stroke-width="2"></rect>
              <text x="155" y="56" text-anchor="middle" fill="#1e3a8a" font-size="11.5" font-weight="700">Stage 1: c-builder (Ubuntu 22.04)</text>
              <text x="34" y="76" fill="#334155" font-size="10">&bull; build-essential, make, tcsh, libtirpc-dev</text>
              <text x="34" y="92" fill="#334155" font-size="10">&bull; make all &amp; make runsetup (REACTROOT)</text>
              <text x="34" y="108" fill="#334155" font-size="10">&bull; Produces /opt/react/bin/chemdb + lib/*.a</text>
              <text x="34" y="124" fill="#64748b" font-size="9.5">Compilers discarded after this stage</text>

              <line x1="290" y1="91" x2="352" y2="91" stroke="#1d4ed8" stroke-width="2.4" marker-end="url(#dk-arr-blue)"></line>
              <text x="321" y="81" text-anchor="middle" fill="#1d4ed8" font-size="9" font-weight="700">COPY</text>
              <text x="321" y="104" text-anchor="middle" fill="#475569" font-size="8.8">bin/data</text>

              <rect x="358" y="34" width="320" height="114" rx="12" fill="#ffffff" stroke="#1d4ed8" stroke-width="2"></rect>
              <text x="518" y="56" text-anchor="middle" fill="#0f172a" font-size="11.5" font-weight="700">Stage 2: Slim Runtime (Non-Root UID 10001)</text>
              <text x="372" y="76" fill="#334155" font-size="10">&bull; Node.js 20 + GNU time (CPU/RSS metering) + libtirpc3</text>
              <text x="372" y="92" fill="#334155" font-size="10">&bull; npm ci --omit=dev in /opt/react/orchestrator</text>
              <text x="372" y="108" fill="#334155" font-size="10">&bull; USER react:react &bull; EXPOSE 8080 &bull; entrypoint.sh</text>
              <text x="372" y="124" fill="#1d4ed8" font-size="9.5" font-weight="700">Zero compilers &bull; Minimal attack surface</text>

              <line x1="678" y1="91" x2="740" y2="91" stroke="#1d4ed8" stroke-width="2.4" marker-end="url(#dk-arr-blue)"></line>

              <rect x="746" y="34" width="216" height="114" rx="12" fill="#0f172a" stroke="#38bdf8" stroke-width="1.8"></rect>
              <text x="854" y="60" text-anchor="middle" fill="#ffffff" font-size="12" font-weight="700">Cloud Run: reactcloud</text>
              <text x="854" y="80" text-anchor="middle" fill="#7dd3fc" font-size="10">Artifact Registry (europe-west1)</text>
              <text x="854" y="100" text-anchor="middle" fill="#cbd5e1" font-size="9.8">cloudbuild.yaml &bull; Scale-to-Zero</text>
              <text x="854" y="118" text-anchor="middle" fill="#cbd5e1" font-size="9.8">Serves /api/** via Hosting rewrite</text>

              <!-- BOTTOM TRACK: ANALYSISCLOUD (3-Stage) -->
              <text x="20" y="180" fill="#115e59" font-size="12" font-weight="800">PIPELINE B &mdash; ANALYSISCLOUD/Dockerfile (3-Stage Cached C + C++98 Build)</text>

              <rect x="20" y="190" width="206" height="122" rx="12" fill="#f0fdfa" stroke="#0f766e" stroke-width="2"></rect>
              <text x="123" y="212" text-anchor="middle" fill="#115e59" font-size="11" font-weight="700">Stage 1: react-libs-builder</text>
              <text x="32" y="232" fill="#334155" font-size="9.8">&bull; Builds REACT C headers</text>
              <text x="32" y="248" fill="#334155" font-size="9.8">&bull; Exports lib/*.a, genh/,</text>
              <text x="32" y="264" fill="#334155" font-size="9.8">  genc/, standard/ &amp; data/</text>
              <text x="32" y="286" fill="#0f766e" font-size="9.2" font-weight="700">Cached across C++ edits</text>

              <line x1="226" y1="251" x2="256" y2="251" stroke="#0f766e" stroke-width="2.2" marker-end="url(#dk-arr-teal)"></line>

              <rect x="262" y="190" width="224" height="122" rx="12" fill="#f0fdfa" stroke="#0f766e" stroke-width="2"></rect>
              <text x="374" y="212" text-anchor="middle" fill="#115e59" font-size="11" font-weight="700">Stage 2: analysis-builder</text>
              <text x="274" y="232" fill="#334155" font-size="9.8">&bull; Compiles AnalysisDevelop .a</text>
              <text x="274" y="248" fill="#334155" font-size="9.8">&bull; Compiles REACTION .a libs</text>
              <text x="274" y="264" fill="#334155" font-size="9.8">&bull; Links master Reaction.exe</text>
              <text x="274" y="280" fill="#334155" font-size="9.8">&bull; Stamps SHA-256 build ID</text>
              <text x="274" y="298" fill="#64748b" font-size="9">Zero libgdbm linkage</text>

              <line x1="486" y1="251" x2="516" y2="251" stroke="#0f766e" stroke-width="2.2" marker-end="url(#dk-arr-teal)"></line>

              <rect x="522" y="190" width="194" height="122" rx="12" fill="#ffffff" stroke="#0f766e" stroke-width="2"></rect>
              <text x="619" y="212" text-anchor="middle" fill="#0f172a" font-size="11" font-weight="700">Stage 3: Slim Runtime</text>
              <text x="534" y="232" fill="#334155" font-size="9.8">&bull; Node 20 + libstdc++6</text>
              <text x="534" y="248" fill="#334155" font-size="9.8">&bull; Reaction.exe + data/</text>
              <text x="534" y="264" fill="#334155" font-size="9.8">&bull; analysis orchestrator</text>
              <text x="534" y="280" fill="#334155" font-size="9.8">&bull; Non-root runtime user</text>
              <text x="534" y="298" fill="#0f766e" font-size="9.2" font-weight="700">EXPOSE 8086</text>

              <line x1="716" y1="251" x2="740" y2="251" stroke="#0f766e" stroke-width="2.2" marker-end="url(#dk-arr-teal)"></line>

              <rect x="746" y="190" width="216" height="122" rx="12" fill="#0f172a" stroke="#2dd4bf" stroke-width="1.8"></rect>
              <text x="854" y="216" text-anchor="middle" fill="#ffffff" font-size="12" font-weight="700">Cloud Run: analysiscloud</text>
              <text x="854" y="236" text-anchor="middle" fill="#5eead4" font-size="10">Artifact Registry (europe-west1)</text>
              <text x="854" y="256" text-anchor="middle" fill="#cbd5e1" font-size="9.8">cloudbuild.analysis.yaml</text>
              <text x="854" y="274" text-anchor="middle" fill="#cbd5e1" font-size="9.8">Serves /api/analysis/**</text>
              <text x="854" y="292" text-anchor="middle" fill="#94a3b8" font-size="9.2">Stateless &bull; GCS-backed .save</text>
            </svg>
          </div>
        </section>

        <!-- Engineering Details -->
        <section class="eng-section">
          <h2 class="eng-section-title"><mat-icon>build_circle</mat-icon> Reorganizing Legacy Scientific C/C++ for Containers</h2>
          <div class="detail-grid-2">
            <article class="detail-card card-accent-blue">
              <h3><mat-icon>link</mat-icon> Cross-Linking C &amp; C++98 Dependency Trees</h3>
              <p>
                <code>ANALYSISCLOUD</code> depends directly on compiled static libraries and generated headers from
                <code>REACTCLOUD</code>. Previously this relied on fragile, host-specific symlinks and manually curated
                environment variables (<code>REACTROOT</code>, <code>CodeBaseRoot</code>, <code>ANALYSIS_BASE</code>).
              </p>
              <ul>
                <li><strong>Deterministic build order:</strong> Stage 1 builds <code>REACT</code> static archives (<code>lib/*.a</code>, <code>genh/</code>, <code>genc/</code>); Stage 2 builds <code>AnalysisDevelop</code> (<code>libCommBuffer.a</code>, <code>libDbase.a</code>, <code>libGraphCycle.a</code>, <code>libFullSystem.a</code>), then <code>REACTION</code> (<code>libMolecule.a</code>, <code>libMechanism.a</code>, <code>libMechanismGraph.a</code>), and links <code>Reaction.exe</code>.</li>
                <li><strong>Modern glibc portability:</strong> Updated legacy RPC/XDR dependencies to <code>libtirpc</code> and <code>libnsl</code> on Ubuntu 22.04 and resolved strict C++98 pointer-cast and template diagnostics.</li>
              </ul>
            </article>

            <article class="detail-card card-accent-teal">
              <h3><mat-icon>speed</mat-icon> BuildKit Layer Caching &amp; Engine Provenance</h3>
              <p>
                Compiling hundreds of C++ files on every edit would slow iteration to a crawl. The 3-stage Dockerfile is
                deliberately layered around volatility boundaries.
              </p>
              <ul>
                <li><strong>Layered COPY strategy:</strong> <code>AnalysisDevelop</code> is copied and compiled <em>before</em> <code>REACTION</code>, so chemistry code edits reuse cached core archives.</li>
                <li><strong>Cryptographic binary stamping:</strong> After linking <code>Reaction.exe</code>, the builder writes <code>sha256sum</code> to <code>/opt/analysis/bin/engine-build-id.txt</code> so every AnalysisSuite run knows its exact binary provenance.</li>
                <li><strong>Hardened runtime image:</strong> Compilers, headers, and build tools stay behind in builder stages; the runtime executes as unprivileged user <code>uid 10001</code>.</li>
              </ul>
            </article>

            <article class="detail-card card-accent-purple">
              <h3><mat-icon>terminal</mat-icon> Isolated Subprocess Execution &amp; Cache Hygiene</h3>
              <p>
                Legacy binaries expect to read/write files in the current working directory. In a multi-tenant web
                service, concurrent requests running in a shared folder would immediately corrupt each other.
              </p>
              <ul>
                <li><strong>Ephemeral per-job sandboxes:</strong> Every request executes inside a freshly created <code>/tmp</code> work directory that is cleaned up after artifact collection.</li>
                <li><strong>Input-hash caching &amp; output contracts:</strong> SHA-256 input fingerprinting isolates cached runs, while declarative Task Output Catalogs ensure only genuine generated files are collected back to GCS.</li>
                <li><strong>Native CLI parity:</strong> <code>./run_analysis_cli.sh</code> lets developers run arbitrary <code>Reaction.exe</code> commands locally against any template or workspace without rebuilding Docker images.</li>
              </ul>
            </article>

            <article class="detail-card card-accent-amber">
              <h3><mat-icon>cloud_upload</mat-icon> Local Parity &amp; Google Cloud Build CI/CD</h3>
              <p>
                Developers can iterate rapidly on macOS/Linux localhost and deploy identical Linux containers to Europe
                Cloud Run with a single command.
              </p>
              <ul>
                <li><strong>One-command local stack:</strong> <code>./start_react_stack.sh --all</code> launches both Node.js orchestrators (ports 8085 &amp; 8086), Ketcher Standalone (4002), and Angular dev server (4200).</li>
                <li><strong>Docker Compose &amp; Cloud Build:</strong> <code>cloudbuild.yaml</code> and <code>cloudbuild.analysis.yaml</code> build images in Google Cloud Build (free-tier worker, <code>DOCKER_BUILDKIT=1</code>) and push to <code>europe-west1-docker.pkg.dev</code>.</li>
                <li><strong>Scale-to-zero economics:</strong> Stateless Cloud Run containers spin up on demand for compute jobs and scale back to zero instances when idle.</li>
              </ul>
            </article>
          </div>
        </section>

        <!-- Build Artifacts Reference Table -->
        <section class="eng-section">
          <h2 class="eng-section-title"><mat-icon>inventory_2</mat-icon> Container &amp; Build Configuration Map</h2>
          <div class="spec-table-wrap">
            <table>
              <thead>
                <tr>
                  <th>File / Script</th>
                  <th>Role in Build &amp; Runtime Lifecycle</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td><code>REACTCLOUD/Dockerfile</code></td>
                  <td>2-stage Ubuntu 22.04 build compiling <code>chemdb</code> + C libraries and packaging Node.js 20 Orchestrator + GNU <code>time</code> under <code>uid 10001</code>.</td>
                </tr>
                <tr>
                  <td><code>ANALYSISCLOUD/Dockerfile</code></td>
                  <td>3-stage Ubuntu 22.04 build cross-linking <code>REACT</code>, <code>AnalysisDevelop</code>, and <code>REACTION</code> into zero-GDBM <code>Reaction.exe</code> + Node.js 20 Orchestrator.</td>
                </tr>
                <tr>
                  <td><code>cloudbuild.yaml</code> / <code>cloudbuild.analysis.yaml</code></td>
                  <td>Cloud Build pipelines with <code>DOCKER_BUILDKIT=1</code> pushing OCI images to Artifact Registry (<code>europe-west1</code>).</td>
                </tr>
                <tr>
                  <td><code>start_react_stack.sh</code> / <code>start_analysis_stack.sh</code></td>
                  <td>Unified local development launcher managing native binaries, orchestrators, Ketcher, Angular frontend, and health checks.</td>
                </tr>
                <tr>
                  <td><code>run_analysis_cli.sh</code></td>
                  <td>Local terminal utility running <code>Reaction.exe</code> interactively against GCS templates or user project <code>.save</code> workspaces.</td>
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
              <h3>How AI Accelerated Codebase Reorganization &amp; Dockerization</h3>
              <p>
                Containerizing multi-decade C and C++98 scientific software typically stalls on subtle compiler flags,
                missing system libraries, cross-repository include paths, and macOS/Linux differences. AI audited the
                Makefiles, introduced modern <code>libtirpc</code> compatibility, eliminated legacy <code>libgdbm</code>
                linkage from <code>AnalysisDevelop</code>, authored both multi-stage Dockerfiles and Cloud Build configs,
                and verified every static archive assertion automatically.
                <a href="https://github.com/blurock/WorkFlowProject/wiki/REACTCLOUD" target="_blank" rel="noopener noreferrer">
                  See the engineering history on GitHub Wiki &rarr;
                </a>
              </p>
            </div>
          </div>
        </section>

        <!-- Pillar Pager -->
        <nav class="pillar-pager" aria-label="Engineering series navigation">
          <a routerLink="/guide/engineering/user-interface" class="pager-link">
            <mat-icon>arrow_back</mat-icon> Prev: 01 &bull; User Interface
          </a>
          <a routerLink="/guide/engineering/cloud-data" class="pager-link">
            Next: 03 &bull; Cloud Data Migration <mat-icon>arrow_forward</mat-icon>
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
export class EngineeringCodebaseGuideComponent {}
