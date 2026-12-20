import { Component, EventEmitter, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';

import { GuidedTourQuickAction, GuidedTourService } from '../../services/guided-tour.service';

@Component({
  selector: 'app-guided-tour-bar',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    MatButtonModule,
    MatIconModule,
    MatTooltipModule
  ],
  styles: [`
    .tour-shell {
      background: linear-gradient(135deg, #0f172a 0%, #1e3a8a 62%, #0f766e 100%);
      color: #ffffff;
      border-radius: 14px;
      margin-bottom: 16px;
      box-shadow: 0 10px 26px rgba(15, 23, 42, 0.16);
      overflow: hidden;
      border: 1px solid rgba(125, 211, 252, 0.35);
    }

    .tour-topbar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 10px 16px;
      background: rgba(15, 23, 42, 0.35);
    }

    .tour-brand {
      display: flex;
      align-items: center;
      gap: 10px;
      min-width: 0;

      mat-icon {
        color: #38bdf8;
        flex-shrink: 0;
      }

      .tour-titles {
        display: flex;
        flex-direction: column;

        strong {
          font-size: 0.92rem;
          font-weight: 800;
          letter-spacing: -0.01em;
        }

        span {
          font-size: 0.75rem;
          color: #bae6fd;
        }
      }
    }

    .step-pills {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
    }

    .step-pill {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      border: 1px solid rgba(255, 255, 255, 0.3);
      background: rgba(255, 255, 255, 0.08);
      color: #e2e8f0;
      border-radius: 999px;
      padding: 3px 10px;
      font-size: 0.74rem;
      font-weight: 700;
      cursor: pointer;
      transition: all 0.14s ease;

      &:hover {
        background: rgba(255, 255, 255, 0.2);
      }

      &.active {
        background: #ffffff;
        color: #0f172a;
        border-color: #ffffff;
      }

      &.completed:not(.active) {
        background: rgba(16, 185, 129, 0.25);
        border-color: rgba(52, 211, 153, 0.7);
        color: #d1fae5;
      }

      mat-icon {
        font-size: 14px;
        width: 14px;
        height: 14px;
      }
    }

    .topbar-controls {
      display: flex;
      align-items: center;
      gap: 4px;

      a, button {
        color: #e0f2fe;
      }
    }

    .tour-body {
      padding: 14px 18px 16px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .step-heading-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;

      h3 {
        margin: 0;
        font-size: 1.04rem;
        font-weight: 800;
        display: flex;
        align-items: center;
        gap: 8px;
      }

      .paper-ref-chip {
        background: rgba(255, 255, 255, 0.14);
        border: 1px solid rgba(255, 255, 255, 0.28);
        color: #e0f2fe;
        font-size: 0.74rem;
        font-weight: 700;
        padding: 3px 10px;
        border-radius: 999px;
      }
    }

    .step-summary {
      margin: 0;
      font-size: 0.87rem;
      color: #dbeafe;
      line-height: 1.5;
    }

    .step-instructions {
      margin: 0;
      padding-left: 18px;
      font-size: 0.83rem;
      color: #f8fafc;
      line-height: 1.5;

      li {
        margin-bottom: 3px;
      }
    }

    .quick-actions-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
      margin-top: 2px;

      .qa-btn {
        background: rgba(255, 255, 255, 0.14);
        color: #ffffff;
        border: 1px solid rgba(255, 255, 255, 0.35);
        border-radius: 8px;
        font-size: 0.78rem;
        font-weight: 700;
        padding: 4px 10px;
        display: inline-flex;
        align-items: center;
        gap: 5px;
        cursor: pointer;

        &:hover {
          background: rgba(255, 255, 255, 0.25);
        }

        mat-icon {
          font-size: 16px;
          width: 16px;
          height: 16px;
          color: #7dd3fc;
        }
      }
    }

    .tour-footer-bar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding-top: 8px;
      border-top: 1px solid rgba(255, 255, 255, 0.18);

      .nav-btns {
        display: flex;
        align-items: center;
        gap: 8px;
        flex-wrap: wrap;
      }

      .btn-light {
        background: #ffffff;
        color: #0f172a;
        font-weight: 700;
      }

      .btn-ghost {
        color: #ffffff;
        border-color: rgba(255, 255, 255, 0.45);
      }

      .task-indicator {
        font-size: 0.78rem;
        color: #bae6fd;
        display: inline-flex;
        align-items: center;
        gap: 6px;

        button {
          color: #ffffff;
          text-decoration: underline;
          background: transparent;
          border: none;
          cursor: pointer;
          font-weight: 700;
          padding: 0;
          font-size: 0.78rem;
        }
      }
    }
  `],
  template: `
    @if (tourService.activeTour(); as tour) {
      @if (tourService.currentStep(); as step) {
        <section class="tour-shell" aria-label="Interactive Guided Walkthrough">
          <div class="tour-topbar">
            <div class="tour-brand">
              <mat-icon>explore</mat-icon>
              <div class="tour-titles">
                <strong>{{ tour.title }}</strong>
                <span>{{ tour.subtitle }}</span>
              </div>
            </div>

            <div class="step-pills">
              @for (s of tour.steps; track s.id; let idx = $index) {
                <button
                  type="button"
                  class="step-pill"
                  [class.active]="idx === tourService.currentStepIndex()"
                  [class.completed]="tourService.isStepCompleted(s.id)"
                  [matTooltip]="'Step ' + s.stepNumber + ': ' + s.title"
                  (click)="onSelectStep(idx)"
                >
                  @if (tourService.isStepCompleted(s.id)) {
                    <mat-icon>check</mat-icon>
                  }
                  <span>{{ s.stepNumber }}</span>
                </button>
              }
            </div>

            <div class="topbar-controls">
              <a
                mat-icon-button
                [routerLink]="tour.guideRoute"
                matTooltip="Open Public Reference Showcase (/guide/hexadecane-v1)"
              >
                <mat-icon>menu_book</mat-icon>
              </a>
              <button
                mat-icon-button
                type="button"
                [matTooltip]="tourService.isCollapsed() ? 'Expand Guided Tour instructions' : 'Minimize Guided Tour bar'"
                (click)="tourService.toggleCollapsed()"
              >
                <mat-icon>{{ tourService.isCollapsed() ? 'expand_more' : 'expand_less' }}</mat-icon>
              </button>
              <button
                mat-icon-button
                type="button"
                matTooltip="Exit Guided Tour"
                (click)="tourService.exitTour()"
              >
                <mat-icon>close</mat-icon>
              </button>
            </div>
          </div>

          @if (!tourService.isCollapsed()) {
            <div class="tour-body">
              <div class="step-heading-row">
                <h3>
                  <span>Chapter {{ step.stepNumber }} of {{ tour.steps.length }}: {{ step.title }}</span>
                </h3>
                <span class="paper-ref-chip">{{ step.paperRef }}</span>
              </div>

              <p class="step-summary">{{ step.summary }}</p>

              <ul class="step-instructions">
                @for (line of step.instructions; track line) {
                  <li>{{ line }}</li>
                }
              </ul>

              @if (step.quickActions && step.quickActions.length > 0) {
                <div class="quick-actions-row">
                  @for (qa of step.quickActions; track qa.label) {
                    <button type="button" class="qa-btn" (click)="onQuickAction(qa)">
                      <mat-icon>{{ qa.icon }}</mat-icon>
                      <span>{{ qa.label }}</span>
                    </button>
                  }
                </div>
              }

              <div class="tour-footer-bar">
                <div class="task-indicator">
                  <mat-icon style="font-size: 16px; width: 16px; height: 16px;">push_pin</mat-icon>
                  <span>Target tool: <strong>{{ step.taskLabel }}</strong></span>
                  <button type="button" (click)="navigateToTask.emit(step.taskId)">Re-open Tool</button>
                </div>

                <div class="nav-btns">
                  <button
                    mat-stroked-button
                    type="button"
                    class="btn-ghost"
                    [disabled]="tourService.currentStepIndex() === 0"
                    (click)="onPrev()"
                  >
                    <mat-icon>arrow_back</mat-icon> Prev
                  </button>

                  <button
                    mat-stroked-button
                    type="button"
                    class="btn-ghost"
                    (click)="tourService.markStepCompleted(step.id)"
                  >
                    <mat-icon>check_circle</mat-icon>
                    {{ tourService.isStepCompleted(step.id) ? 'Completed' : 'Mark Done' }}
                  </button>

                  @if (tourService.currentStepIndex() < tour.steps.length - 1) {
                    <button mat-flat-button type="button" class="btn-light" (click)="onNext()">
                      Next Chapter <mat-icon>arrow_forward</mat-icon>
                    </button>
                  } @else {
                    <button mat-flat-button type="button" class="btn-light" (click)="onFinish()">
                      Finish Walkthrough <mat-icon>celebration</mat-icon>
                    </button>
                  }
                </div>
              </div>
            </div>
          }
        </section>
      }
    }
  `
})
export class GuidedTourBarComponent {
  @Output() public navigateToTask = new EventEmitter<string>();

  constructor(public tourService: GuidedTourService) {}

  public onSelectStep(index: number): void {
    const step = this.tourService.goToStep(index);
    if (step) {
      this.navigateToTask.emit(step.taskId);
    }
  }

  public onPrev(): void {
    const step = this.tourService.prevStep();
    if (step) {
      this.navigateToTask.emit(step.taskId);
    }
  }

  public onNext(): void {
    const step = this.tourService.nextStep();
    if (step) {
      this.navigateToTask.emit(step.taskId);
    }
  }

  public onFinish(): void {
    const step = this.tourService.currentStep();
    if (step) {
      this.tourService.markStepCompleted(step.id);
    }
    this.tourService.exitTour();
  }

  public onQuickAction(action: GuidedTourQuickAction): void {
    const taskId = this.tourService.applyQuickAction(action);
    this.navigateToTask.emit(taskId);
  }
}
