import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ActivityService } from '../../core/activity.service';
import { AuthService } from '../../core/auth.service';
import { CompaniesService } from '../../core/companies.service';
import { Severity } from '../../core/models';
import { MovementsService } from '../../core/movements.service';
import { ProductsService } from '../../core/products.service';
import { SettingsService } from '../../core/settings.service';
import { monthStartStr, SEVERITY_META, sum } from '../../core/util';
import { BarChartComponent, BarDatum } from '../../shared/charts/bar-chart';
import { DonutChartComponent, DonutSegment } from '../../shared/charts/donut-chart';
import { EmptyStateComponent } from '../../shared/empty-state/empty-state';
import { PageHeaderComponent } from '../../shared/page-header/page-header';
import { DayPipe, NumPipe, WhenPipe } from '../../shared/pipes';
import { SeverityBadgeComponent } from '../../shared/severity-badge/severity-badge';
import { StatCardComponent } from '../../shared/stat-card/stat-card';

/**
 * Donut palette: gold/coffee/vanilla only — the "expired" slice is dark roast
 * coffee brown (clearly darker than amber/gold/vanilla), the "ok" slice is
 * vanilla latte, not the old bright green or red.
 */
const SEVERITY_COLORS: Record<Severity, string> = {
  expired: '#6b4423',
  critical: '#e0a458',
  warning: '#c49a55',
  ok: '#f1e4d1',
};

@Component({
  selector: 'app-dashboard',
  imports: [
    RouterLink,
    BarChartComponent,
    DonutChartComponent,
    EmptyStateComponent,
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
  readonly auth = inject(AuthService);
  readonly settings = inject(SettingsService);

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
  readonly recentActivity = computed(() => this.activity.activity().slice(0, 8));
  readonly isEmpty = computed(() => this.rows().length === 0);
  readonly currency = computed(() => this.settings.settings().currency);

  companyName(id: string): string {
    return this.companies.nameOf(id);
  }
}
