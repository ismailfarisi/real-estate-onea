'use server';

import { headers } from 'next/headers';
import { isPhone, LIMITS } from '@re/shared';
import { TENANT } from '@/lib/api';

export interface EnquiryState {
  ok?: boolean;
  error?: string;
}

const API_URL = process.env.API_URL ?? 'http://localhost:4000';
const s = (fd: FormData, k: string) => {
  const v = fd.get(k);
  return typeof v === 'string' && v.trim() ? v.trim() : undefined;
};

/** Sends a website enquiry to the CRM. It becomes a lead and is routed like any other. */
export async function sendEnquiry(_: EnquiryState, fd: FormData): Promise<EnquiryState> {
  const name = s(fd, 'name');
  const phone = s(fd, 'phone');
  const email = s(fd, 'email');
  if (!name || name.length < 2) return { error: 'Please tell us your name.' };
  if (name.length > LIMITS.personName) return { error: 'That name is too long.' };
  if (!phone && !email) return { error: 'Please leave a phone number or an email so we can reply.' };
  if (phone && !isPhone(phone)) return { error: 'That phone number doesn’t look right. Please include the country code, like +971 50 123 4567.' };
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: 'That email address doesn’t look right.' };
  if ((s(fd, 'message') ?? '').length > 3000) return { error: 'Please keep the message under 3,000 characters.' };
  const h = await headers();
  const forwarded = h.get('x-forwarded-for') ?? h.get('x-real-ip') ?? undefined;
  try {
    const res = await fetch(new URL(`/public/${TENANT}/enquiries`, API_URL), {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(forwarded ? { 'x-forwarded-for': forwarded } : {}) },
      body: JSON.stringify({
        name, phone, email, message: s(fd, 'message'), listingId: s(fd, 'listingId'), area: s(fd, 'area'), purpose: s(fd, 'purpose'),
        sourceDetail: s(fd, 'sourceDetail'), website: s(fd, 'website'),
      }),
      cache: 'no-store',
    });
    if (res.status === 429) return { error: 'We’ve had a few messages from you already. Please try again in a minute.' };
    if (res.status === 400) return { error: 'Please check your details and try again.' };
    if (!res.ok) return { error: 'Something went wrong sending that. Please call us instead.' };
    return { ok: true };
  } catch {
    return { error: 'Something went wrong sending that. Please call us instead.' };
  }
}
