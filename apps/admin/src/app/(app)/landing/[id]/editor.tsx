'use client';

import { useState } from 'react';
import {
  DEFAULT_BRANDING, HERO_ACTIONS, LANDING_FONTS, LANDING_FONT_LABELS, LANDING_LIMITS, LANDING_SECTION_INFO, LANDING_SECTION_TYPES, PURPOSES, UPLOAD_RULES,
  starterSection, type LandingContent, type LandingSection, type LandingSectionType,
} from '@re/shared';
import { ActionForm, FieldError, Submit } from '@/components/forms';
import { saveLandingPage } from '../actions';

const newId = () => Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);
const ACCEPT = { image: UPLOAD_RULES.image.types.join(','), video: UPLOAD_RULES.video.types.join(',') };
const PURPOSE_LABEL: Record<string, string> = { sale: 'Buyers', rent: 'Tenants', off_plan: 'Off-plan buyers' };
const ACTION_LABEL: Record<string, string> = { enquiry: 'Scroll to the enquiry form', whatsapp: 'Open WhatsApp', call: 'Call', link: 'Open a link' };

type Data = Record<string, any>;

/** An address field that can also be filled by uploading a file (photo or video). */
function Upload({ label, value, onChange, kind = 'image', hint, error }: { label: string; value?: string; onChange: (v: string) => void; kind?: 'image' | 'video'; hint?: string; error?: string }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  async function send(file?: File) {
    if (!file) return;
    setBusy(true);
    setProblem('');
    const form = new FormData();
    form.append('file', file);
    form.append('kind', kind);
    const res = await fetch('/api/media', { method: 'POST', body: form });
    const body = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setProblem(body.message ?? 'Upload failed');
    onChange(body.url);
  }
  return (
    <div className="field wide">
      <span>{label}</span>
      <div className="lp-upload">
        <input value={value ?? ''} onChange={(e) => onChange(e.target.value)} maxLength={1000} placeholder={kind === 'video' ? 'https://www.youtube.com/watch?v=… or upload' : 'https://… or upload'} />
        <label className="btn small">
          {busy ? 'Uploading…' : 'Upload'}
          <input type="file" hidden accept={ACCEPT[kind]} disabled={busy} onChange={(e) => send(e.target.files?.[0])} />
        </label>
      </div>
      {kind === 'image' && value ? /* eslint-disable-next-line @next/next/no-img-element */ <img className="lp-thumb" src={value} alt="" /> : null}
      {hint ? <small>{hint}</small> : null}
      {problem ? <small className="field-error">{problem}</small> : null}
      {error ? <small className="field-error">{error}</small> : null}
    </div>
  );
}

function Text({ label, value, onChange, max, area, hint, error, wide = true, type = 'text', placeholder }: { label: string; value?: string | number; onChange: (v: string) => void; max: number; area?: boolean; hint?: string; error?: string; wide?: boolean; type?: string; placeholder?: string }) {
  return (
    <label className={`field${wide ? ' wide' : ''}`}>
      <span>{label}</span>
      {area ? <textarea value={value ?? ''} maxLength={max} rows={4} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />
        : <input type={type} value={value ?? ''} maxLength={max} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} step={type === 'number' ? 'any' : undefined} />}
      {hint ? <small>{hint}</small> : null}
      {error ? <small className="field-error">{error}</small> : null}
    </label>
  );
}

/** Rows of a list (highlights, steps, questions…) with add, remove and move. */
function Rows<T>({ items, onChange, blank, max, add, render }: { items: T[]; onChange: (v: T[]) => void; blank: T; max: number; add: string; render: (item: T, set: (v: T) => void, i: number) => React.ReactNode }) {
  const move = (i: number, d: number) => {
    const next = [...items];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    onChange(next);
  };
  return (
    <div className="wide lp-rows">
      {items.map((it, i) => (
        <div className="lp-row" key={i}>
          <div className="lp-row-fields">{render(it, (v) => onChange(items.map((x, k) => (k === i ? v : x))), i)}</div>
          <div className="lp-row-tools">
            <button type="button" className="btn ghost small" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Move up">↑</button>
            <button type="button" className="btn ghost small" disabled={i === items.length - 1} onClick={() => move(i, 1)} aria-label="Move down">↓</button>
            <button type="button" className="btn ghost small" onClick={() => onChange(items.filter((_, k) => k !== i))} aria-label="Remove">✕</button>
          </div>
        </div>
      ))}
      {items.length < max ? <button type="button" className="btn small" onClick={() => onChange([...items, structuredClone(blank)])}>{add}</button> : null}
    </div>
  );
}

function SectionFields({ s, set, err }: { s: LandingSection; set: (d: Data) => void; err: (f: string) => string | undefined }) {
  const d = s.data as Data;
  const put = (k: string) => (v: unknown) => set({ ...d, [k]: v === '' ? undefined : v });
  const L = LANDING_LIMITS;
  const heading = <Text label="Heading" value={d.heading} onChange={put('heading')} max={L.heading} error={err('heading')} />;
  switch (s.type) {
    case 'hero':
      return (
        <>
          <Text label="Headline" value={d.heading} onChange={put('heading')} max={L.heading} error={err('heading')} />
          <Text label="Line under the headline" value={d.subheading} onChange={put('subheading')} max={L.subheading} error={err('subheading')} />
          <Upload label="Background photo" value={d.image} onChange={put('image')} error={err('image')} />
          <Upload label="Background video (optional)" kind="video" value={d.video} onChange={put('video')} hint="An uploaded .mp4 plays silently behind the headline. YouTube links can’t play as a background: use the Video section for those." error={err('video')} />
          <Text label="Button" value={d.buttonLabel} onChange={put('buttonLabel')} max={L.buttonLabel} wide={false} error={err('buttonLabel')} placeholder="Register your interest" />
          <label className="field">
            <span>Button does</span>
            <select value={d.buttonAction ?? 'enquiry'} onChange={(e) => put('buttonAction')(e.target.value)}>
              {HERO_ACTIONS.map((a) => <option key={a} value={a}>{ACTION_LABEL[a]}</option>)}
            </select>
          </label>
          {d.buttonAction === 'link' ? <Text label="Link" value={d.buttonLink} onChange={put('buttonLink')} max={1000} error={err('buttonLink')} placeholder="https://…" /> : null}
        </>
      );
    case 'highlights':
      return (
        <>
          {heading}
          <Rows items={d.items ?? []} onChange={put('items')} blank={{ value: '', label: '' }} max={L.highlights} add="Add a highlight" render={(it: Data, setIt, i) => (
            <>
              <Text label="Figure" value={it.value} onChange={(v) => setIt({ ...it, value: v })} max={L.highlightText} wide={false} error={err(`items.${i}.value`)} placeholder="AED 1.2M" />
              <Text label="What it is" value={it.label} onChange={(v) => setIt({ ...it, label: v })} max={L.highlightText} wide={false} error={err(`items.${i}.label`)} placeholder="Starting price" />
            </>
          )} />
        </>
      );
    case 'about':
      return (
        <>
          {heading}
          <Text label="Text" area value={d.body} onChange={put('body')} max={L.body} hint="Leave an empty line between paragraphs." error={err('body')} />
          <Upload label="Photo" value={d.image} onChange={put('image')} error={err('image')} />
          <label className="field">
            <span>Photo on the</span>
            <select value={d.imageSide ?? 'right'} onChange={(e) => put('imageSide')(e.target.value)}><option value="right">Right</option><option value="left">Left</option></select>
          </label>
        </>
      );
    case 'gallery':
      return (
        <>
          {heading}
          <Rows items={d.images ?? []} onChange={put('images')} blank={{ url: '' }} max={L.galleryImages} add="Add a photo" render={(it: Data, setIt, i) => (
            <Upload label={`Photo ${i + 1}`} value={it.url} onChange={(v) => setIt({ ...it, url: v })} error={err(`images.${i}.url`)} />
          )} />
          {err('images') ? <small className="field-error wide">{err('images')}</small> : null}
        </>
      );
    case 'video':
      return (
        <>
          {heading}
          <Upload label="Video" kind="video" value={d.url} onChange={(v) => set({ ...d, url: v })} hint="A YouTube or Vimeo link, or upload an .mp4 (up to 200 MB)." error={err('url')} />
          <Text label="Text under the video" area value={d.text} onChange={put('text')} max={L.body} error={err('text')} />
        </>
      );
    case 'payment_plan': {
      const total = (d.steps ?? []).reduce((sum: number, st: Data) => sum + (Number(st.percent) || 0), 0);
      return (
        <>
          {heading}
          <Text label="Text" value={d.text} onChange={put('text')} max={L.subheading} error={err('text')} />
          <Rows items={d.steps ?? []} onChange={put('steps')} blank={{ label: '', percent: 0 }} max={12} add="Add a step" render={(it: Data, setIt, i) => (
            <>
              <Text label="Step" value={it.label} onChange={(v) => setIt({ ...it, label: v })} max={80} wide={false} error={err(`steps.${i}.label`)} />
              <Text label="%" type="number" value={it.percent} onChange={(v) => setIt({ ...it, percent: v === '' ? 0 : Number(v) })} max={6} wide={false} error={err(`steps.${i}.percent`)} />
              <Text label="When" value={it.milestone} onChange={(v) => setIt({ ...it, milestone: v || undefined })} max={120} wide={false} error={err(`steps.${i}.milestone`)} placeholder="On handover" />
            </>
          )} />
          <small className={`wide ${total === 100 ? 'muted' : 'field-error'}`}>Adds up to {total}%{total === 100 ? '' : ' (must be 100%)'}.</small>
          {err('steps') ? <small className="field-error wide">{err('steps')}</small> : null}
        </>
      );
    }
    case 'amenities':
      return (
        <>
          {heading}
          <Text label="Amenities, one per line" area value={(d.items ?? []).join('\n')} onChange={(v) => set({ ...d, items: v.split('\n') })} hint="Empty lines are left out when you save."  max={L.amenities * (L.amenity + 1)} error={err('items')} />
        </>
      );
    case 'map':
      return (
        <>
          {heading}
          <Text label="Latitude" type="number" value={d.latitude} onChange={(v) => set({ ...d, latitude: v === '' ? undefined : Number(v) })} max={20} wide={false} error={err('latitude')} placeholder="25.0800" />
          <Text label="Longitude" type="number" value={d.longitude} onChange={(v) => set({ ...d, longitude: v === '' ? undefined : Number(v) })} max={20} wide={false} error={err('longitude')} placeholder="55.1400" />
          <Text label="Zoom (3 to 18)" type="number" value={d.zoom} onChange={(v) => set({ ...d, zoom: v === '' ? undefined : Number(v) })} max={2} wide={false} error={err('zoom')} />
          <small className="muted wide">In Google Maps, right-click the spot and click the numbers at the top to copy them.</small>
          <Text label="Address" value={d.address} onChange={put('address')} max={L.subheading} error={err('address')} />
          <Rows items={d.nearby ?? []} onChange={put('nearby')} blank={{ place: '', time: '' }} max={L.nearby} add="Add a place nearby" render={(it: Data, setIt, i) => (
            <>
              <Text label="Place" value={it.place} onChange={(v) => setIt({ ...it, place: v })} max={80} wide={false} error={err(`nearby.${i}.place`)} placeholder="Dubai Marina Mall" />
              <Text label="Distance" value={it.time} onChange={(v) => setIt({ ...it, time: v })} max={40} wide={false} error={err(`nearby.${i}.time`)} placeholder="5 min drive" />
            </>
          )} />
        </>
      );
    case 'faq':
      return (
        <>
          {heading}
          <Rows items={d.items ?? []} onChange={put('items')} blank={{ question: '', answer: '' }} max={L.faq} add="Add a question" render={(it: Data, setIt, i) => (
            <>
              <Text label="Question" value={it.question} onChange={(v) => setIt({ ...it, question: v })} max={L.question} error={err(`items.${i}.question`)} />
              <Text label="Answer" area value={it.answer} onChange={(v) => setIt({ ...it, answer: v })} max={L.answer} error={err(`items.${i}.answer`)} />
            </>
          )} />
        </>
      );
    case 'enquiry':
      return (
        <>
          {heading}
          <Text label="Text" area value={d.text} onChange={put('text')} max={L.subheading} error={err('text')} />
          <Text label="Button" value={d.buttonLabel} onChange={put('buttonLabel')} max={L.buttonLabel} wide={false} error={err('buttonLabel')} placeholder="Send" />
          <label className="check"><input type="checkbox" checked={!!d.showCall} onChange={(e) => set({ ...d, showCall: e.target.checked })} /> Show a Call button (uses the phone in Branding)</label>
          <label className="check"><input type="checkbox" checked={!!d.showWhatsapp} onChange={(e) => set({ ...d, showWhatsapp: e.target.checked })} /> Show a WhatsApp button</label>
        </>
      );
  }
}

/**
 * The page editor: sections in order (add, move, hide, remove), then branding, SEO and where enquiries
 * go. Everything is sent as one draft when you press Save; the API checks it section by section.
 */
export function LandingEditor({ id, name: initialName, slug: initialSlug, content: initial, areas }: { id: string; name: string; slug: string; content: LandingContent; areas: { slug: string; name: string }[] }) {
  const [name, setName] = useState(initialName);
  const [slug, setSlug] = useState(initialSlug);
  const [c, setC] = useState<LandingContent>(() => ({ ...initial, branding: { ...DEFAULT_BRANDING, ...initial.branding } }));
  const [open, setOpen] = useState<string | null>(initial.sections[0]?.id ?? null);
  const [adding, setAdding] = useState<LandingSectionType>('gallery');
  const [errors, setErrors] = useState<Record<string, string>>({});
  // Amenities are typed one per line, so blank lines are dropped before the page is sent.
  const payload = JSON.stringify({
    name, slug,
    content: { ...c, sections: c.sections.map((s) => (s.type === 'amenities' ? { ...s, data: { ...s.data, items: s.data.items.map((x) => x.trim()).filter(Boolean) } } : s)) },
  });
  const [savedJson, setSavedJson] = useState(payload);
  const dirty = payload !== savedJson;

  const setSections = (sections: LandingSection[]) => setC({ ...c, sections });
  const setSection = (i: number, next: Partial<LandingSection>) => setSections(c.sections.map((s, k) => (k === i ? ({ ...s, ...next } as LandingSection) : s)));
  const move = (i: number, d: number) => {
    const next = [...c.sections];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    setSections(next);
  };
  const b = c.branding;
  const setB = (k: keyof typeof b) => (v: unknown) => setC({ ...c, branding: { ...b, [k]: v === '' ? undefined : v } });
  const setSeo = (k: keyof LandingContent['seo']) => (v: unknown) => setC({ ...c, seo: { ...c.seo, [k]: v === '' ? undefined : v } });
  const err = (path: string) => errors[`content.${path}`];

  // The API's per-field errors come back through the form; they are kept here so each section can show its own.
  async function save(state: Parameters<typeof saveLandingPage>[0], fd: FormData) {
    const sent = String(fd.get('payload'));
    const r = await saveLandingPage(state, fd);
    setErrors(r.fields ?? {});
    if (!r.error) setSavedJson(sent);
    if (r.fields) {
      const first = Object.keys(r.fields).find((f) => f.startsWith('content.sections.'));
      if (first) setOpen(c.sections[Number(first.split('.')[2])]?.id ?? open);
    }
    return r;
  }

  return (
    <ActionForm action={save} className="lp-editor">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="payload" value={payload} />

      <div className="lp-savebar">
        <span className={dirty ? 'warn' : 'muted'}>{dirty ? 'Unsaved changes' : 'All changes saved to the draft'}</span>
        <Submit>Save draft</Submit>
      </div>

      <section className="panel">
        <h3>Page</h3>
        <div className="form cols">
          <label className="field"><span>Name</span><input value={name} onChange={(e) => setName(e.target.value)} required minLength={2} maxLength={160} /><FieldError name="name" /></label>
          <label className="field"><span>Short name</span><input value={slug} onChange={(e) => setSlug(e.target.value.toLowerCase())} maxLength={150} pattern="[a-z0-9]+(-[a-z0-9]+)*" title="Lower-case words joined by dashes" /><small>For your team only.</small><FieldError name="slug" /></label>
        </div>
      </section>

      <section className="panel">
        <h3>Sections <small className="muted">{c.sections.length} of {LANDING_LIMITS.sections}</small></h3>
        <ol className="lp-sections">
          {c.sections.map((s, i) => {
            const isOpen = open === s.id;
            const problems = Object.keys(errors).some((f) => f.startsWith(`content.sections.${i}.`));
            return (
              <li key={s.id} className={`lp-section${s.hidden ? ' hidden' : ''}${problems ? ' has-error' : ''}`}>
                <div className="lp-section-head">
                  <button type="button" className="lp-section-title" onClick={() => setOpen(isOpen ? null : s.id)} aria-expanded={isOpen}>
                    <b>{LANDING_SECTION_INFO[s.type].label}</b>
                    <span className="muted">{(s.data as Data).heading || ''}{s.hidden ? ' · hidden' : ''}</span>
                  </button>
                  <div className="actions">
                    <button type="button" className="btn ghost small" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Move section up">↑</button>
                    <button type="button" className="btn ghost small" disabled={i === c.sections.length - 1} onClick={() => move(i, 1)} aria-label="Move section down">↓</button>
                    <button type="button" className="btn ghost small" onClick={() => setSection(i, { hidden: !s.hidden || undefined })}>{s.hidden ? 'Show' : 'Hide'}</button>
                    <button type="button" className="btn ghost small" onClick={() => window.confirm(`Remove this ${LANDING_SECTION_INFO[s.type].label.toLowerCase()} section?`) && setSections(c.sections.filter((_, k) => k !== i))}>Remove</button>
                  </div>
                </div>
                {isOpen ? (
                  <div className="form cols lp-section-body">
                    <p className="muted small wide">{LANDING_SECTION_INFO[s.type].help}</p>
                    <SectionFields s={s} set={(data) => setSection(i, { data } as Partial<LandingSection>)} err={(f) => err(`sections.${i}.data.${f}`)} />
                  </div>
                ) : null}
              </li>
            );
          })}
        </ol>
        {c.sections.length < LANDING_LIMITS.sections ? (
          <div className="lp-add">
            <select value={adding} onChange={(e) => setAdding(e.target.value as LandingSectionType)} aria-label="Section type">
              {LANDING_SECTION_TYPES.map((t) => <option key={t} value={t}>{LANDING_SECTION_INFO[t].label}</option>)}
            </select>
            <button type="button" className="btn" onClick={() => {
              const s = starterSection(adding, newId());
              setSections([...c.sections, s]);
              setOpen(s.id);
            }}>Add section</button>
          </div>
        ) : null}
      </section>

      <section className="panel">
        <h3>Branding</h3>
        <div className="form cols">
          <Text label="Site name" value={b.siteName} onChange={setB('siteName')} max={120} wide={false} error={err('branding.siteName')} hint="Shown in the header when there’s no logo. Left empty, the brokerage’s name is used." />
          <label className="field"><span>Font</span>
            <select value={b.font ?? 'jakarta'} onChange={(e) => setB('font')(e.target.value)}>
              {LANDING_FONTS.map((f) => <option key={f} value={f}>{LANDING_FONT_LABELS[f]}</option>)}
            </select>
          </label>
          <Upload label="Logo" value={b.logo} onChange={setB('logo')} error={err('branding.logo')} />
          {(['primaryColor', 'backgroundColor', 'textColor'] as const).map((k) => (
            <label className="field" key={k}>
              <span>{{ primaryColor: 'Main colour (buttons)', backgroundColor: 'Background', textColor: 'Text' }[k]}</span>
              <span className="lp-color"><input type="color" value={b[k] ?? '#000000'} onChange={(e) => setB(k)(e.target.value)} /><code>{b[k]}</code></span>
              {err(`branding.${k}`) ? <small className="field-error">{err(`branding.${k}`)}</small> : null}
            </label>
          ))}
          <Text label="Phone" value={b.phone} onChange={setB('phone')} max={30} wide={false} error={err('branding.phone')} hint="Left empty, the brokerage’s number is used." />
          <Text label="WhatsApp" value={b.whatsapp} onChange={setB('whatsapp')} max={30} wide={false} error={err('branding.whatsapp')} hint="Left empty, the brokerage’s WhatsApp is used." />
        </div>
      </section>

      <section className="panel">
        <h3>SEO</h3>
        <div className="form cols">
          <Text label="Title" value={c.seo.title} onChange={setSeo('title')} max={70} error={err('seo.title')} hint="Shown in Google and on the browser tab. Up to 70 characters." />
          <Text label="Description" area value={c.seo.description} onChange={setSeo('description')} max={160} error={err('seo.description')} hint="Shown under the title in Google. Up to 160 characters." />
          <Upload label="Sharing image" value={c.seo.image} onChange={setSeo('image')} hint="Shown when the link is shared on WhatsApp or social media." error={err('seo.image')} />
          <label className="check wide"><input type="checkbox" checked={!!c.seo.noindex} onChange={(e) => setSeo('noindex')(e.target.checked || undefined)} /> Keep this page out of Google</label>
        </div>
      </section>

      <section className="panel">
        <h3>Enquiries</h3>
        <div className="form cols">
          <Text label="Email enquiries to" type="email" value={c.enquiryEmail} onChange={(v) => setC({ ...c, enquiryEmail: v || undefined })} max={254} error={err('enquiryEmail')} hint="Every enquiry also comes in as a lead. Leave empty for leads only." />
          <label className="field"><span>Leads are for</span>
            <select value={c.leads?.purpose ?? ''} onChange={(e) => setC({ ...c, leads: { ...c.leads, purpose: (e.target.value || undefined) as never } })}>
              <option value="">Not set</option>
              {PURPOSES.map((p) => <option key={p} value={p}>{PURPOSE_LABEL[p] ?? p}</option>)}
            </select>
          </label>
          <label className="field"><span>Area</span>
            <select value={c.leads?.areaSlug ?? ''} onChange={(e) => setC({ ...c, leads: { ...c.leads, areaSlug: e.target.value || undefined } })}>
              <option value="">Not set</option>
              {areas.map((a) => <option key={a.slug} value={a.slug}>{a.name}</option>)}
            </select>
            <small>Leads go to the team that covers this area, like other website leads.</small>
          </label>
        </div>
      </section>

      <div className="lp-savebar bottom">
        <span className={dirty ? 'warn' : 'muted'}>{dirty ? 'Unsaved changes' : 'All changes saved to the draft'}</span>
        <Submit>Save draft</Submit>
      </div>
    </ActionForm>
  );
}
