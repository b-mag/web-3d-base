import { defineConfig, devices } from '@playwright/test';
import { E2E_OUTPUT } from './e2e/paths';

const PORT = 4311;

/**
 * End-to-end tests run the production build: the generator service serves the built wizard
 * and writes generated projects into .e2e-output/ (cleared before each run).
 */
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  globalSetup: './e2e/global-setup.ts',
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      // Set PW_CHANNEL=chrome to use an installed Google Chrome instead of Playwright's Chromium.
      use: { ...devices['Desktop Chrome'], channel: process.env.PW_CHANNEL || undefined },
    },
  ],
  webServer: {
    command: 'npm run start',
    url: `http://127.0.0.1:${PORT}/api/health`,
    reuseExistingServer: false,
    timeout: 120_000,
    env: { GENERATOR_PORT: String(PORT), GENERATOR_OUTPUT_DIR: E2E_OUTPUT },
  },
});
