import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
    // A busy computer needs longer than the usual 5 seconds for the big pages
    test: { include: ['{lib,components,draw}/**/*.test.{ts,tsx}'], testTimeout: 20000 },
    esbuild: { jsx: 'automatic' },
    resolve: { alias: { '@': fileURLToPath(new URL('.', import.meta.url)) } }
});
