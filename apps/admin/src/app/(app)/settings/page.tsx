import type { TenantSettings } from '@re/shared';
import { ActionForm, Submit } from '@/components/forms';
import { Field, PageHead } from '@/components/ui';
import { api } from '@/lib/api';
import { getStages } from '@/lib/data';
import { removeStage, saveSettings, saveStage } from './actions';
import { requirePermission } from '@/lib/session';

export const metadata = { title: 'Settings' };

export default async function SettingsPage() {
  await requirePermission('settings.manage');
  const [s, stages] = await Promise.all([api<TenantSettings>('/settings'), getStages()]);
  return (
    <>
      <PageHead title="Settings" intro="How leads are shared out, what happens when someone doesn’t respond, and how the brokerage handles people leaving." />
      <ActionForm action={saveSettings} className="form">
        <section className="panel">
          <h3>Who gets a new lead</h3>
          <div className="form">
            <label className="check"><input type="checkbox" name="useListingAgent" defaultChecked={s.assignment.useListingAgent} /> A lead on a listing goes to that listing’s agent</label>
            <label className="check"><input type="checkbox" name="useAreaTeam" defaultChecked={s.assignment.useAreaTeam} /> A lead for an area goes to the team that covers it</label>
            <Field label="Anything else">
              <select name="fallback" defaultValue={s.assignment.fallback}><option value="round_robin">Shared out in turn (round-robin)</option><option value="pool">Goes to the pool for agents to claim</option></select>
            </Field>
            <Field label="Same person enquires again">
              <select name="dupStrategy" defaultValue={s.duplicates.strategy}><option value="existing_agent">Goes to the agent who already has them</option><option value="new_assignment">Routed like a new lead</option></select>
            </Field>
            <Field label="Count it as the same person for (days)" hint="0 means always.">
              <input name="matchWindowDays" type="number" min={0} max={3650} defaultValue={s.duplicates.matchWindowDays} />
            </Field>
          </div>
        </section>

        <section className="panel">
          <h3>When an agent doesn’t respond</h3>
          <div className="form cols">
            <label className="check wide"><input type="checkbox" name="nrEnabled" defaultChecked={s.noResponse.enabled} /> Move the lead on if nobody contacts it in time</label>
            <Field label="Time to first contact (minutes)" name="noResponse.minutes"><input name="nrMinutes" type="number" min={1} max={10080} defaultValue={s.noResponse.minutes} /></Field>
            <Field label="Then send it to">
              <select name="nrAction" defaultValue={s.noResponse.action}><option value="next_agent">The next agent</option><option value="team_leader">The team leader</option></select>
            </Field>
            <Field label="Times to pass it on before the team leader takes it" name="noResponse.maxEscalations"><input name="nrMax" type="number" min={0} max={20} defaultValue={s.noResponse.maxEscalations} /></Field>
          </div>
        </section>

        <section className="panel">
          <h3>Lead pool</h3>
          <div className="form cols">
            <Field label="Claims per agent per day" name="pool.dailyClaimCap"><input name="dailyClaimCap" type="number" min={0} max={1000} defaultValue={s.pool.dailyClaimCap} /></Field>
            <Field label="Return unworked claims after (hours)" hint="0 turns this off." name="pool.returnAfterHours"><input name="returnAfterHours" type="number" min={0} max={8760} defaultValue={s.pool.returnAfterHours} /></Field>
          </div>
        </section>

        <section className="panel">
          <h3>When someone leaves or takes leave</h3>
          <div className="form cols">
            <Field label="Leaving the company: their leads go to">
              <select name="onTerminate" defaultValue={s.agentExit.onTerminate}><option value="team_leader">Their team leader</option><option value="round_robin">Shared out to the team</option><option value="pool">The pool</option></select>
            </Field>
            <Field label="On leave: their open leads">
              <select name="onLeave" defaultValue={s.agentExit.onLeave}><option value="keep">Stay with them</option><option value="team_leader">Go to their team leader</option><option value="round_robin">Are shared out to the team</option></select>
            </Field>
            <label className="check wide"><input type="checkbox" name="pauseOnLeave" defaultChecked={s.agentExit.pauseAssignmentsOnLeave} /> Don’t send new leads to people on leave</label>
          </div>
        </section>

        <section className="panel">
          <h3>Listings, commission and tracking</h3>
          <div className="form cols">
            <label className="check wide"><input type="checkbox" name="requireApproval" defaultChecked={s.listings.requireApproval} /> Listings need an admin’s approval before going live</label>
            <Field label="Agent’s default share of commission (%)" name="commission.defaultAgentSharePercent"><input name="agentShare" type="number" min={0} max={100} defaultValue={s.commission.defaultAgentSharePercent} /></Field>
            <label className="check wide"><input type="checkbox" name="whatsappTracking" defaultChecked={s.integrations.whatsappTracking} /> Offer WhatsApp tracking to agents (optional for them)</label>
            <label className="check wide"><input type="checkbox" name="callTracking" defaultChecked={s.integrations.callTracking} /> Offer call tracking to agents (optional for them)</label>
          </div>
        </section>
        <div><Submit>Save settings</Submit></div>
      </ActionForm>

      <section className="section">
        <h2>Lead stages <small>won and lost stages close a lead; add your own in between</small></h2>
        <div className="panel form">
          {[...stages.filter((st) => !st.archived), { id: '', name: '', category: 'open' as const, position: stages.length, isDefault: false, archived: false }].map((st) => (
            <div key={st.id || 'new'} className="actions">
              <ActionForm action={saveStage} className="actions">
                <input type="hidden" name="id" value={st.id} />
                <input name="name" defaultValue={st.name} placeholder="New stage" required maxLength={80} aria-label="Stage name" style={{ width: 200 }} />
                <select name="category" defaultValue={st.category} aria-label="Kind" style={{ width: 'auto' }} disabled={st.isDefault}>
                  <option value="open">Still open</option><option value="won">Won</option><option value="lost">Lost</option>
                </select>
                {st.isDefault ? <input type="hidden" name="category" value={st.category} /> : null}
                <input name="position" type="number" min={0} max={1000} defaultValue={st.position} aria-label="Order" style={{ width: 72 }} />
                <Submit small variant="plain">{st.id ? 'Save' : 'Add stage'}</Submit>
              </ActionForm>
              {st.id && !st.isDefault ? (
                <ActionForm action={removeStage} className="" confirm={`Remove the ${st.name} stage?`}>
                  <input type="hidden" name="id" value={st.id} />
                  <Submit small variant="danger">Remove</Submit>
                </ActionForm>
              ) : null}
            </div>
          ))}
        </div>
      </section>
    </>
  );
}
