import { ActionForm, Submit } from '@/components/forms';
import { Status } from '@/components/ui';
import { when } from '@/lib/format';
import { landingDomainAction } from './actions';

export interface Domain {
  id: string; hostname: string; wildcard: boolean; primary: boolean; status: string; provider: string;
  records: { type: string; name: string; value: string; note?: string }[]; lastError: string | null; checkedAt: string | null;
  landingPageId: string | null; pageName: string | null;
}

const STATUS_TEXT: Record<string, string> = { active: 'connected', pending: 'waiting for DNS', failed: 'not reaching us' };

/** Domains with their DNS records and buttons. Moving and removing are for owners and admins. */
export function DomainList({ domains, pages, canManage, pageId }: { domains: Domain[]; pages: { id: string; name: string }[]; canManage: boolean; pageId?: string }) {
  return (
    <div className="lp-domains">
      {domains.map((d) => (
        <article key={d.id} className="panel">
          <header className="lp-domain-head">
            <div>
              <b>{d.hostname}</b> <Status value={d.status} text={STATUS_TEXT[d.status] ?? d.status} />
              {d.primary ? <span className="chip brand">main address</span> : null}
              <div className="muted small">
                {d.wildcard ? 'Every subdomain. Add each subdomain you use to its page.' : d.pageName ? `Shows “${d.pageName}”` : 'Not connected to a page'}
                {d.provider === 'wildcard' ? ' · covered by the wildcard' : d.provider === 'cloudflare' ? ' · certificate by Cloudflare' : ''}
                {d.checkedAt ? ` · checked ${when(d.checkedAt)}` : ''}
              </div>
            </div>
            <div className="actions">
              <ActionForm action={landingDomainAction} className="">
                <input type="hidden" name="id" value={d.id} />
                <input type="hidden" name="act" value="check" />
                {pageId ? <input type="hidden" name="pageId" value={pageId} /> : null}
                <Submit small variant="plain">Check</Submit>
              </ActionForm>
              {canManage && d.landingPageId && !d.primary ? (
                <ActionForm action={landingDomainAction} className="">
                  <input type="hidden" name="id" value={d.id} />
                  <input type="hidden" name="act" value="primary" />
                  {pageId ? <input type="hidden" name="pageId" value={pageId} /> : null}
                  <Submit small variant="plain">Make main address</Submit>
                </ActionForm>
              ) : null}
              {canManage ? (
                <ActionForm action={landingDomainAction} className="" confirm={`Remove ${d.hostname}? Visitors to it will stop seeing the page.`}>
                  <input type="hidden" name="id" value={d.id} />
                  <input type="hidden" name="act" value="remove" />
                  {pageId ? <input type="hidden" name="pageId" value={pageId} /> : null}
                  <Submit small variant="danger">Remove</Submit>
                </ActionForm>
              ) : null}
            </div>
          </header>
          {d.lastError && d.status !== 'active' ? <p className="notice info">{d.lastError}</p> : null}
          {d.records.length && d.status !== 'active' ? (
            <div className="table-wrap">
              <table>
                <thead><tr><th>Type</th><th>Name</th><th>Value</th></tr></thead>
                <tbody>
                  {d.records.map((r, i) => (
                    <tr key={i}>
                      <td>{r.type}</td>
                      <td><code>{r.name}</code></td>
                      <td><code className="lp-value">{r.value}</code>{r.note ? <span className="sub">{r.note}</span> : null}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
          {canManage && !d.wildcard ? (
            <ActionForm action={landingDomainAction} className="lp-move">
              <input type="hidden" name="id" value={d.id} />
              <input type="hidden" name="act" value="move" />
              {pageId ? <input type="hidden" name="pageId" value={pageId} /> : null}
              <select name="landingPageId" defaultValue={d.landingPageId ?? ''} aria-label={`Page shown on ${d.hostname}`}>
                <option value="">No page</option>
                {pages.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
              <Submit small variant="plain">Show this page</Submit>
            </ActionForm>
          ) : null}
        </article>
      ))}
    </div>
  );
}
