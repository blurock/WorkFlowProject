import { Routes } from '@angular/router';
import { LandingPageComponent } from './components/landing-page/landing-page.component';
import { TaskDashboardComponent } from './components/task-dashboard/task-dashboard.component';
import { LoggingAdminComponent } from './components/logging-admin/logging-admin.component';
import { AdministrationPanelComponent } from './components/administration-panel/administration-panel.component';
import { PrivacyPolicyComponent } from './components/legal/privacy-policy.component';
import { TermsOfServiceComponent } from './components/legal/terms-of-service.component';
import { AccountLevelsGuideComponent } from './components/guides/account-levels-guide.component';
import { StorageGuideComponent } from './components/guides/storage-guide.component';
import { EngineeringUiGuideComponent } from './components/guides/engineering/engineering-ui-guide.component';
import { EngineeringCodebaseGuideComponent } from './components/guides/engineering/engineering-codebase-guide.component';
import { EngineeringDataGuideComponent } from './components/guides/engineering/engineering-data-guide.component';
import { EngineeringOpsGuideComponent } from './components/guides/engineering/engineering-ops-guide.component';
import { authGuard } from './guards/auth.guard';

export const routes: Routes = [
  { path: '', redirectTo: 'landing', pathMatch: 'full' },
  { path: 'landing', component: LandingPageComponent },
  { path: 'guide/accounts', component: AccountLevelsGuideComponent },
  { path: 'guide/storage', component: StorageGuideComponent },
  { path: 'guide/engineering/user-interface', component: EngineeringUiGuideComponent },
  { path: 'guide/engineering/codebase-docker', component: EngineeringCodebaseGuideComponent },
  { path: 'guide/engineering/cloud-data', component: EngineeringDataGuideComponent },
  { path: 'guide/engineering/production-ops', component: EngineeringOpsGuideComponent },
  { path: 'privacy', component: PrivacyPolicyComponent },
  { path: 'terms', component: TermsOfServiceComponent },
  { path: 'dashboard', component: TaskDashboardComponent, canActivate: [authGuard] },
  { path: 'logging-admin', component: LoggingAdminComponent, canActivate: [authGuard] },
  { path: 'admin-panel', component: AdministrationPanelComponent, canActivate: [authGuard] },
  { path: '**', redirectTo: 'landing' }
];
