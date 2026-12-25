import path from 'node:path';
import type { NextConfig } from 'next';
import { DEVICE_SIZES, IMAGE_SIZES, imageHosts } from './src/lib/images';

/** Safe defaults for every page (the microphone is for calls with the assistant, and the visitor is still asked); listings can be shared but the site is never framed by another site. */
const SECURITY_HEADERS = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(self), payment=(), geolocation=()' },
  ...(process.env.NODE_ENV === 'production' ? [{ key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' }] : []),
];

const config: NextConfig = {
  reactStrictMode: true,
  // Docker images run the self-contained server (see deploy/Dockerfile); `next start` is used otherwise.
  ...(process.env.NEXT_OUTPUT === 'standalone' ? { output: 'standalone' as const, outputFileTracingRoot: path.resolve(process.cwd(), '../..') } : {}),
  poweredByHeader: false,
  // Workspace packages ship ESM; let Next compile them with the app.
  transpilePackages: ['@re/shared', '@re/ui'],
  images: {
    deviceSizes: DEVICE_SIZES,
    imageSizes: IMAGE_SIZES,
    formats: ['image/avif', 'image/webp'],
    remotePatterns: imageHosts().map((h) => ({ protocol: h.protocol, hostname: h.hostname, port: h.port, pathname: '/**' })),
    // Media served by an API on this machine (local development) has a local address.
    dangerouslyAllowLocalIP: process.env.IMAGE_ALLOW_LOCAL === '1',
    minimumCacheTTL: 60 * 60 * 24 * 30,
  },
  async headers() {
    // The editor's live preview is framed by the admin panel: proxy.ts sends it a frame-ancestors policy instead.
    return [
      { source: '/:path((?!landing-preview/live$).*)', headers: SECURITY_HEADERS },
      { source: '/landing-preview/live', headers: SECURITY_HEADERS.filter((h) => h.key !== 'X-Frame-Options') },
    ];
  },
  // Development only: landing domains can be tried locally as <name>.localtest.me:3000 (it points at this machine).
  allowedDevOrigins: ['*.localtest.me'],
};

export default config;
