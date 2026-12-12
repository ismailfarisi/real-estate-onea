/** Digits only, UAE local numbers turned into 971… so 050 123 4567 and +971501234567 match. */
export function normalizePhone(phone?: string | null): string | null {
  if (!phone) return null;
  let digits = phone.replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith('0') && digits.length === 10) digits = `971${digits.slice(1)}`;
  return digits.length >= 7 ? digits : null;
}

export function normalizeEmail(email?: string | null): string | null {
  const e = email?.trim().toLowerCase();
  return e && e.includes('@') ? e : null;
}

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 180);
}

export function toNumber(v: string | number | null | undefined): number {
  return v === null || v === undefined ? 0 : Number(v);
}

export function page(query: { page?: number; pageSize?: number }) {
  const pageSize = Math.min(Math.max(Number(query.pageSize ?? 25), 1), 200);
  const p = Math.max(Number(query.page ?? 1), 1);
  return { limit: pageSize, offset: (p - 1) * pageSize, page: p, pageSize };
}
