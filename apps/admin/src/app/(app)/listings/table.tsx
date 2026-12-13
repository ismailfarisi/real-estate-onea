'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useTransition } from 'react';
import { Status } from '@/components/ui';
import { label, money, when } from '@/lib/format';
import { bulkListings, type BulkListingAction } from './actions';

export interface ListingRow { id: string; reference: string; title: string; purpose: string; price: string | null; community: string | null; status: string; agentName: string | null; areaName: string | null; portals: Record<string, boolean>; featured?: boolean; updatedAt: string }
interface AgentOption { id: string; name: string; status: string }

/**
 * The listings table with a tick box on each row. Ticking listings opens a bar for changing
 * them all at once. Each listing is checked on its own, and any that can't change are listed.
 */
export function ListingTable({ items, agents, canApprove, canReassign }: { items: ListingRow[]; agents: AgentOption[]; canApprove: boolean; canReassign: boolean }) {
  const router = useRouter();
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [action, setAction] = useState<BulkListingAction>(canApprove ? 'approve' : 'submit');
  const [agentId, setAgentId] = useState('');
  const [portals, setPortals] = useState({ propertyFinder: false, bayut: false, dubizzle: false });
  const [result, setResult] = useState<{ ok?: string; error?: string; failed?: { reference?: string; reason: string }[] } | null>(null);
  const [busy, startTransition] = useTransition();
  const all = useRef<HTMLInputElement>(null);

  useEffect(() => setPicked(new Set()), [items]);
  const count = picked.size;
  useEffect(() => {
    if (all.current) all.current.indeterminate = count > 0 && count < items.length;
  }, [count, items.length]);

  const toggle = (id: string) =>
    setPicked((p) => {
      const n = new Set(p);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  function apply() {
    setResult(null);
    if (action === 'reassign' && !agentId) return setResult({ error: 'Pick the agent to give them to.' });
    const many = `${count} ${count === 1 ? 'listing' : 'listings'}`;
    if (action === 'archive' && !window.confirm(`Archive ${many}? They come off the website and the portal feeds.`)) return;
    if (action === 'approve' && !window.confirm(`Approve ${many}? They go live on the website and the portal feeds ticked on each.`)) return;
    startTransition(async () => {
      const r = await bulkListings({ ids: [...picked], action, agentId, portals });
      setResult(r);
      if (!r.error) {
        setPicked(new Set());
        router.refresh();
      }
    });
  }

  return (
    <>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th className="pick">
                <input
                  ref={all}
                  type="checkbox"
                  aria-label="Select every listing on this page"
                  checked={count > 0 && count === items.length}
                  onChange={(e) => setPicked(e.target.checked ? new Set(items.map((i) => i.id)) : new Set())}
                />
              </th>
              <th>Listing</th><th>Status</th><th className="num">Price</th><th>Agent</th><th>Portals</th><th>Updated</th>
            </tr>
          </thead>
          <tbody>
            {items.map((l) => (
              <tr key={l.id} className={picked.has(l.id) ? 'picked' : undefined}>
                <td className="pick"><input type="checkbox" aria-label={`Select ${l.title}`} checked={picked.has(l.id)} onChange={() => toggle(l.id)} /></td>
                <td>
                  <Link href={`/listings/${l.id}`}>{l.title}</Link> {l.featured ? <span className="chip">featured</span> : null}
                  <span className="sub">{l.reference} · {l.areaName ?? l.community ?? 'No area'}</span>
                </td>
                <td><Status value={l.status} /></td>
                <td className="num">{money(l.price)}<span className="sub">{label(l.purpose)}</span></td>
                <td>{l.agentName}</td>
                <td className="muted">{[l.portals?.propertyFinder && 'PF', l.portals?.bayut && 'Bayut', l.portals?.dubizzle && 'Dubizzle'].filter(Boolean).join(', ') || '—'}</td>
                <td className="muted">{when(l.updatedAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {count > 0 || result ? (
        <div className="bulk-bar" role="region" aria-label="Change the selected listings">
          {count > 0 ? (
            <>
              <b>{count} selected</b>
              <select aria-label="What to do" value={action} onChange={(e) => setAction(e.target.value as BulkListingAction)}>
                {canApprove ? <option value="approve">Approve</option> : null}
                <option value="submit">Send for approval</option>
                <option value="archive">Archive</option>
                <option value="restore">Restore as drafts</option>
                {canReassign ? <option value="reassign">Give to an agent</option> : null}
                <option value="feature">Feature on the website</option>
                <option value="unfeature">Stop featuring</option>
                <option value="portals">Set portals</option>
              </select>
              {action === 'reassign' ? (
                <select aria-label="Agent" value={agentId} onChange={(e) => setAgentId(e.target.value)}>
                  <option value="">Pick an agent</option>
                  {agents.filter((a) => a.status !== 'terminated').map((a) => <option key={a.id} value={a.id}>{a.name}{a.status === 'on_leave' ? ' (on leave)' : ''}</option>)}
                </select>
              ) : null}
              {action === 'portals' ? (
                <>
                  {(['propertyFinder', 'bayut', 'dubizzle'] as const).map((p) => (
                    <label key={p} className="check">
                      <input type="checkbox" checked={portals[p]} onChange={(e) => setPortals((x) => ({ ...x, [p]: e.target.checked }))} />{' '}
                      {p === 'propertyFinder' ? 'Property Finder' : p === 'bayut' ? 'Bayut' : 'Dubizzle'}
                    </label>
                  ))}
                </>
              ) : null}
              <button type="button" className="btn primary" disabled={busy} onClick={apply}>{busy ? 'Working…' : 'Apply'}</button>
              <button type="button" className="btn ghost" onClick={() => { setPicked(new Set()); setResult(null); }}>Clear</button>
            </>
          ) : null}
          {result?.error ? <p className="notice error" role="alert">{result.error}</p> : null}
          {result?.ok ? <p className="notice ok" role="status">{result.ok}</p> : null}
          {result?.failed?.length ? (
            <div className="notice error" role="alert">
              {result.failed.length} {result.failed.length === 1 ? 'listing was' : 'listings were'} left as they were:
              <ul>{result.failed.slice(0, 10).map((f, i) => <li key={i}>{f.reference ?? 'A listing'}: {f.reason}</li>)}</ul>
              {result.failed.length > 10 ? <span>and {result.failed.length - 10} more.</span> : null}
            </div>
          ) : null}
          {result && count === 0 ? <button type="button" className="btn ghost" onClick={() => setResult(null)}>Close</button> : null}
        </div>
      ) : null}
    </>
  );
}
