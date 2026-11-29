import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule, NgForm } from '@angular/forms';
import { AuthService } from '../../core/auth.service';
import { CompaniesService, CompanyInput } from '../../core/companies.service';
import { Company } from '../../core/models';
import { ProductsService } from '../../core/products.service';
import { errorMessage, normalizeAr } from '../../core/util';
import { DialogService } from '../../shared/confirm-host/dialog.service';
import { EmptyStateComponent } from '../../shared/empty-state/empty-state';
import { ModalComponent } from '../../shared/modal/modal';
import { PageHeaderComponent } from '../../shared/page-header/page-header';
import { StatCardComponent } from '../../shared/stat-card/stat-card';
import { ToastService } from '../../shared/toasts/toast.service';

type PolicyFilter = 'all' | 'accepts' | 'refuses';

function empty(): CompanyInput {
  return { name: '', phone: '', contact: '', address: '', acceptsReturns: true, notes: '' };
}

@Component({
  selector: 'app-companies',
  imports: [FormsModule, ModalComponent, PageHeaderComponent, EmptyStateComponent, StatCardComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './companies.html',
  styleUrl: './companies.css',
})
export class Companies {
  readonly companies = inject(CompaniesService);
  readonly products = inject(ProductsService);
  readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly dialog = inject(DialogService);

  readonly search = signal('');
  readonly policy = signal<PolicyFilter>('all');

  readonly formOpen = signal(false);
  readonly saving = signal(false);
  readonly editingId = signal<string | null>(null);
  model: CompanyInput = empty();

  readonly productCount = computed(() => {
    const map = new Map<string, number>();
    for (const product of this.products.products()) {
      map.set(product.companyId, (map.get(product.companyId) ?? 0) + 1);
    }
    return map;
  });

  readonly stats = computed(() => {
    const list = this.companies.companies();
    return {
      total: list.length,
      accepts: list.filter((c) => c.acceptsReturns).length,
      refuses: list.filter((c) => !c.acceptsReturns).length,
    };
  });

  readonly filtered = computed(() => {
    const q = normalizeAr(this.search());
    const policy = this.policy();
    return this.companies.companies().filter((company) => {
      if (policy === 'accepts' && !company.acceptsReturns) return false;
      if (policy === 'refuses' && company.acceptsReturns) return false;
      if (q && !(normalizeAr(company.name).includes(q) || company.phone.includes(q))) return false;
      return true;
    });
  });

  setPolicy(policy: PolicyFilter): void {
    this.policy.set(policy);
  }

  openAdd(): void {
    this.editingId.set(null);
    this.model = empty();
    this.formOpen.set(true);
  }

  openEdit(company: Company): void {
    this.editingId.set(company.id);
    this.model = {
      name: company.name,
      phone: company.phone,
      contact: company.contact,
      address: company.address,
      acceptsReturns: company.acceptsReturns,
      notes: company.notes,
    };
    this.formOpen.set(true);
  }

  close(): void {
    if (!this.saving()) this.formOpen.set(false);
  }

  async save(form: NgForm): Promise<void> {
    if (form.invalid) {
      form.control.markAllAsTouched();
      return;
    }
    const id = this.editingId();
    this.saving.set(true);
    try {
      if (id) {
        await this.companies.update(id, this.model);
        this.toast.success('تم حفظ تعديلات المورد');
      } else {
        await this.companies.add(this.model);
        this.toast.success('تمت إضافة المورد');
      }
      this.formOpen.set(false);
    } catch (err) {
      this.toast.error(errorMessage(err));
    } finally {
      this.saving.set(false);
    }
  }

  async remove(company: Company): Promise<void> {
    const confirmed = await this.dialog.confirm({
      title: 'حذف شركة',
      message: `هل تريد حذف «${company.name}»؟`,
      confirmLabel: 'حذف',
      danger: true,
    });
    if (!confirmed) return;
    try {
      await this.companies.remove(company.id);
      this.toast.success('تم حذف المورد');
    } catch (err) {
      this.toast.error(errorMessage(err));
    }
  }
}
