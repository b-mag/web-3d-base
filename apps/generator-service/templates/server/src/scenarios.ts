import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  applyCommand,
  collectRuntimes,
  emptyScene,
  createLogChannel,
  ScenarioHttpError,
  type RuntimePerson,
  type ScenarioDataStore,
  type ScenarioRuntime,
  type ScenarioSceneAccess,
} from '@app/core';
import type { FastifyPluginAsync } from 'fastify';

/**
 * Finds scenario runtimes (scenarios/<name>/runtime/index.ts). Deleting a scenario folder simply means it is
 * not found. End-to-end tests (SCENARIO_RUNTIMES=e2e) load the test-only ones from e2e/fixtures instead.
 */
export async function loadScenarioRuntimes(repoRoot: string, source = process.env.SCENARIO_RUNTIMES ?? 'scenarios'): Promise<ScenarioRuntime[]> {
  const base = source === 'e2e' ? path.join(repoRoot, 'e2e', 'fixtures') : path.join(repoRoot, 'scenarios');
  if (source === 'none' || !existsSync(base)) return [];
  const modules: Record<string, unknown> = {};
  for (const name of await readdir(base)) {
    const file = ['runtime/index.ts', 'runtime/index.js'].map((f) => path.join(base, name, f)).find((f) => existsSync(f));
    if (!file) continue;
    try {
      modules[name] = await import(pathToFileURL(file).href);
    } catch (err) {
      console.error(`Scenario runtime ${name} failed to load:`, err);
    }
  }
  return collectRuntimes(modules);
}

/** Scenario records stored as one JSON file per scenario in the data folder. */
export function jsonScenarioData(dataDir: string, scenarioId: string): ScenarioDataStore {
  const file = path.join(dataDir, 'scenarios', `${scenarioId}.json`);
  type Shape = Record<string, Record<string, unknown>>;
  let cache: Shape | null = null;
  let writing = Promise.resolve();
  const load = async (): Promise<Shape> => {
    if (cache) return cache;
    try {
      cache = JSON.parse(await readFile(file, 'utf8')) as Shape;
    } catch {
      cache = {};
    }
    return cache;
  };
  const save = (data: Shape) => {
    writing = writing.then(async () => {
      await mkdir(path.dirname(file), { recursive: true });
      const tmp = `${file}.${process.pid}.tmp`;
      await writeFile(tmp, JSON.stringify(data, null, 2));
      await rename(tmp, file);
    });
    return writing;
  };
  return {
    async list<T>(collection: string) {
      return Object.values((await load())[collection] ?? {}) as T[];
    },
    async get<T>(collection: string, id: string) {
      return ((await load())[collection]?.[id] ?? null) as T | null;
    },
    async put<T>(collection: string, id: string, value: T) {
      const data = await load();
      (data[collection] ??= {})[id] = value;
      await save(data);
    },
    async remove(collection: string, id: string) {
      const data = await load();
      delete data[collection]?.[id];
      await save(data);
    },
  };
}

export type ScenarioDataFactory = (scenarioId: string) => ScenarioDataStore;

/** Serves every runtime's practice APIs at /api/scenarios/<id>/<path>. */
export function scenarioRoutes(runtimes: ScenarioRuntime[], data: ScenarioDataFactory): FastifyPluginAsync {
  return async (app) => {
    app.get('/api/scenarios', async () => ({ runtimes: runtimes.map((r) => ({ id: r.id, routes: (r.routes ?? []).map((x) => `${x.method} ${x.path}`) })) }));
    for (const runtime of runtimes) {
      const store = data(runtime.id);
      for (const route of runtime.routes ?? []) {
        const url = `/api/scenarios/${runtime.id}/${route.path.replace(/^\//, '')}`;
        app.route({
          method: route.method,
          url,
          handler: async (req, reply) => {
            const user = (req as { user?: { id: string; name: string; role?: string } }).user;
            try {
              const result = await route.handler(
                {
                  params: (req.params ?? {}) as Record<string, string>,
                  query: (req.query ?? {}) as Record<string, string>,
                  body: req.body,
                  user: user ? { id: user.id, name: user.name, role: user.role ?? '' } : null,
                },
                { data: store, where: 'server' },
              );
              return result ?? { ok: true };
            } catch (err) {
              if (err instanceof ScenarioHttpError) return reply.code(err.status).send({ error: err.message });
              throw err;
            }
          },
        });
      }
    }
  };
}

/** What the runner needs from the live hub (kept small so tests can stub it). */
export interface RuntimeHub {
  open(sceneId: string): Promise<{
    get: ScenarioSceneAccess['get'];
    apply: (command: Parameters<ScenarioSceneAccess['apply']>[0], by?: string) => string | null;
    users: () => { id: string; name: string; canEdit: boolean }[];
  }>;
}

/** A scene kept only in this process: for 'api' runtimes on a server without live sync. */
function privateRoom(): Awaited<ReturnType<RuntimeHub['open']>> {
  let scene = emptyScene();
  return {
    get: () => scene,
    apply: (command) => {
      try {
        scene = applyCommand(scene, command);
        return null;
      } catch (err) {
        return err instanceof Error ? err.message : String(err);
      }
    },
    users: () => [],
  };
}

/**
 * Starts runtime simulations on the server. With live sync (`hub`), each runs in its own scene (scene id =
 * scenario id) and changes go through the hub to every browser. Without it, only runtimes that start with
 * their routes (`startWith: 'api'`) run here — the browser owns the scene. Returns a function that stops them.
 */
export async function startScenarioRuntimes(
  runtimes: ScenarioRuntime[],
  { hub, data, log }: { hub: RuntimeHub | null; data: ScenarioDataFactory; log: (msg: string) => void },
): Promise<() => void> {
  const stops: (() => void)[] = [];
  for (const runtime of runtimes) {
    if (!runtime.start) continue;
    if (!hub && runtime.startWith !== 'api') continue;
    const room = hub ? await hub.open(runtime.id) : privateRoom();
    const scene: ScenarioSceneAccess = { shared: !!hub, get: room.get, apply: (command) => room.apply(command, `scenario:${runtime.id}`) };
    const channel = createLogChannel(runtime.id, scene);
    const people = (): RuntimePerson[] => {
      const byUser = new Map<string, RuntimePerson>();
      for (const u of room.users()) {
        const userId = u.id.split('#')[0] ?? u.id;
        const prev = byUser.get(userId);
        byUser.set(userId, { userId, name: u.name, canEdit: (prev?.canEdit ?? false) || u.canEdit });
      }
      return [...byUser.values()];
    };
    try {
      const stop = runtime.start({ scenarioId: runtime.id, sceneId: runtime.id, scene, people, log: channel.log, data: data(runtime.id), where: 'server' });
      stops.push(() => {
        channel.dispose();
        if (typeof stop === 'function') stop();
      });
      log(`Scenario runtime started: ${runtime.id}`);
    } catch (err) {
      log(`Scenario runtime ${runtime.id} failed to start: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  return () => {
    for (const stop of stops.reverse()) stop();
  };
}
