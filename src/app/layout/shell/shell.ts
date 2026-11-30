import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { Permission } from '../../core/models';
import { ProductsService } from '../../core/products.service';
import { SettingsService } from '../../core/settings.service';
import { DayPipe } from '../../shared/pipes';

interface NavItem {
  label: string;
  icon: string;
  link: string;
  perm?: Permission;
  exact?: boolean;
}

interface NavSection {
  heading?: string;
  items: NavItem[];
}

const NAV: NavSection[] = [
  {
    items: [{ label: 'لوحة التحكم', icon: 'bi-grid-1x2-fill', link: '/', exact: true }],
  },
  {
    heading: 'المخزون',
    items: [
      { label: 'المنتجات', icon: 'bi-box-seam', link: '/products' },
      { label: 'متابعة الصلاحية', icon: 'bi-hourglass-split', link: '/expiry', perm: 'expiry.view' },
      { label: 'مراجعة الكميات', icon: 'bi-clipboard2-check', link: '/stock-review', perm: 'review.record' },
    ],
  },
  {
    heading: 'الموردون والحركات',
    items: [
      { label: 'الموردين', icon: 'bi-building', link: '/companies' },
      { label: 'المرتجعات', icon: 'bi-arrow-return-left', link: '/returns', perm: 'returns.record' },
      { label: 'الهالك', icon: 'bi-trash3', link: '/waste', perm: 'waste.record' },
    ],
  },
  {
    heading: 'التقارير والإدارة',
    items: [
      { label: 'التقارير', icon: 'bi-file-earmark-bar-graph', link: '/reports', perm: 'reports.view' },
      { label: 'الموظفون', icon: 'bi-people', link: '/employees', perm: 'employees.manage' },
      { label: 'النسخ الاحتياطي', icon: 'bi-cloud-arrow-up-fill', link: '/backup', perm: 'backup.manage' },
      { label: 'الإعدادات', icon: 'bi-gear', link: '/settings', perm: 'settings.manage' },
    ],
  },
];

@Component({
  selector: 'app-shell',
  imports: [FormsModule, RouterLink, RouterLinkActive, RouterOutlet, DayPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:click)': 'onDocumentClick()' },
  templateUrl: './shell.html',
  styleUrl: './shell.css',
})
export class Shell {
  private readonly router = inject(Router);
  readonly auth = inject(AuthService);
  readonly settings = inject(SettingsService);
  private readonly products = inject(ProductsService);

  readonly menuOpen = signal(false);
  readonly alertsOpen = signal(false);
  globalQuery = '';

  /** Live clock (HH:MM:SS + date), ticking every second. */
  readonly now = signal(new Date());
  readonly timeStr = computed(() => this.now().toLocaleTimeString('ar-EG', { hour12: false }));
  readonly dateStr = computed(() =>
    this.now().toLocaleDateString('ar-EG', { weekday: 'short', day: 'numeric', month: 'short' }),
  );

  constructor() {
    const destroyRef = inject(DestroyRef);
    const timer = window.setInterval(() => this.now.set(new Date()), 1000);
    destroyRef.onDestroy(() => window.clearInterval(timer));
  }

  /** Only the entries the current user is allowed to open. */
  readonly sections = computed<NavSection[]>(() =>
    NAV.map((section) => ({
      ...section,
      items: section.items.filter((item) => !item.perm || this.auth.can(item.perm)),
    })).filter((section) => section.items.length > 0),
  );

  /** Batches expiring within the warning window (expired + critical + warning): the alerts that need action. */
  readonly urgentAlerts = computed(() =>
    this.products
      .batchRows()
      .filter((r) => r.severity === 'expired' || r.severity === 'critical' || r.severity === 'warning'),
  );
  readonly urgentCount = computed(() => this.urgentAlerts().length);

  /** Topbar quick-stat chips (same counts as the dashboard). */
  readonly productsCount = computed(() => this.products.rows().length);
  readonly expiringSoonCount = computed(
    () =>
      this.products
        .batchRows()
        .filter((b) => b.severity === 'expired' || b.severity === 'critical' || b.severity === 'warning').length,
  );
  readonly lowStockCount = computed(() => this.products.rows().filter((r) => r.low || r.out).length);
  /** First few alerts for the popover; the rest live on the expiry page. */
  readonly alertPreview = computed(() => this.urgentAlerts().slice(0, 8));

  readonly initials = computed(() =>
    (this.auth.currentUser()?.name ?? '')
      .split(/\s+/)
      .map((word) => word.charAt(0))
      .slice(0, 2)
      .join(''),
  );

  readonly roleLabel = computed(() => (this.auth.isAdmin() ? 'مدير النظام' : 'موظف'));

  closeMenu(): void {
    this.menuOpen.set(false);
  }

  search(): void {
    const q = this.globalQuery.trim();
    this.router.navigate(['/products'], { queryParams: q ? { q } : {} });
  }

  logout(): void {
    this.auth.logout();
    this.router.navigate(['/login']);
  }

  onDocumentClick(): void {
    this.alertsOpen.set(false);
  }
}
