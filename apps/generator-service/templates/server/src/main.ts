import { rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildApp } from './app';
import { serverConfig } from './server.config';
import { createServices } from './services';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '..', '..', '..');

const port = Number(process.env.PORT ?? serverConfig.port);
const host = process.env.HOST ?? serverConfig.host;
const dataDir = path.resolve(repoRoot, process.env.DATA_DIR ?? serverConfig.dataDir);

// End-to-end tests start every run from an empty data folder.
if (process.env.E2E_RESET_DATA === 'true') await rm(dataDir, { recursive: true, force: true });

const services = await createServices({ dataDir, repoRoot });
const app = await buildApp({
  scenes: services.scenes,
  plugins: services.plugins,
  setup: services.setup,
  onSceneChange: services.onSceneChange,
  webDist: path.resolve(repoRoot, serverConfig.webDist),
  logger: process.env.NODE_ENV !== 'test',
});

const shutdown = async () => {
  await app.close();
  await services.close();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

await app.listen({ port, host });
app.log.info(`Data folder: ${dataDir} (${services.scenes.kind})`);
// Background work that needs the server to be listening (e.g. an external data feed).
await services.start?.({ port, host, log: (msg: string) => app.log.info(msg) });
