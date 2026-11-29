import { ChangeDetectionStrategy, Component, input } from '@angular/core';

@Component({
  selector: 'app-empty-state',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="empty-state">
      <div class="empty-icon">
        <i class="bi" [class]="icon()"></i>
      </div>
      <h5>{{ title() }}</h5>
      @if (message()) {
        <p>{{ message() }}</p>
      }
      <div class="d-flex justify-content-center flex-wrap gap-2 mt-3">
        <ng-content />
      </div>
    </div>
  `,
})
export class EmptyStateComponent {
  readonly icon = input('bi-inbox');
  readonly title = input.required<string>();
  readonly message = input('');
}
