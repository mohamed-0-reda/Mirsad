import { inject, Injectable, signal } from '@angular/core';
import { ActivityService } from './activity.service';
import { AuthService } from './auth.service';
import { CompaniesService, CompanyInput } from './companies.service';
import { DataService } from './db.service';
import { MovementsService } from './movements.service';
import { ProductsService } from './products.service';
import { SettingsService } from './settings.service';
import { addDaysStr, download, fmtDateTime, nowIso, todayStr } from './util';

const TABLES = [
  'users',
  'products',
  'batches',
  'companies',
  'waste',
  'returns',
  'reviews',
  'activity',
  'settings',
] as const;

type TableName = (typeof TABLES)[number];
type BackupData = Record<TableName, unknown[]>;

export interface BackupFile {
  app: 'pharma-stock';
  version: 1;
  exportedAt: string;
  data: BackupData;
}

const LAST_BACKUP_KEY = 'pharma-stock.lastBackup';

export const TABLE_LABELS: Record<TableName, string> = {
  users: 'المستخدمون',
  products: 'المنتجات',
  batches: 'الدفعات',
  companies: 'الشركات',
  waste: 'سجلات الهالك',
  returns: 'المرتجعات',
  reviews: 'مراجعات الكميات',
  activity: 'سجل الحركات',
  settings: 'الإعدادات',
};

@Injectable({ providedIn: 'root' })
export class BackupService {
  private readonly db = inject(DataService);
  private readonly auth = inject(AuthService);
  private readonly companies = inject(CompaniesService);
  private readonly products = inject(ProductsService);
  private readonly movements = inject(MovementsService);
  private readonly activity = inject(ActivityService);
  private readonly settings = inject(SettingsService);

  readonly lastBackup = signal<string | null>(localStorage.getItem(LAST_BACKUP_KEY));

  async exportBackup(): Promise<void> {
    this.auth.assert('backup.manage');
    const data = {} as BackupData;
    for (const table of TABLES) {
      data[table] = await this.db.table(table).toArray();
    }
    const file: BackupFile = { app: 'pharma-stock', version: 1, exportedAt: nowIso(), data };
    const blob = new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' });
    download(blob, `pharma-backup-${todayStr()}.json`);
    const now = nowIso();
    localStorage.setItem(LAST_BACKUP_KEY, now);
    this.lastBackup.set(now);
    this.activity.log('نسخة احتياطية', 'تصدير نسخة احتياطية كاملة');
  }

  /** Parses and validates a backup file without touching the database. */
  async readBackup(file: File): Promise<BackupFile> {
    let parsed: unknown;
    try {
      parsed = JSON.parse(await file.text());
    } catch {
      throw new Error('الملف ليس ملف نسخة احتياطية صالحاً');
    }
    const backup = parsed as Partial<BackupFile> | null;
    if (!backup || backup.app !== 'pharma-stock' || backup.version !== 1 || !backup.data) {
      throw new Error('ملف النسخة الاحتياطية غير صالح أو لا يخص Mirsad');
    }
    for (const table of TABLES) {
      if (!Array.isArray(backup.data[table])) throw new Error('النسخة الاحتياطية ناقصة أو تالفة');
    }
    return backup as BackupFile;
  }

  counts(backup: BackupFile): Array<{ label: string; count: number }> {
    return TABLES.map((table) => ({ label: TABLE_LABELS[table], count: backup.data[table].length }));
  }

  /** Replaces every table with the backup content, then reloads all services. */
  async importBackup(backup: BackupFile): Promise<void> {
    this.auth.assert('backup.manage');
    const tables = TABLES.map((name) => this.db.table(name));
    await this.db.transaction('rw', tables, async () => {
      for (const name of TABLES) {
        const table = this.db.table(name);
        await table.clear();
        await table.bulkAdd(backup.data[name]);
      }
    });
    await this.reloadAll();
    this.activity.log('استعادة نسخة احتياطية', `بيانات بتاريخ ${fmtDateTime(backup.exportedAt)}`);
  }

  /** Removes stock data but keeps users and settings. */
  async clearData(): Promise<void> {
    this.auth.assert('backup.manage');
    const names: TableName[] = ['products', 'batches', 'companies', 'waste', 'returns', 'reviews'];
    const tables = names.map((name) => this.db.table(name));
    await this.db.transaction('rw', tables, async () => {
      for (const table of tables) await table.clear();
    });
    await this.reloadAll();
    this.activity.log('مسح البيانات', 'حذف المنتجات والشركات والحركات');
  }

  /** Populates an empty database with realistic demo data. */
  async seedSample(): Promise<void> {
    this.auth.assert('backup.manage');
    if (this.products.products().length > 0) throw new Error('توجد بيانات بالفعل، لا يمكن إضافة البيانات التجريبية');

    const today = todayStr();
    const company = (input: CompanyInput) => this.companies.add(input);
    const nile = await company({ name: 'شركة النيل للتجارة والتوزيع', phone: '02 2345 6789', contact: 'أ. محمد فتحي', address: 'القاهرة - العباسية', acceptsReturns: true, notes: '' });
    const delta = await company({ name: 'شركة الدلتا للتوريدات', phone: '03 4455 6677', contact: 'أ. سارة عادل', address: 'الإسكندرية - سموحة', acceptsReturns: false, notes: 'لا تقبل المرتجع نهائياً' });
    const pyramids = await company({ name: 'شركة الأهرام للمواد الغذائية', phone: '02 7777 8888', contact: 'أ. خالد يوسف', address: 'الجيزة - الدقي', acceptsReturns: true, notes: '' });
    const ocean = await company({ name: 'شركة المحيط للتجارة', phone: '050 222 3344', contact: 'أ. منى حسن', address: 'بورسعيد', acceptsReturns: true, notes: '' });

    type Sample = [string, string, string, string, string, number, string, number, number, number];
    const samples: Sample[] = [
      ['زيت عباد الشمس 1 لتر', '6224000000011', 'زيوت وصلصات وتوابل', nile.id, 'زجاجة', 20, 'A2411', 160, 48, 36],
      ['سكر أبيض 1 كيلو', '6224000000028', 'مواد غذائية أساسية', delta.id, 'كيلو', 15, 'BG7712', 95, 22, 89.5],
      ['شاي أسود 250 جم', '6224000000035', 'مواد غذائية أساسية', nile.id, 'عبوة', 30, 'CT0925', 20, 65, 24],
      ['مكرونة 400 جم', '6224000000042', 'مواد غذائية أساسية', pyramids.id, 'كيس', 20, 'KF3303', -12, 14, 42],
      ['عصير مانجو 1 لتر', '6224000000059', 'عصائر ومشروبات', ocean.id, 'عبوة', 5, 'LS5127', 210, 9, 385],
      ['أرز مصري 1 كيلو', '6224000000066', 'مواد غذائية أساسية', nile.id, 'عبوة', 25, 'FA2210', 75, 40, 12],
      ['منظف أرضيات 1 لتر', '6224000000073', 'منظفات ومساحيق', ocean.id, 'زجاجة', 25, 'VD8801', 420, 55, 95],
      ['صلصة طماطم 300 جم', '6224000000080', 'زيوت وصلصات وتوابل', pyramids.id, 'علبة', 15, 'GV4402', 130, 18, 30],
      ['بسكويت سادة 12 قطعة', '6224000000097', 'بسكويت ومخبوزات', delta.id, 'علبة', 20, 'BR6610', 28, 33, 28],
      ['سائل أطباق 600 مل', '6224000000103', 'منظفات ومساحيق', pyramids.id, 'زجاجة', 12, 'BD1105', 300, 8, 22],
      ['حليب كامل الدسم 1 لتر', '6224000000110', 'ألبان وأجبان', nile.id, 'زجاجة', 15, 'CS0930', 55, 26, 18],
      ['مناديل ورقية 3 علب', '6224000000127', 'ورقيات ومناديل', ocean.id, 'قطعة', 2, 'BP0001', 900, 3, 1450],
      ['شوكولاتة بالحليب 100 جم', '6224000000134', 'حلويات وشوكولاتة', ocean.id, 'قطعة', 10, 'BO7702', 260, 6, 45],
      ['شامبو 400 مل', '6224000000141', 'عناية شخصية', delta.id, 'عبوة', 10, 'PN5503', 38, 21, 60],
      ['تونة قطع 140 جم', '6224000000158', 'معلبات ومحفوظات', nile.id, 'علبة', 10, 'SG2219', -3, 7, 150],
      ['بطاطس مجمدة 1 كيلو', '6224000000165', 'مجمدات', pyramids.id, 'كيس', 10, 'MC9904', 180, 16, 48],
    ];
    for (const [name, barcode, category, companyId, unit, min, lot, days, qty, cost] of samples) {
      await this.products.addProduct(
        { name, barcode, category, companyId, unit, minQuantity: min, notes: '' },
        { lot, expiry: addDaysStr(today, days), quantity: qty, costPrice: cost, receivedDate: addDaysStr(today, -45) },
      );
    }

    const byBarcode = (barcode: string) => this.products.products().find((p) => p.barcode === barcode);
    const panadol = byBarcode('6224000000011');
    if (panadol) {
      await this.products.addBatch(panadol.id, { lot: 'A2503', expiry: addDaysStr(today, 300), quantity: 24, costPrice: 34, receivedDate: today });
    }
    const augmentin = byBarcode('6224000000028');
    if (augmentin) {
      await this.products.addBatch(augmentin.id, { lot: 'BG8033', expiry: addDaysStr(today, 520), quantity: 15, costPrice: 86, receivedDate: today });
    }

    const expired = this.products.batchRows().find((r) => r.severity === 'expired');
    if (expired) {
      await this.movements.recordWaste({ productId: expired.product.id, batchId: expired.batch.id, quantity: 2, reason: 'expired', date: addDaysStr(today, -2), notes: 'عينة تسجيل هالك' });
    }
    const returnable = this.products.batchRows().find((r) => r.severity === 'critical' && this.companies.companies().some((c) => c.id === r.product.companyId && c.acceptsReturns));
    if (returnable) {
      await this.movements.createReturn({ productId: returnable.product.id, batchId: returnable.batch.id, quantity: 3, reason: 'قرب انتهاء الصلاحية', date: today, notes: 'عينة مرتجع' });
    }

    await this.auth.saveUser({ name: 'أحمد سالم', username: 'employee', password: '123456', role: 'employee', permissions: { canEditProducts: true, canViewReports: false }, active: true });
  }

  private async reloadAll(): Promise<void> {
    await Promise.all([
      this.auth.reload(),
      this.companies.reload(),
      this.products.reload(),
      this.movements.reload(),
      this.activity.reload(),
      this.settings.reload(),
    ]);
    // The imported users may not contain the current session.
    const current = this.auth.currentUser();
    if (!current) return;
    const fresh = this.auth.users().find((u) => u.id === current.id && u.active);
    if (fresh) this.auth.currentUser.set(fresh);
    else this.auth.logout();
  }
}
