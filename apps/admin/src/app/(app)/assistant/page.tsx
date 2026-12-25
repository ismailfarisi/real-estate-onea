import Link from 'next/link';
import type { TenantSettings } from '@re/shared';
import { ActionForm, Submit } from '@/components/forms';
import { Field, PageHead } from '@/components/ui';
import { api } from '@/lib/api';
import { getAgents } from '@/lib/data';
import { count, label } from '@/lib/format';
import { requirePermission } from '@/lib/session';
import { saveAssistant } from './actions';

export const metadata = { title: 'Assistant' };

interface Report { available: boolean; provider: 'guided' | 'openrouter'; model: string; reason: 'no_key' | 'no_model' | 'budget' | 'guided' | null; budgetUsd: number; spentUsd: number; byPurpose: { purpose: string; calls: number; failed: number; usd: number }[] }

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const REASON: Record<string, string> = {
  no_key: 'No AI key is saved, so the built-in replies answer. Add one under Settings, Keys.', no_model: 'No model is chosen, so the built-in replies answer. Name one below.',
  budget: 'This month’s budget is used up, so the built-in replies answer until next month or until you raise it.', guided: 'This server uses the built-in replies only.',
};

export default async function AssistantPage() {
  await requirePermission('settings.manage');
  const [s, r, agents] = await Promise.all([api<TenantSettings>('/settings'), api<Report>('/assistant/report'), getAgents()]);
  const a = s.assistant;
  const v = s.viewings;
  return (
    <>
      <PageHead title="Assistant" intro="The property assistant on the website: it finds homes, writes down what people want, and sets up viewings. It only states prices and facts that are on a live listing." />
      <section className="panel">
        <h3>Now</h3>
        <p>{!r.available ? 'Switched off on this server (AI_PROVIDER).' : !a.enabled ? 'Off. The website shows no chat.' : r.provider === 'openrouter' ? `Answering with ${r.model}.` : REASON[r.reason ?? 'guided']}</p>
        <p className="muted" style={{ fontSize: 'var(--text-sm)' }}>Spent this month: {usd.format(r.spentUsd)} of {usd.format(r.budgetUsd)}.{r.byPurpose.length ? ` ${r.byPurpose.map((p) => `${label(p.purpose)}: ${count(p.calls)} calls, ${usd.format(p.usd)}${p.failed ? `, ${count(p.failed)} failed` : ''}`).join(' · ')}` : ''}</p>
      </section>
      <ActionForm action={saveAssistant} className="form">
        <section className="panel">
          <h3>On the website</h3>
          <div className="form cols">
            <label className="check wide"><input type="checkbox" name="enabled" defaultChecked={a.enabled} /> Show the assistant to visitors</label>
            <label className="check wide"><input type="checkbox" name="searchBox" defaultChecked={a.searchBox} /> Let visitors describe the home they want instead of using filters</label>
            <Field label="What it calls itself" hint="It always says it is automated." name="assistant.name"><input name="name" defaultValue={a.name} required minLength={2} maxLength={40} /></Field>
            <Field label="Its replies"><select name="mode" defaultValue={a.mode}><option value="approve">Wait for a person to approve each one</option><option value="auto">Go straight to the visitor</option></select></Field>
            <Field label="Chats with no agent yet go to"><select name="handoverUserId" defaultValue={a.handoverUserId}><option value="">The owner and admins</option>{agents.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>
            <Field label="Check in with quiet visitors after (hours)" hint="Like 24, 72. Empty means never. Only people who left an email or use WhatsApp." name="assistant.followUpHours"><input name="followUpHours" defaultValue={a.followUpHours.join(', ')} /></Field>
          </div>
        </section>
        <section className="panel">
          <h3>AI model and limits</h3>
          <div className="form cols">
            <Field label="Model" hint="As OpenRouter names it, like vendor/model. Empty uses the server’s." name="assistant.model"><input name="model" defaultValue={a.model} /></Field>
            <Field label="Most to spend in a month (US dollars)" hint="After that the built-in replies take over." name="assistant.monthlyBudgetUsd"><input name="monthlyBudgetUsd" type="number" min={0} max={10000} step="0.01" defaultValue={a.monthlyBudgetUsd} /></Field>
            <Field label="Messages in one chat before a person takes over" name="assistant.maxMessages"><input name="maxMessages" type="number" min={5} max={200} defaultValue={a.maxMessages} /></Field>
          </div>
        </section>
        <section className="panel">
          <h3>Viewings</h3>
          <div className="form cols">
            <fieldset className="wide" style={{ border: 0, padding: 0 }}><legend style={{ fontSize: 'var(--text-sm)', fontWeight: 500, marginBottom: 'var(--space-2xs)' }}>Days</legend><div className="actions">{[1, 2, 3, 4, 5, 6, 0].map((d) => <label key={d} className="check"><input type="checkbox" name="days" value={d} defaultChecked={v.days.includes(d)} /> {DAYS[d]}</label>)}</div></fieldset>
            <Field label="From (Dubai time)" name="viewings.from"><input name="from" type="time" defaultValue={v.from} required /></Field>
            <Field label="Until" name="viewings.to"><input name="to" type="time" defaultValue={v.to} required /></Field>
            <Field label="Length"><select name="slotMinutes" defaultValue={v.slotMinutes}>{[15, 30, 45, 60, 90, 120].map((m) => <option key={m} value={m}>{m} minutes</option>)}</select></Field>
            <Field label="Shortest notice (hours)" name="viewings.noticeHours"><input name="noticeHours" type="number" min={0} max={336} defaultValue={v.noticeHours} /></Field>
            <Field label="A time picked in the chat"><select name="confirm" defaultValue={v.confirm}><option value="agent">Waits for the agent to confirm</option><option value="instant">Is booked at once if it’s free (only when replies go straight out)</option></select></Field>
            <Field label="Remind before a viewing (hours)" hint="Like 24, 2." name="viewings.reminderHours"><input name="reminderHours" defaultValue={v.reminderHours.join(', ')} /></Field>
          </div>
        </section>
        <section className="panel">
          <h3>WhatsApp</h3>
          <div className="form cols">
            <label className="check wide"><input type="checkbox" name="whatsappOn" defaultChecked={s.whatsapp.enabled} /> Answer on WhatsApp Business too</label>
            <Field label="Phone number ID" hint="From Meta’s WhatsApp Manager. The keys go under Settings." name="whatsapp.phoneNumberId"><input name="phoneNumberId" inputMode="numeric" defaultValue={s.whatsapp.phoneNumberId} /></Field>
          </div>
        </section>
        <div><Submit>Save</Submit></div>
      </ActionForm>
      <p className="muted" style={{ marginTop: 'var(--space-md)' }}>See the conversations under <Link href="/chats">Chats</Link> and the diary under <Link href="/viewings">Viewings</Link>.</p>
    </>
  );
}
