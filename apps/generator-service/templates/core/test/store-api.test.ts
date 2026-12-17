import { describe, expect, it, vi } from 'vitest';
import { createAppApi } from '../src/api';
import { EventBus } from '../src/events';
import { SceneStore } from '../src/store';

describe('EventBus', () => {
  it('delivers payloads and unsubscribes', () => {
    const bus = new EventBus<{ ping: number }>();
    const fn = vi.fn();
    const off = bus.on('ping', fn);
    bus.emit('ping', 1);
    off();
    bus.emit('ping', 2);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenCalledWith(1);
    expect(bus.listenerCount('ping')).toBe(0);
  });

  it('keeps calling other listeners when one throws', () => {
    const bus = new EventBus<{ ping: number }>();
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const ok = vi.fn();
    bus.on('ping', () => {
      throw new Error('boom');
    });
    bus.on('ping', ok);
    bus.emit('ping', 1);
    expect(ok).toHaveBeenCalled();
    expect(spy).toHaveBeenCalled();
  });
});

describe('SceneStore + AppApi', () => {
  const setup = () => {
    const store = new SceneStore();
    return { store, api: createAppApi(store) };
  };

  it('adds entities with defaults and notifies subscribers', () => {
    const { store, api } = setup();
    const listener = vi.fn();
    store.subscribe(listener);
    const id = api.scene.add({ name: 'Truck', asset: '/models/truck.glb', position: [1, 0, 2] });
    expect(api.scene.get(id)).toMatchObject({ name: 'Truck', kind: 'model', transform: { position: [1, 0, 2], scale: [1, 1, 1] } });
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('emits scene:changed with the command and source', () => {
    const { store, api } = setup();
    const changed = vi.fn();
    store.events.on('scene:changed', changed);
    const id = api.scene.add({ name: 'A' });
    store.dispatch({ type: 'entity/rename', id, name: 'B' }, { source: 'remote' });
    expect(changed).toHaveBeenLastCalledWith(expect.objectContaining({ source: 'remote', command: { type: 'entity/rename', id, name: 'B' } }));
  });

  it('rejects invalid commands without changing state', () => {
    const { store, api } = setup();
    const rejected = vi.fn();
    store.events.on('scene:rejected', rejected);
    expect(api.scene.move('missing', [0, 0, 0])).toBe(false);
    expect(rejected).toHaveBeenCalledWith(expect.objectContaining({ error: 'Entity missing does not exist.' }));
    expect(() => api.scene.add({ id: 'dup', name: 'x' }) && api.scene.add({ id: 'dup', name: 'y' })).toThrow();
  });

  it('undoes and redoes', () => {
    const { api } = setup();
    const id = api.scene.add({ name: 'A' });
    api.scene.move(id, [5, 0, 0]);
    expect(api.history.undo()).toBe(true);
    expect(api.scene.get(id)?.transform.position).toEqual([0, 0, 0]);
    expect(api.history.redo()).toBe(true);
    expect(api.scene.get(id)?.transform.position).toEqual([5, 0, 0]);
    expect(api.history.redo()).toBe(false);
  });

  it('clears redo after a new change and skips history when record is false', () => {
    const { api } = setup();
    const id = api.scene.add({ name: 'A' });
    api.scene.setTransform(id, { position: [1, 1, 1] }, { record: false });
    api.history.undo(); // undoes the add
    expect(api.scene.list()).toHaveLength(0);
    api.history.redo();
    api.scene.rename(id, 'B');
    expect(api.history.canRedo()).toBe(false);
  });

  it('limits history length', () => {
    const store = new SceneStore({ historyLimit: 2 });
    const api = createAppApi(store);
    const id = api.scene.add({ name: 'A' });
    api.scene.move(id, [1, 0, 0]);
    api.scene.move(id, [2, 0, 0]);
    expect(api.history.undo()).toBe(true);
    expect(api.history.undo()).toBe(true);
    expect(api.history.undo()).toBe(false);
  });

  it('selects only existing entities and clears selection when the entity is removed', () => {
    const { store, api } = setup();
    const sel = vi.fn();
    store.events.on('selection:changed', sel);
    api.selection.set('nope');
    expect(api.selection.get()).toBeNull();
    const id = api.scene.add({ name: 'A' });
    api.selection.set(id);
    expect(api.selection.get()).toBe(id);
    api.scene.remove(id);
    expect(api.selection.get()).toBeNull();
    expect(sel).toHaveBeenLastCalledWith({ id: null });
  });

  it('toggles the FPS overlay setting without adding undo history', () => {
    const { api } = setup();
    api.settings.setShowFps(false);
    expect(api.settings.get().showFps).toBe(false);
    expect(api.history.canUndo()).toBe(false);
  });

  it('writes log events', () => {
    const { store, api } = setup();
    const log = vi.fn();
    store.events.on('log', log);
    api.log('hello', 'test');
    expect(log).toHaveBeenCalledWith({ level: 'info', message: 'hello', source: 'test' });
  });

  it('keeps a bounded log history for late subscribers', () => {
    const { store, api } = setup();
    for (let i = 0; i < 250; i++) api.log(`m${i}`);
    const history = store.getLogHistory();
    expect(history).toHaveLength(200);
    expect(history[0]?.message).toBe('m50');
    expect(history.at(-1)).toMatchObject({ level: 'info', message: 'm249' });
  });
});
