import { Injectable } from '@angular/core';
import { download } from './util';

export interface ExportColumn<T> {
  header: string;
  value: (row: T) => string | number;
  /** Approximate Excel column width in characters. */
  width?: number;
}

/** Branding options for Excel exports (applied by xlsx-writer). */
export interface ExcelOptions {
  /** Report title shown in the title row; defaults to the sheet name. The export date is appended automatically. */
  title?: string;
  /** Zero-based indexes of numeric columns summed in the totals row. */
  totalsColumns?: number[];
}

@Injectable({ providedIn: 'root' })
export class ExportService {
  /** UTF-8 with BOM so Excel renders Arabic correctly. */
  csv<T>(filename: string, rows: T[], columns: ExportColumn<T>[]): void {
    const esc = (v: string | number) => {
      const s = String(v ?? '');
      return /["\r\n,]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const lines = [
      columns.map((c) => esc(c.header)).join(','),
      ...rows.map((row) => columns.map((c) => esc(c.value(row))).join(',')),
    ];
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    download(blob, `${filename}.csv`);
  }

  /** xlsx-js-style is loaded lazily so it stays out of the initial bundle. */
  async excel<T>(filename: string, rows: T[], columns: ExportColumn<T>[], sheetName: string, options: ExcelOptions = {}): Promise<void> {
    const { writeExcel } = await import('./xlsx-writer');
    writeExcel(filename, rows, columns, sheetName, options);
  }
}
