import { Injectable } from '@angular/core';
import {
  Activity,
  AppSettings,
  Batch,
  Company,
  Product,
  ReturnRecord,
  StockReview,
  StockReviewItem,
  UserRecord,
  WasteRecord,
} from './models';
import { supabase } from './supabase';

export interface SettingsRow extends AppSettings {
  id: string;
}

/** Default settings, used before the first settings row is read from Supabase. */
export const DEFAULT_SETTINGS: AppSettings = {
  pharmacyName: 'Mirsad',
  warningDays: 90,
  criticalDays: 30,
  currency: 'ج.م',
};

// Rows from Supabase are untyped JSON. `any` keeps dot access working
// under Angular strict `noPropertyAccessFromIndexSignature` (TS4111).
type Row = any;

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_RE.test(value);
}

/** Primary keys must be UUIDs for Postgres. Keep a valid UUID, otherwise mint one. */
function pk(id: string | undefined): string {
  return isUuid(id) ? (id as string) : crypto.randomUUID();
}

/** Nullable foreign key: a valid UUID, or null (empty / invalid ids mean "none"). */
function fk(value: string | null | undefined): string | null {
  return isUuid(value) ? (value as string) : null;
}

/* Drop undefined values so Postgres column defaults apply. */
function stripUndefined(row: Row): Row {
  for (const key of Object.keys(row)) {
    if (row[key] === undefined) delete row[key];
  }
  return row;
}

/** Sort app rows by a field, largest/newest first (Dexie orderBy().reverse()). */
function sortDesc<T>(items: T[], field: string): T[] {
  return [...items].sort((a, b) => {
    const av = (a as unknown as Record<string, unknown>)[field];
    const bv = (b as unknown as Record<string, unknown>)[field];
    if (av === bv) return 0;
    if (av == null) return 1;
    if (bv == null) return -1;
    if (typeof av === 'number' && typeof bv === 'number') return av < bv ? 1 : -1;
    return String(av) < String(bv) ? 1 : -1;
  });
}

function fail(error: { message: string } | null): void {
  if (error) throw new Error(error.message);
}

export interface TableHandle<T> {
  toArray(): Promise<T[]>;
  get(id: string): Promise<T | undefined>;
  put(value: T): Promise<void>;
  add(value: T): Promise<void>;
  delete(id: string): Promise<void>;
  count(): Promise<number>;
  orderBy(field: string): {
    reverse(): {
      toArray(): Promise<T[]>;
    };
  };
  where(field: string): {
    equals(value: unknown): {
      first(): Promise<T | undefined>;
      count(): Promise<number>;
      delete(): Promise<number>;
      toArray(): Promise<T[]>;
    };
  };
}

class SupabaseTable<T extends { id: string }> implements TableHandle<T> {
  constructor(
    private readonly table: string,
    private readonly toApp: (row: Row) => T,
    private readonly toRow: (value: T) => Row,
    private readonly fields: Record<string, string> = {},
    private readonly enrich?: (items: T[]) => Promise<T[]>,
  ) {}

  private column(field: string): string {
    return this.fields[field] ?? field;
  }

  private async enrichItems(items: T[]): Promise<T[]> {
    return this.enrich ? this.enrich(items) : items;
  }

  async toArray(): Promise<T[]> {
    const { data, error } = await supabase.from(this.table).select('*');
    fail(error);
    return this.enrichItems((data ?? []).map((row) => this.toApp(row as Row)));
  }

  async get(id: string): Promise<T | undefined> {
    const { data, error } = await supabase
      .from(this.table)
      .select('*')
      .eq('id', id)
      .maybeSingle();
    fail(error);
    if (!data) return undefined;
    return (await this.enrichItems([this.toApp(data as Row)]))[0];
  }

  async put(value: T): Promise<void> {
    const { error } = await supabase
      .from(this.table)
      .upsert(stripUndefined(this.toRow(value)));
    fail(error);
  }

  async add(value: T): Promise<void> {
    const { error } = await supabase
      .from(this.table)
      .insert(stripUndefined(this.toRow(value)));
    fail(error);
  }

  async delete(id: string): Promise<void> {
    const { error } = await supabase.from(this.table).delete().eq('id', id);
    fail(error);
  }

  async count(): Promise<number> {
    const { count, error } = await supabase
      .from(this.table)
      .select('*', { count: 'exact', head: true });
    fail(error);
    return count ?? 0;
  }

  where(field: string) {
    const table = this;
    return {
      equals(value: unknown) {
        const run = async (): Promise<T[]> => {
          const column = table.column(field);
          let query = supabase.from(table.table).select('*');
          if (value === null || value === undefined || value === '') {
            query = query.is(column, null);
          } else {
            query = query.eq(column, value as string);
          }
          const { data, error } = await query;
          fail(error);
          return table.enrichItems((data ?? []).map((row) => table.toApp(row as Row)));
        };
        return {
          first: async (): Promise<T | undefined> => (await run())[0],
          count: async (): Promise<number> => (await run()).length,
          delete: async (): Promise<number> => {
            const rows = await run();
            for (const row of rows) await table.delete(row.id);
            return rows.length;
          },
          toArray: run,
        };
      },
    };
  }

  orderBy(field: string) {
    const table = this;
    return {
      reverse: () => ({
        toArray: async (): Promise<T[]> => {
          const { data, error } = await supabase
            .from(table.table)
            .select('*')
            .order(table.column(field), { ascending: false });
          fail(error);
          return table.enrichItems((data ?? []).map((row) => table.toApp(row as Row)));
        },
      }),
    };
  }
}

/** Fill lot / product name / company snapshots for waste and return rows. */
async function enrichMovements<
  T extends {
    batchId: string;
    lot: string;
    productName: string;
    companyId: string;
    productId: string;
  },
>(items: T[]): Promise<T[]> {
  if (!items.length) return items;
  const [{ data: batches }, { data: products }] = await Promise.all([
    supabase.from('batches').select('id, lot_number'),
    supabase.from('products').select('id, name, supplier_id'),
  ]);
  const batchById = new Map(
    ((batches ?? []) as Row[]).map((b) => [b.id as string, (b.lot_number as string) ?? '']),
  );
  const productById = new Map(((products ?? []) as Row[]).map((p) => [p.id as string, p]));
  return items.map((item) => {
    const batchLot = item.batchId ? batchById.get(item.batchId) : undefined;
    const product = item.productId ? productById.get(item.productId) : undefined;
    return {
      ...item,
      lot: item.lot || batchLot || '',
      productName: item.productName || (product?.name as string) || '',
      companyId: item.companyId || (product?.supplier_id as string) || '',
    };
  });
}

const userToApp = (row: Row): UserRecord => ({
  id: (row.id as string) ?? '',
  username: (row.username as string) ?? '',
  name: (row.name as string) ?? '',
  role: row.role as UserRecord['role'],
  permissions: (row.permissions as UserRecord['permissions']) ?? {
    canEditProducts: false,
    canViewReports: false,
  },
  active: (row.is_active as boolean) ?? true,
  createdAt: (row.created_at as string) ?? '',
  passwordHash: (row.password_hash as string) ?? '',
});

const userToRow = (u: UserRecord): Row => ({
  id: pk(u.id),
  username: u.username,
  name: u.name,
  role: u.role,
  permissions: u.permissions ?? { canEditProducts: false, canViewReports: false },
  is_active: u.active,
  created_at: u.createdAt || undefined,
  password_hash: u.passwordHash,
});

const productToApp = (row: Row): Product => ({
  id: (row.id as string) ?? '',
  name: (row.name as string) ?? '',
  barcode: (row.barcode as string) ?? '',
  category: (row.category as string) ?? 'أخرى',
  companyId: (row.supplier_id as string) ?? '',
  unit: (row.unit as string) ?? 'قطعة',
  minQuantity: (row.min_stock_alert as number) ?? 0,
  notes: (row.notes as string) ?? '',
  costPrice: (row.cost_price as number | null) ?? undefined,
  imageUrl: (row.image_url as string) ?? undefined,
  createdAt: (row.created_at as string) ?? '',
  updatedAt: (row.updated_at as string) ?? '',
});

const productToRow = (p: Product): Row => ({
  id: pk(p.id),
  name: p.name,
  barcode: p.barcode?.trim() ? p.barcode : null,
  category: p.category,
  supplier_id: fk(p.companyId),
  unit: p.unit,
  min_stock_alert: p.minQuantity ?? 0,
  notes: p.notes,
  image_url: p.imageUrl ?? null,
  created_at: p.createdAt || undefined,
  updated_at: p.updatedAt || new Date().toISOString(),
});

const batchToApp = (row: Row): Batch => ({
  id: (row.id as string) ?? '',
  productId: (row.product_id as string) ?? '',
  lot: (row.lot_number as string) ?? '—',
  expiry: (row.expiry_date as string) ?? '',
  quantity: (row.quantity as number) ?? 0,
  costPrice: (row.cost_price as number) ?? 0,
  receivedDate: (row.received_date as string) ?? '',
  createdAt: (row.created_at as string) ?? '',
});

const batchToRow = (b: Batch): Row => ({
  id: pk(b.id),
  product_id: b.productId,
  lot_number: b.lot,
  expiry_date: b.expiry,
  received_date: b.receivedDate || undefined,
  quantity: b.quantity,
  cost_price: b.costPrice ?? 0,
  created_at: b.createdAt || undefined,
});

const companyToApp = (row: Row): Company => ({
  id: (row.id as string) ?? '',
  name: (row.name as string) ?? '',
  phone: (row.phone as string) ?? '',
  contact: (row.contact_person as string) ?? '',
  address: (row.address as string) ?? '',
  acceptsReturns: (row.accepts_returns as boolean) ?? true,
  notes: (row.notes as string) ?? '',
  createdAt: (row.created_at as string) ?? '',
});

const companyToRow = (c: Company): Row => ({
  id: pk(c.id),
  name: c.name,
  phone: c.phone,
  contact_person: c.contact,
  address: c.address,
  accepts_returns: c.acceptsReturns,
  notes: c.notes,
  created_at: c.createdAt || undefined,
});

const wasteToApp = (row: Row): WasteRecord => ({
  id: (row.id as string) ?? '',
  productId: (row.product_id as string) ?? '',
  productName: (row.product_name as string) ?? '',
  batchId: (row.batch_id as string) ?? '',
  lot: '',
  companyId: (row.company_id as string) ?? '',
  quantity: (row.quantity as number) ?? 0,
  reason: row.reason as WasteRecord['reason'],
  date: (row.waste_date as string) ?? '',
  notes: (row.notes as string) ?? '',
  recordedById: (row.recorded_by as string) ?? '',
  recordedByName: (row.recorded_by_name as string) ?? '',
  createdAt: (row.created_at as string) ?? '',
});

const wasteToRow = (w: WasteRecord): Row => ({
  id: pk(w.id),
  product_id: w.productId,
  batch_id: fk(w.batchId),
  quantity: w.quantity,
  waste_date: w.date || undefined,
  reason: w.reason,
  notes: w.notes,
  recorded_by: fk(w.recordedById),
  product_name: w.productName,
  company_id: fk(w.companyId),
  recorded_by_name: w.recordedByName,
  created_at: w.createdAt || undefined,
});

const returnToApp = (row: Row): ReturnRecord => ({
  id: (row.id as string) ?? '',
  productId: (row.product_id as string) ?? '',
  productName: (row.product_name as string) ?? '',
  batchId: (row.batch_id as string) ?? '',
  lot: '',
  companyId: (row.company_id as string) ?? '',
  quantity: (row.quantity as number) ?? 0,
  reason: (row.reason as string) ?? '',
  status: row.status as ReturnRecord['status'],
  date: (row.return_date as string) ?? '',
  notes: (row.notes as string) ?? '',
  recordedById: (row.recorded_by as string) ?? '',
  recordedByName: (row.recorded_by_name as string) ?? '',
  createdAt: (row.created_at as string) ?? '',
  updatedAt: (row.updated_at as string) ?? '',
  photoUrl: (row.photo_url as string) ?? undefined,
});

const returnToRow = (r: ReturnRecord): Row => ({
  id: pk(r.id),
  product_id: r.productId,
  batch_id: fk(r.batchId),
  quantity: r.quantity,
  return_date: r.date || undefined,
  reason: r.reason,
  notes: r.notes,
  status: r.status,
  product_name: r.productName,
  company_id: fk(r.companyId),
  recorded_by: fk(r.recordedById),
  recorded_by_name: r.recordedByName,
  created_at: r.createdAt || undefined,
  updated_at: r.updatedAt || new Date().toISOString(),
  photo_url: r.photoUrl ?? null,
});

const activityToApp = (row: Row): Activity => ({
  id: (row.id as string) ?? '',
  time: (row.time as string) ?? '',
  userId: (row.user_id as string) ?? '',
  userName: (row.user_name as string) ?? '',
  action: (row.action as string) ?? '',
  details: (row.details as string) ?? '',
});

const activityToRow = (a: Activity): Row => ({
  id: pk(a.id),
  time: a.time || new Date().toISOString(),
  user_id: fk(a.userId),
  user_name: a.userName,
  action: a.action,
  details: a.details,
});

/**
 * Stock reviews are stored as one row per reviewed item, grouped by
 * group_id (= the review id). Reads group the rows back into documents.
 */
class ReviewsTable implements TableHandle<StockReview> {
  private async usersById(): Promise<Map<string, string>> {
    const { data, error } = await supabase.from('users').select('id, name');
    fail(error);
    return new Map(
      ((data ?? []) as Row[]).map((u) => [u.id as string, (u.name as string) ?? '']),
    );
  }

  private toDocument(rows: Row[], users: Map<string, string>): StockReview {
    const first = rows[0];
    const reviewedAt = String(first.reviewed_at ?? '');
    return {
      id: String(first.group_id ?? ''),
      date: reviewedAt.slice(0, 10),
      notes: (first.notes as string) ?? '',
      recordedById: (first.reviewed_by as string) ?? '',
      recordedByName: users.get(first.reviewed_by as string) ?? '',
      items: rows.map(
        (r): StockReviewItem => ({
          productId: (r.product_id as string) ?? '',
          productName: (r.product_name as string) ?? '',
          batchId: (r.batch_id as string) ?? '',
          lot: (r.lot as string) ?? '',
          systemQty: (r.system_quantity as number) ?? 0,
          countedQty: (r.actual_quantity as number) ?? 0,
        }),
      ),
      createdAt: reviewedAt,
    };
  }

  private async documents(groupId?: string): Promise<StockReview[]> {
    let query = supabase
      .from('stock_reviews')
      .select('*')
      .order('reviewed_at', { ascending: false });
    if (groupId) query = query.eq('group_id', groupId);
    const { data, error } = await query;
    fail(error);
    const users = await this.usersById();
    const groups = new Map<string, Row[]>();
    for (const row of (data ?? []) as Row[]) {
      const key = String(row.group_id ?? '');
      const list = groups.get(key);
      if (list) list.push(row);
      else groups.set(key, [row]);
    }
    return [...groups.values()].map((rows) => this.toDocument(rows, users));
  }

  async toArray(): Promise<StockReview[]> {
    return this.documents();
  }

  async get(id: string): Promise<StockReview | undefined> {
    return (await this.documents(id))[0];
  }

  private rowsFor(review: StockReview): Row[] {
    return review.items.map((item: StockReviewItem) =>
      stripUndefined({
        id: crypto.randomUUID(),
        group_id: review.id,
        product_id: item.productId,
        batch_id: fk(item.batchId),
        system_quantity: item.systemQty,
        actual_quantity: item.countedQty,
        difference: item.countedQty - item.systemQty,
        notes: review.notes,
        reviewed_by: fk(review.recordedById),
        reviewed_at: review.date
          ? `${review.date}T00:00:00.000Z`
          : review.createdAt || new Date().toISOString(),
        product_name: item.productName,
        lot: item.lot,
      }),
    );
  }

  async put(review: StockReview): Promise<void> {
    const { error } = await supabase
      .from('stock_reviews')
      .delete()
      .eq('group_id', review.id);
    fail(error);
    await this.add(review);
  }

  async add(review: StockReview): Promise<void> {
    const rows = this.rowsFor(review);
    if (!rows.length) return;
    const { error } = await supabase.from('stock_reviews').insert(rows);
    fail(error);
  }

  async delete(id: string): Promise<void> {
    const { error } = await supabase
      .from('stock_reviews')
      .delete()
      .eq('group_id', id);
    fail(error);
  }

  async count(): Promise<number> {
    const { data, error } = await supabase.from('stock_reviews').select('group_id');
    fail(error);
    return new Set((data ?? []).map((r: Row) => r.group_id)).size;
  }

  where(field: string) {
    const table = this;
    return {
      equals(value: unknown) {
        const run = async (): Promise<StockReview[]> => {
          const docs = await table.toArray();
          return docs.filter(
            (d) => (d as unknown as Record<string, unknown>)[field] === value,
          );
        };
        return {
          first: async (): Promise<StockReview | undefined> => (await run())[0],
          count: async (): Promise<number> => (await run()).length,
          delete: async (): Promise<number> => {
            const docs = await run();
            for (const doc of docs) await table.delete(doc.id);
            return docs.length;
          },
          toArray: run,
        };
      },
    };
  }

  orderBy(field: string) {
    const table = this;
    return {
      reverse: () => ({
        toArray: async (): Promise<StockReview[]> => sortDesc(await table.toArray(), field),
      }),
    };
  }
}

/** Settings is a single row (DB id 1) exposed to the app as id 'app'. */
class SettingsTable implements TableHandle<SettingsRow> {
  private toApp(row: Row): SettingsRow {
    return {
      id: 'app',
      pharmacyName: (row.market_name as string) ?? 'Mirsad',
      warningDays: (row.expiry_alert_days as number) ?? 90,
      criticalDays: (row.critical_days as number) ?? 30,
      currency: (row.currency as string) ?? 'ج.م',
    };
  }

  private toRow(value: SettingsRow): Row {
    return {
      id: 1,
      market_name: value.pharmacyName,
      expiry_alert_days: value.warningDays,
      critical_days: value.criticalDays,
      currency: value.currency,
    };
  }

  async toArray(): Promise<SettingsRow[]> {
    const row = await this.get('app');
    return row ? [row] : [];
  }

  async get(id: string): Promise<SettingsRow | undefined> {
    if (id !== 'app') return undefined;
    const { data, error } = await supabase
      .from('settings')
      .select('*')
      .eq('id', 1)
      .maybeSingle();
    fail(error);
    return data ? this.toApp(data as Row) : undefined;
  }

  async put(value: SettingsRow): Promise<void> {
    const { error } = await supabase.from('settings').upsert(this.toRow(value));
    fail(error);
  }

  async add(value: SettingsRow): Promise<void> {
    await this.put(value);
  }

  async delete(_id: string): Promise<void> {
    const { error } = await supabase.from('settings').delete().eq('id', 1);
    fail(error);
  }

  async count(): Promise<number> {
    const { count, error } = await supabase
      .from('settings')
      .select('*', { count: 'exact', head: true });
    fail(error);
    return count ?? 0;
  }

  where(field: string) {
    const table = this;
    return {
      equals(value: unknown) {
        const run = async (): Promise<SettingsRow[]> => {
          const rows = await table.toArray();
          return rows.filter(
            (r) => (r as unknown as Record<string, unknown>)[field] === value,
          );
        };
        return {
          first: async (): Promise<SettingsRow | undefined> => (await run())[0],
          count: async (): Promise<number> => (await run()).length,
          delete: async (): Promise<number> => {
            const rows = await run();
            for (const row of rows) await table.delete(row.id);
            return rows.length;
          },
          toArray: run,
        };
      },
    };
  }

  orderBy(field: string) {
    const table = this;
    return {
      reverse: () => ({
        toArray: async (): Promise<SettingsRow[]> => sortDesc(await table.toArray(), field),
      }),
    };
  }
}

/** The injected database handle: services use the Supabase tables directly. */
@Injectable({ providedIn: 'root' })
export class DataService {
  readonly users: TableHandle<UserRecord>;
  readonly products: TableHandle<Product>;
  readonly batches: TableHandle<Batch>;
  readonly companies: TableHandle<Company>;
  readonly waste: TableHandle<WasteRecord>;
  readonly returns: TableHandle<ReturnRecord>;
  readonly reviews: TableHandle<StockReview>;
  readonly activity: TableHandle<Activity>;
  readonly settings: TableHandle<SettingsRow>;

  constructor() {
    this.users = new SupabaseTable('users', userToApp, userToRow, {
      createdAt: 'created_at',
      passwordHash: 'password_hash',
      active: 'is_active',
    });
    this.products = new SupabaseTable('products', productToApp, productToRow, {
      companyId: 'supplier_id',
      minQuantity: 'min_stock_alert',
      createdAt: 'created_at',
      updatedAt: 'updated_at',
    });
    this.batches = new SupabaseTable('batches', batchToApp, batchToRow, {
      productId: 'product_id',
      lot: 'lot_number',
      expiry: 'expiry_date',
      receivedDate: 'received_date',
      costPrice: 'cost_price',
      createdAt: 'created_at',
    });
    this.companies = new SupabaseTable('suppliers', companyToApp, companyToRow, {
      contact: 'contact_person',
      acceptsReturns: 'accepts_returns',
      createdAt: 'created_at',
    });
    this.waste = new SupabaseTable(
      'waste',
      wasteToApp,
      wasteToRow,
      {
        productId: 'product_id',
        productName: 'product_name',
        batchId: 'batch_id',
        companyId: 'company_id',
        recordedById: 'recorded_by',
        recordedByName: 'recorded_by_name',
        date: 'waste_date',
        createdAt: 'created_at',
      },
      enrichMovements,
    );
    this.returns = new SupabaseTable(
      'returns',
      returnToApp,
      returnToRow,
      {
        productId: 'product_id',
        productName: 'product_name',
        batchId: 'batch_id',
        companyId: 'company_id',
        recordedById: 'recorded_by',
        recordedByName: 'recorded_by_name',
        date: 'return_date',
        createdAt: 'created_at',
        updatedAt: 'updated_at',
      },
      enrichMovements,
    );
    this.reviews = new ReviewsTable();
    this.activity = new SupabaseTable('activity', activityToApp, activityToRow, {
      userId: 'user_id',
      userName: 'user_name',
    });
    this.settings = new SettingsTable();
  }

  /**
   * Best-effort connectivity check. Never blocks app startup: if the
   * network or Supabase is unreachable, individual queries surface the
   * error when the data is actually needed.
   */
  async init(): Promise<void> {
    try {
      await supabase.from('settings').select('id', { count: 'exact', head: true });
    } catch {
      // Offline or unreachable — keep the local session usable.
    }
  }

  /**
   * Dexie-compatible table lookup, used by BackupService for
   * export / import / clear. Returns the table handle plus the
   * bulk helpers the backup flow needs.
   */
  table(name: string): TableHandle<any> & {
    clear(): Promise<void>;
    bulkAdd(items: any[]): Promise<void>;
  } {
    const handles: Record<string, TableHandle<any>> = {
      users: this.users,
      products: this.products,
      batches: this.batches,
      companies: this.companies,
      waste: this.waste,
      returns: this.returns,
      reviews: this.reviews,
      activity: this.activity,
      settings: this.settings,
    };
    const handle = handles[name];
    if (!handle) throw new Error(`Unknown table: ${name}`);
    return {
      toArray: () => handle.toArray(),
      get: (id: string) => handle.get(id),
      put: (value: any) => handle.put(value),
      add: (value: any) => handle.add(value),
      delete: (id: string) => handle.delete(id),
      count: () => handle.count(),
      where: (field: string) => handle.where(field),
      orderBy: (field: string) => handle.orderBy(field),
      clear: async () => {
        const rows = await handle.toArray();
        for (const row of rows) await handle.delete(row.id);
      },
      bulkAdd: async (items: any[]) => {
        for (const item of items) await handle.add(item);
      },
    };
  }

  /**
   * Dexie-compatible transaction shim. PostgREST has no multi-table
   * transaction here, so the scope simply runs sequentially. Callers
   * already reload their signals after writes.
   */
  async transaction(_mode: string, ...args: unknown[]): Promise<unknown> {
    const fn = [...args].reverse().find((a) => typeof a === 'function') as
      | (() => Promise<unknown>)
      | undefined;
    if (!fn) return undefined;
    return fn();
  }
}

/** Backwards-compatible alias for the former Dexie AppDB class. */
export class AppDB extends DataService {}
