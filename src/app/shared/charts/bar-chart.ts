import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

export interface BarDatum {
  label: string;
  value: number;
  color?: string;
}

/** Lightweight CSS bar chart (no chart library needed). */
@Component({
  selector: 'app-bar-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (max() === 0) {
      <div class="chart-empty">لا توجد بيانات لعرضها</div>
    } @else {
      <div class="bar-chart" [style.height.px]="height()">
        @for (d of data(); track d.label) {
          <div class="bar-col">
            <div class="bar-track">
              <span class="bar-val">{{ d.value }}</span>
              <div
                class="bar"
                [style.height.%]="(d.value / max()) * 100"
                [style.background]="d.color || 'var(--brand)'"
                [title]="d.label + ': ' + d.value"
              ></div>
            </div>
            <span class="bar-label">{{ d.label }}</span>
          </div>
        }
      </div>
    }
  `,
  styles: `
    .bar-chart {
      display: flex;
      gap: 0.5rem;
      align-items: stretch;
    }
    .bar-col {
      flex: 1;
      min-width: 0;
      position: relative;
      padding-bottom: 1.5rem;
    }
    .bar-track {
      position: absolute;
      inset: 0 0 1.5rem 0;
      display: flex;
      flex-direction: column;
      justify-content: flex-end;
      align-items: center;
    }
    .bar {
      width: 60%;
      max-width: 46px;
      border-radius: 0.5rem 0.5rem 0 0;
      transition: height 0.4s ease;
      min-height: 3px;
    }
    .bar-val {
      font-size: 0.75rem;
      font-weight: 700;
      color: var(--text);
      margin-bottom: 0.15rem;
    }
    .bar-label {
      position: absolute;
      bottom: 0;
      inset-inline: 0;
      text-align: center;
      font-size: 0.75rem;
      color: var(--muted);
      white-space: nowrap;
    }
    .chart-empty {
      height: 170px;
      display: grid;
      place-items: center;
      color: var(--muted);
      border: 1px dashed var(--border);
      border-radius: 0.6rem;
      font-size: 0.9rem;
    }
  `,
})
export class BarChartComponent {
  readonly data = input.required<BarDatum[]>();
  readonly height = input(170);

  readonly max = computed(() => Math.max(0, ...this.data().map((d) => d.value)));
}
