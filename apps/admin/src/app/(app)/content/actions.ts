'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { api } from '@/lib/api';
import { BRAND_COLOR_KEYS, EXTRA_LANGS } from '@re/shared';
import { attempt, bool, lines, num, str, type FormState } from '@/lib/actions';

export async function saveSite(_: FormState, fd: FormData): Promise<FormState> {
  const profile = Object.fromEntries(['tagline', 'descriptor', 'promise', 'phone', 'whatsapp', 'email', 'address', 'reraOrn'].map((k) => [k, str(fd, k) ?? '']));
  const res = await attempt(() => api('/cms/site', { method: 'PATCH', body: { name: str(fd, 'name'), profile } }), 'Website details saved.');
  revalidatePath('/content');
  return res;
}

/** The website's look: only what was chosen is sent, the rest stays the theme's own. */
export async function saveBranding(_: FormState, fd: FormData): Promise<FormState> {
  const colors = compact(Object.fromEntries(BRAND_COLOR_KEYS.map((k) => [k, str(fd, `colors.${k}`)])));
  const branding = compact({
    ...Object.fromEntries(['theme', 'corners', 'font', 'headingFont', 'logo', 'logoOnDark', 'icon', 'wording', 'headlines', 'notice'].map((k) => [k, str(fd, k)])),
    colors: Object.keys(colors).length ? colors : undefined,
    hideFromSearch: bool(fd, 'hideFromSearch') || undefined,
    languages: EXTRA_LANGS.some((l) => bool(fd, `lang.${l}`)) ? EXTRA_LANGS.filter((l) => bool(fd, `lang.${l}`)) : undefined,
  });
  const res = await attempt(() => api('/cms/branding', { method: 'PUT', body: { branding } }), 'Saved. The website shows it within a minute.');
  revalidatePath('/content/branding');
  return res;
}

export async function saveLegal(_: FormState, fd: FormData): Promise<FormState> {
  const profile = Object.fromEntries(['legalName', 'tradeLicence', 'registeredAddress', 'privacyEmail', 'retention'].map((k) => [k, str(fd, k) ?? '']));
  const res = await attempt(() => api('/cms/site', { method: 'PATCH', body: { profile } }), 'Legal details saved.');
  revalidatePath('/content/branding');
  return res;
}

const all = (fd: FormData, key: string) => fd.getAll(key).map((v) => String(v).trim());
const toNum = (v: string) => (v === '' ? undefined : Number.isFinite(Number(v.replace(/,/g, ''))) ? Number(v.replace(/,/g, '')) : (v as unknown as number));
const compact = <T extends object>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== '')) as T;

/** Builds a project's structured details from the project form (rows of steps and unit types). */
function projectData(fd: FormData) {
  const percents = all(fd, 'plan.percent');
  const milestones = all(fd, 'plan.milestone');
  const paymentPlan = all(fd, 'plan.label')
    .map((label, i) => compact({ label, percent: toNum(percents[i] ?? ''), milestone: milestones[i] || undefined }))
    .filter((s) => s.label || s.percent !== undefined);
  const [bedrooms, sizeFrom, sizeTo, priceFrom] = ['unit.bedrooms', 'unit.sizeFrom', 'unit.sizeTo', 'unit.priceFrom'].map((k) => all(fd, k));
  const unitTypes = all(fd, 'unit.type')
    .map((type, i) => compact({ type, bedrooms: toNum(bedrooms[i] ?? ''), sizeFrom: toNum(sizeFrom[i] ?? ''), sizeTo: toNum(sizeTo[i] ?? ''), priceFrom: toNum(priceFrom[i] ?? '') }))
    .filter((u) => Object.keys(u).length > 1);
  return compact({
    developer: str(fd, 'project.developer'), handover: str(fd, 'project.handover'), startingPrice: num(fd, 'project.startingPrice'), areaSlug: str(fd, 'project.areaSlug'),
    location: str(fd, 'project.location'), latitude: num(fd, 'project.latitude'), longitude: num(fd, 'project.longitude'), paymentPlan, unitTypes,
    brochureUrl: str(fd, 'project.brochureUrl'), images: lines(fd, 'project.images'), floorPlans: lines(fd, 'project.floorPlans'), videoUrl: str(fd, 'project.videoUrl'), amenities: lines(fd, 'project.amenities'),
  });
}

export async function saveEntry(_: FormState, fd: FormData): Promise<FormState> {
  const id = str(fd, 'id');
  let newId = '';
  let data: Record<string, unknown> | undefined;
  if (str(fd, 'type') === 'project') {
    data = projectData(fd);
  } else {
    try {
      data = str(fd, 'data') ? JSON.parse(str(fd, 'data')!) : undefined;
    } catch {
      return { error: 'Extra fields must be valid JSON, for example {"ctaLabel": "Browse homes"}.' };
    }
  }
  const body = {
    type: str(fd, 'type'), title: str(fd, 'title'), slug: str(fd, 'slug'), excerpt: str(fd, 'excerpt'), body: str(fd, 'body') ?? '', coverImage: str(fd, 'coverImage'),
    status: str(fd, 'status'), position: num(fd, 'position'), data, seo: { title: str(fd, 'seoTitle'), description: str(fd, 'seoDescription') },
  };
  const res = await attempt(async () => {
    const r = await api<{ id: string }>(id ? `/cms/entries/${id}` : '/cms/entries', { method: id ? 'PATCH' : 'POST', body });
    newId = r.id;
  }, 'Saved.');
  revalidatePath('/content');
  if (res.error || id) return res;
  redirect(`/content/${newId}`);
}

export async function deleteEntry(_: FormState, fd: FormData): Promise<FormState> {
  const res = await attempt(() => api(`/cms/entries/${str(fd, 'id')}`, { method: 'DELETE' }));
  if (res.error) return res;
  redirect('/content');
}

/** Publish or take down an entry straight from the list. */
export async function setEntryStatus(_: FormState, fd: FormData): Promise<FormState> {
  const status = str(fd, 'status') === 'published' ? 'published' : 'draft';
  const res = await attempt(() => api(`/cms/entries/${str(fd, 'id')}`, { method: 'PATCH', body: { status } }), status === 'published' ? 'Published on the website.' : 'Taken off the website and kept as a draft.');
  revalidatePath('/content');
  return res;
}
