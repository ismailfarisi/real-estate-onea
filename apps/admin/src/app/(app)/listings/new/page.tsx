import { ActionForm, Submit } from '@/components/forms';
import { PageHead } from '@/components/ui';
import { getAgents, getAreas } from '@/lib/data';
import { can, requirePermission } from '@/lib/session';
import { createListing } from '../actions';
import { ListingFields } from '../listing-form';

export const metadata = { title: 'New listing' };

export default async function NewListingPage() {
  const session = await requirePermission('listings.create');
  const [areas, agents] = await Promise.all([getAreas(), getAgents()]);
  return (
    <>
      <PageHead title="New listing" back={{ href: '/listings', label: 'Listings' }} intro="Saved as a draft. Fill in what you have now and send it for approval when it’s ready." />
      <section className="panel">
        <ActionForm action={createListing} className="form cols">
          <ListingFields v={{}} areas={areas} agents={agents} showContract={can(session, 'listings.approve')} pickAgent={session.grants['listings.create'] !== 'own'} />
          <div className="wide"><Submit>Save draft</Submit></div>
        </ActionForm>
      </section>
    </>
  );
}
