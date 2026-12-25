import { figure, figureText, INVESTOR_WORDS, type ReportItem } from '@re/shared';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ActionForm, Submit } from '@/components/forms';
import { Empty, PageHead } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { getAreas } from '@/lib/data';
import { day, when } from '@/lib/format';
import { can, requirePermission } from '@/lib/session';
import { draftReport, saveInvestor } from '../actions';
import { ProfileFields, REPORT_WORDS, type InvestorRow, wants } from '../parts';

export const metadata = { title: 'Investor' };

interface Full extends InvestorRow {
  name: string; email: string | null; phone: string | null; interest: { enquired: { id: string; title: string } | null; viewings: { id: string; title: string; state: string; at: string }[] };
  matchCount: number; matches: ReportItem[]; reports: { id: string; kind: string; state: string; title: string; createdAt: string; decidedAt: string | null }[];
}

export default async function InvestorPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requirePermission('leads.read');
  const { id } = await params;
  let p: Full;
  try {
    p = await api<Full>(`/investors/${encodeURIComponent(id)}`);
  } catch (e) {
    if (e instanceof ApiError && [400, 403, 404].includes(e.status)) notFound();
    throw e;
  }
  const areas = await getAreas();
  const may = can(session, 'leads.update');
  return (
    <>
      <PageHead title={p.name} back={{ href: '/investors', label: 'Investors' }} intro={wants(p, areas)}><Link className="btn small" href={`/leads/${p.leadId}`}>Open the lead</Link></PageHead>
      <section className="section">
        <h2>Homes that fit <small>{p.matchCount}</small></h2>
        {p.matches.length ? (
          <ActionForm action={draftReport} className="form">
            <input type="hidden" name="id" value={p.id} />
            <div className="table-wrap">
              <table>
                <thead><tr><th><span className="sr-only">Compare</span></th><th>Home</th><th className="num">Price</th><th className="num">Per sq ft</th><th className="num">Est. rent a year</th><th className="num">Est. gross yield</th><th>Note</th></tr></thead>
                <tbody>
                  {p.matches.map((m) => (
                    <tr key={m.id}>
                      <td><input type="checkbox" name="home" value={`${m.kind}:${m.id}`} aria-label={`Compare ${m.title}`} /></td>
                      <td><Link href={m.kind === 'unit' ? `/inventory/units/${m.id}` : `/listings/${m.id}`}>{m.title}</Link> <span className="muted">{[m.reference, m.areaName].filter(Boolean).join(' · ')}</span></td>
                      {(['price', 'psf', 'rent', 'gross_yield'] as const).map((k) => <td key={k} className="num">{figureText(figure(m.figures, k)!)}</td>)}
                      <td>{m.but.map((b) => INVESTOR_WORDS.en.fit[b]).join('. ')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {may ? <div><Submit>Draft a comparison of the ticked homes</Submit></div> : null}
          </ActionForm>
        ) : <div className="table-wrap"><Empty title="Nothing fits right now">Widen the profile, or wait: a draft is made when something new fits.</Empty></div>}
      </section>
      <div className="split">
        <section className="panel">
          <h3>Profile</h3>
          {may ? <ActionForm action={saveInvestor} className="form cols"><input type="hidden" name="id" value={p.id} /><ProfileFields p={p} areas={areas} /></ActionForm> : <p>{wants(p, areas)}</p>}
        </section>
        <aside>
          <section className="panel">
            <h3>Reports and alerts</h3>
            {p.reports.length ? <ul>{p.reports.map((r) => <li key={r.id}><Link href={`/investors/reports/${r.id}`}>{r.title}</Link> <span className={`chip ${REPORT_WORDS[r.state]?.tone ?? ''}`}>{REPORT_WORDS[r.state]?.text}</span> <small className="muted">{when(r.decidedAt ?? r.createdAt)}</small></li>)}</ul> : <p className="muted">None yet.</p>}
          </section>
          <section className="panel">
            <h3>What they looked at</h3>
            {p.interest.enquired || p.interest.viewings.length ? <ul>{p.interest.enquired ? <li>Asked about <Link href={`/listings/${p.interest.enquired.id}`}>{p.interest.enquired.title}</Link></li> : null}{p.interest.viewings.map((v, i) => <li key={i}>Viewing of <Link href={`/listings/${v.id}`}>{v.title}</Link>, {day(v.at)}</li>)}</ul> : <p className="muted">No enquiries or viewings on record.</p>}
            <p className="muted" style={{ fontSize: 'var(--text-sm)' }}>{p.alertsOkAt ? `Agreed to email alerts, ${day(p.alertsOkAt)}.` : 'Hasn’t agreed to email alerts yet, so an alert can’t be emailed to them.'}</p>
          </section>
        </aside>
      </div>
    </>
  );
}
