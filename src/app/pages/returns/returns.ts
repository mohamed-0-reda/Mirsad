import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CompaniesService } from '../../core/companies.service';
import { ExportColumn, ExportService } from '../../core/export.service';
import { Company, RETURN_STATUS_LABEL, ReturnRecord, returnSourceLabel, ReturnStatus } from '../../core/models';
import { MovementsService } from '../../core/movements.service';
import { ProductsService } from '../../core/products.service';
import { errorMessage, todayStr } from '../../core/util';
import { ToastService } from '../../shared/toasts/toast.service';

/** Arabic-tolerant normalization so partial typing matches supplier names (أ/إ/آ→ا، ى→ي، ة→ه، strip diacritics/tatweel). */
function normalizeAr(text: string): string {
  return (text ?? '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[\u064B-\u0652\u0640]/g, '')
    .trim();
}

@Component({
  selector: 'app-returns',
  imports: [FormsModule],
  template: `
    <section class="container-fluid py-3" dir="rtl">
      <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
        <div>
          <h3 class="mb-0">المرتجعات</h3>
          <p class="text-muted mb-0">تسجيل مرتجع للشركة ومتابعة حالة القيد</p>
        </div>
        <button type="button" class="btn btn-primary" (click)="exportReturns()">
          <i class="bi bi-file-earmark-excel me-1"></i>تصدير Excel
        </button>
      </div>
      <div class="card border-0 shadow-sm mb-3">
        <div class="card-body">
          <div class="row g-3">
            <div class="col-md-6">
              <label class="form-label">بحث بالباركود</label>
              <input
                class="form-control"
                dir="ltr"
                [(ngModel)]="barcodeQuery"
                (ngModelChange)="onBarcodeInput()"
                (keydown.enter)="onBarcodeEnter()"
                placeholder="اكتب أو امسح باركود الصنف"
              />
              @if (barcodeNote) {
                <small
                  class="d-block mt-1"
                  [class.text-danger]="barcodeNoteIsError"
                  [class.text-muted]="!barcodeNoteIsError"
                  >{{ barcodeNote }}</small
                >
              }
            </div>
            <div class="col-md-6">
              <label class="form-label">المنتج والتشغيلة</label>
              <select class="form-select" [(ngModel)]="batchId">
                <option value="">اختر الدفعة</option>
                @for (r of filteredBatchRows; track r.batch.id) {
                  <option [value]="r.batch.id">
                    {{ r.product.name }} — {{ r.companyName }} — متاح {{ r.batch.quantity }}
                  </option>
                }
              </select>
            </div>
            <div class="col-md-2">
              <label class="form-label">الكمية</label>
              <input class="form-control" type="number" min="1" [(ngModel)]="quantity" />
            </div>
            <div class="col-md-4">
              <label class="form-label">التاريخ</label>
              <input class="form-control" type="date" [(ngModel)]="date" />
            </div>
            <div class="col-md-6">
              <label class="form-label">السبب</label>
              <input class="form-control" [(ngModel)]="reason" placeholder="قرب انتهاء الصلاحية" />
            </div>
            <div class="col-md-6">
              <label class="form-label">ملاحظات</label>
              <input class="form-control" [(ngModel)]="notes" />
            </div>
          </div>
          <button class="btn btn-primary mt-3" (click)="save()">تسجيل المرتجع</button>
          <p class="text-danger mt-2 mb-0">{{ error() }}</p>
          <p class="text-success mt-2 mb-0">{{ message() }}</p>
        </div>
      </div>
      <div class="card border-0 shadow-sm">
        <div class="card-body">
          <h5>سجل المرتجعات</h5>
          <div class="position-relative mb-3" style="max-width: 420px">
            <label class="form-label">بحث باسم المورد</label>
            <input
              class="form-control"
              [(ngModel)]="supplierQuery"
              (ngModelChange)="onSupplierInput()"
              (keydown.enter)="onSupplierEnter()"
              (focus)="onSupplierFocus()"
              (blur)="onSupplierBlur()"
              placeholder="اكتب جزء من اسم المورد…"
              autocomplete="off"
            />
            @if (supplierDropdownOpen && supplierSuggestions.length) {
              <ul class="list-group position-absolute w-100 shadow" style="z-index: 20; top: 100%">
                @for (c of supplierSuggestions; track c.id) {
                  <li class="list-group-item list-group-item-action" (mousedown)="selectSupplier(c.id)">
                    {{ c.name }}
                  </li>
                }
              </ul>
            }
            @if (supplierDropdownOpen && supplierQuery.trim().length >= 2 && !supplierSuggestions.length) {
              <small class="d-block mt-1 text-muted">لا يوجد مورد بهذا الاسم</small>
            }
          </div>
          @if (selectedSupplierId) {
            <div class="d-flex flex-wrap align-items-center gap-2 mb-3">
              <span class="text-muted">
                عرض {{ filteredReturns.length }} من {{ movements.returns().length }} مرتجع — {{ selectedSupplierName }}
              </span>
              <button type="button" class="btn btn-sm btn-outline-secondary" (click)="clearSupplierFilter()">
                مسح الفلتر
              </button>
            </div>
          }
          <div class="table-responsive">
            <table class="table align-middle">
              <thead>
                <tr>
                  <th>التاريخ</th>
                  <th>المنتج</th>
                  <th>المصدر</th>
                  <th>الكمية</th>
                  <th>الحالة</th>
                  <th>الإجراء</th>
                </tr>
              </thead>
              <tbody>
                @for (x of filteredReturns; track x.id) {
                  <tr>
                    <td>{{ x.date }}</td>
                    <td>{{ x.productName }}</td>
                    <td>{{ sourceLabel(x.notes) }}</td>
                    <td>{{ x.quantity }}</td>
                    <td>{{ statusLabel[x.status] }}</td>
                    <td>
                      @if (x.status === 'pending') {
                        <button class="btn btn-sm btn-success me-1" (click)="status(x.id, 'completed')">
                          تم القيد
                        </button>
                        <button class="btn btn-sm btn-outline-danger" (click)="status(x.id, 'cancelled')">
                          إلغاء وإرجاع للمخزون
                        </button>
                      }
                    </td>
                  </tr>
                } @empty {
                  <tr>
                    <td colspan="6" class="text-center text-muted">
                      {{ selectedSupplierId ? 'لا توجد مرتجعات لهذا المورد' : 'لا توجد مرتجعات' }}
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </section>
  `,
})
export class Returns {
  readonly products = inject(ProductsService);
  readonly movements = inject(MovementsService);
  readonly companies = inject(CompaniesService);
  private readonly exporter = inject(ExportService);
  private readonly toast = inject(ToastService);
  readonly statusLabel = RETURN_STATUS_LABEL;
  readonly sourceLabel = returnSourceLabel;
  batchId = '';
  barcodeQuery = '';
  quantity = 1;
  date = todayStr();
  reason = 'قرب انتهاء الصلاحية';
  notes = '';
  readonly error = signal('');
  readonly message = signal('');
  supplierQuery = '';
  selectedSupplierId = '';
  supplierDropdownOpen = false;

  /** Batch rows narrowed by the typed barcode (exact match first, then contains). */
  get filteredBatchRows() {
    const q = this.barcodeQuery.trim();
    const rows = this.products.batchRows();
    if (!q) return rows;
    const exact = rows.filter((r) => r.product.barcode && r.product.barcode === q);
    if (exact.length) return exact;
    return rows.filter((r) => r.product.barcode && r.product.barcode.includes(q));
  }

  /** Hint under the barcode field: product with no batches, or no such barcode. */
  get barcodeNote(): string {
    const q = this.barcodeQuery.trim();
    if (!q) return '';
    const all = this.products.products();
    const exact = all.filter((p) => p.barcode && p.barcode === q);
    const matched = exact.length ? exact : all.filter((p) => p.barcode && p.barcode.includes(q));
    if (!matched.length) return 'لا يوجد صنف بهذا الباركود';
    const hasBatch = this.products.batchRows().some((r) => matched.some((p) => p.id === r.product.id));
    return hasBatch ? '' : 'المنتج موجود لكن لا توجد تشغيلات له';
  }

  get barcodeNoteIsError(): boolean {
    return this.barcodeNote === 'لا يوجد صنف بهذا الباركود';
  }

  /** Typing a barcode narrows the dropdown; drop a selection that no longer matches. */
  onBarcodeInput(): void {
    if (this.batchId && !this.filteredBatchRows.some((r) => r.batch.id === this.batchId)) {
      this.batchId = '';
    }
  }

  /** USB scanners type fast and finish with Enter: auto-select the exact barcode's batch. */
  onBarcodeEnter(): void {
    const q = this.barcodeQuery.trim();
    if (!q) return;
    const rows = this.products.batchRows().filter((r) => r.product.barcode && r.product.barcode === q);
    if (rows.length) this.batchId = rows[0].batch.id;
  }

  /** Suppliers whose normalized name contains the typed text (from 2 characters). */
  get supplierSuggestions(): Company[] {
    const q = normalizeAr(this.supplierQuery);
    if (q.length < 2) return [];
    return this.companies.companies().filter((c) => normalizeAr(c.name).includes(q)).slice(0, 8);
  }

  get selectedSupplierName(): string {
    return this.selectedSupplierId ? this.companies.nameOf(this.selectedSupplierId) : '';
  }

  /** Returns narrowed to the selected supplier; all returns when no filter is active. */
  get filteredReturns(): ReturnRecord[] {
    const all = this.movements.returns();
    if (!this.selectedSupplierId) return all;
    const byProduct = new Map(this.products.products().map((p) => [p.id, p.companyId]));
    return all.filter((r) => this.supplierIdOf(r, byProduct) === this.selectedSupplierId);
  }

  /**
   * Supplier of a return: via its product (company_id is null on the imported
   * records), falling back to the "المورد:" name written in the notes.
   */
  supplierIdOf(r: ReturnRecord, byProduct?: Map<string, string>): string {
    const companyId =
      (byProduct ? byProduct.get(r.productId) : this.products.products().find((p) => p.id === r.productId)?.companyId) ||
      r.companyId ||
      '';
    if (companyId && this.companies.companies().some((c) => c.id === companyId)) return companyId;
    const name = (/المورد:\s*([^|]+)/.exec(r.notes ?? '')?.[1] ?? '').trim();
    if (name) {
      const q = normalizeAr(name);
      const byName = this.companies.companies().find((c) => normalizeAr(c.name) === q);
      if (byName) return byName.id;
    }
    return '';
  }

  supplierNameOf(r: ReturnRecord): string {
    const id = this.supplierIdOf(r);
    return id ? this.companies.nameOf(id) : '—';
  }

  /** Typing opens the suggestions; editing the text away from the selected supplier clears the filter. */
  onSupplierInput(): void {
    this.supplierDropdownOpen = true;
    if (this.selectedSupplierId && normalizeAr(this.supplierQuery) !== normalizeAr(this.selectedSupplierName)) {
      this.selectedSupplierId = '';
    }
  }

  onSupplierFocus(): void {
    this.supplierDropdownOpen = true;
  }

  /** Close after a beat so a mousedown on a suggestion lands before the dropdown hides. */
  onSupplierBlur(): void {
    setTimeout(() => (this.supplierDropdownOpen = false), 150);
  }

  /** Enter with exactly one match selects it. */
  onSupplierEnter(): void {
    const list = this.supplierSuggestions;
    if (list.length === 1) this.selectSupplier(list[0].id);
  }

  selectSupplier(id: string): void {
    const company = this.companies.companies().find((c) => c.id === id);
    if (!company) return;
    this.selectedSupplierId = id;
    this.supplierQuery = company.name;
    this.supplierDropdownOpen = false;
  }

  clearSupplierFilter(): void {
    this.selectedSupplierId = '';
    this.supplierQuery = '';
    this.supplierDropdownOpen = false;
  }

  async save() {
    this.error.set('');
    this.message.set('');
    try {
      if (!this.batchId) throw new Error('اختر الدفعة');
      await this.movements.createReturn({
        productId: '',
        batchId: this.batchId,
        quantity: Number(this.quantity),
        reason: this.reason,
        date: this.date,
        notes: this.notes,
      });
      this.message.set('تم تسجيل المرتجع وخصم الكمية من المخزون');
      this.batchId = '';
      this.barcodeQuery = '';
      this.quantity = 1;
      this.notes = '';
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'حدث خطأ');
    }
  }

  async status(id: string, status: Exclude<ReturnStatus, 'pending'>) {
    try {
      await this.movements.setReturnStatus(id, status);
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'حدث خطأ');
    }
  }

  async exportReturns(): Promise<void> {
    const rows = this.filteredReturns;
    if (!rows.length) {
      this.toast.warning('لا توجد بيانات للتصدير');
      return;
    }
    const columns: ExportColumn<ReturnRecord>[] = [
      { header: 'التاريخ', value: (r) => r.date },
      { header: 'المنتج', value: (r) => r.productName, width: 34 },
      { header: 'المورد', value: (r) => this.supplierNameOf(r), width: 28 },
      { header: 'المصدر', value: (r) => returnSourceLabel(r.notes) },
      { header: 'الكمية', value: (r) => r.quantity },
      { header: 'الحالة', value: (r) => RETURN_STATUS_LABEL[r.status] },
    ];
    const supplierName = this.selectedSupplierName;
    try {
      await this.exporter.excel(`returns-${todayStr()}`, rows, columns, 'المرتجعات', {
        title: supplierName ? `تقرير المرتجعات — ${supplierName}` : 'تقرير المرتجعات',
        totalsColumns: [4],
      });
      this.toast.success('تم تصدير تقرير المرتجعات');
    } catch (err) {
      this.toast.error(errorMessage(err));
    }
  }
}
