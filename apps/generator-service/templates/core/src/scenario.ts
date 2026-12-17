import type { AppApi } from './api';

/** Shell regions a scenario can put panels into. Layouts map these onto their own areas. */
export type PanelRegion = 'side' | 'inspector' | 'bottom' | 'toolbar';

export interface ScenarioPanel<TComponent> {
  id: string;
  title: string;
  region: PanelRegion;
  component: TComponent;
}

export interface ScenarioContext {
  api: AppApi;
}

/**
 * A scenario is an optional, self-contained module (e.g. scenarios/rts-silicon) that adds
 * entities, panels and viewport content. The app discovers scenarios automatically, so deleting
 * a scenario folder never requires code changes elsewhere.
 *
 * TComponent is the UI component type (React components in apps/web); core stays UI-agnostic.
 */
export interface ScenarioDefinition<TComponent = unknown> {
  id: string;
  name: string;
  description?: string;
  /** Called once when the app starts. Return a function to undo everything on teardown. */
  setup?: (ctx: ScenarioContext) => void | (() => void);
  panels?: ScenarioPanel<TComponent>[];
  /** Rendered inside the 3D viewport (engine-specific, e.g. React Three Fiber elements). */
  viewport?: TComponent;
  /** How this scenario wants the 3D viewport set up. */
  viewportOptions?: ScenarioViewportOptions;
  /**
   * true = a full application of its own (like RTS-SILICON): it gets its own scene (scene id = scenario id),
   * starts empty instead of with the sample model, and is chosen from the Scenario menu, one at a time.
   * false/omitted = an add-on that is always active alongside the main scene.
   */
  ownsScene?: boolean;
}

export interface ScenarioViewportOptions {
  /** 'custom' = the scenario draws its own sky, lights and ground; the default ones are hidden. */
  environment?: 'default' | 'custom';
  /** Bends the ground away from the camera's focus, like a small planet (0 = flat; ~0.001 is subtle). */
  curvature?: number;
  /** Camera navigation the scenario works best with ('none' = the scenario brings its own). */
  controls?: 'orbit' | 'map' | 'none';
  /** Camera clipping planes, for worlds much larger or smaller than the default (0.1–1000). */
  clip?: { near: number; far: number };
  /** Logarithmic depth buffer for very large near/far ranges (e.g. a continent-wide map). */
  logDepth?: boolean;
  /** Where the camera starts looking, and from how far (camera offset from that point). */
  camera?: { target: [number, number, number]; offset: [number, number, number] };
}

/** Combines the viewport options of all registered scenarios (later scenarios win on conflicts). */
export function mergeViewportOptions(defs: readonly ScenarioDefinition<unknown>[]): ScenarioViewportOptions {
  return defs.reduce<ScenarioViewportOptions>((acc, d) => ({ ...acc, ...d.viewportOptions }), {});
}

export class ScenarioRegistry<TComponent = unknown> {
  private readonly scenarios = new Map<string, ScenarioDefinition<TComponent>>();

  register(def: ScenarioDefinition<TComponent>): void {
    if (!/^[a-z][a-z0-9-]*$/.test(def.id)) throw new Error(`Scenario id "${def.id}" must be lowercase letters, digits and dashes.`);
    if (this.scenarios.has(def.id)) throw new Error(`Scenario "${def.id}" is registered twice.`);
    const panelIds = new Set<string>();
    for (const p of def.panels ?? []) {
      if (panelIds.has(p.id)) throw new Error(`Scenario "${def.id}" has two panels with id "${p.id}".`);
      panelIds.add(p.id);
    }
    this.scenarios.set(def.id, def);
  }

  list(): ScenarioDefinition<TComponent>[] {
    return [...this.scenarios.values()];
  }

  /**
   * A registry with only what should run now: every add-on scenario plus the chosen scene-owning scenario
   * (if any). Scene-owning scenarios that were not chosen are left out.
   */
  active(activeId: string | null): ScenarioRegistry<TComponent> {
    const next = new ScenarioRegistry<TComponent>();
    for (const s of this.list()) if (!s.ownsScene || s.id === activeId) next.register(s);
    return next;
  }

  /** Scenarios that can be picked from the Scenario menu. */
  choices(): ScenarioDefinition<TComponent>[] {
    return this.list().filter((s) => s.ownsScene);
  }

  get(id: string): ScenarioDefinition<TComponent> | undefined {
    return this.scenarios.get(id);
  }

  panels(region: PanelRegion): (ScenarioPanel<TComponent> & { scenarioId: string })[] {
    return this.list().flatMap((s) => (s.panels ?? []).filter((p) => p.region === region).map((p) => ({ ...p, scenarioId: s.id })));
  }

  /** Runs every scenario's setup. A failing scenario is reported and skipped; the app keeps running. */
  setupAll(ctx: ScenarioContext, onError: (id: string, err: unknown) => void = () => {}): () => void {
    const teardowns: (() => void)[] = [];
    for (const s of this.list()) {
      try {
        const teardown = s.setup?.(ctx);
        if (typeof teardown === 'function') teardowns.push(teardown);
      } catch (err) {
        onError(s.id, err);
      }
    }
    return () => {
      for (const t of teardowns.reverse()) {
        try {
          t();
        } catch {
          // ignore teardown failures
        }
      }
    };
  }
}

/** Picks scenario definitions out of modules found by import.meta.glob (default or named `scenario` export). */
export function collectScenarios<TComponent>(modules: Record<string, unknown>): ScenarioDefinition<TComponent>[] {
  const found: ScenarioDefinition<TComponent>[] = [];
  for (const mod of Object.values(modules)) {
    const m = mod as { default?: unknown; scenario?: unknown };
    const def = (m.scenario ?? m.default) as ScenarioDefinition<TComponent> | undefined;
    if (def && typeof def === 'object' && typeof def.id === 'string' && typeof def.name === 'string') found.push(def);
  }
  return found;
}
