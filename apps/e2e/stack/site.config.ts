// The Next config of the copy that the tests build. build.mjs puts it there, next to the config of the site.
import path from 'node:path';
import type { NextConfig } from 'next';
import product from './product.config';

const pretend = (file: string) => path.join(process.cwd(), 'pretend-clerk', file);

const config: NextConfig = {
    ...product,
    // Not guessed from a lock file somewhere above the repository
    outputFileTracingRoot: path.join(process.cwd(), '../../..'),
    // `pnpm lint` and `pnpm check-types` look at the real files
    eslint: { ignoreDuringBuilds: true },
    typescript: { ignoreBuildErrors: true },
    // One after the other takes far less memory
    experimental: { ...product.experimental, cpus: 1, webpackMemoryOptimizations: true },
    webpack(given, options) {
        const config = product.webpack?.(given, options) ?? given;
        config.resolve.alias = {
            ...config.resolve.alias,
            '@clerk/nextjs$': pretend('client.tsx'),
            '@clerk/nextjs/server$': pretend('middleware.ts')
        };
        // Each person of the tests gets servers of their own, on ports that are only known when the tests start
        config.plugins.push(new options.webpack.DefinePlugin({
            'process.env.NEXT_PUBLIC_HTTP_BACKEND': 'globalThis.E2E_SERVERS?.http',
            'process.env.NEXT_PUBLIC_WS_URL': 'globalThis.E2E_SERVERS?.ws'
        }));
        return config;
    }
};

export default config;
