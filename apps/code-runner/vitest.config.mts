import { defineConfig } from 'vitest/config';

// One after the other: the attacks would disturb each other's times
export default defineConfig({ test: { include: ['{src,dispatcher,test}/**/*.test.ts'], fileParallelism: false } });
