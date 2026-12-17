import { START_SPOTS, WORLD } from '../config';

/** Small, fast deterministic random numbers. */
export function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

function hash(x: number, y: number, seed: number): number {
  let h = (x * 374761393 + y * 668265263 + seed * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Smooth value noise in [0, 1]. */
export function noise2(x: number, y: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi, seed);
  const b = hash(xi + 1, yi, seed);
  const c = hash(xi, yi + 1, seed);
  const d = hash(xi + 1, yi + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

export function fbm(x: number, y: number, seed: number, octaves = 4): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    sum += amp * noise2(x * freq, y * freq, seed + i * 17);
    amp *= 0.5;
    freq *= 2.03;
  }
  return sum;
}

/** Flat pads: base sites and the landing pad at the origin (where the stack's sample model stands). */
const PADS: [number, number, number][] = [[0, 0, 9], ...START_SPOTS.map(([x, z]) => [x, z, 13] as [number, number, number])];

/**
 * Height of the planet surface at (x, z). Deterministic per seed, so every browser builds the same
 * terrain without sending it over the network. Wind-blown dunes, basalt ridges and old craters.
 */
export function heightAt(x: number, z: number, seed: number): number {
  const dunes = Math.sin(x * 0.11 + fbm(x * 0.02, z * 0.02, seed) * 6) * 0.6 * fbm(x * 0.05, z * 0.05, seed + 3);
  const ridges = Math.pow(Math.abs(fbm(x * 0.018, z * 0.018, seed + 9) - 0.5) * 2, 3) * 5.5;
  const rough = (fbm(x * 0.09, z * 0.09, seed + 21, 3) - 0.5) * 0.9;
  let h = dunes + ridges + rough;
  // Craters.
  const cr = rng(seed + 101);
  for (let i = 0; i < 7; i++) {
    const cx = (cr() - 0.5) * WORLD.size * 0.85;
    const cz = (cr() - 0.5) * WORLD.size * 0.85;
    const r = 6 + cr() * 9;
    const d = Math.hypot(x - cx, z - cz) / r;
    if (d < 1.4) h += d < 1 ? -1.6 * (1 - d * d) : 1.2 * Math.sin((d - 1) * Math.PI / 0.4) * (1.4 - d);
  }
  // Flatten pads with a smooth edge.
  for (const [px, pz, pr] of PADS) {
    const d = Math.hypot(x - px, z - pz);
    if (d < pr * 1.6) {
      const t = Math.min(1, Math.max(0, (d - pr) / (pr * 0.6)));
      const k = t * t * (3 - 2 * t);
      h = h * k + 0.15 * (1 - k);
    }
  }
  return h;
}
