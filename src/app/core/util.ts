import { AppSettings, Severity } from './models';

// ---------- ids & time ----------
export function uid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function nowIso(): string {
  return new Date().toISOString();
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Formats a Date as a local YYYY-MM-DD string (the date-only format stored in the DB). */
export function formatDate(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function todayStr(): string {
  return formatDate(new Date());
}

/** Parses YYYY-MM-DD as local midnight (avoids the UTC shift of `new Date(str)`). */
export function toDate(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function addDaysStr(dateStr: string, days: number): string {
  const d = toDate(dateStr);
  d.setDate(d.getDate() + days);
  return formatDate(d);
}

/** Whole days from today until the given date (negative when already expired). */
export function daysUntil(dateStr: string): number {
  const now = new Date();
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const [y, m, d] = dateStr.split('-').map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - today) / 86_400_000);
}

/** First day of the current month as YYYY-MM-DD. */
export function monthStartStr(date = new Date()): string {
  return formatDate(new Date(date.getFullYear(), date.getMonth(), 1));
}

// ---------- formatting ----------
const DATE_LOCALE = 'ar-EG-u-nu-latn';

export function fmtDate(dateStr: string | null | undefined): string {
  if (!dateStr) return '—';
  return toDate(dateStr).toLocaleDateString(DATE_LOCALE, { day: 'numeric', month: 'long', year: 'numeric' });
}

export function fmtMonth(dateStr: string): string {
  return toDate(dateStr).toLocaleDateString(DATE_LOCALE, { month: 'long', year: 'numeric' });
}

export function fmtDateTime(iso: string): string {
  return new Date(iso).toLocaleString(DATE_LOCALE, { dateStyle: 'medium', timeStyle: 'short' });
}

export function fmtMonthLabel(date: Date): string {
  return date.toLocaleDateString('ar-EG', { month: 'short' });
}

export function num(n: number | null | undefined, digits = 0): string {
  return (n ?? 0).toLocaleString('en-US', { maximumFractionDigits: digits });
}

/** Arabic-friendly search normalisation: strips diacritics and unifies letter variants. */
export function normalizeAr(value: string): string {
  return value
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0670]/g, '')
    .replace(/[إأآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ')
    .trim();
}

// ---------- expiry severity ----------
export function severityOf(days: number, settings: AppSettings): Severity {
  if (days < 0) return 'expired';
  if (days <= settings.criticalDays) return 'critical';
  if (days <= settings.warningDays) return 'warning';
  return 'ok';
}

// Severity colours: gold/coffee/vanilla only (no red/green/blue).
// Expired is dark roast coffee brown, critical amber, warning gold, ok light tan.
export const SEVERITY_META: Record<Severity, { label: string; short: string; color: string; icon: string }> = {
  expired: { label: 'منتهي الصلاحية', short: 'منتهي', color: '#6b4423', icon: 'bi-x-octagon-fill' },
  critical: { label: 'حرج — ينتهي قريباً', short: 'حرج', color: '#e0a458', icon: 'bi-exclamation-octagon-fill' },
  warning: { label: 'قريب الانتهاء', short: 'قريب', color: '#c49a55', icon: 'bi-exclamation-triangle-fill' },
  ok: { label: 'سليم', short: 'سليم', color: '#d6bd98', icon: 'bi-check-circle-fill' },
};

function arDays(n: number): string {
  if (n === 1) return 'يوم واحد';
  if (n === 2) return 'يومان';
  if (n >= 3 && n <= 10) return `${n} أيام`;
  return `${n} يوماً`;
}

export function daysLabel(days: number): string {
  if (days < 0) return `منذ ${arDays(-days)}`;
  if (days === 0) return 'ينتهي اليوم';
  return `باقي ${arDays(days)}`;
}

// ---------- collections ----------
export function paginate<T>(items: T[], page: number, size: number): T[] {
  const start = (Math.max(1, page) - 1) * size;
  return items.slice(start, start + size);
}

export function sum(values: number[]): number {
  return values.reduce((total, v) => total + v, 0);
}

/** Human-readable message for a caught error (service errors are thrown as Error with Arabic text). */
export function errorMessage(err: unknown, fallback = 'حدث خطأ غير متوقع'): string {
  return err instanceof Error && err.message ? err.message : fallback;
}

// ---------- files ----------
export function download(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
