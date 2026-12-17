import { integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/** Scene documents stored as JSON text. `revision` increases on every save (used to detect conflicts). */
export const scenes = sqliteTable('scenes', {
  id: text('id').primaryKey(),
  json: text('json').notNull(),
  revision: integer('revision').notNull().default(1),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
});

/** Uploaded 3D models. The .glb file itself lives on disk; this is its metadata. */
export const assets = sqliteTable('assets', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  /** Bytes after optimization (what is served). */
  size: integer('size').notNull(),
  /** Bytes as uploaded. */
  originalSize: integer('original_size').notNull(),
  compression: text('compression').notNull(),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
});

/** Records that scenarios keep (e.g. logged incidents): one JSON value per scenario + collection + id. */
export const scenarioRecords = sqliteTable(
  'scenario_records',
  {
    scenario: text('scenario').notNull(),
    collection: text('collection').notNull(),
    id: text('id').notNull(),
    json: text('json').notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.scenario, t.collection, t.id] })],
);

export type SceneRow = typeof scenes.$inferSelect;
export type AssetRow = typeof assets.$inferSelect;
