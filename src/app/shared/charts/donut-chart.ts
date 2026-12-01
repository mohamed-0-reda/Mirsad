import { afterNextRender, ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';

export interface DonutSegment {
  label: string;
  value: number;
  color: string;
}

/** SVG donut chart with a total in the middle and a legend. */
@Component({
  selector: 'app-donut-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="donut-wrap">
      <svg viewBox="0 0 120 120" class="donut" [class.drawn]="drawn()" role="img" [attr.aria-label]="caption()">
        <g transform="rotate(-90 60 60)">
          <circle cx="60" cy="60" r="46" fill="none" class="donut-track" stroke-width="16" pathLength="100" />
          @for (s of arcs(); track s.label) {
            @if (s.len > 0) {
              <circle
                cx="60"
                cy="60"
                r="46"
                fill="none"
                class="donut-arc"
                [attr.stroke]="s.color"
                stroke-width="16"
                pathLength="100"
                [style.stroke-dasharray]="drawn() ? s.len + ' ' + (100 - s.len) : '0 100'"
                [attr.stroke-dashoffset]="-s.offset"
              />
            }
          }
        </g>
        <text x="60" y="58" text-anchor="middle" class="donut-total">{{ total() }}</text>
        <text x="60" y="74" text-anchor="middle" class="donut-caption">{{ caption() }}</text>
      </svg>
      <ul class="donut-legend">
        @for (s of segments(); track s.label) {
          <li>
            <span class="dot" [style.background]="s.color"></span>
            <span class="legend-label">{{ s.label }}</span>
            <span class="legend-val">{{ s.value }}</span>
          </li>
        }
      </ul>
      @if (total() === 0) {
        <p class="donut-empty">لا توجد دفعات مسجلة بعد — أضف منتجاً لتظهر هنا</p>
      }
    </div>
  `,
  styles: `
    .donut-wrap {
      display: flex;
      align-items: center;
      gap: 1.25rem;
      flex-wrap: wrap;
    }
    .donut {
      width: 170px;
      height: 170px;
      flex-shrink: 0;
    }
    /* Draw-in: arcs grow from 0 to their length on first paint (and gently
       re-draw when the data changes). Reduced-motion users get the final
       state instantly via the global transition-duration override. */
    .donut-arc {
      transition: stroke-dasharray 0.9s ease-out;
    }
    .donut-total,
    .donut-caption {
      opacity: 0;
      transition: opacity 0.6s ease 0.25s;
    }
    .donut.drawn .donut-total,
    .donut.drawn .donut-caption {
      opacity: 1;
    }
    .donut-track {
      stroke: var(--border);
    }
    .donut-total {
      font-size: 22px;
      font-weight: 800;
      fill: var(--text);
    }
    .donut-caption {
      font-size: 9px;
      fill: var(--muted);
    }
    .donut-legend {
      list-style: none;
      margin: 0;
      padding: 0;
      flex: 1;
      min-width: 150px;
      display: flex;
      flex-direction: column;
      gap: 0.45rem;
    }
    .donut-legend li {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      font-size: 0.88rem;
    }
    .dot {
      width: 12px;
      height: 12px;
      border-radius: 3px;
      flex-shrink: 0;
    }
    .legend-label {
      color: var(--muted);
      font-weight: 600;
      flex: 1;
    }
    .legend-val {
      font-weight: 800;
      color: var(--text);
    }
    .donut-empty {
      flex-basis: 100%;
      margin: 0.25rem 0 0;
      font-size: 0.82rem;
      color: var(--muted);
      text-align: center;
    }
  `,
})
export class DonutChartComponent {
  readonly segments = input.required<DonutSegment[]>();
  readonly caption = input('');

  /** Flips true right after the first paint so the arcs draw themselves in. */
  readonly drawn = signal(false);

  constructor() {
    afterNextRender(() => {
      requestAnimationFrame(() => this.drawn.set(true));
    });
  }

  readonly total = computed(() => this.segments().reduce((t, s) => t + s.value, 0));

  readonly arcs = computed(() => {
    const total = this.total();
    let offset = 0;
    return this.segments().map((s) => {
      const len = total ? (s.value / total) * 100 : 0;
      const arc = { ...s, len, offset };
      offset += len;
      return arc;
    });
  });
}
