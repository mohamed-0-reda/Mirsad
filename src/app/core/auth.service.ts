import { computed, inject, Injectable, signal } from '@angular/core';
import { hashPassword } from './crypto';
import { DataService } from './db.service';
import { Permission, Role, User, UserPermissions, UserRecord } from './models';
import { nowIso, uid } from './util';

const SESSION_KEY = 'pharma-stock.session';

/** First-run credentials, created automatically when the database is empty. */
export const DEFAULT_ADMIN = { username: 'admin', password: 'admin123', name: 'مدير النظام' };

export interface UserInput {
  name: string;
  username: string;
  /** Required for new users; optional (resets the password) when editing. */
  password: string;
  role: Role;
  permissions: UserPermissions;
  active: boolean;
}

export const PERMISSION_LABELS: Record<Permission, string> = {
  'product.add': 'إضافة منتجات',
  'product.edit': 'تعديل المنتجات',
  'product.delete': 'حذف المنتجات',
  'expiry.view': 'متابعة الصلاحية',
  'review.record': 'مراجعة الكميات',
  'waste.record': 'تسجيل الهالك',
  'returns.record': 'تسجيل المرتجعات',
  'company.manage': 'إدارة الشركات',
  'reports.view': 'التقارير والتصدير',
  'employees.manage': 'إدارة الموظفين',
  'backup.manage': 'النسخ الاحتياطي',
  'settings.manage': 'الإعدادات',
  'activity.view': 'سجل النشاط',
};

/** What an employee may do unless the admin grants otherwise (see UserPermissions). */
const EMPLOYEE_DEFAULT: Record<Permission, boolean> = {
  'product.add': true,
  'product.edit': false,
  'product.delete': false,
  'expiry.view': true,
  'review.record': true,
  'waste.record': true,
  'returns.record': true,
  'company.manage': false,
  'reports.view': false,
  'employees.manage': false,
  'backup.manage': false,
  'settings.manage': false,
  'activity.view': false,
};

const ADMIN_PERMISSIONS: UserPermissions = { canEditProducts: true, canViewReports: true };

function toUser(rec: UserRecord): User {
  return {
    id: rec.id,
    username: rec.username,
    name: rec.name,
    role: rec.role,
    permissions: rec.permissions,
    active: rec.active,
    createdAt: rec.createdAt,
  };
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly db = inject(DataService);

  readonly users = signal<User[]>([]);
  readonly currentUser = signal<User | null>(null);
  readonly isAdmin = computed(() => this.currentUser()?.role === 'admin');

  private readyPromise: Promise<void> | null = null;

  init(): Promise<void> {
    this.readyPromise ??= this.load();
    return this.readyPromise;
  }

  /** Awaited by route guards so navigation never runs before the session is restored. */
  whenReady(): Promise<void> {
    return this.readyPromise ?? this.init();
  }

  private async load(): Promise<void> {
    await this.seedDefaultAdmin();
    await this.reload();
    const sessionId = localStorage.getItem(SESSION_KEY);
    if (!sessionId) return;
    const user = this.users().find((u) => u.id === sessionId);
    if (user?.active) {
      this.currentUser.set(user);
    } else {
      localStorage.removeItem(SESSION_KEY);
    }
  }

  private async seedDefaultAdmin(): Promise<void> {
    if ((await this.db.users.count()) > 0) return;
    const id = uid();
    await this.db.users.add({
      id,
      username: DEFAULT_ADMIN.username,
      name: DEFAULT_ADMIN.name,
      role: 'admin',
      permissions: ADMIN_PERMISSIONS,
      active: true,
      createdAt: nowIso(),
      passwordHash: await hashPassword(id, DEFAULT_ADMIN.password),
    });
  }

  async reload(): Promise<void> {
    const users = (await this.db.users.toArray()).map(toUser);
    users.sort((a, b) => a.name.localeCompare(b.name, 'ar'));
    this.users.set(users);
  }

  async login(username: string, password: string): Promise<string | null> {
    await this.whenReady();
    const rec = await this.db.users.where('username').equals(username.trim().toLowerCase()).first();
    if (!rec || rec.passwordHash !== (await hashPassword(rec.id, password))) {
      return 'اسم المستخدم أو كلمة المرور غير صحيحة';
    }
    if (!rec.active) {
      return 'هذا الحساب معطّل، تواصل مع المدير';
    }
    this.currentUser.set(toUser(rec));
    localStorage.setItem(SESSION_KEY, rec.id);
    return null;
  }

  logout(): void {
    this.currentUser.set(null);
    localStorage.removeItem(SESSION_KEY);
  }

  can(permission: Permission): boolean {
    const user = this.currentUser();
    if (!user) return false;
    if (user.role === 'admin') return true;
    if (permission === 'product.edit') return user.permissions.canEditProducts;
    if (permission === 'reports.view') return user.permissions.canViewReports;
    return EMPLOYEE_DEFAULT[permission];
  }

  /** Throws when the current user lacks a permission (enforced in the service layer too). */
  assert(permission: Permission): void {
    if (!this.can(permission)) throw new Error('ليست لديك صلاحية لهذا الإجراء');
  }

  assertAdmin(): void {
    this.assert('employees.manage');
  }

  async saveUser(input: UserInput, id?: string): Promise<void> {
    this.assertAdmin();
    const username = input.username.trim().toLowerCase();
    const name = input.name.trim();
    if (!username || !name) throw new Error('اسم المستخدم واسم الموظف مطلوبان');
    if (input.password && input.password.length < 4) throw new Error('كلمة المرور يجب ألا تقل عن 4 أحرف');
    if (!id && !input.password) throw new Error('كلمة المرور مطلوبة للمستخدم الجديد');
    const duplicate = await this.db.users.where('username').equals(username).first();
    if (duplicate && duplicate.id !== id) throw new Error('اسم المستخدم مستخدم بالفعل');

    const permissions: UserPermissions =
      input.role === 'admin' ? { ...ADMIN_PERMISSIONS } : { ...input.permissions };

    let record: UserRecord;
    if (id) {
      const existing = await this.db.users.get(id);
      if (!existing) throw new Error('المستخدم غير موجود');
      record = { ...existing, username, name, role: input.role, permissions, active: input.active };
      if (input.password) record.passwordHash = await hashPassword(id, input.password);
      this.ensureAdminRemains(record);
      await this.db.users.put(record);
    } else {
      const id = uid();
      record = {
        id,
        username,
        name,
        role: input.role,
        permissions,
        active: true,
        createdAt: nowIso(),
        passwordHash: await hashPassword(id, input.password),
      };
      await this.db.users.add(record);
    }
    await this.reload();
    if (this.currentUser()?.id === record.id) this.currentUser.set(toUser(record));
  }

  async setPassword(id: string, password: string): Promise<void> {
    this.assertAdmin();
    if (password.length < 4) throw new Error('كلمة المرور يجب ألا تقل عن 4 أحرف');
    const existing = await this.db.users.get(id);
    if (!existing) throw new Error('المستخدم غير موجود');
    await this.db.users.put({ ...existing, passwordHash: await hashPassword(id, password) });
    if (this.currentUser()?.id === id) this.currentUser.set(toUser(existing));
  }

  /** Change the signed-in user's password after verifying the current password. */
  async changeOwnPassword(currentPassword: string, newPassword: string): Promise<void> {
    const user = this.currentUser();
    if (!user) throw new Error('يجب تسجيل الدخول أولاً');
    if (newPassword.length < 8) throw new Error('كلمة المرور الجديدة يجب ألا تقل عن 8 أحرف');
    const record = await this.db.users.get(user.id);
    if (!record) throw new Error('الحساب غير موجود');
    if (record.passwordHash !== (await hashPassword(record.id, currentPassword))) {
      throw new Error('كلمة المرور الحالية غير صحيحة');
    }
    await this.db.users.put({ ...record, passwordHash: await hashPassword(record.id, newPassword) });
  }

  async toggleActive(id: string): Promise<void> {
    this.assertAdmin();
    if (id === this.currentUser()?.id) throw new Error('لا يمكنك تعطيل الحساب المستخدم حالياً');
    const existing = await this.db.users.get(id);
    if (!existing) throw new Error('المستخدم غير موجود');
    const next: UserRecord = { ...existing, active: !existing.active };
    this.ensureAdminRemains(next);
    await this.db.users.put(next);
    await this.reload();
  }

  async deleteUser(id: string): Promise<void> {
    this.assertAdmin();
    if (id === this.currentUser()?.id) throw new Error('لا يمكنك حذف الحساب المستخدم حالياً');
    const existing = await this.db.users.get(id);
    if (!existing) throw new Error('المستخدم غير موجود');
    this.ensureAdminRemains({ ...existing, active: false });
    await this.db.users.delete(id);
    await this.reload();
  }

  /** There must always be at least one active admin. */
  private ensureAdminRemains(next: UserRecord): void {
    const isCurrentlyAdmin = this.users().some((u) => u.id === next.id && u.role === 'admin');
    if (!isCurrentlyAdmin || (next.role === 'admin' && next.active)) return;
    const anotherAdmin = this.users().some((u) => u.id !== next.id && u.role === 'admin' && u.active);
    if (!anotherAdmin) throw new Error('لا يمكن إزالة آخر مدير نشط في النظام');
  }
}
