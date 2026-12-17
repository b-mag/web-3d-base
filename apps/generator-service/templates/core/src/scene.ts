/**
 * The scene document: lightweight JSON that describes everything in the 3D scene.
 * It is what gets saved (localStorage, JSON file or database) and synced between users.
 */

export type Vec3 = [x: number, y: number, z: number];

export interface Transform {
  position: Vec3;
  /** Euler angles in radians (XYZ order). */
  rotation: Vec3;
  scale: Vec3;
}

export interface SceneEntity {
  id: string;
  name: string;
  /** What the entity is. Scenarios add their own kinds (e.g. "truck", "harvester"). */
  kind: string;
  /** URL of a .glb model, if the entity is drawn with one. */
  asset?: string;
  transform: Transform;
  /** Free-form data owned by whoever created the entity. Must stay JSON-serializable. */
  meta: Record<string, unknown>;
}

export interface SceneSettings {
  showFps: boolean;
}

export interface SceneDocument {
  version: 1;
  entities: Record<string, SceneEntity>;
  settings: SceneSettings;
}

export const SCENE_VERSION = 1 as const;

export const IDENTITY_TRANSFORM: Transform = {
  position: [0, 0, 0],
  rotation: [0, 0, 0],
  scale: [1, 1, 1],
};

export function emptyScene(): SceneDocument {
  return { version: SCENE_VERSION, entities: {}, settings: { showFps: true } };
}

/** Short random id that is safe in URLs and JSON keys. */
export function createId(prefix = 'e'): string {
  const random = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}${random}`;
}

function isVec3(v: unknown): v is Vec3 {
  return Array.isArray(v) && v.length === 3 && v.every((n) => typeof n === 'number' && Number.isFinite(n));
}

export function isTransform(v: unknown): v is Transform {
  if (typeof v !== 'object' || v === null) return false;
  const t = v as Record<string, unknown>;
  return isVec3(t.position) && isVec3(t.rotation) && isVec3(t.scale);
}

/**
 * Validates untrusted JSON (from storage or the network) and returns a clean document,
 * or null when it is not a scene document. Invalid entities are dropped, not fatal.
 */
export function parseScene(input: unknown): SceneDocument | null {
  if (typeof input !== 'object' || input === null) return null;
  const raw = input as Record<string, unknown>;
  if (raw.version !== SCENE_VERSION) return null;
  const doc = emptyScene();
  const settings = raw.settings as Record<string, unknown> | undefined;
  if (settings && typeof settings.showFps === 'boolean') doc.settings.showFps = settings.showFps;

  const entities = raw.entities;
  if (typeof entities === 'object' && entities !== null) {
    for (const [key, value] of Object.entries(entities)) {
      const e = value as Partial<SceneEntity>;
      if (
        typeof e === 'object' && e !== null &&
        e.id === key && typeof e.name === 'string' && typeof e.kind === 'string' &&
        isTransform(e.transform) &&
        (e.asset === undefined || typeof e.asset === 'string')
      ) {
        doc.entities[key] = {
          id: e.id,
          name: e.name,
          kind: e.kind,
          ...(e.asset !== undefined ? { asset: e.asset } : {}),
          transform: e.transform,
          meta: typeof e.meta === 'object' && e.meta !== null ? (e.meta as Record<string, unknown>) : {},
        };
      }
    }
  }
  return doc;
}

/**
 * Data-only entities (e.g. a scenario's saved state) set `meta.hidden: true`. They are stored, saved and
 * synced like any entity but are not drawn in the viewport, listed in the scene list or logged.
 */
export function isHidden(entity: SceneEntity | undefined): boolean {
  return entity?.meta.hidden === true;
}
