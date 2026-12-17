import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parseScene, type SceneDocument } from '@app/core';
import { RevisionConflictError, SCENE_ID, type SceneStore, type StoredScene } from './scene-store';

interface FileShape {
  revision: number;
  updatedAt: string;
  scene: unknown;
}

/**
 * Stores each scene as <dir>/<id>.json. Writes go to a temporary file first and are then renamed
 * into place, so a crash never leaves a half-written scene. Saves are serialized per scene.
 */
export class JsonFileSceneStore implements SceneStore {
  readonly kind = 'json-file';
  private queue = new Map<string, Promise<unknown>>();

  constructor(private readonly dir: string) {}

  private file(id: string) {
    if (!SCENE_ID.test(id)) throw new Error(`Invalid scene id: ${id}`);
    return path.join(this.dir, `${id}.json`);
  }

  async get(id: string): Promise<StoredScene | null> {
    let raw: string;
    try {
      raw = await readFile(this.file(id), 'utf8');
    } catch {
      return null;
    }
    const data = JSON.parse(raw) as FileShape;
    const scene = parseScene(data.scene);
    return scene ? { scene, revision: data.revision, updatedAt: data.updatedAt } : null;
  }

  put(id: string, scene: SceneDocument, baseRevision?: number): Promise<StoredScene> {
    // Chain saves for the same scene so revision checks are reliable.
    const run = (this.queue.get(id) ?? Promise.resolve()).catch(() => {}).then(() => this.write(id, scene, baseRevision));
    this.queue.set(id, run);
    return run;
  }

  private async write(id: string, scene: SceneDocument, baseRevision?: number): Promise<StoredScene> {
    const current = await this.get(id);
    if (baseRevision !== undefined && current && current.revision !== baseRevision) throw new RevisionConflictError(current.revision);
    const stored: StoredScene = { scene, revision: (current?.revision ?? 0) + 1, updatedAt: new Date().toISOString() };
    await mkdir(this.dir, { recursive: true });
    const target = this.file(id);
    const temp = `${target}.${process.pid}.${Date.now()}.tmp`;
    await writeFile(temp, JSON.stringify(stored, null, 2));
    await rename(temp, target);
    return stored;
  }

  async delete(id: string): Promise<boolean> {
    const existed = (await this.get(id)) !== null;
    await rm(this.file(id), { force: true });
    return existed;
  }

  async list() {
    let names: string[] = [];
    try {
      names = (await readdir(this.dir)).filter((n) => n.endsWith('.json'));
    } catch {
      return [];
    }
    const out: { id: string; revision: number; updatedAt: string }[] = [];
    for (const n of names.sort()) {
      const id = n.slice(0, -5);
      const s = await this.get(id).catch(() => null);
      if (s) out.push({ id, revision: s.revision, updatedAt: s.updatedAt });
    }
    return out;
  }
}
