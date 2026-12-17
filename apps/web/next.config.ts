import fs from 'node:fs';
import path from 'node:path';
import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');
const sharedSourceEntry = path.resolve(__dirname, '../../packages/shared/src/index.ts');

const nextConfig: NextConfig = {
  reactStrictMode: true,
  output: 'standalone',
  transpilePackages: ['@newswork/shared'],
  webpack: (config, { dev }) => {
    if (dev) {
      config.cache = { type: 'memory' };
    }
    if (fs.existsSync(sharedSourceEntry)) {
      config.resolve.alias = {
        ...config.resolve.alias,
        '@newswork/shared': sharedSourceEntry,
      };
    }
    return config;
  },
};

export default withNextIntl(nextConfig);
