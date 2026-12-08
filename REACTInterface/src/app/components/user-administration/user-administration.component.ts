import { Component, OnInit, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatCardModule } from '@angular/material/card';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import {
  AccountDeletionPreview,
  AdminUserRecord,
  IdentityConsistencyAudit,
  IdentityConsistencyEntry,
  UserQuotaService,
  UserTier
} from '../../services/user-quota.service';
import { AuthService } from '../../services/auth.service';

@Component({
  selector: 'app-user-administration',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    MatCardModule,
    MatButtonModule,
    MatIconModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatSlideToggleModule,
    MatProgressBarModule,
    MatTooltipModule
  ],
  templateUrl: './user-administration.component.html',
  styleUrls: ['./user-administration.component.scss']
})
export class UserAdministrationComponent implements OnInit {
  public quotaService = inject(UserQuotaService);
  public authService = inject(AuthService);

  public isLoading = signal<boolean>(false);
  public isSaving = signal<boolean>(false);
  public users = signal<AdminUserRecord[]>([]);
  public statusBanner = signal<{ type: 'success' | 'error'; text: string } | null>(null);

  // Filters
  public searchQuery = signal<string>('');
  public filterMode = signal<'all' | 'pending' | 'free' | 'academic' | 'contract' | 'admin' | 'flagged'>('all');

  // Global Cost & Access Controls
  public globalMonthlyHours = 50;
  public requireAdminApprovalForNewUsers = false;
  public requireEmailVerification = true;
  public billingReadOnlyMode = false;
  public billingPausedReason = 'Compute jobs are temporarily paused due to monthly budget limits.';
  public globalUsage = signal<{ monthKey: string; totalWallSec: number; totalCpuSec: number; jobCount: number; peakMemoryMB: number } | null>(null);

  // Selected user editor drawer state
  public editingUser = signal<AdminUserRecord | null>(null);
  public editTier: UserTier = 'free';
  public editRole: 'admin' | 'researcher' | 'viewer' = 'researcher';
  public editAuthorized = true;
  public editBlocked = false;
  public editAffiliation = '';
  public editContractNotes = '';
  public editContractExpiresAt = '';
  public editMonthlyComputeMin: number | null = null;
  public editDailyComputeMin: number | null = null;
  public editHardTimeoutMin: number | null = null;
  public editMaxConcurrentJobs: number | null = null;
  public editMaxStorageMB: number | null = null;

  // Admin Delete User preview state
  public deletePreview = signal<AccountDeletionPreview | null>(null);
  public isLoadingDeletePreview = signal<boolean>(false);
  public isDeletingUser = signal<boolean>(false);

  // Auth <-> Firestore <-> Storage Identity Consistency Audit
  public consistencyAudit = signal<IdentityConsistencyAudit | null>(null);
  public isAuditingConsistency = signal<boolean>(false);
  public isReconciling = signal<boolean>(false);

  public pendingRequests = computed(() =>
    this.users().filter(u => u.allocationRequest?.status === 'pending')
  );

  public filteredUsers = computed(() => {
    const q = this.searchQuery().trim().toLowerCase();
    const mode = this.filterMode();
    return this.users().filter(u => {
      if (mode === 'pending' && u.allocationRequest?.status !== 'pending') return false;
      if (mode === 'flagged' && !u.blocked && (u.securityFlags?.length || 0) === 0) return false;
      if (['free', 'academic', 'contract', 'admin'].includes(mode) && u.tier !== mode) return false;
      if (!q) return true;
      return (
        (u.email || '').toLowerCase().includes(q) ||
        (u.displayName || '').toLowerCase().includes(q) ||
        (u.affiliation || '').toLowerCase().includes(q) ||
        (u.uid || '').toLowerCase().includes(q)
      );
    });
  });

  public globalUsagePercent = computed(() => {
    const g = this.globalUsage();
    const limitSec = Math.max(0, Number(this.globalMonthlyHours || 0)) * 3600;
    if (!g || limitSec <= 0) return 0;
    return Math.min(100, Math.round((g.totalWallSec / limitSec) * 100));
  });

  public ngOnInit(): void {
    this.loadUsers();
  }

  public loadUsers(): void {
    this.isLoading.set(true);
    this.quotaService.getAdminUsers().subscribe({
      next: (res) => {
        this.isLoading.set(false);
        this.users.set(res?.users || []);
        if (res?.accessConfig) {
          this.globalMonthlyHours = Math.round(((res.accessConfig.globalMonthlyComputeSec || 0) / 3600) * 10) / 10;
          this.requireAdminApprovalForNewUsers = Boolean(res.accessConfig.requireAdminApprovalForNewUsers);
          this.requireEmailVerification = res.accessConfig.requireEmailVerification !== false;
        }
        if (res?.billing) {
          this.billingReadOnlyMode = Boolean(res.billing.readOnlyMode);
          if (res.billing.pausedReason) this.billingPausedReason = res.billing.pausedReason;
        }
        if (res?.globalUsage) {
          this.globalUsage.set(res.globalUsage);
        }
      },
      error: (err) => {
        this.isLoading.set(false);
        this.statusBanner.set({
          type: 'error',
          text: `Failed to load users: ${err?.error?.error || err?.message || 'Unknown error'}`
        });
      }
    });
  }

  public saveGlobalControls(): void {
    this.isSaving.set(true);
    this.statusBanner.set(null);
    const globalMonthlyComputeSec = Math.max(0, Math.round(Number(this.globalMonthlyHours || 0) * 3600));

    this.quotaService.updateAccessConfig({
      globalMonthlyComputeSec,
      requireAdminApprovalForNewUsers: this.requireAdminApprovalForNewUsers,
      requireEmailVerification: this.requireEmailVerification
    }).subscribe({
      next: () => {
        this.quotaService.setBillingReadOnlyMode(this.billingReadOnlyMode, this.billingPausedReason).subscribe({
          next: () => {
            this.isSaving.set(false);
            this.statusBanner.set({ type: 'success', text: 'Global cost and access controls saved.' });
            this.loadUsers();
          },
          error: (err) => {
            this.isSaving.set(false);
            this.statusBanner.set({ type: 'error', text: `Access config saved, but billing pause failed: ${err?.error?.error || err.message}` });
          }
        });
      },
      error: (err) => {
        this.isSaving.set(false);
        this.statusBanner.set({ type: 'error', text: `Failed to save global controls: ${err?.error?.error || err.message}` });
      }
    });
  }

  public openUserEditor(user: AdminUserRecord): void {
    this.editingUser.set(user);
    this.editTier = user.tier || 'free';
    this.editRole = user.role || 'researcher';
    this.editAuthorized = user.authorized !== false;
    this.editBlocked = Boolean(user.blocked);
    this.editAffiliation = user.affiliation || '';
    this.editContractNotes = user.contractNotes || '';
    this.editContractExpiresAt = user.contractExpiresAt ? String(user.contractExpiresAt).slice(0, 10) : '';

    const cq = user.customQuota || {};
    this.editMonthlyComputeMin = cq.monthlyComputeSec !== undefined ? Math.round(Number(cq.monthlyComputeSec) / 60) : null;
    this.editDailyComputeMin = cq.dailyComputeSec !== undefined ? Math.round(Number(cq.dailyComputeSec) / 60) : null;
    this.editHardTimeoutMin = cq.hardJobTimeoutSec !== undefined ? Math.round(Number(cq.hardJobTimeoutSec) / 60) : null;
    this.editMaxConcurrentJobs = cq.maxConcurrentJobs !== undefined ? Number(cq.maxConcurrentJobs) : null;
    this.editMaxStorageMB = cq.maxStorageMB !== undefined ? Number(cq.maxStorageMB) : null;

    this.deletePreview.set(null);
  }

  public closeUserEditor(): void {
    this.editingUser.set(null);
    this.deletePreview.set(null);
  }

  public resetCustomQuotas(): void {
    this.editMonthlyComputeMin = null;
    this.editDailyComputeMin = null;
    this.editHardTimeoutMin = null;
    this.editMaxConcurrentJobs = null;
    this.editMaxStorageMB = null;
  }

  public saveUserChanges(clearFlags = false): void {
    const user = this.editingUser();
    if (!user) return;

    const customQuota: Record<string, number> = {};
    if (this.editMonthlyComputeMin !== null && String(this.editMonthlyComputeMin) !== '') {
      customQuota['monthlyComputeSec'] = Math.max(0, Number(this.editMonthlyComputeMin) * 60);
    }
    if (this.editDailyComputeMin !== null && String(this.editDailyComputeMin) !== '') {
      customQuota['dailyComputeSec'] = Math.max(0, Number(this.editDailyComputeMin) * 60);
    }
    if (this.editHardTimeoutMin !== null && String(this.editHardTimeoutMin) !== '') {
      customQuota['hardJobTimeoutSec'] = Math.max(60, Number(this.editHardTimeoutMin) * 60);
    }
    if (this.editMaxConcurrentJobs !== null && String(this.editMaxConcurrentJobs) !== '') {
      customQuota['maxConcurrentJobs'] = Math.max(1, Number(this.editMaxConcurrentJobs));
    }
    if (this.editMaxStorageMB !== null && String(this.editMaxStorageMB) !== '') {
      customQuota['maxStorageMB'] = Math.max(0, Number(this.editMaxStorageMB));
    }

    this.isSaving.set(true);
    this.statusBanner.set(null);

    this.quotaService.updateAdminUser(user.uid, {
      tier: this.editTier,
      role: this.editTier === 'admin' ? 'admin' : this.editRole,
      authorized: this.editAuthorized,
      blocked: this.editBlocked,
      clearFlags,
      affiliation: this.editAffiliation,
      contractNotes: this.editContractNotes,
      contractExpiresAt: this.editContractExpiresAt ? new Date(`${this.editContractExpiresAt}T23:59:59Z`).toISOString() : null,
      customQuota: Object.keys(customQuota).length > 0 ? customQuota : null
    }).subscribe({
      next: () => {
        this.isSaving.set(false);
        this.statusBanner.set({ type: 'success', text: `Updated account & allocations for ${user.email || user.uid}.` });
        this.editingUser.set(null);
        this.loadUsers();
      },
      error: (err) => {
        this.isSaving.set(false);
        this.statusBanner.set({ type: 'error', text: `Failed to update user: ${err?.error?.error || err.message}` });
      }
    });
  }

  public decideRequest(user: AdminUserRecord, decision: 'approve' | 'deny', approvedTier?: 'academic' | 'contract'): void {
    const label = decision === 'approve'
      ? `Approve ${user.email} for ${(approvedTier || user.allocationRequest?.requestedTier || 'academic').toUpperCase()} tier? Optional admin note:`
      : `Deny allocation request for ${user.email}? Optional reason for user:`;
    const note = window.prompt(label, '');
    if (note === null) return;

    this.isSaving.set(true);
    this.statusBanner.set(null);
    this.quotaService.decideAllocationRequest(user.uid, {
      decision,
      approvedTier: decision === 'approve' ? (approvedTier || user.allocationRequest?.requestedTier || 'academic') : undefined,
      adminNote: note
    }).subscribe({
      next: () => {
        this.isSaving.set(false);
        this.statusBanner.set({
          type: 'success',
          text: decision === 'approve'
            ? `Approved ${user.email} (${(approvedTier || 'academic').toUpperCase()} tier).`
            : `Denied allocation request for ${user.email}.`
        });
        this.loadUsers();
      },
      error: (err) => {
        this.isSaving.set(false);
        this.statusBanner.set({ type: 'error', text: `Decision failed: ${err?.error?.error || err.message}` });
      }
    });
  }

  // --- Admin Account Deletion & Auth <-> Firestore <-> Storage Sync ---

  public isCurrentAdminUid(uid: string): boolean {
    return this.authService.currentUser()?.uid === uid;
  }

  public inspectUserForDeletion(uid: string): void {
    this.isLoadingDeletePreview.set(true);
    this.deletePreview.set(null);
    this.statusBanner.set(null);
    this.quotaService.getAdminDeletePreview(uid).subscribe({
      next: (res) => {
        this.isLoadingDeletePreview.set(false);
        this.deletePreview.set(res?.preview || null);
      },
      error: (err) => {
        this.isLoadingDeletePreview.set(false);
        this.statusBanner.set({
          type: 'error',
          text: `Failed to inspect account '${uid}': ${err?.error?.error || err.message}`
        });
      }
    });
  }

  public confirmDeleteUser(uid: string, email: string, scope: 'all' | 'orphaned_data' = 'all'): void {
    const label = scope === 'all'
      ? `PERMANENTLY DELETE user '${email || uid}' (UID: ${uid}) from Firebase Auth, Firestore (all subcollections), and Cloud Storage?\n\nType DELETE to confirm:`
      : `Purge orphaned Firestore & Cloud Storage data for UID '${uid}'?\n\nType DELETE to confirm:`;
    const typed = window.prompt(label, '');
    if (typed === null) return;
    if (typed.trim() !== 'DELETE') {
      this.statusBanner.set({ type: 'error', text: 'Deletion cancelled — confirmation text did not match DELETE.' });
      return;
    }

    this.isDeletingUser.set(true);
    this.statusBanner.set(null);
    this.quotaService.deleteAdminUser(uid, scope).subscribe({
      next: (res) => {
        this.isDeletingUser.set(false);
        const st = res?.summary?.steps || {};
        this.statusBanner.set({
          type: 'success',
          text: `Deleted '${email || uid}': Auth=${st.authDeleted ? 'deleted' : 'kept/absent'}, Firestore=${st.firestoreDeleted ? 'purged' : 'skipped'}, Storage=${st.storageFilesDeleted || 0} file(s) removed.`
        });
        if (this.editingUser()?.uid === uid) {
          this.editingUser.set(null);
          this.deletePreview.set(null);
        }
        this.loadUsers();
        if (this.consistencyAudit()) {
          this.runConsistencyAudit();
        }
      },
      error: (err) => {
        this.isDeletingUser.set(false);
        this.statusBanner.set({
          type: 'error',
          text: `Failed to delete '${uid}': ${err?.error?.error || err.message}`
        });
      }
    });
  }

  public runConsistencyAudit(): void {
    this.isAuditingConsistency.set(true);
    this.statusBanner.set(null);
    this.quotaService.getIdentityConsistencyAudit().subscribe({
      next: (res) => {
        this.isAuditingConsistency.set(false);
        this.consistencyAudit.set(res?.audit || null);
      },
      error: (err) => {
        this.isAuditingConsistency.set(false);
        this.statusBanner.set({
          type: 'error',
          text: `Identity consistency audit failed: ${err?.error?.error || err.message}`
        });
      }
    });
  }

  public reconcileEntry(
    action: 'purge_inconsistent_data' | 'delete_full_account' | 'provision_firestore_profile',
    entryOrUid: IdentityConsistencyEntry | string
  ): void {
    const uid = typeof entryOrUid === 'string' ? entryOrUid : entryOrUid.uid;
    if (action === 'purge_inconsistent_data' || action === 'delete_full_account') {
      const promptMsg = action === 'delete_full_account'
        ? `PERMANENTLY DELETE full account '${uid}' (Firebase Auth + Firestore + Cloud Storage)? Type DELETE to confirm:`
        : `Purge inconsistent Firestore & Cloud Storage data for orphaned UID '${uid}'? Type DELETE to confirm:`;
      const typed = window.prompt(promptMsg, '');
      if (typed === null) return;
      if (typed.trim() !== 'DELETE') {
        this.statusBanner.set({ type: 'error', text: 'Reconciliation cancelled — confirmation did not match DELETE.' });
        return;
      }
    }

    this.isReconciling.set(true);
    this.statusBanner.set(null);
    this.quotaService.reconcileIdentity(action, uid).subscribe({
      next: () => {
        this.isReconciling.set(false);
        const verb = action === 'provision_firestore_profile'
          ? 'Provisioned Firestore profile for'
          : (action === 'delete_full_account' ? 'Permanently deleted full account' : 'Purged orphaned data for');
        this.statusBanner.set({ type: 'success', text: `${verb} '${uid}'.` });
        this.loadUsers();
        this.runConsistencyAudit();
      },
      error: (err) => {
        this.isReconciling.set(false);
        this.statusBanner.set({
          type: 'error',
          text: `Reconciliation failed for '${uid}': ${err?.error?.error || err.message}`
        });
      }
    });
  }

  public purgeAllOrphans(): void {
    const orphanCount = this.consistencyAudit()?.totals?.orphanCount || 0;
    if (orphanCount <= 0) return;
    const typed = window.prompt(
      `Purge ALL ${orphanCount} non-protected orphaned Firestore & Cloud Storage namespace(s) missing from Firebase Auth?\nProtected System namespaces are never touched.\n\nType DELETE to confirm:`,
      ''
    );
    if (typed === null) return;
    if (typed.trim() !== 'DELETE') {
      this.statusBanner.set({ type: 'error', text: 'Batch orphan purge cancelled.' });
      return;
    }

    this.isReconciling.set(true);
    this.statusBanner.set(null);
    this.quotaService.reconcileIdentity('purge_all_orphans').subscribe({
      next: (res) => {
        this.isReconciling.set(false);
        this.statusBanner.set({
          type: 'success',
          text: `Purged ${res?.purgedCount || 0} orphaned Firestore/Storage namespace(s).`
        });
        this.loadUsers();
        this.runConsistencyAudit();
      },
      error: (err) => {
        this.isReconciling.set(false);
        this.statusBanner.set({
          type: 'error',
          text: `Batch orphan purge failed: ${err?.error?.error || err.message}`
        });
      }
    });
  }

  public formatConsistencyStatus(status: string): string {
    switch (status) {
      case 'orphan_firestore_and_storage': return 'Orphan (Firestore + Storage)';
      case 'orphan_firestore_only': return 'Orphan (Firestore only)';
      case 'orphan_storage_only': return 'Orphan (Storage only)';
      case 'auth_without_firestore': return 'Auth Only (No Firestore Doc)';
      default: return status;
    }
  }
}
