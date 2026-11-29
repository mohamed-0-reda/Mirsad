import { Injectable } from '@angular/core';
import { download } from './util';

export interface ExportColumn<T> {
  header: string;
  value: (row: T) => string | number;
  /** Approximate Excel column width in characters. */
  width?: number;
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

  /** SheetJS is loaded lazily so it stays out of the initial bundle. */
  async excel<T>(filename: string, rows: T[], columns: ExportColumn<T>[], sheetName: string): Promise<void> {
    const { writeExcel } = await import('./xlsx-writer');
    writeExcel(filename, rows, columns, sheetName);
  }
}
