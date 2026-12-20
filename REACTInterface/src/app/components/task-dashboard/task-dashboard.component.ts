import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MatToolbarModule } from '@angular/material/toolbar';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatSidenavModule } from '@angular/material/sidenav';
import { MatListModule } from '@angular/material/list';
import { MatChipsModule } from '@angular/material/chips';
import { MatExpansionModule } from '@angular/material/expansion';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatCardModule } from '@angular/material/card';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';

import { AuthService } from '../../services/auth.service';
import { GuidedTourService } from '../../services/guided-tour.service';
import { UserQuotaService } from '../../services/user-quota.service';
import { GuidedTourBarComponent } from '../guided-tour-bar/guided-tour-bar.component';
import { UserQuotaDialogComponent } from '../user-quota-dialog/user-quota-dialog.component';
import { GdprConsentDialogComponent } from '../gdpr-consent-dialog/gdpr-consent-dialog.component';
import { HowToCiteDialogComponent } from '../how-to-cite-dialog/how-to-cite-dialog.component';
import { TaskCategoryRegistry } from '../../services/task-category-registry.service';
import { CatalogTask, TaskCategory } from '../../models/task-category.models';
import { TaskListViewComponent } from '../task-list-view/task-list-view.component';
import { SubmechanismCreatorComponent } from '../submechanism-creator/submechanism-creator.component';
import { SubmechanismPathSetComponent } from '../submechanism-path-set/submechanism-path-set.component';
import { ManagePathSetsComponent } from '../manage-path-sets/manage-path-sets.component';
import { CombineSubmechanismsComponent } from '../combine-submechanisms/combine-submechanisms.component';
import { GenericFileInputComponent } from '../generic-file-input/generic-file-input.component';
import { ReadCheckStoreComponent } from '../read-check-store/read-check-store.component';
import { GeneralRxnPatGeneratorComponent } from '../general-rxn-pat-generator/general-rxn-pat-generator.component';
import { GraphicalMoleculeInputComponent } from '../graphical-molecule-input/graphical-molecule-input.component';
import { TestReactionPatternComponent } from '../test-reaction-pattern/test-reaction-pattern.component';
import { MechanismPathwayCreatorComponent } from '../mechanism-pathway-creator/mechanism-pathway-creator.component';
import { MechanismPathwayViewerComponent } from '../mechanism-pathway-viewer/mechanism-pathway-viewer.component';
import { MechanismPathSetViewerComponent } from '../mechanism-path-set-viewer/mechanism-path-set-viewer.component';
import { SearchStructureComponent } from '../search-structure/search-structure.component';
import { AdministrationPanelComponent } from '../administration-panel/administration-panel.component';
import { AnalysisTransferComponent } from '../analysis-transfer/analysis-transfer.component';
import { AnalysisNativeImportComponent } from '../analysis-native-import/analysis-native-import.component';
import { AnalysisMechanismPathsComponent } from '../analysis-mechanism-paths/analysis-mechanism-paths.component';
import { AnalysisWorkspaceComponent } from '../analysis-workspace/analysis-workspace.component';
import { AnalysisSetupComponent } from '../analysis-setup/analysis-setup.component';

@Component({
  selector: 'app-task-dashboard',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    MatToolbarModule,
    MatButtonModule,
    MatIconModule,
    MatSidenavModule,
    MatListModule,
    MatChipsModule,
    MatExpansionModule,
    MatTooltipModule,
    MatCardModule,
    MatDialogModule,
    TaskListViewComponent,
    SubmechanismCreatorComponent,
    SubmechanismPathSetComponent,
    ManagePathSetsComponent,
    CombineSubmechanismsComponent,
    GenericFileInputComponent,
    ReadCheckStoreComponent,
    GeneralRxnPatGeneratorComponent,
    GraphicalMoleculeInputComponent,
    TestReactionPatternComponent,
    MechanismPathwayCreatorComponent,
    MechanismPathwayViewerComponent,
    MechanismPathSetViewerComponent,
    SearchStructureComponent,
    AdministrationPanelComponent,
    AnalysisTransferComponent,
    AnalysisNativeImportComponent,
    AnalysisMechanismPathsComponent,
    AnalysisWorkspaceComponent,
    AnalysisSetupComponent,
    GuidedTourBarComponent
  ],
  templateUrl: './task-dashboard.component.html',
  styleUrls: ['./task-dashboard.component.scss']
})
export class TaskDashboardComponent implements OnInit {
  public categories: TaskCategory[];
  public selectedCategory: TaskCategory;
  public selectedTask: CatalogTask;

  constructor(
    public authService: AuthService,
    public quotaService: UserQuotaService,
    public guidedTourService: GuidedTourService,
    private categoryRegistry: TaskCategoryRegistry,
    private dialog: MatDialog,
    private route: ActivatedRoute,
    private router: Router
  ) {
    this.categories = this.categoryRegistry.getAllCategories();
    this.selectedCategory = this.categories[0];
    this.selectedTask = this.categories[0].tasks[0];
  }

  private consentPrompted = false;

  public ngOnInit(): void {
    this.route.queryParamMap.subscribe(params => {
      const tourId = params.get('tour');
      if (tourId) {
        const stepParam = params.get('step');
        const stepNum = stepParam ? Number(stepParam) : undefined;
        const pattern = params.get('pattern') || undefined;
        const step = this.guidedTourService.startTour(
          tourId,
          Number.isFinite(stepNum) ? stepNum : undefined,
          pattern ? { patternName: pattern } : undefined
        );
        if (step) {
          this.selectTaskById(step.taskId);
        }
      }
    });

    this.quotaService.refreshMyUsage().subscribe({
      next: (usage) => {
        if (usage?.needsConsent && !this.consentPrompted) {
          this.consentPrompted = true;
          this.dialog.open(GdprConsentDialogComponent, {
            width: '560px',
            maxWidth: '95vw',
            disableClose: true
          });
        }
      },
      error: () => {}
    });
  }

  public openQuotaDialog(): void {
    this.dialog.open(UserQuotaDialogComponent, {
      width: '680px',
      maxWidth: '95vw'
    });
  }

  public openHowToCiteDialog(): void {
    this.dialog.open(HowToCiteDialogComponent, {
      width: '660px',
      maxWidth: '95vw'
    });
  }

  public selectTask(category: TaskCategory, task: CatalogTask): void {
    this.selectedCategory = category;
    this.selectedTask = task;
  }

  public startHexadecaneTour(): void {
    const step = this.guidedTourService.activeTour()
      ? this.guidedTourService.currentStep()
      : this.guidedTourService.startTour('hexadecane-v1');
    if (this.guidedTourService.isCollapsed()) {
      this.guidedTourService.toggleCollapsed();
    }
    if (step) {
      this.selectTaskById(step.taskId);
    }
  }

  public selectTaskById(taskId: string): void {
    for (const cat of this.categories) {
      const found = cat.tasks.find(t => t.id === taskId);
      if (found) {
        cat.isExpanded = true;
        this.selectedCategory = cat;
        this.selectedTask = found;
        return;
      }
    }
  }

  public onLogout(): void {
    this.authService.logout();
    this.router.navigate(['/landing']);
  }
}
