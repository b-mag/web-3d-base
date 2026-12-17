import { existsSync } from 'node:fs';
import path from 'node:path';
import fastifyStatic from '@fastify/static';
import Fastify, { type FastifyInstance, type FastifyPluginAsync } from 'fastify';
import { sceneRoutes, type SceneChangeHook } from './routes/scenes';
import type { SceneStore } from './scene-store';

export interface AppOptions {
  scenes: SceneStore;
  /** Runs before any route is registered (e.g. the sign-in check). */
  setup?: ((app: FastifyInstance) => void | Promise<void>)[];
  /** Told when a scene is saved or deleted through the REST API (e.g. to update live users). */
  onSceneChange?: SceneChangeHook;
  /** Optional feature routes (uploads, later: auth, real-time, feeds). */
  plugins?: FastifyPluginAsync[];
  /** Built web app (apps/web/dist). Served at / when it exists, for single-process production. */
  webDist?: string;
  /** Largest request body in bytes (uploads use their own limit). */
  bodyLimit?: number;
  logger?: boolean;
}

export async function buildApp(options: AppOptions): Promise<FastifyInstance> {
  const app = Fastify({ logger: options.logger ?? false, bodyLimit: options.bodyLimit ?? 10 * 1024 * 1024 });

  for (const setup of options.setup ?? []) await setup(app);
  app.get('/api/health', async () => ({ ok: true, storage: options.scenes.kind, time: new Date().toISOString() }));
  await app.register(sceneRoutes(options.scenes, options.onSceneChange));
  for (const plugin of options.plugins ?? []) await app.register(plugin);

  if (options.webDist && existsSync(path.join(options.webDist, 'index.html'))) {
    await app.register(fastifyStatic, { root: path.resolve(options.webDist), wildcard: false });
    // Client-side routes fall back to index.html; unknown /api paths stay 404 JSON.
    app.setNotFoundHandler((req, reply) => {
      if (req.method === 'GET' && !req.url.startsWith('/api/')) return reply.sendFile('index.html');
      return reply.code(404).send({ error: 'Not found.' });
    });
  } else {
    app.setNotFoundHandler((_req, reply) => reply.code(404).send({ error: 'Not found.' }));
  }

  app.setErrorHandler((error, req, reply) => {
    const err = error as { statusCode?: number; message?: string };
    const status = err.statusCode && err.statusCode < 500 ? err.statusCode : 500;
    if (status >= 500) req.log.error(error);
    reply.code(status).send({ error: status >= 500 ? 'Internal server error.' : err.message });
  });

  app.addHook('onClose', async () => {
    await options.scenes.close?.();
  });
  return app;
}
