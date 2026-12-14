import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  output: 'export',
  images: { unoptimized: true },
  trailingSlash: true,
  // Relative asset paths so the app works from any folder or host.
  assetPrefix: process.env.NODE_ENV === 'production' ? '.' : undefined,
};

export default nextConfig;
