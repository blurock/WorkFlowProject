import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTabsModule } from '@angular/material/tabs';
import { MatDividerModule } from '@angular/material/divider';

@Component({
  selector: 'app-how-to-cite-dialog',
  standalone: true,
  imports: [
    CommonModule,
    MatDialogModule,
    MatButtonModule,
    MatIconModule,
    MatTabsModule,
    MatDividerModule
  ],
  template: `
    <div class="cite-dialog">
      <div class="cite-header">
        <div class="title-row">
          <mat-icon color="primary">menu_book</mat-icon>
          <div>
            <h2>How to Cite &amp; Licensing</h2>
            <p class="sub">Academic attribution for REACTCLOUD, AnalysisSuite &amp; curated system chemical catalogs</p>
          </div>
        </div>
        <button mat-icon-button type="button" (click)="close()" aria-label="Close">
          <mat-icon>close</mat-icon>
        </button>
      </div>

      <mat-dialog-content class="cite-body">
        <div class="copied-toast" *ngIf="copiedLabel">
          <mat-icon>check_circle</mat-icon>
          <span>Copied {{ copiedLabel }} to clipboard.</span>
        </div>

        <mat-tab-group animationDuration="150ms">
          <mat-tab label="BibTeX">
            <div class="tab-panel">
              <pre class="code-snippet">{{ bibtexCitation }}</pre>
              <button mat-stroked-button color="primary" type="button" (click)="copyText(bibtexCitation, 'BibTeX')">
                <mat-icon>content_copy</mat-icon> Copy BibTeX
              </button>
            </div>
          </mat-tab>

          <mat-tab label="APA / Journal">
            <div class="tab-panel">
              <pre class="code-snippet">{{ apaCitation }}</pre>
              <button mat-stroked-button color="primary" type="button" (click)="copyText(apaCitation, 'APA citation')">
                <mat-icon>content_copy</mat-icon> Copy APA Citation
              </button>
            </div>
          </mat-tab>

          <mat-tab label="RIS">
            <div class="tab-panel">
              <pre class="code-snippet">{{ risCitation }}</pre>
              <button mat-stroked-button color="primary" type="button" (click)="copyText(risCitation, 'RIS citation')">
                <mat-icon>content_copy</mat-icon> Copy RIS
              </button>
            </div>
          </mat-tab>
        </mat-tab-group>

        <mat-divider class="my-div"></mat-divider>

        <div class="license-grid">
          <div class="lic-card">
            <div class="lic-head">
              <mat-icon color="primary">code</mat-icon>
              <strong>Software Source Code</strong>
            </div>
            <p>
              Licensed under <strong>GNU AGPL-3.0-or-later</strong> (<code>LICENSE</code>).
              Free to use, study, modify, and share; modified network deployments must disclose corresponding source.
            </p>
          </div>

          <div class="lic-card">
            <div class="lic-head">
              <mat-icon color="accent">science</mat-icon>
              <strong>System Chemical Catalogs &amp; Docs</strong>
            </div>
            <p>
              Curated molecules, reaction patterns, pathways, and Benson tables are licensed under
              <strong>CC BY-NC-SA 4.0</strong> (<code>DATA_LICENSE</code>). Commercial licensing &amp; contracts:
              <a href="mailto:edward.blurock&#64;esblurock.info">edward.blurock&#64;esblurock.info</a>.
            </p>
          </div>
        </div>
      </mat-dialog-content>

      <mat-dialog-actions align="end" class="cite-actions">
        <button mat-raised-button color="primary" type="button" (click)="close()">Done</button>
      </mat-dialog-actions>
    </div>
  `,
  styles: [`
    .cite-dialog { min-width: 460px; max-width: 680px; }
    .cite-header { display: flex; justify-content: space-between; align-items: flex-start; padding: 18px 22px 8px; }
    .title-row { display: flex; align-items: flex-start; gap: 10px; }
    .title-row mat-icon { font-size: 28px; width: 28px; height: 28px; margin-top: 2px; }
    .title-row h2 { margin: 0; font-size: 1.2rem; color: #0f172a; }
    .sub { margin: 2px 0 0; font-size: 0.82rem; color: #64748b; }
    .cite-body { padding: 8px 22px !important; display: flex; flex-direction: column; gap: 12px; }
    .copied-toast { display: flex; align-items: center; gap: 6px; padding: 8px 12px; border-radius: 6px; background: #dcfce7; color: #166534; font-size: 0.84rem; }
    .tab-panel { padding: 12px 2px 4px; display: flex; flex-direction: column; align-items: flex-start; gap: 10px; }
    .code-snippet { width: 100%; box-sizing: border-box; margin: 0; padding: 12px; border-radius: 8px; background: #0f172a; color: #e2e8f0; font-size: 0.8rem; white-space: pre-wrap; word-break: break-word; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    .my-div { margin: 6px 0; }
    .license-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 10px; }
    .lic-card { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px 12px; font-size: 0.82rem; color: #334155; }
    .lic-head { display: flex; align-items: center; gap: 6px; margin-bottom: 4px; color: #0f172a; }
    .lic-card p { margin: 0; line-height: 1.45; }
    .cite-actions { padding: 8px 22px 16px !important; }
  `]
})
export class HowToCiteDialogComponent {
  private dialogRef = inject(MatDialogRef<HowToCiteDialogComponent>);
  public copiedLabel = '';

  public readonly bibtexCitation = `@software{blurock_reactcloud_2026,
  author       = {Blurock, Edward S.},
  title        = {{REACTCLOUD \\& AnalysisSuite: Cloud-Native Chemical Mechanism Generation and Reaction Mechanism Graph Analysis Platform}},
  year         = 2026,
  version      = {2.0.0},
  url          = {https://blurock-database.web.app},
  note         = {Software: GNU AGPL-3.0; System Chemical Catalogs: CC BY-NC-SA 4.0}
}`;

  public readonly apaCitation =
    'Blurock, E. S. (2026). REACTCLOUD & AnalysisSuite: Cloud-Native Chemical Mechanism Generation and Reaction Mechanism Graph Analysis Platform (Version 2.0.0) [Computer software]. https://blurock-database.web.app';

  public readonly risCitation = `TY  - COMP
AU  - Blurock, Edward S.
TI  - REACTCLOUD & AnalysisSuite: Cloud-Native Chemical Mechanism Generation and Reaction Mechanism Graph Analysis Platform
PY  - 2026
VL  - 2.0.0
UR  - https://blurock-database.web.app
N1  - Software: GNU AGPL-3.0; System Chemical Catalogs: CC BY-NC-SA 4.0
ER  -`;

  public copyText(text: string, label: string): void {
    if (navigator?.clipboard?.writeText) {
      navigator.clipboard.writeText(text).then(() => {
        this.copiedLabel = label;
        setTimeout(() => (this.copiedLabel = ''), 2500);
      });
    }
  }

  public close(): void {
    this.dialogRef.close();
  }
}
