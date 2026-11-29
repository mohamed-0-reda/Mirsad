import { ChangeDetectionStrategy, Component, effect, input, output } from '@angular/core';

/** Bootstrap-styled modal driven by Angular state (no Bootstrap JS needed). */
@Component({
  selector: 'app-modal',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown.escape)': 'onEscape()' },
  template: `
    @if (open()) {
      <div class="modal fade show d-block" tabindex="-1" role="dialog" aria-modal="true">
        <div
          class="modal-dialog modal-dialog-centered modal-dialog-scrollable"
          [class.modal-sm]="size() === 'sm'"
          [class.modal-lg]="size() === 'lg'"
          [class.modal-xl]="size() === 'xl'"
        >
          <div class="modal-content">
            <div class="modal-header">
              <h5 class="modal-title">
                @if (icon()) {
                  <i class="bi" [class]="icon()"></i>
                }
                {{ title() }}
              </h5>
              <button type="button" class="btn-close" aria-label="إغلاق" [disabled]="busy()" (click)="closed.emit()"></button>
            </div>
            <div class="modal-body">
              <ng-content />
            </div>
          </div>
        </div>
      </div>
      <div class="modal-backdrop fade show"></div>
    }
  `,
  styles: `
    .modal {
      background: rgba(15, 23, 42, 0.4);
    }
    .modal-content {
      border: 0;
      border-radius: 1rem;
      box-shadow: 0 24px 64px rgba(15, 23, 42, 0.3);
    }
    .modal-header {
      border-bottom: 1px solid var(--border);
      padding: 1rem 1.5rem;
    }
    .modal-title {
      font-size: 1.05rem;
      font-weight: 700;
      display: flex;
      align-items: center;
      gap: 0.6rem;
      color: #0f172a;
    }
    .modal-body {
      padding: 1.25rem 1.5rem 1.5rem;
    }
    @media (max-width: 576px) {
      .modal-body {
        padding: 1rem;
      }
      .modal-header {
        padding: 0.85rem 1rem;
      }
    }
  `,
})
export class ModalComponent {
  readonly open = input.required<boolean>();
  readonly title = input('');
  readonly icon = input('');
  readonly size = input<'sm' | 'md' | 'lg' | 'xl'>('md');
  /** Blocks closing (escape/close button) while a save is in flight. */
  readonly busy = input(false);
  readonly closed = output<void>();

  constructor() {
    effect(() => {
      if (this.open()) document.body.classList.add('modal-open');
      else document.body.classList.remove('modal-open');
    });
  }

  onEscape(): void {
    if (!this.busy()) this.closed.emit();
  }
}
