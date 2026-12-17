import { StorageError } from './types';

export interface UploadedAsset {
  asset: { id: string; name: string; size: number; originalSize: number; compression: string; createdAt: string };
  /** URL to use as an entity's `asset`. */
  url: string;
  stats: { originalSize: number; size: number; savedPercent: number; ms: number; compression: string };
}

/** Uploads .glb models to the server (POST /api/assets), which validates and compresses them. */
export class AssetClient {
  constructor(
    private readonly baseUrl = '/api',
    private readonly fetchImpl: typeof fetch = (...args) => fetch(...args),
  ) {}

  async upload(file: Blob, name: string): Promise<UploadedAsset> {
    const form = new FormData();
    form.append('file', file, name);
    let res: Response;
    try {
      res = await this.fetchImpl(`${this.baseUrl}/assets`, { method: 'POST', body: form });
    } catch {
      throw new StorageError('The server is not reachable.');
    }
    const body = (await res.json().catch(() => ({}))) as Partial<UploadedAsset> & { error?: string };
    if (!res.ok) throw new StorageError(body.error ?? `Upload failed (${res.status}).`);
    return body as UploadedAsset;
  }
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}
