import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { MatToolbarModule } from '@angular/material/toolbar';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatSidenavModule } from '@angular/material/sidenav';
import { MatListModule } from '@angular/material/list';
import { MatChipsModule } from '@angular/material/chips';
import { MatExpansionModule } from '@angular/material/expansion';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatCardModule } from '@angular/material/card';

import { AuthService } from '../../services/auth.service';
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
import { SearchStructureComponent } from '../search-structure/search-structure.component';
import { AdministrationPanelComponent } from '../administration-panel/administration-panel.component';
import { AnalysisTransferComponent } from '../analysis-transfer/analysis-transfer.component';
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
    SearchStructureComponent,
    AdministrationPanelComponent,
    AnalysisTransferComponent,
    AnalysisMechanismPathsComponent,
    AnalysisWorkspaceComponent,
    AnalysisSetupComponent
  ],
  templateUrl: './task-dashboard.component.html',
  styleUrls: ['./task-dashboard.component.scss']
})
export class TaskDashboardComponent {
  public categories: TaskCategory[];
  public selectedCategory: TaskCategory;
  public selectedTask: CatalogTask;

  constructor(
    public authService: AuthService,
    private categoryRegistry: TaskCategoryRegistry,
    private router: Router
  ) {
    this.categories = this.categoryRegistry.getAllCategories();
    this.selectedCategory = this.categories[0];
    this.selectedTask = this.categories[0].tasks[0];
  }

  public selectTask(category: TaskCategory, task: CatalogTask): void {
    this.selectedCategory = category;
    this.selectedTask = task;
  }

  public selectTaskById(taskId: string): void {
    for (const cat of this.categories) {
      const found = cat.tasks.find(t => t.id === taskId);
      if (found) {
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
