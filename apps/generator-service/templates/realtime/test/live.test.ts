import { createAppApi, emptyScene, SceneStore, type SceneDocument } from '@app/core';
import { describe, expect, it, vi } from 'vitest';
import { LiveClient, type SocketLike } from '../src/client';
import { LiveHub, type HubUser } from '../src/hub';
import { colorFor, decodeClientMessage } from '../src/protocol';

/**
 * In-memory network: messages queue up until `flush()`, so tests control exactly
 * which messages have been delivered (to reproduce concurrent edits).
 */
function network(hub: LiveHub) {
  const queue: (() => void)[] = [];
  /** Delivers queued messages until the network has been quiet for a full tick. */
  const flush = async () => {
    for (let round = 0; round < 100; round++) {
      while (queue.length) {
        queue.shift()!();
        await Promise.resolve();
      }
      await new Promise((r) => setTimeout(r, 0));
      if (queue.length === 0) return;
    }
  };

  function connect(user: HubUser, sceneId = 'main') {
    const store = new SceneStore();
    const api = createAppApi(store);
    let handlers: Awaited<ReturnType<LiveHub['connect']>> | null = null;
    const socket: SocketLike & { open: boolean } = {
      readyState: 1,
      open: true,
      send: (data: string) => queue.push(() => handlers?.receive(data)),
      close: () => {
        handlers?.disconnect();
        socket.onclose?.({});
      },
      onopen: null,
      onmessage: null,
      onclose: null,
      onerror: null,
    };
    const client = new LiveClient({
      store,
      url: 'ws://test/api/live',
      sceneId,
      createSocket: () => {
        void hub.connect(sceneId, { send: (d) => queue.push(() => socket.onmessage?.({ data: d })), close: () => socket.close() }, user).then((h) => (handlers = h));
        return socket;
      },
    });
    return { store, api, client };
  }
  return { connect, flush };
}

const editor = (id: string): HubUser => ({ id, name: id, role: 'operator', canEdit: true });
const viewer = (id: string): HubUser => ({ id, name: id, role: 'viewer', canEdit: false });

function memoryHub(initial: SceneDocument | null = null) {
  const saved = new Map<string, SceneDocument>();
  if (initial) saved.set('main', initial);
  const save = vi.fn(async (id: string, scene: SceneDocument) => void saved.set(id, scene));
  const hub = new LiveHub({ load: async (id) => saved.get(id) ?? null, save, saveDelayMs: 5 });
  return { hub, saved, save };
}

describe('LiveHub + LiveClient', () => {
  it('sends the saved scene on connect and reports whether one existed', async () => {
    const { hub } = memoryHub(null);
    const net = network(hub);
    const a = net.connect(editor('alice'));
    const started = a.client.start();
    await net.flush();
    expect(await started).toBe(false);
    expect(a.client.getStatus()).toBe('live');
  });

  it('broadcasts one user’s edits to everyone and persists them', async () => {
    const { hub, saved } = memoryHub(emptyScene());
    const net = network(hub);
    const a = net.connect(editor('alice'));
    const b = net.connect(editor('bob'));
    const started = Promise.all([a.client.start(), b.client.start()]);
    await net.flush();
    await started;

    const id = a.api.scene.add({ id: 'truck', name: 'Truck', position: [1, 0, 0] });
    a.api.scene.move(id, [5, 0, 0]);
    await net.flush();
    expect(b.api.scene.get('truck')?.transform.position).toEqual([5, 0, 0]);
    expect(a.client.pendingCount()).toBe(0);

    await hub.flush();
    expect(saved.get('main')?.entities.truck?.transform.position).toEqual([5, 0, 0]);
  });

  it('converges on the server’s order when two users edit the same thing at once', async () => {
    const { hub } = memoryHub(emptyScene());
    const net = network(hub);
    const a = net.connect(editor('alice'));
    const b = net.connect(editor('bob'));
    const started = Promise.all([a.client.start(), b.client.start()]);
    await net.flush();
    await started;
    a.api.scene.add({ id: 't', name: 'T' });
    await net.flush();

    // Both move the truck before either hears about the other's change.
    a.api.scene.move('t', [1, 0, 0]);
    b.api.scene.move('t', [2, 0, 0]);
    await net.flush();

    const final = await hub.current('main');
    expect(a.store.getScene()).toEqual(final);
    expect(b.store.getScene()).toEqual(final);
  });

  it('undo sends only the difference, so other users’ changes survive', async () => {
    const { hub } = memoryHub(emptyScene());
    const net = network(hub);
    const a = net.connect(editor('alice'));
    const b = net.connect(editor('bob'));
    const started = Promise.all([a.client.start(), b.client.start()]);
    await net.flush();
    await started;

    a.api.scene.add({ id: 'mine', name: 'Mine' });
    await net.flush();
    b.api.scene.add({ id: 'theirs', name: 'Theirs' });
    await net.flush();
    a.api.scene.move('mine', [9, 0, 0]);
    await net.flush();
    a.api.history.undo(); // undo alice's move
    await net.flush();

    const final = await hub.current('main');
    expect(final?.entities.mine?.transform.position).toEqual([0, 0, 0]);
    expect(final?.entities.theirs).toBeDefined();
    expect(b.store.getScene()).toEqual(final);
  });

  it('refuses edits from view-only users and puts their store in read-only mode', async () => {
    const { hub } = memoryHub(emptyScene());
    const net = network(hub);
    const v = net.connect(viewer('val'));
    const started = v.client.start();
    await net.flush();
    await started;
    expect(v.store.isReadOnly()).toBe(true);
    expect(v.api.permissions.canEdit()).toBe(false);

    // Even if a modified client sends a command, the hub refuses it.
    const handlers = await hub.connect('main', { send: vi.fn(), close: vi.fn() }, viewer('mallory'));
    const send = vi.fn();
    const h2 = await hub.connect('main', { send, close: vi.fn() }, viewer('mallory2'));
    h2.receive(JSON.stringify({ t: 'command', cid: 'x', command: { type: 'entity/add', entity: { id: 'x', name: 'x', kind: 'm', transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] }, meta: {} } } }));
    expect(send).toHaveBeenLastCalledWith(expect.stringContaining('"t":"rejected"'));
    expect((await hub.current('main'))?.entities.x).toBeUndefined();
    handlers.disconnect();
  });

  it('only lets admins replace the whole scene', async () => {
    const { hub } = memoryHub(emptyScene());
    const send = vi.fn();
    const op = await hub.connect('main', { send, close: vi.fn() }, editor('op'));
    op.receive(JSON.stringify({ t: 'command', cid: 'r', command: { type: 'scene/replace', scene: emptyScene() } }));
    expect(send).toHaveBeenLastCalledWith(expect.stringContaining('Only admins'));
    const adminSend = vi.fn();
    const admin = await hub.connect('main', { send: adminSend, close: vi.fn() }, { id: 'ad', name: 'ad', role: 'admin', canEdit: true, canReplace: true });
    admin.receive(JSON.stringify({ t: 'command', cid: 'r', command: { type: 'scene/replace', scene: emptyScene() } }));
    expect(adminSend).toHaveBeenLastCalledWith(expect.stringContaining('"t":"applied"'));
  });

  it('rejects invalid commands back to the sender and rolls back its optimistic change', async () => {
    const { hub } = memoryHub(emptyScene());
    const net = network(hub);
    const a = net.connect(editor('alice'));
    const b = net.connect(editor('bob'));
    const started = Promise.all([a.client.start(), b.client.start()]);
    await net.flush();
    await started;
    a.api.scene.add({ id: 't', name: 'T' });
    await net.flush();

    b.api.scene.remove('t'); // bob deletes
    a.api.scene.rename('t', 'Renamed'); // alice renames at the same time
    const log = vi.fn();
    a.store.events.on('log', log);
    await net.flush();

    expect(a.store.getScene()).toEqual(await hub.current('main'));
    expect(a.api.scene.get('t')).toBeUndefined();
    expect(log).toHaveBeenCalledWith(expect.objectContaining({ level: 'warn', source: 'live' }));
  });

  it('applies server-side commands (feeds) and REST replacements to every client', async () => {
    const { hub } = memoryHub(emptyScene());
    const net = network(hub);
    const a = net.connect(editor('alice'));
    const started = a.client.start();
    await net.flush();
    await started;

    await hub.apply('main', { type: 'entity/add', entity: { id: 'feed:1', name: 'Truck 1', kind: 'truck', transform: { position: [3, 0, 3], rotation: [0, 0, 0], scale: [1, 1, 1] }, meta: {} } }, 'feed');
    await net.flush();
    expect(a.api.scene.get('feed:1')?.name).toBe('Truck 1');

    await hub.replace('main', null);
    await net.flush();
    expect(a.api.scene.list()).toEqual([]);
  });

  it('sends a local change made while a remote change is being applied (e.g. joining when a world appears)', async () => {
    const { hub } = memoryHub(emptyScene());
    const net = network(hub);
    const a = net.connect(editor('alice'));
    const started = a.client.start();
    await net.flush();
    await started;
    const t = { position: [0, 0, 0] as [number, number, number], rotation: [0, 0, 0] as [number, number, number], scale: [1, 1, 1] as [number, number, number] };
    a.store.events.on('scene:changed', ({ command }) => {
      if (command.type === 'entity/add' && command.entity.id === 'world' && !a.api.scene.get('reply')) {
        a.store.dispatch({ type: 'entity/add', entity: { id: 'reply', name: 'reply', kind: 'x', transform: t, meta: {} } }, { source: 'local', record: false });
      }
    });

    const room = await hub.open('main');
    room.apply({ type: 'entity/add', entity: { id: 'world', name: 'world', kind: 'x', transform: t, meta: {} } });
    await net.flush();
    expect(room.get().entities.reply).toBeDefined();
    expect(room.users().map((u) => u.name)).toEqual(['alice']);
  });

  it('tracks presence and selection, and removes users who leave', async () => {
    const { hub } = memoryHub(emptyScene());
    const net = network(hub);
    const a = net.connect(editor('alice'));
    const b = net.connect(editor('bob'));
    const started = Promise.all([a.client.start(), b.client.start()]);
    await net.flush();
    await started;
    a.api.scene.add({ id: 't', name: 'T' });
    await net.flush();
    a.api.selection.set('t');
    await net.flush();
    const alice = b.client.getUsers().find((u) => u.name === 'alice');
    expect(alice?.selection).toBe('t');
    expect(alice?.color).toBe(colorFor('alice'));
    expect(b.client.getUsers()).toHaveLength(2);

    a.client.stop();
    await net.flush();
    expect(b.client.getUsers().map((u) => u.name)).toEqual(['bob']);
    expect(hub.connectionCount('main')).toBe(1);
  });
});

describe('saving under constant change', () => {
  it('saves at least every saveMaxWaitMs while commands keep arriving', async () => {
    vi.useFakeTimers();
    const save = vi.fn(async () => {});
    const hub = new LiveHub({ load: async () => emptyScene(), save, saveDelayMs: 300, saveMaxWaitMs: 1000 });
    await hub.apply('main', { type: 'entity/add', entity: { id: 'x', name: 'x', kind: 'm', transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] }, meta: {} } });
    for (let i = 0; i < 15; i++) {
      await hub.apply('main', { type: 'entity/transform', id: 'x', transform: { position: [i, 0, 0] } });
      await vi.advanceTimersByTimeAsync(200);
    }
    vi.useRealTimers();
    expect(save.mock.calls.length).toBeGreaterThanOrEqual(2);
  });
});

describe('protocol', () => {
  it('decodes valid client messages and rejects malformed ones', () => {
    expect(decodeClientMessage('{"t":"select","id":null}')).toEqual({ t: 'select', id: null });
    expect(decodeClientMessage('{"t":"resync"}')).toEqual({ t: 'resync' });
    expect(decodeClientMessage('nope')).toBeNull();
    expect(decodeClientMessage('{"t":"command","cid":1}')).toBeNull();
    expect(decodeClientMessage('{"t":"drop-tables"}')).toBeNull();
  });
});
