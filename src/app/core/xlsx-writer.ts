import * as XLSX from 'xlsx-js-style';
import type { ExcelOptions, ExportColumn } from './export.service';
import { todayStr } from './util';

/**
 * Mirsad brand palette for Excel exports (new colourful identity — mirrors src/theme-palette.css).
 * Colours are ARGB hex (FF alpha), as xlsx-js-style expects.
 */
const ORANGE = 'FFF97316';
const BLUE = 'FF2563EB';
const NAVY = 'FF0F172A';
const WHITE = 'FFFFFFFF';
const BAND = 'FFF1F5F9';
const BORDER = 'FFCBD5E1';

const FOOTER_TEXT = 'إنشاء الموقع بواسطة Eng || Mohamed Reda';

function thinBorder(color: string) {
  return {
    top: { style: 'thin', color: { rgb: color } },
    bottom: { style: 'thin', color: { rgb: color } },
    left: { style: 'thin', color: { rgb: color } },
    right: { style: 'thin', color: { rgb: color } },
  };
}

export function writeExcel<T>(
  filename: string,
  rows: T[],
  columns: ExportColumn<T>[],
  sheetName: string,
  options: ExcelOptions = {},
): void {
  const colCount = columns.length;
  const title = `${options.title ?? sheetName} — ${todayStr()}`;
  const header = columns.map((c) => c.header);
  const body = rows.map((row) => columns.map((c) => c.value(row)));
  const totalsColumns = options.totalsColumns ?? [];
  // Totals are rounded to 2 decimals so money totals never carry float noise
  // (e.g. 2916.42, not 2916.4199999999996); integer totals are unaffected.
  const totals = totalsColumns.map((idx) =>
    Math.round(body.reduce((sum, r) => sum + (typeof r[idx] === 'number' ? r[idx] : 0), 0) * 100) / 100,
  );
  const hasTotals = totalsColumns.length > 0;

  const aoa: (string | number)[][] = [
    [title, ...Array<string>(colCount - 1).fill('')],
    header,
    ...body,
  ];
  if (hasTotals) {
    const totalsRow: (string | number)[] = Array<string | number>(colCount).fill('');
    totalsRow[0] = 'الإجمالي';
    totalsColumns.forEach((idx, i) => {
      totalsRow[idx] = totals[i];
    });
    aoa.push(totalsRow);
  }
  aoa.push([FOOTER_TEXT, ...Array<string>(colCount - 1).fill('')]);

  const sheet = XLSX.utils.aoa_to_sheet(aoa);
  sheet['!cols'] = columns.map((c) => {
    const longest = rows
      .slice(0, 300)
      .reduce((max, r) => Math.max(max, String(c.value(r)).length), 0);
    return { wch: Math.min(45, c.width ?? Math.max(header.length + 6, longest + 2)) };
  });
  const lastRow = aoa.length - 1;
  sheet['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: colCount - 1 } },
    { s: { r: lastRow, c: 0 }, e: { r: lastRow, c: colCount - 1 } },
  ];
  // Freeze the title + header rows so they stay visible while scrolling.
  sheet['!freeze'] = { xSplit: 0, ySplit: 2, topLeftCell: 'A3', activePane: 'bottomLeft', state: 'frozen' };
  sheet['!rows'] = aoa.map((_, r) => ({ hpt: r === 0 ? 30 : r === 1 ? 22 : 18 }));

  // Apply the brand styling row by row.
  const range = XLSX.utils.decode_range(sheet['!ref'] as string);
  for (let r = 0; r <= range.e.r; r++) {
    for (let c = 0; c <= range.e.c; c++) {
      const cell = sheet[XLSX.utils.encode_cell({ r, c })] as { s?: unknown } | undefined;
      if (!cell) continue;
      if (r === 0) {
        // Title row: orange on navy.
        cell.s = {
          fill: { patternType: 'solid', fgColor: { rgb: NAVY } },
          font: { bold: true, sz: 16, color: { rgb: ORANGE } },
          alignment: { horizontal: 'center', vertical: 'center' },
        };
      } else if (r === 1) {
        // Header row: white on navy, blue borders.
        cell.s = {
          fill: { patternType: 'solid', fgColor: { rgb: NAVY } },
          font: { bold: true, sz: 12, color: { rgb: WHITE } },
          alignment: { horizontal: 'center', vertical: 'center' },
          border: thinBorder(BLUE),
        };
      } else if (r === lastRow) {
        // Footer credit line.
        cell.s = {
          font: { italic: true, sz: 11, color: { rgb: ORANGE } },
          alignment: { horizontal: 'center', vertical: 'center' },
        };
      } else if (hasTotals && r === lastRow - 1) {
        // Totals row: white on orange, blue borders.
        cell.s = {
          fill: { patternType: 'solid', fgColor: { rgb: ORANGE } },
          font: { bold: true, sz: 12, color: { rgb: WHITE } },
          alignment: { horizontal: 'center', vertical: 'center' },
          border: thinBorder(BLUE),
        };
      } else {
        // Data rows: alternating white / light-slate banding.
        const banded = (r - 2) % 2 === 1;
        cell.s = {
          fill: { patternType: 'solid', fgColor: { rgb: banded ? BAND : WHITE } },
          font: { sz: 11, color: { rgb: NAVY } },
          alignment: { horizontal: 'center', vertical: 'center' },
          border: thinBorder(BORDER),
        };
      }
    }
  }

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, sheetName.slice(0, 31));
  // Right-to-left sheet view, matching the Arabic content.
  workbook.Workbook = { Views: [{ RTL: true }] };
  XLSX.writeFile(workbook, `${filename}.xlsx`);
}
