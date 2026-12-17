import { parseScene, type SceneDocument } from '@app/core';
import { StorageError, type SceneRepository } from './types';

/** Saves scenes through the server API (apps/server): GET/PUT /api/scenes/:id. */
export class RestRepository implements SceneRepository {
  /** Revision of the last scene loaded or saved, per scene id (sent as baseRevision when `checkRevisions`). */
  private readonly revisions = new Map<string, number>();

  constructor(
    readonly label = 'Server',
    private readonly baseUrl = '/api',
    private readonly fetchImpl: typeof fetch = (...args) => fetch(...args),
    /** When true, saves fail with a conflict if someone else saved in between. Off = last save wins. */
    private readonly checkRevisions = false,
  ) {}

  private url(sceneId: string) {
    return `${this.baseUrl}/scenes/${encodeURIComponent(sceneId)}`;
  }

  async load(sceneId: string): Promise<SceneDocument | null> {
    const res = await this.request(this.url(sceneId));
    if (res.status === 404) return null;
    if (!res.ok) throw new StorageError(`Server returned ${res.status} while loading the scene.`);
    const body = (await res.json()) as { scene: unknown; revision: number };
    this.revisions.set(sceneId, body.revision);
    return parseScene(body.scene);
  }

  async save(sceneId: string, scene: SceneDocument): Promise<void> {
    const baseRevision = this.checkRevisions ? this.revisions.get(sceneId) : undefined;
    const res = await this.request(this.url(sceneId), {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ scene, ...(baseRevision !== undefined ? { baseRevision } : {}) }),
    });
    if (res.status === 409) throw new StorageError('Someone else saved this scene first. Reload to get their changes.');
    if (!res.ok) throw new StorageError(`Server returned ${res.status} while saving the scene.`);
    this.revisions.set(sceneId, ((await res.json()) as { revision: number }).revision);
  }

  async remove(sceneId: string): Promise<void> {
    const res = await this.request(this.url(sceneId), { method: 'DELETE' });
    if (!res.ok && res.status !== 404) throw new StorageError(`Server returned ${res.status} while deleting the scene.`);
    this.revisions.delete(sceneId);
  }

  private async request(url: string, init?: RequestInit): Promise<Response> {
    try {
      return await this.fetchImpl(url, init);
    } catch {
      throw new StorageError('The server is not reachable. Is it running? (scripts\\win\\start-web.bat starts both)');
    }
  }
}
