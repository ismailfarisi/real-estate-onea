'use client';

import { type FormEvent, useCallback, useEffect, useId, useRef, useState } from 'react';
import { useI18n } from '@/lib/i18n/client';
import { BATH_CHOICES, BED_CHOICES, COMPLETION_TEXT, FURNISHING_TEXT, RENT_TEXT, SORTS, type Filters } from '@/lib/filters';

export interface Option { value: string; label: string; count?: number }

interface Props {
  /** buy, rent or off-plan */
  purposeSeg: string;
  purpose: 'sale' | 'rent' | 'off_plan';
  filters: Filters;
  areas: Option[];
  types: Option[];
  amenities: Option[];
  handoverYears?: number[];
  total: number;
  view: 'list' | 'map';
  clearHref: string;
  /** Filters set, not counting the keyword and order. */
  active: number;
}

const val = (n?: number) => (n === undefined ? '' : String(n));

/**
 * The search page's filter form. It is a plain GET form, so it works without JavaScript. With it:
 * on phones the form opens as a full-screen sheet from a Filters button, the button shows how many
 * homes the filters find as they change, and the area list can be narrowed by typing.
 */
export function SearchFilters(p: Props) {
  const i = useI18n();
  const { t } = i;
  const [ready, setReady] = useState(false);
  const [open, setOpen] = useState(false);
  const [more, setMore] = useState(false);
  const [count, setCount] = useState<number | null>(p.total);
  const [counting, setCounting] = useState(false);
  const [areaFilter, setAreaFilter] = useState('');
  const form = useRef<HTMLFormElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = useRef<AbortController | null>(null);
  const id = useId();

  useEffect(() => setReady(true), []);

  const recount = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      if (!form.current) return;
      pending.current?.abort();
      const ctrl = new AbortController();
      pending.current = ctrl;
      const qs = new URLSearchParams();
      for (const [k, v] of new FormData(form.current)) if (typeof v === 'string' && v.trim()) qs.append(k, v);
      setCounting(true);
      try {
        const res = await fetch(`/api/count?${qs}`, { signal: ctrl.signal });
        const body = res.ok ? ((await res.json()) as { total: number }) : null;
        setCount(body ? body.total : null);
      } catch (e) {
        if ((e as Error).name !== 'AbortError') setCount(null);
        return;
      } finally {
        if (pending.current === ctrl) setCounting(false);
      }
    }, 300);
  }, []);

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); pending.current?.abort(); }, []);

  // The sheet: lock the page behind it, close on Escape, and put focus back on the button afterwards.
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    form.current?.querySelector<HTMLElement>('.sheet-head button')?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
      opener.current?.focus();
    };
  }, [open]);

  // Typing in the area finder narrows the list; it isn't a filter, so it doesn't recount.
  const onEdit = (e: FormEvent<HTMLFormElement>) => { if (!(e.target as HTMLElement).classList.contains('area-find')) recount(); };
  const f = p.filters;
  const needle = areaFilter.trim().toLowerCase();
  // Without JavaScript the count can't follow the form, so the button just says Update.
  const button = !ready ? t('Update') : count === null ? t('Show results') : i.tn(count, 'Show {n} property', 'Show {n} properties');

  return (
    <div className={`filter-wrap${ready ? ' js' : ''}${open ? ' open' : ''}${more ? ' more-open' : ''}`}>
      <div className="filter-phone">
        <button ref={opener} type="button" className="btn outline" aria-expanded={open} aria-controls={`${id}-form`} onClick={() => setOpen(true)}>
          {t('Filters')}{p.active ? ` (${p.active})` : ''}
        </button>
      </div>

      <form
        id={`${id}-form`}
        ref={form}
        className="filters"
        action={i.href('/search')}
        method="get"
        role={open ? 'dialog' : 'search'}
        aria-modal={open || undefined}
        aria-label={open ? t('Filters') : t('Filter results')}
        onChange={onEdit}
        onInput={onEdit}
      >
        <div className="sheet-head">
          <h2 className="label">{t('Filters')}</h2>
          <button type="button" className="sheet-close" aria-label={t('Close filters')} onClick={() => setOpen(false)}>×</button>
        </div>
        <input type="hidden" name="purpose" value={p.purposeSeg} />
        {p.view === 'map' ? <input type="hidden" name="view" value="map" /> : null}

        <div className="filters-main">
          <label className="field kw"><span>{t('Keyword')}</span><input type="search" name="q" defaultValue={f.q} placeholder={t('Building or community')} maxLength={100} /></label>
          <div className="field pair">
            <span id={`${id}-beds`}>{t('Bedrooms')}</span>
            <div role="group" aria-labelledby={`${id}-beds`}>
              <select name="minBeds" defaultValue={val(f.minBeds)} aria-label={t('Fewest bedrooms')}>
                <option value="">{t('Min')}</option>
                {BED_CHOICES.map((b) => <option key={b} value={b}>{b === 0 ? t('Studio') : b}</option>)}
              </select>
              <select name="maxBeds" defaultValue={val(f.maxBeds)} aria-label={t('Most bedrooms')}>
                <option value="">{t('Max')}</option>
                {BED_CHOICES.map((b) => <option key={b} value={b}>{b === 0 ? t('Studio') : b}</option>)}
              </select>
            </div>
          </div>
          <div className="field pair">
            <span id={`${id}-price`}>{p.purpose === 'rent' ? t('Rent (AED)') : t('Price (AED)')}</span>
            <div role="group" aria-labelledby={`${id}-price`}>
              <input name="minPrice" inputMode="numeric" pattern="[0-9,\s]*" maxLength={14} defaultValue={val(f.minPrice)} placeholder={t('Min')} aria-label={t('Lowest price in AED')} />
              <input name="maxPrice" inputMode="numeric" pattern="[0-9,\s]*" maxLength={14} defaultValue={val(f.maxPrice)} placeholder={t('Max')} aria-label={t('Highest price in AED')} />
            </div>
          </div>
          <label className="field"><span>{t('Sort')}</span>
            <select name="sort" defaultValue={f.sort ?? 'newest'}>{Object.entries(SORTS).map(([k, v]) => <option key={k} value={k}>{t(v)}</option>)}</select>
          </label>
          <button type="button" className="btn outline more-toggle" aria-expanded={more} aria-controls={`${id}-more`} onClick={() => setMore((m) => !m)}>
            {more ? t('Fewer filters') : t('More filters')}
          </button>
          <button className="btn desk-submit" type="submit">{counting ? t('Counting…') : button}</button>
        </div>

        <div className="filters-more" id={`${id}-more`}>
          <fieldset className="group areas">
            <legend>{t('Location')}</legend>
            {ready && p.areas.length > 8 ? (
              <input type="search" className="area-find" placeholder={t('Find an area')} aria-label={t('Find an area')} value={areaFilter} onChange={(e) => setAreaFilter(e.target.value)} />
            ) : null}
            <div className="checks scroll">
              {p.areas.map((a) => {
                const on = f.areas.includes(a.value);
                const hidden = needle && !on && !a.label.toLowerCase().includes(needle);
                return (
                  <label key={a.value} className="check" hidden={!!hidden}>
                    <input type="checkbox" name="area" value={a.value} defaultChecked={on} />
                    <span>{a.label}</span>{a.count ? <small>{a.count}</small> : null}
                  </label>
                );
              })}
            </div>
          </fieldset>

          <fieldset className="group">
            <legend>{t('Property type')}</legend>
            <div className="checks">
              {p.types.map((o) => (
                <label key={o.value} className="check pill"><input type="checkbox" name="type" value={o.value} defaultChecked={f.types.includes(o.value)} /><span>{o.label}</span></label>
              ))}
            </div>
          </fieldset>

          <div className="group row">
            <label className="field"><span>{t('Bathrooms')}</span>
              <select name="minBaths" defaultValue={val(f.minBaths)}><option value="">{t('Any')}</option>{BATH_CHOICES.map((b) => <option key={b} value={b}>{b}+</option>)}</select>
            </label>
            <div className="field pair">
              <span id={`${id}-size`}>{t('Size (sq ft)')}</span>
              <div role="group" aria-labelledby={`${id}-size`}>
                <input name="minSize" inputMode="numeric" pattern="[0-9,\s]*" maxLength={9} defaultValue={val(f.minSize)} placeholder={t('Min')} aria-label={t('Smallest size in sq ft')} />
                <input name="maxSize" inputMode="numeric" pattern="[0-9,\s]*" maxLength={9} defaultValue={val(f.maxSize)} placeholder={t('Max')} aria-label={t('Biggest size in sq ft')} />
              </div>
            </div>
            {p.purpose === 'sale' ? (
              <label className="field"><span>{t('Completion')}</span>
                <select name="completion" defaultValue={f.completion ?? ''}><option value="">{t('Any')}</option>{Object.entries(COMPLETION_TEXT).map(([k, v]) => <option key={k} value={k}>{t(v)}</option>)}</select>
              </label>
            ) : null}
            {p.handoverYears?.length ? (
              <label className="field"><span>{t('Handover by')}</span>
                <select name="handoverBy" defaultValue={val(f.handoverBy)}><option value="">{t('Any')}</option>{[...new Set([...p.handoverYears, ...(f.handoverBy ? [f.handoverBy] : [])])].sort().map((y) => <option key={y} value={y}>{y}</option>)}</select>
              </label>
            ) : null}
            {p.purpose === 'rent' ? (
              <label className="field"><span>{t('Rent paid')}</span>
                <select name="rentFrequency" defaultValue={f.rentFrequency ?? ''}><option value="">{t('Any')}</option>{Object.entries(RENT_TEXT).map(([k, v]) => <option key={k} value={k}>{t(v)}</option>)}</select>
              </label>
            ) : null}
          </div>

          {p.purpose !== 'off_plan' ? (
            <fieldset className="group">
              <legend>{t('Furnishing')}</legend>
              <div className="checks">
                {Object.entries(FURNISHING_TEXT).map(([k, v]) => (
                  <label key={k} className="check pill"><input type="checkbox" name="furnished" value={k} defaultChecked={f.furnished.includes(k)} /><span>{t(v)}</span></label>
                ))}
              </div>
            </fieldset>
          ) : null}

          {p.amenities.length ? (
            <fieldset className="group">
              <legend>{t('Amenities')}</legend>
              <div className="checks">
                {p.amenities.map((a) => (
                  <label key={a.value} className="check pill"><input type="checkbox" name="amenity" value={a.value} defaultChecked={f.amenities.some((x) => x.toLowerCase() === a.value.toLowerCase())} /><span>{a.label}</span></label>
                ))}
              </div>
            </fieldset>
          ) : null}
          <button className="btn nojs-submit" type="submit">{t('Update')}</button>
        </div>

        <div className="sheet-foot">
          <a className="text-link" href={i.href(p.clearHref)}>{t('Clear all')}</a>
          <button className="btn" type="submit" aria-live="polite">{counting ? t('Counting…') : button}</button>
        </div>
      </form>
    </div>
  );
}
