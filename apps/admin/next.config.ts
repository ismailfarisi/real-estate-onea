import path from 'node:path';
import type { NextConfig } from 'next';

/** The panel is never shown inside another site, and pages don't leak their address to links. */
const SECURITY_HEADERS = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'same-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=()' },
  ...(process.env.NODE_ENV === 'production' ? [{ key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' }] : []),
];

const config: NextConfig = {
  reactStrictMode: true,
  // Docker images run the self-contained server (see deploy/Dockerfile); `next start` is used otherwise.
  ...(process.env.NEXT_OUTPUT === 'standalone' ? { output: 'standalone' as const, outputFileTracingRoot: path.resolve(process.cwd(), '../..') } : {}),
  poweredByHeader: false,
  // Workspace packages ship ESM; let Next compile them with the app.
  transpilePackages: ['@re/shared', '@re/ui'],
  // Lead imports send up to 20,000 rows (a few MB) through a server action; the default is 1 MB.
  experimental: { serverActions: { bodySizeLimit: '10mb' } },
  async headers() {
    return [{ source: '/:path*', headers: SECURITY_HEADERS }];
  },
};

export default config;
