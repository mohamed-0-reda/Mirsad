import { Component, computed, inject } from '@angular/core';
import { AuthService } from '../../core/auth.service';
import { CompaniesService } from '../../core/companies.service';
import { ExportColumn, ExportService } from '../../core/export.service';
import { RETURN_STATUS_LABEL, returnSourceLabel, wasteReasonLabel } from '../../core/models';
import { MovementsService } from '../../core/movements.service';
import { ProductsService } from '../../core/products.service';
import { errorMessage, todayStr } from '../../core/util';
import { ToastService } from '../../shared/toasts/toast.service';

interface DailyRow {
  section: string;
  item: string;
  detail: string;
  qty: string | number;
  date: string;
  by: string;
}

@Component({
  selector: 'app-reports',
  template: `<section class="container-fluid py-3" dir="rtl"><div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3"><div><h3 class="mb-0">التقارير</h3><p class="text-muted mb-0">ملخص حالة المخزون والحركات المسجلة</p></div>@if (auth.can('reports.view')) {<button type="button" class="btn btn-primary" (click)="exportDaily()"><i class="bi bi-file-earmark-excel me-1"></i>تقرير اليوم</button>}</div><div class="row g-3 mb-3"><div class="col-6 col-xl-3"><div class="card border-0 shadow-sm h-100"><div class="card-body"><small class="text-muted">عدد المنتجات</small><h3>{{products.products().length}}</h3></div></div></div><div class="col-6 col-xl-3"><div class="card border-0 shadow-sm h-100"><div class="card-body"><small class="text-muted">إجمالي الوحدات</small><h3>{{totalQty()}}</h3></div></div></div><div class="col-6 col-xl-3"><div class="card border-0 shadow-sm h-100"><div class="card-body"><small class="text-muted">دفعات منتهية</small><h3>{{expired()}}</h3></div></div></div><div class="col-6 col-xl-3"><div class="card border-0 shadow-sm h-100"><div class="card-body"><small class="text-muted">أصناف منخفضة</small><h3>{{low()}}</h3></div></div></div></div><div class="row g-3"><div class="col-lg-6"><div class="card border-0 shadow-sm h-100"><div class="card-body"><h5>حركة الهالك</h5><p>عدد السجلات: {{movements.waste().length}}</p><p>إجمالي الكميات: {{wasteQty()}}</p></div></div></div><div class="col-lg-6"><div class="card border-0 shadow-sm h-100"><div class="card-body"><h5>حركة المرتجعات</h5><p>عدد السجلات: {{movements.returns().length}}</p><p>إجمالي الكميات: {{returnQty()}}</p><p>الموردين: {{companies.companies().length}}</p></div></div></div></div></section>`,
})
export class Reports {
  readonly products = inject(ProductsService);
  readonly movements = inject(MovementsService);
  readonly companies = inject(CompaniesService);
  readonly auth = inject(AuthService);
  private readonly exporter = inject(ExportService);
  private readonly toast = inject(ToastService);
  readonly totalQty = computed(() => this.products.rows().reduce((n, r) => n + r.qty, 0));
  readonly expired = computed(() => this.products.batchRows().filter((r) => r.severity === 'expired').length);
  readonly low = computed(() => this.products.rows().filter((r) => r.low || r.out).length);
  readonly wasteQty = computed(() => this.movements.waste().reduce((n, r) => n + r.quantity, 0));
  readonly returnQty = computed(() => this.movements.returns().reduce((n, r) => n + r.quantity, 0));

  /** One click: today's stock snapshot + today's waste and returns, as a single Excel file. */
  async exportDaily(): Promise<void> {
    const today = todayStr();
    const rows: DailyRow[] = [];
    for (const r of this.products.rows()) {
      rows.push({
        section: 'حالة المخزون',
        item: r.name,
        detail: `باركود ${r.barcode || '—'} · ${r.category} · ${this.companies.nameOf(r.companyId)}`,
        qty: `${r.qty} ${r.unit}`,
        date: r.nearest ? `تنتهي ${r.nearest.expiry}` : 'لا توجد كمية',
        by: r.low || r.out ? 'يحتاج انتباه' : 'سليم',
      });
    }
    const wasteToday = this.movements.waste().filter((w) => w.date === today);
    if (wasteToday.length) {
      for (const w of wasteToday) {
        rows.push({
          section: 'هالك اليوم',
          item: w.productName,
          detail: `${wasteReasonLabel(w.reason)} · تشغيلة ${w.lot}`,
          qty: w.quantity,
          date: w.date,
          by: w.recordedByName,
        });
      }
    } else {
      rows.push({ section: 'هالك اليوم', item: 'لا يوجد هالك اليوم', detail: '', qty: '', date: today, by: '' });
    }
    const returnsToday = this.movements.returns().filter((r) => r.date === today);
    if (returnsToday.length) {
      for (const r of returnsToday) {
        rows.push({
          section: 'مرتجعات اليوم',
          item: r.productName,
          detail: [RETURN_STATUS_LABEL[r.status], returnSourceLabel(r.notes), r.reason]
            .filter((x) => x && x !== '—')
            .join(' · '),
          qty: r.quantity,
          date: r.date,
          by: r.recordedByName,
        });
      }
    } else {
      rows.push({ section: 'مرتجعات اليوم', item: 'لا توجد مرتجعات اليوم', detail: '', qty: '', date: today, by: '' });
    }
    if (!rows.length) {
      this.toast.warning('لا توجد بيانات للتصدير');
      return;
    }
    const columns: ExportColumn<DailyRow>[] = [
      { header: 'القسم', value: (r) => r.section },
      { header: 'البيان', value: (r) => r.item, width: 34 },
      { header: 'التفاصيل', value: (r) => r.detail, width: 34 },
      { header: 'الكمية', value: (r) => r.qty },
      { header: 'التاريخ', value: (r) => r.date },
      { header: 'بواسطة', value: (r) => r.by },
    ];
    try {
      await this.exporter.excel(`daily-report-${today}`, rows, columns, 'تقرير اليوم', {
        title: 'تقرير اليوم',
      });
      this.toast.success('تم تصدير تقرير اليوم');
    } catch (err) {
      this.toast.error(errorMessage(err));
    }
  }
}
