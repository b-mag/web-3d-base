import type { SceneStore } from '@app/core';
import type { SceneRepository } from './types';

export type SaveStatus = 'idle' | 'pending' | 'saving' | 'saved' | 'error';

export interface AutosaveOptions {
  sceneId: string;
  debounceMs?: number;
  /** Save at least this often while changes keep coming (so a constant stream of changes still gets saved). */
  maxWaitMs?: number;
  /** Changes from these sources are not saved (e.g. "load", or "remote" when the server already has them). */
  ignoreSources?: string[];
  onStatus?: (status: SaveStatus, error?: unknown) => void;
}

/**
 * Saves the scene a short while after it stops changing. Returns `stop()` and `flush()`.
 */
export function startAutosave(store: SceneStore, repo: SceneRepository, options: AutosaveOptions) {
  const debounceMs = options.debounceMs ?? 400;
  const maxWaitMs = options.maxWaitMs ?? 3000;
  let firstPendingAt: number | null = null;
  const ignore = new Set(options.ignoreSources ?? ['load']);
  let timer: ReturnType<typeof setTimeout> | null = null;
  let inFlight: Promise<void> = Promise.resolve();

  const save = () => {
    timer = null;
    firstPendingAt = null;
    options.onStatus?.('saving');
    inFlight = repo
      .save(options.sceneId, store.getScene())
      .then(() => options.onStatus?.('saved'))
      .catch((err) => {
        options.onStatus?.('error', err);
        store.log('error', err instanceof Error ? err.message : String(err), 'storage');
      });
    return inFlight;
  };

  const off = store.events.on('scene:changed', ({ source }) => {
    if (ignore.has(source)) return;
    if (timer) clearTimeout(timer);
    options.onStatus?.('pending');
    const now = Date.now();
    firstPendingAt ??= now;
    timer = setTimeout(save, Math.max(0, Math.min(debounceMs, firstPendingAt + maxWaitMs - now)));
  });

  return {
    stop() {
      off();
      if (timer) clearTimeout(timer);
      timer = null;
    },
    /** Saves immediately if a save is pending. */
    async flush() {
      if (timer) {
        clearTimeout(timer);
        await save();
      } else {
        await inFlight;
      }
    },
  };
}

/** Loads the saved scene into the store (source "load"), or returns false if nothing was saved. */
export async function loadInto(store: SceneStore, repo: SceneRepository, sceneId: string): Promise<boolean> {
  const scene = await repo.load(sceneId);
  if (!scene) return false;
  store.dispatch({ type: 'scene/replace', scene }, { source: 'load', record: false });
  return true;
}
