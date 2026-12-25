import Link from 'next/link';
import { type Figure, figureSource, figureText, INVESTOR_WORDS, INVESTOR_STAGES, type InvestorProfile, PROPERTY_TYPES, type ReportItem } from '@re/shared';
import { Submit } from '@/components/forms';
import { Field } from '@/components/ui';
import type { Area } from '@/lib/data';
import { label, money } from '@/lib/format';

export type InvestorRow = InvestorProfile & { id: string; leadId: string; language: string; note: string | null; active: boolean; alertsOkAt: string | null; origin: string; updatedAt: string };
const STAGE: Record<string, string> = { any: 'Ready or off-plan', ready: 'Ready homes only', off_plan: 'Off-plan only' };
export const REPORT_WORDS: Record<string, { text: string; tone: string }> = { waiting: { text: 'Waits for approval', tone: 'warn' }, sent: { text: 'Sent', tone: 'ok' }, rejected: { text: 'Closed', tone: '' } };

export function wants(p: InvestorProfile, areas: Area[]) {
  const budget = p.budgetMin && p.budgetMax ? `${money(p.budgetMin)} to ${money(p.budgetMax)}` : p.budgetMax ? `up to ${money(p.budgetMax)}` : p.budgetMin ? `from ${money(p.budgetMin)}` : null;
  return [budget, p.targetYield ? `${p.targetYield}% yield or more` : null, p.areas.length ? p.areas.map((s) => areas.find((a) => a.slug === s)?.name ?? s).join(', ') : null, p.stage === 'any' ? null : STAGE[p.stage].toLowerCase(), p.holdYears ? `keeps it ${p.holdYears} years` : null].filter(Boolean).join(' · ') || 'Nothing filled in yet';
}

export function InvestorTabs({ on }: { on: 'investors' | 'figures' }) {
  return (
    <nav className="actions" aria-label="Investors" style={{ marginBottom: 'var(--space-lg)' }}>
      <Link className={`btn small ${on === 'investors' ? 'primary' : ''}`} href="/investors" aria-current={on === 'investors' ? 'page' : undefined}>Investors</Link>
      <Link className={`btn small ${on === 'figures' ? 'primary' : ''}`} href="/investors/figures" aria-current={on === 'figures' ? 'page' : undefined}>Outside figures</Link>
    </nav>
  );
}

export function ProfileFields({ p, areas }: { p?: InvestorRow; areas: Area[] }) {
  return (
    <>
      <Field label="Budget from (AED)" name="budgetMin"><input name="budgetMin" inputMode="numeric" defaultValue={p?.budgetMin ?? ''} /></Field>
      <Field label="Budget up to (AED)" name="budgetMax"><input name="budgetMax" inputMode="numeric" defaultValue={p?.budgetMax ?? ''} /></Field>
      <Field label="Target yield (% a year, before costs)" name="targetYield"><input name="targetYield" inputMode="decimal" defaultValue={p?.targetYield ?? ''} /></Field>
      <Field label="Keeps it for (years)" name="holdYears"><input name="holdYears" type="number" min={1} max={50} defaultValue={p?.holdYears ?? ''} /></Field>
      <Field label="Bedrooms from" name="minBeds"><input name="minBeds" type="number" min={0} max={20} defaultValue={p?.minBeds ?? ''} /></Field>
      <Field label="Bedrooms up to" name="maxBeds"><input name="maxBeds" type="number" min={0} max={20} defaultValue={p?.maxBeds ?? ''} /></Field>
      <Field label="Stage" name="stage"><select name="stage" defaultValue={p?.stage ?? 'any'}>{INVESTOR_STAGES.map((s) => <option key={s} value={s}>{STAGE[s]}</option>)}</select></Field>
      <Field label="Write to them in" name="language"><select name="language" defaultValue={p?.language ?? 'en'}><option value="en">English</option><option value="ar">Arabic</option></select></Field>
      <fieldset className="wide"><legend>Areas (none ticked means anywhere)</legend><div className="actions">{areas.map((a) => <label key={a.id} className="check"><input type="checkbox" name="areas" value={a.slug} defaultChecked={p?.areas.includes(a.slug)} /> {a.name}</label>)}</div></fieldset>
      <fieldset className="wide"><legend>Types (none ticked means any)</legend><div className="actions">{PROPERTY_TYPES.map((t) => <label key={t} className="check"><input type="checkbox" name="types" value={t} defaultChecked={p?.types.includes(t)} /> {label(t)}</label>)}</div></fieldset>
      <Field label="Note for the team" name="note" wide><textarea name="note" rows={2} maxLength={1000} defaultValue={p?.note ?? ''} /></Field>
      <label className="check wide"><input type="checkbox" name="active" defaultChecked={p?.active ?? true} /> Make a draft for them when something new fits</label>
      <label className="check wide"><input type="checkbox" name="alertsOk" defaultChecked={!!p?.alertsOkAt} /> They agreed to get these alerts by email</label>
      <div className="wide"><Submit>Save the profile</Submit></div>
    </>
  );
}

const SHOWN = ['price', 'psf', 'area_psf', 'rent', 'gross_yield', 'service_rate', 'service_year', 'net_yield', 'price_change', 'handover', 'payment_plan'] as const;

/** Homes side by side: one column each, every figure with its source and date under it. */
export function Comparison({ items }: { items: ReportItem[] }) {
  const w = INVESTOR_WORDS.en;
  const rows = SHOWN.filter((k) => ['price', 'psf', 'rent', 'gross_yield', 'service_rate'].includes(k) || items.some((i) => i.figures.some((f) => f.key === k && (f.value !== null || f.text))));
  const cell = (f?: Figure) => (f ? <><b style={{ fontWeight: 500 }}>{figureText(f)}</b>{figureSource(f) ? <><br /><small className="muted">{figureSource(f)}</small></> : null}</> : '—');
  return (
    <div className="table-wrap">
      <table>
        <thead><tr><th scope="col">Figure</th>{items.map((i) => <th key={i.kind + i.id + i.title} scope="col">{i.kind === 'listing' ? <Link href={`/listings/${i.id}`}>{i.title}</Link> : i.kind === 'unit' ? <Link href={`/inventory/units/${i.id}`}>{i.title}</Link> : i.title}<br /><small className="muted">{[i.reference, i.areaName, i.news ? { new: 'new', price: 'new price', launch: 'launch' }[i.news] : null].filter(Boolean).join(' · ')}</small></th>)}</tr></thead>
        <tbody>
          {rows.map((k) => <tr key={k}><th scope="row">{w.labels[k]}</th>{items.map((i) => <td key={i.kind + i.id + i.title}>{cell(i.figures.find((f) => f.key === k))}</td>)}</tr>)}
          <tr><th scope="row">Fit</th>{items.map((i) => <td key={i.kind + i.id + i.title}>{[...i.why, ...i.but].map((c) => <div key={c}>{w.fit[c]}</div>)}</td>)}</tr>
        </tbody>
      </table>
    </div>
  );
}
