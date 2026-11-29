import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { SettingsService } from '../../core/settings.service';
import { daysLabel, SEVERITY_META, severityOf } from '../../core/util';

/** Expiry pill: severity label + remaining days, coloured by the configured thresholds. */
@Component({
  selector: 'app-severity-badge',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span [class]="'sev sev-' + sev()" [title]="meta().label">
      <i class="bi" [class]="meta().icon"></i>
      {{ meta().short }} · {{ text() }}
    </span>
  `,
})
export class SeverityBadgeComponent {
  private readonly settings = inject(SettingsService);

  readonly days = input.required<number>();

  readonly sev = computed(() => severityOf(this.days(), this.settings.settings()));
  readonly meta = computed(() => SEVERITY_META[this.sev()]);
  readonly text = computed(() => daysLabel(this.days()));
}
