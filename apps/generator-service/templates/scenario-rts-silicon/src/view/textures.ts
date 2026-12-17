import { DataTexture, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat, SRGBColorSpace, UnsignedByteType } from 'three';
import { fbm, noise2 } from '../sim/terrain';

/**
 * Textures generated in code (no image files): a gritty ground-detail texture and a grimy metal texture.
 * Both tile, so they are sampled many times across the planet and the models.
 */
function makeTexture(size: number, pixel: (u: number, v: number) => [number, number, number], srgb = true): DataTexture {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const [r, g, b] = pixel(x / size, y / size);
      const o = (y * size + x) * 4;
      data[o] = r;
      data[o + 1] = g;
      data[o + 2] = b;
      data[o + 3] = 255;
    }
  }
  const tex = new DataTexture(data, size, size, RGBAFormat, UnsignedByteType);
  tex.wrapS = tex.wrapT = RepeatWrapping;
  tex.minFilter = LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 8;
  if (srgb) tex.colorSpace = SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Tileable noise: sample a torus so edges match. */
function tile(u: number, v: number, scale: number, seed: number, octaves = 4) {
  const a = u * Math.PI * 2;
  const b = v * Math.PI * 2;
  const x = Math.cos(a) * scale + Math.cos(b) * scale * 0.37;
  const y = Math.sin(a) * scale + Math.sin(b) * scale * 0.37;
  return fbm(x + 10, y + 10, seed, octaves);
}

let ground: DataTexture | null = null;

/** Grit, pebbles and wind streaks; multiplied over the terrain's vertex colours. */
export function groundDetailTexture(): DataTexture {
  if (ground) return ground;
  ground = makeTexture(256, (u, v) => {
    const grain = tile(u, v, 9, 3, 3);
    const pebbles = Math.pow(tile(u, v, 22, 7, 2), 6) * 2.2;
    const streak = noise2(u * 60, v * 6, 11) * 0.25;
    const k = 0.72 + grain * 0.38 + streak - pebbles * 0.3;
    const c = Math.max(0, Math.min(255, k * 200));
    return [c, c * 0.97, c * 0.93];
  });
  ground.repeat.set(48, 48);
  return ground;
}

let metal: DataTexture | null = null;

/** Scratched, rust-streaked metal plates for the code-built models. */
export function grimeMetalTexture(): DataTexture {
  if (metal) return metal;
  metal = makeTexture(256, (u, v) => {
    const plates = (Math.abs(((u * 4) % 1) - 0.5) > 0.48 || Math.abs(((v * 3) % 1) - 0.5) > 0.48 ? 0.55 : 1) as number;
    const dirt = tile(u, v, 6, 21, 4);
    const rust = Math.max(0, tile(u, v, 3, 33, 3) - 0.5) * 2;
    const drip = Math.max(0, noise2(u * 40, v * 3, 41) - 0.6) * 2;
    const base = 0.55 + dirt * 0.45;
    const r = base * plates * (1 + rust * 0.6 + drip * 0.3);
    const g = base * plates * (1 + rust * 0.15);
    const b = base * plates * (1 - rust * 0.35 - drip * 0.2);
    return [Math.min(255, r * 175), Math.min(255, g * 168), Math.min(255, b * 160)];
  });
  return metal;
}
