'use client';

import { useActionState, useRef, useState } from 'react';
import { PROPERTY_TYPES } from '@re/shared';
import { sendValuation, type EnquiryState } from '@/app/actions';
import type { Area } from '@/lib/api';
import { typeText } from '@/lib/format';
import { ContactFields, Submit } from './enquiry';
import { LeadSent } from './tracking';

const STEPS = ['Your property', 'Details', 'Your contact'];

/**
 * Three short steps. Every field stays in the one form (hidden steps keep their values), so it also
 * works as a single long form without JavaScript; the server checks everything again.
 */
export function ValuationForm({ areas }: { areas: Area[] }) {
  const [state, action] = useActionState<EnquiryState, FormData>(sendValuation, {});
  const [step, setStep] = useState(0);
  const form = useRef<HTMLFormElement>(null);
  const [hint, setHint] = useState<string | null>(null);

  const next = () => {
    const fs = form.current?.querySelectorAll('fieldset')[step];
    const bad = fs ? [...fs.querySelectorAll<HTMLInputElement | HTMLSelectElement>('input, select, textarea')].find((el) => !el.checkValidity()) : undefined;
    if (bad) {
      bad.reportValidity();
      setHint('Please fill in this step first.');
      return;
    }
    setHint(null);
    setStep((s) => Math.min(STEPS.length - 1, s + 1));
  };

  if (state.ok) {
    return (
      <div className="form">
        <p className="note ok" role="status">Thank you. An advisor who knows the area will call you to arrange the valuation.</p>
        <LeadSent />
      </div>
    );
  }

  return (
    <form ref={form} action={action} className="form stepper" noValidate={false}>
      <ol aria-label="Steps">{STEPS.map((s, i) => <li key={s} aria-current={i === step ? 'step' : undefined}>{String(i + 1).padStart(2, '0')} {s}</li>)}</ol>

      <fieldset hidden={step !== 0}>
        <legend className="label">I want to</legend>
        <div className="choices" role="radiogroup">
          <label><input type="radio" name="purpose" value="sale" defaultChecked required /><span>Sell</span></label>
          <label><input type="radio" name="purpose" value="rent" /><span>Rent it out</span></label>
        </div>
        <label className="field"><span>Property type</span>
          <select name="propertyType" required defaultValue="apartment">{PROPERTY_TYPES.map((t) => <option key={t} value={t}>{typeText(t)}</option>)}</select>
        </label>
        <div className="two">
          <label className="field"><span>Area</span>
            <select name="area" defaultValue=""><option value="">Other or not sure</option>{areas.map((a) => <option key={a.slug} value={a.slug}>{a.name}</option>)}</select>
          </label>
          <label className="field"><span>Community or building</span><input name="location" required minLength={2} maxLength={200} placeholder="e.g. Marina Gate 1" /></label>
        </div>
      </fieldset>

      <fieldset hidden={step !== 1}>
        <div className="two">
          <label className="field"><span>Bedrooms</span>
            <select name="bedrooms" defaultValue=""><option value="">Not sure</option><option value="0">Studio</option>{[1, 2, 3, 4, 5, 6, 7].map((b) => <option key={b} value={b}>{b}</option>)}</select>
          </label>
          <label className="field"><span>Size (sq ft)</span><input name="sizeSqft" inputMode="numeric" pattern="[0-9,]*" maxLength={9} placeholder="e.g. 1,250" /></label>
        </div>
        <p className="label">Condition</p>
        <div className="choices">
          {[['original', 'Original'], ['upgraded', 'Upgraded'], ['renovated', 'Fully renovated']].map(([v, t]) => <label key={v}><input type="radio" name="condition" value={v} /><span>{t}</span></label>)}
        </div>
        <p className="label">It is currently</p>
        <div className="choices">
          {[['vacant', 'Vacant'], ['tenanted', 'Tenanted'], ['owner_occupied', 'Lived in by me']].map(([v, t]) => <label key={v}><input type="radio" name="occupancy" value={v} /><span>{t}</span></label>)}
        </div>
        <div className="two">
          <label className="field"><span>Price you have in mind (AED, optional)</span><input name="expectedPrice" inputMode="numeric" pattern="[0-9,]*" maxLength={14} /></label>
          <label className="field"><span>When</span>
            <select name="timeline" defaultValue=""><option value="">Not sure</option><option value="now">As soon as possible</option><option value="3_months">Within 3 months</option><option value="6_months">Within 6 months</option><option value="exploring">Just exploring</option></select>
          </label>
        </div>
      </fieldset>

      <fieldset hidden={step !== 2}>
        <ContactFields />
        <label className="field"><span>Anything else (optional)</span><textarea name="message" maxLength={3000} rows={3} /></label>
      </fieldset>

      {hint ? <p className="note err" role="alert">{hint}</p> : null}
      {state.error ? <p className="note err" role="alert">{state.error}</p> : null}

      <div className="nav">
        {step > 0 ? <button type="button" className="btn outline" onClick={() => setStep((s) => s - 1)}>Back</button> : <span />}
        {step < STEPS.length - 1 ? <button type="button" className="btn arrow" onClick={next}>Next</button> : <div style={{ minWidth: 220 }}><Submit label="Request valuation" /></div>}
      </div>
      <small>We only use your details to arrange the valuation. It’s free and there’s no obligation. <a href="/privacy">Privacy notice</a></small>
    </form>
  );
}
