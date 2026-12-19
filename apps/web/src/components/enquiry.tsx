'use client';

import { useActionState } from 'react';
import { useFormStatus } from 'react-dom';
import { LIMITS, PHONE_PATTERN } from '@re/shared';
import { requestBrochure, sendEnquiry, type BrochureState, type EnquiryState } from '@/app/actions';
import { LeadSent, TrackingField } from './tracking';

export function Submit({ label = 'Send', busy = 'Sending…' }: { label?: string; busy?: string }) {
  const { pending } = useFormStatus();
  return <button className="btn block arrow" type="submit" disabled={pending}>{pending ? busy : label}</button>;
}

/** Name, phone, email and the hidden bot trap: the contact part every form shares. */
export function ContactFields() {
  return (
    <>
      <label className="hp" aria-hidden="true">Leave this empty <input name="website" tabIndex={-1} autoComplete="off" /></label>
      <TrackingField />
      <label className="field"><span>Name</span><input name="name" autoComplete="name" required minLength={2} maxLength={LIMITS.personName} /></label>
      <div className="two">
        <label className="field"><span>Phone or WhatsApp</span><input name="phone" autoComplete="tel" inputMode="tel" pattern={PHONE_PATTERN} maxLength={LIMITS.phone} placeholder="+971 50 123 4567" title="A phone number with country code, like +971 50 123 4567" /></label>
        <label className="field"><span>Email</span><input name="email" type="email" autoComplete="email" maxLength={LIMITS.email} /></label>
      </div>
    </>
  );
}

export function EnquiryForm({ listingId, area, purpose, source, prompt, cta }: { listingId?: string; area?: string; purpose?: string; source: string; prompt?: string; cta?: string }) {
  const [state, action] = useActionState<EnquiryState, FormData>(sendEnquiry, {});
  if (state.ok) return <p className="note ok" role="status">Thank you. The right advisor will call you back shortly.<LeadSent /></p>;
  return (
    <form action={action} className="form">
      {listingId ? <input type="hidden" name="listingId" value={listingId} /> : null}
      {area ? <input type="hidden" name="area" value={area} /> : null}
      {purpose ? <input type="hidden" name="purpose" value={purpose} /> : null}
      <input type="hidden" name="sourceDetail" value={source} />
      <ContactFields />
      <label className="field"><span>Message</span><textarea name="message" placeholder={prompt ?? 'What are you looking for?'} maxLength={3000} rows={4} /></label>
      {state.error ? <p className="note err" role="alert">{state.error}</p> : null}
      <Submit label={cta ?? 'Send enquiry'} />
      <small>We only use your details to reply to you. <a href="/privacy">Privacy notice</a></small>
    </form>
  );
}

/** Off-plan brochure: details first, then the download link appears. */
export function BrochureForm({ project }: { project: string }) {
  const [state, action] = useActionState<BrochureState, FormData>(requestBrochure, {});
  if (state.ok && state.url) {
    return (
      <div className="form">
        <p className="note ok" role="status">Thank you. Your brochure is ready, and an advisor will be in touch.</p>
        <LeadSent />
        <a className="btn block arrow" href={state.url} target="_blank" rel="noopener" download>Download brochure</a>
      </div>
    );
  }
  return (
    <form action={action} className="form">
      <input type="hidden" name="project" value={project} />
      <ContactFields />
      {state.error ? <p className="note err" role="alert">{state.error}</p> : null}
      <Submit label="Get the brochure" busy="Preparing…" />
      <small>We only use your details to send the brochure and follow up. <a href="/privacy">Privacy notice</a></small>
    </form>
  );
}
