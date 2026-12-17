import { openDatabase } from '@app/db';
import { describe, expect, it } from 'vitest';
import { DbAssetIndex } from '../src/assets/db-index';

describe('DbAssetIndex', () => {
  it('adds, lists newest first, gets and removes asset records', async () => {
    const { db, close } = await openDatabase(':memory:');
    try {
      const index = new DbAssetIndex(db);
      const rec = (id: string, t: string) => ({ id, name: `${id}.glb`, size: 1, originalSize: 2, compression: 'draco', createdAt: t });
      await index.add(rec('a', '2026-01-01T00:00:00.000Z'));
      await index.add(rec('b', '2026-01-02T00:00:00.000Z'));
      expect((await index.list()).map((r) => r.id)).toEqual(['b', 'a']);
      expect(await index.get('a')).toEqual(rec('a', '2026-01-01T00:00:00.000Z'));
      expect(await index.remove('a')).toBe(true);
      expect(await index.remove('a')).toBe(false);
      expect(await index.get('a')).toBeNull();
    } finally {
      close();
    }
  });
});
