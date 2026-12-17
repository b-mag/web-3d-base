import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { assets, desc, eq, openDatabase, scenes, type OpenedDatabase } from '../src';

let opened: OpenedDatabase | null = null;
afterEach(() => {
  opened?.close();
  opened = null;
});

describe('openDatabase', () => {
  it('applies migrations and supports insert / select / update / delete', async () => {
    opened = await openDatabase(':memory:');
    const { db } = opened;
    const now = new Date('2026-01-01T00:00:00Z');
    await db.insert(scenes).values({ id: 'main', json: '{"a":1}', updatedAt: now });
    expect(await db.select().from(scenes).where(eq(scenes.id, 'main')).get()).toEqual({ id: 'main', json: '{"a":1}', revision: 1, updatedAt: now });

    await db.update(scenes).set({ json: '{"a":2}', revision: 2, updatedAt: now }).where(eq(scenes.id, 'main'));
    expect((await db.select().from(scenes).get())?.revision).toBe(2);

    await db.delete(scenes).where(eq(scenes.id, 'main'));
    expect(await db.select().from(scenes).where(eq(scenes.id, 'main')).get()).toBeUndefined();
  });

  it('stores asset metadata and orders by creation time', async () => {
    opened = await openDatabase(':memory:');
    const { db } = opened;
    await db.insert(assets).values([
      { id: 'a', name: 'old.glb', size: 10, originalSize: 30, compression: 'meshopt', createdAt: new Date(1000) },
      { id: 'b', name: 'new.glb', size: 20, originalSize: 40, compression: 'draco', createdAt: new Date(2000) },
    ]);
    const rows = await db.select().from(assets).orderBy(desc(assets.createdAt)).all();
    expect(rows.map((r) => r.id)).toEqual(['b', 'a']);
  });

  it('persists to a file and re-opens without re-running migrations', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'db-test-'));
    const file = path.join(dir, 'nested', 'app.db');
    try {
      const first = await openDatabase(file);
      await first.db.insert(scenes).values({ id: 'kept', json: '{}', updatedAt: new Date() });
      first.close();
      opened = await openDatabase(file);
      expect((await opened.db.select().from(scenes).all()).map((r) => r.id)).toEqual(['kept']);
    } finally {
      opened?.close();
      opened = null;
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('rejects duplicate primary keys', async () => {
    opened = await openDatabase(':memory:');
    await opened.db.insert(scenes).values({ id: 'x', json: '{}', updatedAt: new Date() });
    await expect(opened.db.insert(scenes).values({ id: 'x', json: '{}', updatedAt: new Date() })).rejects.toThrow();
  });
});
