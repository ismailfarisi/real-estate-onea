'use client';

import { useActionState } from 'react';
import { useFormStatus } from 'react-dom';
import { LIMITS, PHONE_PATTERN } from '@re/shared';
import { sendEnquiry, type EnquiryState } from '@/app/actions';

function Send() {
  const { pending } = useFormStatus();
  return (
    <button className="button solid" type="submit" disabled={pending}>
      {pending ? 'Sending…' : 'Send'}
    </button>
  );
}

export function EnquiryForm({ listingId, area, purpose, source, prompt }: { listingId?: string; area?: string; purpose?: string; source: string; prompt?: string }) {
  const [state, action] = useActionState<EnquiryState, FormData>(sendEnquiry, {});
  if (state.ok) return <p className="note ok" role="status">Thank you. The right person will call you back shortly.</p>;
  return (
    <form action={action} className="enquiry">
      {listingId ? <input type="hidden" name="listingId" value={listingId} /> : null}
      {area ? <input type="hidden" name="area" value={area} /> : null}
      {purpose ? <input type="hidden" name="purpose" value={purpose} /> : null}
      <input type="hidden" name="sourceDetail" value={source} />
      <label className="hp" aria-hidden="true">
        Leave this empty <input name="website" tabIndex={-1} autoComplete="off" />
      </label>
      <input name="name" placeholder="Your name" autoComplete="name" required minLength={2} maxLength={LIMITS.personName} aria-label="Your name" />
      <input name="phone" placeholder="Phone or WhatsApp" autoComplete="tel" inputMode="tel" pattern={PHONE_PATTERN} maxLength={LIMITS.phone} title="A phone number with country code, like +971 50 123 4567" aria-label="Phone or WhatsApp" />
      <input name="email" type="email" placeholder="Email" autoComplete="email" maxLength={LIMITS.email} aria-label="Email" />
      <textarea name="message" placeholder={prompt ?? 'What are you looking for?'} maxLength={3000} aria-label="Message" />
      {state.error ? <p className="note err" role="alert">{state.error}</p> : null}
      <Send />
      <small>We only use your details to reply to you.</small>
    </form>
  );
}
