import type { GeoFrame } from './projection';
import type { TileSource } from './sources';
import { ancestor, lonLatToTile, terrariumMeters, tileKey, tileUrl, type TileId } from './tiles';

const SIZE = 256;

/**
 * Real elevation from Terrarium tiles (AWS Terrain Tiles): downloads the tiles the map needs, decodes them to
 * metres and answers "how high is the ground here?" for terrain meshes and for placing things on top of them.
 */
export class ElevationCache {
  private readonly tiles = new Map<string, Float32Array | 'loading' | 'missing'>();
  private readonly listeners = new Set<() => void>();
  private notifyQueued = false;
  private maxLoadedZoom = 0;

  constructor(
    readonly frame: GeoFrame,
    private readonly source: TileSource,
  ) {}

  /** Starts loading elevation for these map tiles (at most the terrain source's zoom). */
  request(tiles: TileId[]) {
    for (const t of tiles) {
      const { tile } = ancestor(t, Math.min(t.z, this.source.maxZoom));
      const key = tileKey(tile);
      if (this.tiles.has(key)) continue;
      this.tiles.set(key, 'loading');
      void this.load(tile).then((data) => {
        this.tiles.set(key, data ?? 'missing');
        if (data) this.maxLoadedZoom = Math.max(this.maxLoadedZoom, tile.z);
        this.queueNotify();
      });
    }
    if (this.tiles.size > 300) {
      for (const key of [...this.tiles.keys()].slice(0, this.tiles.size - 250)) this.tiles.delete(key);
    }
  }

  /** Metres above sea level (0 where unknown or under water). */
  metersAt(lon: number, lat: number): number {
    for (let z = this.maxLoadedZoom; z >= 0; z--) {
      const [fx, fy] = lonLatToTile(lon, lat, z);
      const data = this.tiles.get(`${z}/${Math.floor(fx)}/${Math.floor(fy)}`);
      if (!(data instanceof Float32Array)) continue;
      const px = (fx - Math.floor(fx)) * (SIZE - 1);
      const py = (fy - Math.floor(fy)) * (SIZE - 1);
      const x0 = Math.floor(px);
      const y0 = Math.floor(py);
      const x1 = Math.min(SIZE - 1, x0 + 1);
      const y1 = Math.min(SIZE - 1, y0 + 1);
      const tx = px - x0;
      const ty = py - y0;
      const h = (x: number, y: number) => data[y * SIZE + x]!;
      const v = (h(x0, y0) * (1 - tx) + h(x1, y0) * tx) * (1 - ty) + (h(x0, y1) * (1 - tx) + h(x1, y1) * tx) * ty;
      return Math.max(0, v);
    }
    return 0;
  }

  onLoaded(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private queueNotify() {
    if (this.notifyQueued) return;
    this.notifyQueued = true;
    setTimeout(() => {
      this.notifyQueued = false;
      for (const l of [...this.listeners]) l();
    }, 150);
  }

  private async load(tile: TileId): Promise<Float32Array | null> {
    try {
      const res = await fetch(tileUrl(this.source.url, tile), { mode: 'cors' });
      if (!res.ok) return null;
      const bitmap = await createImageBitmap(await res.blob());
      const canvas = new OffscreenCanvas(SIZE, SIZE);
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      ctx.drawImage(bitmap, 0, 0, SIZE, SIZE);
      const { data } = ctx.getImageData(0, 0, SIZE, SIZE);
      const out = new Float32Array(SIZE * SIZE);
      for (let i = 0; i < out.length; i++) out[i] = terrariumMeters(data[i * 4]!, data[i * 4 + 1]!, data[i * 4 + 2]!);
      return out;
    } catch {
      return null;
    }
  }
}
