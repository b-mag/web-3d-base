import { WORLD_KM, type GeoFrame } from './projection';

export interface TileId {
  z: number;
  x: number;
  y: number;
}

export const tileKey = (t: TileId) => `${t.z}/${t.x}/${t.y}`;

/** Fractional tile coordinates (XYZ / "slippy map" scheme) of a longitude/latitude. */
export function lonLatToTile(lon: number, lat: number, z: number): [number, number] {
  const n = 2 ** z;
  const l = Math.max(-85.05112878, Math.min(85.05112878, lat)) * (Math.PI / 180);
  return [((lon + 180) / 360) * n, ((1 - Math.log(Math.tan(l) + 1 / Math.cos(l)) / Math.PI) / 2) * n];
}

/** A tile's rectangle in world units. */
export function tileRect(frame: GeoFrame, t: TileId) {
  const size = WORLD_KM / 2 ** t.z;
  const [ox, oz] = frame.toWorld(-180, 85.05112878); // top-left corner of the whole Mercator square
  const minX = ox + t.x * size;
  const minZ = oz + t.y * size;
  return { minX, maxX: minX + size, minZ, maxZ: minZ + size, size };
}

/**
 * Zoom level whose tiles look sharp at this view: a 256-pixel tile should cover about 256 screen pixels.
 * `groundKmPerPx` is how many km of ground one screen pixel shows at the centre of the view.
 */
export function zoomFor(groundKmPerPx: number, maxZoom = 18, minZoom = 1): number {
  const z = Math.log2(WORLD_KM / (groundKmPerPx * 256));
  return Math.max(minZoom, Math.min(maxZoom, Math.round(z)));
}

export interface WorldBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/** Tiles at zoom z that cover the bounds. Lowers the zoom until at most `maxTiles` are needed. */
export function coveringTiles(frame: GeoFrame, bounds: WorldBounds, z: number, maxTiles = 64, minZoom = 1): TileId[] {
  for (let zoom = z; zoom >= minZoom; zoom--) {
    const n = 2 ** zoom;
    const size = WORLD_KM / n;
    const [ox, oz] = frame.toWorld(-180, 85.05112878);
    const x0 = Math.max(0, Math.floor((bounds.minX - ox) / size));
    const x1 = Math.min(n - 1, Math.floor((bounds.maxX - ox) / size));
    const y0 = Math.max(0, Math.floor((bounds.minZ - oz) / size));
    const y1 = Math.min(n - 1, Math.floor((bounds.maxZ - oz) / size));
    const count = (x1 - x0 + 1) * (y1 - y0 + 1);
    if (count <= maxTiles || zoom === minZoom) {
      const out: TileId[] = [];
      // Nearest the centre first, so they load first.
      const cx = (x0 + x1) / 2;
      const cy = (y0 + y1) / 2;
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) out.push({ z: zoom, x, y });
      return out.sort((a, b) => Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy));
    }
  }
  return [];
}

/** The parent tile at a lower zoom, plus where the child sits inside it (offset and scale in 0..1 UV space). */
export function ancestor(t: TileId, z: number): { tile: TileId; u: number; v: number; scale: number } {
  const d = Math.max(0, t.z - z);
  const f = 2 ** d;
  const tile = { z: t.z - d, x: Math.floor(t.x / f), y: Math.floor(t.y / f) };
  return { tile, u: (t.x % f) / f, v: (t.y % f) / f, scale: 1 / f };
}

/** Fills a URL template: {z}/{x}/{y}, optional {s} subdomain. */
export function tileUrl(template: string, t: TileId, subdomains = 'abc'): string {
  const s = subdomains[(t.x + t.y) % subdomains.length] ?? '';
  return template.replace('{z}', String(t.z)).replace('{x}', String(t.x)).replace('{y}', String(t.y)).replace('{s}', s);
}

/** Decodes a Terrarium elevation pixel (AWS Terrain Tiles) into metres. */
export const terrariumMeters = (r: number, g: number, b: number) => r * 256 + g + b / 256 - 32768;
