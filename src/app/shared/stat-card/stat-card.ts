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
      background: #fff;
      border-radius: 0.9rem;
      padding: 1.1rem 1.25rem;
      height: 100%;
      box-shadow: 0 1px 3px rgba(15, 23, 42, 0.06);
      border: 1px solid #eef1f5;
      transition: transform 0.15s ease, box-shadow 0.15s ease;
    }
    .stat-card.clickable {
      cursor: pointer;
    }
    .stat-card.clickable:hover {
      transform: translateY(-2px);
      box-shadow: 0 8px 24px rgba(15, 23, 42, 0.1);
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
      color: #0f172a;
    }
    .stat-label {
      font-weight: 600;
      color: #475569;
      font-size: 0.88rem;
    }
    .stat-hint {
      font-size: 0.78rem;
      color: #94a3b8;
    }
    .tone-brand { background: #e3f6ee; color: #0e9f6e; }
    .tone-danger { background: #fde8ea; color: #dc3545; }
    .tone-warning { background: #fff1de; color: #ea8a1a; }
    .tone-success { background: #e3f5ec; color: #198754; }
    .tone-info { background: #e3edfd; color: #2563eb; }
    .tone-muted { background: #eceff3; color: #64748b; }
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
