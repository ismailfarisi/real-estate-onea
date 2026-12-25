import { notFound } from 'next/navigation';
import { ActionForm, Submit } from '@/components/forms';
import { Field, PageHead } from '@/components/ui';
import { api } from '@/lib/api';
import { getAreas } from '@/lib/data';
import { requirePermission } from '@/lib/session';
import { saveSource } from '../../actions';
import type { SourceRow } from '../../tabs';

export const metadata = { title: 'Developer project' };

/** Settings of one developer project, or of a new one. */
export default async function SourcePage({ params }: { params: Promise<{ id: string }> }) {
  await requirePermission('listings.approve');
  const { id } = await params;
  const [sources, providers, areas, site] = await Promise.all([
    api<SourceRow[]>('/inventory/sources'), api<{ key: string; label: string; hint: string }[]>('/inventory/providers'), getAreas(),
    api<{ slug: string; title: string; id: string }[]>('/inventory/projects'),
  ]);
  const s = sources.find((x) => x.id === id);
  if (!s && id !== 'new') notFound();
  return (
    <>
      <PageHead title={s ? s.name : 'Add a developer project'} back={{ href: '/inventory', label: 'Inventory' }} intro="One entry for each project or tower that has its own price list." />
      <ActionForm action={saveSource} className="form">
        {s ? <input type="hidden" name="id" value={s.id} /> : null}
        <section className="panel">
          <h3>The project</h3>
          <div className="form cols">
            <Field label="Name" name="name"><input name="name" defaultValue={s?.name} required minLength={2} maxLength={160} /></Field>
            <Field label="Developer" name="developer"><input name="developer" defaultValue={s?.developer ?? ''} maxLength={160} /></Field>
            <Field label="Its page on the website" name="projectId"><select name="projectId" defaultValue={s?.projectId ?? ''}><option value="">None yet</option>{site.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}</select></Field>
            <Field label="Area" name="areaId"><select name="areaId" defaultValue={s?.areaId ?? ''}><option value="">None</option>{areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></Field>
            <label className="check wide"><input type="checkbox" name="showOnSite" defaultChecked={s?.showOnSite ?? false} /> Show the units for sale and their prices on the project’s page, and let the assistant use them. Unit numbers are never shown.</label>
          </div>
        </section>
        <section className="panel">
          <h3>Its price list</h3>
          <div className="form cols">
            <Field label="How it reaches us" name="provider"><select name="provider" defaultValue={s?.provider ?? 'upload'}><option value="upload">Someone uploads it</option>{providers.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}</select></Field>
            <Field label="Not confirmed for this many days: no longer shown as for sale" name="staleAfterDays"><input name="staleAfterDays" type="number" min={1} max={90} defaultValue={s?.staleAfterDays ?? 14} /></Field>
            <label className="check wide"><input type="checkbox" name="fullList" defaultChecked={s?.fullList ?? true} /> Each list has every unit still for sale, so a unit that is missing from it is off the market</label>
            <label className="check wide"><input type="checkbox" name="active" defaultChecked={s?.active ?? true} /> Active</label>
          </div>
          <h3 style={{ marginTop: 'var(--space-lg)' }}>For a feed</h3>
          <div className="form cols">
            <Field label="Address" name="feedUrl" hint={providers.map((p) => p.hint).join(' ')} wide><input name="feedUrl" type="url" defaultValue={s?.feedUrl ?? ''} placeholder="https://" maxLength={1000} /></Field>
            <Field label="Key" name="feedToken" hint={s?.hasToken ? 'One is saved. Leave empty to keep it.' : 'Only if the feed needs one. It is stored encrypted.'}><input name="feedToken" type="password" autoComplete="off" maxLength={500} /></Field>
            <Field label="Read it every … hours" name="everyHours"><input name="everyHours" type="number" min={1} max={168} defaultValue={s?.everyHours ?? 24} /></Field>
          </div>
        </section>
        <div><Submit>{s ? 'Save' : 'Add it'}</Submit></div>
      </ActionForm>
    </>
  );
}
