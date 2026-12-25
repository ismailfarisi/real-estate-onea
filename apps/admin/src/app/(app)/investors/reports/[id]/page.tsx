import type { ReportItem } from '@re/shared';
import { notFound } from 'next/navigation';
import { ActionForm, Submit } from '@/components/forms';
import { PageHead } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { when } from '@/lib/format';
import { can, requirePermission } from '@/lib/session';
import { decideReport, editReport } from '../../actions';
import { Comparison, REPORT_WORDS } from '../../parts';

export const metadata = { title: 'Investor report' };

interface Report { id: string; investorId: string; kind: string; state: string; title: string; text: string; items: ReportItem[]; language: string; writtenBy: string; sentBy: string | null; createdAt: string; decidedAt: string | null; name: string; email: string | null; alertsOkAt: string | null; message: string }

/** A draft as the investor would get it. It goes nowhere until someone presses one of the buttons. */
export default async function ReportPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requirePermission('leads.read');
  const { id } = await params;
  let r: Report;
  try {
    r = await api<Report>(`/investors/reports/${encodeURIComponent(id)}`);
  } catch (e) {
    if (e instanceof ApiError && [400, 403, 404].includes(e.status)) notFound();
    throw e;
  }
  const may = r.state === 'waiting' && can(session, 'leads.update');
  const Act = ({ what, text, variant }: { what: string; text: string; variant?: 'accent' | 'plain' }) => <ActionForm action={decideReport} className="" confirm={what === 'email' ? `Email this to ${r.email}?` : undefined}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="what" value={what} /><Submit small variant={variant ?? 'plain'}>{text}</Submit></ActionForm>;
  return (
    <>
      <PageHead title={r.title} back={{ href: `/investors/${r.investorId}`, label: r.name }} intro={<><span className={`chip ${REPORT_WORDS[r.state]?.tone ?? ''}`}>{REPORT_WORDS[r.state]?.text}</span> <span className="muted">{r.kind === 'alert' ? 'Alert' : 'Report'}, {when(r.decidedAt ?? r.createdAt)} · words by {r.writtenBy === 'built-in' ? 'the built-in text' : r.writtenBy}{r.sentBy === 'self' ? ' · sent by hand' : r.sentBy ? ' · by email' : ''}</span></>} />
      <Comparison items={r.items} />
      <div className="split" style={{ marginTop: 'var(--space-lg)' }}>
        <section className="panel">
          <h3>What they get</h3>
          <pre dir={r.language === 'ar' ? 'rtl' : 'ltr'} style={{ whiteSpace: 'pre-wrap', font: 'inherit', margin: 0 }}>{r.message}</pre>
        </section>
        <aside>
          {may ? (
            <>
              <section className="panel">
                <h3>Send it?</h3>
                <p className="muted" style={{ fontSize: 'var(--text-sm)' }}>Prices are checked once more when you send. If one has moved, you see the new draft first.</p>
                <div className="actions">
                  {r.email && (r.kind === 'report' || r.alertsOkAt) ? <Act what="email" text={`Email it to ${r.name}`} variant="accent" /> : null}
                  <Act what="self" text="I sent it myself" />
                  <Act what="no" text="Don’t send" />
                </div>
                {!r.email ? <p className="muted">There is no email address on the lead.</p> : r.kind === 'alert' && !r.alertsOkAt ? <p className="muted">They haven’t agreed to email alerts yet.</p> : null}
              </section>
              <section className="panel">
                <h3>Change the words</h3>
                <ActionForm action={editReport}>
                  <input type="hidden" name="id" value={r.id} />
                  <textarea name="text" rows={6} defaultValue={r.text} maxLength={3000} dir={r.language === 'ar' ? 'rtl' : 'ltr'} aria-label="Text" required />
                  <p className="muted" style={{ fontSize: 'var(--text-sm)' }}>The figures and the closing lines are added by the system. Words of advice or promises are refused.</p>
                  <div><Submit small>Save the words</Submit></div>
                </ActionForm>
              </section>
            </>
          ) : null}
        </aside>
      </div>
    </>
  );
}
