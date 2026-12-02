import { inject, Injectable } from '@angular/core';
import { AuthService } from './auth.service';
import { ActivityLog } from './models';
import { supabase } from './supabase';

export interface ActivityLogFilter {
  /** Exact username (from the users that have log rows). */
  username?: string;
  /** Exact action label, e.g. 'إضافة منتج'. */
  action?: string;
  /** Inclusive start, YYYY-MM-DD. */
  from?: string;
  /** Inclusive end, YYYY-MM-DD. */
  to?: string;
}

/** Every action label the app writes to the log — the filter options on the page. */
export const ACTIVITY_ACTIONS: ReadonlyArray<string> = [
  'إضافة منتج',
  'تعديل منتج',
  'حذف منتج',
  'إضافة دفعة',
  'إضافة شركة',
  'تعديل شركة',
  'حذف شركة',
  'تسجيل هالك',
  'تسجيل مرتجع',
  'تأكيد مرتجع',
  'إلغاء مرتجع',
  'مراجعة كميات',
  'إضافة مستخدم',
  'تعديل مستخدم',
  'حذف مستخدم',
  'تعديل إعدادات',
];

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function toActivityLog(row: Record<string, unknown>): ActivityLog {
  return {
    id: (row['id'] as string) ?? '',
    userId: (row['user_id'] as string | null) ?? null,
    username: (row['username'] as string) ?? '—',
    action: (row['action'] as string) ?? '',
    entityType: (row['entity_type'] as string | null) ?? null,
    entityId: (row['entity_id'] as string | null) ?? null,
    details: (row['details'] as string) ?? '',
    createdAt: (row['created_at'] as string) ?? '',
  };
}

/**
 * Durable admin audit log (table `activity_log`).
 * Unlike the lightweight `activity` feed on the dashboard, this is the full,
 * filterable history shown on the admin-only /activity-log page.
 */
@Injectable({ providedIn: 'root' })
export class ActivityLogService {
  private readonly auth = inject(AuthService);

  /** Best-effort audit write: never blocks or fails the action it records. */
  log(action: string, details: string, entityType?: string, entityId?: string): void {
    const user = this.auth.currentUser();
    const userId = user?.id && UUID_RE.test(user.id) ? user.id : null;
    void supabase
      .from('activity_log')
      .insert({
        user_id: userId,
        username: user?.name ?? '—',
        action,
        entity_type: entityType ?? null,
        entity_id: entityId ?? null,
        details,
      })
      .then(
        ({ error }) => {
          if (error) console.error('Failed to write activity log', error);
        },
        (err) => console.error('Failed to write activity log', err),
      );
  }

  /** Newest first, with optional user / action / date-range filters. */
  async getLogs(filter: ActivityLogFilter = {}, limit = 200): Promise<ActivityLog[]> {
    let query = supabase
      .from('activity_log')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(limit);
    if (filter.username) query = query.eq('username', filter.username);
    if (filter.action) query = query.eq('action', filter.action);
    if (filter.from) query = query.gte('created_at', `${filter.from}T00:00:00.000Z`);
    if (filter.to) query = query.lte('created_at', `${filter.to}T23:59:59.999Z`);
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    return ((data ?? []) as Record<string, unknown>[]).map(toActivityLog);
  }

  /** Distinct usernames that have log rows — fills the user filter. */
  async users(): Promise<string[]> {
    const { data, error } = await supabase.from('activity_log').select('username');
    if (error) throw new Error(error.message);
    const names = new Set(
      ((data ?? []) as { username: string | null }[])
        .map((r) => r.username)
        .filter((n): n is string => !!n),
    );
    return [...names].sort((a, b) => a.localeCompare(b, 'ar'));
  }
}
