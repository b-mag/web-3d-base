import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { GeneratedFile } from './plan';

const here = path.dirname(fileURLToPath(import.meta.url));

/** apps/generator-service/templates */
export const TEMPLATE_ROOT = path.resolve(here, '..', '..', 'templates');

const BINARY_EXTENSIONS = new Set(['.glb', '.png', '.jpg', '.jpeg', '.webp', '.ktx2', '.wasm', '.woff2', '.ico']);

export type Tokens = Record<string, string>;

/** Replaces __TOKEN__ placeholders in template text. */
export function fillTokens(text: string, tokens: Tokens): string {
  return text.replace(/__([A-Z][A-Z0-9_]*)__/g, (match, key: string) => tokens[key] ?? match);
}

export function isBinaryPath(p: string): boolean {
  return BINARY_EXTENSIONS.has(path.extname(p).toLowerCase());
}

/**
 * Reads every file in templates/<dir> and maps it to <dest>/<relative path>.
 * Text files get their tokens filled; binary files are copied byte for byte.
 */
export function readTemplateDir(
  dir: string,
  dest: string,
  tokens: Tokens,
  include: (relativePath: string) => boolean = () => true,
): GeneratedFile[] {
  const root = path.join(TEMPLATE_ROOT, dir);
  const files: GeneratedFile[] = [];
  const walk = (abs: string, rel: string) => {
    for (const entry of readdirSync(abs, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const childAbs = path.join(abs, entry.name);
      const childRel = rel ? `${rel}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        if (entry.name === 'node_modules' || entry.name === 'dist') continue;
        walk(childAbs, childRel);
      } else if (include(childRel)) {
        const out = dest ? `${dest}/${childRel}` : childRel;
        files.push({
          path: out,
          content: isBinaryPath(childRel) ? new Uint8Array(readFileSync(childAbs)) : fillTokens(readFileSync(childAbs, 'utf8'), tokens),
        });
      }
    }
  };
  walk(root, '');
  return files;
}
