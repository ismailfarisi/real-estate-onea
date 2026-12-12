import type { NextConfig } from 'next';

const config: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Workspace packages ship ESM; let Next compile them with the app.
  transpilePackages: ['@re/shared', '@re/ui'],
};

export default config;
