import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { CompaniesService } from '../../core/companies.service';
import { ExportColumn, ExportService } from '../../core/export.service';
import { Severity } from '../../core/models';
import { BatchRow, ProductsService } from '../../core/products.service';
import { SettingsService } from '../../core/settings.service';
import { errorMessage, normalizeAr, paginate, SEVERITY_META, todayStr } from '../../core/util';
import { CompanyAutocompleteComponent } from '../../shared/company-autocomplete/company-autocomplete';
import { EmptyStateComponent } from '../../shared/empty-state/empty-state';
import { PageHeaderComponent } from '../../shared/page-header/page-header';
import { PaginationComponent } from '../../shared/pagination/pagination';
import { DayPipe, NumPipe } from '../../shared/pipes';
import { SeverityBadgeComponent } from '../../shared/severity-badge/severity-badge';
import { StatCardComponent } from '../../shared/stat-card/stat-card';
import { ToastService } from '../../shared/toasts/toast.service';

type SeverityFilter = 'all' | Severity;
type WindowDays = 0 | 15 | 30 | 60 | 90 | 180 | 365;
type SortKey = 'days' | 'qty' | 'name';

const SEVERITY_FILTERS: SeverityFilter[] = ['all', 'expired', 'critical', 'warning', 'ok'];

@Component({
  selector: 'app-expiry',
  imports: [
    FormsModule,
    CompanyAutocompleteComponent,
    PageHeaderComponent,
    EmptyStateComponent,
    PaginationComponent,
    SeverityBadgeComponent,
    StatCardComponent,
    DayPipe,
    NumPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './expiry.html',
  styleUrl: './expiry.css',
})
export class Expiry {
  readonly products = inject(ProductsService);
  readonly companies = inject(CompaniesService);
  readonly settings = inject(SettingsService);
  readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly exporter = inject(ExportService);
  private readonly toast = inject(ToastService);

  readonly q = input<string>();

  readonly search = signal('');
  readonly severity = signal<SeverityFilter>('all');
  readonly windowDays = signal<WindowDays>(0);
  readonly companyId = signal('');
  readonly sort = signal<SortKey>('days');
  readonly page = signal(1);
  readonly pageSize = signal(10);

  readonly severityFilters = SEVERITY_FILTERS;
  readonly severityLabels: Record<Severity, string> = {
    expired: SEVERITY_META.expired.short,
    critical: SEVERITY_META.critical.short,
    warning: SEVERITY_META.warning.short,
    ok: SEVERITY_META.ok.short,
  };

  readonly windows: Array<{ value: WindowDays; label: string }> = [
    { value: 0, label: 'كل الدفعات' },
    { value: 15, label: 'خلال 15 يوم' },
    { value: 30, label: 'خلال 30 يوم' },
    { value: 60, label: 'خلال 60 يوم' },
    { value: 90, label: 'خلال 90 يوم' },
    { value: 180, label: 'خلال 180 يوم' },
    { value: 365, label: 'خلال سنة' },
  ];

  private readonly exportColumns: ExportColumn<BatchRow>[] = [
    { header: 'المنتج', value: (r) => r.product.name, width: 34 },
    { header: 'الباركود', value: (r) => r.product.barcode },
    { header: 'المورد', value: (r) => r.companyName, width: 28 },
    { header: 'الدفعة', value: (r) => r.batch.lot },
    { header: 'الكمية', value: (r) => r.batch.quantity },
    { header: 'الوحدة', value: (r) => r.product.unit },
    { header: 'تاريخ الانتهاء', value: (r) => r.batch.expiry },
    { header: 'الأيام المتبقية', value: (r) => r.days },
    { header: 'الحالة', value: (r) => SEVERITY_META[r.severity].label },
  ];

  constructor() {
    effect(() => {
      const q = this.q();
      if (q != null) {
        this.search.set(q);
        this.page.set(1);
      }
    });
  }

  readonly counts = computed<Record<SeverityFilter, number>>(() => {
    const rows = this.products.batchRows();
    return {
      all: rows.length,
      expired: rows.filter((r) => r.severity === 'expired').length,
      critical: rows.filter((r) => r.severity === 'critical').length,
      warning: rows.filter((r) => r.severity === 'warning').length,
      ok: rows.filter((r) => r.severity === 'ok').length,
    };
  });

  readonly filtered = computed<BatchRow[]>(() => {
    const q = normalizeAr(this.search());
    const severity = this.severity();
    const window = this.windowDays();
    const company = this.companyId();
    const list = this.products.batchRows().filter((r) => {
      // The window never hides batches that already expired.
      if (window && r.days > window) return false;
      if (severity !== 'all' && r.severity !== severity) return false;
      if (company && r.product.companyId !== company) return false;
      if (q && !(normalizeAr(r.product.name).includes(q) || r.product.barcode.includes(q) || r.batch.lot.includes(q))) {
        return false;
      }
      return true;
    });
    switch (this.sort()) {
      case 'qty':
        return [...list].sort((a, b) => b.batch.quantity - a.batch.quantity);
      case 'name':
        return [...list].sort((a, b) => a.product.name.localeCompare(b.product.name, 'ar'));
      default:
        return list;
    }
  });

  readonly paged = computed(() => paginate(this.filtered(), this.page(), this.pageSize()));

  get hasFilters(): boolean {
    return !!this.search() || !!this.companyId() || this.severity() !== 'all' || this.windowDays() !== 0;
  }

  setPage(page: number): void {
    this.page.set(page);
  }

  resetPage(): void {
    this.page.set(1);
  }

  setSeverity(severity: SeverityFilter): void {
    this.severity.set(severity);
    this.page.set(1);
  }

  clearFilters(): void {
    this.search.set('');
    this.severity.set('all');
    this.windowDays.set(0);
    this.companyId.set('');
    this.page.set(1);
  }

  toWaste(row: BatchRow): void {
    void this.router.navigate(['/waste'], { queryParams: { product: row.product.id, batch: row.batch.id } });
  }

  toReturn(row: BatchRow): void {
    void this.router.navigate(['/returns'], { queryParams: { product: row.product.id, batch: row.batch.id } });
  }

  async exportList(format: 'csv' | 'excel'): Promise<void> {
    const rows = this.filtered();
    if (!rows.length) {
      this.toast.warning('لا توجد بيانات للتصدير');
      return;
    }
    const filename = `expiry-${todayStr()}`;
    if (format === 'csv') {
      this.exporter.csv(filename, rows, this.exportColumns);
    } else {
      try {
        await this.exporter.excel(filename, rows, this.exportColumns, 'الصلاحية', {
          title: 'تقرير الصلاحية',
          totalsColumns: [4],
        });
      } catch (err) {
        this.toast.error(errorMessage(err));
      }
    }
  }
}
