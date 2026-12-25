import { PROPERTY_TYPES, type PropertyType } from './enums.js';
import { LIMITS } from './validation.js';

/**
 * Developer price lists and feeds: reading a table of units, working out what changed against the
 * units on record, and spotting duplicate and out-of-date listings. No database here.
 */
export const UNIT_STATES = ['available', 'reserved', 'sold', 'off_market'] as const;
export type UnitState = (typeof UNIT_STATES)[number];
export const BATCH_STATES = ['waiting', 'applied', 'rejected', 'replaced', 'expired', 'unchanged'] as const;
export type BatchState = (typeof BATCH_STATES)[number];
export const CHANGE_KINDS = ['new', 'price', 'state', 'details', 'missing'] as const;
export type ChangeKind = (typeof CHANGE_KINDS)[number];
/** The most rows one price list can have. */
export const MAX_UNIT_ROWS = 5000;

export interface UnitRow {
  code: string;
  building?: string;
  type?: PropertyType;
  bedrooms?: number;
  sizeSqft?: number;
  price?: number;
  floor?: string;
  view?: string;
  state: UnitState;
}
export interface RowProblem { row: number; text: string }
export interface PriceList { rows: UnitRow[]; problems: RowProblem[]; columns: Record<string, string> }

type Column = 'code' | 'building' | 'type' | 'bedrooms' | 'size' | 'price' | 'state' | 'floor' | 'view';

/** Header words seen in UAE price lists (letters only, lower case), best name first. */
const HEADERS: Record<Column, string[]> = {
  code: ['unitno', 'unitnumber', 'unitcode', 'unitid', 'unitref', 'unitname', 'unit', 'apartmentno', 'aptno', 'villano', 'plotno', 'propertyno'],
  building: ['building', 'tower', 'buildingname', 'towername', 'block', 'cluster', 'phase'],
  type: ['propertytype', 'unittype', 'type', 'category', 'layout'],
  bedrooms: ['bedrooms', 'noofbedrooms', 'bedroom', 'beds', 'bed', 'br', 'bhk', 'bedroomtype'],
  size: ['totalarea', 'totalareasqft', 'totalsqft', 'saleablearea', 'saleableareasqft', 'sellablearea', 'sellableareasqft', 'sizesqft', 'areasqft', 'size', 'area', 'sqft', 'bua', 'builtuparea', 'builtupareasqft', 'totalareasqm', 'areasqm', 'sizesqm', 'sqm'],
  price: ['sellingprice', 'sellingpriceaed', 'netprice', 'netpriceaed', 'offerprice', 'currentprice', 'priceaed', 'price', 'unitprice', 'totalprice', 'totalpriceaed', 'listprice', 'listpriceaed', 'aed', 'originalprice'],
  state: ['availability', 'status', 'unitstatus', 'salesstatus', 'state', 'available'],
  floor: ['floor', 'floorno', 'level', 'floornumber'],
  view: ['view', 'unitview', 'viewtype', 'orientation', 'facing'],
};

const letters = (v: string) => v.toLowerCase().replace(/\([^)]*\)/g, (m) => m.slice(1, -1)).replace(/[^a-z]/g, '');

function columnsOf(cells: string[]): Map<Column, number> {
  const keys = cells.map(letters);
  const at = new Map<Column, number>();
  for (const [col, names] of Object.entries(HEADERS) as [Column, string[]][]) {
    for (const n of names) {
      const i = keys.indexOf(n);
      if (i >= 0 && ![...at.values()].includes(i)) {
        at.set(col, i);
        break;
      }
    }
  }
  return at;
}

/** "AED 1,250,000.00", "1.25M" or "850k" to a number. Anything unclear is null, never a guess. */
export function readAmount(v: string | undefined): number | null {
  const s = (v ?? '').replace(/aed|dhs?\.?|درهم/gi, '').replace(/[\s\u00a0]/g, '');
  const m = /^(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?(k|m|mn|million)?$/i.exec(s);
  if (!m) return null;
  const unit = m[3]?.toLowerCase();
  const n = Number(m[1].replace(/,/g, '') + (m[2] ?? '')) * (unit === 'k' ? 1_000 : unit ? 1_000_000 : 1);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null;
}

/** "Studio", "2", "2 BR", "3 Bed + Maid" to a bedroom count. */
export function readBedrooms(v: string | undefined): number | null {
  const s = (v ?? '').toLowerCase();
  if (/studio|^\s*st\s*$/.test(s)) return 0;
  const m = /^\s*(\d{1,2})(?:\.0+)?\s*(?:$|[-\s]*(?:b\b|br|bed|bhk|\+))/.exec(s);
  const n = m ? Number(m[1]) : NaN;
  return n >= 0 && n <= LIMITS.rooms ? n : null;
}

const STATE_WORDS: Record<string, UnitState> = {
  available: 'available', yes: 'available', open: 'available', forsale: 'available', released: 'available', unsold: 'available', instock: 'available',
  reserved: 'reserved', booked: 'reserved', hold: 'reserved', onhold: 'reserved', blocked: 'reserved', underoffer: 'reserved', reservation: 'reserved',
  sold: 'sold', soldout: 'sold', closed: 'sold', no: 'sold', spasigned: 'sold', registered: 'sold',
  withdrawn: 'off_market', notreleased: 'off_market', unreleased: 'off_market', offmarket: 'off_market', notforsale: 'off_market', cancelled: 'off_market',
};

const TYPE_WORDS: [RegExp, PropertyType][] = [
  [/penthouse/, 'penthouse'], [/duplex/, 'duplex'], [/town\s*house/, 'townhouse'], [/villa|mansion/, 'villa'], [/plot|land/, 'land'],
  [/office/, 'office'], [/retail|shop/, 'retail'], [/warehouse/, 'warehouse'], [/apartment|flat|studio|\bapt\b|simplex/, 'apartment'],
];

const clip = (v: string, max: number) => v.replace(/\s+/g, ' ').trim().slice(0, max);
/** One spelling per unit, so "a-101" and "A 101" are the same unit. */
export const unitKey = (code: string, building?: string | null) => `${(building ?? '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')}/${code.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')}`;

/**
 * Reads a developer's price list. The header can sit under a title or a logo row; columns can be in any
 * order and unknown ones are ignored. A row that can't be read safely (no price on an available unit, a
 * status word we don't know, the same unit twice with different details) is reported and left out, so
 * a wrong figure never gets in by guessing.
 */
export function readPriceList(table: string[][], defaults: { type?: PropertyType } = {}): PriceList {
  let head = -1;
  let at = new Map<Column, number>();
  for (let i = 0; i < Math.min(table.length, 25); i++) {
    const c = columnsOf(table[i]);
    if (c.has('code') && (c.has('price') || c.has('state')) && c.size > at.size) {
      head = i;
      at = c;
    }
  }
  if (head < 0) return { rows: [], problems: [{ row: 0, text: 'No header row found. The list needs a column for the unit number and one for the price or the status.' }], columns: {} };
  const names = table[head];
  const sizeHeader = at.has('size') ? names[at.get('size')!].toLowerCase() : '';
  const metric = /sq\.?\s*m|m2|m²|sqm/.test(sizeHeader) && !/ft|feet/.test(sizeHeader);
  const problems: RowProblem[] = [];
  const seen = new Map<string, { row: number; unit: UnitRow | null }>();
  for (let i = head + 1; i < table.length; i++) {
    const cells = table[i];
    const get = (c: Column) => (at.has(c) ? (cells[at.get(c)!] ?? '').trim() : '');
    const row = i + 1;
    const code = clip(get('code'), 40);
    // Blank lines, totals and notes under the table have no unit number or nothing beside it.
    if (!code || cells.filter((v) => (v ?? '').trim()).length < 2) continue;
    if (/^(sub\s*)?total/i.test(code) || columnsOf(cells).has('code')) continue;
    if (!/\d/.test(code) && !get('price')) continue;
    const priceText = get('price');
    const price = readAmount(priceText);
    let state: UnitState | undefined = 'available';
    if (at.has('state')) state = STATE_WORDS[letters(get('state'))];
    // Some lists write "SOLD" in the price column.
    const inPrice = STATE_WORDS[letters(priceText)];
    if (price === null && inPrice) state = inPrice;
    if (!state) {
      problems.push({ row, text: get('state') ? `Unit ${code}: the status "${clip(get('state'), 40)}" isn't one we know` : `Unit ${code}: no status` });
      continue;
    }
    if (price === null && state === 'available') {
      problems.push({ row, text: priceText ? `Unit ${code}: the price "${clip(priceText, 40)}" can't be read` : `Unit ${code}: no price` });
      continue;
    }
    if (price !== null && (price < 50_000 || price > LIMITS.price)) {
      problems.push({ row, text: `Unit ${code}: a price of ${price.toLocaleString('en-AE')} AED can't be right` });
      continue;
    }
    const unit: UnitRow = { code, state };
    if (price !== null) unit.price = price;
    const building = clip(get('building'), 160);
    if (building) unit.building = building;
    const typeText = get('type').toLowerCase();
    const type = TYPE_WORDS.find(([r]) => r.test(typeText))?.[1] ?? (PROPERTY_TYPES as readonly string[]).find((t) => t === typeText) ?? defaults.type;
    if (type) unit.type = type as PropertyType;
    const bedrooms = readBedrooms(get('bedrooms')) ?? readBedrooms(get('type'));
    if (bedrooms !== null) unit.bedrooms = bedrooms;
    const size = readAmount(get('size').replace(/sq\.?\s*(ft|m)\.?|sqft|sqm|m²|m2/gi, ''));
    const sqft = size === null ? null : Math.round(metric ? size * 10.7639 : size);
    if (sqft !== null && sqft >= 100 && sqft <= LIMITS.sizeSqft) unit.sizeSqft = sqft;
    if (get('floor')) unit.floor = clip(get('floor'), 20);
    if (get('view')) unit.view = clip(get('view'), 120);
    const key = unitKey(code, unit.building);
    const before = seen.get(key);
    if (before) {
      if (before.unit && JSON.stringify(before.unit) !== JSON.stringify(unit)) {
        problems.push({ row, text: `Unit ${code} is in the list twice with different details (rows ${before.row} and ${row}), so neither was used` });
        before.unit = null;
      }
      continue;
    }
    seen.set(key, { row, unit });
  }
  const columns: Record<string, string> = {};
  for (const [c, i] of at) columns[c] = clip(names[i], 60);
  return { rows: [...seen.values()].flatMap((s) => (s.unit ? [s.unit] : [])), problems, columns };
}

export interface KnownUnit extends UnitRow { id: string }
export interface UnitChange {
  kind: ChangeKind;
  unitId?: string;
  code: string;
  building?: string;
  before?: Partial<UnitRow>;
  after: Partial<UnitRow>;
  /** Something a person should look at twice before approving. */
  warning?: string;
}

/** A price that moves by more than this in one list is pointed out. */
export const BIG_PRICE_MOVE = 0.15;

const DETAILS = ['type', 'bedrooms', 'sizeSqft', 'floor', 'view'] as const;
const pct = (n: number) => `${Math.abs(Math.round(n * 1000) / 10)}%`;

/** What a list would change. `full`: the list has every unit still for sale, so one that is gone from it is off the market. */
export function diffUnits(known: KnownUnit[], rows: UnitRow[], full: boolean): { changes: UnitChange[]; same: string[] } {
  const byKey = new Map(known.map((u) => [unitKey(u.code, u.building), u]));
  // Lists don't always name the building; then the unit number alone will do, when only one unit has it.
  const byCode = new Map<string, KnownUnit[]>();
  for (const u of known) byCode.set(unitKey(u.code), [...(byCode.get(unitKey(u.code)) ?? []), u]);
  const changes: UnitChange[] = [];
  const same: string[] = [];
  const found = new Set<string>();
  // The usual price per sq ft in this list, to catch a slipped digit on a new unit.
  const rates = rows.filter((r) => r.price && r.sizeSqft).map((r) => r.price! / r.sizeSqft!).sort((a, b) => a - b);
  const usual = rates.length >= 5 ? rates[Math.floor(rates.length / 2)] : null;
  const odd = (r: UnitRow) => {
    if (!usual || !r.price || !r.sizeSqft) return undefined;
    const rate = r.price / r.sizeSqft;
    return rate < usual / 2 || rate > usual * 2 ? `AED ${Math.round(rate).toLocaleString('en-AE')} per sq ft, when most of this list is near AED ${Math.round(usual).toLocaleString('en-AE')}` : undefined;
  };
  for (const r of rows) {
    const loose = r.building ? undefined : byCode.get(unitKey(r.code));
    const u = byKey.get(unitKey(r.code, r.building)) ?? (loose?.length === 1 ? loose[0] : undefined);
    if (!u) {
      changes.push({ kind: 'new', code: r.code, building: r.building, after: r, warning: odd(r) });
      continue;
    }
    found.add(u.id);
    const base = { unitId: u.id, code: u.code, building: u.building };
    let touched = false;
    if (r.price !== undefined && r.price !== u.price) {
      touched = true;
      const move = u.price ? (r.price - u.price) / u.price : 0;
      changes.push({ ...base, kind: 'price', before: { price: u.price }, after: { price: r.price }, warning: Math.abs(move) > BIG_PRICE_MOVE ? `The price ${move < 0 ? 'falls' : 'rises'} by ${pct(move)}` : odd(r) });
    }
    if (r.state !== u.state) {
      touched = true;
      changes.push({ ...base, kind: 'state', before: { state: u.state }, after: { state: r.state }, warning: u.state === 'sold' && r.state === 'available' ? 'It was sold and is for sale again' : undefined });
    }
    const before: Partial<UnitRow> = {};
    const after: Partial<UnitRow> = {};
    for (const k of DETAILS) {
      if (r[k] !== undefined && r[k] !== u[k]) {
        Object.assign(before, { [k]: u[k] });
        Object.assign(after, { [k]: r[k] });
      }
    }
    if (Object.keys(after).length) {
      touched = true;
      changes.push({ ...base, kind: 'details', before, after });
    }
    if (!touched) same.push(u.id);
  }
  if (full && rows.length) {
    const gone = known.filter((u) => !found.has(u.id) && (u.state === 'available' || u.state === 'reserved'));
    const live = known.filter((u) => u.state === 'available' || u.state === 'reserved').length;
    const many = gone.length >= 5 && gone.length > live / 2 ? `${gone.length} of ${live} units are gone from this list. Check that it is the whole list` : undefined;
    for (const u of gone) changes.push({ kind: 'missing', unitId: u.id, code: u.code, building: u.building, before: { state: u.state }, after: { state: 'off_market' }, warning: many });
  }
  return { changes, same };
}

// ─── Listing checks ─────────────────────────────────────────────────────

export interface CheckListing {
  id: string;
  reference: string;
  purpose: string;
  propertyType: string;
  price: number | null;
  bedrooms: number | null;
  sizeSqft: number | null;
  areaId: string | null;
  building: string | null;
  community: string | null;
  permitNumber: string | null;
  images: string[];
}
export interface DuplicatePair { a: string; b: string; reasons: string[] }

const near = (a: number | null, b: number | null, by: number) => a !== null && b !== null && a > 0 && b > 0 && Math.abs(a - b) / Math.max(a, b) <= by;
const plain = (v: string | null) => (v ?? '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

/** Listings that look like the same home: the same permit, or the same building, size and bedrooms with a close price. */
export function duplicateListings(list: CheckListing[]): DuplicatePair[] {
  const out: DuplicatePair[] = [];
  const groups = new Map<string, CheckListing[]>();
  const put = (key: string, l: CheckListing) => groups.set(key, [...(groups.get(key) ?? []), l]);
  for (const l of list) {
    if (plain(l.permitNumber)) put(`permit:${l.purpose}:${plain(l.permitNumber)}`, l);
    const place = plain(l.building) || plain(l.community) || l.areaId;
    if (place && l.sizeSqft && l.bedrooms !== null) put(`home:${l.purpose}:${l.propertyType}:${l.bedrooms}:${place}`, l);
  }
  const pairs = new Set<string>();
  for (const [key, group] of groups) {
    for (let i = 0; i < group.length; i++) {
      for (let j = i + 1; j < group.length; j++) {
        const [a, b] = [group[i], group[j]].sort((x, y) => (x.reference < y.reference ? -1 : 1));
        const id = `${a.id}:${b.id}`;
        if (pairs.has(id)) continue;
        const reasons: string[] = [];
        if (plain(a.permitNumber) && plain(a.permitNumber) === plain(b.permitNumber)) reasons.push('the same advertising permit');
        if (key.startsWith('home:') || reasons.length === 0) {
          const place = plain(a.building) ? plain(a.building) === plain(b.building) : false;
          // Without a building name, only a very close match counts: many homes in one community look alike.
          if (near(a.sizeSqft, b.sizeSqft, place ? 0.02 : 0.002) && near(a.price, b.price, place ? 0.05 : 0.01)) reasons.push(place ? 'the same building, bedrooms and size, at a close price' : 'the same community, bedrooms and size, at almost the same price');
        }
        const shared = a.images.filter((x) => b.images.includes(x)).length;
        if (reasons.length && shared) reasons.push(shared === 1 ? 'a photo in common' : `${shared} photos in common`);
        if (reasons.length) {
          pairs.add(id);
          out.push({ a: a.id, b: b.id, reasons });
        }
      }
    }
  }
  return out;
}

/** Whole days since a listing or unit was last confirmed as still available. */
export function daysSince(at: Date | string, now = new Date()): number {
  return Math.max(0, Math.floor((now.getTime() - new Date(at).getTime()) / 86_400_000));
}
