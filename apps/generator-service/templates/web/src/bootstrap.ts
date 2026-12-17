import { createAppApi, SceneStore, type AppApi, type ScenarioRuntime } from '@app/core';
import { AssetClient, createRepository, loadInto, startAutosave, type SaveStatus, type SceneRepository } from '@app/storage';
import { appConfig } from './app.config';
import { createLive } from './live';
import type { LiveConnection, LiveUser } from './live-types';
import { discoverScenarios } from './scenarios/discover';
import { chooseActiveScenario, startScenarioRuntimes } from './scenarios/runtime';
import type { WebScenarioRegistry } from './scenarios/types';
import type { Session } from './session-types';

export interface AppContext {
  api: AppApi;
  repo: SceneRepository;
  /** Scenarios running now: add-ons plus the scene-owning scenario that is open (if any). */
  registry: WebScenarioRegistry;
  /** Scene-owning scenarios that can be opened from the Scenario menu, and the one that is open. */
  scenarios: { choices: { id: string; name: string; description?: string }[]; activeId: string | null };
  session: Session;
  /** Multi-user connection, or null when this app has no live sync. */
  live: LiveConnection | null;
  assets: AssetClient;
  /** Subscribe to save-status changes (for the status bar). */
  saveStatus: { get: () => SaveStatus; subscribe: (l: () => void) => () => void };
  dispose: () => void;
}

declare global {
  interface Window {
    /** The application API, for the browser console and end-to-end tests. */
    app?: AppApi;
  }
}

const noSession: Session = { required: false, user: null, getToken: async () => undefined, fetch: (...args) => fetch(...args) };

export interface BootstrapOptions {
  repo?: SceneRepository;
  registry?: WebScenarioRegistry;
  session?: Session;
  /** Scenario runtimes to use instead of the ones found in scenarios/ (tests). */
  runtimes?: ScenarioRuntime[];
  /** Override the live connection (tests); defaults to src/live.ts for this stack. */
  live?: LiveConnection | null;
}

/**
 * Wires the app together: store + API, sign-in session, storage (load saved scene or seed the sample),
 * live sync or autosave, and scenarios. Everything UI-independent lives here so it can be tested.
 */
export async function bootstrap(options: BootstrapOptions = {}): Promise<AppContext> {
  const store = new SceneStore();
  const api = createAppApi(store);
  const session = options.session ?? noSession;

  // A scene-owning scenario (e.g. RTS-SILICON) gets its own scene; otherwise the main scene opens.
  const allScenarios = options.registry ?? discoverScenarios();
  const choices = allScenarios.choices().map((s) => ({ id: s.id, name: s.name, ...(s.description ? { description: s.description } : {}) }));
  const activeId = chooseActiveScenario(choices.map((c) => c.id));
  const registry = allScenarios.active(activeId);
  const sceneId = activeId ?? appConfig.sceneId;

  const created = options.repo ? { repo: options.repo } : createRepository(appConfig.storage, { fetchImpl: session.fetch });
  const repo = created.repo;
  if ('warning' in created && created.warning) store.log('warn', created.warning, 'storage');

  let status: SaveStatus = 'idle';
  const statusListeners = new Set<() => void>();
  const setStatus = (s: SaveStatus) => {
    if (s === status) return;
    status = s;
    for (const l of [...statusListeners]) l();
  };

  // Viewers can look but not change anything (the server enforces this too).
  if (session.user?.role === 'viewer') store.setReadOnly(true);

  const live = options.live !== undefined ? options.live : createLive(api, session, sceneId);
  let stopSaving = () => {};

  if (live) {
    // Multi-user: the server holds the scene and saves it; edits go over the live connection.
    let hadScene = false;
    try {
      hadScene = await live.start();
      store.log('info', 'Connected for live updates.', 'live');
    } catch (err) {
      store.log('error', `Live updates unavailable: ${err instanceof Error ? err.message : String(err)}`, 'live');
    }
    if (!hadScene && !activeId && api.permissions.canEdit()) seedSampleScene(api, 'local');
    // Share who is online with the rest of the app (scenarios use it, e.g. for teams).
    const toPerson = (u: LiveUser) => ({ id: u.id, userId: u.id.split('#')[0] ?? u.id, name: u.name, color: u.color, role: u.role, canEdit: u.canEdit });
    api.people.setProvider({
      you: () => {
        const you = live.getYou();
        return you ? toPerson(you) : null;
      },
      list: () => live.getUsers().map(toPerson),
      subscribe: live.subscribe,
    });
    const update = () => setStatus(live.getStatus() !== 'live' ? 'error' : live.pendingCount() > 0 ? 'saving' : 'saved');
    stopSaving = live.subscribe(update);
    update();
  } else {
    const loaded = await loadInto(store, repo, sceneId).catch((err) => {
      store.log('error', `Could not load the saved scene: ${String(err)}`, 'storage');
      return false;
    });
    if (loaded) store.log('info', `Loaded saved scene from ${repo.label}.`, 'storage');
    else if (!activeId) seedSampleScene(api);
    const autosave = startAutosave(store, repo, { sceneId, onStatus: setStatus });
    stopSaving = autosave.stop;
  }

  // Scenario runtimes: practice APIs and simulations, wherever this stack runs them.
  const stopRuntimes = await startScenarioRuntimes(api, session, { activeId, sceneId, ...(options.runtimes ? { runtimes: options.runtimes } : {}) });
  const teardownScenarios = registry.setupAll({ api }, (id, err) => store.log('error', `Scenario "${id}" failed to start: ${String(err)}`, 'scenarios'));
  for (const s of registry.list()) store.log('info', `Scenario loaded: ${s.name}`, 'scenarios');

  window.app = api;

  return {
    api,
    repo,
    registry,
    scenarios: { choices, activeId },
    session,
    live,
    assets: new AssetClient('/api', session.fetch),
    saveStatus: {
      get: () => status,
      subscribe: (l) => {
        statusListeners.add(l);
        return () => {
          statusListeners.delete(l);
        };
      },
    },
    dispose() {
      stopSaving();
      live?.stop();
      teardownScenarios();
      stopRuntimes();
      if (window.app === api) delete window.app;
    },
  };
}

/**
 * First-run content so the viewport is never empty. With 'load' the change is not saved or undoable;
 * with 'local' (multi-user) it is sent to the server like any edit so everyone gets it.
 */
export function seedSampleScene(api: AppApi, source: 'load' | 'local' = 'load') {
  api.store.dispatch(
    {
      type: 'entity/add',
      entity: {
        id: 'sample',
        name: appConfig.is3d ? 'Sample truck' : 'Sample item',
        kind: appConfig.is3d ? 'model' : 'item',
        ...(appConfig.is3d ? { asset: appConfig.sampleModel } : {}),
        transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
        meta: { animate: false },
      },
    },
    { source, record: false },
  );
}
