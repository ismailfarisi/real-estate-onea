import Link from 'next/link';
import { ActionForm, Submit } from '@/components/forms';
import { Empty, PageHead, Status } from '@/components/ui';
import { api } from '@/lib/api';
import { day, money } from '@/lib/format';
import { can, requirePermission } from '@/lib/session';
import { archiveListing } from '../../listings/actions';
import { confirmListing } from '../actions';
import { InventoryTabs } from '../tabs';

export const metadata = { title: 'Listing checks' };

interface Row { id: string; reference: string; title: string; status: string; price: number | null; agentName: string | null; checkedAt: string; days: number }
interface Checks { staleAfterDays: number; hideAfterDays: number; stale: Row[]; duplicates: { reasons: string[]; a: Row; b: Row }[] }

const Home = ({ r }: { r: Row }) => <><Link href={`/listings/${r.id}`}>{r.title}</Link> <span className="muted">{[r.reference, money(r.price), r.agentName].filter(Boolean).join(' · ')}</span></>;

export default async function ChecksPage() {
  const session = await requirePermission('listings.update');
  const c = await api<Checks>('/inventory/checks');
  return (
    <>
      <PageHead title="Listing checks" intro="Listings that may be sold or let already, and ones that look like the same home twice." />
      <InventoryTabs on="checks" session={session} />
      <section className="section">
        <h2>Still available? <small>{c.stale.length}</small></h2>
        {!c.staleAfterDays ? <p className="muted">This check is off. {can(session, 'settings.manage') ? <>Turn it on under <Link href="/settings">Settings</Link>, Listings.</> : 'An admin can turn it on in Settings.'}</p> : c.stale.length ? (
          <ul className="alerts">
            {c.stale.map((r) => (
              <li key={r.id}>
                <div><Home r={r} /><p>Last confirmed {day(r.checkedAt)}, {r.days} days ago.{c.hideAfterDays ? ` It comes off the website after ${c.staleAfterDays + c.hideAfterDays} days.` : ''}</p></div>
                <div className="actions">
                  <ActionForm action={confirmListing} className=""><input type="hidden" name="id" value={r.id} /><Submit small>Still available</Submit></ActionForm>
                  <ActionForm action={archiveListing} className="" confirm="Take this listing off the website and portals?"><input type="hidden" name="id" value={r.id} /><Submit small variant="plain">It’s gone</Submit></ActionForm>
                </div>
              </li>
            ))}
          </ul>
        ) : <Empty title="All up to date">Every live listing was confirmed in the last {c.staleAfterDays} days.</Empty>}
      </section>
      <section className="section">
        <h2>Possible duplicates <small>{c.duplicates.length}</small></h2>
        {c.duplicates.length ? (
          <ul className="alerts">
            {c.duplicates.map((d) => (
              <li key={d.a.id + d.b.id}><div><p><Home r={d.a} /> <Status value={d.a.status} /></p><p><Home r={d.b} /> <Status value={d.b.status} /></p><small className="muted">They have {d.reasons.join(', and ')}. If they are the same home, archive one of them.</small></div></li>
            ))}
          </ul>
        ) : <Empty title="No duplicates found">Listings with the same permit, or the same building, size and price, would show here.</Empty>}
      </section>
    </>
  );
}
