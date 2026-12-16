import type { LandingContent } from '@re/shared';
import { ActionForm, Submit } from '@/components/forms';
import { Field, PageHead, Status } from '@/components/ui';
import { api } from '@/lib/api';
import { getAreas } from '@/lib/data';
import { when } from '@/lib/format';
import { can, getSession, requirePermission } from '@/lib/session';
import { addLandingDomain, landingPageAction } from '../actions';
import { DomainList, type Domain } from '../domain-list';
import { LandingEditor } from './editor';

interface Page {
  id: string; name: string; slug: string; status: 'draft' | 'published'; draft: LandingContent; publishedAt: string | null; updatedAt: string; unpublishedChanges: boolean;
}

export const metadata = { title: 'Edit landing page' };

function PageButton({ id, act, label, variant = 'plain', confirm }: { id: string; act: string; label: string; variant?: 'primary' | 'plain' | 'danger'; confirm?: string }) {
  return (
    <ActionForm action={landingPageAction} className="actions" confirm={confirm}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="act" value={act} />
      <Submit variant={variant} small>{label}</Submit>
    </ActionForm>
  );
}

export default async function EditLandingPage({ params }: { params: Promise<{ id: string }> }) {
  await requirePermission('cms.manage');
  const { id } = await params;
  const [page, { domains }, pages, areas, session] = await Promise.all([
    api<Page>(`/landing-pages/${id}`),
    api<{ domains: Domain[] }>('/landing-domains'),
    api<{ id: string; name: string }[]>('/landing-pages'),
    getAreas(),
    getSession(),
  ]);
  const mine = domains.filter((d) => d.landingPageId === id);
  const live = page.status === 'published';
  const manage = can(session, 'settings.manage');
  return (
    <>
      <PageHead
        title={page.name}
        back={{ href: '/landing', label: 'Landing pages' }}
        intro={live ? `Live since ${when(page.publishedAt!)}. Saving changes the draft; visitors see it when you publish.` : 'Not live yet. Save your changes, preview, then publish.'}
      />

      <div className="lp-pagebar panel">
        <div>
          <Status value={live ? 'published' : 'draft'} text={live ? 'live' : 'draft'} />
          {page.unpublishedChanges ? <span className="chip warn">changes not published yet</span> : null}
          <span className="muted small"> Saved {when(page.updatedAt)}</span>
        </div>
        <div className="actions">
          <a className="btn small" href={`/api/landing-preview/${id}`} target="_blank" rel="noopener">Preview</a>
          {!live || page.unpublishedChanges ? <PageButton id={id} act="publish" label={live ? 'Publish changes' : 'Publish'} variant="primary" /> : null}
          {page.unpublishedChanges ? <PageButton id={id} act="discard" label="Throw away changes" confirm="Throw away the unpublished changes and go back to the live version?" /> : null}
          {live ? <PageButton id={id} act="unpublish" label="Take offline" confirm="Take this page offline? Its domains will show a not found page." /> : null}
          <PageButton id={id} act="delete" label="Delete" variant="danger" confirm={`Delete “${page.name}”${mine.length ? ' and its domains' : ''}? This can’t be undone.`} />
        </div>
      </div>
      <p className="muted small section-tight">Preview and Publish use the saved draft, so save first.</p>

      <div className="lp-layout section">
        <LandingEditor id={id} name={page.name} slug={page.slug} content={page.draft} areas={areas.map((a) => ({ slug: a.slug, name: a.name }))} />

        <aside className="lp-side">
          <section className="panel">
            <h3>Domains</h3>
            {mine.length ? <DomainList domains={mine} pages={pages} canManage={manage} pageId={id} /> : <p className="muted">No domain shows this page yet.</p>}
            {manage ? (
              <ActionForm action={addLandingDomain}>
                <input type="hidden" name="landingPageId" value={id} />
                <Field label="Add a domain" hint="Like offers.example.com or example.com."><input name="hostname" required maxLength={260} placeholder="offers.example.com" /></Field>
                <div><Submit small>Add</Submit></div>
              </ActionForm>
            ) : <p className="muted small">An owner or admin adds domains.</p>}
          </section>
        </aside>
      </div>
    </>
  );
}
