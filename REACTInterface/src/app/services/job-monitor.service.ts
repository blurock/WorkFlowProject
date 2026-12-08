import { Injectable, inject, signal, computed } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../environments/environment';
import { UserQuotaService } from './user-quota.service';

export type TrackedJobService = 'reactcloud' | 'analysiscloud';

export interface TrackedJob {
  jobId: string;
  label: string;
  service: TrackedJobService;
  startedAtMs: number;
  elapsedMs: number;
  currentRssMB: number;
  peakMemoryMB: number;
  stdoutBytes: number;
  checkpointPending: boolean;
  checkpointRemainingSec: number;
  checkpointGraceSec: number;
  checkpointDeadlineAtMs: number | null;
  canExtend: boolean;
  extendCount: number;
  isCancelling: boolean;
  isExtending: boolean;
  status: string;
}

interface JobStatusApiResponse {
  ok: boolean;
  found: boolean;
  job?: {
    jobId: string;
    label: string;
    status: string;
    elapsedMs: number;
    currentRssMB: number;
    peakMemoryMB: number;
    stdoutBytes: number;
    checkpointPending: boolean;
    checkpointDeadlineAt: string | null;
    checkpointRemainingSec: number;
    checkpointGraceSec?: number;
    canExtend: boolean;
    extendCount: number;
  } | null;
}

@Injectable({
  providedIn: 'root'
})
export class JobMonitorService {
  private http = inject(HttpClient);
  private quotaService = inject(UserQuotaService);
  private readonly reactBaseUrl = environment.apiBaseUrl ?? 'http://localhost:8085';
  private readonly analysisBaseUrl = (environment as { analysisApiBaseUrl?: string }).analysisApiBaseUrl ?? 'http://localhost:8086';

  public readonly activeJobs = signal<TrackedJob[]>([]);
  public readonly checkpointJob = computed<TrackedJob | null>(() => {
    return this.activeJobs().find(j => j.checkpointPending && !j.isCancelling) || null;
  });

  private tickTimer: ReturnType<typeof setInterval> | null = null;
  private pollTimer: ReturnType<typeof setInterval> | null = null;

  private getJobApiPrefix(service: TrackedJobService): string {
    return service === 'analysiscloud'
      ? `${this.analysisBaseUrl}/api/analysis/jobs`
      : `${this.reactBaseUrl}/api/jobs`;
  }

  public trackJob(jobId: string, label: string, service: TrackedJobService): void {
    const now = Date.now();
    const entry: TrackedJob = {
      jobId,
      label,
      service,
      startedAtMs: now,
      elapsedMs: 0,
      currentRssMB: 0,
      peakMemoryMB: 0,
      stdoutBytes: 0,
      checkpointPending: false,
      checkpointRemainingSec: 0,
      checkpointGraceSec: 90,
      checkpointDeadlineAtMs: null,
      canExtend: true,
      extendCount: 0,
      isCancelling: false,
      isExtending: false,
      status: 'running'
    };
    this.activeJobs.update(list => [...list.filter(j => j.jobId !== jobId), entry]);
    this.ensureTimersRunning();
  }

  public finishJob(jobId: string): void {
    this.activeJobs.update(list => list.filter(j => j.jobId !== jobId));
    if (this.activeJobs().length === 0) {
      this.stopTimers();
    }
    // Refresh compute/RAM quota snapshot shortly after job completion so the toolbar pill stays current
    setTimeout(() => {
      this.quotaService.refreshMyUsage().subscribe({ error: () => {} });
    }, 1200);
  }

  public cancelJob(jobId: string): void {
    const target = this.activeJobs().find(j => j.jobId === jobId);
    if (!target || target.isCancelling) return;

    this.activeJobs.update(list =>
      list.map(j => j.jobId === jobId ? { ...j, isCancelling: true, checkpointPending: false } : j)
    );

    const url = `${this.getJobApiPrefix(target.service)}/${encodeURIComponent(jobId)}/cancel`;
    this.http.post(url, {}).subscribe({
      next: () => {},
      error: () => {
        // Even if server already finished or errored, keep cancelling flag until request settles
      }
    });
  }

  public extendJob(jobId: string, untilComplete: boolean = false): void {
    const target = this.activeJobs().find(j => j.jobId === jobId);
    if (!target || target.isExtending || target.isCancelling) return;

    this.activeJobs.update(list =>
      list.map(j => j.jobId === jobId ? { ...j, isExtending: true } : j)
    );

    const url = `${this.getJobApiPrefix(target.service)}/${encodeURIComponent(jobId)}/extend`;
    this.http.post<any>(url, { untilComplete }).subscribe({
      next: (res) => {
        const updated = res?.job;
        this.activeJobs.update(list =>
          list.map(j =>
            j.jobId === jobId
              ? {
                  ...j,
                  isExtending: false,
                  checkpointPending: false,
                  checkpointRemainingSec: 0,
                  checkpointDeadlineAtMs: null,
                  extendCount: updated?.extendCount ?? j.extendCount + 1,
                  canExtend: updated?.canExtend ?? j.canExtend
                }
              : j
          )
        );
      },
      error: () => {
        this.activeJobs.update(list =>
          list.map(j => j.jobId === jobId ? { ...j, isExtending: false } : j)
        );
      }
    });
  }

  private ensureTimersRunning(): void {
    if (!this.tickTimer) {
      this.tickTimer = setInterval(() => {
        const now = Date.now();
        this.activeJobs.update(list =>
          list.map(j => ({
            ...j,
            elapsedMs: now - j.startedAtMs,
            checkpointRemainingSec:
              j.checkpointPending && j.checkpointDeadlineAtMs
                ? Math.max(0, Math.ceil((j.checkpointDeadlineAtMs - now) / 1000))
                : j.checkpointRemainingSec
          }))
        );
      }, 1000);
    }

    if (!this.pollTimer) {
      this.pollTimer = setInterval(() => this.pollAllActiveJobs(), 2500);
    }
  }

  private stopTimers(): void {
    if (this.tickTimer) {
      clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }

  private pollAllActiveJobs(): void {
    const jobs = this.activeJobs();
    for (const job of jobs) {
      // Only poll jobs that have been running > 2 seconds so instant jobs create zero extra HTTP traffic
      if (Date.now() - job.startedAtMs < 2000) continue;

      const url = `${this.getJobApiPrefix(job.service)}/${encodeURIComponent(job.jobId)}/status`;
      this.http.get<JobStatusApiResponse>(url).subscribe({
        next: (res) => {
          if (!res?.found || !res.job) return;
          const srv = res.job;
          this.activeJobs.update(list =>
            list.map(j =>
              j.jobId === job.jobId
                ? {
                    ...j,
                    status: srv.status || j.status,
                    currentRssMB: srv.currentRssMB || 0,
                    peakMemoryMB: srv.peakMemoryMB || 0,
                    stdoutBytes: srv.stdoutBytes || 0,
                    checkpointPending: Boolean(srv.checkpointPending),
                    checkpointDeadlineAtMs: srv.checkpointDeadlineAt ? new Date(srv.checkpointDeadlineAt).getTime() : null,
                    checkpointRemainingSec: srv.checkpointRemainingSec || 0,
                    checkpointGraceSec: srv.checkpointGraceSec || j.checkpointGraceSec || 90,
                    canExtend: srv.canExtend !== false,
                    extendCount: srv.extendCount || 0
                  }
                : j
            )
          );
        },
        error: () => {
          // Non-fatal status poll miss
        }
      });
    }
  }
}
