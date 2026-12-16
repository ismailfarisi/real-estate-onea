'use client';

import { useActionState } from 'react';
import { sendLandingEnquiry, type EnquiryState } from '@/app/actions';
import { ContactFields, Submit } from '../enquiry';
import { LeadSent } from '../tracking';

/** The enquiry form of a landing page. Each enquiry becomes a lead and, when set, an email to the page's address. */
export function LandingEnquiryForm({ pageId, host, button, preview }: { pageId: string; host?: string; button?: string; preview?: boolean }) {
  const [state, action] = useActionState<EnquiryState, FormData>(sendLandingEnquiry, {});
  if (state.ok) return <p className="note ok" role="status">Thank you. We’ll be in touch shortly.<LeadSent /></p>;
  return (
    <form action={action} className="form">
      <input type="hidden" name="pageId" value={pageId} />
      {host ? <input type="hidden" name="host" value={host} /> : null}
      <ContactFields />
      <label className="field"><span>Message</span><textarea name="message" maxLength={3000} rows={3} /></label>
      {state.error ? <p className="note err" role="alert">{state.error}</p> : null}
      {preview ? <p className="note" role="status">This is a preview, so the form doesn’t send.</p> : <Submit label={button || 'Send'} />}
      <small>We only use your details to reply to you.</small>
    </form>
  );
}
