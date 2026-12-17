import { applyCommand, CommandError, diffScenes, emptyScene, type SceneCommand, type SceneDocument, type SceneStore } from '@app/core';
import { encode, type ClientMessage, type Presence, type ServerMessage } from './protocol';

export type LiveStatus = 'connecting' | 'live' | 'offline';

/** Minimal WebSocket surface, so tests can pass a fake. */
export interface SocketLike {
  readonly readyState: number;
  send(data: string): void;
  close(): void;
  onopen: ((ev: unknown) => void) | null;
  onmessage: ((ev: { data: unknown }) => void) | null;
  onclose: ((ev: unknown) => void) | null;
  onerror: ((ev: unknown) => void) | null;
}

export interface LiveClientOptions {
  store: SceneStore;
  /** ws:// or wss:// URL of /api/live, without query string. */
  url: string;
  sceneId: string;
  /** Returns the current access token (sent as ?access_token=), if signed in. */
  getToken?: () => Promise<string | undefined> | string | undefined;
  createSocket?: (url: string) => SocketLike;
  /** First reconnect delay; doubles up to 10 s. */
  reconnectMs?: number;
}

interface Pending {
  cid: string;
  command: SceneCommand;
}

const OPEN = 1;
const SYNC_SOURCES = new Set(['local', 'undo', 'redo']);

/**
 * Keeps a SceneStore in sync with the server's LiveHub.
 *
 * Local edits are applied immediately (optimistic) and sent to the server. The client keeps the last
 * server-confirmed scene plus its own unconfirmed commands; when someone else's change arrives, the view
 * is rebuilt as confirmed + pending, so every browser ends up showing the server's order of changes.
 */
export class LiveClient {
  private socket: SocketLike | null = null;
  private confirmed: SceneDocument = emptyScene();
  private pending: Pending[] = [];
  private lastView: SceneDocument;
  private status: LiveStatus = 'offline';
  private users: Presence[] = [];
  private you: Presence | null = null;
  private counter = 0;
  private retryMs: number;
  private stopped = false;
  private readonly listeners = new Set<() => void>();
  private readonly offs: (() => void)[] = [];
  private welcomeResolve: ((hadScene: boolean) => void) | null = null;

  constructor(private readonly options: LiveClientOptions) {
    this.lastView = options.store.getScene();
    this.retryMs = options.reconnectMs ?? 500;
    const { store } = options;
    this.offs.push(
      store.events.on('scene:changed', ({ command, scene, source }) => {
        const previous = this.lastView;
        this.lastView = scene;
        // Remote changes carry source 'remote' and are never echoed back. A listener may react to a remote
        // change by making a local one (e.g. a scenario joining when the world appears) — that one is sent.
        if (!SYNC_SOURCES.has(source)) return;
        // Undo/redo replace the whole scene locally; send only what actually changed.
        const commands = command.type === 'scene/replace' ? diffScenes(previous, scene) : [command];
        for (const c of commands) this.sendCommand(c);
      }),
      store.events.on('selection:changed', ({ id }) => this.send({ t: 'select', id })),
    );
  }

  /** Connects; resolves once the server's first snapshot arrived (true if the server had a saved scene). */
  start(timeoutMs = 8000): Promise<boolean> {
    this.stopped = false;
    const ready = new Promise<boolean>((resolve, reject) => {
      this.welcomeResolve = resolve;
      setTimeout(() => reject(new Error('The live server did not answer in time.')), timeoutMs);
    });
    void this.connect();
    return ready;
  }

  stop(): void {
    this.stopped = true;
    this.socket?.close();
    this.socket = null;
    for (const off of this.offs) off();
    this.setStatus('offline');
  }

  getStatus = () => this.status;
  getUsers = () => this.users;
  getYou = () => this.you;
  pendingCount = () => this.pending.length;

  /** For React's useSyncExternalStore. */
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  private async connect() {
    this.setStatus('connecting');
    const token = await this.options.getToken?.();
    const url = `${this.options.url}?scene=${encodeURIComponent(this.options.sceneId)}${token ? `&access_token=${encodeURIComponent(token)}` : ''}`;
    const socket = this.options.createSocket ? this.options.createSocket(url) : (new WebSocket(url) as unknown as SocketLike);
    this.socket = socket;
    socket.onmessage = (ev) => this.onMessage(JSON.parse(String(ev.data)) as ServerMessage);
    socket.onclose = () => {
      if (this.socket !== socket) return;
      this.socket = null;
      this.setStatus('offline');
      if (this.stopped) return;
      setTimeout(() => void this.connect(), this.retryMs);
      this.retryMs = Math.min(this.retryMs * 2, 10_000);
    };
    socket.onerror = () => {};
  }

  private onMessage(msg: ServerMessage) {
    const { store } = this.options;
    switch (msg.t) {
      case 'welcome': {
        this.retryMs = this.options.reconnectMs ?? 500;
        this.you = msg.you;
        this.users = msg.users;
        store.setReadOnly(!msg.you.canEdit);
        if (this.pending.length) store.log('warn', `${this.pending.length} unsent change(s) were dropped while offline.`, 'live');
        this.resetTo(msg.scene ?? emptyScene());
        this.setStatus('live');
        this.welcomeResolve?.(msg.scene !== null);
        this.welcomeResolve = null;
        break;
      }
      case 'snapshot':
        this.resetTo(msg.scene ?? emptyScene());
        break;
      case 'applied': {
        this.confirmed = applyCommand(this.confirmed, msg.command);
        const own = msg.cid ? this.pending.findIndex((p) => p.cid === msg.cid) : -1;
        if (own >= 0) {
          this.pending.splice(own, 1);
        } else if (this.pending.length === 0) {
          this.applyRemote(msg.command);
        } else {
          this.rebase();
        }
        this.notify();
        break;
      }
      case 'rejected': {
        this.pending = this.pending.filter((p) => p.cid !== msg.cid);
        store.log('warn', `Change refused by the server: ${msg.error}`, 'live');
        this.rebase();
        this.notify();
        break;
      }
      case 'presence':
        this.users = msg.users;
        this.notify();
        break;
      case 'error':
        store.log('error', msg.error, 'live');
        break;
    }
  }

  private sendCommand(command: SceneCommand) {
    const cid = `c${++this.counter}`;
    this.pending.push({ cid, command });
    this.send({ t: 'command', cid, command });
    this.notify();
  }

  private send(msg: ClientMessage) {
    if (this.socket && this.socket.readyState === OPEN) this.socket.send(encode(msg));
  }

  /** Applies a remote command directly when nothing local is pending (keeps undo history intact). */
  private applyRemote(command: SceneCommand) {
    if (!this.options.store.dispatch(command, { source: 'remote', record: false })) this.replaceView(this.confirmed);
  }

  /** View = confirmed scene + our unconfirmed commands, in order (invalid ones are dropped). */
  private rebase() {
    let view = this.confirmed;
    this.pending = this.pending.filter((p) => {
      try {
        view = applyCommand(view, p.command);
        return true;
      } catch (err) {
        if (err instanceof CommandError) return false;
        throw err;
      }
    });
    this.replaceView(view);
  }

  private resetTo(scene: SceneDocument) {
    this.confirmed = scene;
    this.pending = [];
    this.replaceView(scene);
    this.notify();
  }

  private replaceView(scene: SceneDocument) {
    if (JSON.stringify(scene) === JSON.stringify(this.options.store.getScene())) return;
    this.options.store.dispatch({ type: 'scene/replace', scene }, { source: 'remote', record: false });
  }

  private setStatus(status: LiveStatus) {
    if (this.status === status) return;
    this.status = status;
    this.notify();
  }

  private notify() {
    for (const l of [...this.listeners]) l();
  }
}

/** ws(s)://<current host>/api/live */
export function liveUrl(path = '/api/live'): string {
  const { protocol, host } = window.location;
  return `${protocol === 'https:' ? 'wss' : 'ws'}://${host}${path}`;
}
