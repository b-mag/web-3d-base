import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    name: 'stack-rules',
    environment: 'node',
    include: ['test/**/*.test.ts'],
  },
});
