export interface AssetRecord {
  id: string;
  /** Original file name, for display. */
  name: string;
  /** Bytes served (after optimization). */
  size: number;
  /** Bytes uploaded. */
  originalSize: number;
  compression: string;
  createdAt: string;
}

/** Where upload metadata is kept: a JSON index file, or the database when one is selected. */
export interface AssetIndex {
  add(record: AssetRecord): Promise<void>;
  get(id: string): Promise<AssetRecord | null>;
  /** Newest first. */
  list(): Promise<AssetRecord[]>;
  remove(id: string): Promise<boolean>;
}
