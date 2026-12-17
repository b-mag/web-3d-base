import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    name: 'storage',
    environment: 'jsdom',
    include: ['test/**/*.test.ts'],
  },
});
