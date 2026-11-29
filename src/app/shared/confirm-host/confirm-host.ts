import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ModalComponent } from '../modal/modal';
import { DialogService } from './dialog.service';

@Component({
  selector: 'app-confirm-host',
  imports: [ModalComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (dialog.current(); as c) {
      <app-modal
        [open]="true"
        [title]="c.title"
        [icon]="c.danger ? 'bi-exclamation-triangle' : 'bi-question-circle'"
        size="sm"
        (closed)="dialog.resolve(false)"
      >
        <p class="confirm-message">{{ c.message }}</p>
        <div class="d-flex justify-content-end gap-2 mt-4">
          <button type="button" class="btn btn-light" (click)="dialog.resolve(false)">إلغاء</button>
          <button
            type="button"
            class="btn"
            [class.btn-danger]="c.danger"
            [class.btn-primary]="!c.danger"
            (click)="dialog.resolve(true)"
          >
            {{ c.confirmLabel || 'تأكيد' }}
          </button>
        </div>
      </app-modal>
    }
  `,
  styles: `
    .confirm-message {
      color: #334155;
      line-height: 1.7;
      margin: 0;
    }
  `,
})
export class ConfirmHost {
  protected readonly dialog = inject(DialogService);
}
