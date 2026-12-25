import Link from 'next/link';
import { redirect } from 'next/navigation';
import { EXTRA_LANGS, isExtraLang, LANGS, resolveBranding, TRANSLATABLE, TRANSLATABLE_ENTITIES, type Branding, type TranslatableEntity } from '@re/shared';
import { Empty, PageHead, Pager, Status } from '@/components/ui';
import { api } from '@/lib/api';
import { label } from '@/lib/format';
import { requirePermission } from '@/lib/session';
import { STATE_TEXT, STATE_TONE, type TranslationState } from './states';

export const metadata = { title: 'Other languages' };

interface List { items: { id: string; type: string | null; title: string; state: TranslationState }[]; total: number; page: number; pageSize: number; counts: Record<TranslationState, number> }

/** What visitors read in another language, and what still needs writing or a speaker's check. */
export default async function TranslationsPage({ searchParams }: { searchParams: Promise<{ lang?: string; entity?: string; state?: string; page?: string }> }) {
  await requirePermission('cms.manage');
  const sp = await searchParams;
  const site = await api<{ id?: string; branding: Branding }>('/cms/site');
  const on = resolveBranding(site.branding).languages;
  const lang = isExtraLang(sp.lang) ? sp.lang : (on[0] ?? EXTRA_LANGS[0]);
  const entity = ((TRANSLATABLE_ENTITIES as string[]).includes(sp.entity ?? '') ? sp.entity : 'listing') as TranslatableEntity;
  const state = sp.state && sp.state in STATE_TEXT ? (sp.state as TranslationState) : undefined;
  const list = await api<List>(`/translations/${lang}/${entity}`, { query: { state, page: sp.page } });
  // A brokerage has one set of details, so there's no list to choose from.
  if (entity === 'tenant' && list.items[0]) redirect(`/content/translations/${lang}/tenant/${list.items[0].id}`);
  const href = (o: Record<string, string | undefined>) => {
    const u = new URLSearchParams();
    for (const [k, v] of Object.entries({ lang, entity, state, ...o })) if (v) u.set(k, v);
    return `/content/translations?${u}`;
  };
  const all = Object.values(list.counts).reduce((n, v) => n + v, 0);
  return (
    <>
      <PageHead title={`${LANGS[lang].name} on the website`} intro="Text without a translation shows in English. When the English changes, its translation is taken off the website until it is brought up to date." back={{ href: '/content', label: 'Website content' }}>
        {on.includes(lang) ? <a className="btn" href={`${process.env.WEB_URL ?? 'http://localhost:3000'}/${lang}`} target="_blank" rel="noreferrer">Open the {LANGS[lang].name} website</a> : null}
      </PageHead>

      {on.includes(lang) ? null : <p className="notice">The website isn’t shown in {LANGS[lang].name} yet. You can prepare the text here first, then switch the language on under <Link href="/content/branding">Look and wording</Link>.</p>}

      <nav className="filters" aria-label="What to translate">
        {TRANSLATABLE_ENTITIES.map((e) => <Link key={e} className={`btn small${e === entity ? ' primary' : ''}`} href={href({ entity: e, state: undefined })}>{TRANSLATABLE[e].label}</Link>)}
      </nav>
      <nav className="filters" aria-label="State">
        <Link className={`btn small${!state ? ' primary' : ''}`} href={href({ state: undefined })}>All ({all})</Link>
        {(Object.keys(STATE_TEXT) as TranslationState[]).map((s) => <Link key={s} className={`btn small${state === s ? ' primary' : ''}`} href={href({ state: s })}>{STATE_TEXT[s]} ({list.counts[s]})</Link>)}
      </nav>

      <div className="table-wrap">
        {list.items.length === 0 ? <Empty title="Nothing here">Only what visitors can see is listed: live listings, published content, areas and advisors with a public profile.</Empty> : (
          <table>
            <thead><tr><th>English</th>{entity === 'content' ? <th>Type</th> : null}<th>{LANGS[lang].name}</th></tr></thead>
            <tbody>
              {list.items.map((r) => (
                <tr key={r.id}>
                  <td><Link href={`/content/translations/${lang}/${entity}/${r.id}`}>{r.title}</Link></td>
                  {entity === 'content' ? <td>{label(r.type ?? '')}</td> : null}
                  <td><Status value={STATE_TONE[r.state]} text={STATE_TEXT[r.state]} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {list.total > list.pageSize ? <Pager page={list.page} pageSize={list.pageSize} total={list.total} href={(p) => href({ page: String(p) })} /> : null}
    </>
  );
}
