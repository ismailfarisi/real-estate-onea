/**
 * A small CSV reader for lead imports (RFC 4180): quoted fields may hold commas, line breaks and
 * doubled quotes ("" for "). Spreadsheet exports, with or without quotes, read the same.
 */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const src = text.replace(/^﻿/, ''); // Excel's byte-order mark
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += c;
      continue;
    }
    if (c === '"' && cell.trim() === '') {
      quoted = true;
      cell = '';
    } else if (c === ',') {
      row.push(cell.trim());
      cell = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++;
      row.push(cell.trim());
      if (row.some((v) => v !== '')) rows.push(row);
      row = [];
      cell = '';
    } else cell += c;
  }
  row.push(cell.trim());
  if (row.some((v) => v !== '')) rows.push(row);
  return rows;
}

const IMPORT_COLUMNS = ['name', 'phone', 'email', 'purpose', 'message'] as const;
type ImportColumn = (typeof IMPORT_COLUMNS)[number];

/**
 * Turns a pasted or uploaded lead list into import rows. With a header line (one that has a "name"
 * column) columns are matched by name in any order, and unknown columns are ignored; without one the
 * order is name, phone, email, purpose.
 */
export function csvToLeadRows(text: string): Partial<Record<ImportColumn, string>>[] {
  const table = parseCsv(text);
  if (!table.length) return [];
  const head = table[0].map((h) => h.toLowerCase().replace(/[^a-z]/g, ''));
  const hasHeader = head.includes('name');
  const cols = hasHeader ? head : ['name', 'phone', 'email', 'purpose'];
  return (hasHeader ? table.slice(1) : table).map((cells) => {
    const row: Partial<Record<ImportColumn, string>> = {};
    cols.forEach((c, i) => {
      if (cells[i] && (IMPORT_COLUMNS as readonly string[]).includes(c)) row[c as ImportColumn] = cells[i];
    });
    return row;
  });
}
