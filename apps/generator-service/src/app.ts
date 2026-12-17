import { existsSync } from 'node:fs';
import path from 'node:path';
import fastifyStatic from '@fastify/static';
import { projectNameError, specErrors, type ProjectSpec } from '@web3d/stack-rules';
import Fastify, { type FastifyInstance } from 'fastify';
import { BrowseError, listDirectories } from './fs-browse';
import { planFiles } from './scaffold/plan';
import { TargetError, inspectTarget, writeProject } from './scaffold/write';

export interface AppOptions {
  defaultParentDir: string;
  /** Folder containing the built wizard; served at / when present. */
  wizardDist?: string;
  logger?: boolean;
}

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

export function buildApp(options: AppOptions): FastifyInstance {
  const app = Fastify({ logger: options.logger ?? false, bodyLimit: 1024 * 1024 });

  // The service writes to disk, so only answer requests addressed to this machine
  // (blocks DNS-rebinding attacks from web pages).
  app.addHook('onRequest', async (req, reply) => {
    const host = (req.headers.host ?? '').replace(/:\d+$/, '').toLowerCase();
    if (!LOCAL_HOSTS.has(host)) return reply.code(403).send({ error: 'Local requests only.' });
  });

  app.get('/api/health', async () => ({ ok: true }));

  app.get('/api/defaults', async () => ({ parentDir: options.defaultParentDir }));

  app.get<{ Querystring: { path?: string } }>('/api/fs/list', async (req, reply) => {
    try {
      return await listDirectories(req.query.path || options.defaultParentDir);
    } catch (err) {
      if (err instanceof BrowseError) return reply.code(400).send({ error: err.message });
      throw err;
    }
  });

  app.post<{ Body: { parentDir?: unknown; projectName?: unknown } }>('/api/target', async (req, reply) => {
    const { parentDir, projectName } = req.body ?? {};
    if (typeof parentDir !== 'string' || !path.isAbsolute(parentDir)) {
      return reply.code(400).send({ error: 'Output folder must be an absolute path.' });
    }
    const nameError = projectNameError(typeof projectName === 'string' ? projectName : '');
    if (nameError) return reply.code(400).send({ error: nameError });
    return inspectTarget(parentDir, projectName as string);
  });

  app.post<{ Body: { parentDir?: unknown; spec?: unknown } }>('/api/generate', async (req, reply) => {
    const { parentDir, spec } = req.body ?? {};
    if (typeof parentDir !== 'string') return reply.code(400).send({ error: 'Output folder is required.' });
    const errors = specErrors(spec);
    if (errors.length) return reply.code(400).send({ error: 'The project spec is not valid.', details: errors });

    const valid = spec as ProjectSpec;
    const files = planFiles(valid);
    try {
      const target = await writeProject(parentDir, valid.projectName, files);
      return { path: target, files: files.map((f) => f.path) };
    } catch (err) {
      if (err instanceof TargetError) return reply.code(409).send({ error: err.message });
      throw err;
    }
  });

  if (options.wizardDist && existsSync(path.join(options.wizardDist, 'index.html'))) {
    app.register(fastifyStatic, { root: options.wizardDist });
  }

  return app;
}
