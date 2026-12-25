'use client';

import { LANDING_LIMITS, LANDING_RESERVED_PATHS, type LandingContent, type LandingLanguage, type LandingSubPage } from '@re/shared';
import { Check, Choice, Text } from './fields';

const pathOf = (title: string) => title.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);

/**
 * Extra pages of the site (thank-you, privacy…), each at its own address, and the page visitors go to
 * after sending an enquiry. Their sections are edited on the Sections tab.
 */
export function PagesPanel({ c, set, err, makeId, onEdit }: {
  c: LandingContent; set: (next: Pick<LandingContent, 'pages' | 'afterEnquiry'>) => void; err: (f: string) => string | undefined; makeId: () => string; onEdit: (path: string) => void;
}) {
  const pages = c.pages ?? [];
  const main: LandingLanguage = c.language ?? 'en';
  const other: LandingLanguage = main === 'en' ? 'ar' : 'en';
  // The page visitors go to after an enquiry follows its page: renamed with it, forgotten when it is removed.
  const setPages = (next: LandingSubPage[]) => {
    const to = c.afterEnquiry?.redirectPath;
    const id = to && pages.find((p) => p.path === to)?.id;
    const now = id ? next.find((p) => p.id === id)?.path : undefined;
    set({ pages: next.length ? next : undefined, afterEnquiry: now ? { redirectPath: now } : undefined });
  };
  const setPage = (i: number, p: Partial<LandingSubPage>) => setPages(pages.map((x, k) => (k === i ? { ...x, ...p } : x)));
  /** The home page again, in the other language: the same sections, photos and figures, ready to translate. */
  const addTwin = () => {
    let path: string = other;
    for (let n = 2; pages.some((p) => p.path === path); n++) path = `${other}-${n}`;
    set({ pages: [...pages, { id: makeId(), path, title: other === 'ar' ? 'العربية' : 'English', language: other, sections: structuredClone(c.sections).map((s) => ({ ...s, id: makeId() })) }], afterEnquiry: c.afterEnquiry });
  };
  const add = (title: string, thanks = false) => {
    let path = pathOf(title) || 'page';
    for (let n = 2; pages.some((p) => p.path === path) || LANDING_RESERVED_PATHS.includes(path); n++) path = `${pathOf(title) || 'page'}-${n}`;
    const page: LandingSubPage = {
      id: makeId(), path, title,
      ...(thanks ? { seo: { noindex: true } } : {}),
      sections: [{ id: makeId(), type: 'text', style: { align: 'center', spacing: 'roomy' }, data: thanks ? { heading: 'Thank you', body: 'We have your details. An advisor will call you shortly.' } : { heading: title, body: 'Write this page’s text here.' } }],
    };
    set({ pages: [...pages, page], afterEnquiry: thanks && !c.afterEnquiry?.redirectPath ? { redirectPath: path } : c.afterEnquiry });
  };
  return (
    <div className="lp-pages">
      <p className="muted small">The home page is at the domain’s address. Extra pages sit at their own address on the same domain, like /thank-you. An Arabic version is a copy of the home page to translate; visitors switch languages in the header.</p>
      {pages.map((p, i) => (
        <div key={p.id} className="lp-pagecard">
          <div className="form cols">
            <Text label="Title" value={p.title} onChange={(v) => setPage(i, { title: v })} max={LANDING_LIMITS.heading} wide={false} error={err(`pages.${i}.title`)} />
            <Text label="Address" value={p.path} onChange={(v) => setPage(i, { path: v.toLowerCase().replace(/[^a-z0-9-]/g, '') })} max={60} wide={false} error={err(`pages.${i}.path`)} hint={`/${p.path}`} />
            <Text label="Description for Google" value={p.seo?.description} onChange={(v) => setPage(i, { seo: { ...p.seo, description: v || undefined } })} max={160} error={err(`pages.${i}.seo.description`)} />
            <Choice label="Language" value={p.language ?? main} options={[['en', 'English'], ['ar', 'Arabic (right to left)']]} onChange={(v) => setPage(i, { language: v === main ? undefined : v })} />
            <Check label="Keep this page out of Google" checked={!!p.seo?.noindex} onChange={(v) => setPage(i, { seo: { ...p.seo, noindex: v || undefined } })} />
          </div>
          <div className="actions">
            <button type="button" className="btn small" onClick={() => onEdit(p.path)}>Edit its sections</button>
            <button type="button" className="btn ghost small" onClick={() => window.confirm(`Remove the page “${p.title}” and its sections?`) && setPages(pages.filter((_, k) => k !== i))}>Remove</button>
          </div>
        </div>
      ))}
      {pages.length < LANDING_LIMITS.pages ? (
        <div className="actions">
          {pages.some((p) => p.path.startsWith('thank-you')) ? null : <button type="button" className="btn small" onClick={() => add('Thank you', true)}>Add a thank-you page</button>}
          {pages.some((p) => p.language === other) ? null : <button type="button" className="btn small" onClick={addTwin}>{other === 'ar' ? 'Add an Arabic version' : 'Add an English version'}</button>}
          <button type="button" className="btn small" onClick={() => add('Privacy policy')}>Add a page</button>
        </div>
      ) : null}
      {err('pages') ? <small className="field-error">{err('pages')}</small> : null}
      <div className="form section">
        <Choice
          label="After an enquiry, visitors"
          value={c.afterEnquiry?.redirectPath ?? ''}
          options={[['', 'Stay on the page and see a thank-you note'], ...pages.map((p) => [p.path, `Go to “${p.title}” (/${p.path})`] as [string, string])]}
          onChange={(v) => set({ pages: c.pages, afterEnquiry: v ? { redirectPath: v } : undefined })}
          hint="A thank-you page lets ad platforms count leads by its address."
          error={err('afterEnquiry.redirectPath')}
        />
      </div>
    </div>
  );
}
