import type { ScenarioDataStore } from '@app/core';
import { describe, expect, it } from 'vitest';

/** Behaviour every scenario record store must have (JSON file, database, …). */
export function scenarioDataContract(name: string, create: (scenario: string) => Promise<{ store: ScenarioDataStore; other: ScenarioDataStore; cleanup: () => Promise<void> }>) {
  describe(`${name} (scenario records)`, () => {
    it('puts, gets, lists, replaces and removes records per collection and scenario', async () => {
      const { store, other, cleanup } = await create('alpha');
      try {
        expect(await store.list('incidents')).toEqual([]);
        expect(await store.get('incidents', 'a')).toBeNull();
        await store.put('incidents', 'a', { id: 'a', n: 1 });
        await store.put('incidents', 'b', { id: 'b', n: 2 });
        await store.put('flags', 'a', { on: true });
        await store.put('incidents', 'a', { id: 'a', n: 3 });
        expect(await store.get('incidents', 'a')).toEqual({ id: 'a', n: 3 });
        expect((await store.list<{ id: string }>('incidents')).map((r) => r.id).sort()).toEqual(['a', 'b']);
        expect(await other.list('incidents')).toEqual([]);
        await store.remove('incidents', 'a');
        expect(await store.get('incidents', 'a')).toBeNull();
        expect(await store.list('flags')).toEqual([{ on: true }]);
      } finally {
        await cleanup();
      }
    });
  });
}
