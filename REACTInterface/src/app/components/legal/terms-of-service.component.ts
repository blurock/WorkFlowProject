import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { MatToolbarModule } from '@angular/material/toolbar';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatCardModule } from '@angular/material/card';

@Component({
  selector: 'app-terms-of-service',
  standalone: true,
  imports: [CommonModule, RouterLink, MatToolbarModule, MatButtonModule, MatIconModule, MatCardModule],
  template: `
    <div class="legal-page">
      <mat-toolbar color="primary" class="legal-toolbar">
        <a routerLink="/landing" class="brand-link">
          <mat-icon>science</mat-icon>
          <span>REACTInterface</span>
        </a>
        <span class="spacer"></span>
        <a mat-button routerLink="/privacy">Privacy Policy</a>
        <a mat-stroked-button routerLink="/landing" style="color: #fff; border-color: rgba(255,255,255,0.5);">
          <mat-icon>arrow_back</mat-icon> Back
        </a>
      </mat-toolbar>

      <main class="legal-content">
        <mat-card class="legal-card">
          <h1>Terms of Service</h1>
          <p class="effective-date">Version: <strong>2026-12-08</strong> &bull; Effective Date: December 8, 2026</p>

          <section>
            <h2>1. Scope &amp; Acceptance</h2>
            <p>
              By accessing or using REACTInterface, REACTCLOUD, or AnalysisSuite (the "Service"), operated by Edward S. Blurock
              (<a href="mailto:edward.blurock&#64;esblurock.info">edward.blurock&#64;esblurock.info</a>), you agree to these Terms of Service and our
              <a routerLink="/privacy">Privacy Policy</a>.
            </p>
          </section>

          <section>
            <h2>2. Scientific "AS IS" Disclaimer &amp; No Warranty</h2>
            <p>
              The Service generates chemical kinetic mechanisms, molecular structures, reaction pathways, thermodynamic estimates (e.g., Benson group additivity), and graph analyses strictly for <strong>research and educational purposes</strong>.
              All outputs, system catalogs, and software are provided <strong>"AS IS" without warranty of any kind</strong>, express or implied.
              You are solely responsible for independently validating generated combustion or chemical mechanisms before relying on them in safety-critical engineering, laboratory, or industrial applications.
            </p>
          </section>

          <section>
            <h2>3. Compute Quotas, Tiers &amp; Infrastructure Safeguards</h2>
            <ul>
              <li><strong>Fair-Use Allocations:</strong> Verified Free accounts receive baseline daily/monthly compute wall-time, concurrency, single-job timeout, and personal storage quotas. Higher allocations (Academic or Contract tiers) may be requested from the Account dialog and are granted at the administrator's discretion.</li>
              <li><strong>Runaway Process &amp; Budget Protection:</strong> Long-running, stalled, or memory-excessive jobs may trigger interactive checkpoints or automatic termination. If global monthly cloud budget limits are reached, compute endpoints may temporarily enter read-only mode until the next billing cycle or administrator override.</li>
              <li><strong>One Account Per Researcher:</strong> Creating multiple accounts to circumvent compute quotas, rate limits, or account blocks is prohibited and may result in suspension or deletion.</li>
            </ul>
          </section>

          <section>
            <h2>4. Acceptable Use</h2>
            <p>You agree not to:</p>
            <ul>
              <li>Attempt to bypass authentication, Firestore security rules, sandbox boundaries, or quota enforcement;</li>
              <li>Submit maliciously crafted payloads designed to exhaust CPU, memory, disk, or network resources;</li>
              <li>Upload unlawful, infringing, or sensitive personal data unrelated to chemical kinetics research;</li>
              <li>Redistribute shared System Catalog data without complying with its applicable attribution and license terms.</li>
            </ul>
          </section>

          <section>
            <h2>5. Intellectual Property &amp; Academic Citation</h2>
            <ul>
              <li>You retain ownership of the personal chemical datasets and mechanisms you create in your private workspace.</li>
              <li>If results generated with REACTCLOUD or AnalysisSuite are used in academic papers, theses, reports, or presentations, please cite the software and author appropriately.</li>
            </ul>
          </section>

          <section>
            <h2>6. Account Termination &amp; Data Deletion</h2>
            <p>
              You may export your data or permanently delete your account at any time from your Account dialog. Administrators reserve the right to suspend or delete accounts that violate these Terms or remain inconsistent/abandoned.
            </p>
          </section>

          <section>
            <h2>7. Limitation of Liability</h2>
            <p>
              To the maximum extent permitted by applicable law, the operator shall not be liable for any indirect, incidental, consequential, or scientific/experimental damages or data loss arising from use or unavailability of the Service.
            </p>
          </section>
        </mat-card>
      </main>
    </div>
  `,
  styles: [`
    .legal-page { min-height: 100vh; background: #f8fafc; }
    .legal-toolbar { display: flex; align-items: center; gap: 12px; }
    .brand-link { display: inline-flex; align-items: center; gap: 8px; color: #fff; text-decoration: none; font-weight: 600; font-size: 18px; }
    .spacer { flex: 1; }
    .legal-content { max-width: 860px; margin: 28px auto; padding: 0 16px 48px; }
    .legal-card { padding: 32px 36px; border-radius: 12px; }
    h1 { margin: 0 0 6px; font-size: 28px; color: #0f172a; }
    .effective-date { color: #64748b; margin-bottom: 24px; font-size: 13px; }
    section { margin-bottom: 22px; }
    h2 { font-size: 18px; color: #1e293b; margin: 0 0 8px; }
    p, li { color: #334155; line-height: 1.6; font-size: 14px; }
    ul { padding-left: 20px; margin: 6px 0; }
    li { margin-bottom: 6px; }
  `]
})
export class TermsOfServiceComponent {}
