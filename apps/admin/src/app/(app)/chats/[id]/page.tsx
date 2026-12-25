import Link from 'next/link';
import { notFound } from 'next/navigation';
import { CHAT_MAX_TEXT, LANGS, type Lang, type Needs } from '@re/shared';
import { ActionForm, Submit } from '@/components/forms';
import { Field, PageHead } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { label, money, when } from '@/lib/format';
import { can, requirePermission } from '@/lib/session';
import { approveReply, closeChat, handBack, rejectReply, sendReply, takeOver } from '../actions';
import { bedsWanted, CHANNEL_WORDS, FINANCE_WORDS, STATE_WORDS, TIMING_WORDS } from '../words';

export const metadata = { title: 'Chat' };

interface Home { id: string; reference: string; title: string; price: string | null; priceWas?: string | null; live: boolean; rentFrequency: string | null; why: string[]; but: string[] }
interface Message { id: string; author: 'visitor' | 'assistant' | 'staff' | 'system'; authorName: string | null; text: string; state: 'sent' | 'waiting' | 'rejected'; homes: Home[]; choices: string[]; createdAt: string; trace: { model?: string; tools?: string[]; held?: { text: string; problems: { detail: string }[] }[]; edited?: boolean } }
interface ChatDetail { id: string; channel: string; language: Lang; state: string; contact: { name?: string; phone?: string; email?: string }; needs: Needs; leadId: string | null; handoverReason: string | null; optedOut: boolean; owner: { id: string; name: string } | null; createdAt: string; messages: Message[] }

const WHO = { visitor: 'Visitor', assistant: 'Assistant', staff: 'Team', system: '' };

export default async function ChatPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await requirePermission('leads.read');
  let c: ChatDetail;
  try {
    c = await api<ChatDetail>(`/chats/${encodeURIComponent(id)}`);
  } catch (e) {
    if (e instanceof ApiError && (e.status === 404 || e.status === 403)) notFound();
    throw e;
  }
  const may = can(session, 'leads.update');
  const n = c.needs;
  const hidden = <input type="hidden" name="chatId" value={c.id} />;
  const lang = c.language === 'en' ? null : LANGS[c.language].name;
  return (
    <>
      <PageHead title={c.contact.name ?? 'Visitor'} back={{ href: '/chats', label: 'Chats' }} intro={<span className={`chip ${STATE_WORDS[c.state]?.tone ?? ''}`}>{STATE_WORDS[c.state]?.text ?? c.state}{c.owner ? `: ${c.owner.name}` : ''}</span>}>
        {c.leadId ? <Link className="btn" href={`/leads/${c.leadId}`}>Open lead</Link> : null}
      </PageHead>
      {c.handoverReason && c.state === 'staff' ? <p className="notice info" style={{ marginBottom: 'var(--space-md)' }}>Passed to a person: {c.handoverReason}</p> : null}
      <div className="split">
        <div>
          <ol className="timeline panel">
            {c.messages.map((m) => (
              <li key={m.id} className={m.state === 'rejected' ? 'muted' : ''}>
                <time dateTime={m.createdAt}>{when(m.createdAt)}</time>
                <div>
                  {m.author === 'system' ? <p className="muted">{m.text}</p> : (
                    <>
                      <b style={{ fontWeight: 500 }}>{m.authorName ?? WHO[m.author]}</b>
                      {m.state === 'waiting' ? <span className="chip warn"> Not sent yet</span> : m.state === 'rejected' ? <span className="chip"> Not sent</span> : null}
                      {m.state === 'waiting' && may ? (
                        <ActionForm action={approveReply} className="form">
                          {hidden}<input type="hidden" name="messageId" value={m.id} />
                          <textarea name="text" defaultValue={m.text} rows={4} maxLength={CHAT_MAX_TEXT} dir="auto" aria-label="Reply" lang={c.language} />
                          <Homes homes={m.homes} />
                          <div className="actions"><Submit>Send to the visitor</Submit></div>
                        </ActionForm>
                      ) : <><p dir="auto" lang={m.author === 'visitor' ? undefined : c.language} style={{ whiteSpace: 'pre-line', marginTop: 'var(--space-2xs)' }}>{m.text}</p><Homes homes={m.homes} /></>}
                      {m.state === 'waiting' && may ? (
                        <ActionForm action={rejectReply} className="">
                          {hidden}<input type="hidden" name="messageId" value={m.id} /><Submit small variant="plain">Don’t send</Submit>
                        </ActionForm>
                      ) : null}
                      {m.trace.held?.length ? (
                        <details><summary className="muted" style={{ fontSize: 'var(--text-xs)' }}>A first version was stopped by the fact check</summary>
                          {m.trace.held.map((x, i) => <p key={i} style={{ fontSize: 'var(--text-sm)' }}><s>{x.text}</s><span className="sub">{x.problems.map((p) => p.detail).join('. ')}</span></p>)}
                        </details>
                      ) : null}
                    </>
                  )}
                </div>
              </li>
            ))}
          </ol>
          {may && c.channel !== 'voice' ? (
            <section className="panel" style={{ marginTop: 'var(--space-lg)' }}>
              <h3>Write to them yourself</h3>
              <ActionForm action={sendReply} className="form">
                {hidden}
                <Field label="Message" wide hint={lang ? `They are using ${lang}.` : undefined}><textarea name="text" rows={3} maxLength={CHAT_MAX_TEXT} dir="auto" required /></Field>
                <div><Submit>Send</Submit></div>
              </ActionForm>
            </section>
          ) : null}
        </div>
        <aside>
          <section className="panel">
            <h3>What they want</h3>
            <dl className="facts">
              <dt>Looking to</dt><dd>{label(n.purpose)}</dd>
              <dt>Area</dt><dd>{n.areas?.map((a) => label(a.replace(/-/g, ' '))).join(', ') || '—'}</dd>
              <dt>Type</dt><dd>{n.types?.map(label).join(', ') || '—'}</dd>
              <dt>Bedrooms</dt><dd>{n.minBeds !== undefined || n.maxBeds !== undefined ? bedsWanted(n) : '—'}</dd>
              <dt>Budget</dt><dd>{n.budgetMax ? `${n.budgetMin ? `${money(n.budgetMin)} to ` : 'Up to '}${money(n.budgetMax)}` : n.budgetMin ? `From ${money(n.budgetMin)}` : '—'}{n.purpose === 'rent' && (n.budgetMax || n.budgetMin) ? <span className="sub">a year</span> : null}</dd>
              <dt>When</dt><dd>{n.timing ? TIMING_WORDS[n.timing] : '—'}</dd>
              <dt>Paying by</dt><dd>{n.finance ? FINANCE_WORDS[n.finance] : '—'}</dd>
              {n.readyBy ? (<><dt>Ready by</dt><dd>{n.readyBy}</dd></>) : null}
              {n.mustHave?.length ? (<><dt>Must have</dt><dd>{n.mustHave.join(', ')}</dd></>) : null}
              <dt>Phone</dt><dd>{c.contact.phone ?? '—'}</dd>
              <dt>Email</dt><dd>{c.contact.email ?? '—'}</dd>
              <dt>Came through</dt><dd>{CHANNEL_WORDS[c.channel] ?? c.channel}</dd>
            </dl>
            {c.optedOut ? <p className="notice info" style={{ marginTop: 'var(--space-md)' }}>They asked not to be messaged again.</p> : null}
          </section>
          {may ? (
            <section className="panel">
              <h3>Who answers</h3>
              <div className="actions">
                {c.state === 'assistant' ? <ActionForm action={takeOver} className="">{hidden}<Submit small>Take over</Submit></ActionForm> : <ActionForm action={handBack} className="">{hidden}<Submit small variant="plain">Give back to the assistant</Submit></ActionForm>}
                {c.state === 'closed' ? null : <ActionForm action={closeChat} className="">{hidden}<Submit small variant="plain">Close chat</Submit></ActionForm>}
              </div>
            </section>
          ) : null}
        </aside>
      </div>
    </>
  );
}

function Homes({ homes }: { homes: Home[] }) {
  if (!homes.length) return null;
  return (
    <ul style={{ fontSize: 'var(--text-sm)', paddingLeft: 'var(--space-md)' }}>
      {homes.map((h) => (
        <li key={h.id}>
          <Link href={`/listings/${h.id}`}>{h.title}</Link> · {h.live ? money(h.price) : 'no longer on the website'}
          {h.live && h.priceWas !== undefined ? <span className="chip warn">was {money(h.priceWas)} when written</span> : null}
          <span className="sub">{[h.reference, ...h.why, ...h.but].join(' · ')}</span>
        </li>
      ))}
    </ul>
  );
}
