import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ActivityService } from '../../core/activity.service';
import { AuthService } from '../../core/auth.service';
import { CompaniesService } from '../../core/companies.service';
import { Severity } from '../../core/models';
import { MovementsService } from '../../core/movements.service';
import { ProductsService } from '../../core/products.service';
import { SettingsService } from '../../core/settings.service';
import { monthStartStr, SEVERITY_META, sum, todayStr } from '../../core/util';
import { BarChartComponent, BarDatum } from '../../shared/charts/bar-chart';
import { DonutChartComponent, DonutSegment } from '../../shared/charts/donut-chart';
import { EmptyStateComponent } from '../../shared/empty-state/empty-state';
import { GoldDustComponent } from '../../shared/gold-dust/gold-dust';
import { PageHeaderComponent } from '../../shared/page-header/page-header';
import { DayPipe, NumPipe, WhenPipe } from '../../shared/pipes';
import { SeverityBadgeComponent } from '../../shared/severity-badge/severity-badge';
import { StatCardComponent } from '../../shared/stat-card/stat-card';

/**
 * Donut palette: natural severity colours — expired red, critical orange,
 * warning amber, ok green.
 */
const SEVERITY_COLORS: Record<Severity, string> = {
  expired: '#ef4444',
  critical: '#f97316',
  warning: '#f59e0b',
  ok: '#22c55e',
};

/** Daily goal for the "إنجاز اليوم" ring (returns recorded per day). */
const DAILY_RETURNS_GOAL = 50;
/** Circumference of the today-ring (r = 30). */
const RING_CIRCUMFERENCE = 2 * Math.PI * 30;
/** How often the dashboard re-reads data so the numbers move on their own. */
const AUTO_REFRESH_MS = 30_000;

@Component({
  selector: 'app-dashboard',
  imports: [
    RouterLink,
    BarChartComponent,
    DonutChartComponent,
    EmptyStateComponent,
    GoldDustComponent,
    PageHeaderComponent,
    SeverityBadgeComponent,
    StatCardComponent,
    DayPipe,
    NumPipe,
    WhenPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.css',
})
export class Dashboard {
  private readonly productsService = inject(ProductsService);
  private readonly companies = inject(CompaniesService);
  private readonly movements = inject(MovementsService);
  private readonly activity = inject(ActivityService);
  private readonly destroyRef = inject(DestroyRef);
  readonly auth = inject(AuthService);
  readonly settings = inject(SettingsService);

  constructor() {
    // Auto-refresh: re-read products, movements and activity every 30s so the
    // numbers (and the live activity feed) move on their own as colleagues
    // work. The count-up animation is first-load only — refreshes set values
    // instantly and flash the changed stat cards instead.
    const timer = window.setInterval(() => {
      void this.productsService.reload();
      void this.movements.reload();
      void this.activity.reload();
    }, AUTO_REFRESH_MS);
    this.destroyRef.onDestroy(() => window.clearInterval(timer));
  }

  readonly rows = this.productsService.rows;
  readonly batchRows = this.productsService.batchRows;

  readonly stats = computed(() => {
    const rows = this.rows();
    const batches = this.batchRows();
    const month = monthStartStr();
    const unitsOf = (severity: Severity) =>
      sum(batches.filter((b) => b.severity === severity).map((b) => b.batch.quantity));
    const monthWaste = this.movements.waste().filter((w) => w.date >= month);
    const costOf = (batchId: string) =>
      this.productsService.batches().find((b) => b.id === batchId)?.costPrice ?? 0;
    return {
      products: rows.length,
      units: sum(rows.map((r) => r.qty)),
      expiredCount: batches.filter((b) => b.severity === 'expired').length,
      expiredUnits: unitsOf('expired'),
      criticalCount: batches.filter((b) => b.severity === 'critical').length,
      criticalUnits: unitsOf('critical'),
      warningCount: batches.filter((b) => b.severity === 'warning').length,
      warningUnits: unitsOf('warning'),
      lowCount: rows.filter((r) => r.low || r.out).length,
      wasteMonth: sum(monthWaste.map((w) => w.quantity)),
      wasteCost: sum(monthWaste.map((w) => w.quantity * costOf(w.batchId))),
    };
  });

  readonly severitySegments = computed<DonutSegment[]>(() =>
    (['expired', 'critical', 'warning', 'ok'] as const).map((severity) => ({
      label: SEVERITY_META[severity].short,
      color: SEVERITY_COLORS[severity],
      value: this.batchRows()
        .filter((b) => b.severity === severity)
        .reduce((total, b) => total + b.batch.quantity, 0),
    })),
  );

  /** Units expiring per month, starting with what already expired. */
  readonly expiryByMonth = computed<BarDatum[]>(() => {
    const batches = this.batchRows();
    const units = (predicate: (r: (typeof batches)[number]) => boolean) =>
      sum(batches.filter(predicate).map((b) => b.batch.quantity));
    const out: BarDatum[] = [
      {
        label: 'منتهي',
        value: units((b) => b.severity === 'expired'),
        color: SEVERITY_META.expired.color,
      },
    ];
    const now = new Date();
    for (let i = 0; i < 6; i++) {
      const date = new Date(now.getFullYear(), now.getMonth() + i, 1);
      const prefix = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
      out.push({
        label: date.toLocaleDateString('ar-EG', { month: 'short' }),
        value: units((b) => b.batch.expiry.startsWith(prefix)),
      });
    }
    return out;
  });

  readonly nearestExpiry = computed(() => this.batchRows().filter((b) => b.days >= 0).slice(0, 8));
  readonly lowStock = computed(() => this.rows().filter((r) => r.low || r.out).slice(0, 8));
  readonly pendingReturns = computed(() =>
    this.movements.returns().filter((r) => r.status === 'pending').slice(0, 8),
  );
  /** Live totals of all pending returns (count, pieces, value from products.cost_price) — shown in the pending-returns card. */
  readonly pendingReturnsSummary = computed(() => {
    const costByProduct = new Map(this.productsService.products().map((p) => [p.id, p.costPrice ?? 0]));
    let quantity = 0;
    let value = 0;
    const pending = this.movements.returns().filter((r) => r.status === 'pending');
    for (const r of pending) {
      quantity += r.quantity;
      value += Math.round((costByProduct.get(r.productId) ?? 0) * r.quantity * 100) / 100;
    }
    return { count: pending.length, quantity, value: Math.round(value * 100) / 100 };
  });

  /** Money with exactly 2 decimals, Latin digits — matches the Excel export totals. */
  fmtMoney(n: number): string {
    return n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  readonly recentActivity = computed(() => this.activity.activity().slice(0, 8));
  readonly isEmpty = computed(() => this.rows().length === 0);
  readonly currency = computed(() => this.settings.settings().currency);

  /** Returns recorded today (any status) — the "إنجاز اليوم" ring. */
  readonly returnsToday = computed(() =>
    this.movements.returns().filter((r) => r.date === todayStr()).length,
  );
  readonly dailyReturnsGoal = DAILY_RETURNS_GOAL;
  readonly todayProgressPct = computed(() =>
    Math.min(100, (this.returnsToday() / DAILY_RETURNS_GOAL) * 100),
  );
  readonly todayRingOffset = computed(
    () => RING_CIRCUMFERENCE * (1 - Math.min(1, this.returnsToday() / DAILY_RETURNS_GOAL)),
  );
  readonly ringCircumference = RING_CIRCUMFERENCE;

  companyName(id: string): string {
    return this.companies.nameOf(id);
  }
}
