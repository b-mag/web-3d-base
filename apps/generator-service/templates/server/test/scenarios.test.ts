import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { applyCommand, emptyScene, publishState, ScenarioHttpError, type ScenarioRuntime, type SceneCommand, type SceneDocument } from '@app/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app';
import { JsonFileSceneStore } from '../src/json-file-store';
import { scenarioDataContract } from './scenario-data-contract';
import { jsonScenarioData, loadScenarioRuntimes, scenarioRoutes, startScenarioRuntimes, type RuntimeHub } from '../src/scenarios';

/** A stand-in scenario, like the ones under scenarios/<name>/runtime. */
const probe: ScenarioRuntime = {
  id: 'probe',
  routes: [
    { method: 'GET', path: 'items', handler: async (_req, ctx) => ({ items: await ctx.data.list('items'), where: ctx.where }) },
    {
      method: 'POST',
      path: 'items/:id',
      handler: async (req, ctx) => {
        if (!(req.body as { name?: string })?.name) throw new ScenarioHttpError(400, 'Name is required.');
        await ctx.data.put('items', req.params.id!, { id: req.params.id, ...(req.body as object) });
        return { saved: req.params.id };
      },
    },
  ],
  start: (ctx) => {
    publishState(ctx.scene, 'probe:state', { where: ctx.where, people: ctx.people().length });
    ctx.log('Probe started.');
    return () => publishState(ctx.scene, 'probe:state', { stopped: true });
  },
};

scenarioDataContract('jsonScenarioData', async (scenario) => {
  const folder = await mkdtemp(path.join(os.tmpdir(), 'scenario-data-'));
  return { store: jsonScenarioData(folder, scenario), other: jsonScenarioData(folder, 'beta'), cleanup: () => rm(folder, { recursive: true, force: true }) };
});

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'scenario-'));
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe('scenario runtimes on the server', () => {
  it('serves practice APIs at /api/scenarios/<id>/… with records kept in the data folder', async () => {
    const app = await buildApp({ scenes: new JsonFileSceneStore(path.join(dir, 'scenes')), plugins: [scenarioRoutes([probe], (id) => jsonScenarioData(dir, id))] });
    try {
      const bad = await app.inject({ method: 'POST', url: '/api/scenarios/probe/items/a', payload: {} });
      expect(bad.statusCode).toBe(400);
      expect(bad.json().error).toBe('Name is required.');
      const ok = await app.inject({ method: 'POST', url: '/api/scenarios/probe/items/a', payload: { name: 'First' } });
      expect(ok.json()).toEqual({ saved: 'a' });
      const list = await app.inject({ method: 'GET', url: '/api/scenarios/probe/items' });
      expect(list.json()).toEqual({ items: [{ id: 'a', name: 'First' }], where: 'server' });
      // Survives a restart: a fresh store reads the same file.
      expect(await jsonScenarioData(dir, 'probe').get('items', 'a')).toEqual({ id: 'a', name: 'First' });
      const index = await app.inject({ method: 'GET', url: '/api/scenarios' });
      expect(index.json().runtimes[0]).toEqual({ id: 'probe', routes: ['GET items', 'POST items/:id'] });
    } finally {
      await app.close();
    }
  });

  it('runs simulations in the scenario’s own scene through the live hub and can stop them', async () => {
    let scene: SceneDocument = emptyScene();
    const users = [{ id: 'ann#1', name: 'Ann', canEdit: true }, { id: 'ann#2', name: 'Ann', canEdit: false }];
    const opened: string[] = [];
    const hub: RuntimeHub = {
      open: async (sceneId) => {
        opened.push(sceneId);
        return {
          get: () => scene,
          apply: (command: SceneCommand) => {
            scene = applyCommand(scene, command);
            return null;
          },
          users: () => users,
        };
      },
    };
    const logs: string[] = [];
    const stop = await startScenarioRuntimes([probe], { hub, data: (id) => jsonScenarioData(dir, id), log: (m) => logs.push(m) });
    expect(opened).toEqual(['probe']);
    // Two connections of the same person count once.
    expect(scene.entities['probe:state']?.meta).toMatchObject({ hidden: true, where: 'server', people: 1 });
    expect(logs).toContain('Scenario runtime started: probe');
    await new Promise((r) => setTimeout(r, 400));
    expect((scene.entities['log:probe']?.meta.lines as { text: string }[]).map((l) => l.text)).toEqual(['Probe started.']);
    stop();
    expect(scene.entities['probe:state']?.meta).toMatchObject({ stopped: true });
  });

  it('without live sync runs only simulations that start with their APIs, in a private scene', async () => {
    const seen: string[] = [];
    const apiRuntime: ScenarioRuntime = { id: 'api-sim', startWith: 'api', start: (ctx) => void seen.push(`api:${ctx.scene.shared}:${publishState(ctx.scene, 'x', {})}`) };
    const sceneRuntime: ScenarioRuntime = { id: 'scene-sim', start: () => void seen.push('scene') };
    const stop = await startScenarioRuntimes([apiRuntime, sceneRuntime], { hub: null, data: (id) => jsonScenarioData(dir, id), log: () => {} });
    expect(seen).toEqual(['api:false:null']);
    stop();
  });

  it('finds runtimes in scenarios/*/runtime and ignores folders without one', async () => {
    await mkdir(path.join(dir, 'scenarios', 'alpha', 'runtime'), { recursive: true });
    await mkdir(path.join(dir, 'scenarios', 'no-runtime', 'src'), { recursive: true });
    await writeFile(path.join(dir, 'scenarios', 'alpha', 'runtime', 'index.ts'), "export default { id: 'alpha', routes: [] };\n");
    expect((await loadScenarioRuntimes(dir, 'scenarios')).map((r) => r.id)).toEqual(['alpha']);
    expect(await loadScenarioRuntimes(dir, 'none')).toEqual([]);
    expect(await loadScenarioRuntimes(path.join(dir, 'missing'), 'scenarios')).toEqual([]);
  });
});
