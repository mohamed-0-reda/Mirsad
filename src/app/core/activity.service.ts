import { inject, Injectable, signal } from '@angular/core';
import { AuthService } from './auth.service';
import { DataService } from './db.service';
import { Activity } from './models';
import { nowIso, uid } from './util';

const MAX_ACTIVITY = 500;

/** Audit trail of who did what. Shown on the dashboard and used to trace stock movements. */
@Injectable({ providedIn: 'root' })
export class ActivityService {
  private readonly db = inject(DataService);
  private readonly auth = inject(AuthService);

  readonly activity = signal<Activity[]>([]);

  async init(): Promise<void> {
    await this.reload();
  }

  async reload(): Promise<void> {
    const items = await this.db.activity.orderBy('time').reverse().toArray();
    this.activity.set(items.slice(0, MAX_ACTIVITY));
  }

  log(action: string, details: string): void {
    const user = this.auth.currentUser();
    const item: Activity = {
      id: uid(),
      time: nowIso(),
      userId: user?.id ?? '',
      userName: user?.name ?? '—',
      action,
      details,
    };
    this.activity.update((list) => [item, ...list].slice(0, MAX_ACTIVITY));
    this.db.activity.put(item).catch((err) => console.error('Failed to persist activity', err));
  }
}
