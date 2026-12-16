import { NextResponse } from 'next/server';
import { api, ApiError } from '@/lib/api';

/** Opens a landing page's draft on the website through a 30-minute preview link. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new NextResponse('Not found', { status: 404 });
  try {
    const { token } = await api<{ token: string }>(`/landing-pages/${id}/preview-token`, { method: 'POST' });
    const web = process.env.WEB_URL ?? 'http://localhost:3000';
    return NextResponse.redirect(new URL(`/landing-preview?token=${encodeURIComponent(token)}`, web), 303);
  } catch (e) {
    if (e instanceof ApiError) return new NextResponse(e.message, { status: e.status });
    throw e;
  }
}
