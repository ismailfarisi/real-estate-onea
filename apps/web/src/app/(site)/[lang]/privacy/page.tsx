import type { Metadata } from 'next';
import { DEFAULT_LANG } from '@re/shared';
import { Body } from '@/components/entry';
import { date } from '@/lib/format';
import type { Entry } from '@/lib/api';
import { defaultPrivacy, legalContact } from '@/lib/legal';
import { getBrand, getI18n, pub } from '@/lib/i18n/server';

export const revalidate = 300;

/** The brokerage's own "privacy" page from Website content when it has published one, otherwise starting wording. */
async function load() {
  const [page, { site, stop }] = await Promise.all([pub<Entry>('/content/page/privacy'), getBrand()]);
  const p = site?.profile ?? {};
  const name = site?.name ?? 'We';
  return { page, stop, body: page?.body || defaultPrivacy(legalContact(name, p), !!site?.assistant, !!site?.assistant?.voice) };
}

export async function generateMetadata(): Promise<Metadata> {
  const [{ page }, { t, alternates }] = await Promise.all([load(), getI18n()]);
  return { title: page?.seo?.title || page?.title || t('Privacy notice'), description: page?.seo?.description || page?.excerpt || undefined, alternates: alternates('/privacy') };
}

export default async function Page() {
  const { page, body, stop } = await load();
  const i = await getI18n();
  const { t } = i;
  return (
    <main>
      <section className="band">
        <div className="wrap" style={{ maxWidth: 760 }}>
          <h1 className="display">{stop(page?.title ?? t('Privacy notice'))}</h1>
          {page?.publishedAt ? <p className="label">{t('Updated {date}', { date: date(page.publishedAt, i) })}</p> : null}
          <div style={{ marginTop: 'var(--space-xl)' }}>{/* The standard wording is only written in English: legal text isn't translated by software. */}
          <Body text={body} translation={page?.body ? page.translation : i.lang === DEFAULT_LANG ? undefined : null} /></div>
        </div>
      </section>
    </main>
  );
}
