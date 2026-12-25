'use server';

import { headers } from 'next/headers';
import { cleanTracking, isExtraLang, isPhone, LIMITS, PROPERTY_TYPES } from '@re/shared';
import { withDialCode } from '@/components/landing/dial-codes';
import { TENANT } from '@/lib/api';
import { dictionary } from '@/lib/i18n/dictionaries';
import { EN, makeI18n } from '@/lib/i18n/core';

export interface EnquiryState {
  ok?: boolean;
  error?: string;
  /** A landing page's brochure, once the visitor has sent their details. */
  file?: string;
  /** What was typed, given back with an error so the visitor doesn't type it again (forms reset after sending). */
  sent?: Record<string, string>;
}

const API_URL = process.env.API_URL ?? 'http://localhost:4000';
const s = (fd: FormData, k: string) => {
  const v = fd.get(k);
  return typeof v === 'string' && v.trim() ? v.trim() : undefined;
};

/** The language of the page the form was on, and its words for the messages below. */
async function wordsOf(fd: FormData) {
  const lang = s(fd, 'lang');
  if (!isExtraLang(lang)) return { lang: undefined, t: EN.t };
  return { lang, t: makeI18n(lang, (await dictionary(lang)).pages).t };
}

/** Sends a website enquiry to the CRM. It becomes a lead and is routed like any other. */
export async function sendEnquiry(_: EnquiryState, fd: FormData): Promise<EnquiryState> {
  const { t, lang } = await wordsOf(fd);
  const name = s(fd, 'name');
  const phone = s(fd, 'phone');
  const email = s(fd, 'email');
  if (!name || name.length < 2) return { error: t('Please tell us your name.') };
  if (name.length > LIMITS.personName) return { error: t('That name is too long.') };
  if (!phone && !email) return { error: t('Please leave a phone number or an email so we can reply.') };
  if (phone && !isPhone(phone)) return { error: t('That phone number doesn’t look right. Please include the country code, like +971 50 123 4567.') };
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: t('That email address doesn’t look right.') };
  if ((s(fd, 'message') ?? '').length > 3000) return { error: t('Please keep the message under 3,000 characters.') };
  try {
    const res = await postWithTracking(
      '/enquiries',
      { name, phone, email, message: s(fd, 'message'), listingId: s(fd, 'listingId'), area: s(fd, 'area'), purpose: s(fd, 'purpose'), sourceDetail: s(fd, 'sourceDetail'), lang, website: s(fd, 'website') },
      await trackingOf(fd),
    );
    if (res.status === 429) return { error: t('We’ve had a few messages from you already. Please try again in a minute.') };
    if (res.status === 400) return { error: t('Please check your details and try again.') };
    if (!res.ok) return { error: t('Something went wrong sending that. Please call us instead.') };
    return { ok: true };
  } catch {
    return { error: t('Something went wrong sending that. Please call us instead.') };
  }
}

/** Sends a landing page's enquiry. The API files it as a lead and emails the page's own address. */
export async function sendLandingEnquiry(_: EnquiryState, fd: FormData): Promise<EnquiryState> {
  const typed = Object.fromEntries(['name', 'dial', 'phone', 'email', 'message', 'q0', 'q1', 'q2'].flatMap((k) => { const v = s(fd, k); return v ? [[k, v]] : []; }));
  const refuse = (error: string): EnquiryState => ({ error, sent: typed });
  const name = s(fd, 'name');
  const phone = withDialCode(s(fd, 'phone'), s(fd, 'dial'));
  const email = s(fd, 'email');
  const problem = contactProblem(name, phone, email);
  if (problem) return refuse(problem);
  // The quick choices (unit type, budget…) go at the top of the lead's message.
  const answers = [0, 1, 2].flatMap((i) => { const a = s(fd, `q${i}`); const q = s(fd, `q${i}label`); return a && q ? [`${q.slice(0, 60)}: ${a.slice(0, 60)}`] : []; });
  const message = [answers.join('\n'), s(fd, 'message')].filter(Boolean).join('\n\n') || undefined;
  if ((message ?? '').length > 3000) return refuse('Please keep the message under 3,000 characters.');
  const pageId = s(fd, 'pageId');
  if (!pageId || !/^[0-9a-f-]{36}$/i.test(pageId)) return refuse('Something went wrong sending that. Please call us instead.');
  // The section whose form was sent: a brochure section answers with its file.
  const sectionId = s(fd, 'sectionId');
  try {
    const res = await postWithTracking(
      '/landing/enquiries',
      { pageId, sectionId: sectionId && /^[a-z0-9]{6,24}$/.test(sectionId) ? sectionId : undefined, name, phone, email, message, host: s(fd, 'host'), website: s(fd, 'website') },
      await trackingOf(fd),
    );
    if (res.status === 429) return refuse('We’ve had a few messages from you already. Please try again in a minute.');
    if (res.status === 400) return refuse('Please check your details and try again.');
    if (!res.ok) return refuse('Something went wrong sending that. Please call us instead.');
    const body = (await res.json().catch(() => ({}))) as { file?: unknown };
    return typeof body.file === 'string' ? { ok: true, file: body.file } : { ok: true };
  } catch {
    return refuse('Something went wrong sending that. Please call us instead.');
  }
}

/**
 * Where the visitor came from, as the browser filled it in, plus their address and browser as this
 * server sees them. Anything the API wouldn't accept is dropped, so it can never cost the enquiry.
 */
async function trackingOf(fd: FormData) {
  let raw: unknown = {};
  try {
    raw = JSON.parse(s(fd, 'tracking') ?? '{}');
  } catch {
    raw = {};
  }
  const h = await headers();
  const ip = (h.get('x-forwarded-for') ?? h.get('x-real-ip') ?? '').split(',')[0].trim();
  const t = cleanTracking({ ...(raw as object), ip: ip || undefined, userAgent: h.get('user-agent') ?? undefined });
  return Object.keys(t).length ? t : undefined;
}

/** Sends a form; if the API refuses only because of the tracking details, sends it again without them. */
async function postWithTracking(path: string, body: Record<string, unknown>, tracking: Record<string, unknown> | undefined) {
  const res = await post(path, { ...body, tracking });
  if (res.status === 400 && tracking) return post(path, body);
  return res;
}

const num = (fd: FormData, k: string) => {
  const v = s(fd, k)?.replace(/[,\s]/g, '');
  if (v === undefined) return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : NaN;
};

function contactProblem(name?: string, phone?: string, email?: string) {
  if (!name || name.length < 2) return 'Please tell us your name.';
  if (name.length > LIMITS.personName) return 'That name is too long.';
  if (!phone && !email) return 'Please leave a phone number or an email so we can reply.';
  if (phone && !isPhone(phone)) return 'That phone number doesn’t look right. Please include the country code, like +971 50 123 4567.';
  if (email && (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > LIMITS.email)) return 'That email address doesn’t look right.';
  return null;
}

async function post(path: string, body: unknown) {
  const h = await headers();
  const forwarded = h.get('x-forwarded-for') ?? h.get('x-real-ip') ?? undefined;
  return fetch(new URL(`/public/${TENANT}${path}`, API_URL), {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(forwarded ? { 'x-forwarded-for': forwarded } : {}) },
    body: JSON.stringify(body),
    cache: 'no-store',
  });
}

const VALUATION_CHOICES = {
  purpose: ['sale', 'rent'],
  condition: ['original', 'upgraded', 'renovated'],
  occupancy: ['vacant', 'tenanted', 'owner_occupied'],
  timeline: ['now', '3_months', '6_months', 'exploring'],
} as const;

/** "Get a valuation": checked here for quick feedback, checked again by the API, then routed to the area's team. */
export async function sendValuation(_: EnquiryState, fd: FormData): Promise<EnquiryState> {
  const { t, lang } = await wordsOf(fd);
  const name = s(fd, 'name');
  const phone = s(fd, 'phone');
  const email = s(fd, 'email');
  const problem = contactProblem(name, phone, email);
  if (problem) return { error: t(problem) };
  const pick = <K extends keyof typeof VALUATION_CHOICES>(k: K) => {
    const v = s(fd, k);
    return v && (VALUATION_CHOICES[k] as readonly string[]).includes(v) ? v : undefined;
  };
  const purpose = pick('purpose');
  if (!purpose) return { error: t('Please choose whether you want to sell or rent it out.') };
  const propertyType = s(fd, 'propertyType');
  if (!propertyType || !(PROPERTY_TYPES as readonly string[]).includes(propertyType)) return { error: t('Please choose the type of property.') };
  const location = s(fd, 'location');
  if (!location || location.length < 2 || location.length > 200) return { error: t('Please tell us the community or building.') };
  const bedrooms = num(fd, 'bedrooms');
  const sizeSqft = num(fd, 'sizeSqft');
  const expectedPrice = num(fd, 'expectedPrice');
  if (bedrooms !== undefined && (!Number.isInteger(bedrooms) || bedrooms < 0 || bedrooms > LIMITS.rooms)) return { error: t('Please check the number of bedrooms.') };
  if (sizeSqft !== undefined && (!Number.isInteger(sizeSqft) || sizeSqft < 1 || sizeSqft > LIMITS.sizeSqft)) return { error: t('Please give the size as a whole number of square feet.') };
  if (expectedPrice !== undefined && (!(expectedPrice >= 1) || expectedPrice > LIMITS.price)) return { error: t('Please check the price you have in mind.') };
  if ((s(fd, 'message') ?? '').length > 3000) return { error: t('Please keep the message under 3,000 characters.') };
  try {
    const res = await postWithTracking('/valuations', {
      name, phone, email, purpose, propertyType, location, area: s(fd, 'area'), bedrooms, sizeSqft, expectedPrice,
      condition: pick('condition'), occupancy: pick('occupancy'), timeline: pick('timeline'),
      message: s(fd, 'message'), sourceDetail: 'Website valuation form', lang, website: s(fd, 'website'),
    }, await trackingOf(fd));
    if (res.status === 429) return { error: t('We’ve had a few requests from you already. Please try again in a minute.') };
    if (res.status === 400) return { error: t('Please check your details and try again.') };
    if (!res.ok) return { error: t('Something went wrong sending that. Please call us instead.') };
    return { ok: true };
  } catch {
    return { error: t('Something went wrong sending that. Please call us instead.') };
  }
}

export interface BrochureState extends EnquiryState { url?: string }

/** Leave your details, get the off-plan brochure. The request becomes a lead for that project's area. */
export async function requestBrochure(_: BrochureState, fd: FormData): Promise<BrochureState> {
  const { t, lang } = await wordsOf(fd);
  const name = s(fd, 'name');
  const phone = s(fd, 'phone');
  const email = s(fd, 'email');
  const problem = contactProblem(name, phone, email);
  if (problem) return { error: t(problem) };
  const slug = s(fd, 'project');
  if (!slug || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) return { error: t('That project couldn’t be found.') };
  try {
    const res = await postWithTracking(`/projects/${slug}/brochure`, { name, phone, email, lang, website: s(fd, 'website') }, await trackingOf(fd));
    if (res.status === 429) return { error: t('We’ve had a few requests from you already. Please try again in a minute.') };
    if (res.status === 400) return { error: t('Please check your details and try again.') };
    if (res.status === 404) return { error: t('The brochure for this project isn’t available yet. Please call us.') };
    if (!res.ok) return { error: t('Something went wrong. Please call us instead.') };
    const { brochureUrl } = (await res.json()) as { brochureUrl: string };
    return { ok: true, url: brochureUrl };
  } catch {
    return { error: t('Something went wrong. Please call us instead.') };
  }
}
