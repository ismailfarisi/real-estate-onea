'use client';

import { useActionState, useEffect } from 'react';
import { useFormStatus } from 'react-dom';
import { LIMITS, PHONE_PATTERN, type LandingLanguage } from '@re/shared';
import { sendLandingEnquiry, type EnquiryState } from '@/app/actions';
import { LeadSent, TrackingField } from '../tracking';
import { DIAL_CODES } from './dial-codes';
import { errorIn, wordsFor } from './words';

export interface FormProps { pageId: string; host?: string; preview?: boolean; sectionId: string; lang?: LandingLanguage; privacyHref?: string }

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

/** Name, phone with its country code, and email. What was typed is kept when the form comes back with a problem. */
function Contact({ sent, lang }: { sent?: Record<string, string>; lang?: LandingLanguage }) {
  const w = wordsFor(lang);
  return (
    <>
      <label className="hp" aria-hidden="true">Leave this empty <input name="website" tabIndex={-1} autoComplete="off" /></label>
      <TrackingField />
      <label className="field"><span>{w.name}</span><input name="name" autoComplete="name" required minLength={2} maxLength={LIMITS.personName} defaultValue={sent?.name} /></label>
      <div className="field">
        <span>{w.phone}</span>
        <div className="lp-phone" dir="ltr">
          {/* The key redraws the list with the visitor's choice: a form that comes back resets lists to their first value. */}
          <select key={sent?.dial} name="dial" aria-label={w.code} autoComplete="tel-country-code" defaultValue={sent?.dial ?? '+971'}>
            {DIAL_CODES.map(([c, d]) => <option key={c} value={d}>{c} {d}</option>)}
          </select>
          <input name="phone" type="tel" autoComplete="tel-national" inputMode="tel" required pattern={PHONE_PATTERN} maxLength={LIMITS.phone} placeholder="50 123 4567" aria-label={w.phone} defaultValue={sent?.phone} />
        </div>
      </div>
      <label className="field"><span>{w.email}</span><input name="email" type="email" autoComplete="email" maxLength={LIMITS.email} defaultValue={sent?.email} /></label>
    </>
  );
}

function Send({ label, lang, preview }: { label: string; lang?: LandingLanguage; preview?: boolean }) {
  const { pending } = useFormStatus();
  // The preview shows the button as visitors will see it, but it sends nothing.
  return <button className="btn lp-btn block arrow" type={preview ? 'button' : 'submit'} disabled={pending} title={preview ? wordsFor(lang).preview : undefined}>{pending ? wordsFor(lang).sending : label}</button>;
}

function SmallPrint({ lang, preview, href }: { lang?: LandingLanguage; preview?: boolean; href?: string }) {
  const w = wordsFor(lang);
  return <small>{preview ? w.preview : <>{w.privacy}{href ? <> <a href={href} target="_blank" rel="noopener">{w.privacyLink}</a></> : null}</>}</small>;
}

/** The enquiry form of a landing page. Each enquiry becomes a lead and, when set, an email to the page's address. */
export function LandingEnquiryForm({ button, redirectPath, title, questions, message, ...props }: FormProps & {
  button?: string; redirectPath?: string; title?: string; questions?: { label: string; options: string[] }[]; message?: boolean;
}) {
  const { lang, preview } = props;
  const w = wordsFor(lang);
  const [state, action] = useActionState<EnquiryState, FormData>(sendLandingEnquiry, {});
  if (state.ok) return <div className="form"><p className="note ok" role="status">{w.thanks}<LeadSent /><GoOn to={redirectPath} /></p></div>;
  return (
    <form action={action} className="form">
      {title ? <h2 className="lp-form-title">{title}</h2> : null}
      <Hidden {...props} />
      <Contact sent={state.sent} lang={lang} />
      {questions?.map((q, i) => (
        <label className="field" key={i}>
          <span>{q.label}</span>
          <input type="hidden" name={`q${i}label`} value={q.label} />
          <select key={state.sent?.[`q${i}`]} name={`q${i}`} defaultValue={state.sent?.[`q${i}`] ?? ''}>
            <option value="">{w.choose}</option>
            {q.options.map((o) => <option key={o} value={o}>{o}</option>)}
          </select>
        </label>
      ))}
      {message ? <label className="field"><span>{w.message}</span><textarea name="message" maxLength={3000} rows={3} defaultValue={state.sent?.message} /></label> : null}
      {state.error ? <p className="note err" role="alert">{errorIn(lang, state.error)}</p> : null}
      <Send label={button || w.send} lang={lang} preview={preview} />
      <SmallPrint lang={lang} preview={preview} href={props.privacyHref} />
    </form>
  );
}

/** A brochure: details first, then the download. The file only reaches the browser once the details are accepted. */
export function LandingBrochureForm({ button, ...props }: FormProps & { button?: string }) {
  const { lang, preview } = props;
  const w = wordsFor(lang);
  const [state, action] = useActionState<EnquiryState, FormData>(sendLandingEnquiry, {});
  if (state.ok) {
    return (
      <div className="form">
        <p className="note ok" role="status">{w.brochureThanks}</p>
        <LeadSent />
        {state.file ? <a className="btn lp-btn block arrow" href={state.file} target="_blank" rel="noopener" download>{w.brochure}</a> : null}
      </div>
    );
  }
  return (
    <form action={action} className="form">
      <Hidden {...props} />
      <Contact sent={state.sent} lang={lang} />
      {state.error ? <p className="note err" role="alert">{errorIn(lang, state.error)}</p> : null}
      <Send label={button || w.brochure} lang={lang} preview={preview} />
      <SmallPrint lang={lang} preview={preview} href={props.privacyHref} />
    </form>
  );
}
