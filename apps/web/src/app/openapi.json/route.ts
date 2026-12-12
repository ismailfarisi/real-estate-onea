import { openApi } from '@/lib/agents';
import { getSite } from '@/lib/api';

export const dynamic = 'force-dynamic';

export async function GET() {
  const site = await getSite();
  return Response.json(openApi(site?.name ?? 'Real estate'), { headers: { 'content-type': 'application/vnd.oai.openapi+json', 'cache-control': 'public, max-age=3600', 'access-control-allow-origin': '*' } });
}
