import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

@Component({
  selector: 'app-pagination',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (total() > pageSize()) {
      <div class="d-flex flex-wrap align-items-center justify-content-between gap-2">
        <small class="text-muted">
          عرض {{ from() }}–{{ to() }} من {{ total() }}
        </small>
        <ul class="pagination pagination-sm mb-0">
          <li class="page-item" [class.disabled]="page() === 1">
            <button type="button" class="page-link" (click)="go(page() - 1)" aria-label="السابق">
              <i class="bi bi-chevron-right"></i>
            </button>
          </li>
          @for (p of pages(); track p) {
            <li class="page-item" [class.active]="p === page()">
              <button type="button" class="page-link" (click)="go(p)">{{ p }}</button>
            </li>
          }
          <li class="page-item" [class.disabled]="page() >= pageCount()">
            <button type="button" class="page-link" (click)="go(page() + 1)" aria-label="التالي">
              <i class="bi bi-chevron-left"></i>
            </button>
          </li>
        </ul>
      </div>
    }
  `,
})
export class PaginationComponent {
  readonly page = input.required<number>();
  readonly pageSize = input.required<number>();
  readonly total = input.required<number>();
  readonly pageChange = output<number>();

  readonly pageCount = computed(() => Math.max(1, Math.ceil(this.total() / this.pageSize())));
  readonly from = computed(() => (this.total() === 0 ? 0 : (this.page() - 1) * this.pageSize() + 1));
  readonly to = computed(() => Math.min(this.total(), this.page() * this.pageSize()));

  /** Up to five page numbers centred on the current page. */
  readonly pages = computed<number[]>(() => {
    const count = this.pageCount();
    const current = this.page();
    const start = Math.max(1, Math.min(current - 2, count - 4));
    const end = Math.min(count, start + 4);
    return Array.from({ length: end - start + 1 }, (_, i) => start + i);
  });

  go(page: number): void {
    if (page >= 1 && page <= this.pageCount() && page !== this.page()) this.pageChange.emit(page);
  }
}
