import { describe, expect, it, vi } from 'vitest';
import { createAppApi } from '../src/api';
import { applyCommand } from '../src/commands';
import { diffScenes } from '../src/diff';
import { emptyScene } from '../src/scene';
import { SceneStore } from '../src/store';

describe('entity/replace', () => {
  it('replaces an existing entity and refuses unknown ids', () => {
    const store = new SceneStore();
    const api = createAppApi(store);
    const id = api.scene.add({ name: 'A', meta: { a: 1 } });
    const replaced = { ...api.scene.get(id)!, name: 'B', meta: { b: 2 } };
    expect(store.dispatch({ type: 'entity/replace', entity: replaced })).toBe(true);
    expect(api.scene.get(id)).toMatchObject({ name: 'B', meta: { b: 2 } });
    expect(store.dispatch({ type: 'entity/replace', entity: { ...replaced, id: 'nope' } })).toBe(false);
  });
});

describe('diffScenes', () => {
  it('returns no commands for identical scenes', () => {
    expect(diffScenes(emptyScene(), emptyScene())).toEqual([]);
  });

  it('produces add, remove, replace and settings commands that reproduce the target', () => {
    const store = new SceneStore();
    const api = createAppApi(store);
    const keep = api.scene.add({ id: 'keep', name: 'Keep' });
    api.scene.add({ id: 'gone', name: 'Gone' });
    const from = store.getScene();
    api.scene.remove('gone');
    api.scene.move(keep, [5, 0, 0]);
    api.scene.add({ id: 'new', name: 'New' });
    api.settings.setShowFps(false);
    const to = store.getScene();

    const commands = diffScenes(from, to);
    expect(commands.map((c) => c.type).sort()).toEqual(['entity/add', 'entity/remove', 'entity/replace', 'settings/update']);
    expect(commands.reduce(applyCommand, from)).toEqual(to);
  });
});

describe('read-only mode', () => {
  it('rejects local edits, undo and redo but accepts remote updates', () => {
    const store = new SceneStore();
    const api = createAppApi(store);
    const id = api.scene.add({ name: 'A' });
    const rejected = vi.fn();
    store.events.on('scene:rejected', rejected);
    store.setReadOnly(true);
    expect(api.permissions.canEdit()).toBe(false);
    expect(api.scene.move(id, [1, 0, 0])).toBe(false);
    expect(rejected).toHaveBeenCalledWith(expect.objectContaining({ error: 'You have view-only access.' }));
    expect(api.history.undo()).toBe(false);
    expect(store.dispatch({ type: 'entity/rename', id, name: 'From server' }, { source: 'remote' })).toBe(true);
    store.setReadOnly(false);
    expect(api.scene.move(id, [1, 0, 0])).toBe(true);
  });

  it('notifies subscribers when the mode changes', () => {
    const store = new SceneStore();
    const fn = vi.fn();
    store.subscribe(fn);
    store.setReadOnly(true);
    store.setReadOnly(true);
    expect(fn).toHaveBeenCalledTimes(1);
  });
});
