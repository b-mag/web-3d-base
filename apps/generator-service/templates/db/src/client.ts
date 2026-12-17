import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { drizzle } from 'drizzle-orm/sqlite-proxy';
import { migrate } from 'drizzle-orm/sqlite-proxy/migrator';
import * as schema from './schema';

const MIGRATIONS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'migrations');

export type Database = ReturnType<typeof createDrizzle>;

function createDrizzle(raw: DatabaseSync) {
  // Drizzle's proxy driver lets it run on Node's built-in SQLite module.
  return drizzle(
    async (sql, params, method) => {
      const stmt = raw.prepare(sql);
      const args = params as SQLInputValue[];
      if (method === 'run') {
        stmt.run(...args);
        return { rows: [] };
      }
      stmt.setReturnArrays(true);
      if (method === 'get') return { rows: (stmt.get(...args) ?? undefined) as unknown as unknown[] };
      return { rows: stmt.all(...args) as unknown as unknown[] };
    },
    { schema },
  );
}

export interface OpenedDatabase {
  db: Database;
  close: () => void;
}

/**
 * Opens (creating if needed) the SQLite database file and applies pending migrations.
 * Pass ':memory:' for a throwaway database (tests).
 */
export async function openDatabase(file: string): Promise<OpenedDatabase> {
  if (file !== ':memory:') mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  const raw = new DatabaseSync(file);
  raw.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  const db = createDrizzle(raw);
  await migrate(
    db,
    async (queries) => {
      for (const q of queries) raw.exec(q);
    },
    { migrationsFolder: MIGRATIONS },
  );
  return { db, close: () => raw.close() };
}
