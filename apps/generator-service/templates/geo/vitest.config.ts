import { defineConfig } from 'vitest/config';

// Map math and tile selection are unit tested; drawing needs WebGL and is checked in the browser.
export default defineConfig({
  test: {
    name: 'geo',
    environment: 'node',
    include: ['test/**/*.test.ts'],
  },
});
