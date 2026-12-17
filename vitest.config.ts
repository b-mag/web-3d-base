import { defineConfig } from 'vitest/config';

// Root config: runs every workspace's unit tests as separate projects.
export default defineConfig({
  test: {
    projects: ['packages/stack-rules', 'apps/generator-service', 'apps/wizard'],
  },
});
