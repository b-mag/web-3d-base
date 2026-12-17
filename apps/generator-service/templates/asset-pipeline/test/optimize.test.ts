import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { AssetError, assertGlb, formatBytes, inspectGlb, optimizeGlb } from '../src/optimize';

const here = path.dirname(fileURLToPath(import.meta.url));
const SAMPLE = path.resolve(here, '..', '..', '..', 'apps', 'web', 'public', 'models', 'sample-truck.glb');
const sample = async () => new Uint8Array(await readFile(SAMPLE));

describe('assertGlb', () => {
  it('accepts the sample model', async () => {
    expect(() => assertGlb(new Uint8Array(0))).toThrow(AssetError);
    await expect(sample().then(assertGlb)).resolves.toBeUndefined();
  });

  it('rejects non-glb data, wrong versions and truncated files', async () => {
    expect(() => assertGlb(new TextEncoder().encode('this is definitely not a model file'))).toThrow(/glTF header/);
    const bytes = await sample();
    const wrongVersion = bytes.slice();
    new DataView(wrongVersion.buffer).setUint32(4, 1, true);
    expect(() => assertGlb(wrongVersion)).toThrow(/2\.0/);
    expect(() => assertGlb(bytes.slice(0, 100))).toThrow(/truncated/);
  });
});

describe('optimizeGlb', () => {
  it.each(['meshopt', 'draco'] as const)('compresses with %s and keeps every mesh, material, texture and animation', async (mesh) => {
    const input = await sample();
    const before = await inspectGlb(input);
    const { output, stats } = await optimizeGlb(input, { mesh });
    expect(stats.size).toBeLessThan(stats.originalSize * 0.6);
    expect(stats.savedPercent).toBeGreaterThan(40);
    expect(stats.compression).toBe(mesh);

    const after = await inspectGlb(output);
    expect(after.materials).toBe(before.materials);
    expect(after.textures).toBe(before.textures);
    expect(after.animations).toBe(before.animations);
    expect(after.meshes).toBeGreaterThan(0);
    expect(after.extensions).toContain(mesh === 'meshopt' ? 'EXT_meshopt_compression' : 'KHR_draco_mesh_compression');
  });

  it('cleans up without compression when set to none', async () => {
    const { output, stats } = await optimizeGlb(await sample(), { mesh: 'none' });
    const info = await inspectGlb(output);
    expect(info.extensions).not.toContain('EXT_meshopt_compression');
    expect(info.extensions).not.toContain('KHR_draco_mesh_compression');
    expect(stats.size).toBeLessThanOrEqual(stats.originalSize);
  });

  it('rejects invalid input with an AssetError', async () => {
    await expect(optimizeGlb(new Uint8Array(10), { mesh: 'meshopt' })).rejects.toThrow(AssetError);
  });
});

describe('formatBytes', () => {
  it.each([
    [512, '512 B'],
    [2048, '2.0 KB'],
    [5 * 1024 * 1024, '5.00 MB'],
  ])('%d -> %s', (n, s) => expect(formatBytes(n)).toBe(s));
});
