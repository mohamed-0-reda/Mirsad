import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CompaniesService } from '../../core/companies.service';
import { ExportColumn, ExportService } from '../../core/export.service';
import { Company, RETURN_STATUS_LABEL, ReturnRecord, returnSourceLabel, ReturnStatus } from '../../core/models';
import { MovementsService } from '../../core/movements.service';
import { PhotoService } from '../../core/photo.service';
import { ProductsService } from '../../core/products.service';
import { errorMessage, todayStr } from '../../core/util';
import { CelebrationService } from '../../shared/celebration/celebration.service';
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

type PolicyFilter = 'all' | 'accepts' | 'refuses';

/** Round a money value to 2 decimals so float noise never reaches the sheet. */
function round2(n: number): number {
  return Math.round(n * 100) / 100;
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
          <div class="returns-summary" role="status" aria-label="ملخص المرتجعات المعلقة">
            <div class="summary-stat">
              <span class="summary-label">المرتجعات المعلقة</span>
              <strong class="summary-value">{{ fmtInt(pendingSummary.count) }}</strong>
              <span class="summary-unit">مرتجع</span>
            </div>
            <div class="summary-stat">
              <span class="summary-label">إجمالي الكمية</span>
              <strong class="summary-value">{{ fmtInt(pendingSummary.quantity) }}</strong>
              <span class="summary-unit">قطعة</span>
            </div>
            <div class="summary-stat summary-stat--value">
              <span class="summary-label">إجمالي القيمة</span>
              <strong class="summary-value">{{ fmtMoney(pendingSummary.value) }}</strong>
              <span class="summary-unit">ج.م</span>
            </div>
          </div>
          @if (hasActiveFilters) {
            <p class="text-muted small mt-0 mb-3">الأرقام أعلاه حسب الفلاتر الحالية</p>
          }
          <div class="d-flex flex-wrap align-items-end gap-3 mb-3">
            <div class="position-relative flex-grow-1" style="max-width: 420px">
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
            <div class="policy-filter">
              <label class="form-label">سياسة المرتجع</label>
              <div class="policy-seg" role="group" aria-label="سياسة المرتجع">
                <span class="policy-pill" [style.inset-inline-start]="policyPillOffset"></span>
                <button type="button" [class.active]="policyFilter === 'all'" (click)="setPolicyFilter('all')">
                  الكل
                </button>
                <button type="button" [class.active]="policyFilter === 'accepts'" (click)="setPolicyFilter('accepts')">
                  <i class="bi bi-check-circle"></i>يقبل<span class="policy-word"> المرتجع</span>
                </button>
                <button type="button" [class.active]="policyFilter === 'refuses'" (click)="setPolicyFilter('refuses')">
                  <i class="bi bi-slash-circle"></i>لا يقبل<span class="policy-word"> المرتجع</span>
                </button>
              </div>
            </div>
          </div>
          @if (hasActiveFilters) {
            <div class="d-flex flex-wrap align-items-center gap-2 mb-3">
              <span class="text-muted">
                عرض {{ filteredReturns.length }} من {{ movements.returns().length }} مرتجع{{ filterDescription }}
              </span>
              <button type="button" class="btn btn-sm btn-outline-secondary" (click)="clearFilters()">
                مسح الفلاتر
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
                    <td>
                      <span class="d-inline-flex align-items-center gap-2">
                        @if (x.photoUrl) {
                          <a [href]="x.photoUrl" target="_blank" rel="noopener" title="عرض صورة المرتجع">
                            <img [src]="x.photoUrl" class="return-thumb" alt="" loading="lazy" />
                          </a>
                        }
                        {{ x.productName }}
                      </span>
                    </td>
                    <td>{{ sourceLabel(x.notes) }}</td>
                    <td>{{ x.quantity }}</td>
                    <td>{{ statusLabel[x.status] }}</td>
                    <td>
                      <span class="d-inline-flex flex-wrap gap-1">
                        <button
                          type="button"
                          class="btn btn-sm btn-outline-secondary"
                          title="إرفاق صورة (دليل المرتجع)"
                          (click)="pickReturnPhoto(x, returnPhotoInput)"
                          [disabled]="photoUploadingId() === x.id"
                        >
                          @if (photoUploadingId() === x.id) {
                            <span class="spinner-border spinner-border-sm"></span>
                          } @else {
                            <i class="bi bi-camera"></i>
                          }
                        </button>
                        @if (x.status === 'pending') {
                          <button class="btn btn-sm btn-success" (click)="status(x.id, 'completed')">
                            تم القيد
                          </button>
                          <button class="btn btn-sm btn-outline-danger" (click)="status(x.id, 'cancelled')">
                            إلغاء وإرجاع للمخزون
                          </button>
                        }
                      </span>
                    </td>
                  </tr>
                } @empty {
                  <tr>
                    <td colspan="6" class="text-center text-muted">
                      {{ hasActiveFilters ? 'لا توجد مرتجعات مطابقة' : 'لا توجد مرتجعات' }}
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </div>
      </div>
      <!-- Return evidence photo: phone camera (capture) or file picker -->
      <input
        #returnPhotoInput
        type="file"
        accept="image/*"
        capture="environment"
        class="d-none"
        (change)="onReturnPhotoSelected($event)"
      />
    </section>
  `,
  styles: [
    `
      .policy-filter {
        flex: 1 1 260px;
        min-width: 0;
        max-width: 460px;
      }
      .policy-seg {
        position: relative;
        display: flex;
        width: 100%;
        max-width: 100%;
        min-width: 0;
        box-sizing: border-box;
        overflow: hidden;
        background: var(--surface-3);
        border: 1px solid var(--border);
        border-radius: 999px;
        padding: 4px;
      }
      .policy-pill {
        position: absolute;
        top: 4px;
        bottom: 4px;
        width: calc((100% - 8px) / 3);
        border-radius: 999px;
        background: linear-gradient(180deg, #fb923c, #f97316);
        box-shadow: 0 1px 3px rgba(15, 23, 42, 0.35);
        transition: inset-inline-start 0.25s ease;
      }
      .policy-seg button {
        position: relative;
        z-index: 1;
        flex: 1 1 0;
        min-width: 0;
        box-sizing: border-box;
        border: 0;
        background: transparent;
        color: var(--muted);
        font-weight: 600;
        font-size: 0.9rem;
        padding: 0.45rem 0.5rem;
        border-radius: 999px;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        cursor: pointer;
      }
      .policy-seg button.active {
        color: #fff;
      }
      .policy-seg button i {
        margin-inline-end: 0.25rem;
      }
      /* Narrow screens: short labels so all three options fit on one row. */
      @media (max-width: 560px) {
        .policy-filter {
          flex-basis: 100%;
          max-width: 100%;
        }
        .policy-seg button {
          font-size: 0.82rem;
          padding: 0.4rem 0.2rem;
        }
        .policy-seg button i {
          margin-inline-end: 0.15rem;
        }
        .policy-word {
          display: none;
        }
      }
      /* Pending-returns summary: count + total qty + total value, live from the loaded data. */
      .returns-summary {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 0.75rem;
        margin: 0.75rem 0 1rem;
      }
      .summary-stat {
        background: var(--surface-3);
        border: 1px solid var(--border);
        border-radius: 0.75rem;
        padding: 0.75rem 1rem;
        display: flex;
        flex-direction: column;
        gap: 0.1rem;
        min-width: 0;
      }
      .summary-label {
        color: var(--muted);
        font-size: 0.85rem;
        font-weight: 600;
      }
      .summary-value {
        font-size: 1.35rem;
        line-height: 1.25;
        overflow-wrap: anywhere;
      }
      .summary-unit {
        color: var(--muted);
        font-size: 0.85rem;
        font-weight: 600;
      }
      .summary-stat--value {
        border-color: var(--brand);
      }
      .summary-stat--value .summary-value {
        color: var(--brand-dark);
      }
      /* Narrow screens: stack the three stats so nothing clips or overflows. */
      @media (max-width: 560px) {
        .returns-summary {
          grid-template-columns: 1fr;
          gap: 0.5rem;
        }
        .summary-stat {
          flex-direction: row;
          align-items: baseline;
          justify-content: space-between;
          gap: 0.5rem;
          padding: 0.6rem 0.85rem;
        }
        .summary-value {
          font-size: 1.15rem;
        }
      }
      /* Return evidence photo thumbnail in the table. */
      .return-thumb {
        width: 40px;
        height: 40px;
        object-fit: cover;
        border-radius: 0.5rem;
        border: 1px solid var(--border);
        background: var(--surface-2);
        flex-shrink: 0;
        display: block;
      }
      @media (max-width: 560px) {
        .return-thumb {
          width: 36px;
          height: 36px;
        }
      }
    `,
  ],
})
export class Returns {
  readonly products = inject(ProductsService);
  readonly movements = inject(MovementsService);
  readonly companies = inject(CompaniesService);
  private readonly exporter = inject(ExportService);
  private readonly photos = inject(PhotoService);
  private readonly toast = inject(ToastService);
  private readonly celebration = inject(CelebrationService);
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
  policyFilter: PolicyFilter = 'all';

  /** Return the next photo attaches to + the row currently uploading. */
  photoTarget: ReturnRecord | null = null;
  readonly photoUploadingId = signal('');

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

  /** Any filter (supplier name or return policy) currently active. */
  get hasActiveFilters(): boolean {
    return !!this.selectedSupplierId || this.policyFilter !== 'all';
  }

  /** " — supplier — policy" suffix for the count line. */
  get filterDescription(): string {
    const parts: string[] = [];
    if (this.selectedSupplierId) parts.push(this.selectedSupplierName);
    if (this.policyFilter === 'accepts') parts.push('يقبل المرتجع');
    if (this.policyFilter === 'refuses') parts.push('لا يقبل المرتجع');
    return parts.length ? ` — ${parts.join(' — ')}` : '';
  }

  /** Sliding pill offset: الكل at the inline-start, then يقبل, then لا يقبل (RTL: right → left). */
  get policyPillOffset(): string {
    const index = this.policyFilter === 'all' ? 0 : this.policyFilter === 'accepts' ? 1 : 2;
    return `calc(4px + (100% - 8px) / 3 * ${index})`;
  }

  setPolicyFilter(policy: PolicyFilter): void {
    this.policyFilter = policy;
  }

  /** Returns narrowed by the supplier and policy filters (both compose); all returns when no filter is active. */
  get filteredReturns(): ReturnRecord[] {
    const all = this.movements.returns();
    if (!this.selectedSupplierId && this.policyFilter === 'all') return all;
    const byProduct = new Map(this.products.products().map((p) => [p.id, p.companyId]));
    const acceptsBySupplier = new Map(this.companies.companies().map((c) => [c.id, c.acceptsReturns]));
    return all.filter((r) => {
      const supplierId = this.supplierIdOf(r, byProduct);
      if (this.selectedSupplierId && supplierId !== this.selectedSupplierId) return false;
      if (this.policyFilter !== 'all') {
        const accepts = acceptsBySupplier.get(supplierId);
        if (accepts === undefined) return false;
        if (this.policyFilter === 'accepts' && !accepts) return false;
        if (this.policyFilter === 'refuses' && accepts) return false;
      }
      return true;
    });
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

  /**
   * Pending-returns summary (count, total pieces, total value) over the
   * current filtered view — with no filters active this is the whole pending
   * set (520 مرتجع / 1356 قطعة / 58,612.90 ج.م). Value mirrors the Excel
   * export exactly: per-row round2(costPrice × quantity), summed.
   */
  get pendingSummary(): { count: number; quantity: number; value: number } {
    const rows = this.filteredReturns.filter((r) => r.status === 'pending');
    let quantity = 0;
    let value = 0;
    for (const r of rows) {
      quantity += r.quantity;
      const cost = this.costPriceOf(r);
      if (cost !== null) value += round2(cost * r.quantity);
    }
    return { count: rows.length, quantity, value: round2(value) };
  }

  /** Integer with thousands separators, Latin digits. */
  fmtInt(n: number): string {
    return n.toLocaleString('en-US');
  }

  /** Money with exactly 2 decimals, Latin digits — matches the Excel export totals. */
  fmtMoney(n: number): string {
    return n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  /**
   * Unit cost price of the return's product (sheet سعر التكلفة), or null when
   * the product has no cost (NULL cost_price). Mirrors supplierNameOf: the
   * product is looked up by the return's productId from the loaded list.
   */
  costPriceOf(r: ReturnRecord): number | null {
    const cost = this.products.products().find((p) => p.id === r.productId)?.costPrice;
    return typeof cost === 'number' && Number.isFinite(cost) ? cost : null;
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

  /** Clear both the supplier-name and the policy filters. */
  clearFilters(): void {
    this.clearSupplierFilter();
    this.policyFilter = 'all';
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
      this.celebration.celebrate();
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

  /** Opens the camera / file picker to attach an evidence photo to this return. */
  pickReturnPhoto(row: ReturnRecord, input: HTMLInputElement): void {
    this.photoTarget = row;
    input.click();
  }

  async onReturnPhotoSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    const row = this.photoTarget;
    input.value = '';
    if (!file || !row) return;
    this.photoUploadingId.set(row.id);
    try {
      const url = await this.photos.upload(file, 'returns', row.id);
      await this.movements.setReturnPhoto(row.id, url);
      this.toast.success('تم إرفاق صورة المرتجع');
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'حدث خطأ');
    } finally {
      this.photoUploadingId.set('');
      this.photoTarget = null;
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
      {
        header: 'سعر التكلفة',
        value: (r) => {
          const cost = this.costPriceOf(r);
          return cost === null ? '—' : cost;
        },
      },
      {
        header: 'قيمة التكلفة',
        value: (r) => {
          const cost = this.costPriceOf(r);
          return cost === null ? 0 : round2(cost * r.quantity);
        },
      },
      { header: 'الحالة', value: (r) => RETURN_STATUS_LABEL[r.status] },
    ];
    const supplierName = this.selectedSupplierName;
    const policyLabel =
      this.policyFilter === 'accepts' ? 'يقبل المرتجع' : this.policyFilter === 'refuses' ? 'لا يقبل المرتجع' : '';
    const title = ['تقرير المرتجعات', supplierName, policyLabel].filter((p) => p).join(' — ');
    try {
      await this.exporter.excel(`returns-${todayStr()}`, rows, columns, 'المرتجعات', {
        title,
        totalsColumns: [4, 6],
      });
      this.toast.success('تم تصدير تقرير المرتجعات');
    } catch (err) {
      this.toast.error(errorMessage(err));
    }
  }
}
