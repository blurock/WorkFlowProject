import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { MatToolbarModule } from '@angular/material/toolbar';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatCardModule } from '@angular/material/card';

@Component({
  selector: 'app-privacy-policy',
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
        <a mat-button routerLink="/terms">Terms of Service</a>
        <a mat-stroked-button routerLink="/landing" style="color: #fff; border-color: rgba(255,255,255,0.5);">
          <mat-icon>arrow_back</mat-icon> Back
        </a>
      </mat-toolbar>

      <main class="legal-content">
        <mat-card class="legal-card">
          <h1>Privacy Policy (EU GDPR)</h1>
          <p class="effective-date">Version: <strong>2026-12-08</strong> &bull; Effective Date: December 8, 2026</p>

          <section>
            <h2>1. Data Controller</h2>
            <p>
              The Data Controller responsible for processing personal data on REACTInterface, REACTCLOUD, and AnalysisSuite is:
            </p>
            <ul>
              <li><strong>Controller:</strong> Edward S. Blurock (REACTCLOUD / AnalysisSuite Project)</li>
              <li><strong>Contact Email:</strong> <a href="mailto:edward.blurock&#64;esblurock.info">edward.blurock&#64;esblurock.info</a></li>
              <li><strong>Service Origin:</strong> <code>https://blurock-database.web.app</code></li>
            </ul>
          </section>

          <section>
            <h2>2. Personal Data We Collect</h2>
            <p>We apply strict data minimization and collect only what is necessary to authenticate you, isolate your scientific workspace, and enforce compute quotas:</p>
            <ul>
              <li><strong>Account Identity:</strong> Firebase UID, email address, display name, email verification status, and sign-in provider identifier (Google, GitHub, or Email/Password).</li>
              <li><strong>Optional Research Profile:</strong> Academic or organizational affiliation, stated research purpose, and higher-allocation request justifications you voluntarily submit.</li>
              <li><strong>Workspace &amp; Scientific Data:</strong> Molecular structures, substructures, reaction patterns, generated mechanisms, AnalysisSuite workspaces, and uploaded SDF/input files stored in your private namespace.</li>
              <li><strong>Operational &amp; Metering Telemetry:</strong> Compute wall-time, CPU time, peak RAM usage, job execution logs, storage volume, and anti-abuse rate-limit flags.</li>
              <li><strong>Consent Record:</strong> Policy version numbers and timestamp confirming acceptance of this Privacy Policy and the Terms of Service.</li>
            </ul>
          </section>

          <section>
            <h2>3. Lawful Basis for Processing (GDPR Art. 6)</h2>
            <ul>
              <li><strong>Performance of a Contract / Service Delivery — Art. 6(1)(b):</strong> Providing authenticated access to your chemical database workspace, mechanism generation engine, and AnalysisSuite state storage.</li>
              <li><strong>Legitimate Interests — Art. 6(1)(f):</strong> Protecting cloud infrastructure from runaway jobs, abuse, and budget overruns via per-user compute/RAM metering and security rate limiting.</li>
              <li><strong>Consent — Art. 6(1)(a):</strong> Optional research affiliation/purpose metadata provided during onboarding or higher-allocation requests.</li>
            </ul>
          </section>

          <section>
            <h2>4. Sub-Processors &amp; International Transfers</h2>
            <ul>
              <li><strong>Google Cloud Platform &amp; Firebase (Cloud Run, Cloud Firestore, Cloud Storage, Firebase Hosting, Firebase Auth):</strong> Primary compute and data storage hosted in European Union regions (<code>europe-west1</code> / <code>eur3</code>). Firebase Authentication identity services are operated by Google LLC under the EU-US Data Privacy Framework (DPF) and Standard Contractual Clauses (SCCs).</li>
              <li><strong>OAuth Identity Providers (Google, GitHub):</strong> Used solely if you choose federated sign-in, transmitting only basic profile/email attributes.</li>
            </ul>
          </section>

          <section>
            <h2>5. Data Retention Schedules</h2>
            <ul>
              <li><strong>Temporary Scratch Molecules:</strong> Automatically purged on session cleanup or after 24 hours of inactivity.</li>
              <li><strong>Read-Only Execution Logs:</strong> Retained for 2–7 days depending on tier and subject to automated Cloud Storage lifecycle deletion (plus interactive self-service log pruning).</li>
              <li><strong>Database-Modifying Job Logs:</strong> Retained for 14–30 days for auditability and troubleshooting.</li>
              <li><strong>Saved Mechanisms, Personal Catalogs &amp; Account Profile:</strong> Retained until you delete individual items or erase your account.</li>
            </ul>
          </section>

          <section>
            <h2>6. Cookies &amp; Local Storage</h2>
            <p>
              REACTInterface uses <strong>strictly necessary</strong> browser storage (Firebase Auth session persistence and workspace scope preferences). We do <strong>not</strong> use third-party advertising cookies, cross-site trackers, or behavioral analytics pixels.
            </p>
          </section>

          <section>
            <h2>7. Your Rights Under the GDPR (Articles 15–22)</h2>
            <p>You have the right to access, rectify, export, restrict, or erase your personal data at any time:</p>
            <ul>
              <li><strong>Right of Access &amp; Data Portability (Art. 15 &amp; 20):</strong> Click your Compute Allocation pill in the Dashboard and use <strong>Export My Data (JSON)</strong> to download a full machine-readable copy of your profile, usage records, Firestore workspace, and Cloud Storage file inventory.</li>
              <li><strong>Right to Rectification (Art. 16):</strong> Update your Affiliation and Purpose directly from your Account dialog, or contact us for other corrections.</li>
              <li><strong>Right to Erasure (Art. 17):</strong> Use <strong>Delete My Account</strong> inside your Account dialog to permanently erase your Cloud Storage files, Firestore workspace, allocation requests, and Firebase Authentication account.</li>
              <li><strong>Right to Lodge a Complaint:</strong> You have the right to lodge a complaint with your local EU/EEA Data Protection Supervisory Authority (e.g., IMY in Sweden).</li>
            </ul>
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
    code { background: #f1f5f9; padding: 1px 5px; border-radius: 4px; font-size: 13px; }
  `]
})
export class PrivacyPolicyComponent {}
