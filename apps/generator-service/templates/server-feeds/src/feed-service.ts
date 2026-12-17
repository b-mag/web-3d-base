import { recordsToCommands, type FeedAdapter } from '@app/feeds';
import type { LiveHub } from '@app/realtime/server';

export interface FeedServiceOptions {
  adapter: FeedAdapter;
  hub: LiveHub;
  sceneId: string;
  kind: string;
  asset?: string;
  log: (message: string) => void;
}

/**
 * Feeds external records into the live scene: each batch becomes scene commands applied by the hub,
 * so every connected user sees the change immediately and it is saved like any other edit.
 */
export function startFeed(options: FeedServiceOptions): { stop: () => void; stats: () => { batches: number; errors: number } } {
  let batches = 0;
  let errors = 0;
  let lastError = '';
  options.adapter.start(
    async (records) => {
      batches++;
      const scene = await options.hub.current(options.sceneId);
      for (const command of recordsToCommands(scene, records, { kind: options.kind, asset: options.asset })) {
        const error = await options.hub.apply(options.sceneId, command, 'feed');
        if (error) options.log(`Feed update skipped: ${error}`);
      }
    },
    (err) => {
      errors++;
      const message = err instanceof Error ? err.message : String(err);
      // Log each distinct problem once instead of every poll.
      if (message !== lastError) options.log(`Feed problem: ${message}`);
      lastError = message;
    },
  );
  options.log(`Feed started (${options.adapter.kind}).`);
  return { stop: () => options.adapter.stop(), stats: () => ({ batches, errors }) };
}
