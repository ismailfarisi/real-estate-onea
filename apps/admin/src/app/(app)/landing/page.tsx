import Link from 'next/link';
import { LANDING_TEMPLATES } from '@re/shared';
import { ActionForm, Submit } from '@/components/forms';
import { Empty, Field, PageHead, Status } from '@/components/ui';
import { api } from '@/lib/api';
import { when } from '@/lib/format';
import { can, getSession, requirePermission } from '@/lib/session';
import { createLandingPage } from './actions';

interface PageRow { id: string; name: string; slug: string; status: string; publishedAt: string | null; updatedAt: string; domains: { hostname: string; primary: boolean; status: string }[] }

export const metadata = { title: 'Landing pages' };

export default async function LandingPages() {
  await requirePermission('cms.manage');
  const [pages, session, projects] = await Promise.all([
    api<PageRow[]>('/landing-pages'),
    getSession(),
    api<{ id: string; title: string; status: string }[]>('/cms/entries?type=project').catch(() => []),
  ]);
  return (
    <>
      <PageHead title="Landing pages" intro="One-page sites for projects and campaigns, each on its own domain or subdomain, in its own branding. Enquiries come in as leads.">
        <Link className="btn" href="/landing/domains">Domains</Link>
      </PageHead>

      <div className="table-wrap">
        {pages.length === 0 ? (
          <Empty title="No landing pages yet">Start one below. It stays a draft until you publish it.</Empty>
        ) : (
          <table>
            <thead><tr><th>Page</th><th>Domain</th><th>Status</th><th>Updated</th></tr></thead>
            <tbody>
              {pages.map((p) => {
                const main = p.domains.find((d) => d.primary) ?? p.domains[0];
                return (
                  <tr key={p.id}>
                    <td><Link href={`/landing/${p.id}`}>{p.name}</Link></td>
                    <td>{main ? <>{main.status === 'active' ? <a href={`https://${main.hostname}`} target="_blank" rel="noreferrer">{main.hostname}</a> : main.hostname}{p.domains.length > 1 ? <span className="sub">and {p.domains.length - 1} more</span> : null}</> : <span className="muted">None yet</span>}</td>
                    <td><Status value={p.status} text={p.status === 'published' ? 'live' : 'draft'} /></td>
                    <td className="muted">{when(p.updatedAt)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      <div className="split section">
        <section className="panel">
          <h3>New landing page</h3>
          <ActionForm action={createLandingPage}>
            <Field label="Name" hint="For you and your team, e.g. the project's name. Visitors see the title you set under SEO."><input name="name" required minLength={2} maxLength={160} /></Field>
            {projects.length ? (
              <Field label="Fill in from a project" name="projectId" hint="Brings in the project’s photos, prices, payment plan, floor plans, location and brochure from Website content. Works with the two off-plan designs.">
                <select name="projectId" defaultValue="">
                  <option value="">Start with example text</option>
                  {projects.map((p) => <option key={p.id} value={p.id}>{p.title}{p.status === 'published' ? '' : ` (${p.status})`}</option>)}
                </select>
              </Field>
            ) : null}
            <fieldset className="lp-templates">
              <legend>Start from</legend>
              {LANDING_TEMPLATES.map((t) => (
                <label key={t.id} className="lp-template">
                  <input type="radio" name="template" value={t.id} defaultChecked={t.id === 'off_plan_launch'} />
                  <b>{t.name}</b>
                  <span>{t.description}</span>
                </label>
              ))}
            </fieldset>
            {pages.length ? (
              <Field label="Or copy a page" name="copyFrom" hint="A copy takes the place of the template and the project.">
                <select name="copyFrom" defaultValue="">
                  <option value="">Don’t copy</option>
                  {pages.map((p) => <option key={p.id} value={p.id}>A copy of {p.name}</option>)}
                </select>
              </Field>
            ) : null}
            <div><Submit>Create page</Submit></div>
          </ActionForm>
        </section>
        <section className="panel">
          <h3>How it works</h3>
          <ol className="lp-steps">
            <li>Create a page and fill in its sections, branding and SEO.</li>
            <li>{can(session, 'settings.manage') ? 'Add a domain on the Domains screen' : 'Ask an owner or admin to add a domain'}, then add the DNS record it shows.</li>
            <li>Press Publish. Enquiries arrive as leads and by email to the page’s address.</li>
          </ol>
        </section>
      </div>
    </>
  );
}
