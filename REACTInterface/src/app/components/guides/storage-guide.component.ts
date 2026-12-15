import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { MatToolbarModule } from '@angular/material/toolbar';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';

@Component({
  selector: 'app-storage-guide',
  standalone: true,
  imports: [CommonModule, RouterLink, MatToolbarModule, MatButtonModule, MatIconModule],
  template: `
    <div class="guide-shell">
      <mat-toolbar color="primary" class="guide-toolbar">
        <a routerLink="/landing" class="brand-link">
          <mat-icon>science</mat-icon>
          <span>REACTCLOUD &amp; AnalysisSuite</span>
        </a>
        <span class="spacer"></span>
        <a mat-button routerLink="/guide/accounts">Account Tiers &amp; Limits</a>
        <a mat-button routerLink="/privacy">Privacy</a>
        <a mat-button routerLink="/terms">Terms</a>
        <a mat-stroked-button routerLink="/landing" class="back-btn">
          <mat-icon>arrow_back</mat-icon> Sign In / Home
        </a>
      </mat-toolbar>

      <div class="rc-storage-guide">
        <!-- Hero -->
        <section class="rcs-hero">
          <span class="rcs-eyebrow">Chemist's Guide &bull; How Your Data Is Organized</span>
          <h1>Where Your Chemical Data Lives in REACT &amp; AnalysisSuite</h1>
          <p>
            Think of your cloud account as a digital chemistry laboratory with four distinct spaces: a searchable
            <strong>Chemical Catalog</strong>, a folder of downloadable <strong>Chemistry Files</strong>, an automatic
            <strong>Lab Notebook of Execution Logs</strong>, and dedicated <strong>AnalysisSuite Workbenches</strong>
            where you load and analyze mechanisms.
          </p>
          <div class="rcs-hero-pills">
            <a class="rcs-nav-pill" routerLink="/landing">Sign In / Open Studio</a>
            <a class="rcs-nav-pill" routerLink="/guide/accounts">View Account Tiers &amp; Limits &rarr;</a>
          </div>
        </section>

        <!-- Visual Map -->
        <section class="rcs-section">
          <div class="rcs-section-head">
            <h2>Your Digital Chemistry Lab at a Glance</h2>
            <p>REACT holds your searchable chemical catalog, generated files, and run logs. Whenever you want to analyze a mechanism or reaction set in depth, you transfer it onto a self-contained AnalysisSuite workbench.</p>
          </div>
          <div class="rcs-diagram-card">
            <div class="rcs-diagram-scroll">
              <svg class="rcs-diagram-svg" viewBox="0 0 980 540" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Architecture diagram of REACT storage spaces transferring into AnalysisSuite workspace">
                <defs>
                  <marker id="ang-arrow-purple" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                    <path d="M 0 1 L 10 5 L 0 9 z" fill="#6d28d9" />
                  </marker>
                </defs>
                <!-- REACT Container -->
                <rect x="14" y="14" width="600" height="476" rx="16" fill="#f8fafc" stroke="#cbd5e1" stroke-width="1.5" />
                <rect x="14" y="14" width="600" height="42" rx="16" fill="#1e3a8a" />
                <rect x="14" y="38" width="600" height="18" fill="#1e3a8a" />
                <text x="34" y="40" fill="#ffffff" font-size="15" font-weight="700" font-family="sans-serif">REACT &mdash; Chemical Knowledge Base, Files &amp; Lab Notebook</text>

                <!-- 1. Chemical Catalog -->
                <rect x="30" y="72" width="568" height="168" rx="12" fill="#ffffff" stroke="#93c5fd" stroke-width="1.5" />
                <text x="46" y="96" fill="#1e3a8a" font-size="14" font-weight="700" font-family="sans-serif">1. Searchable Chemical Catalog (Structured Objects)</text>
                <text x="46" y="114" fill="#64748b" font-size="11.5" font-family="sans-serif">Shared Read-Only System Library  +  Your Private Writable Personal Catalog</text>

                <rect x="46" y="128" width="170" height="42" rx="8" fill="#eff6ff" stroke="#bfdbfe" />
                <text x="58" y="147" fill="#1e40af" font-size="12" font-weight="700" font-family="sans-serif">Molecules</text>
                <text x="58" y="162" fill="#475569" font-size="10.5" font-family="sans-serif">2D/3D graphs, radicals, isomers</text>

                <rect x="228" y="128" width="170" height="42" rx="8" fill="#eff6ff" stroke="#bfdbfe" />
                <text x="240" y="147" fill="#1e40af" font-size="12" font-weight="700" font-family="sans-serif">Substructures</text>
                <text x="240" y="162" fill="#475569" font-size="10.5" font-family="sans-serif">Functional groups &amp; motifs</text>

                <rect x="410" y="128" width="172" height="42" rx="8" fill="#eff6ff" stroke="#bfdbfe" />
                <text x="422" y="147" fill="#1e40af" font-size="12" font-weight="700" font-family="sans-serif">Reaction Patterns</text>
                <text x="422" y="162" fill="#475569" font-size="10.5" font-family="sans-serif">Kinetic templates &amp; atom maps</text>

                <rect x="46" y="182" width="170" height="42" rx="8" fill="#f0fdfa" stroke="#99f6e4" />
                <text x="58" y="201" fill="#0f766e" font-size="12" font-weight="700" font-family="sans-serif">Benson Tables</text>
                <text x="58" y="216" fill="#475569" font-size="10.5" font-family="sans-serif">Cp, H, S group additivity data</text>

                <rect x="228" y="182" width="170" height="42" rx="8" fill="#f0fdfa" stroke="#99f6e4" />
                <text x="240" y="201" fill="#0f766e" font-size="12" font-weight="700" font-family="sans-serif">Pathways &amp; Path Sets</text>
                <text x="240" y="216" fill="#475569" font-size="10.5" font-family="sans-serif">Multi-step generation recipes</text>

                <rect x="410" y="182" width="172" height="42" rx="8" fill="#fffbeb" stroke="#f59e0b" stroke-dasharray="4 3" />
                <text x="422" y="201" fill="#92400e" font-size="12" font-weight="700" font-family="sans-serif">Temp Scratch Bench</text>
                <text x="422" y="216" fill="#92400e" font-size="10.5" font-family="sans-serif">Isolated intermediates (24h TTL)</text>

                <!-- 2. Saved Chemistry Files -->
                <rect x="30" y="256" width="320" height="218" rx="12" fill="#ffffff" stroke="#5eead4" stroke-width="1.5" />
                <text x="46" y="280" fill="#0f766e" font-size="14" font-weight="700" font-family="sans-serif">2. Saved Chemistry Files (Cloud Folder)</text>
                <text x="46" y="298" fill="#64748b" font-size="11.5" font-family="sans-serif">Downloadable results &amp; uploads &mdash; never auto-pruned</text>

                <rect x="46" y="312" width="136" height="32" rx="6" fill="#f0fdfa" stroke="#99f6e4" />
                <text x="56" y="332" fill="#115e59" font-size="11.5" font-weight="700" font-family="monospace">*.mech</text>
                <text x="108" y="332" fill="#475569" font-size="10.5" font-family="sans-serif">Mechanisms</text>

                <rect x="194" y="312" width="140" height="32" rx="6" fill="#f0fdfa" stroke="#99f6e4" />
                <text x="204" y="332" fill="#115e59" font-size="11.5" font-weight="700" font-family="monospace">*.sdf</text>
                <text x="248" y="332" fill="#475569" font-size="10.5" font-family="sans-serif">Structures</text>

                <rect x="46" y="352" width="136" height="32" rx="6" fill="#f0fdfa" stroke="#99f6e4" />
                <text x="56" y="372" fill="#115e59" font-size="11.5" font-weight="700" font-family="monospace">*.thm</text>
                <text x="104" y="372" fill="#475569" font-size="10.5" font-family="sans-serif">NASA Thermo</text>

                <rect x="194" y="352" width="140" height="32" rx="6" fill="#f0fdfa" stroke="#99f6e4" />
                <text x="204" y="372" fill="#115e59" font-size="11.5" font-weight="700" font-family="monospace">*.corrs</text>
                <text x="260" y="372" fill="#475569" font-size="10.5" font-family="sans-serif">Name Maps</text>

                <rect x="46" y="392" width="288" height="32" rx="6" fill="#f8fafc" stroke="#cbd5e1" />
                <text x="56" y="412" fill="#334155" font-size="11.5" font-weight="700" font-family="monospace">*.rxn / *.inp / *.zip</text>
                <text x="208" y="412" fill="#475569" font-size="10.5" font-family="sans-serif">Uploads &amp; Backups</text>

                <text x="46" y="454" fill="#0f766e" font-size="11" font-weight="600" font-family="sans-serif">Ready to export to CHEMKIN, Cantera, or AnalysisSuite</text>

                <!-- 3. Execution Logs -->
                <rect x="366" y="256" width="232" height="218" rx="12" fill="#ffffff" stroke="#cbd5e1" stroke-width="1.5" />
                <text x="382" y="280" fill="#334155" font-size="14" font-weight="700" font-family="sans-serif">3. Execution Logs</text>
                <text x="382" y="298" fill="#64748b" font-size="11.5" font-family="sans-serif">Automated Lab Notebook</text>

                <rect x="382" y="314" width="200" height="58" rx="8" fill="#fffbeb" stroke="#fde68a" />
                <text x="392" y="334" fill="#92400e" font-size="11.5" font-weight="700" font-family="sans-serif">Routine / Test Logs</text>
                <text x="392" y="350" fill="#78350f" font-size="10.5" font-family="sans-serif">Kept 2&ndash;7 days; 1-click</text>
                <text x="392" y="363" fill="#78350f" font-size="10.5" font-family="sans-serif">&ldquo;Prune Old Logs&rdquo; cleanup</text>

                <rect x="382" y="384" width="200" height="72" rx="8" fill="#f1f5f9" stroke="#cbd5e1" />
                <text x="392" y="404" fill="#1e293b" font-size="11.5" font-weight="700" font-family="sans-serif">Job History &amp; Audit</text>
                <text x="392" y="420" fill="#475569" font-size="10.5" font-family="sans-serif">Inputs, stdout/stderr, timing</text>
                <text x="392" y="434" fill="#475569" font-size="10.5" font-family="sans-serif">Pruning logs never deletes</text>
                <text x="392" y="447" fill="#475569" font-size="10.5" font-family="sans-serif">saved mechanisms or catalog</text>

                <!-- Transfer Arrows -->
                <path d="M 614 215 L 678 215" stroke="#6d28d9" stroke-width="3" fill="none" marker-end="url(#ang-arrow-purple)" />
                <path d="M 350 360 L 642 360 L 642 232 L 678 232" stroke="#6d28d9" stroke-width="2.2" stroke-dasharray="5 3" fill="none" marker-end="url(#ang-arrow-purple)" />
                <rect x="620" y="160" width="60" height="44" rx="8" fill="#f5f3ff" stroke="#c4b5fd" />
                <text x="650" y="179" text-anchor="middle" fill="#5b21b6" font-size="10" font-weight="700" font-family="sans-serif">Transfer</text>
                <text x="650" y="193" text-anchor="middle" fill="#5b21b6" font-size="9.5" font-family="sans-serif">to Bench</text>

                <!-- AnalysisSuite Workbench -->
                <rect x="686" y="14" width="280" height="476" rx="16" fill="#faf5ff" stroke="#c4b5fd" stroke-width="1.5" />
                <rect x="686" y="14" width="280" height="42" rx="16" fill="#5b21b6" />
                <rect x="686" y="38" width="280" height="18" fill="#5b21b6" />
                <text x="704" y="40" fill="#ffffff" font-size="15" font-weight="700" font-family="sans-serif">AnalysisSuite Workbench</text>

                <rect x="702" y="72" width="248" height="106" rx="12" fill="#ffffff" stroke="#ddd6fe" stroke-width="1.5" />
                <text x="716" y="95" fill="#5b21b6" font-size="13.5" font-weight="700" font-family="sans-serif">4. Self-Contained Project</text>
                <text x="716" y="113" fill="#475569" font-size="11" font-family="sans-serif">No separate analysis database!</text>
                <text x="716" y="131" fill="#475569" font-size="11" font-family="sans-serif">Upload mechanisms, molecules,</text>
                <text x="716" y="146" fill="#475569" font-size="11" font-family="sans-serif">reactions, or native .inp/.sdf</text>
                <text x="716" y="161" fill="#475569" font-size="11" font-family="sans-serif">files directly onto a workbench.</text>

                <rect x="702" y="194" width="248" height="160" rx="12" fill="#ffffff" stroke="#c4b5fd" stroke-width="1.5" />
                <text x="716" y="217" fill="#5b21b6" font-size="13" font-weight="700" font-family="sans-serif">Versioned Snapshots (.save)</text>
                <rect x="718" y="229" width="216" height="28" rx="6" fill="#f5f3ff" stroke="#ddd6fe" />
                <text x="728" y="247" fill="#4c1d95" font-size="11" font-weight="700" font-family="sans-serif">v0 &mdash; Clean Base Template</text>
                <line x1="826" y1="257" x2="826" y2="271" stroke="#8b5cf6" stroke-width="2" />
                <rect x="718" y="271" width="216" height="28" rx="6" fill="#ede9fe" stroke="#a78bfa" />
                <text x="728" y="289" fill="#4c1d95" font-size="11" font-weight="700" font-family="sans-serif">v1 &mdash; Mechanism / Species Loaded</text>
                <line x1="826" y1="299" x2="826" y2="313" stroke="#8b5cf6" stroke-width="2" />
                <rect x="718" y="313" width="216" height="28" rx="6" fill="#ddd6fe" stroke="#7c3aed" />
                <text x="728" y="331" fill="#3b0764" font-size="11" font-weight="700" font-family="sans-serif">v2 &mdash; Refined State (Pin / Rollback)</text>

                <rect x="702" y="370" width="248" height="104" rx="12" fill="#ffffff" stroke="#ddd6fe" stroke-width="1.5" />
                <text x="716" y="393" fill="#5b21b6" font-size="13" font-weight="700" font-family="sans-serif">Interactive Analysis Tools</text>
                <text x="716" y="413" fill="#475569" font-size="11" font-family="sans-serif">&bull; Reaction Pathways &amp; Branches</text>
                <text x="716" y="430" fill="#475569" font-size="11" font-family="sans-serif">&bull; Reaction Cycles &amp; Loops</text>
                <text x="716" y="447" fill="#475569" font-size="11" font-family="sans-serif">&bull; Dead-Ends &amp; End Products</text>
                <text x="716" y="464" fill="#475569" font-size="11" font-family="sans-serif">&bull; Experiment Mode (Read-Only)</text>

                <!-- Legend -->
                <rect x="14" y="502" width="952" height="30" rx="8" fill="#f1f5f9" stroke="#e2e8f0" />
                <circle cx="38" cy="517" r="6" fill="#1d4ed8" />
                <text x="50" y="521" fill="#334155" font-size="11" font-weight="600" font-family="sans-serif">Curated Reference (Read-Only)</text>
                <circle cx="246" cy="517" r="6" fill="#0f766e" />
                <text x="258" y="521" fill="#334155" font-size="11" font-weight="600" font-family="sans-serif">Your Permanent Personal Data</text>
                <circle cx="456" cy="517" r="6" fill="#d97706" />
                <text x="468" y="521" fill="#334155" font-size="11" font-weight="600" font-family="sans-serif">Temporary / Prunable (Scratch &amp; Routine Logs)</text>
                <circle cx="748" cy="517" r="6" fill="#6d28d9" />
                <text x="760" y="521" fill="#334155" font-size="11" font-weight="600" font-family="sans-serif">AnalysisSuite Workspace (.save)</text>
              </svg>
            </div>
            <p class="rcs-diagram-caption"><strong>Figure 1:</strong> Overview of REACT's structured catalogs, downloadable chemistry files, and execution logs feeding into versioned AnalysisSuite workbenches.</p>
          </div>
        </section>

        <!-- 1. REACT Chemical Catalog -->
        <section class="rcs-section">
          <div class="rcs-section-head">
            <h2>1. The REACT Chemical Catalog (Structured Objects)</h2>
            <p>Searchable, indexed chemical records layered as a curated read-only System Library plus your private Personal Catalog.</p>
          </div>
          <div class="rcs-object-grid">
            <div class="rcs-obj-tile"><strong>Molecules</strong><span>Complete species with atom coordinates, bond orders, radical sites, and isomer classifications.</span></div>
            <div class="rcs-obj-tile"><strong>Substructures</strong><span>Reusable functional groups, reactive sites, and meta-atom structural motifs.</span></div>
            <div class="rcs-obj-tile"><strong>Reaction Patterns</strong><span>Elementary reaction templates with reactant/product substructures, atom maps, and kinetics.</span></div>
            <div class="rcs-obj-tile"><strong>Benson Tables</strong><span>Group-additivity values for estimating molar heat capacity (C<sub>p</sub>), enthalpy (&Delta;H), and entropy (S).</span></div>
            <div class="rcs-obj-tile"><strong>Mechanism Pathways</strong><span>Ordered multi-step sequences of reaction pattern classes (e.g., low-temperature alkane oxidation).</span></div>
            <div class="rcs-obj-tile"><strong>Mechanism Path Sets</strong><span>Named collections of pathways grouped to generate or combine full fuel mechanisms reproducibly.</span></div>
          </div>
          <div class="rcs-callout rcs-callout-teal">
            <strong>System vs. Personal &amp; Temporary Scratch:</strong> Think of your Personal Catalog like transparent tracing paper laid over a reference textbook &mdash; you can view <em>Combined</em>, <em>Personal</em>, or <em>System</em> at any time. Intermediate molecules created while testing reaction patterns live on an isolated <strong>Temporary Scratch Bench</strong> and auto-clean after 24 hours.
          </div>
        </section>

        <!-- 2. Chemistry Files -->
        <section class="rcs-section">
          <div class="rcs-section-head">
            <h2>2. Saved Chemistry Files (<code>*.sdf</code>, <code>*.mech</code>, <code>*.thm</code>, etc.)</h2>
            <p>Full downloadable files for inspection, sharing, and external kinetic solvers such as CHEMKIN or Cantera.</p>
          </div>
          <div class="rcs-table-wrap">
            <table class="rcs-table">
              <thead>
                <tr><th>File Type</th><th>What It Contains</th><th>How Chemists Use It</th></tr>
              </thead>
              <tbody>
                <tr><td><code>*.sdf</code></td><td>Standard MDL V2000 molecular &amp; substructure connection tables with radical sites.</td><td>View/edit in Ketcher, import/export structures, or transfer species into AnalysisSuite.</td></tr>
                <tr><td><code>*.mech</code></td><td>Generated or combined mechanisms with reaction classes, elementary steps, multiplicities, and Arrhenius rates.</td><td>Inspect pathways, combine submechanisms, download, or transfer into AnalysisSuite.</td></tr>
                <tr><td><code>*.thm</code></td><td>CHEMKIN-format NASA-7 thermodynamic polynomials and elemental formulas.</td><td>Paired automatically with <code>*.mech</code> and <code>*.sdf</code> for thermodynamic &amp; kinetic simulations.</td></tr>
                <tr><td><code>*.corrs</code></td><td>Correspondence table mapping readable REACT species names to compact CHEMKIN names.</td><td>Keeps species names and NASA thermo blocks aligned across exports and transfers.</td></tr>
                <tr><td><code>*.rxn</code> / <code>*.inp</code> / <code>*.zip</code></td><td>MDL reaction patterns, native AnalysisSuite input sets, and full JSON/ASCII catalog backups.</td><td>Import custom reaction sets, share datasets, or archive your Personal Catalog.</td></tr>
              </tbody>
            </table>
          </div>
        </section>

        <!-- 3. Execution Logs & 4. AnalysisSuite -->
        <section class="rcs-section">
          <div class="rcs-grid-2">
            <div class="rcs-card">
              <span class="rcs-tag rcs-tag-amber">Automated Lab Notebook</span>
              <h3>3. Execution Logs</h3>
              <p>Every run records inputs, console transcripts, and timing. Routine read-only test logs are kept <strong>2&ndash;7 days</strong> (with 1-click <strong>Prune Old Logs</strong> cleanup), while saved mechanisms, personal catalog entries, and AnalysisSuite projects are <strong>never</strong> removed when pruning logs.</p>
            </div>
            <div class="rcs-card">
              <span class="rcs-tag rcs-tag-purple">Self-Contained Workbench</span>
              <h3>4. AnalysisSuite Project Workspaces (<code>.save</code>)</h3>
              <p>AnalysisSuite keeps no separate global database. Instead, you start a project from a clean <code>v0</code> template, transfer your chosen mechanism/molecules/reactions (or upload native <code>.inp</code>/<code>.sdf</code>/<code>.rxn</code> files) onto the workbench (<code>v0 &rarr; v1 &rarr; v2</code>), run path/cycle analysis, pin milestones, or roll back freely without altering your REACT catalog.</p>
            </div>
          </div>
        </section>
      </div>
    </div>
  `,
  styles: [`
    .guide-shell { min-height: 100vh; background: #f8fafc; }
    .guide-toolbar { position: sticky; top: 0; z-index: 20; display: flex; align-items: center; gap: 8px; }
    .brand-link { display: inline-flex; align-items: center; gap: 8px; color: #fff; text-decoration: none; font-weight: 700; font-size: 17px; }
    .spacer { flex: 1; }
    .back-btn { color: #fff !important; border-color: rgba(255,255,255,0.45) !important; }
    .rc-storage-guide { max-width: 1120px; margin: 0 auto; padding: 24px 20px 56px; color: #0f172a; line-height: 1.65; }
    .rcs-hero { background: linear-gradient(135deg, #0f172a 0%, #1e3a8a 55%, #0f766e 100%); color: #fff; border-radius: 18px; padding: 40px 34px; margin-bottom: 32px; box-shadow: 0 14px 32px rgba(15,23,42,0.14); }
    .rcs-eyebrow { display: inline-block; font-size: 12px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; padding: 4px 12px; border-radius: 999px; background: rgba(255,255,255,0.16); color: #e0f2fe; margin-bottom: 12px; }
    .rcs-hero h1 { margin: 0 0 10px; font-size: clamp(1.7rem, 3vw, 2.35rem); font-weight: 800; line-height: 1.2; }
    .rcs-hero p { margin: 0 0 20px; max-width: 780px; color: #e2e8f0; font-size: 1rem; }
    .rcs-hero-pills { display: flex; flex-wrap: wrap; gap: 10px; }
    .rcs-nav-pill { display: inline-block; padding: 9px 16px; border-radius: 10px; font-size: 0.9rem; font-weight: 600; color: #fff; background: rgba(255,255,255,0.14); border: 1px solid rgba(255,255,255,0.32); text-decoration: none; }
    .rcs-section { margin-bottom: 36px; }
    .rcs-section-head { margin-bottom: 16px; }
    .rcs-section-head h2 { margin: 0 0 4px; font-size: 1.48rem; font-weight: 750; color: #0f172a; }
    .rcs-section-head p { margin: 0; color: #475569; font-size: 0.95rem; }
    .rcs-diagram-card { background: #fff; border: 1.5px solid #e2e8f0; border-radius: 16px; padding: 18px; box-shadow: 0 6px 22px rgba(15,23,42,0.05); }
    .rcs-diagram-scroll { overflow-x: auto; }
    .rcs-diagram-svg { width: 100%; min-width: 720px; height: auto; display: block; }
    .rcs-diagram-caption { margin: 12px 0 0; font-size: 0.86rem; color: #64748b; text-align: center; }
    .rcs-object-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 14px; }
    .rcs-obj-tile { background: #fff; border: 1px solid #e2e8f0; border-left: 4px solid #1d4ed8; border-radius: 10px; padding: 14px 16px; }
    .rcs-obj-tile strong { display: block; font-size: 0.96rem; margin-bottom: 4px; }
    .rcs-obj-tile span { font-size: 0.87rem; color: #475569; }
    .rcs-callout { border-radius: 12px; padding: 16px 20px; margin-top: 16px; font-size: 0.91rem; }
    .rcs-callout-teal { background: #f0fdfa; border: 1px solid #99f6e4; color: #115e59; }
    .rcs-table-wrap { background: #fff; border: 1px solid #e2e8f0; border-radius: 14px; overflow-x: auto; }
    .rcs-table { width: 100%; border-collapse: collapse; min-width: 640px; font-size: 0.9rem; }
    .rcs-table th, .rcs-table td { padding: 12px 15px; text-align: left; border-bottom: 1px solid #e2e8f0; vertical-align: top; }
    .rcs-table thead th { background: #f1f5f9; color: #334155; font-weight: 700; font-size: 0.8rem; text-transform: uppercase; letter-spacing: 0.04em; }
    .rcs-table tbody tr:last-child td { border-bottom: none; }
    .rcs-grid-2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(310px, 1fr)); gap: 18px; }
    .rcs-card { background: #fff; border: 1px solid #e2e8f0; border-radius: 14px; padding: 22px; }
    .rcs-card h3 { margin: 0 0 8px; font-size: 1.08rem; font-weight: 750; }
    .rcs-card p { margin: 0; font-size: 0.91rem; color: #475569; }
    .rcs-tag { display: inline-block; font-size: 11px; font-weight: 800; letter-spacing: 0.05em; text-transform: uppercase; padding: 3px 9px; border-radius: 999px; margin-bottom: 10px; }
    .rcs-tag-amber { background: #fef3c7; color: #92400e; }
    .rcs-tag-purple { background: #ede9fe; color: #6d28d9; }
    code { background: #f1f5f9; padding: 2px 6px; border-radius: 4px; font-size: 0.86em; }
  `]
})
export class StorageGuideComponent {}
