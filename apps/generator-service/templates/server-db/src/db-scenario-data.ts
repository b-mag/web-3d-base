import type { ScenarioDataStore } from '@app/core';
import { and, eq, scenarioRecords, type Database } from '@app/db';

/** Scenario records in the `scenario_records` table (see packages/db/src/schema.ts). */
export function dbScenarioData(db: Database, scenario: string): ScenarioDataStore {
  const key = (collection: string, id: string) =>
    and(eq(scenarioRecords.scenario, scenario), eq(scenarioRecords.collection, collection), eq(scenarioRecords.id, id));
  return {
    async list<T>(collection: string) {
      const rows = await db
        .select({ json: scenarioRecords.json })
        .from(scenarioRecords)
        .where(and(eq(scenarioRecords.scenario, scenario), eq(scenarioRecords.collection, collection)))
        .orderBy(scenarioRecords.updatedAt);
      return rows.map((r) => JSON.parse(r.json) as T);
    },
    async get<T>(collection: string, id: string) {
      const row = await db.select({ json: scenarioRecords.json }).from(scenarioRecords).where(key(collection, id)).get();
      return row ? (JSON.parse(row.json) as T) : null;
    },
    async put<T>(collection: string, id: string, value: T) {
      const json = JSON.stringify(value);
      const updatedAt = new Date();
      await db
        .insert(scenarioRecords)
        .values({ scenario, collection, id, json, updatedAt })
        .onConflictDoUpdate({ target: [scenarioRecords.scenario, scenarioRecords.collection, scenarioRecords.id], set: { json, updatedAt } });
    },
    async remove(collection: string, id: string) {
      await db.delete(scenarioRecords).where(key(collection, id));
    },
  };
}
