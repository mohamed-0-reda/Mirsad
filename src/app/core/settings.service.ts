import { inject, Injectable, signal } from '@angular/core';
import { ActivityLogService } from './activity-log.service';
import { AuthService } from './auth.service';
import { DataService, DEFAULT_SETTINGS, SettingsRow } from './db.service';
import { AppSettings } from './models';

@Injectable({ providedIn: 'root' })
export class SettingsService {
  private readonly db = inject(DataService);
  private readonly auth = inject(AuthService);
  private readonly activityLog = inject(ActivityLogService);

  readonly settings = signal<AppSettings>({ ...DEFAULT_SETTINGS });

  async init(): Promise<void> {
    await this.reload();
  }

  async reload(): Promise<void> {
    const row = await this.db.settings.get('app');
    if (!row) return;
    // Replace the former demo pharmacy label while preserving any custom store name.
    if (row.pharmacyName === 'صيدلية الشفاء') {
      row.pharmacyName = 'Mirsad';
      await this.db.settings.put(row);
    }
    this.settings.set(toSettings(row));
  }

  async save(settings: AppSettings): Promise<void> {
    this.auth.assert('settings.manage');
    if (settings.criticalDays >= settings.warningDays) {
      throw new Error('عدد أيام الحالة الحرجة يجب أن يكون أقل من أيام قريب الانتهاء');
    }
    const row: SettingsRow = { id: 'app', ...settings };
    await this.db.settings.put(row);
    this.settings.set({ ...settings });
    this.activityLog.log(
      'تعديل إعدادات',
      `تنبيه ${settings.warningDays} يوم · حرج ${settings.criticalDays} يوم · العملة ${settings.currency}`,
      'settings',
      'app',
    );
  }
}

function toSettings(row: SettingsRow): AppSettings {
  return {
    pharmacyName: row.pharmacyName,
    warningDays: row.warningDays,
    criticalDays: row.criticalDays,
    currency: row.currency,
  };
}
