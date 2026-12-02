import { computed, inject, Injectable, signal } from '@angular/core';
import { ActivityLogService } from './activity-log.service';
import { ActivityService } from './activity.service';
import { AuthService } from './auth.service';
import { CompaniesService } from './companies.service';
import { DataService } from './db.service';
import { Batch, Product, Severity } from './models';
import { SettingsService } from './settings.service';
import { daysUntil, nowIso, severityOf, sum, todayStr, uid } from './util';

export interface ProductInput {
  name: string;
  barcode: string;
  category: string;
  companyId: string;
  unit: string;
  minQuantity: number | null;
  notes: string;
}

export interface BatchInput {
  lot: string;
  expiry: string;
  quantity: number | null;
  costPrice: number | null;
  receivedDate: string;
}

/** Product + aggregated stock/expiry info for lists. */
export type ProductRow = Product & {
  qty: number;
  nearest: Batch | null;
  days: number | null;
  severity: Severity | 'none';
  low: boolean;
  out: boolean;
};

/** A live batch joined with its product and company. */
export interface BatchRow {
  batch: Batch;
  product: Product;
  companyName: string;
  days: number;
  severity: Severity;
}

@Injectable({ providedIn: 'root' })
export class ProductsService {
  private readonly db = inject(DataService);
  private readonly auth = inject(AuthService);
  private readonly companies = inject(CompaniesService);
  private readonly settings = inject(SettingsService);
  private readonly activity = inject(ActivityService);
  private readonly activityLog = inject(ActivityLogService);

  readonly products = signal<Product[]>([]);
  readonly batches = signal<Batch[]>([]);

  /** Batches that still have stock (the ones expiry tracking cares about). */
  readonly liveBatches = computed(() => this.batches().filter((b) => b.quantity > 0));

  readonly rows = computed<ProductRow[]>(() => {
    const settings = this.settings.settings();
    const byProduct = new Map<string, Batch[]>();
    for (const batch of this.liveBatches()) {
      const list = byProduct.get(batch.productId);
      if (list) list.push(batch);
      else byProduct.set(batch.productId, [batch]);
    }
    return this.products()
      .map((product): ProductRow => {
        const batches = (byProduct.get(product.id) ?? []).sort((a, b) => a.expiry.localeCompare(b.expiry));
        const nearest = batches[0] ?? null;
        const days = nearest ? daysUntil(nearest.expiry) : null;
        const qty = sum(batches.map((b) => b.quantity));
        return {
          ...product,
          qty,
          nearest,
          days,
          severity: nearest && days !== null ? severityOf(days, settings) : 'none',
          low: qty > 0 && qty <= product.minQuantity,
          out: qty === 0,
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name, 'ar'));
  });

  readonly batchRows = computed<BatchRow[]>(() => {
    const settings = this.settings.settings();
    const products = new Map(this.products().map((p) => [p.id, p]));
    const companies = new Map(this.companies.companies().map((c) => [c.id, c.name]));
    const rows: BatchRow[] = [];
    for (const batch of this.liveBatches()) {
      const product = products.get(batch.productId);
      if (!product) continue;
      const days = daysUntil(batch.expiry);
      rows.push({ batch, product, companyName: companies.get(product.companyId) ?? '—', days, severity: severityOf(days, settings) });
    }
    return rows.sort((a, b) => a.days - b.days);
  });

  async init(): Promise<void> {
    await this.reload();
  }

  async reload(): Promise<void> {
    const [products, batches] = await Promise.all([this.db.products.toArray(), this.db.batches.toArray()]);
    this.products.set(products);
    this.batches.set(batches);
  }

  async reloadBatches(): Promise<void> {
    this.batches.set(await this.db.batches.toArray());
  }

  /** Live batches of a product, soonest expiry first. */
  batchesOf(productId: string): Batch[] {
    return this.liveBatches()
      .filter((b) => b.productId === productId)
      .sort((a, b) => a.expiry.localeCompare(b.expiry));
  }

  async addProduct(input: ProductInput, batch?: BatchInput): Promise<Product> {
    this.auth.assert('product.add');
    const now = nowIso();
    const product: Product = { id: uid(), ...cleanProduct(input), createdAt: now, updatedAt: now };
    const first = batch ? makeBatch(product.id, batch) : null;
    await this.db.transaction('rw', this.db.products, this.db.batches, async () => {
      await this.db.products.add(product);
      if (first) await this.db.batches.add(first);
    });
    await this.reload();
    this.activity.log('إضافة منتج', first ? `${product.name} — ${first.quantity} ${product.unit}` : product.name);
    this.activityLog.log(
      'إضافة منتج',
      first ? `${product.name} — ${first.quantity} ${product.unit}` : product.name,
      'product',
      product.id,
    );
    return product;
  }

  async updateProduct(id: string, input: ProductInput): Promise<void> {
    this.auth.assert('product.edit');
    const existing = await this.db.products.get(id);
    if (!existing) throw new Error('المنتج غير موجود');
    const product: Product = { ...existing, ...cleanProduct(input), updatedAt: nowIso() };
    await this.db.products.put(product);
    await this.reload();
    this.activity.log('تعديل منتج', product.name);
    this.activityLog.log('تعديل منتج', product.name, 'product', product.id);
  }

  /**
   * Sets (or replaces) the product photo. Gated on `product.add` — not
   * `product.edit` — so employees can add photos too (approved scope).
   */
  async setProductPhoto(id: string, imageUrl: string): Promise<void> {
    this.auth.assert('product.add');
    const existing = await this.db.products.get(id);
    if (!existing) throw new Error('المنتج غير موجود');
    await this.db.products.put({ ...existing, imageUrl, updatedAt: nowIso() });
    await this.reload();
    this.activity.log('إضافة صورة منتج', existing.name);
  }

  /** Deletes the product together with its batches. Movement history keeps product names as snapshots. */
  async deleteProduct(id: string): Promise<void> {
    this.auth.assert('product.delete');
    const existing = await this.db.products.get(id);
    if (!existing) throw new Error('المنتج غير موجود');
    await this.db.transaction('rw', this.db.products, this.db.batches, async () => {
      await this.db.batches.where('productId').equals(id).delete();
      await this.db.products.delete(id);
    });
    await this.reload();
    this.activity.log('حذف منتج', existing.name);
    this.activityLog.log('حذف منتج', existing.name, 'product', existing.id);
  }

  /** Receives a new batch (lot) for an existing product. */
  async addBatch(productId: string, input: BatchInput): Promise<Batch> {
    this.auth.assert('product.add');
    const product = await this.db.products.get(productId);
    if (!product) throw new Error('المنتج غير موجود');
    const batch = makeBatch(productId, input);
    await this.db.batches.add(batch);
    await this.reloadBatches();
    this.activity.log('إضافة دفعة', `${batch.quantity} × ${product.name} — تنتهي ${batch.expiry}`);
    this.activityLog.log('إضافة دفعة', `${batch.quantity} × ${product.name} — تنتهي ${batch.expiry}`, 'batch', batch.id);
    return batch;
  }

  /** Used by stock review to overwrite the counted quantity. */
  async setBatchQuantity(batchId: string, quantity: number): Promise<void> {
    this.auth.assert('review.record');
    const batch = await this.db.batches.get(batchId);
    if (!batch) throw new Error('الدفعة غير موجودة');
    await this.db.batches.put({ ...batch, quantity: Math.max(0, quantity) });
    await this.reloadBatches();
  }

  /** Used by waste/returns (which do their own permission checks) to deduct stock. */
  async takeFromBatch(batchId: string, quantity: number): Promise<void> {
    const batch = await this.db.batches.get(batchId);
    if (!batch) throw new Error('الدفعة غير موجودة');
    if (quantity <= 0 || quantity > batch.quantity) throw new Error('الكمية المطلوبة أكبر من المتاح في الدفعة');
    await this.db.batches.put({ ...batch, quantity: batch.quantity - quantity });
    await this.reloadBatches();
  }
}

type ProductFields = Omit<Product, 'id' | 'createdAt' | 'updatedAt'>;

function cleanProduct(input: ProductInput): ProductFields {
  return {
    name: input.name.trim(),
    barcode: input.barcode.trim(),
    category: input.category.trim() || 'أخرى',
    companyId: input.companyId,
    unit: input.unit.trim() || 'علبة',
    minQuantity: Math.max(0, Number(input.minQuantity) || 0),
    notes: input.notes.trim(),
  };
}

function makeBatch(productId: string, input: BatchInput): Batch {
  return {
    id: uid(),
    productId,
    lot: input.lot.trim() || '—',
    expiry: input.expiry,
    quantity: Math.max(0, Number(input.quantity) || 0),
    costPrice: Math.max(0, Number(input.costPrice) || 0),
    receivedDate: input.receivedDate || todayStr(),
    createdAt: nowIso(),
  };
}
