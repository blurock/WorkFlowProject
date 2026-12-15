import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { MatToolbarModule } from '@angular/material/toolbar';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';

@Component({
  selector: 'app-account-levels-guide',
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
        <a mat-button routerLink="/guide/storage">Storage Guide</a>
        <a mat-button routerLink="/privacy">Privacy</a>
        <a mat-button routerLink="/terms">Terms</a>
        <a mat-stroked-button routerLink="/landing" class="back-btn">
          <mat-icon>arrow_back</mat-icon> Sign In / Home
        </a>
      </mat-toolbar>

      <div class="rc-tier-guide">
        <!-- Hero -->
        <section class="rc-hero">
          <span class="rc-hero-eyebrow">REACTCLOUD &amp; AnalysisSuite &bull; User Guide</span>
          <h1>Account Levels, Compute Allocations &amp; Fair-Use Limits</h1>
          <p>
            REACTCLOUD and AnalysisSuite provide free, self-service cloud access for combustion kinetics,
            automated reaction mechanism generation, Benson thermodynamics, and bipartite mechanism graph analysis.
            Compute time, memory, and storage are managed through transparent account tiers.
          </p>
          <div class="rc-hero-actions">
            <a class="rc-btn rc-btn-primary" routerLink="/landing">Sign In / Create Free Account</a>
            <a class="rc-btn rc-btn-ghost" routerLink="/guide/storage">How Your Chemical Data Is Stored &rarr;</a>
          </div>
        </section>

        <!-- Getting Started -->
        <section class="rc-section">
          <div class="rc-section-head">
            <h2>Getting Started in 4 Simple Steps</h2>
            <p>Sign in with your academic or developer identity &mdash; no credit card required.</p>
          </div>
          <div class="rc-steps-grid">
            <div class="rc-step-card">
              <span class="rc-step-num">1</span>
              <h3>Sign In Securely</h3>
              <p>Authenticate with <strong>Google</strong>, <strong>GitHub</strong>, or <strong>Email &amp; Password</strong>. Every account receives an isolated personal workspace plus read-only access to the System Catalog.</p>
            </div>
            <div class="rc-step-card">
              <span class="rc-step-num">2</span>
              <h3>Verify Your Email</h3>
              <p>Catalog browsing is open immediately. Verifying your email unlocks compute jobs (mechanism generation, reaction testing, and AnalysisSuite runs) on the <strong>Free Tier</strong>.</p>
            </div>
            <div class="rc-step-card">
              <span class="rc-step-num">3</span>
              <h3>Confirm Terms &amp; Profile</h3>
              <p>On first login, accept the Privacy Policy &amp; Terms and optionally enter your <strong>Affiliation</strong> and <strong>Research Purpose</strong> (helpful when requesting higher research limits).</p>
            </div>
            <div class="rc-step-card">
              <span class="rc-step-num">4</span>
              <h3>Monitor or Upgrade Anytime</h3>
              <p>Click the live <strong>Quota Pill</strong> in the Dashboard toolbar to inspect daily/monthly compute, peak RAM, storage usage, or request Academic / Contract limits.</p>
            </div>
          </div>
        </section>

        <!-- Tiers -->
        <section class="rc-section">
          <div class="rc-section-head">
            <h2>Account Levels &amp; Resource Allocations</h2>
            <p>Every user starts on the verified <strong>Free Tier</strong>. Researchers needing larger fuel mechanisms (such as decane or hexadecane) can request an upgrade right from the Dashboard.</p>
          </div>

          <div class="rc-tiers-grid">
            <article class="rc-tier-card">
              <span class="rc-tier-badge rc-badge-free">Self-Service</span>
              <h3>Free Tier (Verified)</h3>
              <p class="rc-tier-price">&euro;0 &bull; Automatic upon email verification</p>
              <p class="rc-tier-desc">Ideal for exploring the chemical catalog, drawing structures in Ketcher, testing reaction patterns, and generating small-to-medium hydrocarbon mechanisms (C1&ndash;C6).</p>
              <ul class="rc-tier-list">
                <li><strong>60 minutes / month</strong> combined compute wall-time</li>
                <li><strong>15 minutes / day</strong> compute wall-time</li>
                <li><strong>5 minutes</strong> hard single-job timeout (3 min soft checkpoint)</li>
                <li><strong>1 concurrent</strong> compute job at a time</li>
                <li><strong>100 MB</strong> personal workspace &amp; AnalysisSuite storage</li>
                <li><strong>2-day</strong> read-only execution log retention</li>
              </ul>
              <div class="rc-tier-foot">Verify your email and start running immediately.</div>
            </article>

            <article class="rc-tier-card rc-tier-featured">
              <span class="rc-tier-badge rc-badge-academic">Most Popular for Research</span>
              <h3>Academic / Research Tier</h3>
              <p class="rc-tier-price">Free for verified academic &amp; non-commercial research</p>
              <p class="rc-tier-desc">Designed for university groups, PhD students, and research labs building multi-step mechanisms and running detailed AnalysisSuite path &amp; cycle analyses.</p>
              <ul class="rc-tier-list">
                <li><strong>5 hours / month</strong> combined compute wall-time</li>
                <li><strong>60 minutes / day</strong> compute wall-time</li>
                <li><strong>15 minutes</strong> hard single-job timeout (5 min soft checkpoint)</li>
                <li><strong>2 concurrent</strong> compute jobs at a time</li>
                <li><strong>500 MB</strong> personal workspace &amp; AnalysisSuite storage</li>
                <li><strong>3-day</strong> read-only execution log retention</li>
              </ul>
              <div class="rc-tier-foot">Request inside the Dashboard with your institutional affiliation &amp; research summary.</div>
            </article>

            <article class="rc-tier-card">
              <span class="rc-tier-badge rc-badge-contract">Custom Allocation</span>
              <h3>Contract / Custom Tier</h3>
              <p class="rc-tier-price">Tailored offline agreement &bull; Custom quotas</p>
              <p class="rc-tier-desc">Built for heavy combustion modeling (e.g., low-temperature decane and hexadecane mechanism generation), collaborative grants, or industrial usage.</p>
              <ul class="rc-tier-list">
                <li><strong>20+ hours / month</strong> compute wall-time (customizable)</li>
                <li><strong>4+ hours / day</strong> compute wall-time (customizable)</li>
                <li><strong>30 minutes</strong> hard single-job timeout (10 min soft checkpoint)</li>
                <li><strong>3 concurrent</strong> compute jobs at a time</li>
                <li><strong>2 GB+</strong> personal workspace &amp; AnalysisSuite storage</li>
                <li><strong>7-day</strong> read-only execution log retention</li>
              </ul>
              <div class="rc-tier-foot">Handled offline. When a contract expires, your account safely returns to Free Tier &mdash; saved data is never deleted.</div>
            </article>
          </div>

          <div class="rc-table-wrap">
            <table class="rc-table">
              <thead>
                <tr>
                  <th>Resource / Limit</th>
                  <th>Free (Verified)</th>
                  <th>Academic (Research)</th>
                  <th>Contract (Custom)</th>
                </tr>
              </thead>
              <tbody>
                <tr><td>Monthly Compute Wall-Time</td><td>60 min / month</td><td>5 hours / month</td><td>20+ hours / month (custom)</td></tr>
                <tr><td>Daily Compute Wall-Time</td><td>15 min / day</td><td>60 min / day</td><td>4+ hours / day (custom)</td></tr>
                <tr><td>Interactive &ldquo;Continue?&rdquo; Checkpoint</td><td>After 3 minutes</td><td>After 5 minutes</td><td>After 10 minutes</td></tr>
                <tr><td>Hard Single-Job Timeout</td><td>5 minutes</td><td>15 minutes</td><td>30 minutes</td></tr>
                <tr><td>Concurrent Heavy Jobs</td><td>1 job</td><td>2 jobs</td><td>3 jobs</td></tr>
                <tr><td>Personal Cloud Storage</td><td>100 MB</td><td>500 MB</td><td>2 GB+ (custom)</td></tr>
                <tr><td>Read-Only Log Retention</td><td>2 days</td><td>3 days</td><td>7 days</td></tr>
              </tbody>
            </table>
          </div>
        </section>

        <!-- Metering & Safeguards -->
        <section class="rc-section">
          <div class="rc-section-head">
            <h2>Metering, Long-Running Checkpoints &amp; Safety Safeguards</h2>
            <p>Unified across REACTCLOUD and AnalysisSuite, with interactive control over long hydrocarbon runs.</p>
          </div>
          <div class="rc-info-grid">
            <div class="rc-info-card">
              <h3>Unified Metering &amp; Resets</h3>
              <p>Both REACTCLOUD (<code>chemdb</code>) and AnalysisSuite (<code>Reaction.exe</code>) roll up into the same wall-time allowance (CPU time and peak RAM are also tracked). Daily quotas reset at <strong>00:00 UTC</strong>; monthly quotas reset on the <strong>1st of each month</strong>. Browsing and downloading never consume compute quota.</p>
            </div>
            <div class="rc-info-card">
              <h3>Interactive &ldquo;Continue?&rdquo; Checkpoints</h3>
              <p>When a job passes your soft checkpoint (3 / 5 / 10 min), a 90-second confirmation prompt lets you choose <strong>Continue (+5 min)</strong> or <strong>Run to Completion</strong> (up to your hard single-job timeout), or stop immediately via <strong>Stop Job</strong>.</p>
            </div>
            <div class="rc-info-card">
              <h3>Automatic Runaway Protection</h3>
              <p>Background watchdogs protect your quota by automatically stopping a job if it produces no output for <strong>5 minutes</strong>, floods console logs past <strong>50 MB</strong>, exceeds the ~<strong>1.6 GB</strong> RAM cap, or if the browser tab is closed mid-run.</p>
            </div>
          </div>
          <div class="rc-callout rc-callout-amber">
            <strong>Your Saved Work Is Protected:</strong> Temporary scratch molecules auto-clean after 24 hours and routine read-only logs can be cleared with 1 click, but your saved mechanisms, personal catalog entries, and AnalysisSuite <code>.save</code> workspaces are <strong>never</strong> automatically pruned.
          </div>
        </section>

        <!-- Privacy & GDPR -->
        <section class="rc-section">
          <div class="rc-section-head">
            <h2>Privacy, GDPR Self-Service &amp; Licensing</h2>
          </div>
          <div class="rc-info-grid">
            <div class="rc-info-card">
              <h3>EU Hosting &amp; Zero Tracking</h3>
              <p>Hosted in Google Cloud European regions (<code>europe-west1</code> / <code>eur3</code>) with strictly necessary auth storage only &mdash; zero advertising or third-party tracking cookies.</p>
            </div>
            <div class="rc-info-card">
              <h3>Export or Erase Anytime</h3>
              <p>From the Dashboard <strong>Quota &amp; Account</strong> dialog, download a complete JSON bundle via <strong>Export My Data</strong> (GDPR Art. 15 &amp; 20) or permanently remove your account via <strong>Delete My Account</strong> (Art. 17).</p>
            </div>
            <div class="rc-info-card">
              <h3>Open-Source &amp; Attribution</h3>
              <p>Code is licensed under <strong>GNU AGPL-3.0</strong>; curated System Chemical Catalogs are licensed under <strong>CC BY-NC-SA 4.0</strong>. You retain full ownership of your personal workspace data.</p>
            </div>
          </div>
        </section>

        <!-- FAQ -->
        <section class="rc-section">
          <div class="rc-section-head"><h2>Frequently Asked Questions</h2></div>
          <div class="rc-faq">
            <details>
              <summary>Do I need to pay to use REACTCLOUD or AnalysisSuite?</summary>
              <p>No. The Free Tier is free for everyone, and the Academic / Research Tier is free for verified university and non-commercial researchers. Custom Contract tiers are arranged offline for heavy or commercial workloads.</p>
            </details>
            <details>
              <summary>What happens when a Contract tier expires?</summary>
              <p>Your account automatically steps back to Free Tier compute limits while keeping all saved mechanisms, personal catalog entries, and AnalysisSuite workspaces completely intact.</p>
            </details>
            <details>
              <summary>What happens if I reach my daily or monthly compute quota?</summary>
              <p>New compute jobs pause until the next automatic reset (00:00 UTC daily / 1st of the month) or until an upgrade is approved. Read-only browsing and downloading your saved files remain open at all times.</p>
            </details>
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
    .rc-tier-guide { max-width: 1120px; margin: 0 auto; padding: 24px 20px 56px; color: #0f172a; line-height: 1.65; }
    .rc-hero { background: linear-gradient(135deg, #0f172a 0%, #1e3a8a 60%, #0f766e 100%); color: #fff; border-radius: 18px; padding: 40px 34px; margin-bottom: 32px; box-shadow: 0 14px 32px rgba(15,23,42,0.14); }
    .rc-hero-eyebrow { display: inline-block; font-size: 12px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; padding: 4px 12px; border-radius: 999px; background: rgba(255,255,255,0.16); color: #e0f2fe; margin-bottom: 12px; }
    .rc-hero h1 { margin: 0 0 10px; font-size: clamp(1.7rem, 3vw, 2.35rem); font-weight: 800; line-height: 1.2; }
    .rc-hero p { margin: 0 0 20px; max-width: 760px; color: #e2e8f0; font-size: 1rem; }
    .rc-hero-actions { display: flex; flex-wrap: wrap; gap: 12px; }
    .rc-btn { display: inline-flex; align-items: center; padding: 10px 18px; border-radius: 10px; font-weight: 600; font-size: 0.94rem; text-decoration: none; }
    .rc-btn-primary { background: #fff; color: #0f172a; }
    .rc-btn-ghost { background: rgba(255,255,255,0.12); color: #fff; border: 1px solid rgba(255,255,255,0.35); }
    .rc-section { margin-bottom: 36px; }
    .rc-section-head { margin-bottom: 16px; }
    .rc-section-head h2 { margin: 0 0 4px; font-size: 1.48rem; font-weight: 750; color: #0f172a; }
    .rc-section-head p { margin: 0; color: #475569; font-size: 0.95rem; }
    .rc-steps-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 16px; }
    .rc-step-card { background: #fff; border: 1px solid #e2e8f0; border-radius: 14px; padding: 18px; }
    .rc-step-num { display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; border-radius: 50%; background: #eff6ff; color: #1d4ed8; font-weight: 800; font-size: 0.85rem; margin-bottom: 8px; }
    .rc-step-card h3 { margin: 0 0 6px; font-size: 1rem; font-weight: 700; }
    .rc-step-card p { margin: 0; font-size: 0.89rem; color: #475569; }
    .rc-tiers-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(290px, 1fr)); gap: 18px; margin-bottom: 20px; }
    .rc-tier-card { background: #fff; border: 1.5px solid #e2e8f0; border-radius: 16px; padding: 24px 22px; display: flex; flex-direction: column; }
    .rc-tier-card.rc-tier-featured { border-color: #1d4ed8; box-shadow: 0 10px 26px rgba(29,78,216,0.12); }
    .rc-tier-badge { align-self: flex-start; font-size: 11px; font-weight: 800; letter-spacing: 0.05em; text-transform: uppercase; padding: 4px 10px; border-radius: 999px; margin-bottom: 10px; }
    .rc-badge-free { background: #e2e8f0; color: #334155; }
    .rc-badge-academic { background: #dbeafe; color: #1d4ed8; }
    .rc-badge-contract { background: #fef3c7; color: #92400e; }
    .rc-tier-card h3 { margin: 0 0 4px; font-size: 1.24rem; font-weight: 800; }
    .rc-tier-price { margin: 0 0 12px; font-size: 0.88rem; font-weight: 600; color: #64748b; }
    .rc-tier-desc { margin: 0 0 14px; font-size: 0.9rem; color: #475569; }
    .rc-tier-list { list-style: none; padding: 0; margin: 0 0 16px; flex: 1; }
    .rc-tier-list li { position: relative; padding-left: 20px; margin-bottom: 7px; font-size: 0.89rem; color: #1e293b; }
    .rc-tier-list li::before { content: "✓"; position: absolute; left: 0; color: #0f766e; font-weight: 800; }
    .rc-tier-foot { padding-top: 12px; border-top: 1px solid #e2e8f0; font-size: 0.84rem; color: #64748b; }
    .rc-table-wrap { background: #fff; border: 1px solid #e2e8f0; border-radius: 14px; overflow-x: auto; }
    .rc-table { width: 100%; border-collapse: collapse; min-width: 620px; font-size: 0.9rem; }
    .rc-table th, .rc-table td { padding: 12px 15px; text-align: left; border-bottom: 1px solid #e2e8f0; }
    .rc-table thead th { background: #f1f5f9; color: #334155; font-weight: 700; font-size: 0.8rem; text-transform: uppercase; letter-spacing: 0.04em; }
    .rc-table tbody tr:last-child td { border-bottom: none; }
    .rc-table tbody td:first-child { font-weight: 600; }
    .rc-info-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 16px; }
    .rc-info-card { background: #fff; border: 1px solid #e2e8f0; border-radius: 14px; padding: 20px; }
    .rc-info-card h3 { margin: 0 0 8px; font-size: 1.05rem; font-weight: 700; }
    .rc-info-card p { margin: 0; font-size: 0.9rem; color: #475569; }
    .rc-callout { border-radius: 12px; padding: 16px 20px; margin-top: 14px; font-size: 0.91rem; }
    .rc-callout-amber { background: #fffbeb; border: 1px solid #fde68a; color: #78350f; }
    .rc-faq { display: flex; flex-direction: column; gap: 10px; }
    .rc-faq details { background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 14px 18px; }
    .rc-faq summary { cursor: pointer; font-weight: 700; font-size: 0.96rem; list-style: none; display: flex; justify-content: space-between; align-items: center; }
    .rc-faq summary::-webkit-details-marker { display: none; }
    .rc-faq summary::after { content: "+"; font-size: 1.2rem; color: #1d4ed8; font-weight: 700; }
    .rc-faq details[open] summary::after { content: "−"; }
    .rc-faq details p { margin: 10px 0 0; font-size: 0.9rem; color: #475569; }
    code { background: #f1f5f9; padding: 2px 6px; border-radius: 4px; font-size: 0.86em; }
  `]
})
export class AccountLevelsGuideComponent {}
