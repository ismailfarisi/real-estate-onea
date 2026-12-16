'use client';

import { useActionState, useEffect } from 'react';
import { sendLandingEnquiry, type EnquiryState } from '@/app/actions';
import { ContactFields, Submit } from '../enquiry';
import { LeadSent } from '../tracking';

interface FormProps { pageId: string; host?: string; preview?: boolean; sectionId: string }

/** The hidden fields every landing form sends: the page, the section, and the domain it was sent from. */
function Hidden({ pageId, host, sectionId }: FormProps) {
  return (
    <>
      <input type="hidden" name="pageId" value={pageId} />
      <input type="hidden" name="sectionId" value={sectionId} />
      {host ? <input type="hidden" name="host" value={host} /> : null}
    </>
  );
}

/**
 * After an accepted enquiry, visitors go on to the page's thank-you page when it has one. The short wait
 * lets the ad pixels report the lead first (LeadSent).
 */
function GoOn({ to }: { to?: string }) {
  useEffect(() => {
    if (!to) return;
    const t = window.setTimeout(() => window.location.assign(`/${to}`), 700);
    return () => window.clearTimeout(t);
  }, [to]);
  return null;
}

/** The enquiry form of a landing page. Each enquiry becomes a lead and, when set, an email to the page's address. */
export function LandingEnquiryForm({ button, redirectPath, ...props }: FormProps & { button?: string; redirectPath?: string }) {
  const [state, action] = useActionState<EnquiryState, FormData>(sendLandingEnquiry, {});
  if (state.ok) return <p className="note ok" role="status">Thank you. We’ll be in touch shortly.<LeadSent /><GoOn to={redirectPath} /></p>;
  return (
    <form action={action} className="form">
      <Hidden {...props} />
      <ContactFields />
      <label className="field"><span>Message</span><textarea name="message" maxLength={3000} rows={3} /></label>
      {state.error ? <p className="note err" role="alert">{state.error}</p> : null}
      {props.preview ? <p className="note" role="status">This is a preview, so the form doesn’t send.</p> : <Submit label={button || 'Send'} />}
      <small>We only use your details to reply to you.</small>
    </form>
  );
}

/** A brochure: details first, then the download. The file only reaches the browser once the details are accepted. */
export function LandingBrochureForm({ button, ...props }: FormProps & { button?: string }) {
  const [state, action] = useActionState<EnquiryState, FormData>(sendLandingEnquiry, {});
  if (state.ok) {
    return (
      <div className="form">
        <p className="note ok" role="status">Thank you. Your brochure is ready, and an advisor will be in touch.</p>
        <LeadSent />
        {state.file ? <a className="btn lp-btn block arrow" href={state.file} target="_blank" rel="noopener" download>Download the brochure</a> : null}
      </div>
    );
  }
  return (
    <form action={action} className="form">
      <Hidden {...props} />
      <ContactFields />
      {state.error ? <p className="note err" role="alert">{state.error}</p> : null}
      {props.preview ? <p className="note" role="status">This is a preview, so the form doesn’t send.</p> : <Submit label={button || 'Download the brochure'} />}
      <small>We only use your details to reply to you.</small>
    </form>
  );
}
