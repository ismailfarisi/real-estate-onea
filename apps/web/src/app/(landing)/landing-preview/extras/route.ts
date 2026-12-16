import type { LandingSection } from '@re/shared';
import { landingPreview } from '@/lib/landing';
import { loadExtras } from '@/lib/landing-extras';

export const dynamic = 'force-dynamic';

const ID = /^[a-z0-9]{6,24}$/;
const str = (v: unknown, max: number) => (typeof v === 'string' && v.length <= max ? v : undefined);

/**
 * What the live preview's Listings and Team sections show, for the draft as the editor has it now. Only
 * the live preview's own token gets an answer; only the fields those sections use are read.
 */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { token?: unknown; sections?: unknown } | null;
  const token = str(body?.token, 2000);
  if (!token || token.length < 20 || !(await landingPreview(token))) return Response.json({ error: 'not found' }, { status: 404 });
  const raw = Array.isArray(body?.sections) ? body.sections.slice(0, 200) : [];
  const sections: LandingSection[] = [];
  for (const s of raw as { id?: unknown; type?: unknown; data?: Record<string, unknown> }[]) {
    const id = str(s?.id, 24);
    if (!id || !ID.test(id) || !s.data) continue;
    if (s.type === 'listings') {
      const purpose = ['sale', 'rent', 'off_plan'].includes(s.data.purpose as string) ? (s.data.purpose as 'sale' | 'rent' | 'off_plan') : undefined;
      const limit = Math.min(12, Math.max(3, Number(s.data.limit) || 6));
      sections.push({ id, type: 'listings', data: { purpose, areaSlug: str(s.data.areaSlug, 160), limit } });
    } else if (s.type === 'team') {
      sections.push({ id, type: 'team', data: { agents: [] } });
    }
  }
  const extras = await loadExtras({ branding: {}, seo: {}, sections } as Parameters<typeof loadExtras>[0]);
  return Response.json(extras, { headers: { 'cache-control': 'no-store' } });
}
