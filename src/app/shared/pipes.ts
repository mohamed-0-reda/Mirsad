import { Pipe, PipeTransform } from '@angular/core';
import { fmtDate, fmtDateTime, num } from '../core/util';

/** Formats a YYYY-MM-DD date in Arabic (Western digits) using local time. */
@Pipe({ name: 'day' })
export class DayPipe implements PipeTransform {
  transform(value: string | null | undefined): string {
    return fmtDate(value);
  }
}

/** Formats an ISO timestamp as Arabic date + time. */
@Pipe({ name: 'when' })
export class WhenPipe implements PipeTransform {
  transform(value: string | null | undefined): string {
    return value ? fmtDateTime(value) : '—';
  }
}

/** Latin-digit number formatting regardless of UI language. */
@Pipe({ name: 'num' })
export class NumPipe implements PipeTransform {
  transform(value: number | null | undefined, digits = 0): string {
    return num(value, digits);
  }
}
