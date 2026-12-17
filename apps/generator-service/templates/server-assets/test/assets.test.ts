import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app';
import { AssetService } from '../src/assets/asset-service';
import { JsonAssetIndex } from '../src/assets/json-index';
import { JsonFileSceneStore } from '../src/json-file-store';
import { assetRoutes } from '../src/routes/assets';

const here = path.dirname(fileURLToPath(import.meta.url));
const SAMPLE = path.resolve(here, '..', '..', 'web', 'public', 'models', 'sample-truck.glb');

/** Builds a multipart/form-data body by hand (what a browser sends for <input type="file">). */
function multipartBody(filename: string, bytes: Uint8Array) {
  const boundary = '----web3dtest' + Math.random().toString(16).slice(2);
  const head = Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: model/gltf-binary\r\n\r\n`);
  const tail = Buffer.from(`\r\n--${boundary}--\r\n`);
  return { payload: Buffer.concat([head, Buffer.from(bytes), tail]), headers: { 'content-type': `multipart/form-data; boundary=${boundary}` } };
}

describe('asset uploads', () => {
  let dir: string;
  let app: Awaited<ReturnType<typeof buildApp>>;
  const MAX = 5 * 1024 * 1024;

  beforeEach(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), 'assets-'));
    const service = new AssetService({ dir: path.join(dir, 'assets'), index: new JsonAssetIndex(path.join(dir, 'assets.json')), compression: 'meshopt', maxBytes: MAX });
    app = await buildApp({ scenes: new JsonFileSceneStore(path.join(dir, 'scenes')), plugins: [assetRoutes(service, MAX)] });
  });
  afterEach(async () => {
    await app.close();
    await rm(dir, { recursive: true, force: true });
  });

  const upload = async (name: string, bytes: Uint8Array) => app.inject({ method: 'POST', url: '/api/assets', ...multipartBody(name, bytes) });

  it('optimizes an uploaded .glb, stores it and serves it back', async () => {
    const original = new Uint8Array(await readFile(SAMPLE));
    const res = await upload('truck.glb', original);
    expect(res.statusCode).toBe(201);
    const body = res.json();
    expect(body.asset).toMatchObject({ name: 'truck.glb', compression: 'meshopt', originalSize: original.byteLength });
    expect(body.asset.size).toBeLessThan(original.byteLength);
    expect(body.url).toBe(`/api/assets/${body.asset.id}/file`);

    const file = await app.inject(body.url);
    expect(file.statusCode).toBe(200);
    expect(file.headers['content-type']).toBe('model/gltf-binary');
    expect(file.rawPayload.subarray(0, 4).toString()).toBe('glTF');
    expect(file.rawPayload.byteLength).toBe(body.asset.size);

    const list = (await app.inject('/api/assets')).json().assets;
    expect(list.map((a: { id: string }) => a.id)).toEqual([body.asset.id]);
    expect((await app.inject(`/api/assets/${body.asset.id}`)).json().name).toBe('truck.glb');
  });

  it('rejects files that are not .glb models', async () => {
    expect((await upload('notes.txt', new TextEncoder().encode('hello'))).statusCode).toBe(400);
    const res = await upload('fake.glb', new TextEncoder().encode('definitely not a binary glTF file at all'));
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toMatch(/glTF header/);
  });

  it('rejects files over the size limit', async () => {
    const big = new Uint8Array(MAX + 10);
    expect((await upload('big.glb', big)).statusCode).toBe(413);
  });

  it('requires a file', async () => {
    const boundary = 'x';
    const res = await app.inject({ method: 'POST', url: '/api/assets', payload: `--${boundary}--\r\n`, headers: { 'content-type': `multipart/form-data; boundary=${boundary}` } });
    expect(res.statusCode).toBe(400);
  });

  it('deletes assets and returns 404 afterwards', async () => {
    const { asset } = (await upload('truck.glb', new Uint8Array(await readFile(SAMPLE)))).json();
    expect((await app.inject({ method: 'DELETE', url: `/api/assets/${asset.id}` })).statusCode).toBe(204);
    expect((await app.inject(`/api/assets/${asset.id}/file`)).statusCode).toBe(404);
    expect((await app.inject({ method: 'DELETE', url: `/api/assets/${asset.id}` })).statusCode).toBe(404);
  });

  it('returns 404 for malformed ids instead of touching the file system', async () => {
    expect((await app.inject('/api/assets/..%2F..%2Fetc/file')).statusCode).toBe(404);
  });
});
