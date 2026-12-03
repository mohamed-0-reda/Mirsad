import { inject, Injectable, signal } from '@angular/core';
import { ActivityLogService } from './activity-log.service';
import { ActivityService } from './activity.service';
import { AuthService } from './auth.service';
import { CompaniesService } from './companies.service';
import { DataService } from './db.service';
import {
  Batch,
  ReturnRecord,
  ReturnStatus,
  StockReview,
  StockReviewItem,
  WasteReason,
  WasteRecord,
  wasteReasonLabel,
} from './models';
import { ProductsService } from './products.service';
import { nowIso, todayStr, uid } from './util';

export interface WasteInput {
  productId: string;
  batchId: string;
  quantity: number;
  reason: WasteReason;
  date: string;
  notes: string;
}

export interface ReturnInput {
  productId: string;
  batchId: string;
  quantity: number;
  reason: string;
  date: string;
  notes: string;
}

/** Maps a return's free-text reason to a waste reason the waste table accepts. */
function wasteReasonForReturn(reason: string): WasteReason {
  const r = reason ?? '';
  if (/انته|صلاحية/.test(r)) return 'expired';
  if (/مكسور|كسر/.test(r)) return 'broken';
  if (/هوالك|توالف|تالف/.test(r)) return 'damaged';
  return 'other';
}

/** Waste, returns and stock reviews. Most writes adjust the batch quantity — except destroying a return, whose quantity was already taken out of stock when the return was created. */
@Injectable({ providedIn: 'root' })
export class MovementsService {
  private readonly db = inject(DataService);
  private readonly auth = inject(AuthService);
  private readonly companies = inject(CompaniesService);
  private readonly products = inject(ProductsService);
  private readonly activity = inject(ActivityService);
  private readonly activityLog = inject(ActivityLogService);

  readonly waste = signal<WasteRecord[]>([]);
  readonly returns = signal<ReturnRecord[]>([]);
  readonly reviews = signal<StockReview[]>([]);

  async init(): Promise<void> {
    await this.reload();
  }

  async reload(): Promise<void> {
    const [waste, returns, reviews] = await Promise.all([
      this.db.waste.toArray(),
      this.db.returns.toArray(),
      this.db.reviews.toArray(),
    ]);
    waste.sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
    returns.sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
    reviews.sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
    this.waste.set(waste);
    this.returns.set(returns);
    this.reviews.set(reviews);
  }

  /** Records waste and deducts the quantity from the batch. */
  async recordWaste(input: WasteInput): Promise<WasteRecord> {
    this.auth.assert('waste.record');
    const user = this.auth.currentUser();
    const row = this.products.batchRows().find((r) => r.batch.id === input.batchId);
    const batch = row?.batch;
    if (!row || !batch) throw new Error('الدفعة غير موجودة');
    if (input.quantity <= 0 || input.quantity > batch.quantity) {
      throw new Error(`الكمية يجب أن تكون بين 1 و ${batch.quantity}`);
    }
    const record: WasteRecord = {
      id: uid(),
      productId: row.product.id,
      productName: row.product.name,
      batchId: batch.id,
      lot: batch.lot,
      companyId: row.product.companyId,
      quantity: input.quantity,
      reason: input.reason,
      date: input.date || todayStr(),
      notes: input.notes.trim(),
      recordedById: user?.id ?? '',
      recordedByName: user?.name ?? '—',
      createdAt: nowIso(),
    };
    await this.db.transaction('rw', this.db.batches, this.db.waste, async () => {
      await this.db.batches.put({ ...batch, quantity: batch.quantity - input.quantity });
      await this.db.waste.add(record);
    });
    await this.products.reloadBatches();
    this.waste.update((list) => [record, ...list]);
    this.activity.log('تسجيل هالك', `${input.quantity} × ${record.productName} — ${wasteReasonLabel(input.reason)}`);
    this.activityLog.log(
      'تسجيل هالك',
      `${input.quantity} × ${record.productName} — ${wasteReasonLabel(input.reason)}`,
      'waste',
      record.id,
    );
    return record;
  }

  /** Creates a pending return and deducts the quantity. Blocks companies that refuse returns. */
  async createReturn(input: ReturnInput): Promise<ReturnRecord> {
    this.auth.assert('returns.record');
    const user = this.auth.currentUser();
    const row = this.products.batchRows().find((r) => r.batch.id === input.batchId);
    const batch = row?.batch;
    if (!row || !batch) throw new Error('الدفعة غير موجودة');
    if (input.quantity <= 0 || input.quantity > batch.quantity) {
      throw new Error(`الكمية يجب أن تكون بين 1 و ${batch.quantity}`);
    }
    const company = this.companies.companies().find((c) => c.id === row.product.companyId);
    if (company && !company.acceptsReturns) {
      throw new Error(`«${company.name}» لا تقبل المرتجع`);
    }
    const now = nowIso();
    const record: ReturnRecord = {
      id: uid(),
      productId: row.product.id,
      productName: row.product.name,
      batchId: batch.id,
      lot: batch.lot,
      companyId: row.product.companyId,
      quantity: input.quantity,
      reason: input.reason.trim() || 'بدون سبب',
      status: 'pending',
      date: input.date || todayStr(),
      notes: input.notes.trim(),
      recordedById: user?.id ?? '',
      recordedByName: user?.name ?? '—',
      createdAt: now,
      updatedAt: now,
    };
    await this.db.transaction('rw', this.db.batches, this.db.returns, async () => {
      await this.db.batches.put({ ...batch, quantity: batch.quantity - input.quantity });
      await this.db.returns.add(record);
    });
    await this.products.reloadBatches();
    this.returns.update((list) => [record, ...list]);
    this.activity.log('تسجيل مرتجع', `${input.quantity} × ${record.productName} — ${row.companyName}`);
    this.activityLog.log(
      'تسجيل مرتجع',
      `${input.quantity} × ${record.productName} — ${row.companyName}`,
      'return',
      record.id,
    );
    return record;
  }

  /** pending → completed (credit received) or cancelled (quantity goes back to stock). */
  async setReturnStatus(id: string, status: Exclude<ReturnStatus, 'pending'>): Promise<void> {
    this.auth.assert('returns.record');
    const record = this.returns().find((r) => r.id === id);
    if (!record) throw new Error('المرتجع غير موجود');
    if (record.status !== 'pending') throw new Error('هذا المرتجع تمت تسويته بالفعل');
    const updated: ReturnRecord = { ...record, status, updatedAt: nowIso() };
    // Cancel returns the quantity to stock. The batch row is read fresh, then
    // both writes run in parallel (different tables, no dependency) and the
    // local batches signal is updated directly instead of re-fetching every
    // batch — this used to be 4 sequential round-trips before the UI moved.
    let restoredBatch: Batch | undefined;
    await this.db.transaction('rw', this.db.batches, this.db.returns, async () => {
      const jobs: Promise<void>[] = [];
      if (status === 'cancelled') {
        const batch = await this.db.batches.get(record.batchId);
        if (batch) {
          restoredBatch = { ...batch, quantity: batch.quantity + record.quantity };
          jobs.push(this.db.batches.put(restoredBatch));
        }
      }
      jobs.push(this.db.returns.put(updated));
      await Promise.all(jobs);
    });
    if (restoredBatch) {
      const restored = restoredBatch;
      this.products.batches.update((list) =>
        list.map((b) => (b.id === restored.id ? restored : b)),
      );
    }
    this.returns.update((list) => list.map((r) => (r.id === id ? updated : r)));
    this.activity.log(
      status === 'completed' ? 'تأكيد مرتجع' : 'إلغاء مرتجع',
      `${record.quantity} × ${record.productName}`,
    );
    this.activityLog.log(
      status === 'completed' ? 'تأكيد مرتجع' : 'إلغاء مرتجع',
      `${record.quantity} × ${record.productName}`,
      'return',
      record.id,
    );
  }

  /** pending → recorded_as_waste: the return is destroyed and recorded in waste. */
  async destroyReturn(id: string): Promise<void> {
    this.auth.assert('returns.record');
    const record = this.returns().find((r) => r.id === id);
    if (!record) throw new Error('المرتجع غير موجود');
    if (record.status !== 'pending') throw new Error('هذا المرتجع تمت تسويته بالفعل');
    const user = this.auth.currentUser();
    const updated: ReturnRecord = { ...record, status: 'recorded_as_waste', updatedAt: nowIso() };
    // No batch deduction here: the quantity was already taken out of stock
    // when the return was created — destroying only moves it to the waste log.
    const waste: WasteRecord = {
      id: uid(),
      productId: record.productId,
      productName: record.productName,
      batchId: record.batchId,
      lot: record.lot,
      companyId: record.companyId,
      quantity: record.quantity,
      reason: wasteReasonForReturn(record.reason),
      date: todayStr(),
      notes: `إعدام مرتجع — ${record.reason}` + (record.notes ? ` — ${record.notes}` : ''),
      recordedById: user?.id ?? '',
      recordedByName: user?.name ?? '—',
      createdAt: nowIso(),
    };
    await Promise.all([this.db.returns.put(updated), this.db.waste.add(waste)]);
    this.returns.update((list) => list.map((r) => (r.id === id ? updated : r)));
    this.waste.update((list) => [waste, ...list]);
    this.activity.log('إعدام مرتجع', `${record.quantity} × ${record.productName}`);
    this.activityLog.log(
      'إعدام مرتجع',
      `${record.quantity} × ${record.productName}`,
      'return',
      record.id,
    );
  }

  /** pending → returned_to_supplier: the supplier took it back; it leaves the pending returns value. */
  async returnToSupplier(id: string): Promise<void> {
    this.auth.assert('returns.record');
    const record = this.returns().find((r) => r.id === id);
    if (!record) throw new Error('المرتجع غير موجود');
    if (record.status !== 'pending') throw new Error('هذا المرتجع تمت تسويته بالفعل');
    const updated: ReturnRecord = { ...record, status: 'returned_to_supplier', updatedAt: nowIso() };
    await this.db.returns.put(updated);
    this.returns.update((list) => list.map((r) => (r.id === id ? updated : r)));
    this.activity.log('إرجاع مرتجع للمورد', `${record.quantity} × ${record.productName}`);
    this.activityLog.log(
      'إرجاع مرتجع للمورد',
      `${record.quantity} × ${record.productName}`,
      'return',
      record.id,
    );
  }

  /** Attaches (or replaces) the evidence photo of a return record. */
  async setReturnPhoto(id: string, photoUrl: string): Promise<void> {
    this.auth.assert('returns.record');
    const record = this.returns().find((r) => r.id === id);
    if (!record) throw new Error('المرتجع غير موجود');
    const updated: ReturnRecord = { ...record, photoUrl, updatedAt: nowIso() };
    await this.db.returns.put(updated);
    this.returns.update((list) => list.map((r) => (r.id === id ? updated : r)));
    this.activity.log('إرفاق صورة مرتجع', `${record.quantity} × ${record.productName}`);
  }

  /** Applies counted quantities to the batches and stores the review with the employee's name. */
  async saveReview(items: StockReviewItem[], notes: string, employeeName: string, date: string): Promise<StockReview> {
    this.auth.assert('review.record');
    const user = this.auth.currentUser();
    if (!items.length) throw new Error('أضف صنفاً واحداً على الأقل للمراجعة');
    const review: StockReview = {
      id: uid(),
      date: date || todayStr(),
      notes: notes.trim(),
      recordedById: user?.id ?? '',
      recordedByName: employeeName.trim() || user?.name || '—',
      items,
      createdAt: nowIso(),
    };
    await this.db.transaction('rw', this.db.batches, this.db.reviews, async () => {
      for (const item of items) {
        const batch = await this.db.batches.get(item.batchId);
        if (!batch) throw new Error(`الدفعة ${item.lot} غير موجودة`);
        await this.db.batches.put({ ...batch, quantity: Math.max(0, item.countedQty) });
      }
      await this.db.reviews.add(review);
    });
    await this.products.reloadBatches();
    this.reviews.update((list) => [review, ...list]);
    const changed = items.filter((i) => i.countedQty !== i.systemQty).length;
    this.activity.log(
      'مراجعة كميات',
      `${items.length} صنف بواسطة ${review.recordedByName} — ${changed ? `تعديل ${changed} صنف` : 'مطابق'}`,
    );
    this.activityLog.log(
      'مراجعة كميات',
      `${items.length} صنف بواسطة ${review.recordedByName} — ${changed ? `تعديل ${changed} صنف` : 'مطابق'}`,
      'review',
      review.id,
    );
    return review;
  }
}
