import { createAppApi, emptyScene, SceneStore } from '@app/core';
import { describe, expect, it, vi } from 'vitest';
import { AssetClient, formatBytes } from '../src/assets-client';
import { RestRepository } from '../src/rest';
import { StorageError } from '../src/types';

/** A tiny in-memory stand-in for the server's /api/scenes endpoints. */
function fakeServer() {
  const scenes = new Map<string, { scene: unknown; revision: number }>();
  const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const id = decodeURIComponent(String(url).split('/').pop()!);
    const method = init?.method ?? 'GET';
    if (method === 'GET') {
      const s = scenes.get(id);
      return s ? Response.json({ ...s, updatedAt: '' }) : Response.json({ error: 'nf' }, { status: 404 });
    }
    if (method === 'PUT') {
      const body = JSON.parse(String(init!.body));
      const current = scenes.get(id);
      if (body.baseRevision !== undefined && current && current.revision !== body.baseRevision) return Response.json({ error: 'conflict' }, { status: 409 });
      const revision = (current?.revision ?? 0) + 1;
      scenes.set(id, { scene: body.scene, revision });
      return Response.json({ revision });
    }
    if (method === 'DELETE') return new Response(null, { status: scenes.delete(id) ? 204 : 404 });
    return new Response(null, { status: 405 });
  });
  return { scenes, fetchImpl: fetchImpl as unknown as typeof fetch };
}

describe('RestRepository', () => {
  it('returns null when the server has no scene, then round-trips a saved scene', async () => {
    const server = fakeServer();
    const repo = new RestRepository('Server', '/api', server.fetchImpl);
    expect(await repo.load('main')).toBeNull();
    const store = new SceneStore();
    createAppApi(store).scene.add({ id: 'a', name: 'A' });
    await repo.save('main', store.getScene());
    expect(await repo.load('main')).toEqual(store.getScene());
    await repo.remove('main');
    expect(await repo.load('main')).toBeNull();
  });

  it('uses last-save-wins by default and detects conflicts when revision checks are on', async () => {
    const server = fakeServer();
    const alice = new RestRepository('Server', '/api', server.fetchImpl, true);
    const bob = new RestRepository('Server', '/api', server.fetchImpl, true);
    await alice.save('main', emptyScene());
    await alice.load('main');
    await bob.load('main');
    await bob.save('main', emptyScene());
    await expect(alice.save('main', emptyScene())).rejects.toThrow(/Someone else saved/);

    const carol = new RestRepository('Server', '/api', server.fetchImpl);
    await carol.load('main');
    await expect(carol.save('main', emptyScene())).resolves.toBeUndefined();
  });

  it('turns network failures and server errors into StorageErrors', async () => {
    const down = new RestRepository('Server', '/api', (async () => { throw new TypeError('fetch failed'); }) as typeof fetch);
    await expect(down.load('main')).rejects.toThrow(/not reachable/);
    const broken = new RestRepository('Server', '/api', (async () => new Response('x', { status: 500 })) as typeof fetch);
    await expect(broken.load('main')).rejects.toBeInstanceOf(StorageError);
    await expect(broken.save('main', emptyScene())).rejects.toThrow(/500/);
  });
});

describe('AssetClient', () => {
  it('posts the file as multipart form data and returns the server response', async () => {
    const fetchImpl = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      const form = init!.body as FormData;
      const file = form.get('file') as File;
      return Response.json({ asset: { id: 'x', name: file.name }, url: '/api/assets/x/file', stats: { size: 1 } }, { status: 201 });
    });
    const client = new AssetClient('/api', fetchImpl as unknown as typeof fetch);
    const result = await client.upload(new Blob([new Uint8Array([1, 2, 3])]), 'truck.glb');
    expect(fetchImpl).toHaveBeenCalledWith('/api/assets', expect.objectContaining({ method: 'POST' }));
    expect(result.url).toBe('/api/assets/x/file');
    expect(result.asset.name).toBe('truck.glb');
  });

  it('surfaces the server error message', async () => {
    const client = new AssetClient('/api', (async () => Response.json({ error: 'Only .glb files can be uploaded.' }, { status: 400 })) as typeof fetch);
    await expect(client.upload(new Blob(['x']), 'a.txt')).rejects.toThrow('Only .glb files can be uploaded.');
  });

  it('formats byte sizes', () => {
    expect(formatBytes(95_000)).toBe('92.8 KB');
  });
});
