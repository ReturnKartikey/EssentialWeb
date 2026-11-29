import type { NextConfig } from 'next';

const isCloudflareExport = process.env.BUILD_TARGET === 'cloudflare';

const nextConfig: NextConfig = {
  output: isCloudflareExport ? 'export' : 'standalone',
  reactStrictMode: true,
  images: {
    unoptimized: true,
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '**',
      },
      {
        protocol: 'http',
        hostname: '**',
      },
    ],
  },
};

export default nextConfig;
