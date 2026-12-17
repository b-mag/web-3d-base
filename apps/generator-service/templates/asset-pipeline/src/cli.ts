#!/usr/bin/env tsx
/**
 * Optimize .glb files from the command line.
 *
 *   npm run optimize -w @app/asset-pipeline -- <input.glb|folder> [output.glb|folder] [--mesh=meshopt|draco|none]
 *
 * With a folder, every .glb inside is optimized into the output folder (default: <folder>/optimized).
 */
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { formatBytes, optimizeGlb, type MeshCompression } from './optimize';

const args = process.argv.slice(2);
const flags = Object.fromEntries(args.filter((a) => a.startsWith('--')).map((a) => a.slice(2).split('=') as [string, string]));
// npm runs workspace scripts inside tools/asset-pipeline; resolve paths from where the command was typed.
const base = process.env.INIT_CWD ?? process.cwd();
const [input, output] = args.filter((a) => !a.startsWith('--')).map((p) => path.resolve(base, p));
const mesh = (flags.mesh ?? '__MESH_COMPRESSION__') as MeshCompression;

if (!input || !['meshopt', 'draco', 'none'].includes(mesh)) {
  console.error('Usage: optimize <input.glb|folder> [output.glb|folder] [--mesh=meshopt|draco|none]');
  process.exit(1);
}

async function one(src: string, dest: string) {
  const { output: bytes, stats } = await optimizeGlb(new Uint8Array(await readFile(src)), { mesh });
  await mkdir(path.dirname(dest), { recursive: true });
  await writeFile(dest, bytes);
  console.log(`${path.basename(src)}: ${formatBytes(stats.originalSize)} -> ${formatBytes(stats.size)} (${stats.savedPercent}% smaller, ${mesh}, ${stats.ms} ms)`);
}

const info = await stat(input);
if (info.isDirectory()) {
  const outDir = output ?? path.join(input, 'optimized');
  const files = (await readdir(input)).filter((f) => f.toLowerCase().endsWith('.glb'));
  if (files.length === 0) console.log('No .glb files found.');
  for (const f of files) await one(path.join(input, f), path.join(outDir, f));
} else {
  await one(input, output ?? input.replace(/\.glb$/i, '.optimized.glb'));
}
