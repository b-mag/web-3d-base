import { createId, IDENTITY_TRANSFORM, type SceneEntity, type Transform, type Vec3 } from './scene';
import type { SceneStore } from './store';

/** Someone using the app. In single-user apps there is exactly one: "local". */
export interface Person {
  /** Unique per connection. */
  id: string;
  /** Stable per account (the same for one user's two tabs). */
  userId: string;
  name: string;
  color: string;
  role: string;
  canEdit: boolean;
}

export interface PeopleProvider {
  you(): Person | null;
  list(): Person[];
  subscribe(listener: () => void): () => void;
}

const LOCAL_PERSON: Person = { id: 'local', userId: 'local', name: 'You', color: '#2f5bea', role: 'local', canEdit: true };

/** Single-user default: just you. Multi-user apps replace it with the live connection's presence. */
export const singleUserPeople = (): PeopleProvider => ({
  you: () => LOCAL_PERSON,
  list: () => [LOCAL_PERSON],
  subscribe: () => () => {},
});

export interface AddEntityInput {
  name: string;
  kind?: string;
  asset?: string;
  position?: Vec3;
  rotation?: Vec3;
  scale?: Vec3;
  meta?: Record<string, unknown>;
  id?: string;
}

/** How scenario API calls reach their runtime (set by the app at start-up). */
export type ScenarioTransport = (scenarioId: string, method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown) => Promise<unknown>;

/**
 * The application API: the one place UI, scenarios, tests and the browser console use to
 * read and change the scene. In development it is available as `window.app`.
 */
export function createAppApi(store: SceneStore) {
  let people: PeopleProvider = singleUserPeople();
  let transport: ScenarioTransport = async () => {
    throw new Error('Scenario APIs are not available yet.');
  };
  const peopleListeners = new Set<() => void>();
  let unsubscribePeople = people.subscribe(() => notifyPeople());
  const notifyPeople = () => {
    for (const l of [...peopleListeners]) l();
  };

  const api = {
    store,
    scene: {
      list: (): SceneEntity[] => Object.values(store.getScene().entities),
      get: (id: string): SceneEntity | undefined => store.getScene().entities[id],
      add(input: AddEntityInput): string {
        const id = input.id ?? createId();
        const transform: Transform = {
          position: input.position ?? IDENTITY_TRANSFORM.position,
          rotation: input.rotation ?? IDENTITY_TRANSFORM.rotation,
          scale: input.scale ?? IDENTITY_TRANSFORM.scale,
        };
        const entity: SceneEntity = {
          id,
          name: input.name,
          kind: input.kind ?? 'model',
          ...(input.asset ? { asset: input.asset } : {}),
          transform,
          meta: input.meta ?? {},
        };
        if (!store.dispatch({ type: 'entity/add', entity })) throw new Error(`Could not add entity ${id}.`);
        return id;
      },
      remove: (id: string) => store.dispatch({ type: 'entity/remove', id }),
      rename: (id: string, name: string) => store.dispatch({ type: 'entity/rename', id, name }),
      move: (id: string, position: Vec3) => store.dispatch({ type: 'entity/transform', id, transform: { position } }),
      rotate: (id: string, rotation: Vec3) => store.dispatch({ type: 'entity/transform', id, transform: { rotation } }),
      scale: (id: string, scale: Vec3) => store.dispatch({ type: 'entity/transform', id, transform: { scale } }),
      setTransform: (id: string, transform: Partial<Transform>, options?: { record?: boolean }) =>
        store.dispatch({ type: 'entity/transform', id, transform }, options),
      setMeta: (id: string, meta: Record<string, unknown>) => store.dispatch({ type: 'entity/meta', id, meta }),
    },
    selection: {
      get: () => store.getSelection(),
      set: (id: string | null) => store.select(id),
    },
    settings: {
      get: () => store.getScene().settings,
      setShowFps: (showFps: boolean) => store.dispatch({ type: 'settings/update', settings: { showFps } }, { record: false }),
    },
    history: {
      undo: () => store.undo(),
      redo: () => store.redo(),
      canUndo: () => store.canUndo(),
      canRedo: () => store.canRedo(),
    },
    permissions: {
      canEdit: () => !store.isReadOnly(),
    },
    /** Who is using the app right now (one local person unless multi-user sync is on). */
    people: {
      you: (): Person | null => people.you(),
      list: (): Person[] => people.list(),
      subscribe(listener: () => void): () => void {
        peopleListeners.add(listener);
        return () => {
          peopleListeners.delete(listener);
        };
      },
      /** Called by the app when it connects for multi-user sync. */
      setProvider(provider: PeopleProvider) {
        unsubscribePeople();
        people = provider;
        unsubscribePeople = provider.subscribe(() => notifyPeople());
        notifyPeople();
      },
    },
    log: (message: string, source?: string) => store.log('info', message, source),
    /**
     * Calls a scenario's practice data API (scenarios/<id>/runtime). The app routes it to apps/server when the
     * project has one, otherwise to the runtime in this browser — scenario UI code doesn't need to know which.
     */
    scenarioApi: {
      call: <T = unknown>(scenarioId: string, method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown): Promise<T> =>
        transport(scenarioId, method, path, body) as Promise<T>,
      get: <T = unknown>(scenarioId: string, path: string): Promise<T> => transport(scenarioId, 'GET', path) as Promise<T>,
      setTransport(next: ScenarioTransport) {
        transport = next;
      },
    },
  };
  return api;
}

export type AppApi = ReturnType<typeof createAppApi>;
