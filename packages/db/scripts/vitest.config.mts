import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// The tests with a database use the same one, so one file after the other
export default defineConfig({ test: { root: fileURLToPath(new URL('.', import.meta.url)), include: ['**/*.test.ts'], fileParallelism: false, testTimeout: 60_000, hookTimeout: 90_000 } });
