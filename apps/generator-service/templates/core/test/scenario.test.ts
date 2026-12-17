import { describe, expect, it, vi } from 'vitest';
import { createAppApi } from '../src/api';
import { collectScenarios, ScenarioRegistry, type ScenarioDefinition } from '../src/scenario';
import { SceneStore } from '../src/store';

const def = (id: string, extra: Partial<ScenarioDefinition<string>> = {}): ScenarioDefinition<string> => ({ id, name: id, ...extra });

describe('ScenarioRegistry', () => {
  it('registers, lists and gets scenarios', () => {
    const r = new ScenarioRegistry<string>();
    r.register(def('alpha'));
    r.register(def('beta'));
    expect(r.list().map((s) => s.id)).toEqual(['alpha', 'beta']);
    expect(r.get('beta')?.name).toBe('beta');
  });

  it('rejects bad ids, duplicates and duplicate panel ids', () => {
    const r = new ScenarioRegistry<string>();
    expect(() => r.register(def('Bad Id'))).toThrow();
    r.register(def('a'));
    expect(() => r.register(def('a'))).toThrow(/twice/);
    const panel = { id: 'p', title: 'P', region: 'side' as const, component: 'X' };
    expect(() => r.register(def('b', { panels: [panel, panel] }))).toThrow(/two panels/);
  });

  it('returns panels by region with their scenario id', () => {
    const r = new ScenarioRegistry<string>();
    r.register(def('a', { panels: [{ id: 'one', title: 'One', region: 'side', component: 'C1' }, { id: 'two', title: 'Two', region: 'bottom', component: 'C2' }] }));
    expect(r.panels('side')).toEqual([{ id: 'one', title: 'One', region: 'side', component: 'C1', scenarioId: 'a' }]);
    expect(r.panels('toolbar')).toEqual([]);
  });

  it('runs setup, isolates failures, and tears down in reverse order', () => {
    const r = new ScenarioRegistry<string>();
    const order: string[] = [];
    r.register(def('a', { setup: () => () => order.push('a') }));
    r.register(def('broken', { setup: () => { throw new Error('nope'); } }));
    r.register(def('c', { setup: ({ api }) => { api.scene.add({ name: 'from c' }); return () => order.push('c'); } }));
    const onError = vi.fn();
    const store = new SceneStore();
    const teardown = r.setupAll({ api: createAppApi(store) }, onError);
    expect(onError).toHaveBeenCalledWith('broken', expect.any(Error));
    expect(Object.keys(store.getScene().entities)).toHaveLength(1);
    teardown();
    expect(order).toEqual(['c', 'a']);
  });

  it('works with no scenarios at all (scenario folders deleted)', () => {
    const r = new ScenarioRegistry<string>();
    expect(r.list()).toEqual([]);
    expect(() => r.setupAll({ api: createAppApi(new SceneStore()) })()).not.toThrow();
  });
});

describe('collectScenarios', () => {
  it('accepts default or named exports and ignores other modules', () => {
    const found = collectScenarios<string>({
      '/a/index.ts': { default: def('a') },
      '/b/index.ts': { scenario: def('b') },
      '/c/index.ts': { something: 1 },
      '/d/index.ts': { default: { id: 5 } },
    });
    expect(found.map((s) => s.id)).toEqual(['a', 'b']);
  });
});
