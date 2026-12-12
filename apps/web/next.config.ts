import type { NextConfig } from 'next';
import { DEVICE_SIZES, IMAGE_SIZES, imageHosts } from './src/lib/images';

const config: NextConfig = {
  reactStrictMode: true,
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
};

export default config;
