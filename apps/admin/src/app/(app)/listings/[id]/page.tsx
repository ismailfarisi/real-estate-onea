import { notFound } from 'next/navigation';
import { ActionForm, Submit } from '@/components/forms';
import { PageHead, Status } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { getAgents, getAreas } from '@/lib/data';
import { day, label } from '@/lib/format';
import { can, getSession } from '@/lib/session';
import { approveListing, archiveListing, deleteListing, duplicateListing, rejectListing, restoreListing, saveListing, submitListing } from '../actions';
import { confirmListing } from '../../inventory/actions';
import { ListingFields, type ListingValues } from '../listing-form';

type Listing = ListingValues & { id: string; reference: string; status: string; agentId: string; rejectionReason: string | null; approvedAt: string | null; checkedAt: string | null; views: number; missingForApproval: string[]; slug: string };

const MISSING: Record<string, string> = { permitNumber: 'the advertising permit', 'contract.type': 'the contract type', 'contract.expiresAt': 'the contract end date', price: 'the price', images: 'at least one photo' };

export default async function ListingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await getSession();
  let l: Listing;
  try {
    l = await api<Listing>(`/listings/${id}`);
  } catch (e) {
    if (e instanceof ApiError && (e.status === 404 || e.status === 403)) notFound();
    throw e;
  }
  const [areas, agents] = await Promise.all([getAreas(), getAgents()]);
  const approver = can(session, 'listings.approve');
  const scope = session.grants['listings.update'];
  const mayEdit = scope === 'all' || (scope && l.agentId === session.user.id) || (scope === 'team' && agents.some((a) => a.id === l.agentId && a.teamId === session.user.teamId));
  const missing = l.missingForApproval.map((m) => MISSING[m] ?? m);

  return (
    <>
      <PageHead title={l.title ?? l.reference} back={{ href: '/listings', label: 'Listings' }} intro={<><Status value={l.status} /> <span className="muted">{l.reference} · {l.views} views</span></>}>
        {mayEdit && (l.status === 'draft' || l.status === 'rejected') ? (
          <ActionForm action={submitListing} className="">
            <input type="hidden" name="id" value={l.id} />
            <Submit variant="accent">Send for approval</Submit>
          </ActionForm>
        ) : null}
        {approver && l.status === 'pending_approval' ? (
          <ActionForm action={approveListing} className="">
            <input type="hidden" name="id" value={l.id} />
            <Submit variant="accent">Approve and publish</Submit>
          </ActionForm>
        ) : null}
      </PageHead>

      {l.status === 'rejected' && l.rejectionReason ? <p className="notice error" style={{ marginBottom: 'var(--space-lg)' }}>Sent back: {l.rejectionReason}</p> : null}
      {missing.length && l.status !== 'published' ? (
        <p className="notice info" style={{ marginBottom: 'var(--space-lg)' }}>Before it can go live it still needs {missing.join(', ')}.</p>
      ) : null}
      {l.status === 'published' && !approver ? (
        <p className="notice info" style={{ marginBottom: 'var(--space-lg)' }}>Changing the price, photos or details of a live listing sends it back for approval.</p>
      ) : null}

      <div className="split">
        <section className="panel">
          {mayEdit ? (
            <ActionForm action={saveListing} className="form cols">
              <input type="hidden" name="id" value={l.id} />
              <ListingFields v={l} areas={areas} agents={agents} showContract={approver} pickAgent={session.grants['listings.update'] !== 'own'} />
              <div className="wide"><Submit>Save changes</Submit></div>
            </ActionForm>
          ) : (
            <dl className="facts">
              <dt>For</dt><dd>{label(l.purpose)}</dd>
              <dt>Type</dt><dd>{label(l.propertyType)}</dd>
              <dt>Bedrooms</dt><dd>{l.bedrooms ?? '—'}</dd>
              <dt>Community</dt><dd>{l.community ?? '—'}</dd>
              <dt>Description</dt><dd>{l.description ?? '—'}</dd>
            </dl>
          )}
        </section>
        <aside>
          {l.images?.[0] ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={l.images[0].startsWith('/') ? `${process.env.WEB_URL ?? 'http://localhost:3000'}${l.images[0]}` : l.images[0]} alt="" style={{ borderRadius: 'var(--radius-lg)', aspectRatio: '4 / 3', objectFit: 'cover', width: '100%' }} />
          ) : null}
          <section className="panel" style={{ marginTop: 'var(--space-lg)' }}>
            <h3>Approval</h3>
            <dl className="facts">
              <dt>Approved</dt><dd>{day(l.approvedAt)}</dd>
              {l.status === 'published' ? <><dt>Last checked</dt><dd>{day(l.checkedAt ?? l.approvedAt)}</dd></> : null}
              <dt>Contract ends</dt><dd>{l.contract?.expiresAt ? day(l.contract.expiresAt) : '—'}</dd>
              <dt>Permit</dt><dd>{l.permitNumber ?? '—'}</dd>
            </dl>
            {mayEdit && l.status === 'published' ? <ActionForm action={confirmListing} className=""><input type="hidden" name="id" value={l.id} /><Submit small variant="plain">Still available today</Submit></ActionForm> : null}
          </section>
          {approver && l.status === 'pending_approval' ? (
            <section className="panel">
              <h3>Send back to the agent</h3>
              <ActionForm action={rejectListing}>
                <input type="hidden" name="id" value={l.id} />
                <textarea name="reason" rows={3} placeholder="What needs fixing" required minLength={3} />
                <div><Submit variant="danger" small>Send back</Submit></div>
              </ActionForm>
            </section>
          ) : null}
          {mayEdit ? (
            <section className="panel">
              <h3>More</h3>
              {l.status !== 'archived' ? (
                <ActionForm action={archiveListing} confirm="Take this listing off the website and portals?">
                  <input type="hidden" name="id" value={l.id} />
                  <p className="muted" style={{ fontSize: 'var(--text-sm)' }}>Sold, rented or withdrawn? Archive it to take it off the website and portal feeds.</p>
                  <div><Submit variant="plain" small>Archive</Submit></div>
                </ActionForm>
              ) : (
                <ActionForm action={restoreListing}>
                  <input type="hidden" name="id" value={l.id} />
                  <p className="muted" style={{ fontSize: 'var(--text-sm)' }}>Back on the market? Restore it as a draft, check the details and send it for approval.</p>
                  <div><Submit variant="plain" small>Restore as a draft</Submit></div>
                </ActionForm>
              )}
              {can(session, 'listings.create') ? (
                <ActionForm action={duplicateListing}>
                  <input type="hidden" name="id" value={l.id} />
                  <p className="muted" style={{ fontSize: 'var(--text-sm)' }}>A similar unit? Copy this listing as a new draft. The permit and portals are left for you to set.</p>
                  <div><Submit variant="plain" small>Copy as a new draft</Submit></div>
                </ActionForm>
              ) : null}
              {!l.approvedAt && l.status !== 'published' ? (
                <ActionForm action={deleteListing} confirm="Delete this draft for good? This can't be undone.">
                  <input type="hidden" name="id" value={l.id} />
                  <p className="muted" style={{ fontSize: 'var(--text-sm)' }}>Never went live? Delete the draft for good.</p>
                  <div><Submit variant="danger" small>Delete draft</Submit></div>
                </ActionForm>
              ) : null}
            </section>
          ) : null}
        </aside>
      </div>
    </>
  );
}
