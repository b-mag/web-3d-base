import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    name: 'asset-pipeline',
    environment: 'node',
    include: ['test/**/*.test.ts'],
    testTimeout: 30_000,
  },
});
