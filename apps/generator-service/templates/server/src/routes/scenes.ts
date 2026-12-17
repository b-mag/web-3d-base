import { parseScene, type SceneDocument } from '@app/core';
import type { FastifyPluginAsync } from 'fastify';
import { RevisionConflictError, SCENE_ID, type SceneStore } from '../scene-store';

interface Params {
  id: string;
}

export type SceneChangeHook = (id: string, scene: SceneDocument | null) => void | Promise<void>;

/**
 * Scene documents.
 *   GET    /api/scenes            list
 *   GET    /api/scenes/:id        { scene, revision, updatedAt }
 *   PUT    /api/scenes/:id        body { scene, baseRevision? } -> { revision, updatedAt }
 *   DELETE /api/scenes/:id
 */
export function sceneRoutes(store: SceneStore, onChange?: SceneChangeHook): FastifyPluginAsync {
  return async (app) => {
    app.addHook('preHandler', async (req, reply) => {
      const id = (req.params as Partial<Params>).id;
      if (id !== undefined && !SCENE_ID.test(id)) return reply.code(400).send({ error: 'Invalid scene id.' });
    });

    app.get('/api/scenes', async () => ({ scenes: await store.list() }));

    app.get<{ Params: Params }>('/api/scenes/:id', async (req, reply) => {
      const stored = await store.get(req.params.id);
      if (!stored) return reply.code(404).send({ error: 'Scene not found.' });
      return stored;
    });

    app.put<{ Params: Params; Body: { scene?: unknown; baseRevision?: unknown } }>('/api/scenes/:id', async (req, reply) => {
      const scene = parseScene(req.body?.scene);
      if (!scene) return reply.code(400).send({ error: 'Body must be { scene: SceneDocument }.' });
      const base = req.body?.baseRevision;
      if (base !== undefined && (typeof base !== 'number' || !Number.isInteger(base))) {
        return reply.code(400).send({ error: 'baseRevision must be an integer.' });
      }
      try {
        const saved = await store.put(req.params.id, scene, base as number | undefined);
        await onChange?.(req.params.id, scene);
        return { revision: saved.revision, updatedAt: saved.updatedAt };
      } catch (err) {
        if (err instanceof RevisionConflictError) return reply.code(409).send({ error: err.message, revision: err.current });
        throw err;
      }
    });

    app.delete<{ Params: Params }>('/api/scenes/:id', async (req, reply) => {
      const existed = await store.delete(req.params.id);
      await onChange?.(req.params.id, null);
      return existed ? reply.code(204).send() : reply.code(404).send({ error: 'Scene not found.' });
    });
  };
}
