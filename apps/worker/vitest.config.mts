import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
    test: { include: ['src/**/*.test.ts'], hookTimeout: 60_000 },
    // The code itself, because the tests run before anything was built
    resolve: { alias: { 'http-backend/tasks': fileURLToPath(new URL('../http-backend/src/tasks.ts', import.meta.url)) } }
});
