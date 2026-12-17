import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { RestPollAdapter, SseStreamAdapter, type FeedAdapter, type FeedRecord } from '@app/feeds';
import { LiveHub } from '@app/realtime/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app';
import { startFeed } from '../src/feed-service';
import { JsonFileSceneStore } from '../src/json-file-store';
import { mockFeedRoutes } from '../src/routes/mock-feed';

const hub = () => new LiveHub({ load: async () => null, save: async () => {}, saveDelayMs: 1 });

/** Adapter driven by the test. */
function manualAdapter() {
  let push: (r: FeedRecord[]) => void = () => {};
  let fail: (e: unknown) => void = () => {};
  const adapter: FeedAdapter = { kind: 'manual', start: (onRecords, onError) => ((push = onRecords), (fail = onError)), stop: vi.fn() };
  return { adapter, push: (r: FeedRecord[]) => push(r), fail: (e: unknown) => fail(e) };
}

describe('startFeed', () => {
  it('adds and updates feed entities in the live scene', async () => {
    const h = hub();
    const m = manualAdapter();
    const log = vi.fn();
    const feed = startFeed({ adapter: m.adapter, hub: h, sceneId: 'main', kind: 'truck', asset: '/models/sample-truck.glb', log });
    m.push([{ id: '1', name: 'Truck 1', x: 1, z: 2 }]);
    await vi.waitFor(async () => expect((await h.current('main'))?.entities['feed:1']?.transform.position).toEqual([1, 0, 2]));
    m.push([{ id: '1', name: 'Truck 1', x: 5, z: 2 }]);
    await vi.waitFor(async () => expect((await h.current('main'))?.entities['feed:1']?.transform.position).toEqual([5, 0, 2]));
    expect((await h.current('main'))?.entities['feed:1']).toMatchObject({ kind: 'truck', asset: '/models/sample-truck.glb' });
    feed.stop();
    expect(m.adapter.stop).toHaveBeenCalled();
  });

  it('logs each distinct error once', () => {
    const m = manualAdapter();
    const log = vi.fn();
    const feed = startFeed({ adapter: m.adapter, hub: hub(), sceneId: 'main', kind: 'truck', log });
    m.fail(new Error('timeout'));
    m.fail(new Error('timeout'));
    m.fail(new Error('refused'));
    expect(log.mock.calls.map((c) => c[0]).filter((s: string) => s.startsWith('Feed problem'))).toEqual(['Feed problem: timeout', 'Feed problem: refused']);
    expect(feed.stats().errors).toBe(3);
  });
});

describe('mock feed endpoints with the real adapters', () => {
  let dir: string;
  let app: Awaited<ReturnType<typeof buildApp>>;
  let base: string;
  beforeEach(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), 'feed-'));
    app = await buildApp({ scenes: new JsonFileSceneStore(dir), plugins: [mockFeedRoutes({ trucks: 3, streamIntervalMs: 50 })] });
    await app.listen({ port: 0, host: '127.0.0.1' });
    base = `http://127.0.0.1:${(app.server.address() as { port: number }).port}`;
  });
  afterEach(async () => {
    await app.close();
    await rm(dir, { recursive: true, force: true });
  });

  it('serves truck positions as JSON for polling', async () => {
    const adapter = new RestPollAdapter({ url: `${base}/api/mock-feed/trucks`, intervalMs: 50 });
    const records = await new Promise<FeedRecord[]>((resolve, reject) => adapter.start(resolve, reject));
    adapter.stop();
    expect(records).toHaveLength(3);
    expect(records[0]).toMatchObject({ id: 'truck-01', name: 'Truck 01' });
  });

  it('streams truck positions as Server-Sent Events', async () => {
    const adapter = new SseStreamAdapter({ url: `${base}/api/mock-feed/stream` });
    const batches: FeedRecord[][] = [];
    await new Promise<void>((resolve) =>
      adapter.start(
        (r) => {
          batches.push(r);
          if (batches.length === 2) resolve();
        },
        () => {},
      ),
    );
    adapter.stop();
    expect(batches[1]).toHaveLength(3);
  });
});
