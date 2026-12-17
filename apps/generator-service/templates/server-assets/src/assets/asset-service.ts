import { randomUUID } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { AssetError, optimizeGlb, type MeshCompression, type OptimizeStats } from '@app/asset-pipeline';
import type { AssetIndex, AssetRecord } from './asset-index';

export interface AssetServiceOptions {
  /** Folder the optimized .glb files are written to. */
  dir: string;
  index: AssetIndex;
  compression: MeshCompression;
  maxBytes: number;
}

export class UploadError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}

const ID = /^[0-9a-f-]{36}$/;

/** Validates, optimizes and stores uploaded .glb models. */
export class AssetService {
  constructor(private readonly options: AssetServiceOptions) {}

  async upload(name: string, bytes: Uint8Array): Promise<{ asset: AssetRecord; stats: OptimizeStats }> {
    if (bytes.byteLength > this.options.maxBytes) throw new UploadError(`The file is larger than ${Math.round(this.options.maxBytes / 1024 / 1024)} MB.`, 413);
    if (!/\.glb$/i.test(name)) throw new UploadError('Only .glb files can be uploaded.');
    let result;
    try {
      result = await optimizeGlb(bytes, { mesh: this.options.compression });
    } catch (err) {
      if (err instanceof AssetError) throw new UploadError(err.message);
      throw err;
    }
    const id = randomUUID();
    await mkdir(this.options.dir, { recursive: true });
    await writeFile(this.filePath(id), result.output);
    const asset: AssetRecord = {
      id,
      name: path.basename(name).slice(0, 200),
      size: result.stats.size,
      originalSize: result.stats.originalSize,
      compression: result.stats.compression,
      createdAt: new Date().toISOString(),
    };
    await this.options.index.add(asset);
    return { asset, stats: result.stats };
  }

  list() {
    return this.options.index.list();
  }

  get(id: string) {
    return ID.test(id) ? this.options.index.get(id) : Promise.resolve(null);
  }

  filePath(id: string) {
    if (!ID.test(id)) throw new UploadError('Invalid asset id.');
    return path.join(this.options.dir, `${id}.glb`);
  }

  async remove(id: string): Promise<boolean> {
    if (!ID.test(id)) return false;
    const existed = await this.options.index.remove(id);
    await rm(this.filePath(id), { force: true });
    return existed;
  }
}

/** URL the web app uses to load an uploaded model. */
export const assetFileUrl = (id: string) => `/api/assets/${id}/file`;
