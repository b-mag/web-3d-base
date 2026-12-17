import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { LiveHub } from '@app/realtime/server';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { buildApp } from '../src/app';
import { JsonFileSceneStore } from '../src/json-file-store';
import { guestUser, liveRoutes } from '../src/routes/live';

/** Opens a WebSocket and collects parsed messages. */
function client(url: string) {
  const ws = new WebSocket(url);
  const messages: { t: string; [k: string]: unknown }[] = [];
  ws.on('message', (d) => messages.push(JSON.parse(String(d))));
  const waitFor = async (pred: (m: { t: string; [k: string]: unknown }) => boolean, ms = 3000) => {
    const start = Date.now();
    for (;;) {
      const found = messages.find(pred);
      if (found) return found;
      if (Date.now() - start > ms) throw new Error(`Timed out; got ${JSON.stringify(messages.map((m) => m.t))}`);
      await new Promise((r) => setTimeout(r, 10));
    }
  };
  const opened = new Promise<void>((resolve) => ws.on('open', () => resolve()));
  return { ws, messages, waitFor, opened };
}

describe('/api/live', () => {
  let dir: string;
  let app: Awaited<ReturnType<typeof buildApp>>;
  let base: string;
  let hub: LiveHub;

  beforeEach(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), 'live-'));
    const scenes = new JsonFileSceneStore(dir);
    hub = new LiveHub({ load: async (id) => (await scenes.get(id))?.scene ?? null, save: async (id, s) => void (await scenes.put(id, s)), saveDelayMs: 5 });
    app = await buildApp({ scenes, plugins: [liveRoutes(hub, () => guestUser())], onSceneChange: (id, scene) => hub.replace(id, scene) });
    await app.listen({ port: 0, host: '127.0.0.1' });
    const address = app.server.address() as { port: number };
    base = `ws://127.0.0.1:${address.port}/api/live`;
  });
  afterEach(async () => {
    await app.close();
    await rm(dir, { recursive: true, force: true });
  });

  it('welcomes clients, relays commands between them and persists the result', async () => {
    const a = client(`${base}?scene=main`);
    const b = client(`${base}?scene=main`);
    await a.waitFor((m) => m.t === 'welcome');
    await b.waitFor((m) => m.t === 'welcome');
    const entity = { id: 'truck', name: 'Truck', kind: 'model', transform: { position: [1, 2, 3], rotation: [0, 0, 0], scale: [1, 1, 1] }, meta: {} };
    a.ws.send(JSON.stringify({ t: 'command', cid: 'c1', command: { type: 'entity/add', entity } }));
    const ack = await a.waitFor((m) => m.t === 'applied');
    expect(ack.cid).toBe('c1');
    const relayed = await b.waitFor((m) => m.t === 'applied');
    expect(relayed.cid).toBeUndefined();
    await hub.flush();
    const saved = await app.inject('/api/scenes/main');
    expect(saved.json().scene.entities.truck.name).toBe('Truck');
    a.ws.close();
    b.ws.close();
  });

  it('pushes REST saves and deletes to live clients', async () => {
    const a = client(`${base}?scene=main`);
    await a.waitFor((m) => m.t === 'welcome');
    await app.inject({ method: 'DELETE', url: '/api/scenes/main' });
    const snap = await a.waitFor((m) => m.t === 'snapshot');
    expect(snap.scene).toBeNull();
    a.ws.close();
  });

  it('closes connections with an invalid scene id', async () => {
    const a = client(`${base}?scene=..%2Fevil`);
    const err = await a.waitFor((m) => m.t === 'error');
    expect(err.error).toMatch(/Invalid scene id/);
  });

  it('closes connections when the user cannot be identified', async () => {
    const strict = await buildApp({ scenes: new JsonFileSceneStore(dir), plugins: [liveRoutes(hub, () => null)] });
    await strict.listen({ port: 0, host: '127.0.0.1' });
    try {
      const a = client(`ws://127.0.0.1:${(strict.server.address() as { port: number }).port}/api/live`);
      const err = await a.waitFor((m) => m.t === 'error');
      expect(err.error).toMatch(/Sign in/);
    } finally {
      await strict.close();
    }
  });
});
