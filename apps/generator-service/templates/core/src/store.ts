import { applyCommand, CommandError, type SceneCommand } from './commands';
import { EventBus } from './events';
import { emptyScene, type SceneDocument } from './scene';

export interface AppEvents extends Record<string, unknown> {
  /** A command was applied. `source` tells local edits from remote/sync/load changes. */
  'scene:changed': { command: SceneCommand; scene: SceneDocument; source: string };
  'scene:rejected': { command: SceneCommand; error: string };
  'selection:changed': { id: string | null };
  /** Free-form messages shown in the event log (storage status, scenario messages ...). */
  log: { level: 'info' | 'warn' | 'error'; message: string; source?: string };
}

export interface StoreOptions {
  initial?: SceneDocument;
  /** Maximum undo steps kept in memory. */
  historyLimit?: number;
}

/**
 * Holds the current scene and selection, applies commands, keeps undo/redo history and
 * notifies subscribers. Framework-agnostic: React subscribes via useSyncExternalStore.
 */
export class SceneStore {
  readonly events = new EventBus<AppEvents>();
  private scene: SceneDocument;
  private selection: string | null = null;
  private past: SceneDocument[] = [];
  private future: SceneDocument[] = [];
  private readonly historyLimit: number;
  private readOnly = false;
  /** Sources that count as edits by this user (blocked in read-only mode). */
  private static readonly USER_SOURCES = new Set(['local', 'undo', 'redo']);
  private readonly subscribers = new Set<() => void>();
  private readonly logHistory: (AppEvents['log'] & { time: number })[] = [];
  private static readonly LOG_HISTORY_LIMIT = 200;

  constructor(options: StoreOptions = {}) {
    this.scene = options.initial ?? emptyScene();
    this.historyLimit = options.historyLimit ?? 100;
  }

  getScene = (): SceneDocument => this.scene;
  getSelection = (): string | null => this.selection;

  subscribe = (listener: () => void): (() => void) => {
    this.subscribers.add(listener);
    return () => {
      this.subscribers.delete(listener);
    };
  };

  /**
   * Applies a command. Returns false (and emits scene:rejected) if the command is invalid.
   * `record: false` skips undo history (used for remote updates and continuous drags).
   */
  dispatch(command: SceneCommand, options: { source?: string; record?: boolean } = {}): boolean {
    const source = options.source ?? 'local';
    if (this.readOnly && SceneStore.USER_SOURCES.has(source)) {
      this.events.emit('scene:rejected', { command, error: 'You have view-only access.' });
      return false;
    }
    let next: SceneDocument;
    try {
      next = applyCommand(this.scene, command);
    } catch (err) {
      if (err instanceof CommandError) {
        this.events.emit('scene:rejected', { command, error: err.message });
        return false;
      }
      throw err;
    }
    if (options.record !== false) {
      this.past.push(this.scene);
      if (this.past.length > this.historyLimit) this.past.shift();
      this.future = [];
    }
    this.commit(next, command, source);
    return true;
  }

  /** View-only mode (e.g. the "viewer" role): local edits, undo and redo are refused. */
  setReadOnly(readOnly: boolean): void {
    if (this.readOnly === readOnly) return;
    this.readOnly = readOnly;
    this.notify();
  }

  isReadOnly = (): boolean => this.readOnly;

  undo(): boolean {
    if (this.readOnly) return false;
    const previous = this.past.pop();
    if (!previous) return false;
    this.future.push(this.scene);
    this.commit(previous, { type: 'scene/replace', scene: previous }, 'undo');
    return true;
  }

  redo(): boolean {
    if (this.readOnly) return false;
    const next = this.future.pop();
    if (!next) return false;
    this.past.push(this.scene);
    this.commit(next, { type: 'scene/replace', scene: next }, 'redo');
    return true;
  }

  canUndo = () => this.past.length > 0;
  canRedo = () => this.future.length > 0;

  select(id: string | null): void {
    const value = id && this.scene.entities[id] ? id : null;
    if (value === this.selection) return;
    this.selection = value;
    this.events.emit('selection:changed', { id: value });
    this.notify();
  }

  log(level: AppEvents['log']['level'], message: string, source?: string): void {
    this.logHistory.push({ level, message, source, time: Date.now() });
    if (this.logHistory.length > SceneStore.LOG_HISTORY_LIMIT) this.logHistory.shift();
    this.events.emit('log', { level, message, source });
  }

  /** Recent log messages, oldest first — lets UI that mounts late show messages logged at startup. */
  getLogHistory(): readonly (AppEvents['log'] & { time: number })[] {
    return this.logHistory;
  }

  private commit(next: SceneDocument, command: SceneCommand, source: string) {
    this.scene = next;
    if (this.selection && !next.entities[this.selection]) {
      this.selection = null;
      this.events.emit('selection:changed', { id: null });
    }
    this.events.emit('scene:changed', { command, scene: next, source });
    this.notify();
  }

  private notify() {
    for (const s of [...this.subscribers]) s();
  }
}
