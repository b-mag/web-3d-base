import path from 'node:path';

/** Must match GENERATOR_OUTPUT_DIR in playwright.config.ts. */
export const E2E_OUTPUT = path.resolve(import.meta.dirname, '..', '.e2e-output');
