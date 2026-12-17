import type { SceneCommand } from './commands';
import type { SceneDocument, SceneEntity } from './scene';

/**
 * Scenario runtimes: the part of a scenario that is not UI — simulations, practice ("dummy") data APIs and
 * stored records. A scenario puts it in scenarios/<name>/runtime/index.ts and the app finds it automatically.
 *
 * Where it runs follows the stack:
 *  - Routes (the practice APIs) run in apps/server when the project has a server, otherwise in the browser.
 *  - `start` (simulations) runs next to whatever it works with (`startWith`):
 *    'scene' (default) — with the scene's owner: apps/server with multi-user live sync, otherwise the browser;
 *    'api' — with the routes: apps/server when there is one, otherwise the browser (for simulations that the
 *    routes serve, e.g. a simulated vehicle fleet behind a telematics API).
 * So runtime code must stay platform-neutral: no Node or browser APIs, only timers and the context below.
 */
export interface ScenarioRuntime {
  /** Must match the scenario's id. */
  id: string;
  /** Practice data APIs, served at /api/scenarios/<id>/<path>. */
  routes?: ScenarioRoute[];
  /** Starts simulations. Return a function that stops them. */
  start?: (ctx: ScenarioRuntimeContext) => void | (() => void);
  /** Run `start` with the scene's owner ('scene', default) or with the routes ('api'). See above. */
  startWith?: 'scene' | 'api';
}

export interface ScenarioRoute {
  method: 'GET' | 'POST' | 'PUT' | 'DELETE';
  /** Relative path, e.g. 'vehicles' or 'incidents/:id'. */
  path: string;
  handler: (req: ScenarioRequest, ctx: ScenarioRouteContext) => unknown | Promise<unknown>;
}

export interface ScenarioRequest {
  params: Record<string, string>;
  query: Record<string, string>;
  body: unknown;
  /** Signed-in (or guest) user making the request, when known. */
  user: { id: string; name: string; role: string } | null;
}

/** Thrown by route handlers to answer with an HTTP error status. */
export class ScenarioHttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export interface ScenarioRouteContext {
  data: ScenarioDataStore;
  where: 'server' | 'browser';
}

export interface RuntimePerson {
  userId: string;
  name: string;
  canEdit: boolean;
}

export interface ScenarioRuntimeContext extends ScenarioRouteContext {
  scenarioId: string;
  sceneId: string;
  scene: ScenarioSceneAccess;
  /** People connected to this scenario right now. */
  people(): RuntimePerson[];
  /** Messages for everyone's activity log. */
  log(text: string, level?: 'info' | 'warn' | 'error'): void;
}

export interface ScenarioSceneAccess {
  /** false when the scene is not shared from here (an 'api' runtime on a server without live sync). */
  shared?: boolean;
  get(): SceneDocument;
  /** Applies a change for everyone. Returns an error message, or null when accepted. */
  apply(command: SceneCommand): string | null;
}

/** Small record store for scenarios (e.g. logged incidents), kept in the stack's storage. */
export interface ScenarioDataStore {
  list<T>(collection: string): Promise<T[]>;
  get<T>(collection: string, id: string): Promise<T | null>;
  put<T>(collection: string, id: string, value: T): Promise<void>;
  remove(collection: string, id: string): Promise<void>;
}

const IDENTITY = { position: [0, 0, 0] as [number, number, number], rotation: [0, 0, 0] as [number, number, number], scale: [1, 1, 1] as [number, number, number] };

/** Writes a hidden state entity (added the first time, replaced after that). */
export function publishState(scene: ScenarioSceneAccess, id: string, meta: Record<string, unknown>, kind = 'scenario-state'): string | null {
  const entity: SceneEntity = { id, name: id, kind, transform: IDENTITY, meta: { hidden: true, ...meta } };
  const exists = !!scene.get().entities[id];
  return scene.apply(exists ? { type: 'entity/replace', entity } : { type: 'entity/add', entity });
}

/** Entity id that carries a runtime's activity-log lines to every browser. */
export const runtimeLogId = (scenarioId: string) => `log:${scenarioId}`;
export interface RuntimeLogLine {
  n: number;
  text: string;
  level: 'info' | 'warn' | 'error';
}

/**
 * Batches log lines into the hidden `log:<scenario>` entity (at most a few writes per second), so messages
 * from a server-side simulation reach everyone's activity log through normal sync.
 */
export function createLogChannel(scenarioId: string, scene: ScenarioSceneAccess, keep = 30) {
  const id = runtimeLogId(scenarioId);
  const existing = (scene.get().entities[id]?.meta.lines ?? []) as RuntimeLogLine[];
  let lines = existing.slice(-keep);
  let n = lines.at(-1)?.n ?? 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const flush = () => {
    timer = null;
    publishState(scene, id, { lines }, 'scenario-log');
  };
  return {
    log(text: string, level: RuntimeLogLine['level'] = 'info') {
      lines = [...lines, { n: ++n, text, level }].slice(-keep);
      timer ??= setTimeout(flush, 300);
    },
    dispose() {
      if (timer) clearTimeout(timer);
    },
  };
}

/** Matches a request path against a route path with :params. */
export function matchRoute(pattern: string, path: string): Record<string, string> | null {
  const a = pattern.split('/').filter(Boolean);
  const b = path.split('?')[0]!.split('/').filter(Boolean);
  if (a.length !== b.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < a.length; i++) {
    if (a[i]!.startsWith(':')) params[a[i]!.slice(1)] = decodeURIComponent(b[i]!);
    else if (a[i] !== b[i]) return null;
  }
  return params;
}

/** Picks runtimes out of modules found by import.meta.glob or dynamic import (default or `runtime` export). */
export function collectRuntimes(modules: Record<string, unknown>): ScenarioRuntime[] {
  const found: ScenarioRuntime[] = [];
  for (const mod of Object.values(modules)) {
    const m = mod as { default?: unknown; runtime?: unknown };
    const r = (m.runtime ?? m.default) as ScenarioRuntime | undefined;
    if (r && typeof r === 'object' && typeof r.id === 'string') found.push(r);
  }
  return found;
}
