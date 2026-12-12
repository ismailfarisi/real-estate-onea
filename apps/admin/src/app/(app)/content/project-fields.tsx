'use client';

import { LIMITS, PROPERTY_TYPES } from '@re/shared';
import { useState } from 'react';
import { FieldError } from '@/components/forms';
import { MediaField } from '@/components/media-field';

interface Step { label?: string; percent?: number; milestone?: string }
interface Unit { type?: string; bedrooms?: number; sizeFrom?: number; sizeTo?: number; priceFrom?: number }
export interface ProjectData {
  developer?: string; handover?: string; startingPrice?: number; areaSlug?: string; location?: string; latitude?: number; longitude?: number;
  paymentPlan?: Step[]; unitTypes?: Unit[]; brochureUrl?: string; images?: string[]; floorPlans?: string[]; videoUrl?: string; amenities?: string[];
}

const typeLabel = (t: string) => t.charAt(0).toUpperCase() + t.slice(1).replace(/_/g, ' ');

/** The structured details of an off-plan project: shown on its page as facts, a payment plan and unit types. */
export function ProjectFields({ data = {} }: { data?: ProjectData }) {
  const [plan, setPlan] = useState<Step[]>(data.paymentPlan?.length ? data.paymentPlan : [{ label: 'Down payment' }, { label: 'During construction' }, { label: 'On handover' }]);
  const [units, setUnits] = useState<Unit[]>(data.unitTypes?.length ? data.unitTypes : [{ type: 'apartment' }]);
  const [percents, setPercents] = useState(plan.map((p) => (p.percent ?? '').toString()));
  const total = percents.reduce((s, p) => s + (Number(p) || 0), 0);

  return (
    <fieldset className="wide form cols">
      <legend>Project details</legend>
      <label className="field"><span>Developer</span><input name="project.developer" maxLength={160} defaultValue={data.developer ?? ''} /></label>
      <label className="field"><span>Handover</span><input name="project.handover" minLength={4} maxLength={20} placeholder="Q2 2028" defaultValue={data.handover ?? ''} /><FieldError name="data.handover" /></label>
      <label className="field"><span>Starting price (AED)</span><input name="project.startingPrice" type="number" min={1} max={LIMITS.price} defaultValue={data.startingPrice ?? ''} /><FieldError name="data.startingPrice" /></label>
      <label className="field"><span>Area web address</span><input name="project.areaSlug" pattern="[a-z0-9]+(-[a-z0-9]+)*" placeholder="business-bay" defaultValue={data.areaSlug ?? ''} /><small>Brochure requests go to the team that covers this area.</small><FieldError name="data.areaSlug" /></label>
      <label className="field"><span>Location</span><input name="project.location" maxLength={200} placeholder="Business Bay, Dubai" defaultValue={data.location ?? ''} /></label>
      <label className="field"><span>Map pin: latitude</span><input name="project.latitude" inputMode="decimal" pattern="-?\d{1,2}(\.\d+)?" defaultValue={data.latitude ?? ''} /><FieldError name="data.latitude" /></label>
      <label className="field"><span>Map pin: longitude</span><input name="project.longitude" inputMode="decimal" pattern="-?\d{1,3}(\.\d+)?" defaultValue={data.longitude ?? ''} /><FieldError name="data.longitude" /></label>

      <div className="field wide">
        <span>Payment plan {total ? <small className={total === 100 ? 'muted' : 'error'}>adds up to {total}%{total === 100 ? '' : ', needs 100%'}</small> : null}</span>
        <div className="rows">
          {plan.map((p, i) => (
            <div className="row" key={i} style={{ gridTemplateColumns: '2fr 1fr 2fr auto' }}>
              <input name="plan.label" aria-label="Step" placeholder="Step, e.g. On booking" maxLength={80} defaultValue={p.label ?? ''} />
              <input name="plan.percent" aria-label="Percent" type="number" min={0.5} max={100} step="0.5" placeholder="%" value={percents[i] ?? ''} onChange={(e) => setPercents((v) => v.map((x, k) => (k === i ? e.target.value : x)))} />
              <input name="plan.milestone" aria-label="When" placeholder="When, e.g. Q4 2027" maxLength={160} defaultValue={p.milestone ?? ''} />
              <button type="button" className="btn ghost small" onClick={() => { setPlan((v) => v.filter((_, k) => k !== i)); setPercents((v) => v.filter((_, k) => k !== i)); }} aria-label="Remove step">Remove</button>
            </div>
          ))}
        </div>
        {plan.length < LIMITS.paymentPlanSteps ? <button type="button" className="btn small" onClick={() => { setPlan((v) => [...v, {}]); setPercents((v) => [...v, '']); }}>Add a step</button> : null}
        <FieldError name="data.paymentPlan" />
      </div>

      <div className="field wide">
        <span>Unit types</span>
        <div className="rows">
          {units.map((u, i) => (
            <div className="row" key={i} style={{ gridTemplateColumns: '1.3fr .8fr 1fr 1fr 1.3fr auto' }}>
              <select name="unit.type" aria-label="Type" defaultValue={u.type ?? 'apartment'}>{PROPERTY_TYPES.map((t) => <option key={t} value={t}>{typeLabel(t)}</option>)}</select>
              <input name="unit.bedrooms" aria-label="Bedrooms" type="number" min={0} max={LIMITS.rooms} placeholder="Beds" defaultValue={u.bedrooms ?? ''} />
              <input name="unit.sizeFrom" aria-label="Size from (sq ft)" type="number" min={1} placeholder="Sq ft from" defaultValue={u.sizeFrom ?? ''} />
              <input name="unit.sizeTo" aria-label="Size to (sq ft)" type="number" min={1} placeholder="Sq ft to" defaultValue={u.sizeTo ?? ''} />
              <input name="unit.priceFrom" aria-label="Price from (AED)" type="number" min={1} max={LIMITS.price} placeholder="Price from" defaultValue={u.priceFrom ?? ''} />
              <button type="button" className="btn ghost small" onClick={() => setUnits((v) => v.filter((_, k) => k !== i))} aria-label="Remove unit type">Remove</button>
            </div>
          ))}
        </div>
        {units.length < LIMITS.unitTypes ? <button type="button" className="btn small" onClick={() => setUnits((v) => [...v, { type: 'apartment' }])}>Add a unit type</button> : null}
        <FieldError name="data.unitTypes" />
      </div>

      <MediaField name="project.brochureUrl" label="Brochure (PDF)" kind="document" multiple={false} hint="Visitors get it after leaving their name and a phone number or email." defaultValue={data.brochureUrl ? [data.brochureUrl] : []} />
      <MediaField name="project.images" label="Gallery photos" kind="image" defaultValue={data.images ?? []} />
      <MediaField name="project.floorPlans" label="Floor plans" defaultValue={data.floorPlans ?? []} />
      <MediaField name="project.videoUrl" label="Video" kind="video" multiple={false} wide={false} hint="A YouTube or Vimeo link, or upload an MP4." defaultValue={data.videoUrl ? [data.videoUrl] : []} />
      <label className="field wide"><span>Amenities</span><textarea name="project.amenities" rows={2} defaultValue={(data.amenities ?? []).join('\n')} /><small>One per line.</small></label>
    </fieldset>
  );
}
