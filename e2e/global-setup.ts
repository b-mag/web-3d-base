import { mkdir, rm } from 'node:fs/promises';
import { E2E_OUTPUT } from './paths';

export default async function globalSetup() {
  await rm(E2E_OUTPUT, { recursive: true, force: true });
  await mkdir(E2E_OUTPUT, { recursive: true });
}
