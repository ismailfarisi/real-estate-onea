import { LIMITS } from './validation.js';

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

/** Header names seen in portal and CRM exports (letters only, lower case) and the column each fills. */
const HEADER_ALIASES: Record<string, ImportColumn> = {
  name: 'name', fullname: 'name', clientname: 'name', customername: 'name', leadname: 'name', contactname: 'name', firstname: 'name',
  phone: 'phone', mobile: 'phone', mobilenumber: 'phone', mobileno: 'phone', phonenumber: 'phone', phoneno: 'phone', contactnumber: 'phone', whatsapp: 'phone', whatsappnumber: 'phone', tel: 'phone', telephone: 'phone', number: 'phone',
  email: 'email', emailaddress: 'email', mail: 'email',
  purpose: 'purpose', type: 'purpose', intent: 'purpose', lookingto: 'purpose', lookingfor: 'purpose', category: 'purpose', enquirytype: 'purpose',
  message: 'message', notes: 'message', note: 'message', comment: 'message', comments: 'message', remarks: 'message', requirement: 'message', requirements: 'message', details: 'message',
};

/** "Buy", "sale", "Rental", "Off-plan"… to the system's purpose; anything else is left out (the lead still imports). */
export function importPurpose(v: string | undefined): 'sale' | 'rent' | 'off_plan' | undefined {
  const k = (v ?? '').toLowerCase().replace(/[^a-z]/g, '');
  if (['sale', 'sales', 'buy', 'buyer', 'buying', 'purchase', 'sell', 'seller', 'selling', 'forsale'].includes(k)) return 'sale';
  if (['rent', 'rental', 'rentals', 'renting', 'lease', 'leasing', 'tenant', 'forrent', 'let'].includes(k)) return 'rent';
  if (['offplan', 'offplans', 'newlaunch', 'project', 'projects'].includes(k)) return 'off_plan';
  return undefined;
}

const clip = (v: string, max: number) => (v.length > max ? v.slice(0, max) : v);

/**
 * Turns a pasted or uploaded lead list into import rows. With a header line (one that has a known column,
 * such as "Name", "Full name", "Mobile" or "Email") columns are matched by name in any order and unknown
 * columns are ignored; without one the order is name, phone, email, purpose.
 *
 * Every row comes out acceptable to the API, so one odd row never stops a whole file: purposes are read
 * loosely, over-long text is cut to the limits, and a row with no name is called "(no name)". Rows with
 * no usable phone or email are counted and skipped by the API.
 */
export function csvToLeadRows(text: string): Partial<Record<ImportColumn, string>>[] {
  const table = parseCsv(text);
  if (!table.length) return [];
  const keys = table[0].map((h) => h.toLowerCase().replace(/[^a-z]/g, ''));
  const hasHeader = keys.some((k) => ['name', 'phone', 'email'].includes(HEADER_ALIASES[k]));
  // Which cell fills each column: a header that is exactly the column's name wins over an alias.
  const at = new Map<ImportColumn, number>();
  if (hasHeader) {
    keys.forEach((k, i) => {
      const c = HEADER_ALIASES[k];
      if (c && (!at.has(c) || k === c)) at.set(c, i);
    });
  } else (['name', 'phone', 'email', 'purpose'] as const).forEach((c, i) => at.set(c, i));
  return (hasHeader ? table.slice(1) : table).map((cells) => {
    const raw: Partial<Record<ImportColumn, string>> = {};
    for (const [c, i] of at) if (cells[i]) raw[c] = cells[i];
    const row: Partial<Record<ImportColumn, string>> = { name: clip(raw.name || '(no name)', LIMITS.personName) };
    if (raw.phone) row.phone = clip(raw.phone, 40);
    if (raw.email) row.email = clip(raw.email, LIMITS.email);
    const purpose = importPurpose(raw.purpose);
    if (purpose) row.purpose = purpose;
    if (raw.message) row.message = clip(raw.message, LIMITS.message);
    return row;
  });
}
