import { skillMd } from '@/lib/agents';
import { getSite } from '@/lib/api';

export const dynamic = 'force-dynamic';

export async function GET() {
  const site = await getSite();
  return new Response(skillMd(site?.name ?? 'Real estate'), { headers: { 'content-type': 'text/markdown; charset=utf-8', 'cache-control': 'public, max-age=3600', 'access-control-allow-origin': '*' } });
}
