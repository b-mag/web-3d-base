import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { AssetIndex, AssetRecord } from './asset-index';

/** Keeps upload metadata in one JSON file (used when no database is selected). */
export class JsonAssetIndex implements AssetIndex {
  private chain: Promise<unknown> = Promise.resolve();

  constructor(private readonly file: string) {}

  private async read(): Promise<AssetRecord[]> {
    try {
      return JSON.parse(await readFile(this.file, 'utf8')) as AssetRecord[];
    } catch {
      return [];
    }
  }

  private update<T>(fn: (records: AssetRecord[]) => { records: AssetRecord[]; result: T }): Promise<T> {
    const run = this.chain.catch(() => {}).then(async () => {
      const { records, result } = fn(await this.read());
      await mkdir(path.dirname(this.file), { recursive: true });
      const temp = `${this.file}.${process.pid}.tmp`;
      await writeFile(temp, JSON.stringify(records, null, 2));
      await rename(temp, this.file);
      return result;
    });
    this.chain = run;
    return run;
  }

  add(record: AssetRecord) {
    return this.update((records) => ({ records: [...records.filter((r) => r.id !== record.id), record], result: undefined }));
  }

  async get(id: string) {
    return (await this.read()).find((r) => r.id === id) ?? null;
  }

  async list() {
    return (await this.read()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  remove(id: string) {
    return this.update((records) => ({ records: records.filter((r) => r.id !== id), result: records.some((r) => r.id === id) }));
  }
}
