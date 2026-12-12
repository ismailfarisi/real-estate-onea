import { EnquiryForm } from '@/components/enquiry';
import { getSite } from '@/lib/api';

export const metadata = { title: 'Contact' };

export default async function ContactPage() {
  const site = await getSite();
  const p = site?.profile ?? {};
  return (
    <main className="wrap detail page-top">
      <div>
        <h1 className="display">Tell us what you’re looking for</h1>
        <p className="lede">Buying, renting, selling or letting. We’ll put you through to the agent who knows the area.</p>
        <dl className="facts">
          {p.phone ? <div><span>Phone</span><b>{p.phone}</b></div> : null}
          {p.email ? <div><span>Email</span><b>{p.email}</b></div> : null}
          {p.address ? <div><span>Office</span><b>{p.address}</b></div> : null}
        </dl>
      </div>
      <aside className="aside">
        <EnquiryForm source="contact page" />
      </aside>
    </main>
  );
}
