import { TYPED_SECRET_KEYS, type SecretStatus, type TenantSettings } from '@re/shared';
import { ActionForm, Submit } from '@/components/forms';
import { Field, PageHead } from '@/components/ui';
import { api } from '@/lib/api';
import { getStages } from '@/lib/data';
import { newInboundKey, removeStage, saveSecrets, saveSettings, saveStage, saveTracking } from './actions';
import { count, when } from '@/lib/format';
import { requirePermission } from '@/lib/session';

export const metadata = { title: 'Settings' };

export default async function SettingsPage() {
  await requirePermission('settings.manage');
  const [s, stages, secrets, deliveries] = await Promise.all([
    api<TenantSettings>('/settings'),
    getStages(),
    api<SecretStatus>('/settings/secrets'),
    api<Deliveries>('/tracking/deliveries').catch(() => null),
  ]);
  const base = (process.env.PUBLIC_API_URL ?? process.env.API_URL ?? 'http://localhost:4000').replace(/\/$/, '');
  const slug = process.env.TENANT_SLUG ?? 'your-brokerage';
  const t = s.tracking;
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
            <label className="check wide"><input type="checkbox" name="handoverFilter" defaultChecked={s.listings.handoverFilter} /> Let visitors filter off-plan homes by handover year</label>
            <Field label="Ask agents if a live listing is still available after (days)" hint="0 never asks." name="listings.staleAfterDays"><input name="staleAfterDays" type="number" min={0} max={365} defaultValue={s.listings.staleAfterDays} /></Field>
            <Field label="With no answer, take it off the website after (more days)" hint="0 never does." name="listings.hideAfterDays"><input name="hideAfterDays" type="number" min={0} max={365} defaultValue={s.listings.hideAfterDays} /></Field>
            <Field label="Agent’s default share of commission (%)" name="commission.defaultAgentSharePercent"><input name="agentShare" type="number" min={0} max={100} defaultValue={s.commission.defaultAgentSharePercent} /></Field>
            <label className="check wide"><input type="checkbox" name="whatsappTracking" defaultChecked={s.integrations.whatsappTracking} /> Offer WhatsApp tracking to agents (optional for them)</label>
            <label className="check wide"><input type="checkbox" name="callTracking" defaultChecked={s.integrations.callTracking} /> Offer call tracking to agents (optional for them)</label>
          </div>
        </section>
        <div><Submit>Save settings</Submit></div>
      </ActionForm>

      <ActionForm action={saveTracking} className="form">
        <section className="panel">
          <h3>Alerts to agents</h3>
          <div className="form cols">
            <label className="check wide"><input type="checkbox" name="alertEmail" defaultChecked={s.notifications.email} /> Email agents about new leads, leads passed on, pool returns and due follow-ups (each person can turn kinds off under Alerts)</label>
            <Field label="Remind about a follow-up this many minutes before" hint="0 reminds at the time itself."><input name="followUpLeadMinutes" type="number" min={0} max={1440} defaultValue={s.notifications.followUpLeadMinutes} /></Field>
          </div>
        </section>

        <section className="panel">
          <h3>Ad conversion tracking</h3>
          <p className="muted" style={{ fontSize: 'var(--text-sm)', marginBottom: 'var(--space-sm)' }}>
            Tells Meta, TikTok, Google and Snapchat when an ad brings an enquiry, and later when that lead is qualified or won, so their ads find more people like your buyers. Each platform stays off until it is ticked and its ID and key are saved. Visitors who choose “Only necessary” on the cookie banner are not tracked.
          </p>
          <div className="form cols">
            <label className="check wide"><input type="checkbox" name="consentBanner" defaultChecked={t.consentBanner} /> Ask website visitors for cookie consent first (recommended)</label>
            <label className="check wide"><input type="checkbox" name="metaOn" defaultChecked={t.meta.enabled} /> Meta (Facebook and Instagram)</label>
            <Field label="Meta pixel (dataset) ID" name="tracking.meta.pixelId"><input name="metaPixel" inputMode="numeric" defaultValue={t.meta.pixelId} placeholder="1234567890123456" /></Field>
            <Field label="Meta test event code" hint="Only while testing in Events Manager; clear it after." name="tracking.meta.testEventCode"><input name="metaTest" defaultValue={t.meta.testEventCode} placeholder="TEST12345" /></Field>
            <label className="check wide"><input type="checkbox" name="tiktokOn" defaultChecked={t.tiktok.enabled} /> TikTok</label>
            <Field label="TikTok pixel code" name="tracking.tiktok.pixelId"><input name="tiktokPixel" defaultValue={t.tiktok.pixelId} placeholder="C1ABCDEFGHIJ2345" /></Field>
            <Field label="TikTok CRM event set ID" hint="For leads from TikTok lead forms; optional." name="tracking.tiktok.crmEventSetId"><input name="tiktokCrm" inputMode="numeric" defaultValue={t.tiktok.crmEventSetId} /></Field>
            <label className="check wide"><input type="checkbox" name="googleOn" defaultChecked={t.google.enabled} /> Google Ads</label>
            <Field label="Google Ads ID" name="tracking.google.adsId"><input name="googleAds" defaultValue={t.google.adsId} placeholder="AW-123456789" /></Field>
            <Field label="Conversion label for an enquiry" name="tracking.google.leadLabel"><input name="googleLabel" defaultValue={t.google.leadLabel} /></Field>
            <label className="check wide"><input type="checkbox" name="snapOn" defaultChecked={t.snapchat.enabled} /> Snapchat</label>
            <Field label="Snap pixel ID" name="tracking.snapchat.pixelId"><input name="snapPixel" defaultValue={t.snapchat.pixelId} placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx" /></Field>
            <fieldset className="wide" style={{ border: 0, padding: 0 }}>
              <legend style={{ fontSize: 'var(--text-sm)', fontWeight: 500, marginBottom: 'var(--space-2xs)' }}>A lead counts as qualified when it reaches</legend>
              <div className="actions">
                {stages.filter((st) => !st.archived && st.category === 'open').map((st) => (
                  <label key={st.id} className="check"><input type="checkbox" name="qualifiedStages" value={st.name} defaultChecked={t.qualifiedStages.includes(st.name)} /> {st.name}</label>
                ))}
              </div>
            </fieldset>
            <Field label="Event name: enquiry" name="tracking.events.lead"><input name="evLead" defaultValue={t.events.lead} required /></Field>
            <Field label="Event name: qualified lead" name="tracking.events.qualified"><input name="evQualified" defaultValue={t.events.qualified} required /></Field>
            <Field label="Event name: deal won" name="tracking.events.won"><input name="evWon" defaultValue={t.events.won} required /></Field>
          </div>
        </section>
        <div><Submit>Save alerts and tracking</Submit></div>
      </ActionForm>

      <section className="section">
        <h2>Ad platform keys <small>stored encrypted; never shown again after saving</small></h2>
        <ActionForm action={saveSecrets} className="panel form">
          {TYPED_SECRET_KEYS.map((k) => (
            <div key={k} className="secret-row wide">
              <Field label={SECRET_WORDS[k].label} hint={SECRET_WORDS[k].hint} name={k}>
                <input name={k} type="password" autoComplete="off" placeholder={secrets[k]?.set ? `Saved${secrets[k].last4 ? ` (ends ${secrets[k].last4})` : ''}. Type to replace` : 'Not set'} />
              </Field>
              {secrets[k]?.set ? <label className="check"><input type="checkbox" name={`remove.${k}`} /> Remove</label> : <span />}
            </div>
          ))}
          <div><Submit>Save keys</Submit></div>
        </ActionForm>
      </section>

      <section className="section">
        <h2>Lead sources <small>portals and ad lead forms sending enquiries straight in</small></h2>
        <div className="panel form">
          <p className="wide" style={{ fontSize: 'var(--text-sm)' }}>
            Give these addresses to Property Finder, Bayut or Dubizzle (through your account manager, or a lead tool such as Zapier), and to Meta for lead ads. Each enquiry becomes a lead, goes to the agent of the listing it names by reference, and is matched against people you already have.
          </p>
          <dl className="facts wide">
            {(['property_finder', 'bayut', 'dubizzle', 'tiktok_ads', 'meta_ads'] as const).map((src) => (
              <span key={src} style={{ display: 'contents' }}>
                <dt>{SOURCE_WORDS[src]}</dt>
                <dd className="code">{base}/inbound/{slug}/leads/{src}?key=YOUR_KEY</dd>
              </span>
            ))}
            <dt>Meta lead ads webhook</dt>
            <dd className="code">{base}/inbound/{slug}/meta</dd>
            <dt>Property Finder Enterprise API webhook</dt>
            <dd className="code">{base}/inbound/{slug}/property-finder</dd>
            <dt>Portal lead emails</dt>
            <dd className="code">{base}/inbound/{slug}/email?key=YOUR_KEY</dd>
          </dl>
          <p className="wide muted" style={{ fontSize: 'var(--text-sm)' }}>
            Property Finder: ask your account manager for Enterprise API access, save the key, secret and webhook secret above, and subscribe the webhook address to lead events. Bayut and Dubizzle: their Push API token comes from Bayut Pro settings, and the account manager shares the delivery details. Until then, send each portal&apos;s lead notification emails to a mail address that forwards here (the deploy folder has a Cloudflare email worker for this), and each one becomes a lead.
          </p>
          <p className="wide muted" style={{ fontSize: 'var(--text-sm)' }}>
            {secrets.inboundKey?.set ? `A key is set (ends ${secrets.inboundKey.last4}).` : 'No key yet, so these addresses refuse every lead until you make one.'} The Meta webhook uses the verify token, app secret and page token saved above instead of this key.
          </p>
          <ActionForm action={newInboundKey} className="" confirm={secrets.inboundKey?.set ? 'Make a new key? The current one stops working at once, so every portal must be updated.' : undefined}>
            <Submit small variant="plain">{secrets.inboundKey?.set ? 'Replace the key' : 'Make a key'}</Submit>
          </ActionForm>
        </div>
      </section>

      <section className="section">
        <h2>Ad results <small>last 30 days</small></h2>
        <div className="panel form">
          {deliveries ? (
            <>
              <p className="wide" style={{ fontSize: 'var(--text-sm)' }}>
                {['meta', 'tiktok', 'email'].map((ch) => {
                  const of = (st: string) => deliveries.last30Days.filter((d) => d.channel === ch && d.status === st).reduce((a, d) => a + d.n, 0);
                  return `${CHANNEL_WORDS[ch]}: ${count(of('sent'))} sent, ${count(of('pending'))} waiting, ${count(of('failed'))} failed`;
                }).join(' · ')}
              </p>
              {deliveries.failures.length ? (
                <ul className="wide" style={{ fontSize: 'var(--text-sm)' }}>
                  {deliveries.failures.slice(0, 5).map((f) => <li key={f.id}>{when(f.createdAt)} · {CHANNEL_WORDS[f.channel] ?? f.channel}: {f.lastError ?? 'failed'}</li>)}
                </ul>
              ) : null}
            </>
          ) : null}
          <p className="wide" style={{ fontSize: 'var(--text-sm)' }}>
            Google Ads takes later results as a file: <a href="/api/google-conversions?days=30" download>download the last 30 days</a> (enquiries from Google ads, and which were qualified or won) and upload it in Google Ads under Conversions, Uploads.
          </p>
        </div>
      </section>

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

interface Deliveries {
  last30Days: { channel: string; status: string; n: number }[];
  failures: { id: string; channel: string; lastError: string | null; attempts: number; createdAt: string; leadId: string | null }[];
}

const CHANNEL_WORDS: Record<string, string> = { meta: 'Meta', tiktok: 'TikTok', email: 'Alert emails' };
const SOURCE_WORDS: Record<string, string> = { property_finder: 'Property Finder', bayut: 'Bayut', dubizzle: 'Dubizzle', tiktok_ads: 'TikTok lead forms (through a lead tool)', meta_ads: 'Meta leads (through a lead tool)' };
const SECRET_WORDS: Record<(typeof TYPED_SECRET_KEYS)[number], { label: string; hint: string }> = {
  metaAccessToken: { label: 'Meta Conversions API token', hint: 'Events Manager, your dataset, Settings, Generate access token.' },
  metaAppSecret: { label: 'Meta app secret', hint: 'For lead ads: your Meta app, App settings, Basic.' },
  metaVerifyToken: { label: 'Meta webhook verify token', hint: 'Any phrase you choose; type the same one in the app’s webhook setup.' },
  metaPageToken: { label: 'Meta page access token', hint: 'For lead ads: a long-lived token for the Facebook page with leads_retrieval.' },
  tiktokAccessToken: { label: 'TikTok Events API token', hint: 'TikTok Events Manager, your pixel, Settings, Generate access token.' },
  pfApiKey: { label: 'Property Finder API key', hint: 'Enterprise API key from your Property Finder account manager (PF Expert).' },
  pfApiSecret: { label: 'Property Finder API secret', hint: 'Comes with the API key. Used to fetch full lead details.' },
  aiKey: { label: 'AI model key', hint: 'From OpenRouter: Keys, Create key. Set a spending limit on it there too.' },
  whatsappToken: { label: 'WhatsApp access token', hint: 'Meta Business settings, System users: a permanent token with whatsapp_business_messaging.' },
  whatsappAppSecret: { label: 'WhatsApp app secret', hint: 'Your Meta app, App settings, Basic. Used to check that messages really come from Meta.' },
  whatsappVerifyToken: { label: 'WhatsApp verify token', hint: 'Any phrase you choose; type the same one in the app’s webhook setup.' },
  pfWebhookSecret: { label: 'Property Finder webhook secret', hint: 'The secret you set when subscribing our webhook to lead events.' },
};
