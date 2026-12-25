/**
 * Amounts the way people say them and speech services write them down: "two and a half million",
 * "one point eight million", "2 million and 300 thousand", "مليونين ونصف", "مئة وخمسين ألف".
 * Works on text that has been through plain(). It would rather read nothing than half an amount:
 * a budget that is asked for again costs less than one that is wrong.
 */
export interface SpokenAmount { value: number; from: number; to: number; marked: boolean }

const list = (value: number, words: string) => words.split(' ').map((w) => [w, value] as const);
const UNITS = new Map<string, number>([
  ...list(1, 'one واحد واحده'), ...list(2, 'two اثنين اثنان اتنين ثنين'), ...list(3, 'three ثلاث ثلاثه تلات تلاته'), ...list(4, 'four اربع اربعه'), ...list(5, 'five خمس خمسه'),
  ...list(6, 'six ست سته'), ...list(7, 'seven سبع سبعه'), ...list(8, 'eight ثمان ثماني ثمانيه تمان تمانيه'), ...list(9, 'nine تسع تسعه'),
]);
const TEENS = new Map<string, number>([
  ...list(10, 'ten عشر عشره'), ...list(11, 'eleven احدعشر احدعش حداعش'), ...list(12, 'twelve اثنعشر اثنعش اطنعش'), ...list(13, 'thirteen ثلاثطعش ثلطعش تلطعش'), ...list(14, 'fourteen اربعطعش'), ...list(15, 'fifteen خمسطعش خمستعش'),
  ...list(16, 'sixteen ستطعش ستعش سطعش'), ...list(17, 'seventeen سبعطعش'), ...list(18, 'eighteen ثمنطعش تمنطعش'), ...list(19, 'nineteen تسعطعش'),
]);
const TENS = new Map<string, number>([
  ...list(20, 'twenty عشرين عشرون'), ...list(30, 'thirty ثلاثين ثلاثون تلاتين'), ...list(40, 'forty fourty اربعين اربعون'), ...list(50, 'fifty خمسين خمسون'), ...list(60, 'sixty ستين ستون'), ...list(70, 'seventy سبعين سبعون'), ...list(80, 'eighty ثمانين ثمانون تمانين'), ...list(90, 'ninety تسعين تسعون'),
]);
const HUNDRED = new Set('hundred مئه مائه ميه مايه'.split(' '));
const TWO_HUNDRED = new Set('مئتين مئتان مائتين مائتان ميتين'.split(' '));
const HUNDREDS_AR = /^(ثلاث|تلات|اربع|خمس|ست|سبع|ثمان|ثماني|ثمن|تمن|تسع)(?:مئه|مائه|ميه|مايه)$/;
const FRACTIONS = new Map<string, number>([...list(0.5, 'half نصف نص ½ 1/2'), ...list(0.25, 'quarter ربع ¼ 1/4'), ...list(1 / 3, 'ثلث'), ...list(0.75, '¾ 3/4')]);
const SCALES = new Map<string, number>([
  ...list(1e3, 'thousand k grand الف الاف الفا'), ...list(1e5, 'lakh lakhs lac lacs'), ...list(1e6, 'million millions mln mil mill mn m مليون ملايين مليونا'), ...list(1e7, 'crore crores'), ...list(1e9, 'billion bn مليار'),
]);
/** One word that is already two of something. */
const PAIRS = new Map<string, [number, number]>([['الفين', [2, 1e3]], ['الفان', [2, 1e3]], ['مليونين', [2, 1e6]], ['مليونان', [2, 1e6]]]);
/** Scales that mean one of themselves when nothing stands in front. A bare "thousand" or "m" doesn't. */
const ALONE = new Set('million مليون مليونا الف lakh crore مليار'.split(' '));
const CURRENCY = /^(?:aed|dhs?|usd|dirhams?|dollars?|درهم|درهما|دراهم|دولار|\$|€|£)$/;
const OTHER_THING = /^(?:sq|sqft|sqm|square|ft|feet|foot|met(?:re|er)s?|m2|bed\S*|br|bhk|bath\S*|قدم|متر|غرف\S*|حمام\S*)$/;

interface Token { w: string; from: number; to: number; n?: number; and?: boolean; joined: boolean }

const known = (w: string) => UNITS.has(w) || TEENS.has(w) || TENS.has(w) || HUNDRED.has(w) || TWO_HUNDRED.has(w) || HUNDREDS_AR.test(w) || FRACTIONS.has(w) || SCALES.has(w) || PAIRS.has(w) || CURRENCY.test(w);

/** Words and numbers with their places. An Arabic "و" (and), "ب" or "ال" in front of a number word is taken off it. */
function tokens(t: string): Token[] {
  const out: Token[] = [];
  let end = 0;
  for (const m of t.matchAll(/(?<![\p{L}\p{N}.,+])و(?=\d)|(?<![\d.,/])(?:1\/2|1\/4|3\/4)(?![\d/])|\d{1,3}(?:,\d{3})+(?:\.\d+)?(?![\d,])|\d+(?:\.\d+)?|[½¼¾$€£]|\p{L}+/gu)) {
    let from = m.index;
    let w = m[0];
    const joined = /^[\s-]*$/.test(t.slice(end, from));
    end = from + w.length;
    if (/^\d/.test(w) && !FRACTIONS.has(w)) {
      // Part of a reference, a phone number or a size such as "m2" is not an amount.
      const before = t[from - 1] ?? ' ';
      const prev = out.at(-1);
      if (/[\p{L}\p{N}.,+]/u.test(before) && !(prev?.w === 'و' && prev.to === from)) { out.push({ w: '#', from, to: end, joined: false }); continue; }
      out.push({ w, n: Number(w.replace(/,/g, '')), from, to: end, joined });
      continue;
    }
    if (/^[a-z]+$/.test(w) && /\d/.test(t[end] ?? '')) { out.push({ w: '#', from, to: end, joined: false }); continue; }
    let and = false;
    if (!known(w) && w.length > 2) {
      const bare = /^(و)?(?:بال|لل|ال|ب|ل)?(.+)$/u.exec(w)!;
      const whole = bare[1] ? w.slice(1) : w;
      const word = known(whole) ? whole : known(bare[2]) ? bare[2] : null;
      if (word) { and = !!bare[1]; from = end - word.length; w = word; }
    }
    out.push({ w, from, to: end, joined, ...(and ? { and } : {}) });
  }
  return out;
}

interface Read { value: number; next: number; scaled: boolean; words: boolean }

export function spokenAmounts(t: string): SpokenAmount[] {
  const k = tokens(t);
  const at = (i: number) => k[i]?.w;
  /** The token follows the one before with nothing but a space or a hyphen between. */
  const on = (i: number) => i < k.length && k[i].joined;
  const isAnd = (i: number) => on(i) && (at(i) === 'and' || at(i) === 'و');

  /** "a half", "half", "three quarters (of)", "ثلاثه ارباع": a part of the scale that comes next. */
  function part(i: number): { value: number; next: number } | null {
    let j = i;
    if ((at(j) === 'a' || at(j) === 'one') && on(j + 1)) j++;
    if (UNITS.get(at(i) ?? '') === 3 && on(i + 1) && /^(quarters?|ارباع)$/.test(at(i + 1)!)) return { value: 0.75, next: i + 2 };
    const f = FRACTIONS.get(at(j) ?? '');
    return f === undefined ? null : { value: f, next: j + 1 };
  }

  /** A number below a scale: "two hundred and fifty", "2.5", "one point eight", "خمسه وعشرين". */
  function group(i: number): { value: number; next: number; words: boolean; loose: boolean } | null {
    let j = i;
    let v: number | null = null;
    let words = true;
    /** "one eighty" is 180 only when thousands follow. */
    let loose = false;
    if (k[j]?.n !== undefined) { v = k[j].n!; words = false; j++; }
    else if (at(j) === 'a' && on(j + 1) && HUNDRED.has(at(j + 1)!)) { v = 1; j++; }
    else if (at(j) === 'a' && on(j + 1) && at(j + 1) === 'couple') { v = 2; j += 2; if (at(j) === 'of' && on(j)) j++; return { value: v, next: j, words, loose }; }
    for (;;) {
      if (v !== null && !on(j)) break;
      const joinsAnd = v !== null && (isAnd(j) || !!k[j]?.and);
      const n = isAnd(j) && v !== null ? j + 1 : j;
      if (n !== j && !on(n)) break;
      const w = at(n) ?? '';
      if (k[n]?.n !== undefined) {
        // "one hundred and 20 thousand"
        if (v === null || !joinsAnd || v % 100 !== 0 || v < 100 || k[n].n! >= 100) break;
        v += k[n].n!; j = n + 1; continue;
      }
      if (HUNDRED.has(w)) {
        if (v === null) v = 100;
        else if (!joinsAnd && v < 100) v *= 100;
        else if (joinsAnd) break;
        else break;
        j = n + 1; continue;
      }
      const ar = HUNDREDS_AR.exec(w);
      const flat = TWO_HUNDRED.has(w) ? 200 : ar ? (UNITS.get(ar[1]) ?? 8) * 100 : null;
      if (flat !== null) { if (v !== null) break; v = flat; j = n + 1; continue; }
      const x = UNITS.get(w) ?? TEENS.get(w) ?? TENS.get(w);
      if (x === undefined) break;
      const arabic = /[\u0600-\u06ff]/.test(w);
      if (v === null) v = x;
      else if (v >= 100 && v % 100 === 0 && (!arabic || joinsAnd)) v += x;
      else if (!joinsAnd && !arabic && v % 100 >= 20 && v % 10 === 0 && x < 10) v += x;
      // "خمسه وعشرين" is 25, "خمسه عشر" is 15.
      else if (arabic && joinsAnd && x >= 20 && v % 100 >= 1 && v % 100 <= 9) v += x;
      else if (arabic && !joinsAnd && x === 10 && v % 100 >= 1 && v % 100 <= 9) v += 10;
      else if (!arabic && !joinsAnd && words && v >= 1 && v <= 9 && x >= 10) { v = v * 100 + x; loose = true; }
      else break;
      j = n + 1;
    }
    if (v === null) return null;
    // "one point eight", "one point two five", "1 point 25"
    if (on(j) && (at(j) === 'point' || at(j) === 'فاصله') && on(j + 1)) {
      let d = '';
      let q = j + 1;
      for (; q < k.length && on(q) && d.length < 4; q++) {
        const w = at(q)!;
        const x = k[q].n ?? (/^(zero|oh|o|صفر)$/.test(w) ? 0 : UNITS.get(w) ?? TEENS.get(w) ?? TENS.get(w));
        if (x === undefined || !Number.isInteger(x)) break;
        if (d && x < 10 && /^[2-9]0$/.test(d)) d = String(+d + x);
        else d += String(x);
      }
      if (d) { v = Number(`${v}.${d}`); j = q; }
    }
    // "two and a half (million)"
    if (isAnd(j) || k[j]?.and || ['½', '¼', '¾', '1/2', '1/4', '3/4', 'half'].includes(at(j) ?? '')) {
      const p = on(j) ? part(isAnd(j) ? j + 1 : j) : null;
      const s = p && on(p.next) ? (at(p.next) === 'of' ? p.next + 1 : p.next) : -1;
      if (p && SCALES.has(at(s) ?? '') && on(s)) { v += p.value; j = p.next; }
    }
    return { value: v, next: j, words, loose };
  }

  function read(i: number): Read | null {
    let total = 0;
    let last = Infinity;
    let j = i;
    let words = false;
    for (;;) {
      const first = last === Infinity;
      if (!first && !on(j)) break;
      const n = !first && isAnd(j) ? j + 1 : j;
      if (n !== j && !on(n)) break;
      const pair = PAIRS.get(at(n) ?? '');
      let value: number, scale: number, next: number;
      if (pair) { [value, scale] = pair; next = n + 1; words = true; }
      else {
        // "half a million", "three quarters of a million", "نصف مليون"
        const p = first ? part(n) : null;
        if (p) {
          let s = p.next;
          if (on(s) && at(s) === 'of') s++;
          if (on(s) && at(s) === 'a') s++;
          if (!on(s) || !SCALES.has(at(s)!)) return null;
          value = p.value; scale = SCALES.get(at(s)!)!; next = s + 1; words = true;
        } else {
          const start = first && at(n) === 'a' && on(n + 1) && SCALES.has(at(n + 1)!) ? n + 1 : n;
          if (first && SCALES.has(at(start) ?? '') && (start !== n || ALONE.has(at(start)!))) { value = 1; scale = SCALES.get(at(start)!)!; next = start + 1; words = true; }
          else {
            const g = group(n);
            if (!g) break;
            words ||= g.words;
            const s = g.next;
            const sc = s < k.length && (on(s) || k[s].from === k[s - 1].to) && !k[s].and ? SCALES.get(at(s)!) : undefined;
            if (sc === undefined || sc >= last) {
              if (first) return g.loose ? null : { value: g.value, next: s, scaled: false, words: g.words };
              // Said without its "thousand": "one million two hundred". After a thousand it is just the rest of the number.
              if (sc !== undefined || !g.words || g.loose || OTHER_THING.test(at(s) ?? '')) break;
              if (g.value >= 100 && g.value < 1000) { total += last >= 1e6 ? g.value * 1000 : g.value; j = s; }
              // "one million two" is how people say 1.2 million, when nothing it could count comes after.
              else if (last === 1e6 && n === j && !k[j].and && g.value < 10 && (!on(s) || CURRENCY.test(at(s)!))) { total += g.value * 100_000; j = s; }
              else if (total === 2000) { total += g.value; j = s; }
              break;
            }
            if (g.loose && sc !== 1e3) return first ? null : { value: total, next: j, scaled: true, words };
            value = g.value; scale = sc; next = s + 1;
          }
        }
      }
      if (scale >= last) break;
      total += value * scale;
      last = scale;
      j = next;
      // "a million and a half", "مليون وربع", "مليونين الا ربع"
      const less = on(j) && at(j) === 'الا' ? 1 : 0;
      if (less || isAnd(j) || k[j]?.and) {
        const p = part(less || isAnd(j) ? j + 1 : j);
        if (p && (on(j) || k[j]?.joined) && !OTHER_THING.test(at(p.next) ?? '')) {
          // "مليون ونصف المليون" says the scale again; "a million and a half thousand" would be another amount.
          const again = on(p.next) && SCALES.get(at(p.next)!) === scale;
          if (again || !on(p.next) || !SCALES.has(at(p.next)!)) { total += (less ? -1 : 1) * p.value * scale; j = p.next + (again ? 1 : 0); words = true; }
        }
      }
    }
    return last === Infinity ? null : { value: total, next: j, scaled: true, words };
  }

  const out: SpokenAmount[] = [];
  for (let i = 0; i < k.length; ) {
    const r = read(i);
    if (!r) { i++; continue; }
    const cur = (x: number) => x >= 0 && x < k.length && CURRENCY.test(at(x)!);
    const before = cur(i - 1) && /^\s*$/.test(t.slice(k[i - 1].to, k[i].from));
    const after = cur(r.next) && /^\s*$/.test(t.slice(k[r.next - 1].to, k[r.next].from));
    // A number word standing right before, that didn't fit ("two three million"), makes the amount a guess.
    const cutOff = i > 0 && on(i) && !k[i].and && k[i - 1].n === undefined && !out.some((o) => o.to === k[i - 1].to) && [UNITS, TEENS, TENS].some((m) => m.has(at(i - 1)!)) && r.words;
    const size = OTHER_THING.test(at(r.next) ?? '') && on(r.next);
    const year = r.words && r.value >= 2000 && r.value < 2100 && !before && !after && r.value !== 2000;
    const range = !r.scaled && r.words && on(r.next) && (['to', 'and', 'or', 'و', 'الي', 'او', 'till'].includes(at(r.next)!) || !!k[r.next].and);
    if (!cutOff && (r.scaled || before || after || r.value >= 1000 || range) && (r.words || r.scaled)) {
      out.push({
        value: Math.round(r.value * 100) / 100, from: before ? k[i - 1].from : k[i].from, to: after ? k[r.next].to : k[r.next - 1].to,
        marked: !year && !size && (r.scaled || before || after || r.value >= 1000),
      });
    }
    i = Math.max(r.next, i + 1);
  }
  return out;
}
