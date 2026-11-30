import { ChangeDetectionStrategy, Component, DestroyRef, effect, inject, input, signal } from '@angular/core';
import { Router } from '@angular/router';
import { num } from '../../core/util';

const COUNTUP_MS = 750;
const FLASH_MS = 650;

/** Parses a stat value (number, or pipe-formatted string like "1,356" / "58,612.90"). */
function parseValue(raw: string | number): { target: number; decimals: number } | null {
  if (typeof raw === 'number') return Number.isFinite(raw) ? { target: raw, decimals: 0 } : null;
  const cleaned = String(raw ?? '').replace(/[,\s]/g, '');
  if (cleaned === '') return null;
  const target = Number(cleaned);
  if (!Number.isFinite(target)) return null;
  const decimals = cleaned.includes('.') ? cleaned.split('.')[1].length : 0;
  return { target, decimals };
}

@Component({
  selector: 'app-stat-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="stat-card" [class.clickable]="!!link()" [class.flash]="flash()" (click)="go()">
      <div class="stat-icon" [class]="'tone-' + tone()">
        <i class="bi" [class]="icon()"></i>
      </div>
      <div class="stat-body">
        <div class="stat-value">{{ displayValue() }}</div>
        <div class="stat-label">{{ label() }}</div>
        @if (hint()) {
          <div class="stat-hint">{{ hint() }}</div>
        }
      </div>
    </div>
  `,
  styles: `
    /* The host must fill its grid column: otherwise the inner card's
       height: 100% resolves to auto and stat cards in a row end up uneven
       (e.g. Suppliers: the card with a hint line grows taller and leaves a
       gap in the next row). */
    :host {
      display: block;
      height: 100%;
    }
    .stat-card {
      display: flex;
      align-items: center;
      gap: 1rem;
      background: linear-gradient(150deg, #3d2d1e 0%, #281d14 100%);
      border-radius: 1.25rem;
      padding: 1.15rem 1.35rem;
      height: 100%;
      box-shadow: 0 2px 6px rgba(0, 0, 0, 0.35), 0 16px 38px rgba(0, 0, 0, 0.38), 0 32px 70px rgba(0, 0, 0, 0.26), 0 0 40px rgba(196, 154, 85, 0.06), inset 0 1px 0 rgba(255, 235, 200, 0.09);
      border: 1px solid rgba(196, 154, 85, 0.45);
      transition: transform 0.18s ease, box-shadow 0.18s ease;
    }
    .stat-card.clickable {
      cursor: pointer;
    }
    .stat-card.clickable:hover {
      transform: translateY(-5px);
      box-shadow: 0 3px 8px rgba(0, 0, 0, 0.35), 0 22px 50px rgba(0, 0, 0, 0.42), 0 40px 84px rgba(0, 0, 0, 0.28), 0 0 48px rgba(196, 154, 85, 0.08), inset 0 1px 0 rgba(255, 235, 200, 0.09);
    }
    .stat-icon {
      width: 54px;
      height: 54px;
      border-radius: 1rem;
      display: grid;
      place-items: center;
      font-size: 1.5rem;
      flex-shrink: 0;
      box-shadow: inset 0 0 0 1px rgba(196, 154, 85, 0.35);
    }
    .stat-value {
      font-size: 1.75rem;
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
    .tone-danger { background: #33241a; color: #e0a458; }
    .tone-warning { background: #3b2d1d; color: #f2d6a3; }
    .tone-success { background: #2e2118; color: #f1e4d1; }
    .tone-info { background: #3a2c20; color: #e6c887; }
    .tone-muted { background: #2b211a; color: #b8a590; }
    /* Subtle gold flash when a value changes on auto-refresh. */
    @keyframes stat-flash {
      0% { box-shadow: 0 2px 6px rgba(0, 0, 0, 0.35), 0 16px 38px rgba(0, 0, 0, 0.38), 0 0 0 0 rgba(196, 154, 85, 0); }
      35% { box-shadow: 0 2px 6px rgba(0, 0, 0, 0.35), 0 16px 38px rgba(0, 0, 0, 0.38), 0 0 0 4px rgba(196, 154, 85, 0.45); }
      100% { box-shadow: 0 2px 6px rgba(0, 0, 0, 0.35), 0 16px 38px rgba(0, 0, 0, 0.38), 0 0 0 0 rgba(196, 154, 85, 0); }
    }
    .stat-card.flash { animation: stat-flash 0.65s ease-out; }
  `,
})
export class StatCardComponent {
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  readonly label = input.required<string>();
  readonly value = input.required<string | number>();
  readonly icon = input.required<string>();
  readonly tone = input<'brand' | 'danger' | 'warning' | 'success' | 'info' | 'muted'>('brand');
  readonly hint = input('');
  readonly link = input('');

  /** Animated display value: counts up from 0 on first load only. */
  readonly displayValue = signal('');
  readonly flash = signal(false);
  private animated = false;
  private prevTarget: number | null = null;
  private raf = 0;
  private flashTimer: number | undefined;

  constructor() {
    this.destroyRef.onDestroy(() => {
      cancelAnimationFrame(this.raf);
      window.clearTimeout(this.flashTimer);
    });
    effect(() => {
      const parsed = parseValue(this.value());
      if (!parsed) {
        this.displayValue.set(String(this.value() ?? ''));
        return;
      }
      const { target, decimals } = parsed;
      if (!this.animated) {
        // A 0 target on first paint means "not loaded yet" — show 0 and wait
        // for the real value instead of burning the one count-up on it.
        if (target === 0) {
          this.displayValue.set(num(0, decimals));
          return;
        }
        this.animated = true;
        this.prevTarget = target;
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
          this.displayValue.set(num(target, decimals));
          return;
        }
        this.animateTo(target, decimals);
        return;
      }
      // Later changes (e.g. auto-refresh): set instantly, flash on change.
      this.displayValue.set(num(target, decimals));
      if (this.prevTarget !== null && target !== this.prevTarget) {
        this.flash.set(true);
        window.clearTimeout(this.flashTimer);
        this.flashTimer = window.setTimeout(() => this.flash.set(false), FLASH_MS);
      }
      this.prevTarget = target;
    });
  }

  private animateTo(target: number, decimals: number): void {
    cancelAnimationFrame(this.raf);
    const start = performance.now();
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / COUNTUP_MS);
      const eased = 1 - Math.pow(1 - p, 3);
      this.displayValue.set(num(Math.round(target * eased * 100) / 100, decimals));
      if (p < 1) this.raf = requestAnimationFrame(tick);
      else this.displayValue.set(num(target, decimals));
    };
    this.raf = requestAnimationFrame(tick);
  }

  go(): void {
    if (this.link()) this.router.navigateByUrl(this.link());
  }
}
