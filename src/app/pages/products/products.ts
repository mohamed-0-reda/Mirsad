import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { FormsModule, NgForm } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { CompaniesService } from '../../core/companies.service';
import { ExportColumn, ExportService } from '../../core/export.service';
import { PRODUCT_CATEGORIES, PRODUCT_UNITS } from '../../core/models';
import { PhotoService } from '../../core/photo.service';
import { BatchInput, ProductInput, ProductRow, ProductsService } from '../../core/products.service';
import { errorMessage, normalizeAr, paginate, SEVERITY_META, todayStr } from '../../core/util';
import { DialogService } from '../../shared/confirm-host/dialog.service';
import { CelebrationService } from '../../shared/celebration/celebration.service';
import { CompanyAutocompleteComponent } from '../../shared/company-autocomplete/company-autocomplete';
import { EmptyStateComponent } from '../../shared/empty-state/empty-state';
import { ModalComponent } from '../../shared/modal/modal';
import { PageHeaderComponent } from '../../shared/page-header/page-header';
import { PaginationComponent } from '../../shared/pagination/pagination';
import { DayPipe, NumPipe } from '../../shared/pipes';
import { SeverityBadgeComponent } from '../../shared/severity-badge/severity-badge';
import { ToastService } from '../../shared/toasts/toast.service';
import { BarcodeScanner } from '../../shared/barcode-scanner/barcode-scanner';

type StatusFilter = 'all' | 'expired' | 'critical' | 'warning' | 'low' | 'out';
type SortKey = 'name' | 'expiry' | 'qty' | 'updated';

const STATUS_ORDER: StatusFilter[] = ['all', 'expired', 'critical', 'warning', 'low', 'out'];
const STATUS_LABELS: Record<StatusFilter, string> = {
  all: 'الكل',
  expired: 'منتهي',
  critical: 'حرج',
  warning: 'قريب',
  low: 'نقص',
  out: 'نافد',
};

function emptyProduct(): ProductInput {
  return {
    name: '',
    barcode: '',
    category: '',
    companyId: '',
    unit: 'قطعة',
    minQuantity: 0,
    notes: '',
  };
}

function emptyBatch(): BatchInput {
  return { lot: '', expiry: '', quantity: null, costPrice: null, receivedDate: todayStr() };
}

@Component({
  selector: 'app-products',
  imports: [
    FormsModule,
    ModalComponent,
    BarcodeScanner,
    CompanyAutocompleteComponent,
    PageHeaderComponent,
    EmptyStateComponent,
    PaginationComponent,
    SeverityBadgeComponent,
    DayPipe,
    NumPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './products.html',
  styleUrl: './products.css',
})
export class Products {
  readonly products = inject(ProductsService);
  readonly companies = inject(CompaniesService);
  readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  private readonly dialog = inject(DialogService);
  private readonly celebration = inject(CelebrationService);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly exporter = inject(ExportService);
  private readonly photos = inject(PhotoService);

  /** Bound from the URL (?q=, ?status=, ?new=1). */
  readonly q = input<string>();
  readonly status = input<string>();
  readonly isNew = input<string>();

  readonly search = signal('');
  readonly statusFilter = signal<StatusFilter>('all');
  readonly category = signal('');
  readonly companyId = signal('');
  readonly sort = signal<SortKey>('name');
  readonly page = signal(1);
  readonly pageSize = signal(10);

  readonly statusOrder = STATUS_ORDER;
  readonly statusLabels = STATUS_LABELS;
  readonly categories = PRODUCT_CATEGORIES;
  readonly units = PRODUCT_UNITS;

  readonly formOpen = signal(false);
  readonly saving = signal(false);
  readonly editing = signal<ProductRow | null>(null);
  model: ProductInput = emptyProduct();
  batch: BatchInput = emptyBatch();

  readonly batchOpen = signal(false);
  readonly batchProduct = signal<ProductRow | null>(null);
  readonly scanOpen = signal(false);

  /** Product the next photo attaches to + the row currently uploading. */
  readonly photoTarget = signal<ProductRow | null>(null);
  readonly photoUploadingId = signal<string | null>(null);

  private readonly exportColumns: ExportColumn<ProductRow>[] = [
    { header: 'المنتج', value: (r) => r.name, width: 34 },
    { header: 'الباركود', value: (r) => r.barcode },
    { header: 'التصنيف', value: (r) => r.category },
    { header: 'المورد', value: (r) => this.companies.nameOf(r.companyId), width: 28 },
    { header: 'الوحدة', value: (r) => r.unit },
    { header: 'الكمية', value: (r) => r.qty },
    { header: 'الحد الأدنى', value: (r) => r.minQuantity },
    { header: 'أقرب صلاحية', value: (r) => r.nearest?.expiry ?? '' },
    { header: 'الأيام المتبقية', value: (r) => r.days ?? '' },
    {
      header: 'الحالة',
      value: (r) => (r.severity === 'none' ? 'نافد' : SEVERITY_META[r.severity].label),
    },
  ];

  constructor() {
    effect(() => {
      const q = this.q();
      if (q != null) {
        this.search.set(q);
        this.page.set(1);
      }
    });
    effect(() => {
      const status = this.status() as StatusFilter | undefined;
      if (status && STATUS_ORDER.includes(status)) {
        this.statusFilter.set(status);
        this.page.set(1);
      }
    });
    effect(() => {
      if (this.isNew() === '1' && this.auth.can('product.add')) this.openAdd();
    });
  }

  readonly counts = computed<Record<StatusFilter, number>>(() => {
    const rows = this.products.rows();
    return {
      all: rows.length,
      expired: rows.filter((r) => r.severity === 'expired').length,
      critical: rows.filter((r) => r.severity === 'critical').length,
      warning: rows.filter((r) => r.severity === 'warning').length,
      low: rows.filter((r) => r.low).length,
      out: rows.filter((r) => r.out).length,
    };
  });

  readonly filtered = computed<ProductRow[]>(() => {
    const q = normalizeAr(this.search());
    const status = this.statusFilter();
    const category = this.category();
    const company = this.companyId();
    const list = this.products.rows().filter((r) => {
      if (
        q &&
        !(
          normalizeAr(r.name).includes(q) ||
          normalizeAr(r.category).includes(q) ||
          r.barcode.includes(q)
        )
      ) {
        return false;
      }
      if (category && r.category !== category) return false;
      if (company && r.companyId !== company) return false;
      switch (status) {
        case 'expired':
        case 'critical':
        case 'warning':
          if (r.severity !== status) return false;
          break;
        case 'low':
          if (!r.low) return false;
          break;
        case 'out':
          if (!r.out) return false;
          break;
      }
      return true;
    });
    const sorted = [...list];
    switch (this.sort()) {
      case 'name':
        sorted.sort((a, b) => a.name.localeCompare(b.name, 'ar'));
        break;
      case 'expiry':
        sorted.sort((a, b) => (a.days ?? Infinity) - (b.days ?? Infinity));
        break;
      case 'qty':
        sorted.sort((a, b) => a.qty - b.qty);
        break;
      case 'updated':
        sorted.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
        break;
    }
    return sorted;
  });

  readonly paged = computed(() => paginate(this.filtered(), this.page(), this.pageSize()));

  setPage(page: number): void {
    this.page.set(page);
  }

  setStatus(status: StatusFilter): void {
    // Tapping the active chip again clears the filter.
    this.statusFilter.set(this.statusFilter() === status ? 'all' : status);
    this.page.set(1);
  }

  resetPage(): void {
    this.page.set(1);
  }

  /** Barcode scanners type fast and finish with Enter: jump straight to stock-in for the scanned product. */
  onSearchEnter(): void {
    const code = this.search().trim();
    if (!code || !this.auth.can('product.add')) return;
    const row = this.products.rows().find((r) => r.barcode && r.barcode === code);
    if (row) this.openBatch(row);
  }

  /** Camera scan: stock-in for a registered barcode, or prefill the add form. */
  onScanned(code: string): void {
    this.scanOpen.set(false);
    const row = this.products.rows().find((r) => r.barcode && r.barcode === code);
    if (row) {
      this.search.set(code);
      this.page.set(1);
      this.openBatch(row);
      return;
    }
    this.toast.warning('المنتج غير مسجل — أدخل بياناته وسيُحفظ بهذا الباركود');
    this.openAdd();
    this.model.barcode = code;
  }

  get hasFilters(): boolean {
    return (
      !!this.search() || !!this.category() || !!this.companyId() || this.statusFilter() !== 'all'
    );
  }

  clearFilters(): void {
    this.search.set('');
    this.category.set('');
    this.companyId.set('');
    this.statusFilter.set('all');
    this.page.set(1);
  }

  // ---------- product form ----------
  openAdd(): void {
    this.editing.set(null);
    this.model = emptyProduct();
    this.batch = emptyBatch();
    this.formOpen.set(true);
    // Drop ?new=1 so the same link opens the form again later.
    if (this.isNew() !== undefined) {
      void this.router.navigate([], { queryParams: { new: null }, queryParamsHandling: 'merge' });
    }
  }

  openEdit(row: ProductRow): void {
    this.editing.set(row);
    this.model = {
      name: row.name,
      barcode: row.barcode,
      category: row.category,
      companyId: row.companyId,
      unit: row.unit,
      minQuantity: row.minQuantity,
      notes: row.notes,
    };
    this.formOpen.set(true);
  }

  closeForm(): void {
    if (!this.saving()) this.formOpen.set(false);
  }

  async save(form: NgForm): Promise<void> {
    if (form.invalid) {
      form.control.markAllAsTouched();
      return;
    }
    const editing = this.editing();
    this.saving.set(true);
    try {
      if (editing) {
        await this.products.updateProduct(editing.id, this.model);
        this.toast.success('تم حفظ تعديلات المنتج');
      } else {
        await this.products.addProduct(this.model, this.batch);
        this.toast.success('تمت إضافة المنتج');
      }
      this.celebration.celebrate();
      this.formOpen.set(false);
    } catch (err) {
      this.toast.error(errorMessage(err));
    } finally {
      this.saving.set(false);
    }
  }

  async remove(row: ProductRow): Promise<void> {
    const confirmed = await this.dialog.confirm({
      title: 'حذف منتج',
      message: `هل تريد حذف «${row.name}»؟ سيتم حذف كل دفعاته (${row.qty} قطعة) ولا يمكن التراجع.`,
      confirmLabel: 'حذف',
      danger: true,
    });
    if (!confirmed) return;
    try {
      await this.products.deleteProduct(row.id);
      this.cdr.detectChanges();
      this.toast.success('تم حذف المنتج');
    } catch (err) {
      this.toast.error(errorMessage(err));
    }
  }

  // ---------- product photo ----------
  /** Opens the camera / file picker for this product's photo. */
  pickPhoto(row: ProductRow, input: HTMLInputElement): void {
    this.photoTarget.set(row);
    input.click();
  }

  async onPhotoSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    const row = this.photoTarget();
    input.value = '';
    if (!file || !row) return;
    this.photoUploadingId.set(row.id);
    try {
      const url = await this.photos.upload(file, 'products', row.id);
      await this.products.setProductPhoto(row.id, url);
      this.cdr.detectChanges();
      this.toast.success('تمت إضافة صورة المنتج');
    } catch (err) {
      this.toast.error(errorMessage(err));
    } finally {
      this.photoUploadingId.set(null);
      this.photoTarget.set(null);
    }
  }

  // ---------- batch form ----------
  openBatch(row: ProductRow): void {
    this.batchProduct.set(row);
    this.batch = emptyBatch();
    this.batchOpen.set(true);
  }

  closeBatch(): void {
    if (!this.saving()) this.batchOpen.set(false);
  }

  async saveBatch(form: NgForm): Promise<void> {
    if (form.invalid) {
      form.control.markAllAsTouched();
      return;
    }
    const product = this.batchProduct();
    if (!product) return;
    this.saving.set(true);
    try {
      await this.products.addBatch(product.id, this.batch);
      this.toast.success('تمت إضافة الدفعة');
      this.celebration.celebrate();
      this.batchOpen.set(false);
    } catch (err) {
      this.toast.error(errorMessage(err));
    } finally {
      this.saving.set(false);
    }
  }

  async exportList(format: 'csv' | 'excel'): Promise<void> {
    const rows = this.filtered();
    if (!rows.length) {
      this.toast.warning('لا توجد بيانات للتصدير');
      return;
    }
    const filename = `products-${todayStr()}`;
    if (format === 'csv') {
      this.exporter.csv(filename, rows, this.exportColumns);
    } else {
      try {
        await this.exporter.excel(filename, rows, this.exportColumns, 'المنتجات', {
          title: 'تقرير المنتجات',
          totalsColumns: [5],
        });
      } catch (err) {
        this.toast.error(errorMessage(err));
      }
    }
  }
}
