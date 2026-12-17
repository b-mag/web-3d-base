import { defineConfig } from 'vitest/config';

// WebGL is not available in jsdom, so unit tests cover the engine's logic;
// the rendered viewport is covered by the Playwright end-to-end tests.
export default defineConfig({
  test: {
    name: 'engine-r3f',
    environment: 'node',
    include: ['test/**/*.test.ts'],
  },
});
