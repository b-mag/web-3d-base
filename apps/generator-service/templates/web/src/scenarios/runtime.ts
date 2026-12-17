import {
  collectRuntimes,
  matchRoute,
  runtimeLogId,
  ScenarioHttpError,
  type AppApi,
  type RuntimeLogLine,
  type ScenarioDataStore,
  type ScenarioRuntime,
} from '@app/core';
import { appConfig } from '../app.config';
import type { Session } from '../session-types';

/**
 * Scenario runtimes (scenarios/<name>/runtime) in the browser:
 *  - scenario API calls go to apps/server when the project has one, otherwise to the runtime right here;
 *  - simulations start here unless the server runs them (multi-user live sync);
 *  - activity-log lines from a server-side simulation are copied into this browser's activity log.
 */
export async function startScenarioRuntimes(
  api: AppApi,
  session: Session,
  { activeId, sceneId, runtimes: given }: { activeId: string | null; sceneId: string; runtimes?: ScenarioRuntime[] },
): Promise<() => void> {
  const needLocal = !appConfig.server || !appConfig.realtime;
  /** Does this browser run the runtime's simulation? (Mirror of the rules in packages/core/src/runtime.ts.) */
  const startsHere = (r: ScenarioRuntime) => ((r.startWith ?? 'scene') === 'scene' ? !appConfig.realtime : !appConfig.server);
  const runtimes = given ?? (needLocal ? await loadRuntimes() : []);
  const stops: (() => void)[] = [];

  // 1. Where API calls go.
  if (appConfig.server) {
    api.scenarioApi.setTransport(async (id, method, path, body) => {
      const res = await session.fetch(`/api/scenarios/${id}/${path.replace(/^\//, '')}`, {
        method,
        ...(body !== undefined ? { body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } } : {}),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error ?? `${method} ${path} failed (${res.status}).`);
      return data;
    });
  } else {
    api.scenarioApi.setTransport(async (id, method, path, body) => {
      const runtime = runtimes.find((r) => r.id === id);
      const [pathname, search = ''] = path.replace(/^\//, '').split('?');
      for (const route of runtime?.routes ?? []) {
        if (route.method !== method) continue;
        const params = matchRoute(route.path, pathname!);
        if (!params) continue;
        try {
          const you = api.people.you();
          const result = await route.handler(
            { params, query: Object.fromEntries(new URLSearchParams(search)), body: body === undefined ? undefined : structuredClone(body), user: you ? { id: you.userId, name: you.name, role: you.role } : null },
            { data: browserData(id), where: 'browser' },
          );
          return structuredClone(result ?? { ok: true });
        } catch (err) {
          if (err instanceof ScenarioHttpError) throw new Error(err.message);
          throw err;
        }
      }
      throw new Error(`${method} ${path}: no such scenario API.`);
    });
  }

  // 2. Simulations that belong in this browser (see startsHere).
  if (activeId) {
    const runtime = runtimes.find((r) => r.id === activeId);
    if (runtime?.start && startsHere(runtime)) {
      try {
        const stop = runtime.start({
          scenarioId: runtime.id,
          sceneId,
          where: 'browser',
          data: browserData(runtime.id),
          scene: {
            shared: true,
            get: () => api.store.getScene(),
            apply: (command) => {
              try {
                return api.store.dispatch(command, { source: 'local', record: false }) ? null : 'Not applied.';
              } catch (err) {
                return err instanceof Error ? err.message : String(err);
              }
            },
          },
          people: () => api.people.list().map((p) => ({ userId: p.userId, name: p.name, canEdit: p.canEdit })),
          log: (text, level = 'info') => api.store.log(level, text, runtime.id),
        });
        if (typeof stop === 'function') stops.push(stop);
      } catch (err) {
        api.store.log('error', `Scenario runtime ${runtime.id} failed to start: ${String(err)}`, 'scenarios');
      }
    }
  }

  // 3. Log lines a server-side simulation publishes in the hidden log:<scenario> entity.
  if (appConfig.realtime && activeId) {
    const id = runtimeLogId(activeId);
    const lines = () => (api.store.getScene().entities[id]?.meta.lines ?? []) as RuntimeLogLine[];
    let seen = lines().at(-1)?.n ?? 0; // don't replay old lines on load
    const off = api.store.events.on('scene:changed', () => {
      for (const line of lines()) {
        if (line.n <= seen) continue;
        seen = line.n;
        api.store.log(line.level, line.text, activeId);
      }
      // The runtime restarted (its counter went back): follow it.
      const last = lines().at(-1)?.n ?? 0;
      if (last < seen) seen = last;
    });
    stops.push(off);
  }

  return () => {
    for (const stop of stops.reverse()) stop();
  };
}

async function loadRuntimes(): Promise<ScenarioRuntime[]> {
  // Loaded only when needed, so stacks where the server runs everything don't download runtime code.
  const loaders =
    import.meta.env.VITE_TEST_SCENARIOS === 'true'
      ? import.meta.glob('../../../../e2e/fixtures/*/runtime/index.ts')
      : import.meta.glob('../../../../scenarios/*/runtime/index.ts');
  const modules: Record<string, unknown> = {};
  await Promise.all(
    Object.entries(loaders).map(async ([path, load]) => {
      try {
        modules[path] = await load();
      } catch (err) {
        console.error(`Scenario runtime ${path} failed to load`, err);
      }
    }),
  );
  return collectRuntimes(modules);
}

/** Scenario records in this browser's localStorage (frontend-only stacks). */
export function browserData(scenarioId: string): ScenarioDataStore {
  const key = `${appConfig.name}:scenario-data:${scenarioId}`;
  type Shape = Record<string, Record<string, unknown>>;
  const read = (): Shape => {
    try {
      return JSON.parse(localStorage.getItem(key) ?? '{}') as Shape;
    } catch {
      return {};
    }
  };
  const write = (data: Shape) => localStorage.setItem(key, JSON.stringify(data));
  return {
    list: async <T>(collection: string) => Object.values(read()[collection] ?? {}) as T[],
    get: async <T>(collection: string, id: string) => (read()[collection]?.[id] ?? null) as T | null,
    put: async <T>(collection: string, id: string, value: T) => {
      const data = read();
      (data[collection] ??= {})[id] = value;
      write(data);
    },
    remove: async (collection: string, id: string) => {
      const data = read();
      delete data[collection]?.[id];
      write(data);
    },
  };
}

/** Which scene-owning scenario is open: ?scenario=<id> in the address, else the last one used. */
export function chooseActiveScenario(choices: string[]): string | null {
  const key = `${appConfig.name}:scenario`;
  const fromUrl = new URLSearchParams(window.location.search).get('scenario');
  let stored: string | null = null;
  try {
    stored = localStorage.getItem(key);
  } catch {
    // storage unavailable
  }
  const wanted = fromUrl !== null ? fromUrl : stored;
  return wanted && choices.includes(wanted) ? wanted : null;
}

/** Opens another scenario (or the main scene with null): remembered, then the app reloads into it. */
export function switchScenario(id: string | null) {
  try {
    if (id) localStorage.setItem(`${appConfig.name}:scenario`, id);
    else localStorage.removeItem(`${appConfig.name}:scenario`);
  } catch {
    // storage unavailable
  }
  const url = new URL(window.location.href);
  if (id) url.searchParams.set('scenario', id);
  else url.searchParams.delete('scenario');
  window.location.assign(url.toString());
}
