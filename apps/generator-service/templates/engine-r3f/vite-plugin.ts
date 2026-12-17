import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import type { Plugin } from 'vite';

const require = createRequire(import.meta.url);
const DRACO_FILES = ['draco_decoder.js', 'draco_decoder.wasm', 'draco_wasm_wrapper.js'];

/** Folder (URL path) the Draco decoder is served from. Must match DECODER_PATH in src/lib/config.ts. */
export const DECODER_URL = '/decoders/draco/';

function dracoDir(): string {
  // three's "exports" hides package.json, so walk up from its entry file to the package root.
  let threeRoot = path.dirname(require.resolve('three'));
  while (!existsSync(path.join(threeRoot, 'package.json'))) threeRoot = path.dirname(threeRoot);
  return path.join(threeRoot, 'examples', 'jsm', 'libs', 'draco', 'gltf');
}

/**
 * Serves the Draco decoder from the installed three.js package in dev and copies it into the
 * build, so Draco-compressed models load without any CDN (works offline / behind firewalls).
 */
export function engineAssets(): Plugin {
  const dir = dracoDir();
  return {
    name: 'engine-r3f-assets',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = req.url?.split('?')[0] ?? '';
        if (!url.startsWith(DECODER_URL)) return next();
        const file = url.slice(DECODER_URL.length);
        const full = path.join(dir, file);
        if (!DRACO_FILES.includes(file) || !existsSync(full)) return next();
        res.setHeader('Content-Type', file.endsWith('.wasm') ? 'application/wasm' : 'text/javascript');
        res.end(readFileSync(full));
      });
    },
    generateBundle() {
      for (const file of DRACO_FILES) {
        this.emitFile({ type: 'asset', fileName: `${DECODER_URL.slice(1)}${file}`, source: readFileSync(path.join(dir, file)) });
      }
    },
  };
}
