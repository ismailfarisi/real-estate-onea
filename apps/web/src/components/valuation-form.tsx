'use client';

import { useActionState, useRef, useState } from 'react';
import { PROPERTY_TYPES } from '@re/shared';
import { sendValuation, type EnquiryState } from '@/app/actions';
import type { Area } from '@/lib/api';
import { typeText } from '@/lib/format';
import { useI18n } from '@/lib/i18n/client';
import Link from './link';
import { ContactFields, Submit } from './enquiry';
import { LeadSent } from './tracking';

const STEPS = ['Your property', 'Details', 'Your contact'];

/**
 * Three short steps. Every field stays in the one form (hidden steps keep their values), so it also
 * works as a single long form without JavaScript; the server checks everything again.
 */
export function ValuationForm({ areas }: { areas: Area[] }) {
  const i = useI18n();
  const { t } = i;
  const [state, action] = useActionState<EnquiryState, FormData>(sendValuation, {});
  const [step, setStep] = useState(0);
  const form = useRef<HTMLFormElement>(null);
  const [hint, setHint] = useState<string | null>(null);

  const next = () => {
    const fs = form.current?.querySelectorAll('fieldset')[step];
    const bad = fs ? [...fs.querySelectorAll<HTMLInputElement | HTMLSelectElement>('input, select, textarea')].find((el) => !el.checkValidity()) : undefined;
    if (bad) {
      bad.reportValidity();
      setHint(t('Please fill in this step first.'));
      return;
    }
    setHint(null);
    setStep((s) => Math.min(STEPS.length - 1, s + 1));
  };

  if (state.ok) {
    return (
      <div className="form">
        <p className="note ok" role="status">{t('Thank you. An advisor who knows the area will call you to arrange the valuation.')}</p>
        <LeadSent />
      </div>
    );
  }

  return (
    <form ref={form} action={action} className="form stepper" noValidate={false}>
      <ol aria-label={t('Steps')}>{STEPS.map((s, k) => <li key={s} aria-current={k === step ? 'step' : undefined}>{String(k + 1).padStart(2, '0')} {t(s)}</li>)}</ol>

      <fieldset hidden={step !== 0}>
        <legend className="label">{t('I want to')}</legend>
        <div className="choices" role="radiogroup">
          <label><input type="radio" name="purpose" value="sale" defaultChecked required /><span>{t('Sell')}</span></label>
          <label><input type="radio" name="purpose" value="rent" /><span>{t('Rent it out')}</span></label>
        </div>
        <label className="field"><span>{t('Property type')}</span>
          <select name="propertyType" required defaultValue="apartment">{PROPERTY_TYPES.map((p) => <option key={p} value={p}>{typeText(p, i)}</option>)}</select>
        </label>
        <div className="two">
          <label className="field"><span>{t('Area')}</span>
            <select name="area" defaultValue=""><option value="">{t('Other or not sure')}</option>{areas.map((a) => <option key={a.slug} value={a.slug}>{a.name}</option>)}</select>
          </label>
          <label className="field"><span>{t('Community or building')}</span><input name="location" required minLength={2} maxLength={200} placeholder={t('e.g. Marina Gate 1')} /></label>
        </div>
      </fieldset>

      <fieldset hidden={step !== 1}>
        <div className="two">
          <label className="field"><span>{t('Bedrooms')}</span>
            <select name="bedrooms" defaultValue=""><option value="">{t('Not sure')}</option><option value="0">{t('Studio')}</option>{[1, 2, 3, 4, 5, 6, 7].map((b) => <option key={b} value={b}>{b}</option>)}</select>
          </label>
          <label className="field"><span>{t('Size (sq ft)')}</span><input name="sizeSqft" inputMode="numeric" pattern="[0-9,]*" maxLength={9} placeholder={t('e.g. 1,250')} /></label>
        </div>
        <p className="label">{t('Condition')}</p>
        <div className="choices">
          {[['original', 'Original'], ['upgraded', 'Upgraded'], ['renovated', 'Fully renovated']].map(([v, text]) => <label key={v}><input type="radio" name="condition" value={v} /><span>{t(text)}</span></label>)}
        </div>
        <p className="label">{t('It is currently')}</p>
        <div className="choices">
          {[['vacant', 'Vacant'], ['tenanted', 'Tenanted'], ['owner_occupied', 'Lived in by me']].map(([v, text]) => <label key={v}><input type="radio" name="occupancy" value={v} /><span>{t(text)}</span></label>)}
        </div>
        <div className="two">
          <label className="field"><span>{t('Price you have in mind (AED, optional)')}</span><input name="expectedPrice" inputMode="numeric" pattern="[0-9,]*" maxLength={14} /></label>
          <label className="field"><span>{t('When')}</span>
            <select name="timeline" defaultValue=""><option value="">{t('Not sure')}</option><option value="now">{t('As soon as possible')}</option><option value="3_months">{t('Within 3 months')}</option><option value="6_months">{t('Within 6 months')}</option><option value="exploring">{t('Just exploring')}</option></select>
          </label>
        </div>
      </fieldset>

      <fieldset hidden={step !== 2}>
        <ContactFields />
        <label className="field"><span>{t('Anything else (optional)')}</span><textarea name="message" maxLength={3000} rows={3} /></label>
      </fieldset>

      {hint ? <p className="note err" role="alert">{hint}</p> : null}
      {state.error ? <p className="note err" role="alert">{state.error}</p> : null}

      <div className="nav">
        {step > 0 ? <button type="button" className="btn outline" onClick={() => setStep((s) => s - 1)}>{t('Back')}</button> : <span />}
        {step < STEPS.length - 1 ? <button type="button" className="btn arrow" onClick={next}>{t('Next')}</button> : <div style={{ minWidth: 220 }}><Submit label={t('Request valuation')} /></div>}
      </div>
      <small>{t('We only use your details to arrange the valuation. It’s free and there’s no obligation.')} <Link href="/privacy">{t('Privacy notice')}</Link></small>
    </form>
  );
}
