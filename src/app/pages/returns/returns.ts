import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MovementsService } from '../../core/movements.service';
import { ProductsService } from '../../core/products.service';
import { RETURN_STATUS_LABEL, ReturnStatus, returnSourceLabel } from '../../core/models';
import { todayStr } from '../../core/util';

@Component({
  selector: 'app-returns',
  imports: [FormsModule],
  template: `
    <section class="container-fluid py-3" dir="rtl">
      <h3>المرتجعات</h3>
      <p class="text-muted">تسجيل مرتجع للشركة ومتابعة حالة القيد</p>
      <div class="card border-0 shadow-sm mb-3">
        <div class="card-body">
          <div class="row g-3">
            <div class="col-md-6">
              <label class="form-label">المنتج والتشغيلة</label>
              <select class="form-select" [(ngModel)]="batchId">
                <option value="">اختر الدفعة</option>
                @for (r of products.batchRows(); track r.batch.id) {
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
                @for (x of movements.returns(); track x.id) {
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
                    <td colspan="6" class="text-center text-muted">لا توجد مرتجعات</td>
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
  readonly statusLabel = RETURN_STATUS_LABEL;
  readonly sourceLabel = returnSourceLabel;
  batchId = '';
  quantity = 1;
  date = todayStr();
  reason = 'قرب انتهاء الصلاحية';
  notes = '';
  readonly error = signal('');
  readonly message = signal('');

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
}
