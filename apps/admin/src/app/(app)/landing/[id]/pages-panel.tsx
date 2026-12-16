'use client';

import { LANDING_LIMITS, LANDING_RESERVED_PATHS, type LandingContent, type LandingSubPage } from '@re/shared';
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
  const setPages = (next: LandingSubPage[]) => set({ pages: next.length ? next : undefined, afterEnquiry: c.afterEnquiry });
  const setPage = (i: number, p: Partial<LandingSubPage>) => setPages(pages.map((x, k) => (k === i ? { ...x, ...p } : x)));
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
      <p className="muted small">The home page is at the domain’s address. Extra pages sit at their own address on the same domain, like /thank-you.</p>
      {pages.map((p, i) => (
        <div key={p.id} className="lp-pagecard">
          <div className="form cols">
            <Text label="Title" value={p.title} onChange={(v) => setPage(i, { title: v })} max={LANDING_LIMITS.heading} wide={false} error={err(`pages.${i}.title`)} />
            <Text label="Address" value={p.path} onChange={(v) => setPage(i, { path: v.toLowerCase().replace(/[^a-z0-9-]/g, '') })} max={60} wide={false} error={err(`pages.${i}.path`)} hint={`/${p.path}`} />
            <Text label="Description for Google" value={p.seo?.description} onChange={(v) => setPage(i, { seo: { ...p.seo, description: v || undefined } })} max={160} error={err(`pages.${i}.seo.description`)} />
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
