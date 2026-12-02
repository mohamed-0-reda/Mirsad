import { Routes } from '@angular/router';
import { authGuard, permissionGuard } from './core/auth.guard';

export const routes: Routes = [
  {
    path: 'login',
    title: 'تسجيل الدخول | Mirsad',
    loadComponent: () => import('./pages/login/login').then((m) => m.Login),
  },
  {
    path: '',
    canActivate: [authGuard],
    loadComponent: () => import('./layout/shell/shell').then((m) => m.Shell),
    children: [
      {
        path: '',
        title: 'لوحة التحكم | Mirsad',
        loadComponent: () => import('./pages/dashboard/dashboard').then((m) => m.Dashboard),
      },
      {
        path: 'products',
        title: 'المنتجات | Mirsad',
        loadComponent: () => import('./pages/products/products').then((m) => m.Products),
      },
      {
        path: 'expiry',
        title: 'متابعة الصلاحية | Mirsad',
        loadComponent: () => import('./pages/expiry/expiry').then((m) => m.Expiry),
      },
      {
        path: 'stock-review',
        title: 'مراجعة الكميات | Mirsad',
        loadComponent: () => import('./pages/stock-review/stock-review').then((m) => m.StockReview),
      },
      {
        path: 'companies',
        title: 'الشركات | Mirsad',
        loadComponent: () => import('./pages/companies/companies').then((m) => m.Companies),
      },
      {
        path: 'returns',
        title: 'المرتجعات | Mirsad',
        loadComponent: () => import('./pages/returns/returns').then((m) => m.Returns),
      },
      {
        path: 'waste',
        title: 'الهالك | Mirsad',
        loadComponent: () => import('./pages/waste/waste').then((m) => m.Waste),
      },
      {
        path: 'reports',
        title: 'التقارير | Mirsad',
        canActivate: [permissionGuard('reports.view')],
        loadComponent: () => import('./pages/reports/reports').then((m) => m.Reports),
      },
      {
        path: 'employees',
        title: 'الموظفون | Mirsad',
        canActivate: [permissionGuard('employees.manage')],
        loadComponent: () => import('./pages/employees/employees').then((m) => m.Employees),
      },
      {
        path: 'backup',
        title: 'النسخ الاحتياطي | Mirsad',
        canActivate: [permissionGuard('backup.manage')],
        loadComponent: () => import('./pages/backup/backup').then((m) => m.Backup),
      },
      {
        path: 'settings',
        title: 'الإعدادات | Mirsad',
        canActivate: [permissionGuard('settings.manage')],
        loadComponent: () => import('./pages/settings/settings').then((m) => m.Settings),
      },
      {
        path: 'activity-log',
        title: 'سجل النشاط | Mirsad',
        canActivate: [permissionGuard('activity.view')],
        loadComponent: () => import('./pages/activity-log/activity-log').then((m) => m.ActivityLog),
      },
    ],
  },
  { path: '**', redirectTo: '' },
];
