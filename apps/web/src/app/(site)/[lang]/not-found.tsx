import Link from '@/components/link';
import { openSite } from '@/lib/i18n/server';

export default async function NotFound() {
  const { brand: { voice, h }, i: { t } } = await openSite();
  return (
    <main className="wrap page-top" style={{ minHeight: '50vh' }}>
      <h1 className="display">{h(voice.notFoundTitle)}</h1>
      <p className="lede">{t('The home may have sold or been let.')} <Link href="/buy">{t('See what’s available now')}</Link>.</p>
    </main>
  );
}
