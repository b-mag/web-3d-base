import { describe, expect, it, vi } from 'vitest';
import { createAppApi, type PeopleProvider, type Person } from '../src/api';
import { mergeViewportOptions } from '../src/scenario';
import { isHidden } from '../src/scene';
import { SceneStore } from '../src/store';

describe('people', () => {
  it('defaults to a single local person who can edit', () => {
    const api = createAppApi(new SceneStore());
    expect(api.people.list()).toHaveLength(1);
    expect(api.people.you()).toMatchObject({ id: 'local', userId: 'local', canEdit: true });
  });

  it('switches to a live provider and forwards its changes', () => {
    const api = createAppApi(new SceneStore());
    let people: Person[] = [];
    const listeners = new Set<() => void>();
    const provider: PeopleProvider = {
      you: () => people[0] ?? null,
      list: () => people,
      subscribe: (l) => {
        listeners.add(l);
        return () => listeners.delete(l);
      },
    };
    const fn = vi.fn();
    api.people.subscribe(fn);
    api.people.setProvider(provider);
    expect(fn).toHaveBeenCalledTimes(1);
    people = [{ id: 'a#1', userId: 'a', name: 'A', color: '#fff', role: 'operator', canEdit: true }];
    for (const l of listeners) l();
    expect(fn).toHaveBeenCalledTimes(2);
    expect(api.people.you()?.userId).toBe('a');
  });
});

describe('hidden entities', () => {
  it('recognizes data-only entities', () => {
    const api = createAppApi(new SceneStore());
    const shown = api.scene.add({ name: 'Shown' });
    const hidden = api.scene.add({ name: 'State', meta: { hidden: true } });
    expect(isHidden(api.scene.get(shown))).toBe(false);
    expect(isHidden(api.scene.get(hidden))).toBe(true);
    expect(isHidden(undefined)).toBe(false);
  });
});

describe('mergeViewportOptions', () => {
  it('combines scenario viewport options, later ones winning', () => {
    expect(mergeViewportOptions([])).toEqual({});
    expect(
      mergeViewportOptions([
        { id: 'a', name: 'A', viewportOptions: { environment: 'custom', curvature: 0.001 } },
        { id: 'b', name: 'B' },
        { id: 'c', name: 'C', viewportOptions: { curvature: 0.002, controls: 'map' } },
      ]),
    ).toEqual({ environment: 'custom', curvature: 0.002, controls: 'map' });
  });
});
