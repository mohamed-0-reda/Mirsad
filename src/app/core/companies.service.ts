import { inject, Injectable, signal } from '@angular/core';
import { ActivityLogService } from './activity-log.service';
import { ActivityService } from './activity.service';
import { AuthService } from './auth.service';
import { DataService } from './db.service';
import { Company } from './models';
import { nowIso, uid } from './util';

export type CompanyInput = Omit<Company, 'id' | 'createdAt'>;

@Injectable({ providedIn: 'root' })
export class CompaniesService {
  private readonly db = inject(DataService);
  private readonly auth = inject(AuthService);
  private readonly activity = inject(ActivityService);
  private readonly activityLog = inject(ActivityLogService);

  readonly companies = signal<Company[]>([]);

  async init(): Promise<void> {
    await this.reload();
  }

  async reload(): Promise<void> {
    const companies = await this.db.companies.toArray();
    companies.sort((a, b) => a.name.localeCompare(b.name, 'ar'));
    this.companies.set(companies);
  }

  nameOf(id: string): string {
    return this.companies().find((c) => c.id === id)?.name ?? '—';
  }

  async add(input: CompanyInput): Promise<Company> {
    this.auth.assert('company.manage');
    const company: Company = { id: uid(), ...clean(input), createdAt: nowIso() };
    await this.db.companies.add(company);
    await this.reload();
    this.activity.log('إضافة شركة', company.name);
    this.activityLog.log('إضافة شركة', company.name, 'company', company.id);
    return company;
  }

  async update(id: string, input: CompanyInput): Promise<void> {
    this.auth.assert('company.manage');
    const existing = await this.db.companies.get(id);
    if (!existing) throw new Error('الشركة غير موجودة');
    const company: Company = { ...existing, ...clean(input) };
    await this.db.companies.put(company);
    await this.reload();
    this.activity.log('تعديل شركة', company.name);
    this.activityLog.log('تعديل شركة', company.name, 'company', company.id);
  }

  async remove(id: string): Promise<void> {
    this.auth.assert('company.manage');
    const existing = await this.db.companies.get(id);
    if (!existing) throw new Error('الشركة غير موجودة');
    const used = await this.db.products.where('companyId').equals(id).count();
    if (used > 0) throw new Error(`لا يمكن حذف الشركة: يوجد ${used} منتج مرتبط بها`);
    await this.db.companies.delete(id);
    await this.reload();
    this.activity.log('حذف شركة', existing.name);
    this.activityLog.log('حذف شركة', existing.name, 'company', existing.id);
  }
}

function clean(input: CompanyInput): CompanyInput {
  return {
    name: input.name.trim(),
    phone: input.phone.trim(),
    contact: input.contact.trim(),
    address: input.address.trim(),
    acceptsReturns: input.acceptsReturns,
    notes: input.notes.trim(),
  };
}
