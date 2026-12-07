import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { finalize } from 'rxjs';
import { JobMonitorService, TrackedJobService } from '../services/job-monitor.service';

function classifyTrackableJob(method: string, url: string, body: any): { service: TrackedJobService; label: string } | null {
  if (method !== 'POST') return null;

  if (url.includes('/api/run-submechanism')) {
    const name = body?.mechName || (body?.molecule && body?.rootName ? `${body.molecule}-${body.rootName}` : 'Submechanism');
    return { service: 'reactcloud', label: `Submechanism: ${name}` };
  }
  if (url.includes('/api/run-combine-submechanisms')) {
    const name = body?.mechName || 'Combined Mechanism';
    return { service: 'reactcloud', label: `Combine Mechanisms: ${name}` };
  }
  if (url.includes('/api/run-task')) {
    const name = body?.inputFile || body?.root || 'REACT Task';
    return { service: 'reactcloud', label: `REACT Task: ${name}` };
  }
  if (url.includes('/api/run-commands')) {
    const name = body?.targetItem || body?.root || 'REACT Command';
    return { service: 'reactcloud', label: `REACT Command: ${name}` };
  }
  if (url.includes('/api/analysis/setup/run')) {
    return { service: 'analysiscloud', label: 'AnalysisSuite Setup Pipeline' };
  }
  if (url.includes('/api/analysis/projects/') && url.includes('/transfer-react')) {
    const name = body?.rootName || body?.objectType || 'Object';
    return { service: 'analysiscloud', label: `Transfer to AnalysisSuite: ${name}` };
  }
  if (url.includes('/api/analysis/projects/') && url.includes('/mechanism-paths')) {
    const name = body?.mechanismName || 'Mechanism';
    return { service: 'analysiscloud', label: `Find Mechanism Paths: ${name}` };
  }
  if (url.includes('/api/analysis/projects/') && /\/run(\?|$)/.test(url)) {
    const name = body?.operationLabel || 'AnalysisSuite Run';
    return { service: 'analysiscloud', label: name };
  }

  return null;
}

/**
 * Automatically attaches `X-Client-Job-Id` to compute job requests and registers them
 * with JobMonitorService so users always see a Stop Job button and interactive "Continue?"
 * checkpoint popup for long-running jobs.
 */
export const jobTrackingInterceptor: HttpInterceptorFn = (req, next) => {
  const match = classifyTrackableJob(req.method, req.url, req.body);
  if (!match) {
    return next(req);
  }

  const jobMonitor = inject(JobMonitorService);
  const clientJobId = `cjob_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  const trackedReq = req.clone({
    setHeaders: {
      'X-Client-Job-Id': clientJobId
    }
  });

  jobMonitor.trackJob(clientJobId, match.label, match.service);

  return next(trackedReq).pipe(
    finalize(() => {
      jobMonitor.finishJob(clientJobId);
    })
  );
};
