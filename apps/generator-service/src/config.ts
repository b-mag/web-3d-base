import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

/** Root of the web-3d-base repository (apps/generator-service/src -> repo root). */
export const REPO_ROOT = path.resolve(here, '..', '..', '..');

export const config = {
  host: process.env.GENERATOR_HOST ?? '127.0.0.1',
  port: Number(process.env.GENERATOR_PORT ?? 4300),
  /** Generated projects go next to this repository unless the user picks another folder. */
  defaultParentDir: process.env.GENERATOR_OUTPUT_DIR ?? path.resolve(REPO_ROOT, '..'),
  /** Built wizard UI served in production mode (npm start). */
  wizardDist: path.join(REPO_ROOT, 'apps', 'wizard', 'dist'),
};
