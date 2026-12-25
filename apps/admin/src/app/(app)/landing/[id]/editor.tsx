'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BUTTON_SHAPES, DEFAULT_BRANDING, LANDING_FONTS, LANDING_FONT_LABELS, LANDING_LIMITS, LANDING_SECTION_INFO, PURPOSES,
  landingChecklist, starterSection, type LandingLegal, type LandingContent, type LandingSection, type LandingSectionType,
} from '@re/shared';
import type { FormState } from '@/lib/actions';
import { discardLandingPage, landingPreviewToken, publishLandingPage, saveLandingPage } from '../actions';
import { Checklist } from './checklist';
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

const blank = (v: unknown): boolean =>
  v === undefined || v === null || v === 0 || (typeof v === 'string' && !v.trim()) || (Array.isArray(v) && v.every(blank)) || (typeof v === 'object' && !Array.isArray(v) && Object.values(v as object).every(blank));
const lines = (v: unknown) => (Array.isArray(v) ? v.map((x) => String(x).trim()).filter(Boolean) : v);
const ROWS = ['items', 'images', 'steps', 'nearby', 'facts', 'stats', 'questions'];

/** Rows nobody filled in, and empty lines in lists typed one per line, are dropped before the page is sent or previewed. */
function tidy(c: LandingContent): LandingContent {
  const fix = (sections: LandingSection[]) => sections.map((s) => {
    const data: Data = { ...s.data };
    for (const k of ROWS) if (Array.isArray(data[k])) data[k] = s.type === 'amenities' ? lines(data[k]) : data[k].filter((x: unknown) => !blank(x));
    for (const k of ['facts', 'stats', 'questions']) if (Array.isArray(data[k]) && !data[k].length) delete data[k];
    if (s.type === 'enquiry' && data.questions) data.questions = data.questions.map((q: Data) => ({ ...q, options: lines(q.options) }));
    return { ...s, data } as LandingSection;
  });
  return { ...c, sections: fix(c.sections), ...(c.pages ? { pages: c.pages.map((p) => ({ ...p, sections: fix(p.sections) })) } : {}) };
}

/** The API's wording for a field ("heading must be longer than or equal to 1 characters…"), as a person would say it. */
function friendly(message: string) {
  if (/longer than or equal to 1 |must be a string|should not be empty/.test(message)) return 'Fill this in.';
  const long = /shorter than or equal to (\d+)/.exec(message);
  if (long) return `Use ${long[1]} characters or fewer.`;
  if (/percent must/.test(message)) return 'Enter a share between 0.5 and 100.';
  if (/latitude|longitude/.test(message)) return 'Enter the number from Google Maps, like 25.0800.';
  if (/at least 1 elements/.test(message)) return 'Add at least one choice.';
  const text = message.replace(/^[a-z][A-Za-z0-9]* (must|is|has)/, 'This $1');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** The line above the editor when something was refused. Problems that sit on no field (the page's size, a section's id) are told in full. */
function problemText(message: string, fields: string[]) {
  const marked = fields.length > 0 && fields.every((f) => f !== 'content' && !/\.id$/.test(f));
  if (!marked || message.startsWith('Not ready to publish')) return message;
  return `Not saved. ${fields.length === 1 ? 'One field needs fixing: it is marked below.' : `${fields.length} fields need fixing: they are marked below.`}`;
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
export function LandingEditor({ id, name, slug, content, options, previewSrc, live, unpublished }: {
  id: string; name: string; slug: string; content: LandingContent; options: Options; previewSrc: string; live: boolean; unpublished: boolean;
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
  const [publishing, setPublishing] = useState(false);
  const [checks, setChecks] = useState(false);
  const [drag, setDrag] = useState<{ from: number; over: number } | null>(null);
  const leaving = useRef(false);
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
  const err = (path: string) => (errors[`content.${path}`] ? friendly(errors[`content.${path}`]) : undefined);
  const setSections = (next: LandingSection[]) =>
    setContent((x) => (page ? { ...x, pages: x.pages!.map((p) => (p.id === page.id ? { ...p, sections: next } : p)) } : { ...x, sections: next }));
  /** Changes the section where it is now, not where it was: an upload can finish long after it was started. */
  const setSection = (i: number, next: Partial<LandingSection>) => {
    const { id: sid } = sections[i];
    const edit = (list: LandingSection[]) => list.map((s) => (s.id === sid ? ({ ...s, ...next } as LandingSection) : s));
    setContent((x) => (page ? { ...x, pages: x.pages?.map((p) => (p.id === page.id ? { ...p, sections: edit(p.sections) } : p)) } : { ...x, sections: edit(x.sections) }));
  };
  /** Adding, moving and removing sections are undone one at a time, never together with the typing around them. */
  const rearrange = (next: LandingSection[]) => {
    last.current = 0;
    setSections(next);
    last.current = 0;
  };
  const move = (i: number, d: number) => {
    const next = [...sections];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    rearrange(next);
  };
  /** Drops the dragged section where another one is. */
  const drop = () => {
    if (drag && drag.from !== drag.over) {
      const next = [...sections];
      const [s] = next.splice(drag.from, 1);
      next.splice(drag.over, 0, s);
      rearrange(next);
    }
    setDrag(null);
  };
  const insert = (type: LandingSectionType, i: number) => {
    const s = starterSection(type, newId());
    rearrange([...sections.slice(0, i), s, ...sections.slice(i)]);
    setOpen(s.id);
    setPart('content');
  };
  const duplicate = (i: number) => {
    const copy = { ...structuredClone(sections[i]), id: newId() };
    rearrange([...sections.slice(0, i + 1), copy, ...sections.slice(i + 1)]);
    setOpen(copy.id);
  };

  const b = c.branding;
  const setB = (k: keyof typeof b) => (v: unknown) => setContent((x) => ({ ...x, branding: { ...x.branding, [k]: v === '' ? undefined : v } }));
  const setSeo = (k: keyof LandingContent['seo']) => (v: unknown) => setContent((x) => ({ ...x, seo: { ...x.seo, [k]: v === '' ? undefined : v } }));

  const setLegal = (k: keyof LandingLegal) => (v: string) => setContent((x) => ({ ...x, legal: { ...x.legal, [k]: v || undefined } }));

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

  /** Shows what the API refused: the message in the toolbar, and the first field it is about. */
  function showProblems(r: FormState) {
    setResult(r);
    setErrors(r.fields ?? {});
    const first = Object.keys(r.fields ?? {})[0];
    if (!first) return;
    const where = placeOf(first, tidied);
    setTab(where.tab);
    if (where.page !== undefined) setPageId(where.page);
    if (where.section) {
      setOpen(where.section);
      setPart(/\.style\.|\.navLabel/.test(first) ? 'style' : 'content');
      const at = where.section;
      window.setTimeout(() => (document.querySelector(`#lp-s-${at} .field-error`) ?? document.getElementById(`lp-s-${at}`))?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 80);
    }
  }

  async function save(): Promise<boolean> {
    if (saving) return false;
    setSaving(true);
    // The editor now holds what is sent, so the problems the API names sit on the right rows.
    setHist((h) => ({ ...h, now: { ...h.now, content: tidied } }));
    const fd = new FormData();
    fd.set('id', id);
    fd.set('payload', payload);
    const sent = payload;
    const r = await saveLandingPage({}, fd).catch(() => ({ error: 'Couldn’t reach the server. Check your connection and try again.' }) as FormState);
    setSaving(false);
    showProblems(r);
    if (r.error) return false;
    setSavedJson(sent);
    return true;
  }

  /** Saves what isn't saved yet, then puts the page live. */
  async function publish() {
    setChecks(false);
    if (publishing) return;
    setPublishing(true);
    try {
      if (dirty && !(await save())) return;
      showProblems(await publishLandingPage(id).catch(() => ({ error: 'Couldn’t reach the server. Check your connection and try again.' }) as FormState));
    } finally {
      setPublishing(false);
    }
  }
  const checklist = useMemo(() => landingChecklist(tidied), [tidied]);

  async function discard() {
    if (!window.confirm('Throw away every change since the last publish and go back to the live version?')) return;
    const r = await discardLandingPage(id).catch(() => ({ error: 'Couldn’t reach the server. Check your connection and try again.' }) as FormState);
    if (r.error) return setResult(r);
    // The editor holds its own copy of the draft, so it starts again from the live version.
    leaving.current = true;
    window.location.reload();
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
    const before = (e: BeforeUnloadEvent) => { if (!leaving.current) e.preventDefault(); };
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
  const status = publishing ? 'Publishing…' : saving ? 'Saving…' : result.error ? (dirty ? 'Not saved' : 'Not published') : dirty ? 'Unsaved changes' : result.ok ? (result.ok.startsWith('Published') ? 'Published' : 'Saved to the draft') : 'All changes saved to the draft';

  return (
    <div className="lp-builder">
      <div className="lp-edit">
        <div className="lp-toolbar">
          <div className="lp-history">
            <button type="button" className="btn ghost small" onClick={undo} disabled={!hist.past.length} title="Undo (Ctrl+Z)" aria-label="Undo">↶</button>
            <button type="button" className="btn ghost small" onClick={redo} disabled={!hist.future.length} title="Redo (Ctrl+Shift+Z)" aria-label="Redo">↷</button>
          </div>
          <span className={`lp-status ${result.error ? 'err' : dirty ? 'warn' : 'muted'}`} role="status">{status}</span>
          <button type="button" className="btn small" onClick={() => void save()} disabled={saving || publishing || !dirty} title="Save (Ctrl+S)">Save draft</button>
          <button type="button" className="btn primary small" onClick={() => (checklist.length ? setChecks(true) : void publish())} disabled={saving || publishing || (live && !unpublished && !dirty)}>{publishing ? 'Publishing…' : live ? 'Publish changes' : 'Publish'}</button>
        </div>
        {result.error ? (
          <p className="lp-problem" role="alert">
            <span>{problemText(result.error, Object.keys(errors))}</span>
            <button type="button" className="btn ghost small" onClick={() => setResult({})} aria-label="Close">✕</button>
          </p>
        ) : null}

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
                    <li
                      key={s.id}
                      id={`lp-s-${s.id}`}
                      onDragOver={(e) => { if (drag) { e.preventDefault(); if (drag.over !== i) setDrag({ ...drag, over: i }); } }}
                      onDrop={(e) => { e.preventDefault(); drop(); }}
                      className={`lp-section${drag?.over === i && drag.from !== i ? (drag.from < i ? ' drop-after' : ' drop-before') : ''}${s.hidden ? ' hidden' : ''}${problems ? ' has-error' : ''}${isOpen ? ' open' : ''}`}>
                      <div className="lp-section-head">
                        <span className="lp-grip" draggable onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', s.id); setDrag({ from: i, over: i }); }} onDragEnd={() => setDrag(null)} title="Drag to move" aria-hidden="true">⠿</span>
                        <button type="button" className="lp-section-title" onClick={() => setOpen(isOpen ? null : s.id)} aria-expanded={isOpen}>
                          <b>{LANDING_SECTION_INFO[s.type].label}</b>
                          <span className="muted">{(s.data as Data).heading || (s.data as Data).name || ''}{s.hidden ? ' · hidden' : ''}{s.navLabel ? ` · menu: ${s.navLabel}` : ''}</span>
                        </button>
                        <div className="actions">
                          <button type="button" className="btn ghost small" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Move up" title="Move up">↑</button>
                          <button type="button" className="btn ghost small" disabled={i === sections.length - 1} onClick={() => move(i, 1)} aria-label="Move down" title="Move down">↓</button>
                          <button type="button" className="btn ghost small" onClick={() => duplicate(i)} disabled={sections.length >= LANDING_LIMITS.sections} aria-label="Duplicate" title="Duplicate">⧉</button>
                          <button type="button" className="btn ghost small" onClick={() => setSection(i, { hidden: !s.hidden || undefined })} title={s.hidden ? 'Show on the page' : 'Hide from the page'}>{s.hidden ? 'Show' : 'Hide'}</button>
                          <button type="button" className="btn ghost small" onClick={() => window.confirm(`Remove this ${LANDING_SECTION_INFO[s.type].label.toLowerCase()} section?`) && rearrange(sections.filter((_, k) => k !== i))} aria-label="Remove" title="Remove">✕</button>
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
              <Choice label="Heading font" value={b.font ?? 'jakarta'} options={LANDING_FONTS.map((f) => [f, LANDING_FONT_LABELS[f]] as [string, string])} onChange={setB('font')} wide />
              <Choice label="Text font" value={b.bodyFont ?? ''} options={[['', 'Same as the headings'], ...LANDING_FONTS.map((f) => [f, LANDING_FONT_LABELS[f]] as [string, string])]} onChange={setB('bodyFont')} wide />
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
              <Text label="WhatsApp message" value={b.whatsappText} onChange={setB('whatsappText')} max={LANDING_LIMITS.whatsappText} error={err('branding.whatsappText')} hint="Already typed when someone opens WhatsApp from this page." placeholder="Hello, I’m interested in this project." />
              <Check label="On phones, keep Call, WhatsApp and Register at the bottom of the screen" checked={!!b.mobileBar} onChange={(v) => setB('mobileBar')(v || '')} />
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
              <Choice label="Language" value={c.language ?? 'en'} options={[['en', 'English'], ['ar', 'Arabic (right to left)']]} onChange={(v) => setContent((x) => ({ ...x, language: v === 'en' ? undefined : (v as 'ar') }))} hint="For a second language, add a version on the Pages tab." />
              <h4 className="wide">Advert permit and project details</h4>
              <p className="muted small wide">Shown at the bottom of every page. Property adverts in Dubai must show their Trakheesi permit number and QR code.</p>
              <Text label="Permit number" value={c.legal?.permitNumber} onChange={setLegal('permitNumber')} max={LANDING_LIMITS.legalId} wide={false} error={err('legal.permitNumber')} />
              <Text label="Brokerage ORN" value={c.legal?.orn} onChange={setLegal('orn')} max={LANDING_LIMITS.legalId} wide={false} error={err('legal.orn')} hint="Left empty, the one in Website content is used." />
              <Upload label="Permit QR code" value={c.legal?.permitQr} onChange={setLegal('permitQr')} error={err('legal.permitQr')} />
              <Text label="Developer" value={c.legal?.developer} onChange={setLegal('developer')} max={160} wide={false} error={err('legal.developer')} />
              <Text label="Project registration number" value={c.legal?.projectNumber} onChange={setLegal('projectNumber')} max={LANDING_LIMITS.legalId} wide={false} error={err('legal.projectNumber')} />
              <Text label="Escrow account" value={c.legal?.escrowAccount} onChange={setLegal('escrowAccount')} max={120} error={err('legal.escrowAccount')} placeholder="Bank and account number" />
              <Text label="Disclaimer" area rows={3} value={c.legal?.disclaimer} onChange={setLegal('disclaimer')} max={LANDING_LIMITS.disclaimer} error={err('legal.disclaimer')} />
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
          <span className="muted small">{page ? `/${page.path}` : 'Home page'} · live preview</span>
          {live && (unpublished || dirty) ? <button type="button" className="btn ghost small" onClick={() => void discard()}>Go back to the live version</button> : null}
          {checklist.length ? <button type="button" className="btn ghost small" onClick={() => setChecks(true)}>{checklist.length} to check before publishing</button> : null}
          <div className="lp-seg" role="radiogroup" aria-label="Preview size">
            {(['desktop', 'tablet', 'phone'] as Device[]).map((d) => (
              <button key={d} type="button" role="radio" aria-checked={device === d} className={device === d ? 'on' : ''} onClick={() => setDevice(d)}>{{ desktop: 'Desktop', tablet: 'Tablet', phone: 'Phone' }[d]}</button>
            ))}
          </div>
        </div>
        <Preview src={src} content={tidied} path={page?.path ?? ''} selected={tab === 'sections' && open ? open : undefined} device={device} onSelect={reveal} />
      </div>

      {checks ? (
        <Checklist
          items={checklist}
          label={live ? 'Publish changes' : 'Publish'}
          onPublish={() => void publish()}
          onOpen={(item) => { if (item.section) reveal(item.section); else setTab(item.tab ?? 'sections'); }}
          onClose={() => setChecks(false)}
        />
      ) : null}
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
