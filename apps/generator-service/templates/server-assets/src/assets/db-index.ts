import { assets, desc, eq, type Database } from '@app/db';
import type { AssetIndex, AssetRecord } from './asset-index';

/** Keeps upload metadata in the `assets` table. */
export class DbAssetIndex implements AssetIndex {
  constructor(private readonly db: Database) {}

  async add(r: AssetRecord) {
    await this.db.insert(assets).values({ ...r, createdAt: new Date(r.createdAt) });
  }

  async get(id: string) {
    const row = await this.db.select().from(assets).where(eq(assets.id, id)).get();
    return row ? { ...row, createdAt: row.createdAt.toISOString() } : null;
  }

  async list() {
    const rows = await this.db.select().from(assets).orderBy(desc(assets.createdAt)).all();
    return rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() }));
  }

  async remove(id: string) {
    const existed = await this.get(id);
    if (existed) await this.db.delete(assets).where(eq(assets.id, id));
    return existed !== null;
  }
}
