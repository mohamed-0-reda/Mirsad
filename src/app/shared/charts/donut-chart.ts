import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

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
      <svg viewBox="0 0 120 120" class="donut" role="img" [attr.aria-label]="caption()">
        <g transform="rotate(-90 60 60)">
          <circle cx="60" cy="60" r="46" fill="none" stroke="#3a2c21" stroke-width="16" pathLength="100" />
          @for (s of arcs(); track s.label) {
            @if (s.len > 0) {
              <circle
                cx="60"
                cy="60"
                r="46"
                fill="none"
                [attr.stroke]="s.color"
                stroke-width="16"
                pathLength="100"
                [attr.stroke-dasharray]="s.len + ' ' + (100 - s.len)"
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
    .donut-total {
      font-size: 22px;
      font-weight: 800;
      fill: #f6ead8;
    }
    .donut-caption {
      font-size: 9px;
      fill: #b8a590;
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
      color: #e6d3b9;
      font-weight: 600;
      flex: 1;
    }
    .legend-val {
      font-weight: 800;
      color: #f6ead8;
    }
    .donut-empty {
      flex-basis: 100%;
      margin: 0.25rem 0 0;
      font-size: 0.82rem;
      color: #b8a590;
      text-align: center;
    }
  `,
})
export class DonutChartComponent {
  readonly segments = input.required<DonutSegment[]>();
  readonly caption = input('');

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
