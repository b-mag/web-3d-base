import type { SceneDocument } from '@app/core';

export interface StoredScene {
  scene: SceneDocument;
  /** Increases by one on every save. */
  revision: number;
  updatedAt: string;
}

/** Thrown when a save names a base revision that is no longer current (someone else saved first). */
export class RevisionConflictError extends Error {
  constructor(readonly current: number) {
    super(`The scene was changed by someone else (current revision ${current}).`);
  }
}

/**
 * Where the server keeps scene documents. Implementations: JSON files (json-file-store.ts) and,
 * when a database is selected, the database (db-scene-store.ts). Both pass the same contract tests.
 */
export interface SceneStore {
  readonly kind: string;
  get(id: string): Promise<StoredScene | null>;
  /** Saves the scene. When `baseRevision` is given and differs from the stored one, throws RevisionConflictError. */
  put(id: string, scene: SceneDocument, baseRevision?: number): Promise<StoredScene>;
  delete(id: string): Promise<boolean>;
  list(): Promise<{ id: string; revision: number; updatedAt: string }[]>;
  close?(): void | Promise<void>;
}

/** Scene ids end up in file names and URLs, so keep them simple. */
export const SCENE_ID = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/;
