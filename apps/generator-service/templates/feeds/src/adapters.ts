import { defaultMap, type FeedAdapter, type FeedRecord } from './types';

export interface RestPollOptions {
  url: string;
  intervalMs?: number;
  headers?: Record<string, string>;
  /** Turns the API's JSON into FeedRecords. */
  map?: (json: unknown) => FeedRecord[];
  fetchImpl?: typeof fetch;
}

/** Polls an HTTP endpoint on an interval (e.g. a fleet telematics API). */
export class RestPollAdapter implements FeedAdapter {
  readonly kind = 'rest-poll';
  private timer: ReturnType<typeof setTimeout> | null = null;
  private stopped = true;

  constructor(private readonly options: RestPollOptions) {}

  start(onRecords: (records: FeedRecord[]) => void, onError: (err: unknown) => void): void {
    this.stopped = false;
    const fetchImpl = this.options.fetchImpl ?? fetch;
    const map = this.options.map ?? defaultMap;
    const tick = async () => {
      try {
        const res = await fetchImpl(this.options.url, { headers: this.options.headers });
        if (!res.ok) throw new Error(`Feed returned ${res.status}`);
        onRecords(map(await res.json()));
      } catch (err) {
        onError(err);
      }
      if (!this.stopped) this.timer = setTimeout(tick, this.options.intervalMs ?? 2000);
    };
    void tick();
  }

  stop(): void {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }
}

export interface SseOptions {
  url: string;
  headers?: Record<string, string>;
  map?: (json: unknown) => FeedRecord[];
  fetchImpl?: typeof fetch;
  /** Wait before reconnecting after the stream ends or fails. */
  retryMs?: number;
}

/** Subscribes to a Server-Sent Events stream; each `data:` message is JSON with records. */
export class SseStreamAdapter implements FeedAdapter {
  readonly kind = 'stream';
  private controller: AbortController | null = null;
  private stopped = true;

  constructor(private readonly options: SseOptions) {}

  start(onRecords: (records: FeedRecord[]) => void, onError: (err: unknown) => void): void {
    this.stopped = false;
    const fetchImpl = this.options.fetchImpl ?? fetch;
    const map = this.options.map ?? defaultMap;
    const run = async () => {
      while (!this.stopped) {
        this.controller = new AbortController();
        try {
          const res = await fetchImpl(this.options.url, { headers: { Accept: 'text/event-stream', ...this.options.headers }, signal: this.controller.signal });
          if (!res.ok || !res.body) throw new Error(`Stream returned ${res.status}`);
          for await (const data of parseSse(res.body)) {
            try {
              onRecords(map(JSON.parse(data)));
            } catch (err) {
              onError(err);
            }
          }
        } catch (err) {
          if (this.stopped) return;
          onError(err);
        }
        if (!this.stopped) await new Promise((r) => setTimeout(r, this.options.retryMs ?? 2000));
      }
    };
    void run();
  }

  stop(): void {
    this.stopped = true;
    this.controller?.abort();
  }
}

/** Yields the `data` of each Server-Sent Event in a byte stream. */
export async function* parseSse(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const decoder = new TextDecoder();
  let buffer = '';
  for await (const chunk of body as unknown as AsyncIterable<Uint8Array>) {
    buffer += decoder.decode(chunk, { stream: true });
    let index: number;
    while ((index = buffer.search(/\r?\n\r?\n/)) >= 0) {
      const event = buffer.slice(0, index);
      buffer = buffer.slice(index).replace(/^\r?\n\r?\n/, '');
      const data = event
        .split(/\r?\n/)
        .filter((l) => l.startsWith('data:'))
        .map((l) => l.slice(5).replace(/^ /, ''))
        .join('\n');
      if (data) yield data;
    }
  }
}
