import { cookies } from 'next/headers';
import { NextResponse, type NextRequest } from 'next/server';
import { TOKEN_COOKIE } from '@/lib/api';

/** True when the request has no Origin (same-site navigation) or its Origin is the address the browser is on. */
function sameSite(origin: string | null, host: string | null) {
  if (!origin) return true;
  try {
    return !!host && new URL(origin).host === host;
  } catch {
    return false;
  }
}

const API_URL = process.env.API_URL ?? 'http://localhost:4000';

/**
 * Passes one upload from the browser to the API with the signed-in user's token.
 * The token stays in its http-only cookie; the browser never sees it.
 */
export async function POST(req: NextRequest) {
  // Only this admin panel's own pages may upload (the cookie is same-site, this is a second check).
  // Compared with the Host the browser asked for: behind HTTPS and a proxy the server's own origin is http://0.0.0.0.
  if (!sameSite(req.headers.get('origin'), req.headers.get('host'))) return NextResponse.json({ message: 'Uploads must come from the admin panel' }, { status: 403 });
  const token = (await cookies()).get(TOKEN_COOKIE)?.value;
  if (!token) return NextResponse.json({ message: 'Please sign in again' }, { status: 401 });
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ message: 'Choose a file to upload' }, { status: 400 });
  }
  const res = await fetch(new URL('/media', API_URL), { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: form, cache: 'no-store' });
  const body = await res.json().catch(() => ({ message: `The server answered ${res.status}` }));
  if (res.status === 413) return NextResponse.json({ message: 'That file is too big. Photos can be up to 10 MB, PDFs 25 MB and videos 200 MB.' }, { status: 413 });
  return NextResponse.json(body, { status: res.status });
}
