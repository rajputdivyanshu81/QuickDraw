import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
    test: { include: ['src/**/*.test.ts'], hookTimeout: 60_000, testTimeout: 20_000 },
    resolve: {
        // src/ also holds an old compiled middleware.js, which would be picked first
        alias: [{ find: /^\.\/middleware\.js$/, replacement: fileURLToPath(new URL('./src/middleware.ts', import.meta.url)) }]
    }
});
