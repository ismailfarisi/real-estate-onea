import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ActionForm, Submit } from '@/components/forms';
import { Field, PageHead, Status } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { getAgents, getAreas, getStages } from '@/lib/data';
import { due, label, money, when, sourceLabel } from '@/lib/format';
import { can, requirePermission } from '@/lib/session';
import { PURPOSES, LANGS, type Lang, type Needs } from '@re/shared';
import { assignLead, changeStage, clearFollowUp, deleteLead, logActivity, releaseLead, returnLeadToPool, setFollowUp, updateLead, changeConsent, phoneLead, recordConsent } from '../actions';
import { addViewing } from '../../viewings/actions';
import { CONSENT_WAYS } from '@re/shared';
import { bedsWanted, callOutcome, type CallRow, FINANCE_WORDS, TIMING_WORDS } from '../../chats/words';
import { followUpChip } from '../types';

interface Lead {
  id: string; name: string; email: string | null; phone: string | null; source: string; sourceDetail: string | null; language: Lang | null; purpose: string | null;
  attribution: Record<string, string | boolean | undefined>;
  budgetMin: string | null; budgetMax: string | null; message: string | null; listingId: string | null; areaId: string | null; tags: string[] | null; stageId: string; assignedAgentId: string | null;
  assignmentReason: string | null; claimedFromPoolAt: string | null; firstContactedAt: string | null; responseDueAt: string | null; escalationCount: number;
  duplicateOfId: string | null; inPool: boolean; followUpAt: string | null; followUpNote: string | null; createdAt: string; agent: { id: string; name: string } | null;
  activities: { id: string; type: string; body: string | null; data: Record<string, unknown>; createdAt: string; actorName: string | null }[];
  related: { id: string; createdAt: string; source: string }[];
  needs: Needs;
}

interface LeadCalls { offered: boolean; consent: { way: string; words: string; phone: string; givenAt: string; dncrCheckedAt: string | null; revokedAt: string | null } | null; blocks: { code: string; text: string }[]; calls: (Pick<CallRow, 'id' | 'state' | 'end' | 'about' | 'at' | 'conversationId'>)[] }
const WAYS: Record<string, string> = { website_form: 'On a website form', chat: 'In a chat', message: 'In a message', in_person: 'In person', their_call: 'When they called us' };

const REASONS: Record<string, string> = {
  listing_agent: 'it came in on their listing',
  area_team: 'their team covers the area',
  round_robin: 'it was their turn',
  duplicate_owner: 'they already look after this person',
  manual: 'it was assigned by hand',
  pool_claim: 'they claimed it from the pool',
  escalation: 'the previous agent didn’t respond in time',
  handover: 'the previous agent left or went on leave',
  team_leader: 'it went up to the team leader',
  pool: 'it is waiting in the pool',
  no_eligible_agent: 'no agent was available',
};

function describe(a: Lead['activities'][number], stageName: (id: string) => string) {
  switch (a.type) {
    case 'created': return `Lead came in from ${sourceLabel(String(a.data.source ?? 'unknown'))}`;
    case 'assigned': return `Assigned because ${REASONS[String(a.data.reason)] ?? label(String(a.data.reason))}`;
    case 'stage_change': return `Moved to ${stageName(String(a.data.to))}`;
    case 'reassigned': return `Reassigned${a.data.reason ? ` (${String(a.data.reason)})` : ''}`;
    case 'duplicate_received': return 'The same person enquired again';
    case 'escalated': return 'Not contacted in time, so it moved on';
    case 'returned_to_pool': return 'Returned to the pool';
    case 'claimed': return 'Claimed from the pool';
    case 'follow_up_set': return `Follow-up set for ${when(String(a.data.at ?? ''))}`;
    case 'follow_up_done': return 'Follow-up done';
    default: return label(a.type);
  }
}

export default async function LeadPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await requirePermission('leads.read');
  let lead: Lead;
  try {
    lead = await api<Lead>(`/leads/${id}`);
  } catch (e) {
    if (e instanceof ApiError && (e.status === 404 || e.status === 403)) notFound();
    throw e;
  }
  const [stages, agents, areas, calls, homes] = await Promise.all([
    getStages(), getAgents(), getAreas(), api<LeadCalls>(`/calls/leads/${id}`),
    can(session, 'leads.update') && !lead.inPool ? api<{ items: { id: string; title: string; reference: string }[] }>('/listings', { query: { status: 'published', pageSize: 200 } }).then((r) => r.items) : Promise.resolve([]),
  ]);
  const stage = stages.find((s) => s.id === lead.stageId);
  const d = !lead.firstContactedAt ? due(lead.responseDueAt) : null;
  const mayUpdate = can(session, 'leads.update');
  const follow = followUpChip(lead.followUpAt);
  const open = stage?.category === 'open';

  return (
    <>
      <PageHead title={lead.name} back={{ href: '/leads', label: 'Leads' }} intro={stage ? <Status value={stage.category} text={stage.name} /> : null}>
        {d ? <span className={`chip ${d.late ? 'danger' : 'warn'}`}>First contact {d.text}</span> : null}
        {follow ? <span className={`chip ${follow.tone}`}>{follow.text}</span> : null}
      </PageHead>

      <div className="split">
        <div>
          {mayUpdate ? (
            <section className="panel">
              <h3>Log what happened</h3>
              <ActionForm action={logActivity} className="form cols">
                <input type="hidden" name="leadId" value={lead.id} />
                <Field label="Type">
                  <select name="type" defaultValue="call">
                    <option value="call">Call</option><option value="whatsapp">WhatsApp</option><option value="email">Email</option>
                    <option value="meeting">Meeting</option><option value="viewing">Viewing</option><option value="note">Note</option>
                  </select>
                </Field>
                <Field label="Details" wide><textarea name="body" placeholder="Spoke to them, wants to view on Saturday." /></Field>
                <div className="wide"><Submit>Save</Submit></div>
              </ActionForm>
            </section>
          ) : null}

          <section className="section">
            <h2>Timeline</h2>
            <ol className="timeline panel">
              {lead.activities.map((a) => (
                <li key={a.id}>
                  <time dateTime={a.createdAt}>{when(a.createdAt)}</time>
                  <div>
                    <b style={{ fontWeight: 500 }}>{describe(a, (sid) => stages.find((s) => s.id === sid)?.name ?? 'a new stage')}</b>
                    {a.actorName ? <span className="muted"> · {a.actorName}</span> : null}
                    {a.body ? <p style={{ marginTop: 'var(--space-2xs)' }}>{a.body}</p> : null}
                  </div>
                </li>
              ))}
            </ol>
          </section>
        </div>

        <aside>
          <section className="panel">
            <h3>Details</h3>
            <dl className="facts">
              <dt>Phone</dt><dd>{lead.phone ?? '—'}</dd>
              <dt>Email</dt><dd>{lead.email ?? '—'}</dd>
              <dt>Looking to</dt><dd>{label(lead.purpose)}</dd>
              <dt>Budget</dt><dd>{lead.budgetMax ? `${lead.budgetMin ? `${money(lead.budgetMin)} to ` : 'Up to '}${money(lead.budgetMax)}` : '—'}</dd>
              {lead.needs?.minBeds !== undefined || lead.needs?.maxBeds !== undefined ? (<><dt>Bedrooms</dt><dd>{bedsWanted(lead.needs)}</dd></>) : null}
              {lead.needs?.timing ? (<><dt>When</dt><dd>{TIMING_WORDS[lead.needs.timing]}</dd></>) : null}
              {lead.needs?.finance ? (<><dt>Paying by</dt><dd>{FINANCE_WORDS[lead.needs.finance]}</dd></>) : null}
              {lead.needs?.readyBy ? (<><dt>Ready by</dt><dd>{lead.needs.readyBy}</dd></>) : null}
              {lead.needs?.mustHave?.length ? (<><dt>Must have</dt><dd>{lead.needs.mustHave.join(', ')}</dd></>) : null}
              <dt>Source</dt><dd>{sourceLabel(lead.source)}{lead.sourceDetail ? <span className="sub">{lead.sourceDetail}</span> : null}</dd>
              {lead.language ? (<><dt>Wrote in</dt><dd>{LANGS[lead.language]?.name ?? lead.language}</dd></>) : null}
              <dt>Came in</dt><dd>{when(lead.createdAt)}</dd>
              <dt>Agent</dt><dd>{lead.agent?.name ?? 'In the pool'}{lead.assignmentReason ? <span className="sub">because {REASONS[lead.assignmentReason] ?? label(lead.assignmentReason)}</span> : null}</dd>
              {campaign(lead.attribution).map(([k, v]) => (<span key={k} style={{ display: 'contents' }}><dt>{k}</dt><dd className="clip">{v}</dd></span>))}
              {lead.areaId ? (<><dt>Area</dt><dd>{areas.find((a) => a.id === lead.areaId)?.name ?? '—'}</dd></>) : null}
              {lead.tags?.length ? (<><dt>Tags</dt><dd>{lead.tags.map((t) => <span key={t} className="chip">{t}</span>)}</dd></>) : null}
              {lead.listingId ? (<><dt>Listing</dt><dd><Link href={`/listings/${lead.listingId}`}>Open listing</Link></dd></>) : null}
            </dl>
            {mayUpdate ? (
              <details style={{ marginTop: 'var(--space-md)' }}>
                <summary>Edit details</summary>
                <ActionForm action={updateLead} className="form">
                  <input type="hidden" name="leadId" value={lead.id} />
                  <Field label="Name"><input name="name" defaultValue={lead.name} required maxLength={120} /></Field>
                  <Field label="Phone" hint="With the country code, like +971 50 123 4567"><input name="phone" type="tel" defaultValue={lead.phone ?? ''} /></Field>
                  <Field label="Email"><input name="email" type="email" defaultValue={lead.email ?? ''} /></Field>
                  <Field label="Looking to">
                    <select name="purpose" defaultValue={lead.purpose ?? ''}>
                      <option value="">Not known yet</option>
                      {PURPOSES.map((p) => <option key={p} value={p}>{label(p)}</option>)}
                    </select>
                  </Field>
                  <Field label="Area">
                    <select name="areaId" defaultValue={lead.areaId ?? ''}>
                      <option value="">No area</option>
                      {areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                    </select>
                  </Field>
                  <Field label="Budget from (AED)"><input name="budgetMin" type="number" min={0} step={1000} defaultValue={lead.budgetMin ? Number(lead.budgetMin) : ''} /></Field>
                  <Field label="Budget up to (AED)"><input name="budgetMax" type="number" min={0} step={1000} defaultValue={lead.budgetMax ? Number(lead.budgetMax) : ''} /></Field>
                  <Field label="Tags" hint="Separate with commas, like investor, cash buyer"><input name="tags" defaultValue={lead.tags?.join(', ') ?? ''} /></Field>
                  <div><Submit variant="plain">Save details</Submit></div>
                </ActionForm>
              </details>
            ) : null}
            {lead.message ? <p style={{ marginTop: 'var(--space-md)', fontSize: 'var(--text-sm)' }}>“{lead.message}”</p> : null}
            {lead.related.length ? (
              <p className="notice info" style={{ marginTop: 'var(--space-md)' }}>
                This person has enquired {lead.related.length} other {lead.related.length === 1 ? 'time' : 'times'}:{' '}
                {lead.related.map((r, i) => (<span key={r.id}>{i ? ', ' : ''}<Link href={`/leads/${r.id}`}>{when(r.createdAt)}</Link></span>))}
              </p>
            ) : null}
          </section>

          {mayUpdate && open && !lead.inPool ? (
            <section className="panel">
              <h3>Follow-up</h3>
              {lead.followUpAt ? (
                <div className="follow-now">
                  <p><b style={{ fontWeight: 500 }}>{when(lead.followUpAt)}</b>{lead.followUpNote ? <span className="sub">{lead.followUpNote}</span> : null}</p>
                  <ActionForm action={clearFollowUp}>
                    <input type="hidden" name="leadId" value={lead.id} />
                    <div><Submit variant="plain" small>Mark as done</Submit></div>
                  </ActionForm>
                </div>
              ) : (
                <p className="muted" style={{ fontSize: 'var(--text-sm)', marginBottom: 'var(--space-sm)' }}>No reminder set. Set one so this lead shows up in your follow-ups when it’s due.</p>
              )}
              <ActionForm action={setFollowUp}>
                <input type="hidden" name="leadId" value={lead.id} />
                <div className="actions" role="group" aria-label="Quick picks">
                  <button className="btn small" type="submit" name="preset" value="later_today">In 3 hours</button>
                  <button className="btn small" type="submit" name="preset" value="tomorrow">Tomorrow 10:00</button>
                  <button className="btn small" type="submit" name="preset" value="next_week">Next week</button>
                </div>
                <Field label="Or pick a time (Dubai)"><input type="datetime-local" name="at" /></Field>
                <input name="note" placeholder="What to do (optional)" maxLength={300} aria-label="What to do" />
                <div><Submit variant="plain">{lead.followUpAt ? 'Change follow-up' : 'Set follow-up'}</Submit></div>
              </ActionForm>
            </section>
          ) : null}

          {mayUpdate && lead.purpose !== 'rent' ? (
            <section className="panel">
              <h3>Buying to invest?</h3>
              <p className="muted" style={{ fontSize: 'var(--text-sm)' }}>A profile keeps their budget and target yield, finds what fits and drafts comparisons for you to send.</p>
              <Link className="btn small" href={`/investors?lead=${lead.id}`}>Investor profile</Link>
            </section>
          ) : null}
          {calls.offered ? (
            <section className="panel">
              <h3>Call by the assistant</h3>
              {calls.consent && !calls.consent.revokedAt ? (
                <>
                  <p style={{ fontSize: 'var(--text-sm)' }}>Agreed {(WAYS[calls.consent.way] ?? '').toLowerCase()} on {when(calls.consent.givenAt)}: “{calls.consent.words}”<span className="sub">{calls.consent.dncrCheckedAt ? `Do Not Call Registry checked ${when(calls.consent.dncrCheckedAt)}` : 'Do Not Call Registry not checked yet'}</span></p>
                  {mayUpdate ? (
                    <div className="actions">
                      <ActionForm action={changeConsent} confirm="Have you looked their number up in the Do Not Call Registry, and it isn’t there?"><input type="hidden" name="leadId" value={lead.id} /><input type="hidden" name="what" value="dncr" /><Submit variant="plain" small>I checked the registry</Submit></ActionForm>
                      <ActionForm action={changeConsent} confirm="Write down that they no longer want these calls?"><input type="hidden" name="leadId" value={lead.id} /><input type="hidden" name="what" value="revoke" /><Submit variant="plain" small>They changed their mind</Submit></ActionForm>
                    </div>
                  ) : null}
                </>
              ) : mayUpdate ? (
                <ActionForm action={recordConsent}>
                  <input type="hidden" name="leadId" value={lead.id} />
                  <p className="muted" style={{ fontSize: 'var(--text-sm)' }}>The assistant only phones someone who agreed to it. Write down how they did.</p>
                  <Field label="How they agreed"><select name="way" defaultValue="" required><option value="" disabled>Pick one</option>{CONSENT_WAYS.map((w) => <option key={w} value={w}>{WAYS[w]}</option>)}</select></Field>
                  <Field label="In their words" name="words"><input name="words" minLength={5} maxLength={500} required /></Field>
                  <Field label="When (Dubai)" name="givenAt"><input name="givenAt" type="datetime-local" required /></Field>
                  <div><Submit variant="plain">Save their consent</Submit></div>
                </ActionForm>
              ) : null}
              {calls.blocks.length ? <ul className="muted" style={{ fontSize: 'var(--text-sm)', paddingInlineStart: '1.1em' }}>{calls.blocks.map((b) => <li key={b.code}>{b.text}</li>)}</ul> : mayUpdate ? (
                <ActionForm action={phoneLead} confirm={`Phone ${lead.name} now? The assistant says it is automated and that the call is recorded, and asks before going on.`}>
                  <input type="hidden" name="leadId" value={lead.id} />
                  <Field label="What it’s about" hint="Said in the first sentence, like: your enquiry about homes in Dubai Marina" name="about"><input name="about" minLength={5} maxLength={160} required /></Field>
                  <Field label="Language"><select name="language" defaultValue={lead.language ?? 'en'}><option value="en">English</option><option value="ar">Arabic</option></select></Field>
                  <div><Submit variant="plain">Phone them</Submit></div>
                </ActionForm>
              ) : null}
              {calls.calls.length ? <ul style={{ fontSize: 'var(--text-sm)', paddingInlineStart: '1.1em' }}>{calls.calls.map((x) => <li key={x.id}>{x.conversationId ? <Link href={`/chats/${x.conversationId}`}>{when(x.at)}</Link> : when(x.at)}: {callOutcome(x)}</li>)}</ul> : null}
            </section>
          ) : null}
          {mayUpdate && open && homes.length ? (
            <section className="panel">
              <h3>Book a viewing</h3>
              <ActionForm action={addViewing}>
                <input type="hidden" name="leadId" value={lead.id} />
                <select name="listingId" defaultValue={homes.some((h) => h.id === lead.listingId) ? lead.listingId! : ''} aria-label="Home" required>
                  <option value="" disabled>Pick a home</option>
                  {homes.map((h) => <option key={h.id} value={h.id}>{h.reference}: {h.title}</option>)}
                </select>
                <Field label="Day and time (Dubai)"><input type="datetime-local" name="startsAt" step={900} required /></Field>
                <input name="note" placeholder="Note for the team (optional)" maxLength={500} aria-label="Note" />
                <div><Submit variant="plain">Book viewing</Submit></div>
              </ActionForm>
            </section>
          ) : null}

          {mayUpdate ? (
            <section className="panel">
              <h3>Stage</h3>
              <ActionForm action={changeStage}>
                <input type="hidden" name="leadId" value={lead.id} />
                <select name="stageId" defaultValue={lead.stageId} aria-label="Stage">
                  {stages.filter((s) => !s.archived).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
                <textarea name="note" placeholder="Why it moved (needed when the lead is lost)" rows={2} maxLength={2000} />
                <div><Submit variant="plain">Update stage</Submit></div>
              </ActionForm>
            </section>
          ) : null}

          {can(session, 'leads.assign') ? (
            <section className="panel">
              <h3>Reassign</h3>
              <ActionForm action={assignLead}>
                <input type="hidden" name="leadId" value={lead.id} />
                <select name="agentId" defaultValue={lead.assignedAgentId ?? ''} aria-label="Agent" required>
                  <option value="" disabled>Pick an agent</option>
                  {agents.map((a) => <option key={a.id} value={a.id}>{a.name}{a.status === 'on_leave' ? ' (on leave)' : ''}</option>)}
                </select>
                <input name="reason" placeholder="Reason (optional)" />
                <div><Submit variant="plain">Reassign</Submit></div>
              </ActionForm>
            </section>
          ) : null}

          {can(session, 'leads.assign') && !lead.inPool && lead.assignedAgentId ? (
            <section className="panel">
              <ActionForm action={returnLeadToPool} confirm="Put this lead back in the pool for any agent to claim?">
                <input type="hidden" name="leadId" value={lead.id} />
                <p className="muted" style={{ fontSize: 'var(--text-sm)' }}>Not being worked? Put it back in the pool so another agent can claim it.</p>
                <div><Submit variant="plain" small>Return to pool</Submit></div>
              </ActionForm>
            </section>
          ) : null}

          {can(session, 'leads.delete') ? (
            <section className="panel">
              <ActionForm action={deleteLead} confirm="Delete this lead and its timeline for good? This can't be undone.">
                <input type="hidden" name="leadId" value={lead.id} />
                <p className="muted" style={{ fontSize: 'var(--text-sm)' }}>Spam, a test or entered twice? Delete it for good. Leads with a deal can’t be deleted.</p>
                <div><Submit variant="danger" small>Delete lead</Submit></div>
              </ActionForm>
            </section>
          ) : null}

          {!can(session, 'leads.assign') && lead.claimedFromPoolAt && lead.assignedAgentId === session.user.id && !lead.firstContactedAt ? (
            <section className="panel">
              <ActionForm action={releaseLead} confirm="Put this lead back in the pool?">
                <input type="hidden" name="leadId" value={lead.id} />
                <p className="muted" style={{ fontSize: 'var(--text-sm)' }}>Claimed this by mistake? Put it back so someone else can take it.</p>
                <div><Submit variant="plain" small>Return to pool</Submit></div>
              </ActionForm>
            </section>
          ) : null}
        </aside>
      </div>
    </>
  );
}

/** The ad or campaign that brought the lead in, in words, for the details panel. */
function campaign(a: Record<string, string | boolean | undefined> | null | undefined): [string, string][] {
  if (!a) return [];
  const rows: [string, string | undefined][] = [
    ['Campaign', [a.utmSource, a.utmMedium, a.utmCampaign].filter(Boolean).join(' / ') || (a.campaignId as string | undefined)],
    ['Ad', (a.utmContent as string | undefined) ?? (a.adId as string | undefined)],
    ['Ad click', a.fbclid ? 'Meta' : a.ttclid ? 'TikTok' : a.gclid ? 'Google' : a.sccid ? 'Snapchat' : undefined],
    ['Landing page', a.landingPage as string | undefined],
    ['Lead form', a.formId as string | undefined],
  ];
  return rows.filter((r): r is [string, string] => !!r[1]);
}
