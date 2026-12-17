import { TruckSimulator } from '@app/feeds';
import type { FastifyPluginAsync } from 'fastify';

/**
 * A simulated external system for local development and tests (public, no sign-in):
 *   GET /api/mock-feed/trucks   current positions (JSON) — for the REST polling adapter
 *   GET /api/mock-feed/stream   positions every second (Server-Sent Events) — for the stream adapter
 * Point FEED_URL at your real system to replace it.
 */
export function mockFeedRoutes(options: { trucks?: number; streamIntervalMs?: number } = {}): FastifyPluginAsync {
  return async (app) => {
    const sim = new TruckSimulator(options.trucks ?? 8);
    let last = Date.now();
    const advance = () => {
      const now = Date.now();
      sim.step((now - last) / 1000);
      last = now;
      return sim.records();
    };

    app.get('/api/mock-feed/trucks', async () => advance());

    app.get('/api/mock-feed/stream', (req, reply) => {
      reply.hijack();
      reply.raw.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
      const push = () => reply.raw.write(`data: ${JSON.stringify(advance())}\n\n`);
      push();
      const timer = setInterval(push, options.streamIntervalMs ?? 1000);
      req.raw.on('close', () => clearInterval(timer));
    });
  };
}
