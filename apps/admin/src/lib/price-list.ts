import 'server-only';
import { parseCsv, readPriceList } from '@re/shared';
import readXlsxFile from 'read-excel-file/node';

const text = (v: unknown): string => (v === null || v === undefined ? '' : v instanceof Date ? v.toISOString().slice(0, 10) : String(v));

/** An uploaded price list as rows of cells: an Excel file or CSV. Throws a sentence to show when it can't be used. */
export async function tableFrom(file: File, sheet?: string): Promise<string[][]> {
  if (file.size > 8 * 1024 * 1024) throw new Error('That file is over 8 MB. Remove pictures from it or save it as CSV.');
  const bytes = Buffer.from(await file.arrayBuffer());
  // Every .xlsx is a zip, whatever its name says.
  if (bytes.subarray(0, 2).toString('latin1') !== 'PK') {
    if (bytes.subarray(0, 4).toString('latin1') === '%PDF') throw new Error('A PDF can’t be read safely: columns get mixed up. Ask the developer for the Excel file, or type it into a sheet.');
    if (bytes.subarray(0, 4).toString('hex') === 'd0cf11e0') throw new Error('That is an old Excel file (.xls) or has a password. Save it as .xlsx or CSV without one.');
    return parseCsv(bytes.toString('utf8'));
  }
  let sheets: { sheet: string; data: unknown[][] }[];
  try {
    sheets = await readXlsxFile(bytes);
  } catch {
    throw new Error('That Excel file can’t be opened. Save it again as .xlsx or CSV.');
  }
  const all = sheets.map((s) => ({ name: s.sheet, table: s.data.map((r) => r.map(text)) }));
  if (sheet) {
    const one = all.find((s) => s.name.trim().toLowerCase() === sheet.trim().toLowerCase());
    if (!one) throw new Error(`There is no sheet called “${sheet}”. This file has: ${all.map((s) => s.name).join(', ')}.`);
    return one.table;
  }
  const useful = all.filter((s) => readPriceList(s.table).rows.length);
  // Taking one tower's sheet for the whole list would take the others off the market.
  if (useful.length > 1) throw new Error(`This file has units on ${useful.length} sheets (${useful.map((s) => s.name).join(', ')}). Write the name of the one to read.`);
  return (useful[0] ?? all[0])?.table ?? [];
}
