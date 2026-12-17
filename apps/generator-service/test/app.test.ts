import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { buildProjectSpec, recommend, withDefaults } from '@web3d/stack-rules';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app';

let root: string;
let app: ReturnType<typeof buildApp>;

const validSpec = (projectName = 'demo-app', answers = withDefaults({})) => {
  const r = recommend(answers);
  return buildProjectSpec({ projectName, layout: r.layout, selection: r.selection, answers });
};

beforeEach(async () => {
  root = await mkdtemp(path.join(os.tmpdir(), 'web3d-app-'));
  app = buildApp({ defaultParentDir: root });
});

afterEach(async () => {
  await app.close();
  await rm(root, { recursive: true, force: true });
});

const post = (url: string, payload: unknown) =>
  app.inject({ method: 'POST', url, payload: payload as object, headers: { host: 'localhost:4300' } });
const get = (url: string, host = 'localhost:4300') => app.inject({ method: 'GET', url, headers: { host } });

describe('security', () => {
  it('rejects requests not addressed to localhost', async () => {
    expect((await get('/api/health', 'evil.example.com')).statusCode).toBe(403);
    expect((await get('/api/health', '127.0.0.1:4300')).statusCode).toBe(200);
  });
});

describe('GET /api/defaults and /api/fs/list', () => {
  it('returns the default output folder', async () => {
    expect((await get('/api/defaults')).json()).toEqual({ parentDir: root });
  });

  it('lists sub-folders of the default folder when no path is given', async () => {
    await mkdir(path.join(root, 'zeta'));
    await mkdir(path.join(root, 'Alpha'));
    await mkdir(path.join(root, '.hidden'));
    await writeFile(path.join(root, 'file.txt'), 'x');
    const body = (await get('/api/fs/list')).json();
    expect(body.path).toBe(root);
    expect(body.dirs).toEqual(['Alpha', 'zeta']);
    expect(body.parent).toBe(path.dirname(root));
  });

  it('returns 400 for relative or missing folders', async () => {
    expect((await get('/api/fs/list?path=relative/dir')).statusCode).toBe(400);
    expect((await get(`/api/fs/list?path=${encodeURIComponent(path.join(root, 'missing'))}`)).statusCode).toBe(400);
  });
});

describe('POST /api/target', () => {
  it('reports a free target', async () => {
    const res = await post('/api/target', { parentDir: root, projectName: 'new-app' });
    expect(res.json()).toEqual({ path: path.join(root, 'new-app'), parentExists: true, exists: false, empty: true });
  });

  it('reports an existing non-empty target', async () => {
    await mkdir(path.join(root, 'taken'));
    await writeFile(path.join(root, 'taken', 'a.txt'), 'x');
    expect((await post('/api/target', { parentDir: root, projectName: 'taken' })).json()).toMatchObject({ exists: true, empty: false });
  });

  it('validates input', async () => {
    expect((await post('/api/target', { parentDir: 'rel', projectName: 'ok' })).statusCode).toBe(400);
    expect((await post('/api/target', { parentDir: root, projectName: 'Bad Name' })).statusCode).toBe(400);
  });
});

describe('POST /api/generate', () => {
  it('writes the project and returns its file list', async () => {
    const res = await post('/api/generate', { parentDir: root, spec: validSpec() });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.path).toBe(path.join(root, 'demo-app'));
    expect(body.files).toContain('project.spec.json');

    const spec = JSON.parse(await readFile(path.join(body.path, 'project.spec.json'), 'utf8'));
    expect(spec.projectName).toBe('demo-app');
    expect(await readdir(path.join(body.path, 'apps', 'web'))).toContain('package.json');
    const glb = await readFile(path.join(body.path, 'apps', 'web', 'public', 'models', 'sample-truck.glb'));
    expect(glb.subarray(0, 4).toString()).toBe('glTF');
    // no temp folders left behind
    expect((await readdir(root)).filter((n) => n.includes('.tmp-'))).toEqual([]);
  });

  it('writes server modules only when the stack has a backend', async () => {
    const res = await post('/api/generate', {
      parentDir: root,
      spec: validSpec('tracker', withDefaults({ users: 'multi-user-live', externalData: 'poll', auth: 'sso', roles: 'yes' })),
    });
    const files: string[] = res.json().files;
    expect(files).toContain('apps/server/src/app.ts');
    expect(files).toContain('infra/keycloak/docker-compose.yml');
  });

  it('can generate into an existing empty folder', async () => {
    await mkdir(path.join(root, 'demo-app'));
    expect((await post('/api/generate', { parentDir: root, spec: validSpec() })).statusCode).toBe(200);
  });

  it('refuses to overwrite a non-empty folder', async () => {
    await mkdir(path.join(root, 'demo-app'));
    await writeFile(path.join(root, 'demo-app', 'keep.txt'), 'precious');
    const res = await post('/api/generate', { parentDir: root, spec: validSpec() });
    expect(res.statusCode).toBe(409);
    expect(await readFile(path.join(root, 'demo-app', 'keep.txt'), 'utf8')).toBe('precious');
  });

  it('rejects invalid specs with details', async () => {
    const spec = { ...validSpec(), selection: { ...validSpec().selection, realtime: 'websocket' } };
    const res = await post('/api/generate', { parentDir: root, spec });
    expect(res.statusCode).toBe(400);
    expect(res.json().details.join()).toMatch(/Real-time sync/);
  });

  it('rejects a missing or relative output folder', async () => {
    expect((await post('/api/generate', { spec: validSpec() })).statusCode).toBe(400);
    expect((await post('/api/generate', { parentDir: 'relative', spec: validSpec() })).statusCode).toBe(409);
  });

  it('rejects a parent folder that does not exist', async () => {
    const res = await post('/api/generate', { parentDir: path.join(root, 'nope'), spec: validSpec() });
    expect(res.statusCode).toBe(409);
  });
});
