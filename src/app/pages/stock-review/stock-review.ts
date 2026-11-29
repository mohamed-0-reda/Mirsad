import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MovementsService } from '../../core/movements.service';
import { ProductsService } from '../../core/products.service';
import { AuthService } from '../../core/auth.service';
import { todayStr } from '../../core/util';

@Component({ selector: 'app-stock-review', imports: [FormsModule], template: `
<section class="container-fluid py-3" dir="rtl"><div class="d-flex justify-content-between align-items-center mb-3"><div><h3>مراجعة الكميات</h3><p class="text-muted mb-0">مطابقة الرصيد الفعلي مع رصيد النظام</p></div><span class="badge text-bg-primary">{{ products.batchRows().length }} دفعة</span></div>
<div class="card border-0 shadow-sm"><div class="card-body"><div class="table-responsive"><table class="table align-middle"><thead><tr><th>المنتج</th><th>التشغيلة</th><th>رصيد النظام</th><th>الرصيد الفعلي</th></tr></thead><tbody>@for (r of products.batchRows(); track r.batch.id) {<tr><td>{{r.product.name}}</td><td>{{r.batch.lot}}</td><td>{{r.batch.quantity}} {{r.product.unit}}</td><td style="max-width:140px"><input class="form-control" type="number" min="0" [(ngModel)]="counts[r.batch.id]" [ngModelOptions]="{standalone:true}"></td></tr>} @empty {<tr><td colspan="4" class="text-center text-muted py-4">لا توجد دفعات بالمخزون</td></tr>}</tbody></table></div><label class="form-label mt-2">ملاحظات</label><textarea class="form-control mb-3" rows="2" [(ngModel)]="notes"></textarea><button class="btn btn-primary" (click)="save()" [disabled]="busy()">حفظ المراجعة وتحديث الأرصدة</button><div class="text-danger mt-2">{{error()}}</div><div class="text-success mt-2">{{message()}}</div></div></div>
<div class="card border-0 shadow-sm mt-3"><div class="card-body"><h5>آخر المراجعات</h5>@for (x of movements.reviews(); track x.id) {<div class="border-bottom py-2"><b>{{x.date}}</b> — {{x.recordedByName}} — {{x.items.length}} دفعة</div>} @empty {<p class="text-muted mb-0">لا توجد مراجعات سابقة</p>}</div></div></section>` })
export class StockReview {
 readonly products=inject(ProductsService); readonly movements=inject(MovementsService); readonly auth=inject(AuthService);
 counts:Record<string,number>={}; notes=''; readonly busy=signal(false); readonly error=signal(''); readonly message=signal('');
 async save(){this.error.set('');this.message.set('');this.busy.set(true);try{const items=this.products.batchRows().map(r=>({productId:r.product.id,productName:r.product.name,batchId:r.batch.id,lot:r.batch.lot,systemQty:r.batch.quantity,countedQty:Math.max(0,Number(this.counts[r.batch.id] ?? r.batch.quantity))}));await this.movements.saveReview(items,this.notes,this.auth.currentUser()?.name??'',todayStr());this.counts={};this.notes='';this.message.set('تم حفظ المراجعة وتحديث المخزون');}catch(e){this.error.set(e instanceof Error?e.message:'حدث خطأ');}finally{this.busy.set(false);}}
}
