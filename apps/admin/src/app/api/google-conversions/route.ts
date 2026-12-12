import { cookies } from 'next/headers';
import { NextResponse, type NextRequest } from 'next/server';
import { TOKEN_COOKIE } from '@/lib/api';

const API_URL = process.env.API_URL ?? 'http://localhost:4000';

/**
 * Downloads the Google Ads offline conversions file with the signed-in user's token, so the token
 * stays in its http-only cookie. The API checks that the user may manage settings.
 */
export async function GET(req: NextRequest) {
  const token = (await cookies()).get(TOKEN_COOKIE)?.value;
  if (!token) return NextResponse.redirect(new URL('/login', req.url));
  const days = Math.min(Math.max(Number(req.nextUrl.searchParams.get('days')) || 30, 1), 90);
  const res = await fetch(new URL(`/tracking/google-conversions.csv?days=${days}`, API_URL), { headers: { authorization: `Bearer ${token}` }, cache: 'no-store' });
  if (!res.ok) return new NextResponse(res.status === 403 ? 'Only owners and admins can download this.' : `The server answered ${res.status}`, { status: res.status, headers: { 'content-type': 'text/plain; charset=utf-8' } });
  return new NextResponse(await res.text(), {
    headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="google-ads-conversions-${new Date().toISOString().slice(0, 10)}.csv"`, 'cache-control': 'no-store' },
  });
}
