/** What the map shows: 2D (flat, top-down, symbols) or 3D (tilted, terrain, models), and which base map. */
export interface MapViewState {
  mode: '2d' | '3d';
  basemap: 'street' | 'satellite' | 'outline';
  /** Real elevation in 3D mode. */
  terrain: boolean;
}

export interface MapStateStore {
  get(): MapViewState;
  set(patch: Partial<MapViewState>): void;
  subscribe(listener: () => void): () => void;
}

/** A small store for the map's view settings, remembered in this browser under `storageKey`. */
export function createMapState(storageKey: string, initial: MapViewState): MapStateStore {
  let state = initial;
  try {
    const saved = JSON.parse(globalThis.localStorage?.getItem(storageKey) ?? 'null') as Partial<MapViewState> | null;
    if (saved) state = { ...initial, ...saved };
  } catch {
    // storage unavailable or corrupt
  }
  const listeners = new Set<() => void>();
  return {
    get: () => state,
    set(patch) {
      state = { ...state, ...patch };
      try {
        globalThis.localStorage?.setItem(storageKey, JSON.stringify(state));
      } catch {
        // storage unavailable
      }
      for (const l of [...listeners]) l();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
