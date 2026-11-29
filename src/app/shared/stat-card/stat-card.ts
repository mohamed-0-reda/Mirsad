import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { Router } from '@angular/router';

@Component({
  selector: 'app-stat-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="stat-card" [class.clickable]="!!link()" (click)="go()">
      <div class="stat-icon" [class]="'tone-' + tone()">
        <i class="bi" [class]="icon()"></i>
      </div>
      <div class="stat-body">
        <div class="stat-value">{{ value() }}</div>
        <div class="stat-label">{{ label() }}</div>
        @if (hint()) {
          <div class="stat-hint">{{ hint() }}</div>
        }
      </div>
    </div>
  `,
  styles: `
    .stat-card {
      display: flex;
      align-items: center;
      gap: 1rem;
      background: var(--surface-1, #261d17);
      border-radius: 0.9rem;
      padding: 1.1rem 1.25rem;
      height: 100%;
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.18);
      border: 1px solid var(--border, #49382b);
      transition: transform 0.15s ease, box-shadow 0.15s ease;
    }
    .stat-card.clickable {
      cursor: pointer;
    }
    .stat-card.clickable:hover {
      transform: translateY(-2px);
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.28);
    }
    .stat-icon {
      width: 52px;
      height: 52px;
      border-radius: 0.9rem;
      display: grid;
      place-items: center;
      font-size: 1.5rem;
      flex-shrink: 0;
    }
    .stat-value {
      font-size: 1.5rem;
      font-weight: 800;
      line-height: 1.2;
      color: #f6ead8;
    }
    .stat-label {
      font-weight: 600;
      color: #e6d3b9;
      font-size: 0.88rem;
    }
    .stat-hint {
      font-size: 0.78rem;
      color: #b8a590;
    }
    .tone-brand { background: rgba(196,154,85,.16); color: #d5ad6a; }
    .tone-danger { background: #402321; color: #ffaaa9; }
    .tone-warning { background: #3b2d1d; color: #f2d6a3; }
    .tone-success { background: #243629; color: #c5e3c6; }
    .tone-info { background: #3a2c20; color: #e6c887; }
    .tone-muted { background: #2b211a; color: #b8a590; }
  `,
})
export class StatCardComponent {
  private readonly router = inject(Router);

  readonly label = input.required<string>();
  readonly value = input.required<string | number>();
  readonly icon = input.required<string>();
  readonly tone = input<'brand' | 'danger' | 'warning' | 'success' | 'info' | 'muted'>('brand');
  readonly hint = input('');
  readonly link = input('');

  go(): void {
    const link = this.link();
    if (link) this.router.navigateByUrl(link);
  }
}
