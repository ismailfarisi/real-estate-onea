import type { Metadata } from 'next';
import { digits } from '@/components/home-card';
import { SavedHomes } from './saved-homes';
import { getBrand, getI18n } from '@/lib/i18n/server';

export async function generateMetadata(): Promise<Metadata> {
  const { t, href } = await getI18n();
  return { title: t('Saved homes'), description: t('The homes you saved on this device.'), robots: { index: false, follow: true }, alternates: { canonical: href('/saved') } };
}

export default async function SavedPage() {
  const { t } = await getI18n();
  const { site, h, headlines } = await getBrand();
  return (
    <main className="wrap">
      <section className="band tight">
        <div className="band-head">
          <div><p className="eyebrow">{headlines === 'statement' ? '01 · ' : ''}{t('Your list')}</p><h1 className="display sm">{h('Saved homes')}</h1></div>
        </div>
        <p className="muted">{t('Saved on this device only. Nothing is shared with us until you enquire.')}</p>
        <SavedHomes phone={site?.profile.phone} whatsapp={digits(site?.profile.whatsapp)} />
      </section>
    </main>
  );
}
