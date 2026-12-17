import type { SceneDocument } from '@app/core';

/** One interface for every place a scene can be saved. Swap adapters without touching the UI. */
export interface SceneRepository {
  /** Human-readable name shown in the status bar, e.g. "Browser storage". */
  readonly label: string;
  load(sceneId: string): Promise<SceneDocument | null>;
  save(sceneId: string, scene: SceneDocument): Promise<void>;
  remove(sceneId: string): Promise<void>;
}

export class StorageError extends Error {}
