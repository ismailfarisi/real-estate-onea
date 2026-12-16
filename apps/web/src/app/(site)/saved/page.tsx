import type { Metadata } from 'next';
import { digits } from '@/components/home-card';
import { getSite } from '@/lib/api';
import { SavedHomes } from './saved-homes';

export const metadata: Metadata = {
  title: 'Saved homes',
  description: 'The homes you saved on this device.',
  robots: { index: false, follow: true },
  alternates: { canonical: '/saved' },
};

export default async function SavedPage() {
  const site = await getSite();
  return (
    <main className="wrap">
      <section className="band tight">
        <div className="band-head">
          <div><p className="eyebrow">01 · Your list</p><h1 className="display sm">Saved Homes.</h1></div>
        </div>
        <p className="muted">Saved on this device only. Nothing is shared with us until you enquire.</p>
        <SavedHomes phone={site?.profile.phone} whatsapp={digits(site?.profile.whatsapp)} />
      </section>
    </main>
  );
}
