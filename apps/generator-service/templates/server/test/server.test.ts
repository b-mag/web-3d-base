import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createAppApi, emptyScene, SceneStore as CoreStore } from '@app/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app';
import { JsonFileSceneStore } from '../src/json-file-store';
import { sceneStoreContract } from './scene-store-contract';

sceneStoreContract('JsonFileSceneStore', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'scenes-'));
  return { store: new JsonFileSceneStore(dir), cleanup: () => rm(dir, { recursive: true, force: true }) };
});

describe('JsonFileSceneStore specifics', () => {
  it('ignores corrupt or foreign files when listing', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'scenes-'));
    try {
      const s = new JsonFileSceneStore(dir);
      await s.put('ok', emptyScene());
      await writeFile(path.join(dir, 'bad.json'), '{"revision":1,"scene":{"version":99}}');
      await writeFile(path.join(dir, 'notes.txt'), 'x');
      expect((await s.list()).map((x) => x.id)).toEqual(['ok']);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('refuses ids that could escape the folder', async () => {
    const s = new JsonFileSceneStore(os.tmpdir());
    await expect(s.put('../evil', emptyScene())).rejects.toThrow(/Invalid scene id/);
  });
});

describe('HTTP API', () => {
  let dir: string;
  let app: Awaited<ReturnType<typeof buildApp>>;

  beforeEach(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), 'server-'));
    app = await buildApp({ scenes: new JsonFileSceneStore(path.join(dir, 'scenes')) });
  });
  afterEach(async () => {
    await app.close();
    await rm(dir, { recursive: true, force: true });
  });

  const scene = () => {
    const s = new CoreStore();
    createAppApi(s).scene.add({ id: 'truck', name: 'Truck', asset: '/models/sample-truck.glb' });
    return s.getScene();
  };

  it('reports health and the storage kind', async () => {
    const res = await app.inject('/api/health');
    expect(res.json()).toMatchObject({ ok: true, storage: 'json-file' });
  });

  it('returns 404 for a missing scene, then saves and loads it', async () => {
    expect((await app.inject('/api/scenes/main')).statusCode).toBe(404);
    const put = await app.inject({ method: 'PUT', url: '/api/scenes/main', payload: { scene: scene() } });
    expect(put.statusCode).toBe(200);
    expect(put.json().revision).toBe(1);
    const get = await app.inject('/api/scenes/main');
    expect(get.json()).toMatchObject({ revision: 1, scene: { entities: { truck: { name: 'Truck' } } } });
    expect((await app.inject('/api/scenes')).json().scenes).toHaveLength(1);
  });

  it('validates the body, ids and baseRevision', async () => {
    expect((await app.inject({ method: 'PUT', url: '/api/scenes/main', payload: { scene: { version: 7 } } })).statusCode).toBe(400);
    expect((await app.inject({ method: 'PUT', url: '/api/scenes/main', payload: {} })).statusCode).toBe(400);
    expect((await app.inject({ method: 'PUT', url: '/api/scenes/main', payload: { scene: emptyScene(), baseRevision: 'x' } })).statusCode).toBe(400);
    expect((await app.inject('/api/scenes/bad%20id')).statusCode).toBe(400);
  });

  it('returns 409 with the current revision on a conflicting save', async () => {
    await app.inject({ method: 'PUT', url: '/api/scenes/main', payload: { scene: emptyScene() } });
    await app.inject({ method: 'PUT', url: '/api/scenes/main', payload: { scene: emptyScene(), baseRevision: 1 } });
    const res = await app.inject({ method: 'PUT', url: '/api/scenes/main', payload: { scene: emptyScene(), baseRevision: 1 } });
    expect(res.statusCode).toBe(409);
    expect(res.json().revision).toBe(2);
  });

  it('deletes scenes', async () => {
    await app.inject({ method: 'PUT', url: '/api/scenes/main', payload: { scene: emptyScene() } });
    expect((await app.inject({ method: 'DELETE', url: '/api/scenes/main' })).statusCode).toBe(204);
    expect((await app.inject({ method: 'DELETE', url: '/api/scenes/main' })).statusCode).toBe(404);
  });

  it('answers unknown API paths with JSON 404', async () => {
    const res = await app.inject('/api/nope');
    expect(res.statusCode).toBe(404);
    expect(res.json()).toEqual({ error: 'Not found.' });
  });
});

describe('hooks', () => {
  it('runs setup functions before routes and reports REST scene changes', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'hooks-'));
    const changes: [string, unknown][] = [];
    const app = await buildApp({
      scenes: new JsonFileSceneStore(dir),
      setup: [(a) => void a.addHook('onRequest', async (_req, reply) => void reply.header('x-setup', 'yes'))],
      onSceneChange: (id, scene) => void changes.push([id, scene === null ? null : 'scene']),
    });
    try {
      const res = await app.inject({ method: 'PUT', url: '/api/scenes/main', payload: { scene: emptyScene() } });
      expect(res.headers['x-setup']).toBe('yes');
      await app.inject({ method: 'DELETE', url: '/api/scenes/main' });
      expect(changes).toEqual([['main', 'scene'], ['main', null]]);
    } finally {
      await app.close();
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe('serving the built web app', () => {
  it('serves index.html at / and for client routes, but not for /api', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'web-'));
    await mkdir(path.join(dir, 'dist'));
    await writeFile(path.join(dir, 'dist', 'index.html'), '<!doctype html><title>app</title>');
    const app = await buildApp({ scenes: new JsonFileSceneStore(path.join(dir, 'scenes')), webDist: path.join(dir, 'dist') });
    try {
      expect((await app.inject('/')).body).toContain('<title>app</title>');
      expect((await app.inject('/some/client/route')).body).toContain('<title>app</title>');
      expect((await app.inject('/api/unknown')).statusCode).toBe(404);
    } finally {
      await app.close();
      await rm(dir, { recursive: true, force: true });
    }
  });
});
