import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { JobMonitorService, TrackedJob } from '../../services/job-monitor.service';

@Component({
  selector: 'app-active-job-monitor',
  standalone: true,
  imports: [CommonModule, MatButtonModule, MatIconModule, MatProgressBarModule],
  templateUrl: './active-job-monitor.component.html',
  styleUrls: ['./active-job-monitor.component.scss']
})
export class ActiveJobMonitorComponent {
  public jobMonitor = inject(JobMonitorService);

  public formatElapsed(ms: number): string {
    const totalSec = Math.max(0, Math.floor(ms / 1000));
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;
    if (mins > 0) {
      return `${mins}m ${secs < 10 ? '0' : ''}${secs}s`;
    }
    return `${secs}s`;
  }

  public onStopJob(job: TrackedJob): void {
    this.jobMonitor.cancelJob(job.jobId);
  }

  public onContinueJob(job: TrackedJob, untilComplete: boolean = false): void {
    this.jobMonitor.extendJob(job.jobId, untilComplete);
  }
}
