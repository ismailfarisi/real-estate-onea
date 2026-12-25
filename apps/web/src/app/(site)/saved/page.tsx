import type { Metadata } from 'next';
import { digits } from '@/components/home-card';
import { getBrand } from '@/lib/brand';
import { SavedHomes } from './saved-homes';

export const metadata: Metadata = {
  title: 'Saved homes',
  description: 'The homes you saved on this device.',
  robots: { index: false, follow: true },
  alternates: { canonical: '/saved' },
};

export default async function SavedPage() {
  const { site, h, headlines } = await getBrand();
  return (
    <main className="wrap">
      <section className="band tight">
        <div className="band-head">
          <div><p className="eyebrow">{headlines === 'statement' ? '01 · ' : ''}Your list</p><h1 className="display sm">{h('Saved homes')}</h1></div>
        </div>
        <p className="muted">Saved on this device only. Nothing is shared with us until you enquire.</p>
        <SavedHomes phone={site?.profile.phone} whatsapp={digits(site?.profile.whatsapp)} />
      </section>
    </main>
  );
}
