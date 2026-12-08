import { Injectable, inject, signal, computed } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, tap } from 'rxjs';
import { environment } from '../../environments/environment';

export type UserTier = 'free' | 'academic' | 'contract' | 'admin';

export interface EffectiveQuota {
  tier: UserTier;
  label: string;
  monthlyComputeSec: number;
  dailyComputeSec: number;
  softCheckpointSec: number;
  hardJobTimeoutSec: number;
  maxConcurrentJobs: number;
  maxStorageMB: number;
  readOnlyLogRetentionDays: number;
  isAdmin: boolean;
  contractExpired?: boolean;
  contractExpiresAt?: string | null;
  contractNotes?: string;
}

export interface UsageBucket {
  totalWallSec: number;
  totalCpuSec: number;
  jobCount: number;
  peakMemoryMB: number;
  reactcloudWallSec?: number;
  analysiscloudWallSec?: number;
  lastJobAt?: string | null;
  lastJobLabel?: string | null;
}

export interface AllocationRequestRecord {
  uid: string;
  email: string;
  displayName: string;
  requestedTier: 'academic' | 'contract';
  affiliation: string;
  purpose: string;
  reason: string;
  status: 'pending' | 'approved' | 'denied';
  approvedTier?: UserTier | null;
  adminNote?: string | null;
  submittedAt: string;
  decidedAt?: string | null;
  decidedBy?: string | null;
}

export interface MyUsageResponse {
  ok: boolean;
  uid: string;
  email: string;
  displayName: string;
  emailVerified: boolean;
  affiliation: string;
  purpose: string;
  consent?: {
    privacyVersion: string;
    termsVersion: string;
    acceptedAt: string;
  } | null;
  legalVersions?: {
    privacyVersion: string;
    termsVersion: string;
  };
  needsConsent?: boolean;
  isProtectedAccount?: boolean;
  tier: UserTier;
  quota: EffectiveQuota;
  usage: {
    monthKey: string;
    dayKey: string;
    monthly: UsageBucket;
    daily: UsageBucket;
  };
  storageUsedBytes: number;
  allocationRequest: AllocationRequestRecord | null;
  prunableLogs: {
    retentionDays: number;
    oldLogsCount: number;
    oldLogsBytes: number;
    oldLogsMB: number;
  };
  billing: {
    readOnlyMode: boolean;
    pausedReason: string | null;
  };
  accessConfig: {
    requireEmailVerification: boolean;
  };
}

export interface AdminUserRecord {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string | null;
  emailVerified?: boolean;
  providers?: string[];
  role: 'admin' | 'researcher' | 'viewer';
  tier: UserTier;
  authorized: boolean;
  blocked: boolean;
  affiliation?: string;
  purpose?: string;
  contractNotes?: string;
  contractExpiresAt?: string | null;
  allocationRequest?: AllocationRequestRecord | null;
  storageUsedBytes: number;
  securityFlags: any[];
  customQuota?: Partial<EffectiveQuota> | null;
  effectiveQuota?: EffectiveQuota;
  usageMonthly?: UsageBucket;
  usageDaily?: UsageBucket;
  callsLastMinute?: number;
  jobsLastMinute?: number;
  createdAt?: string | null;
  lastLoginAt?: string | null;
}

export interface AccessControlConfig {
  globalMonthlyComputeSec: number;
  requireAdminApprovalForNewUsers: boolean;
  requireEmailVerification: boolean;
  updatedAt?: string | null;
  updatedBy?: string | null;
}

export interface AccountDeletionPreview {
  uid: string;
  isProtected: boolean;
  protectedReason: string | null;
  authExists: boolean;
  authUser: {
    uid: string;
    email: string;
    displayName: string;
    disabled: boolean;
    providers: string[];
    createdAt: string | null;
    lastSignInAt: string | null;
  } | null;
  firestoreProfileExists: boolean;
  firestoreSubcollections: string[];
  firestoreIsPhantom: boolean;
  allocationRequestExists: boolean;
  storage: {
    fileCount: number;
    totalBytes: number;
    totalMB?: number;
    sampleFiles: { path: string; sizeBytes: number; updated: string | null }[];
  };
}

export interface IdentityConsistencyEntry {
  uid: string;
  status: 'orphan_firestore_and_storage' | 'orphan_firestore_only' | 'orphan_storage_only' | 'auth_without_firestore' | string;
  recommendation: string;
  inAuth: boolean;
  authUser: any | null;
  email: string;
  firestoreProfileExists: boolean;
  firestoreSubcollections: string[];
  firestoreIsPhantom: boolean;
  allocationRequestExists: boolean;
  inStorage: boolean;
  storageFileCount: number;
  storageTotalBytes: number;
  storageTotalMB: number;
}

export interface DuplicateEmailGroup {
  email: string;
  count: number;
  accounts: {
    uid: string;
    email: string;
    displayName: string;
    emailVerified: boolean;
    disabled: boolean;
    providers: string[];
    createdAt: string | null;
    lastSignInAt: string | null;
    isProtected: boolean;
  }[];
}

export interface IdentityConsistencyAudit {
  auditedAt: string;
  totals: {
    authUsers: number;
    firestoreNamespaces: number;
    storageNamespaces: number;
    inSyncCount: number;
    inconsistentCount: number;
    orphanCount: number;
    authWithoutFirestoreCount: number;
    duplicateEmailGroupCount: number;
  };
  duplicateEmailGroups: DuplicateEmailGroup[];
  inconsistentEntries: IdentityConsistencyEntry[];
  protectedNamespaces: {
    uid: string;
    inAuth: boolean;
    inFirestore: boolean;
    inStorage: boolean;
    reason: string;
  }[];
}

export interface AdminUsersResponse {
  users: AdminUserRecord[];
  securityConfig?: any;
  accessConfig?: AccessControlConfig;
  globalUsage?: {
    monthKey: string;
    totalWallSec: number;
    totalCpuSec: number;
    jobCount: number;
    peakMemoryMB: number;
  };
  billing?: {
    readOnlyMode: boolean;
    pausedReason: string | null;
  };
  tierDefaults?: Record<UserTier, EffectiveQuota>;
}

@Injectable({
  providedIn: 'root'
})
export class UserQuotaService {
  private http = inject(HttpClient);
  private readonly baseUrl = environment.apiBaseUrl ?? 'http://localhost:8085';

  public readonly myUsage = signal<MyUsageResponse | null>(null);
  public readonly isLoading = signal<boolean>(false);
  public readonly logPruneDismissed = signal<boolean>(false);

  public readonly monthlyPercent = computed(() => {
    const u = this.myUsage();
    if (!u || !u.quota || u.quota.monthlyComputeSec <= 0) return 0;
    return Math.min(100, Math.round((u.usage.monthly.totalWallSec / u.quota.monthlyComputeSec) * 100));
  });

  public readonly hasPrunableLogs = computed(() => {
    const u = this.myUsage();
    return Boolean(u && !this.logPruneDismissed() && (u.prunableLogs?.oldLogsCount || 0) > 0);
  });

  public refreshMyUsage(): Observable<MyUsageResponse> {
    this.isLoading.set(true);
    return this.http.get<MyUsageResponse>(`${this.baseUrl}/api/usage/me`).pipe(
      tap({
        next: (res) => {
          this.isLoading.set(false);
          if (res?.ok) this.myUsage.set(res);
        },
        error: () => {
          this.isLoading.set(false);
        }
      })
    );
  }

  public requestHigherAllocation(payload: {
    requestedTier: 'academic' | 'contract';
    affiliation: string;
    purpose: string;
    reason: string;
  }): Observable<{ ok: boolean; request: AllocationRequestRecord }> {
    return this.http.post<{ ok: boolean; request: AllocationRequestRecord }>(
      `${this.baseUrl}/api/usage/request-allocation`,
      payload
    ).pipe(
      tap((res) => {
        if (res?.ok) {
          this.refreshMyUsage().subscribe({ error: () => {} });
        }
      })
    );
  }

  public pruneOldLogs(days: number): Observable<any> {
    return this.http.post<any>(`${this.baseUrl}/api/logs/prune`, {
      olderThanDays: days,
      accessMode: 'read-only',
      onlyMine: true
    }).pipe(
      tap(() => {
        this.logPruneDismissed.set(true);
        this.refreshMyUsage().subscribe({ error: () => {} });
      })
    );
  }

  // --- Admin Endpoints ---

  public getAdminUsers(): Observable<AdminUsersResponse> {
    return this.http.get<AdminUsersResponse>(`${this.baseUrl}/api/admin/users`);
  }

  public updateAdminUser(
    uid: string,
    patch: {
      role?: 'admin' | 'researcher' | 'viewer';
      tier?: UserTier;
      authorized?: boolean;
      blocked?: boolean;
      clearFlags?: boolean;
      customQuota?: Partial<EffectiveQuota> | null;
      affiliation?: string;
      purpose?: string;
      contractNotes?: string;
      contractExpiresAt?: string | null;
    }
  ): Observable<any> {
    return this.http.patch<any>(`${this.baseUrl}/api/admin/users/${encodeURIComponent(uid)}`, patch);
  }

  public decideAllocationRequest(
    uid: string,
    payload: {
      decision: 'approve' | 'deny';
      approvedTier?: 'academic' | 'contract';
      customQuota?: Partial<EffectiveQuota> | null;
      contractNotes?: string;
      contractExpiresAt?: string | null;
      adminNote?: string;
    }
  ): Observable<any> {
    return this.http.post<any>(
      `${this.baseUrl}/api/admin/allocation-requests/${encodeURIComponent(uid)}/decide`,
      payload
    );
  }

  public updateAccessConfig(patch: Partial<AccessControlConfig>): Observable<{ ok: boolean; accessConfig: AccessControlConfig }> {
    return this.http.put<{ ok: boolean; accessConfig: AccessControlConfig }>(
      `${this.baseUrl}/api/admin/access-config`,
      patch
    );
  }

  public setBillingReadOnlyMode(readOnlyMode: boolean, pausedReason?: string): Observable<any> {
    return this.http.post<any>(`${this.baseUrl}/api/admin/billing/mode`, {
      readOnlyMode,
      pausedReason
    });
  }

  // --- GDPR Self-Service Account Lifecycle ---

  public submitConsent(payload: {
    acceptedPrivacy: boolean;
    acceptedTerms: boolean;
    affiliation?: string;
    purpose?: string;
  }): Observable<any> {
    return this.http.post<any>(`${this.baseUrl}/api/account/consent`, payload).pipe(
      tap(() => {
        this.refreshMyUsage().subscribe({ error: () => {} });
      })
    );
  }

  public updateMyProfile(payload: { affiliation?: string; purpose?: string }): Observable<any> {
    return this.http.patch<any>(`${this.baseUrl}/api/account/profile`, payload).pipe(
      tap(() => {
        this.refreshMyUsage().subscribe({ error: () => {} });
      })
    );
  }

  public exportMyData(): Observable<Blob> {
    return this.http.get(`${this.baseUrl}/api/account/export`, { responseType: 'blob' });
  }

  public getMyDeletePreview(): Observable<{ ok: boolean; preview: AccountDeletionPreview }> {
    return this.http.get<{ ok: boolean; preview: AccountDeletionPreview }>(`${this.baseUrl}/api/account/delete-preview`);
  }

  public deleteMyAccount(confirmText: string): Observable<any> {
    return this.http.request<any>('DELETE', `${this.baseUrl}/api/account/me`, {
      body: { confirmText }
    });
  }

  // --- Admin Account Deletion & Auth/Firestore/Storage Consistency ---

  public getAdminDeletePreview(uid: string): Observable<{ ok: boolean; preview: AccountDeletionPreview }> {
    return this.http.get<{ ok: boolean; preview: AccountDeletionPreview }>(
      `${this.baseUrl}/api/admin/users/${encodeURIComponent(uid)}/delete-preview`
    );
  }

  public deleteAdminUser(uid: string, scope: 'all' | 'orphaned_data' = 'all'): Observable<any> {
    return this.http.delete<any>(
      `${this.baseUrl}/api/admin/users/${encodeURIComponent(uid)}?scope=${encodeURIComponent(scope)}`
    );
  }

  public getIdentityConsistencyAudit(): Observable<{ ok: boolean; audit: IdentityConsistencyAudit }> {
    return this.http.get<{ ok: boolean; audit: IdentityConsistencyAudit }>(
      `${this.baseUrl}/api/admin/identity-consistency`
    );
  }

  public reconcileIdentity(
    action: 'purge_inconsistent_data' | 'delete_full_account' | 'provision_firestore_profile' | 'purge_all_orphans',
    uid?: string
  ): Observable<any> {
    return this.http.post<any>(`${this.baseUrl}/api/admin/identity-consistency/reconcile`, {
      action,
      uid
    });
  }

  public formatDurationSec(sec: number): string {
    const s = Math.max(0, Math.round(Number(sec || 0)));
    if (s < 60) return `${s}s`;
    const mins = Math.floor(s / 60);
    const remSec = s % 60;
    if (mins < 60) return remSec > 0 ? `${mins}m ${remSec}s` : `${mins}m`;
    const hrs = Math.floor(mins / 60);
    const remMin = mins % 60;
    return remMin > 0 ? `${hrs}h ${remMin}m` : `${hrs}h`;
  }

  public formatBytes(bytes: number): string {
    const b = Math.max(0, Number(bytes || 0));
    if (b < 1024) return `${b} B`;
    if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
    if (b < 1024 * 1024 * 1024) return `${(b / (1024 * 1024)).toFixed(1)} MB`;
    return `${(b / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  }
}
