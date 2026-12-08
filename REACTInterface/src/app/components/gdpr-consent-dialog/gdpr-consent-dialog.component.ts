import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { UserQuotaService } from '../../services/user-quota.service';
import { AuthService } from '../../services/auth.service';

@Component({
  selector: 'app-gdpr-consent-dialog',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    MatDialogModule,
    MatButtonModule,
    MatIconModule,
    MatCheckboxModule,
    MatFormFieldModule,
    MatInputModule
  ],
  template: `
    <div class="consent-dialog">
      <div class="consent-header">
        <mat-icon color="primary">verified_user</mat-icon>
        <div>
          <h2>Welcome to REACTInterface</h2>
          <p class="sub">Please review &amp; confirm our Privacy Policy and Terms of Service to continue.</p>
        </div>
      </div>

      <mat-dialog-content class="consent-body">
        <div class="summary-box">
          <ul>
            <li>We store only your authentication identity, your private chemical workspace, and compute/RAM metering metrics needed to enforce fair-use quotas.</li>
            <li>No advertising or third-party tracking cookies are used.</li>
            <li>You can export all of your data (JSON) or permanently erase your account at any time from your Account &amp; Quota dialog.</li>
          </ul>
        </div>

        <div class="optional-profile">
          <h3>Optional Research Profile</h3>
          <p class="hint">Helps administrators fast-track Academic or Contract allocation requests (editable anytime).</p>
          <mat-form-field appearance="outline" class="full-w">
            <mat-label>Institution / Company Affiliation (optional)</mat-label>
            <input matInput [(ngModel)]="affiliation" placeholder="e.g. Lund University, Combustion Physics" maxlength="200" />
          </mat-form-field>
          <mat-form-field appearance="outline" class="full-w">
            <mat-label>Purpose of Usage (optional)</mat-label>
            <input matInput [(ngModel)]="purpose" placeholder="e.g. Low-temperature alkane oxidation kinetics" maxlength="200" />
          </mat-form-field>
        </div>

        <div class="checkbox-block">
          <mat-checkbox [(ngModel)]="acceptedPrivacy" color="primary">
            I have read and accept the
            <a routerLink="/privacy" target="_blank" rel="noopener">Privacy Policy (GDPR)</a>.
          </mat-checkbox>
          <mat-checkbox [(ngModel)]="acceptedTerms" color="primary">
            I have read and agree to the
            <a routerLink="/terms" target="_blank" rel="noopener">Terms of Service</a> (including scientific "AS IS" disclaimer &amp; fair-use quotas).
          </mat-checkbox>
        </div>

        <div class="error-box" *ngIf="errorMessage">
          <mat-icon>error_outline</mat-icon>
          <span>{{ errorMessage }}</span>
        </div>
      </mat-dialog-content>

      <mat-dialog-actions align="end" class="consent-actions">
        <button mat-button type="button" color="warn" (click)="signOut()" [disabled]="isSaving">
          Sign Out
        </button>
        <button
          mat-raised-button
          color="primary"
          type="button"
          (click)="confirmConsent()"
          [disabled]="!acceptedPrivacy || !acceptedTerms || isSaving">
          <mat-icon>check</mat-icon>
          {{ isSaving ? 'Saving...' : 'Accept & Continue' }}
        </button>
      </mat-dialog-actions>
    </div>
  `,
  styles: [`
    .consent-dialog { min-width: 440px; max-width: 580px; }
    .consent-header { display: flex; align-items: flex-start; gap: 12px; padding: 20px 24px 8px; }
    .consent-header mat-icon { font-size: 30px; width: 30px; height: 30px; margin-top: 2px; }
    .consent-header h2 { margin: 0; font-size: 20px; }
    .consent-header .sub { margin: 4px 0 0; font-size: 13px; color: #64748b; }
    .consent-body { padding: 12px 24px !important; display: flex; flex-direction: column; gap: 14px; }
    .summary-box { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px 14px; font-size: 13px; color: #334155; }
    .summary-box ul { margin: 0; padding-left: 18px; }
    .summary-box li { margin-bottom: 4px; }
    .optional-profile h3 { margin: 0 0 2px; font-size: 14px; color: #1e293b; }
    .optional-profile .hint { margin: 0 0 10px; font-size: 12px; color: #64748b; }
    .full-w { width: 100%; margin-bottom: 4px; }
    .checkbox-block { display: flex; flex-direction: column; gap: 8px; }
    .checkbox-block a { color: #1976d2; text-decoration: underline; }
    .error-box { display: flex; align-items: center; gap: 8px; background: #fef2f2; color: #b91c1c; border: 1px solid #fecaca; border-radius: 6px; padding: 8px 12px; font-size: 13px; }
    .consent-actions { padding: 8px 24px 18px !important; gap: 8px; }
  `]
})
export class GdprConsentDialogComponent implements OnInit {
  private quotaService = inject(UserQuotaService);
  private authService = inject(AuthService);
  private dialogRef = inject(MatDialogRef<GdprConsentDialogComponent>);

  public acceptedPrivacy = false;
  public acceptedTerms = false;
  public affiliation = '';
  public purpose = '';
  public isSaving = false;
  public errorMessage = '';

  public ngOnInit(): void {
    const u = this.quotaService.myUsage();
    if (u?.affiliation) this.affiliation = u.affiliation;
    if (u?.purpose) this.purpose = u.purpose;
  }

  public confirmConsent(): void {
    if (!this.acceptedPrivacy || !this.acceptedTerms) {
      this.errorMessage = 'Please accept both the Privacy Policy and Terms of Service.';
      return;
    }
    this.isSaving = true;
    this.errorMessage = '';
    this.quotaService.submitConsent({
      acceptedPrivacy: this.acceptedPrivacy,
      acceptedTerms: this.acceptedTerms,
      affiliation: this.affiliation.trim(),
      purpose: this.purpose.trim()
    }).subscribe({
      next: () => {
        this.isSaving = false;
        this.dialogRef.close(true);
      },
      error: (err) => {
        this.isSaving = false;
        this.errorMessage = err?.error?.error || err.message || 'Failed to record consent.';
      }
    });
  }

  public signOut(): void {
    this.dialogRef.close(false);
    this.authService.logout();
  }
}
