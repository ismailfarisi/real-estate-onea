import { PROPERTY_TYPES } from '@re/shared';
import { permanentRedirect } from 'next/navigation';
import { searchPath, type Purpose } from '@/lib/seo';
import { getI18n } from '@/lib/i18n/server';

/** Old /properties?purpose=…&area=… links land on the matching search page. */
export default async function OldSearch({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const purpose: Purpose = sp.purpose === 'rent' || sp.purpose === 'off_plan' ? sp.purpose : 'sale';
  const type = (PROPERTY_TYPES as readonly string[]).includes(sp.type ?? '') ? sp.type : undefined;
  const area = /^[a-z0-9]+(-[a-z0-9]+)*$/.test(sp.area ?? '') ? sp.area : undefined;
  const rest = new URLSearchParams();
  for (const k of ['beds', 'minPrice', 'maxPrice', 'q', 'sort', 'page']) if (sp[k]) rest.set(k, String(sp[k]).slice(0, 100));
  const q = rest.toString();
  const { href } = await getI18n();
  permanentRedirect(href(`${searchPath({ purpose, type, area })}${q ? `?${q}` : ''}`));
}
