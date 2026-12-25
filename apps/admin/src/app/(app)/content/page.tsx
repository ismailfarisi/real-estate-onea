import Link from 'next/link';
import { CONTENT_TYPES, LIMITS, PHONE_PATTERN } from '@re/shared';
import { ActionForm, Submit } from '@/components/forms';
import { Empty, Field, PageHead, Status } from '@/components/ui';
import { api } from '@/lib/api';
import { label, when } from '@/lib/format';
import { deleteEntry, saveSite, setEntryStatus } from './actions';
import { EntryForm, TYPE_HELP } from './entry-form';
import { requirePermission } from '@/lib/session';

interface Row { id: string; type: string; slug: string; title: string; status: string; updatedAt: string }
interface Site { name: string; slug: string; profile: Record<string, string> }

export const metadata = { title: 'Website content' };

export default async function ContentPage({ searchParams }: { searchParams: Promise<{ type?: string }> }) {
  await requirePermission('cms.manage');
  const { type } = await searchParams;
  const [rows, site] = await Promise.all([api<Row[]>('/cms/entries', { query: { type } }), api<Site>('/cms/site')]);
  const web = process.env.WEB_URL ?? 'http://localhost:3000';

  return (
    <>
      <PageHead title="Website content" intro="Everything on the public website: pages, articles, area guides, off-plan projects, banners and the brokerage’s details. Agent profiles come from People.">
        <Link className="btn" href="/content/translations">Other languages</Link>
        <Link className="btn" href="/content/branding">Look and wording</Link>
        <a className="btn" href={web} target="_blank" rel="noreferrer">Open the website</a>
      </PageHead>

      <nav className="filters" aria-label="Content type">
        <Link className={`btn small${!type ? ' primary' : ''}`} href="/content">All</Link>
        {CONTENT_TYPES.map((t) => (
          <Link key={t} className={`btn small${type === t ? ' primary' : ''}`} href={`/content?type=${t}`}>{label(t)}</Link>
        ))}
      </nav>
      {type ? <p className="muted" style={{ fontSize: 'var(--text-sm)', marginBottom: 'var(--space-md)' }}>{TYPE_HELP[type]}</p> : null}

      <div className="table-wrap">
        {rows.length === 0 ? (
          <Empty title={`No ${type ? label(type).toLowerCase() : 'content'} yet`}>Add the first one below. Drafts stay hidden until you publish them.</Empty>
        ) : (
          <table>
            <thead><tr><th>Title</th><th>Type</th><th>Status</th><th>Updated</th><th /></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td><Link href={`/content/${r.id}`}>{r.title}</Link><span className="sub">/{r.slug}</span></td>
                  <td>{label(r.type)}</td>
                  <td><Status value={r.status} /></td>
                  <td className="muted">{when(r.updatedAt)}</td>
                  <td>
                    <div className="actions">
                      <ActionForm action={setEntryStatus} className="" confirm={r.status === 'published' ? `Take “${r.title}” off the website?` : undefined}>
                        <input type="hidden" name="id" value={r.id} />
                        <input type="hidden" name="status" value={r.status === 'published' ? 'draft' : 'published'} />
                        <Submit small variant="plain">{r.status === 'published' ? 'Unpublish' : 'Publish'}</Submit>
                      </ActionForm>
                      <ActionForm action={deleteEntry} className="" confirm={`Delete “${r.title}” for good?`}>
                        <input type="hidden" name="id" value={r.id} />
                        <Submit small variant="danger">Delete</Submit>
                      </ActionForm>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="split section">
        <section className="panel">
          <details className="disclose">
            <summary>Add content</summary>
            <EntryForm e={{ type: type ?? 'blog' }} />
          </details>
        </section>
        <section className="panel">
          <h3>Brokerage details on the website</h3>
          <ActionForm action={saveSite}>
            <Field label="Brokerage name"><input name="name" defaultValue={site.name} required maxLength={200} /></Field>
            <Field label="Tagline"><input name="tagline" defaultValue={site.profile.tagline} /></Field>
            <Field label="What you do" hint="A few words after the name, like “Dubai property specialists”."><input name="descriptor" defaultValue={site.profile.descriptor} maxLength={120} /></Field>
            <Field label="Promise" hint="The large line on the homepage and About page."><input name="promise" defaultValue={site.profile.promise} maxLength={160} /></Field>
            <Field label="Phone"><input name="phone" defaultValue={site.profile.phone} pattern={PHONE_PATTERN} title="A phone number with country code, like +971 50 123 4567" maxLength={LIMITS.phone} /></Field>
            <Field label="WhatsApp"><input name="whatsapp" defaultValue={site.profile.whatsapp} pattern={PHONE_PATTERN} title="A phone number with country code, like +971 50 123 4567" maxLength={LIMITS.phone} /></Field>
            <Field label="Email"><input name="email" type="email" defaultValue={site.profile.email} maxLength={LIMITS.email} /></Field>
            <Field label="Office address"><input name="address" defaultValue={site.profile.address} /></Field>
            <Field label="RERA ORN"><input name="reraOrn" defaultValue={site.profile.reraOrn} /></Field>
            <div><Submit variant="plain">Save details</Submit></div>
          </ActionForm>
        </section>
      </div>
    </>
  );
}
