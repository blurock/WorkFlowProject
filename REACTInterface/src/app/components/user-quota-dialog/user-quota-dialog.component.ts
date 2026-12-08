import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatDividerModule } from '@angular/material/divider';
import { AccountDeletionPreview, UserQuotaService } from '../../services/user-quota.service';
import { AuthService } from '../../services/auth.service';

@Component({
  selector: 'app-user-quota-dialog',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    MatDialogModule,
    MatButtonModule,
    MatIconModule,
    MatProgressBarModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatDividerModule
  ],
  templateUrl: './user-quota-dialog.component.html',
  styleUrls: ['./user-quota-dialog.component.scss']
})
export class UserQuotaDialogComponent implements OnInit {
  public quotaService = inject(UserQuotaService);
  private authService = inject(AuthService);
  private router = inject(Router);
  private dialogRef = inject(MatDialogRef<UserQuotaDialogComponent>);

  public showRequestForm = false;
  public requestedTier: 'academic' | 'contract' = 'academic';
  public affiliation = '';
  public purpose = '';
  public reason = '';
  public isSubmitting = false;
  public isPruning = false;
  public isSavingProfile = false;
  public isExporting = false;
  public showDeletePanel = false;
  public isLoadingDeletePreview = false;
  public isDeletingAccount = false;
  public deletePreview: AccountDeletionPreview | null = null;
  public deleteConfirmInput = '';
  public feedbackMessage = '';
  public errorMessage = '';

  public ngOnInit(): void {
    this.quotaService.refreshMyUsage().subscribe({
      next: (u) => {
        if (u?.affiliation && !this.affiliation) this.affiliation = u.affiliation;
        if (u?.purpose && !this.purpose) this.purpose = u.purpose;
      },
      error: () => {}
    });
  }

  public get monthlyPercent(): number {
    return this.quotaService.monthlyPercent();
  }

  public get dailyPercent(): number {
    const u = this.quotaService.myUsage();
    if (!u || !u.quota || u.quota.dailyComputeSec <= 0) return 0;
    return Math.min(100, Math.round((u.usage.daily.totalWallSec / u.quota.dailyComputeSec) * 100));
  }

  public get storagePercent(): number {
    const u = this.quotaService.myUsage();
    if (!u || !u.quota || u.quota.maxStorageMB <= 0) return 0;
    const usedMB = u.storageUsedBytes / (1024 * 1024);
    return Math.min(100, Math.round((usedMB / u.quota.maxStorageMB) * 100));
  }

  public submitAllocationRequest(): void {
    this.errorMessage = '';
    this.feedbackMessage = '';
    if (!this.affiliation.trim() || !this.reason.trim()) {
      this.errorMessage = 'Please provide both your Affiliation and Research / Usage Justification.';
      return;
    }

    this.isSubmitting = true;
    this.quotaService.requestHigherAllocation({
      requestedTier: this.requestedTier,
      affiliation: this.affiliation.trim(),
      purpose: this.purpose.trim(),
      reason: this.reason.trim()
    }).subscribe({
      next: () => {
        this.isSubmitting = false;
        this.showRequestForm = false;
        this.feedbackMessage = 'Your allocation request has been submitted for Administrator review.';
      },
      error: (err) => {
        this.isSubmitting = false;
        this.errorMessage = err?.error?.error || err.message || 'Could not submit request.';
      }
    });
  }

  public pruneOldLogs(): void {
    const u = this.quotaService.myUsage();
    const days = u?.prunableLogs?.retentionDays || 2;
    this.isPruning = true;
    this.errorMessage = '';
    this.feedbackMessage = '';
    this.quotaService.pruneOldLogs(days).subscribe({
      next: () => {
        this.isPruning = false;
        this.feedbackMessage = `Pruned old read-only execution logs older than ${days} day(s).`;
      },
      error: (err) => {
        this.isPruning = false;
        this.errorMessage = err?.error?.error || err.message || 'Failed to prune old logs.';
      }
    });
  }

  public saveProfile(): void {
    this.isSavingProfile = true;
    this.errorMessage = '';
    this.feedbackMessage = '';
    this.quotaService.updateMyProfile({
      affiliation: this.affiliation.trim(),
      purpose: this.purpose.trim()
    }).subscribe({
      next: () => {
        this.isSavingProfile = false;
        this.feedbackMessage = 'Saved research affiliation and purpose.';
      },
      error: (err) => {
        this.isSavingProfile = false;
        this.errorMessage = err?.error?.error || err.message || 'Could not update profile.';
      }
    });
  }

  public exportMyData(): void {
    this.isExporting = true;
    this.errorMessage = '';
    this.feedbackMessage = '';
    this.quotaService.exportMyData().subscribe({
      next: (blob) => {
        this.isExporting = false;
        const uid = this.quotaService.myUsage()?.uid || 'account';
        const dateStr = new Date().toISOString().slice(0, 10);
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `reactcloud-account-export-${uid}-${dateStr}.json`;
        a.click();
        window.URL.revokeObjectURL(url);
        this.feedbackMessage = 'Downloaded your GDPR personal data export (JSON).';
      },
      error: (err) => {
        this.isExporting = false;
        this.errorMessage = err?.error?.error || err.message || 'Failed to export account data.';
      }
    });
  }

  public openDeletePanel(): void {
    this.showDeletePanel = true;
    this.deleteConfirmInput = '';
    this.isLoadingDeletePreview = true;
    this.errorMessage = '';
    this.quotaService.getMyDeletePreview().subscribe({
      next: (res) => {
        this.isLoadingDeletePreview = false;
        this.deletePreview = res?.preview || null;
      },
      error: (err) => {
        this.isLoadingDeletePreview = false;
        this.errorMessage = err?.error?.error || err.message || 'Could not load deletion preview.';
      }
    });
  }

  public confirmDeleteMyAccount(): void {
    if (this.deleteConfirmInput.trim() !== 'DELETE') {
      this.errorMessage = 'Please type DELETE in capital letters to confirm permanent account erasure.';
      return;
    }
    this.isDeletingAccount = true;
    this.errorMessage = '';
    this.quotaService.deleteMyAccount('DELETE').subscribe({
      next: () => {
        this.isDeletingAccount = false;
        this.dialogRef.close();
        this.authService.logout();
        this.router.navigate(['/landing']);
      },
      error: (err) => {
        this.isDeletingAccount = false;
        this.errorMessage = err?.error?.error || err.message || 'Account deletion failed.';
      }
    });
  }

  public close(): void {
    this.dialogRef.close();
  }
}
