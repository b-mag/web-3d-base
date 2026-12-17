import { applyCommand, CommandError, type SceneCommand, type SceneDocument } from '@app/core';
import { colorFor, decodeClientMessage, encode, type Presence, type ServerMessage } from './protocol';

/** Anything that can send text to one browser (a WebSocket in production, a stub in tests). */
export interface Peer {
  send(data: string): void;
  close(): void;
}

export interface HubUser {
  id: string;
  name: string;
  role: string;
  canEdit: boolean;
  /** Only admins may replace the whole scene. */
  canReplace?: boolean;
}

export interface HubOptions {
  load(sceneId: string): Promise<SceneDocument | null>;
  save(sceneId: string, scene: SceneDocument): Promise<void>;
  /** Persist this long after the last change (ms). */
  saveDelayMs?: number;
  /** ...but at least this often while changes keep coming (ms). */
  saveMaxWaitMs?: number;
  onError?: (err: unknown) => void;
}

interface Connection {
  peer: Peer;
  presence: Presence;
}

interface Room {
  scene: SceneDocument | null;
  revision: number;
  connections: Map<string, Connection>;
  saveTimer: ReturnType<typeof setTimeout> | null;
  firstUnsavedAt: number | null;
  saving: Promise<void>;
}

let connectionCounter = 0;

/**
 * Server-authoritative multi-user sync. One room per scene: the hub holds the current scene in memory,
 * validates every command with the same `applyCommand` the browser uses, broadcasts accepted commands in
 * a single order, tracks presence and persists the scene shortly after changes.
 * Transport-agnostic: give it a `Peer` per connection.
 */
export class LiveHub {
  private readonly rooms = new Map<string, Room>();
  private readonly loading = new Map<string, Promise<Room>>();

  constructor(private readonly options: HubOptions) {}

  private room(sceneId: string): Promise<Room> {
    const existing = this.rooms.get(sceneId);
    if (existing) return Promise.resolve(existing);
    let pending = this.loading.get(sceneId);
    if (!pending) {
      pending = this.options.load(sceneId).then((scene) => {
        const room: Room = { scene, revision: 0, connections: new Map(), saveTimer: null, firstUnsavedAt: null, saving: Promise.resolve() };
        this.rooms.set(sceneId, room);
        this.loading.delete(sceneId);
        return room;
      });
      this.loading.set(sceneId, pending);
    }
    return pending;
  }

  /** Registers a connection; returns handlers for its incoming messages and for disconnecting. */
  async connect(sceneId: string, peer: Peer, user: HubUser) {
    const room = await this.room(sceneId);
    const connectionId = `${user.id}#${++connectionCounter}`;
    const presence: Presence = { id: connectionId, name: user.name, color: colorFor(user.id), role: user.role, canEdit: user.canEdit, selection: null };
    room.connections.set(connectionId, { peer, presence });
    this.sendTo(peer, { t: 'welcome', you: presence, scene: room.scene, revision: room.revision, users: this.users(room) });
    this.broadcastPresence(room);

    return {
      receive: (raw: string) => {
        const msg = decodeClientMessage(raw);
        if (!msg) return this.sendTo(peer, { t: 'error', error: 'Malformed message.' });
        if (msg.t === 'select') {
          presence.selection = msg.id;
          this.broadcastPresence(room);
        } else if (msg.t === 'resync') {
          this.sendTo(peer, { t: 'snapshot', scene: room.scene, revision: room.revision });
        } else {
          if (!user.canEdit) return this.sendTo(peer, { t: 'rejected', cid: msg.cid, error: 'You have view-only access.' });
          if (msg.command.type === 'scene/replace' && !user.canReplace) {
            return this.sendTo(peer, { t: 'rejected', cid: msg.cid, error: 'Only admins can replace the whole scene.' });
          }
          const error = this.applyInRoom(sceneId, room, msg.command, connectionId, msg.cid);
          if (error) this.sendTo(peer, { t: 'rejected', cid: msg.cid, error });
        }
      },
      disconnect: () => {
        room.connections.delete(connectionId);
        this.broadcastPresence(room);
      },
    };
  }

  /** Applies a command on behalf of the server itself (e.g. an external data feed). */
  async apply(sceneId: string, command: SceneCommand, by = 'server'): Promise<string | null> {
    const room = await this.room(sceneId);
    return this.applyInRoom(sceneId, room, command, by);
  }

  /** Replaces the scene from outside the live channel (REST save or delete) and tells everyone. */
  async replace(sceneId: string, scene: SceneDocument | null): Promise<void> {
    const room = await this.room(sceneId);
    room.scene = scene;
    room.revision++;
    this.broadcast(room, { t: 'snapshot', scene, revision: room.revision });
  }

  /** Current in-memory scene (null when none saved yet). */
  async current(sceneId: string): Promise<SceneDocument | null> {
    return (await this.room(sceneId)).scene;
  }

  /**
   * Synchronous access to one scene for server-side code that runs continuously (scenario simulations):
   * read the scene, apply changes as the server, and see who is connected.
   */
  async open(sceneId: string) {
    const room = await this.room(sceneId);
    return {
      get: () => room.scene ?? { version: 1 as const, entities: {}, settings: { showFps: true } },
      apply: (command: SceneCommand, by = 'server') => this.applyInRoom(sceneId, room, command, by),
      users: () => this.users(room),
    };
  }

  connectionCount(sceneId: string): number {
    return this.rooms.get(sceneId)?.connections.size ?? 0;
  }

  /** Writes every pending change to storage (called on shutdown). */
  async flush(): Promise<void> {
    await Promise.all(
      [...this.rooms.entries()].map(async ([id, room]) => {
        if (room.saveTimer) {
          clearTimeout(room.saveTimer);
          room.saveTimer = null;
          await this.persist(id, room);
        }
        await room.saving;
      }),
    );
  }

  private applyInRoom(sceneId: string, room: Room, command: SceneCommand, by: string, cid?: string): string | null {
    const base = room.scene ?? { version: 1 as const, entities: {}, settings: { showFps: true } };
    try {
      room.scene = applyCommand(base, command);
    } catch (err) {
      if (err instanceof CommandError) return err.message;
      throw err;
    }
    room.revision++;
    for (const { peer, presence } of room.connections.values()) {
      this.sendTo(peer, { t: 'applied', command, revision: room.revision, by, ...(presence.id === by && cid ? { cid } : {}) });
    }
    this.scheduleSave(sceneId, room);
    return null;
  }

  private scheduleSave(sceneId: string, room: Room) {
    if (room.saveTimer) clearTimeout(room.saveTimer);
    const now = Date.now();
    room.firstUnsavedAt ??= now;
    const delay = Math.min(this.options.saveDelayMs ?? 300, room.firstUnsavedAt + (this.options.saveMaxWaitMs ?? 3000) - now);
    room.saveTimer = setTimeout(() => {
      room.saveTimer = null;
      void this.persist(sceneId, room);
    }, Math.max(0, delay));
  }

  private persist(sceneId: string, room: Room): Promise<void> {
    room.firstUnsavedAt = null;
    const scene = room.scene;
    room.saving = room.saving
      .then(() => (scene ? this.options.save(sceneId, scene) : undefined))
      .catch((err) => this.options.onError?.(err));
    return room.saving;
  }

  private users(room: Room): Presence[] {
    return [...room.connections.values()].map((c) => c.presence);
  }

  private broadcastPresence(room: Room) {
    this.broadcast(room, { t: 'presence', users: this.users(room) });
  }

  private broadcast(room: Room, msg: ServerMessage) {
    for (const { peer } of room.connections.values()) this.sendTo(peer, msg);
  }

  private sendTo(peer: Peer, msg: ServerMessage) {
    try {
      peer.send(encode(msg));
    } catch (err) {
      this.options.onError?.(err);
    }
  }
}
