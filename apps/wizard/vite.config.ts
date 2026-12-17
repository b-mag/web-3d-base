import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

const servicePort = process.env.GENERATOR_PORT ?? '4300';

export default defineConfig({
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    proxy: { '/api': `http://127.0.0.1:${servicePort}` },
  },
  test: {
    name: 'wizard',
    environment: 'jsdom',
    include: ['test/**/*.test.{ts,tsx}'],
    setupFiles: ['test/setup.ts'],
  },
});
