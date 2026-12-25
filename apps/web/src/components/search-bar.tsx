import { PROPERTY_TYPES } from '@re/shared';
import type { Area } from '@/lib/api';
import { typeText } from '@/lib/format';
import { getI18n } from '@/lib/i18n/server';

/** The search that sits on the hero: buy / rent / off-plan, a free-text box, area and type. */
export async function SearchBar({ areas, purpose = 'buy' }: { areas: Area[]; purpose?: 'buy' | 'rent' | 'off-plan' }) {
  const i = await getI18n();
  return (
    <form className="searchbar" action={i.href('/search')} method="get" role="search" aria-label={i.t('Find a property')}>
      <div className="seg" role="radiogroup" aria-label={i.t('Looking to')}>
        {(['buy', 'rent', 'off-plan'] as const).map((p) => (
          <label key={p}><input type="radio" name="purpose" value={p} defaultChecked={p === purpose} /><span>{i.t(p === 'off-plan' ? 'Off-plan' : p === 'buy' ? 'Buy' : 'Rent')}</span></label>
        ))}
      </div>
      <input type="search" name="q" placeholder={i.t('Community, building or keyword')} aria-label={i.t('Community, building or keyword')} maxLength={100} />
      <select name="area" aria-label={i.t('Area')} defaultValue="">
        <option value="">{i.t('All areas')}</option>
        {areas.map((a) => <option key={a.slug} value={a.slug}>{a.name}</option>)}
      </select>
      <select name="type" aria-label={i.t('Property type')} defaultValue="">
        <option value="">{i.t('Any type')}</option>
        {PROPERTY_TYPES.map((t) => <option key={t} value={t}>{typeText(t, i)}</option>)}
      </select>
      <button className="btn arrow" type="submit">{i.t('Search')}</button>
    </form>
  );
}
