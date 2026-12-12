import { PROPERTY_TYPES } from '@re/shared';
import type { Area } from '@/lib/api';
import { typeText } from '@/lib/format';

/** The search that sits on the hero: buy / rent / off-plan, a free-text box, area and type. */
export function SearchBar({ areas, purpose = 'buy' }: { areas: Area[]; purpose?: 'buy' | 'rent' | 'off-plan' }) {
  return (
    <form className="searchbar" action="/search" method="get" role="search" aria-label="Find a property">
      <div className="seg" role="radiogroup" aria-label="Looking to">
        {(['buy', 'rent', 'off-plan'] as const).map((p) => (
          <label key={p}><input type="radio" name="purpose" value={p} defaultChecked={p === purpose} /><span>{p === 'off-plan' ? 'Off-plan' : p[0].toUpperCase() + p.slice(1)}</span></label>
        ))}
      </div>
      <input type="search" name="q" placeholder="Community, building or keyword" aria-label="Community, building or keyword" maxLength={100} />
      <select name="area" aria-label="Area" defaultValue="">
        <option value="">All areas</option>
        {areas.map((a) => <option key={a.slug} value={a.slug}>{a.name}</option>)}
      </select>
      <select name="type" aria-label="Property type" defaultValue="">
        <option value="">Any type</option>
        {PROPERTY_TYPES.map((t) => <option key={t} value={t}>{typeText(t)}</option>)}
      </select>
      <button className="btn arrow" type="submit">Search</button>
    </form>
  );
}
