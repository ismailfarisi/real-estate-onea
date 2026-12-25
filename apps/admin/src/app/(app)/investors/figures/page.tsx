import { FIGURE_MAX_AGE_DAYS, PROPERTY_TYPES } from '@re/shared';
import { ActionForm, Submit } from '@/components/forms';
import { Empty, Field, PageHead } from '@/components/ui';
import { api } from '@/lib/api';
import { getAreas } from '@/lib/data';
import { day, label, money } from '@/lib/format';
import { can, requirePermission } from '@/lib/session';
import { addFigure, removeFigure } from '../actions';
import { InvestorTabs } from '../parts';

export const metadata = { title: 'Outside figures' };

interface Row { id: string; kind: string; area: string | null; project: string | null; building: string | null; propertyType: string | null; bedrooms: number | null; value: number; source: string; asOf: string; by: string | null }
const KINDS: Record<string, string> = { service_charge: 'Service charge, per sq ft a year', rent: 'Rent, a year', sale_psf: 'Sale price, per sq ft' };

export default async function FiguresPage() {
  const session = await requirePermission('listings.read');
  const may = can(session, 'listings.approve');
  const [rows, areas, projects] = await Promise.all([api<Row[]>('/market-figures'), getAreas(), may ? api<{ id: string; title: string }[]>('/inventory/projects') : Promise.resolve([])]);
  return (
    <>
      <PageHead title="Outside figures" intro={`Service charges, rents and price levels from sources you trust, like the Land Department’s indexes. Each one shows in reports with its source and date. Figures over ${Math.round(FIGURE_MAX_AGE_DAYS / 30.4)} months old are no longer used.`} />
      <InvestorTabs on="figures" />
      {may ? (
        <section className="panel" style={{ marginBottom: 'var(--space-lg)' }}>
          <h3>Add a figure</h3>
          <ActionForm action={addFigure} className="form cols">
            <Field label="What" name="kind"><select name="kind">{Object.entries(KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
            <Field label="Where" name="areaId"><select name="place" required defaultValue=""><option value="" disabled>Pick an area or project</option><optgroup label="Areas">{areas.map((a) => <option key={a.id} value={`area:${a.id}`}>{a.name}</option>)}</optgroup><optgroup label="Projects">{projects.map((p) => <option key={p.id} value={`project:${p.id}`}>{p.title}</option>)}</optgroup></select></Field>
            <Field label="Building, if it is for one" name="building"><input name="building" maxLength={160} /></Field>
            <Field label="Type" name="propertyType"><select name="propertyType" defaultValue=""><option value="">Any</option>{PROPERTY_TYPES.map((t) => <option key={t} value={t}>{label(t)}</option>)}</select></Field>
            <Field label="Bedrooms" hint="Needed for a rent; 0 is a studio." name="bedrooms"><input name="bedrooms" type="number" min={0} max={20} /></Field>
            <Field label="Value (AED)" name="value"><input name="value" inputMode="decimal" required /></Field>
            <Field label="Source, as an investor would read it" name="source"><input name="source" required minLength={3} maxLength={160} placeholder="Name of the index or report" /></Field>
            <Field label="Date of the figure" name="asOf"><input name="asOf" type="date" required /></Field>
            <div className="wide"><Submit>Add it</Submit></div>
          </ActionForm>
        </section>
      ) : null}
      {rows.length ? (
        <div className="table-wrap"><table>
          <thead><tr><th>What</th><th>Where</th><th>For</th><th className="num">Value</th><th>Source</th><th>Date</th>{may ? <th /> : null}</tr></thead>
          <tbody>{rows.map((r) => <tr key={r.id}><td>{KINDS[r.kind]}</td><td>{[r.building, r.project, r.area].filter(Boolean).join(', ')}</td><td>{[r.propertyType ? label(r.propertyType) : null, r.bedrooms === null ? null : r.bedrooms === 0 ? 'studio' : `${r.bedrooms} bed`].filter(Boolean).join(', ') || 'All'}</td><td className="num">{r.kind === 'service_charge' ? `AED ${r.value}` : money(r.value)}</td><td>{r.source}</td><td>{day(r.asOf)}</td>{may ? <td><ActionForm action={removeFigure} className="" confirm="Remove this figure?"><input type="hidden" name="id" value={r.id} /><Submit small variant="plain">Remove</Submit></ActionForm></td> : null}</tr>)}</tbody>
        </table></div>
      ) : <div className="table-wrap"><Empty title="None yet">Without them, rents and price levels come from your own live listings, and service charges show as “Not on record”.</Empty></div>}
    </>
  );
}
