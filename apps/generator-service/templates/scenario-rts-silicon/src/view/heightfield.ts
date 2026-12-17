import { WORLD } from '../config';
import { heightAt } from '../sim/terrain';

/** Heights sampled once per planet at 1-unit spacing; bilinear lookups are much cheaper than the noise. */
export interface Heightfield {
  seed: number;
  n: number;
  data: Float32Array;
  at(x: number, z: number): number;
}

const cache = new Map<number, Heightfield>();

export function heightfield(seed: number): Heightfield {
  const hit = cache.get(seed);
  if (hit) return hit;
  const n = WORLD.size + 1;
  const data = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) data[j * n + i] = heightAt(i - WORLD.half, j - WORLD.half, seed);
  const hf: Heightfield = {
    seed,
    n,
    data,
    at(x, z) {
      const fx = Math.min(n - 1.001, Math.max(0, x + WORLD.half));
      const fz = Math.min(n - 1.001, Math.max(0, z + WORLD.half));
      const i = Math.floor(fx);
      const j = Math.floor(fz);
      const u = fx - i;
      const v = fz - j;
      const a = data[j * n + i]!;
      const b = data[j * n + i + 1]!;
      const c = data[(j + 1) * n + i]!;
      const d = data[(j + 1) * n + i + 1]!;
      return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
    },
  };
  cache.clear(); // one planet at a time
  cache.set(seed, hf);
  return hf;
}
