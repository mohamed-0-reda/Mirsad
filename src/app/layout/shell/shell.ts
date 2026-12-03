import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  ActivatedRoute,
  NavigationEnd,
  Router,
  RouterLink,
  RouterLinkActive,
  RouterOutlet,
} from '@angular/router';
import { filter } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AuthService } from '../../core/auth.service';
import { Permission } from '../../core/models';
import { MovementsService } from '../../core/movements.service';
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
      { label: 'سجل النشاط', icon: 'bi-clock-history', link: '/activity-log', perm: 'activity.view' },
      { label: 'الموظفون', icon: 'bi-people', link: '/employees', perm: 'employees.manage' },
      { label: 'النسخ الاحتياطي', icon: 'bi-cloud-arrow-up-fill', link: '/backup', perm: 'backup.manage' },
      { label: 'الإعدادات', icon: 'bi-gear', link: '/settings', perm: 'settings.manage' },
    ],
  },
];

/** localStorage key for the day/night (light/dark) choice. */
const THEME_KEY = 'mirsad.theme';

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
  private readonly route = inject(ActivatedRoute);
  readonly auth = inject(AuthService);
  readonly settings = inject(SettingsService);
  private readonly products = inject(ProductsService);
  private readonly movements = inject(MovementsService);

  /** Sidebar/drawer open state — one signal for desktop and mobile.
      Starts open on desktop (≥992px: the docked sidebar is visible on
      load, as before) and closed on mobile (the drawer stays hidden
      until the hamburger opens it). */
  readonly menuOpen = signal(window.innerWidth >= 992);
  readonly alertsOpen = signal(false);
  globalQuery = '';

  /** Day/night mode: light by default, persisted in localStorage. The
      <html data-theme> attribute is set before first paint by the inline
      script in index.html, so there is no light flash on reload. */
  readonly darkMode = signal(false);

  /** Current page title for the mobile header title row. */
  readonly pageTitle = signal('لوحة التحكم');

  /** Whether the current route is the dashboard — the topbar stat chips stay visible on mobile only there. */
  readonly isDashboard = signal(true);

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

    const dark = this.readTheme() === 'dark';
    this.darkMode.set(dark);
    this.applyThemeAttribute(dark);

    this.updateTitle();
    this.router.events
      .pipe(
        filter((e) => e instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.updateTitle());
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
  readonly pendingReturnsCount = computed(
    () => this.movements.returns().filter((r) => r.status === 'pending').length,
  );
  /** First few alerts for the popover; the rest live on the expiry page. */
  readonly alertPreview = computed(() => this.urgentAlerts().slice(0, 8));

  readonly initials = computed(() =>
    (this.auth.currentUser()?.name ?? '')
      .split(/\s+/)
      .map((word) => word.charAt(0))
      .slice(0, 2)
      .join(''),
  );

  readonly roleLabel = computed(() => (this.auth.isAdmin() ? 'مشرف' : 'موظف'));

  toggleTheme(): void {
    const next = !this.darkMode();
    this.darkMode.set(next);
    this.applyThemeAttribute(next);
    try {
      localStorage.setItem(THEME_KEY, next ? 'dark' : 'light');
    } catch {
      // Private mode etc. — the in-memory signal still works for this session.
    }
  }

  private readTheme(): 'dark' | 'light' {
    try {
      return localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  }

  private applyThemeAttribute(dark: boolean): void {
    document.documentElement.dataset['theme'] = dark ? 'dark' : 'light';
  }

  private updateTitle(): void {
    let snap = this.route.snapshot;
    while (snap.firstChild) snap = snap.firstChild;
    const title = (snap.title as string | undefined) ?? 'لوحة التحكم | Mirsad';
    this.pageTitle.set(title.replace(' | Mirsad', ''));
    this.isDashboard.set((snap.routeConfig?.path ?? '') === '');
  }

  closeMenu(): void {
    // On desktop the sidebar is a docked panel, not a drawer: clicking
    // a nav link must not collapse it — only the hamburger does that.
    // On mobile the drawer overlays the content, so navigating away
    // closes it.
    if (window.innerWidth < 992) {
      this.menuOpen.set(false);
    }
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
