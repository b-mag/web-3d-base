/**
 * One tracked item from an external system (a truck, a forklift, a sensor...).
 * Adapters map whatever the external API returns into this shape.
 */
export interface FeedRecord {
  /** Stable id in the external system. */
  id: string;
  name: string;
  /** Position on the ground plane in scene units (convert lat/lon in your adapter's `map`). */
  x: number;
  z: number;
  /** Direction of travel in degrees (0 = +Z, clockwise when seen from above). */
  heading?: number;
  speed?: number;
  status?: string;
  /** Any extra fields to keep on the entity's meta. */
  data?: Record<string, unknown>;
}

export interface FeedAdapter {
  readonly kind: string;
  /** Starts delivering batches of records. Errors are reported, the adapter keeps retrying. */
  start(onRecords: (records: FeedRecord[]) => void, onError: (err: unknown) => void): void;
  stop(): void;
}

/** Default mapping: accepts an array of records, or { items: [...] } / { trucks: [...] }. */
export function defaultMap(json: unknown): FeedRecord[] {
  const list = Array.isArray(json) ? json : ((json as { items?: unknown[]; trucks?: unknown[] })?.items ?? (json as { trucks?: unknown[] })?.trucks ?? []);
  return list.filter(isRecord);
}

export function isRecord(v: unknown): v is FeedRecord {
  const r = v as FeedRecord;
  return typeof r === 'object' && r !== null && typeof r.id === 'string' && typeof r.name === 'string' && Number.isFinite(r.x) && Number.isFinite(r.z);
}
