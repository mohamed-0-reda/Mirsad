import { ChangeDetectionStrategy, Component, computed, inject, input, model, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ProductRow, ProductsService } from '../../core/products.service';
import { normalizeAr } from '../../core/util';
import { BarcodeScanner } from '../barcode-scanner/barcode-scanner';
import { NumPipe } from '../pipes';

/** Searchable product selector. Works with USB barcode scanners (type + Enter). */
@Component({
  selector: 'app-product-picker',
  imports: [FormsModule, NumPipe, BarcodeScanner],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (selected(); as s) {
      <div class="picked">
        <div class="picked-icon"><i class="bi bi-capsule"></i></div>
        <div class="picked-body">
          <div class="picked-name">{{ s.name }}</div>
          <div class="picked-meta">
            <span class="barcode">{{ s.barcode || 'بدون باركود' }}</span>
            · المتاح: {{ s.qty | num }} {{ s.unit }}
          </div>
        </div>
        <button
          type="button"
          class="btn btn-sm btn-outline-secondary rounded-circle picked-clear"
          (click)="clear()"
          [disabled]="disabled()"
          aria-label="تغيير المنتج"
        >
          <i class="bi bi-x-lg"></i>
        </button>
      </div>
    } @else {
      <div class="picker">
        <div class="input-group">
          <span class="input-group-text"><i class="bi bi-search"></i></span>
          <input
            type="text"
            class="form-control"
            [(ngModel)]="query"
            [ngModelOptions]="{ standalone: true }"
            (focus)="focused.set(true)"
            (blur)="onBlur()"
            (keyup.enter)="onEnter()"
            [placeholder]="placeholder()"
            autocomplete="off"
          />
          <button
            type="button"
            class="btn btn-outline-secondary"
            (click)="scanOpen.set(true)"
            [disabled]="disabled()"
            aria-label="مسح بالكاميرا"
            title="مسح بالكاميرا"
          >
            <i class="bi bi-upc-scan"></i>
          </button>
        </div>
        @if (focused()) {
          @if (matches().length) {
            <ul class="picker-list">
              @for (m of matches(); track m.id) {
                <li>
                  <button type="button" (mousedown)="pick(m)">
                    <span class="picker-name">{{ m.name }}</span>
                    <span class="picker-meta">
                      <span class="barcode">{{ m.barcode || '—' }}</span>
                      · {{ m.qty | num }} {{ m.unit }}
                    </span>
                  </button>
                </li>
              }
            </ul>
          } @else if (query().trim()) {
            <div class="picker-empty">لا توجد منتجات مطابقة</div>
          }
        }
      </div>
    }
    @if (scanOpen()) {
      <app-barcode-scanner (scanned)="onScanned($event)" (closed)="scanOpen.set(false)" />
    }
  `,
  styles: `
    .picker {
      position: relative;
    }
    .picker-list {
      position: absolute;
      top: calc(100% + 4px);
      inset-inline: 0;
      z-index: 20;
      list-style: none;
      margin: 0;
      padding: 0.35rem;
      background: var(--surface-1, #261d17);
      border: 1px solid var(--border);
      border-radius: 0.75rem;
      box-shadow: 0 16px 40px rgba(0, 0, 0, 0.35);
      max-height: 280px;
      overflow-y: auto;
    }
    .picker-list button {
      width: 100%;
      text-align: start;
      border: 0;
      background: transparent;
      padding: 0.5rem 0.65rem;
      border-radius: 0.5rem;
      display: flex;
      flex-direction: column;
      gap: 0.1rem;
    }
    .picker-list button:hover {
      background: var(--brand-soft);
    }
    .picker-name {
      font-weight: 700;
      color: #f6ead8;
      font-size: 0.9rem;
    }
    .picker-meta {
      font-size: 0.76rem;
      color: #b8a590;
    }
    .picker-empty {
      position: absolute;
      top: calc(100% + 4px);
      inset-inline: 0;
      z-index: 20;
      background: var(--surface-1, #261d17);
      border: 1px solid var(--border);
      border-radius: 0.75rem;
      padding: 0.75rem;
      text-align: center;
      color: #b8a590;
      font-size: 0.85rem;
    }
    .picked {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      padding: 0.7rem 0.9rem;
      border: 1px solid rgba(var(--brand-rgb), 0.35);
      background: var(--brand-soft);
      border-radius: 0.8rem;
    }
    .picked-icon {
      width: 40px;
      height: 40px;
      border-radius: 0.65rem;
      background: #3a2c20;
      color: #d5ad6a;
      display: grid;
      place-items: center;
      font-size: 1.1rem;
      flex-shrink: 0;
    }
    .picked-body {
      flex: 1;
      min-width: 0;
    }
    .picked-name {
      font-weight: 700;
      color: #f6ead8;
    }
    .picked-meta {
      font-size: 0.78rem;
      color: #b8a590;
    }
    .picked-clear {
      width: 30px;
      height: 30px;
      display: grid;
      place-items: center;
    }
  `,
})
export class ProductPickerComponent {
  private readonly products = inject(ProductsService);

  /** Selected product row (null while searching). */
  readonly selected = model<ProductRow | null>(null);
  readonly placeholder = input('ابحث باسم المنتج أو امسح الباركود…');
  /** When true only products that still have stock are listed. */
  readonly onlyInStock = input(true);
  readonly disabled = input(false);

  protected readonly query = signal('');
  protected readonly focused = signal(false);
  protected readonly scanOpen = signal(false);

  protected readonly matches = computed<ProductRow[]>(() => {
    const q = normalizeAr(this.query());
    if (!q) return [];
    return this.products
      .rows()
      .filter((row) => {
        if (this.onlyInStock() && row.qty <= 0) return false;
        return (
          normalizeAr(row.name).includes(q) ||
          normalizeAr(row.category).includes(q) ||
          row.barcode.includes(q)
        );
      })
      .slice(0, 8);
  });

  protected pick(row: ProductRow): void {
    this.selected.set(row);
    this.query.set('');
    this.focused.set(false);
  }

  protected clear(): void {
    this.selected.set(null);
  }

  /** Enter with a single match (or an exact barcode) selects it — scanner friendly. */
  protected onEnter(): void {
    const matches = this.matches();
    const exact = matches.find((m) => m.barcode === this.query().trim());
    if (exact) return this.pick(exact);
    if (matches.length === 1) this.pick(matches[0]);
  }

  /** Camera scan: fill the query and pick the exact barcode match, if any. */
  protected onScanned(code: string): void {
    this.scanOpen.set(false);
    this.query.set(code);
    this.focused.set(true);
    this.onEnter();
  }

  /** Delayed so a mousedown on a result still fires before the list is hidden. */
  protected onBlur(): void {
    setTimeout(() => this.focused.set(false), 150);
  }
}
