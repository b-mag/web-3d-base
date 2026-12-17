import { parseScene, type SceneDocument } from '@app/core';
import { StorageError, type SceneRepository } from './types';

/** Saves scenes as JSON in the browser's localStorage, under `<prefix><sceneId>`. */
export class LocalStorageRepository implements SceneRepository {
  readonly label = 'Browser storage';

  constructor(
    private readonly prefix = '__PROJECT_NAME__:scene:',
    private readonly storage: Storage = globalThis.localStorage,
  ) {}

  async load(sceneId: string): Promise<SceneDocument | null> {
    const raw = this.storage.getItem(this.prefix + sceneId);
    if (!raw) return null;
    try {
      return parseScene(JSON.parse(raw));
    } catch {
      return null; // corrupted data is treated as "nothing saved"
    }
  }

  async save(sceneId: string, scene: SceneDocument): Promise<void> {
    try {
      this.storage.setItem(this.prefix + sceneId, JSON.stringify(scene));
    } catch (err) {
      throw new StorageError(`Could not save to browser storage (it may be full): ${String(err)}`);
    }
  }

  async remove(sceneId: string): Promise<void> {
    this.storage.removeItem(this.prefix + sceneId);
  }
}
