import { EnquiryForm } from '@/components/enquiry';
import { getBrand, getI18n } from '@/lib/i18n/server';

export async function generateMetadata() {
  const { t, languages, alternates } = await getI18n();
  return { title: t('Contact'), ...(languages.length > 1 ? { alternates: alternates('/contact') } : {}) };
}

export default async function ContactPage() {
  const { t } = await getI18n();
  const { site, h } = await getBrand();
  const p = site?.profile ?? {};
  return (
    <main className="wrap detail page-top">
      <div>
        <h1 className="display">{h('Speak to an advisor')}</h1>
        <p className="lede">{t('Buying, renting, selling or letting. We’ll put you through to the agent who knows the area.')}</p>
        <dl className="facts">
          {p.phone ? <div><span>{t('Phone')}</span><b dir="ltr">{p.phone}</b></div> : null}
          {p.email ? <div><span>{t('Email')}</span><b>{p.email}</b></div> : null}
          {p.address ? <div><span>{t('Office')}</span><b>{p.address}</b></div> : null}
        </dl>
      </div>
      <aside className="aside">
        <EnquiryForm source="contact page" />
      </aside>
    </main>
  );
}
