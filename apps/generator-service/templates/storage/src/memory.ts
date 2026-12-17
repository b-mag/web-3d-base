import { parseScene, type SceneDocument } from '@app/core';
import type { SceneRepository } from './types';

/** Keeps scenes in memory only. Used when the app is configured not to save anything, and in tests. */
export class MemoryRepository implements SceneRepository {
  readonly label = 'Memory (not saved)';
  private readonly data = new Map<string, string>();

  async load(sceneId: string): Promise<SceneDocument | null> {
    const raw = this.data.get(sceneId);
    return raw ? parseScene(JSON.parse(raw)) : null;
  }

  async save(sceneId: string, scene: SceneDocument): Promise<void> {
    // Serialize so callers can't mutate stored data by reference.
    this.data.set(sceneId, JSON.stringify(scene));
  }

  async remove(sceneId: string): Promise<void> {
    this.data.delete(sceneId);
  }
}
