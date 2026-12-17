import { createAppApi, emptyScene, SceneStore as CoreStore } from '@app/core';
import { describe, expect, it } from 'vitest';
import { RevisionConflictError, type SceneStore } from '../src/scene-store';

function sceneWith(name: string) {
  const store = new CoreStore();
  createAppApi(store).scene.add({ id: 'e1', name, position: [1, 2, 3] });
  return store.getScene();
}

/** Every SceneStore implementation must pass these tests. */
export function sceneStoreContract(label: string, make: () => Promise<{ store: SceneStore; cleanup: () => Promise<void> }>) {
  describe(`${label} (SceneStore contract)`, () => {
    const withStore = async (fn: (s: SceneStore) => Promise<void>) => {
      const { store, cleanup } = await make();
      try {
        await fn(store);
      } finally {
        await cleanup();
      }
    };

    it('returns null for a missing scene', () =>
      withStore(async (s) => {
        expect(await s.get('main')).toBeNull();
      }));

    it('saves and loads, starting at revision 1 and counting up', () =>
      withStore(async (s) => {
        const first = await s.put('main', sceneWith('A'));
        expect(first.revision).toBe(1);
        const second = await s.put('main', sceneWith('B'));
        expect(second.revision).toBe(2);
        const loaded = await s.get('main');
        expect(loaded?.revision).toBe(2);
        expect(loaded?.scene.entities.e1?.name).toBe('B');
        expect(Date.parse(loaded!.updatedAt)).not.toBeNaN();
      }));

    it('rejects a save based on an old revision', () =>
      withStore(async (s) => {
        await s.put('main', emptyScene());
        await s.put('main', emptyScene(), 1);
        await expect(s.put('main', emptyScene(), 1)).rejects.toBeInstanceOf(RevisionConflictError);
        expect((await s.get('main'))?.revision).toBe(2);
      }));

    it('serializes concurrent saves so no revision is lost', () =>
      withStore(async (s) => {
        await Promise.all(Array.from({ length: 10 }, (_, i) => s.put('main', sceneWith(`n${i}`))));
        expect((await s.get('main'))?.revision).toBe(10);
      }));

    it('lists and deletes scenes', () =>
      withStore(async (s) => {
        await s.put('a', emptyScene());
        await s.put('b', emptyScene());
        expect((await s.list()).map((x) => x.id)).toEqual(['a', 'b']);
        expect(await s.delete('a')).toBe(true);
        expect(await s.delete('a')).toBe(false);
        expect((await s.list()).map((x) => x.id)).toEqual(['b']);
      }));
  });
}
