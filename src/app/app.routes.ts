import { Routes } from '@angular/router';
import { RegisterComponent } from './pages/register/register.component';
import { DashboardComponent } from './pages/dashboard/dashboard.component';
import { TradeListComponent } from './pages/trade-list/trade-list.component';
import { JournalComponent } from './pages/journal/journal.component';

export const routes: Routes = [
  {
    path: '',
    redirectTo: 'login',
    pathMatch: 'full'
  },
  {
    path: 'login',
    loadComponent: () =>
      import('./pages/login/login.component')
        .then(m => m.LoginComponent)
  },
  {
    path: 'register',
    component: RegisterComponent
  },
  {
    path: 'dashboard',
    component: DashboardComponent
  },

  // Add Trade now displays the simple Quick Trade form.
  {
    path: 'add-trade',
    loadComponent: () =>
      import('./pages/quick-trade/quick-trade.component')
        .then(m => m.QuickTradeComponent)
  },

  // Keep old Quick Trade links working.
  {
    path: 'quick-trade',
    redirectTo: 'add-trade',
    pathMatch: 'full'
  },
  {
    path: 'trades',
    component: TradeListComponent
  },
  {
    path: 'journal',
    component: JournalComponent
  },
  {
    path: 'summary',
    loadComponent: () =>
      import('./pages/summary/summary.component')
        .then(m => m.SummaryComponent)
  },

  // Unknown URLs go to Login.
  {
    path: '**',
    redirectTo: 'login'
  }
];