import * as XLSX from 'xlsx';
import type { ExportColumn } from './export.service';

export function writeExcel<T>(
  filename: string,
  rows: T[],
  columns: ExportColumn<T>[],
  sheetName: string,
): void {
  const header = columns.map((c) => c.header);
  const data = rows.map((row) => Object.fromEntries(columns.map((c) => [c.header, c.value(row)])));
  const sheet = XLSX.utils.json_to_sheet(data, { header });
  sheet['!cols'] = columns.map((c) => {
    const longest = rows.slice(0, 300).reduce((max, r) => Math.max(max, String(c.value(r)).length), 0);
    return { wch: Math.min(45, c.width ?? Math.max(header.length + 6, longest + 2)) };
  });
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, sheetName.slice(0, 31));
  // Right-to-left sheet view, matching the Arabic content.
  workbook.Workbook = { Views: [{ RTL: true }] };
  XLSX.writeFile(workbook, `${filename}.xlsx`);
}
