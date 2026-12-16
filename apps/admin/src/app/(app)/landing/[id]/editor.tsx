'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BUTTON_SHAPES, DEFAULT_BRANDING, LANDING_FONTS, LANDING_FONT_LABELS, LANDING_LIMITS, LANDING_SECTION_INFO, PURPOSES,
  starterSection, type LandingContent, type LandingSection, type LandingSectionType,
} from '@re/shared';
import type { FormState } from '@/lib/actions';
import { landingPreviewToken, saveLandingPage } from '../actions';
import { Check, Choice, Segmented, Text, Upload, type Data } from './fields';
import { Library } from './library';
import { PagesPanel } from './pages-panel';
import { Preview, type Device } from './preview';
import { ACTION_LABEL, SectionFields, type Options } from './section-fields';
import { StyleFields } from './style-fields';

const newId = () => Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);
const PURPOSE_LABEL: Record<string, string> = { sale: 'Buyers', rent: 'Tenants', off_plan: 'Off-plan buyers' };
const SHAPE_LABEL: Record<string, string> = { square: 'Square', rounded: 'Rounded', pill: 'Pill' };
type Tab = 'sections' | 'design' | 'pages' | 'settings';
interface Doc { name: string; slug: string; content: LandingContent }

/** Amenities are typed one per line; blank lines are dropped before the page is sent or previewed. */
function tidy(c: LandingContent): LandingContent {
  const fix = (list: LandingSection[]) => list.map((s) => (s.type === 'amenities' ? { ...s, data: { ...s.data, items: s.data.items.map((x) => x.trim()).filter(Boolean) } } : s));
  return { ...c, sections: fix(c.sections), ...(c.pages ? { pages: c.pages.map((p) => ({ ...p, sections: fix(p.sections) })) } : {}) };
}

/** Which tab, extra page and section an API field error belongs to. */
function placeOf(field: string, c: LandingContent): { tab: Tab; page?: string; section?: string } {
  const sub = /^content\.pages\.(\d+)\.sections\.(\d+)\./.exec(field);
  if (sub) {
    const p = c.pages?.[Number(sub[1])];
    return { tab: 'sections', page: p?.id, section: p?.sections[Number(sub[2])]?.id };
  }
  const home = /^content\.sections\.(\d+)\./.exec(field);
  if (home) return { tab: 'sections', page: '', section: c.sections[Number(home[1])]?.id };
  if (field.startsWith('content.branding') || field.startsWith('content.tracking')) return { tab: 'design' };
  if (field.startsWith('content.pages') || field.startsWith('content.afterEnquiry')) return { tab: 'pages' };
  return { tab: 'settings' };
}

/**
 * The landing site builder: the page's sections (and its extra pages' sections) on the left, the live
 * preview on the right. Every change shows in the preview at once; Save sends the whole draft, which the
 * API checks section by section. Undo and redo cover everything since the page was opened.
 */
export function LandingEditor({ id, name, slug, content, options, previewSrc }: {
  id: string; name: string; slug: string; content: LandingContent; options: Options; previewSrc: string;
}) {
  const start: Doc = { name, slug, content: { ...content, branding: { ...DEFAULT_BRANDING, ...content.branding } } };
  const [hist, setHist] = useState<{ past: Doc[]; now: Doc; future: Doc[] }>({ past: [], now: start, future: [] });
  const last = useRef(0);
  const doc = hist.now;
  const c = doc.content;

  // Changes within a moment of each other (typing a word) undo together.
  const change = useCallback((fn: (d: Doc) => Doc) => {
    const t = Date.now();
    const group = t - last.current < 800;
    last.current = t;
    setHist((h) => ({ past: group && h.past.length ? h.past : [...h.past, h.now].slice(-100), now: fn(h.now), future: [] }));
  }, []);
  const undo = useCallback(() => {
    last.current = 0;
    setHist((h) => (h.past.length ? { past: h.past.slice(0, -1), now: h.past[h.past.length - 1], future: [h.now, ...h.future] } : h));
  }, []);
  const redo = useCallback(() => {
    last.current = 0;
    setHist((h) => (h.future.length ? { past: [...h.past, h.now], now: h.future[0], future: h.future.slice(1) } : h));
  }, []);
  const setContent = (fn: (c: LandingContent) => LandingContent) => change((d) => ({ ...d, content: fn(d.content) }));

  const [tab, setTab] = useState<Tab>('sections');
  const [pageId, setPageId] = useState(''); // '' = the home page
  const [open, setOpen] = useState<string | null>(c.sections[0]?.id ?? null);
  const [part, setPart] = useState<'content' | 'style'>('content');
  const [library, setLibrary] = useState<{ at: number } | null>(null);
  const [device, setDevice] = useState<Device>('desktop');
  const [src, setSrc] = useState(previewSrc);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<FormState>({});

  const tidied = useMemo(() => tidy(c), [c]);
  const payload = JSON.stringify({ name: doc.name, slug: doc.slug, content: tidied });
  const [savedJson, setSavedJson] = useState(payload);
  const dirty = payload !== savedJson;

  // The extra page being edited ('' = home), its sections, and where its errors are filed.
  const pageIndex = pageId ? (c.pages ?? []).findIndex((p) => p.id === pageId) : -1;
  const page = pageIndex >= 0 ? c.pages![pageIndex] : undefined;
  const sections = page ? page.sections : c.sections;
  const at = page ? `pages.${pageIndex}.sections` : 'sections';
  const err = (path: string) => errors[`content.${path}`];
  const setSections = (next: LandingSection[]) =>
    setContent((x) => (page ? { ...x, pages: x.pages!.map((p) => (p.id === page.id ? { ...p, sections: next } : p)) } : { ...x, sections: next }));
  const setSection = (i: number, next: Partial<LandingSection>) => setSections(sections.map((s, k) => (k === i ? ({ ...s, ...next } as LandingSection) : s)));
  const move = (i: number, d: number) => {
    const next = [...sections];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    setSections(next);
  };
  const insert = (type: LandingSectionType, i: number) => {
    const s = starterSection(type, newId());
    setSections([...sections.slice(0, i), s, ...sections.slice(i)]);
    setOpen(s.id);
    setPart('content');
  };
  const duplicate = (i: number) => {
    const copy = { ...structuredClone(sections[i]), id: newId() };
    setSections([...sections.slice(0, i + 1), copy, ...sections.slice(i + 1)]);
    setOpen(copy.id);
  };

  const b = c.branding;
  const setB = (k: keyof typeof b) => (v: unknown) => setContent((x) => ({ ...x, branding: { ...x.branding, [k]: v === '' ? undefined : v } }));
  const setSeo = (k: keyof LandingContent['seo']) => (v: unknown) => setContent((x) => ({ ...x, seo: { ...x.seo, [k]: v === '' ? undefined : v } }));

  // Opens a section wherever it is (home or an extra page), from the preview or an error.
  const reveal = useCallback((sectionId: string) => {
    const home = c.sections.some((s) => s.id === sectionId);
    const sub = c.pages?.find((p) => p.sections.some((s) => s.id === sectionId));
    if (!home && !sub) return;
    setTab('sections');
    setPageId(home ? '' : sub!.id);
    setOpen(sectionId);
    window.setTimeout(() => document.getElementById(`lp-s-${sectionId}`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 50);
  }, [c]);

  async function save() {
    if (saving) return;
    setSaving(true);
    const fd = new FormData();
    fd.set('id', id);
    fd.set('payload', payload);
    const sent = payload;
    const r = await saveLandingPage({}, fd).catch(() => ({ error: 'Couldn’t reach the server. Check your connection and try again.' }) as FormState);
    setSaving(false);
    setResult(r);
    setErrors(r.fields ?? {});
    if (!r.error) return setSavedJson(sent);
    const first = Object.keys(r.fields ?? {})[0];
    if (first) {
      const where = placeOf(first, c);
      setTab(where.tab);
      if (where.page !== undefined) setPageId(where.page);
      if (where.section) {
        setOpen(where.section);
        setPart(/\.style\.|\.navLabel/.test(first) ? 'style' : 'content');
      }
    }
  }
  const saveRef = useRef(save);
  saveRef.current = save;

  // Ctrl/Cmd+S saves; Ctrl/Cmd+Z and Shift+Z (or Y) undo and redo, except while typing in a field.
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return;
      const k = e.key.toLowerCase();
      if (k === 's') {
        e.preventDefault();
        void saveRef.current();
        return;
      }
      const typing = (e.target as HTMLElement).closest?.('input, textarea, select, [contenteditable]');
      if (typing) return;
      if (k === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
      if ((k === 'z' && e.shiftKey) || k === 'y') { e.preventDefault(); redo(); }
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [undo, redo]);

  // Unsaved changes: the browser asks before closing or reloading, and links inside the admin ask too.
  useEffect(() => {
    if (!dirty) return;
    const before = (e: BeforeUnloadEvent) => e.preventDefault();
    const click = (e: MouseEvent) => {
      const a = (e.target as HTMLElement).closest?.('a[href]') as HTMLAnchorElement | null;
      if (!a || a.target === '_blank' || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey) return;
      if (!window.confirm('You have unsaved changes. Leave without saving them?')) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener('beforeunload', before);
    document.addEventListener('click', click, true);
    return () => {
      window.removeEventListener('beforeunload', before);
      document.removeEventListener('click', click, true);
    };
  }, [dirty]);

  // Preview links last 30 minutes; a fresh one is fetched before that, and the preview reloads with it.
  useEffect(() => {
    const t = window.setInterval(async () => {
      const r = await landingPreviewToken(id).catch(() => null);
      if (r?.token) setSrc(`${new URL(previewSrc).origin}/landing-preview/live?token=${encodeURIComponent(r.token)}`);
    }, 25 * 60 * 1000);
    return () => window.clearInterval(t);
  }, [id, previewSrc]);

  const errorsIn = (t: Tab) => Object.keys(errors).filter((f) => placeOf(f, c).tab === t).length;
  const status = saving ? 'Saving…' : result.error && !dirty ? result.error : dirty ? 'Unsaved changes' : result.ok ? 'Saved to the draft' : 'All changes saved to the draft';

  return (
    <div className="lp-builder">
      <div className="lp-edit">
        <div className="lp-toolbar">
          <div className="lp-history">
            <button type="button" className="btn ghost small" onClick={undo} disabled={!hist.past.length} title="Undo (Ctrl+Z)" aria-label="Undo">↶</button>
            <button type="button" className="btn ghost small" onClick={redo} disabled={!hist.future.length} title="Redo (Ctrl+Shift+Z)" aria-label="Redo">↷</button>
          </div>
          <span className={`lp-status ${result.error && !dirty ? 'err' : dirty ? 'warn' : 'muted'}`} role="status">{status}</span>
          <button type="button" className="btn primary small" onClick={save} disabled={saving || !dirty} title="Save (Ctrl+S)">{saving ? 'Saving…' : 'Save draft'}</button>
        </div>

        <nav className="lp-tabs" role="tablist">
          {(['sections', 'design', 'pages', 'settings'] as Tab[]).map((t) => (
            <button key={t} type="button" role="tab" aria-selected={tab === t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>
              {{ sections: 'Sections', design: 'Design', pages: 'Pages', settings: 'Settings' }[t]}
              {errorsIn(t) ? <span className="chip danger">{errorsIn(t)}</span> : null}
            </button>
          ))}
        </nav>

        <div className="lp-pane">
          {tab === 'sections' ? (
            <>
              {c.pages?.length ? (
                <Choice
                  label="Editing"
                  value={pageId}
                  options={[['', 'Home page (/)'], ...c.pages.map((p) => [p.id, `${p.title} (/${p.path})`] as [string, string])]}
                  onChange={(v) => { setPageId(v); setOpen(null); }}
                />
              ) : null}
              <ol className="lp-sections">
                {sections.map((s, i) => {
                  const isOpen = open === s.id;
                  const problems = Object.keys(errors).some((f) => f.startsWith(`content.${at}.${i}.`));
                  return (
                    <li key={s.id} id={`lp-s-${s.id}`} className={`lp-section${s.hidden ? ' hidden' : ''}${problems ? ' has-error' : ''}${isOpen ? ' open' : ''}`}>
                      <div className="lp-section-head">
                        <button type="button" className="lp-section-title" onClick={() => setOpen(isOpen ? null : s.id)} aria-expanded={isOpen}>
                          <b>{LANDING_SECTION_INFO[s.type].label}</b>
                          <span className="muted">{(s.data as Data).heading || ''}{s.hidden ? ' · hidden' : ''}{s.navLabel ? ` · menu: ${s.navLabel}` : ''}</span>
                        </button>
                        <div className="actions">
                          <button type="button" className="btn ghost small" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Move up" title="Move up">↑</button>
                          <button type="button" className="btn ghost small" disabled={i === sections.length - 1} onClick={() => move(i, 1)} aria-label="Move down" title="Move down">↓</button>
                          <button type="button" className="btn ghost small" onClick={() => duplicate(i)} disabled={sections.length >= LANDING_LIMITS.sections} aria-label="Duplicate" title="Duplicate">⧉</button>
                          <button type="button" className="btn ghost small" onClick={() => setSection(i, { hidden: !s.hidden || undefined })} title={s.hidden ? 'Show on the page' : 'Hide from the page'}>{s.hidden ? 'Show' : 'Hide'}</button>
                          <button type="button" className="btn ghost small" onClick={() => window.confirm(`Remove this ${LANDING_SECTION_INFO[s.type].label.toLowerCase()} section?`) && setSections(sections.filter((_, k) => k !== i))} aria-label="Remove" title="Remove">✕</button>
                        </div>
                      </div>
                      {isOpen ? (
                        <div className="lp-section-body">
                          <div className="lp-subtabs">
                            <button type="button" className={part === 'content' ? 'on' : ''} onClick={() => setPart('content')}>Content</button>
                            <button type="button" className={part === 'style' ? 'on' : ''} onClick={() => setPart('style')}>Style and menu</button>
                          </div>
                          <div className="form cols">
                            {part === 'content' ? (
                              <>
                                <p className="muted small wide">{LANDING_SECTION_INFO[s.type].help}</p>
                                <SectionFields s={s} set={(data) => setSection(i, { data } as Partial<LandingSection>)} err={(f) => err(`${at}.${i}.data.${f}`)} options={options} />
                              </>
                            ) : (
                              <StyleFields s={s} set={(next) => setSection(i, next)} err={(f) => err(`${at}.${i}.${f}`)} />
                            )}
                          </div>
                          <button type="button" className="btn small lp-add-below" disabled={sections.length >= LANDING_LIMITS.sections} onClick={() => setLibrary({ at: i + 1 })}>+ Add a section below</button>
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ol>
              {sections.length < LANDING_LIMITS.sections ? (
                <button type="button" className="btn lp-add" onClick={() => setLibrary({ at: sections.length })}>+ Add a section</button>
              ) : <p className="muted small">A page can have up to {LANDING_LIMITS.sections} sections.</p>}
              {err(at) ? <small className="field-error">{err(at)}</small> : null}
            </>
          ) : null}

          {tab === 'design' ? (
            <div className="form cols">
              <Text label="Site name" value={b.siteName} onChange={setB('siteName')} max={120} error={err('branding.siteName')} hint="Shown in the header when there’s no logo. Left empty, the brokerage’s name is used." />
              <Upload label="Logo" value={b.logo} onChange={setB('logo')} error={err('branding.logo')} />
              {(['primaryColor', 'backgroundColor', 'textColor'] as const).map((k) => (
                <label className="field" key={k}>
                  <span>{{ primaryColor: 'Main colour', backgroundColor: 'Background', textColor: 'Text' }[k]}</span>
                  <span className="lp-color"><input type="color" value={b[k] ?? '#000000'} onChange={(e) => setB(k)(e.target.value)} /><code>{b[k]}</code></span>
                  {err(`branding.${k}`) ? <small className="field-error">{err(`branding.${k}`)}</small> : null}
                </label>
              ))}
              <Choice label="Font" value={b.font ?? 'jakarta'} options={LANDING_FONTS.map((f) => [f, LANDING_FONT_LABELS[f]] as [string, string])} onChange={setB('font')} wide />
              <Segmented label="Buttons" value={b.buttonShape ?? 'square'} options={BUTTON_SHAPES.map((s) => [s, SHAPE_LABEL[s]] as [string, string])} onChange={setB('buttonShape')} />
              <h4 className="wide">Header button</h4>
              <Text label="Label" value={b.headerButton?.label} onChange={(v) => setB('headerButton')(v ? { action: 'enquiry', ...b.headerButton, label: v } : '')} max={LANDING_LIMITS.buttonLabel} wide={false} error={err('branding.headerButton.label')} hint="Left empty, the header shows the phone number." placeholder="Register interest" />
              {b.headerButton ? (
                <>
                  <Choice label="Does" value={b.headerButton.action} options={Object.entries(ACTION_LABEL) as [string, string][]} onChange={(v) => setB('headerButton')({ ...b.headerButton, action: v })} />
                  {b.headerButton.action === 'link' ? <Text label="Link" value={b.headerButton.link} onChange={(v) => setB('headerButton')({ ...b.headerButton, link: v || undefined })} max={1000} error={err('branding.headerButton.link')} placeholder="https://…" /> : null}
                </>
              ) : null}
              <h4 className="wide">Contact</h4>
              <Text label="Phone" value={b.phone} onChange={setB('phone')} max={30} wide={false} error={err('branding.phone')} hint="Left empty, the brokerage’s number is used." />
              <Text label="WhatsApp" value={b.whatsapp} onChange={setB('whatsapp')} max={30} wide={false} error={err('branding.whatsapp')} hint="Left empty, the brokerage’s WhatsApp is used." />
              <h4 className="wide">Ad tracking</h4>
              <Check
                label="Load the brokerage’s ad pixels and cookie banner on this page"
                checked={!c.tracking?.off}
                onChange={(on) => setContent((x) => ({ ...x, tracking: on ? undefined : { off: true } }))}
              />
              <small className="muted wide">Set up in Settings → Tracking. Leads from this page count as ad conversions.</small>
            </div>
          ) : null}

          {tab === 'pages' ? (
            <PagesPanel
              c={c}
              set={(next) => setContent((x) => ({ ...x, ...next }))}
              err={err}
              makeId={newId}
              onEdit={(path) => { const p = c.pages?.find((x) => x.path === path); setPageId(p?.id ?? ''); setOpen(p?.sections[0]?.id ?? null); setTab('sections'); }}
            />
          ) : null}

          {tab === 'settings' ? (
            <div className="form cols">
              <h4 className="wide">Page</h4>
              <label className="field"><span>Name</span><input value={doc.name} onChange={(e) => { const v = e.target.value; change((d) => ({ ...d, name: v })); }} required minLength={2} maxLength={160} />{errors.name ? <small className="field-error">{errors.name}</small> : null}</label>
              <label className="field"><span>Short name</span><input value={doc.slug} onChange={(e) => { const v = e.target.value.toLowerCase(); change((d) => ({ ...d, slug: v })); }} maxLength={150} pattern="[a-z0-9]+(-[a-z0-9]+)*" title="Lower-case words joined by dashes" /><small>For your team only.</small>{errors.slug ? <small className="field-error">{errors.slug}</small> : null}</label>
              <h4 className="wide">Search engines and sharing</h4>
              <Text label="Title" value={c.seo.title} onChange={setSeo('title')} max={70} error={err('seo.title')} hint="Shown in Google and on the browser tab. Up to 70 characters." />
              <Text label="Description" area rows={3} value={c.seo.description} onChange={setSeo('description')} max={160} error={err('seo.description')} hint="Shown under the title in Google. Up to 160 characters." />
              <Upload label="Sharing image" value={c.seo.image} onChange={setSeo('image')} hint="Shown when the link is shared on WhatsApp or social media." error={err('seo.image')} />
              <Check label="Keep this site out of Google" checked={!!c.seo.noindex} onChange={(v) => setSeo('noindex')(v || undefined)} />
              <h4 className="wide">Enquiries</h4>
              <Text label="Email enquiries to" type="email" value={c.enquiryEmail} onChange={(v) => setContent((x) => ({ ...x, enquiryEmail: v || undefined }))} max={254} error={err('enquiryEmail')} hint="Every enquiry also comes in as a lead. Leave empty for leads only." />
              <Choice label="Leads are for" value={c.leads?.purpose ?? ''} options={[['', 'Not set'], ...PURPOSES.map((p) => [p, PURPOSE_LABEL[p] ?? p] as [string, string])]} onChange={(v) => setContent((x) => ({ ...x, leads: { ...x.leads, purpose: (v || undefined) as never } }))} />
              <Choice label="Area" value={c.leads?.areaSlug ?? ''} options={[['', 'Not set'], ...options.areas.map((a) => [a.slug, a.name] as [string, string])]} onChange={(v) => setContent((x) => ({ ...x, leads: { ...x.leads, areaSlug: v || undefined } }))} hint="Leads go to the team that covers this area, like other website leads." />
            </div>
          ) : null}
        </div>
      </div>

      <div className="lp-view">
        <div className="lp-viewbar">
          <span className="muted small">{page ? `/${page.path}` : 'Home page'} · live preview of your unsaved changes</span>
          <div className="lp-seg" role="radiogroup" aria-label="Preview size">
            {(['desktop', 'tablet', 'phone'] as Device[]).map((d) => (
              <button key={d} type="button" role="radio" aria-checked={device === d} className={device === d ? 'on' : ''} onClick={() => setDevice(d)}>{{ desktop: 'Desktop', tablet: 'Tablet', phone: 'Phone' }[d]}</button>
            ))}
          </div>
        </div>
        <Preview src={src} content={tidied} path={page?.path ?? ''} selected={tab === 'sections' && open ? open : undefined} device={device} onSelect={reveal} />
      </div>

      {library ? (
        <Library
          where={page ? `On “${page.title}”, at position ${library.at + 1}` : `On the home page, at position ${library.at + 1}`}
          onPick={(t) => insert(t, library.at)}
          onClose={() => setLibrary(null)}
        />
      ) : null}
    </div>
  );
}
