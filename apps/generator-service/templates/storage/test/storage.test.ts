import { createAppApi, emptyScene, SceneStore } from '@app/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadInto, startAutosave } from '../src/autosave';
import { LocalStorageRepository } from '../src/local-storage';
import { MemoryRepository } from '../src/memory';
import { StorageError, type SceneRepository } from '../src/types';

const adapters: [string, () => SceneRepository][] = [
  ['MemoryRepository', () => new MemoryRepository()],
  ['LocalStorageRepository', () => new LocalStorageRepository('test:')],
];

beforeEach(() => localStorage.clear());

describe.each(adapters)('%s', (_name, make) => {
  it('returns null when nothing is saved', async () => {
    expect(await make().load('main')).toBeNull();
  });

  it('round-trips a scene', async () => {
    const repo = make();
    const store = new SceneStore();
    createAppApi(store).scene.add({ name: 'Truck', position: [1, 2, 3] });
    await repo.save('main', store.getScene());
    expect(await repo.load('main')).toEqual(store.getScene());
  });

  it('removes a scene', async () => {
    const repo = make();
    await repo.save('main', emptyScene());
    await repo.remove('main');
    expect(await repo.load('main')).toBeNull();
  });

  it('is not affected by later mutation of the saved object', async () => {
    const repo = make();
    const scene = emptyScene();
    await repo.save('main', scene);
    scene.settings.showFps = false;
    expect((await repo.load('main'))?.settings.showFps).toBe(true);
  });
});

describe('LocalStorageRepository specifics', () => {
  it('treats corrupted JSON as nothing saved', async () => {
    localStorage.setItem('test:main', '{not json');
    expect(await new LocalStorageRepository('test:').load('main')).toBeNull();
  });

  it('reports a full storage as a StorageError', async () => {
    const full = { setItem: () => { throw new Error('QuotaExceededError'); } } as unknown as Storage;
    await expect(new LocalStorageRepository('x:', full).save('main', emptyScene())).rejects.toThrow(StorageError);
  });
});

describe('autosave', () => {
  afterEach(() => vi.useRealTimers());

  it('saves once after changes settle and reports status', async () => {
    vi.useFakeTimers();
    const store = new SceneStore();
    const repo = new MemoryRepository();
    const save = vi.spyOn(repo, 'save');
    const statuses: string[] = [];
    const autosave = startAutosave(store, repo, { sceneId: 'main', debounceMs: 100, onStatus: (s) => statuses.push(s) });
    const api = createAppApi(store);
    const id = api.scene.add({ name: 'A' });
    api.scene.move(id, [1, 0, 0]);
    api.scene.move(id, [2, 0, 0]);
    expect(save).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(150);
    expect(save).toHaveBeenCalledTimes(1);
    expect(statuses.at(-1)).toBe('saved');
    expect((await repo.load('main'))?.entities[id]?.transform.position).toEqual([2, 0, 0]);
    autosave.stop();
  });

  it('still saves during a constant stream of changes (max wait)', async () => {
    vi.useFakeTimers();
    const store = new SceneStore();
    const repo = new MemoryRepository();
    const save = vi.spyOn(repo, 'save');
    const autosave = startAutosave(store, repo, { sceneId: 'main', debounceMs: 400, maxWaitMs: 1000 });
    const api = createAppApi(store);
    const id = api.scene.add({ name: 'A' });
    for (let i = 0; i < 12; i++) {
      api.scene.move(id, [i, 0, 0]);
      await vi.advanceTimersByTimeAsync(200);
    }
    expect(save.mock.calls.length).toBeGreaterThanOrEqual(2);
    autosave.stop();
  });

  it('ignores loads, flushes on demand and stops listening', async () => {
    const store = new SceneStore();
    const repo = new MemoryRepository();
    const save = vi.spyOn(repo, 'save');
    const autosave = startAutosave(store, repo, { sceneId: 'main', debounceMs: 10_000 });
    store.dispatch({ type: 'scene/replace', scene: emptyScene() }, { source: 'load' });
    expect(save).not.toHaveBeenCalled();
    createAppApi(store).scene.add({ name: 'A' });
    await autosave.flush();
    expect(save).toHaveBeenCalledTimes(1);
    autosave.stop();
    createAppApi(store).scene.add({ name: 'B' });
    await autosave.flush();
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('logs save errors instead of throwing', async () => {
    const store = new SceneStore();
    const repo = new MemoryRepository();
    vi.spyOn(repo, 'save').mockRejectedValue(new Error('disk full'));
    const log = vi.fn();
    store.events.on('log', log);
    const statuses: string[] = [];
    const autosave = startAutosave(store, repo, { sceneId: 'main', debounceMs: 1, onStatus: (s) => statuses.push(s) });
    createAppApi(store).scene.add({ name: 'A' });
    await autosave.flush();
    expect(statuses).toContain('error');
    expect(log).toHaveBeenCalledWith(expect.objectContaining({ level: 'error', message: 'disk full' }));
  });
});

describe('loadInto', () => {
  it('replaces the store scene without undo history', async () => {
    const repo = new MemoryRepository();
    const saved = new SceneStore();
    createAppApi(saved).scene.add({ name: 'Saved' });
    await repo.save('main', saved.getScene());

    const store = new SceneStore();
    expect(await loadInto(store, repo, 'main')).toBe(true);
    expect(Object.values(store.getScene().entities)[0]?.name).toBe('Saved');
    expect(store.canUndo()).toBe(false);
    expect(await loadInto(store, repo, 'other')).toBe(false);
  });
});

describe('createRepository', () => {
  it('creates the configured adapter', async () => {
    const { createRepository } = await import('../src/factory');
    expect(createRepository('local-storage').repo).toBeInstanceOf(LocalStorageRepository);
    expect(createRepository('none').repo).toBeInstanceOf(MemoryRepository);
    expect(createRepository('local-storage').warning).toBeUndefined();
    expect(createRepository('server-json-file').repo.label).toBe('Server (JSON files)');
    expect(createRepository('server-database').repo.label).toBe('Server database');
  });
});
