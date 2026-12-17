import { parseScene, type SceneDocument } from '@app/core';
import { eq, scenes, type Database } from '@app/db';
import { RevisionConflictError, type SceneStore, type StoredScene } from './scene-store';

/** Stores scene documents as JSON text in the `scenes` table (see packages/db/src/schema.ts). */
export class DbSceneStore implements SceneStore {
  readonly kind = 'database';
  private queue = new Map<string, Promise<unknown>>();

  constructor(
    private readonly db: Database,
    private readonly onClose?: () => void,
  ) {}

  async get(id: string): Promise<StoredScene | null> {
    const row = await this.db.select().from(scenes).where(eq(scenes.id, id)).get();
    if (!row) return null;
    const scene = parseScene(JSON.parse(row.json));
    return scene ? { scene, revision: row.revision, updatedAt: row.updatedAt.toISOString() } : null;
  }

  put(id: string, scene: SceneDocument, baseRevision?: number): Promise<StoredScene> {
    const run = (this.queue.get(id) ?? Promise.resolve()).catch(() => {}).then(() => this.write(id, scene, baseRevision));
    this.queue.set(id, run);
    return run;
  }

  private async write(id: string, scene: SceneDocument, baseRevision?: number): Promise<StoredScene> {
    const current = await this.db.select({ revision: scenes.revision }).from(scenes).where(eq(scenes.id, id)).get();
    if (baseRevision !== undefined && current && current.revision !== baseRevision) throw new RevisionConflictError(current.revision);
    const revision = (current?.revision ?? 0) + 1;
    const updatedAt = new Date();
    const json = JSON.stringify(scene);
    if (current) await this.db.update(scenes).set({ json, revision, updatedAt }).where(eq(scenes.id, id));
    else await this.db.insert(scenes).values({ id, json, revision, updatedAt });
    return { scene, revision, updatedAt: updatedAt.toISOString() };
  }

  async delete(id: string): Promise<boolean> {
    const existed = await this.db.select({ id: scenes.id }).from(scenes).where(eq(scenes.id, id)).get();
    if (!existed) return false;
    await this.db.delete(scenes).where(eq(scenes.id, id));
    return true;
  }

  async list() {
    const rows = await this.db.select({ id: scenes.id, revision: scenes.revision, updatedAt: scenes.updatedAt }).from(scenes).orderBy(scenes.id).all();
    return rows.map((r) => ({ id: r.id, revision: r.revision, updatedAt: r.updatedAt.toISOString() }));
  }

  close() {
    this.onClose?.();
  }
}
