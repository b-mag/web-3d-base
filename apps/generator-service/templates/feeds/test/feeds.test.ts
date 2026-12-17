import { applyCommand, emptyScene } from '@app/core';
import { describe, expect, it, vi } from 'vitest';
import { parseSse, RestPollAdapter, SseStreamAdapter } from '../src/adapters';
import { TruckSimulator } from '../src/mock-trucks';
import { recordsToCommands } from '../src/to-commands';
import { defaultMap, type FeedRecord } from '../src/types';

const rec = (id: string, x: number, extra: Partial<FeedRecord> = {}): FeedRecord => ({ id, name: `T ${id}`, x, z: 0, ...extra });

describe('defaultMap', () => {
  it('accepts arrays, { items } and { trucks }, and drops invalid entries', () => {
    expect(defaultMap([rec('a', 1), { id: 'bad' }])).toHaveLength(1);
    expect(defaultMap({ items: [rec('a', 1)] })).toHaveLength(1);
    expect(defaultMap({ trucks: [rec('a', 1), rec('b', 2)] })).toHaveLength(2);
    expect(defaultMap('nope')).toEqual([]);
  });
});

describe('recordsToCommands', () => {
  it('adds new items with a prefixed id, the model and interpolation on', () => {
    const [cmd] = recordsToCommands(emptyScene(), [rec('7', 3, { heading: 90, speed: 40, status: 'moving' })], { kind: 'truck', asset: '/m.glb' });
    expect(cmd?.type).toBe('entity/add');
    const e = (cmd as { entity: { id: string; asset: string; transform: { position: number[]; rotation: number[] }; meta: Record<string, unknown> } }).entity;
    expect(e.id).toBe('feed:7');
    expect(e.asset).toBe('/m.glb');
    expect(e.transform.position).toEqual([3, 0, 0]);
    expect(e.transform.rotation[1]).toBeCloseTo(Math.PI / 2);
    expect(e.meta).toMatchObject({ interpolate: true, animate: true, status: 'moving', speed: 40, source: 'feed' });
  });

  it('replaces changed items, skips unchanged ones and keeps user meta and scale', () => {
    let scene = emptyScene();
    for (const c of recordsToCommands(scene, [rec('1', 0), rec('2', 0)], { kind: 'truck' })) scene = applyCommand(scene, c);
    scene = applyCommand(scene, { type: 'entity/meta', id: 'feed:1', meta: { note: 'keep me' } });
    scene = applyCommand(scene, { type: 'entity/transform', id: 'feed:1', transform: { scale: [2, 2, 2] } });
    const cmds = recordsToCommands(scene, [rec('1', 5), rec('2', 0)], { kind: 'truck' });
    expect(cmds).toHaveLength(1);
    expect(cmds[0]?.type).toBe('entity/replace');
    const next = applyCommand(scene, cmds[0]!);
    expect(next.entities['feed:1']?.meta.note).toBe('keep me');
    expect(next.entities['feed:1']?.transform.scale).toEqual([2, 2, 2]);
  });
});

describe('TruckSimulator', () => {
  it('is deterministic and keeps trucks moving within the area', () => {
    const a = new TruckSimulator(5, 1);
    const b = new TruckSimulator(5, 1);
    expect(a.records()).toEqual(b.records());
    const before = a.records();
    a.step(2);
    const after = a.records();
    expect(after).toHaveLength(5);
    expect(after.some((t, i) => t.x !== before[i]!.x)).toBe(true);
    for (const t of after) {
      expect(t.z).toBeLessThan(-8); // behind the origin, clear of the sample model
      expect(Math.abs(t.x)).toBeLessThan(25);
      expect(['moving', 'loading']).toContain(t.status);
    }
  });
});

describe('RestPollAdapter', () => {
  it('polls, maps and reports errors without stopping', async () => {
    vi.useFakeTimers();
    let call = 0;
    const fetchImpl = vi.fn(async () => (++call === 2 ? new Response('down', { status: 503 }) : Response.json([rec('a', call)])));
    const adapter = new RestPollAdapter({ url: 'http://feed', intervalMs: 1000, fetchImpl: fetchImpl as unknown as typeof fetch });
    const batches: FeedRecord[][] = [];
    const errors: unknown[] = [];
    adapter.start((r) => batches.push(r), (e) => errors.push(e));
    await vi.advanceTimersByTimeAsync(2500);
    adapter.stop();
    await vi.advanceTimersByTimeAsync(5000);
    vi.useRealTimers();
    expect(batches.map((b) => b[0]!.x)).toEqual([1, 3]);
    expect(errors).toHaveLength(1);
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });
});

describe('Server-Sent Events', () => {
  const stream = (text: string) =>
    new ReadableStream<Uint8Array>({
      start(c) {
        // Split mid-message to prove chunk boundaries do not matter.
        const bytes = new TextEncoder().encode(text);
        c.enqueue(bytes.slice(0, 10));
        c.enqueue(bytes.slice(10));
        c.close();
      },
    });

  it('parses data lines across chunk boundaries and ignores comments', async () => {
    const out: string[] = [];
    for await (const d of parseSse(stream(': hello\n\ndata: {"a":1}\n\nevent: x\ndata: [2]\n\n'))) out.push(d);
    expect(out).toEqual(['{"a":1}', '[2]']);
  });

  it('delivers records from a stream until stopped', async () => {
    const fetchImpl = vi.fn(async () => new Response(stream(`data: ${JSON.stringify([rec('s', 9)])}\n\n`)));
    const adapter = new SseStreamAdapter({ url: 'http://feed/stream', fetchImpl: fetchImpl as unknown as typeof fetch, retryMs: 10 });
    const got = await new Promise<FeedRecord[]>((resolve) => adapter.start(resolve, () => {}));
    adapter.stop();
    expect(got[0]?.id).toBe('s');
  });
});
