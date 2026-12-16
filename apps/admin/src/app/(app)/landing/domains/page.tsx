import { ActionForm, Submit } from '@/components/forms';
import { Empty, Field, PageHead } from '@/components/ui';
import { api } from '@/lib/api';
import { can, getSession, requirePermission } from '@/lib/session';
import { addLandingDomain } from '../actions';
import { DomainList, type Domain } from '../domain-list';

interface Setup { mode: 'cloudflare' | 'manual'; cnameTarget: string | null; ip: string | null; ready: boolean }

export const metadata = { title: 'Landing page domains' };

export default async function LandingDomains() {
  await requirePermission('cms.manage');
  const [{ domains, setup }, pages, session] = await Promise.all([
    api<{ domains: Domain[]; setup: Setup }>('/landing-domains'),
    api<{ id: string; name: string }[]>('/landing-pages'),
    getSession(),
  ]);
  const manage = can(session, 'settings.manage');
  return (
    <>
      <PageHead title="Domains" back={{ href: '/landing', label: 'Landing pages' }} intro="Domains and subdomains that show your landing pages. Add one, set the DNS record shown at your domain’s provider, then press Check." />

      {!setup.ready ? <p className="notice error section-tight">The server address for landing pages isn’t set yet (LANDING_CNAME_TARGET or LANDING_IP), so no DNS record can be shown. See deploy/README.md.</p> : null}

      {domains.length ? <DomainList domains={domains} pages={pages} canManage={manage} /> : <div className="table-wrap"><Empty title="No domains yet">{manage ? 'Add the first one below.' : 'An owner or admin can add them.'}</Empty></div>}

      <div className="split section">
        {manage ? (
          <section className="panel">
            <h3>Add a domain</h3>
            <ActionForm action={addLandingDomain}>
              <Field label="Domain" hint="A subdomain like offers.example.com, a whole domain like example.com, or *.example.com for every subdomain at once."><input name="hostname" required maxLength={260} placeholder="offers.example.com" /></Field>
              <Field label="Page to show" name="landingPageId">
                <select name="landingPageId" defaultValue="">
                  <option value="">Choose later</option>
                  {pages.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </Field>
              <div><Submit>Add domain</Submit></div>
            </ActionForm>
          </section>
        ) : null}
        <section className="panel">
          <h3>DNS on Cloudflare</h3>
          <ol className="lp-steps">
            <li>In Cloudflare, open the domain, then DNS, then Add record.</li>
            <li>Copy the type, name and value shown for the domain here.</li>
            <li>{setup.mode === 'cloudflare' ? 'Leave the proxy (orange cloud) on or off: both work.' : 'For a wildcard (*.example.com), keep the proxy on (orange cloud) so each subdomain gets its certificate.'}</li>
            <li>Come back and press Check. DNS can take from a few minutes to a few hours.</li>
          </ol>
          {setup.mode === 'cloudflare' ? <p className="muted small">Certificates are issued by Cloudflare for SaaS, so domains on any DNS provider work.</p> : null}
        </section>
      </div>
    </>
  );
}
