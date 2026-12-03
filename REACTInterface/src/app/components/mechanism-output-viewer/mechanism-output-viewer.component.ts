import { Component, EventEmitter, Input, OnChanges, Output, SimpleChanges } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatCardModule } from '@angular/material/card';
import { MatTabsModule } from '@angular/material/tabs';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';

import { CatalogItem, MechanismStorageFile } from '../../services/react-cloud-api.service';
import { MechanismsService } from '../../services/catalog/mechanisms.service';
import { TaskOutputParserService } from '../../services/task-output-parser.service';
import { ChemStructureParserService } from '../../services/chem-structure-parser.service';
import { MoleculeSection } from '../../models/task-list.models';
import { MechanismArtifactViewerComponent } from '../mechanism-artifact-viewer/mechanism-artifact-viewer.component';
import { BensonGroupDetailComponent } from '../task-list-view/details/benson-group-detail.component';

@Component({
  selector: 'app-mechanism-output-viewer',
  standalone: true,
  imports: [
    CommonModule,
    MatCardModule,
    MatTabsModule,
    MatButtonModule,
    MatIconModule,
    MatProgressBarModule,
    MatSnackBarModule,
    MechanismArtifactViewerComponent,
    BensonGroupDetailComponent
  ],
  templateUrl: './mechanism-output-viewer.component.html',
  styleUrls: ['./mechanism-output-viewer.component.scss']
})
export class MechanismOutputViewerComponent implements OnChanges {
  @Input() public mechName: string = '';
  @Input() public subtitle: string = '';
  @Input() public storageDirectory: string = '';
  @Input() public files: MechanismStorageFile[] = [];
  @Input() public executionLog: string = '';
  @Input() public missingReactionPatterns: string[] = [];
  @Input() public errorMessage: string | null = null;
  @Input() public emptyTitle: string = 'No Mechanism Output Yet';
  @Input() public emptyMessage: string = 'Run the task to view generated mechanism files and execution logs.';
  @Input() public showBackButton: boolean = false;
  @Input() public backButtonLabel: string = 'Back to Inputs';

  @Output() public back = new EventEmitter<void>();

  public innerTabIndex: number = 0;
  public isDetailLoading: boolean = false;
  public selectedItem: CatalogItem | null = null;
  public itemDetailOutput: string | null = null;
  public moleculeSections: MoleculeSection[] = [];
  public currentSdfContent: string | null = null;

  constructor(
    private mechanismsService: MechanismsService,
    private taskOutputParser: TaskOutputParserService,
    private chemParser: ChemStructureParserService,
    private snackBar: MatSnackBar
  ) {}

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['mechName'] || changes['files']) {
      this.selectedItem = null;
      this.itemDetailOutput = null;
      this.moleculeSections = [];
      this.currentSdfContent = null;
      this.isDetailLoading = false;
      this.innerTabIndex = 0;
    }
  }

  public fetchCatalogDetails(): void {
    if (!this.mechName) return;
    this.isDetailLoading = true;
    this.selectedItem = {
      id: '1',
      name: this.mechName,
      rawLine: `: --> 1: ${this.mechName}`
    };

    this.mechanismsService.getItemDetails(this.mechName).subscribe({
      next: (detailOutput) => {
        this.itemDetailOutput = detailOutput;
        this.currentSdfContent = this.chemParser.extractSdfContent(detailOutput);
        this.moleculeSections = this.taskOutputParser.parseSectionsFromOutput(
          detailOutput,
          'mechanisms',
          this.currentSdfContent
        );
        this.isDetailLoading = false;
      },
      error: (err) => {
        this.isDetailLoading = false;
        const fallbackText =
          this.executionLog ||
          `Details for ${this.mechName} could not be loaded: ${err?.error?.error || err.message}`;
        this.itemDetailOutput = fallbackText;
        this.moleculeSections = this.taskOutputParser.parseSectionsFromOutput(fallbackText, 'mechanisms', null);
      }
    });
  }

  public toggleAllSections(expanded: boolean): void {
    this.moleculeSections.forEach((sec) => (sec.isExpanded = expanded));
  }

  public copyFullOutput(): void {
    const textToCopy = this.itemDetailOutput || this.executionLog || '';
    if (!textToCopy) return;
    navigator.clipboard.writeText(textToCopy).then(() => {
      this.snackBar.open('Copied mechanism output to clipboard!', 'OK', { duration: 2500 });
    });
  }
}
