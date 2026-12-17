import { describe, expect, it } from 'vitest';
import { planModules } from '../src/modules';
import { recommend } from '../src/recommend';
import { allAnswerPaths } from './helpers';

const paths = (answers: Parameters<typeof recommend>[0]) => planModules(recommend(answers).selection).map((m) => m.path);

describe('planModules', () => {
  it('always includes the web app, core, storage, e2e tests and Windows scripts', () => {
    for (const answers of allAnswerPaths()) {
      const p = paths(answers);
      for (const required of ['apps/web', 'packages/core', 'packages/storage', 'e2e', 'scripts/win']) expect(p).toContain(required);
    }
  });

  it('never lists the same folder twice', () => {
    for (const answers of allAnswerPaths()) {
      const p = paths(answers);
      expect(new Set(p).size).toBe(p.length);
    }
  });

  it('keeps the default single-user stack frontend-only', () => {
    const p = paths({});
    expect(p).not.toContain('apps/server');
    expect(p).not.toContain('packages/db');
    expect(p).toContain('packages/engine-r3f');
    expect(p).toContain('scenarios/rts-silicon');
  });

  it('adds server, db, realtime, auth, feeds and keycloak for the tracking stack', () => {
    const p = paths({ users: 'multi-user-live', externalData: 'poll', auth: 'sso', roles: 'yes' });
    for (const x of ['apps/server', 'packages/db', 'packages/realtime', 'packages/auth', 'packages/feeds', 'infra/keycloak']) expect(p).toContain(x);
  });

  it('marks the sanity scenario as removable and the core as not removable', () => {
    const mods = planModules(recommend({}).selection);
    expect(mods.find((m) => m.path === 'scenarios/rts-silicon')?.removable).toBe(true);
    expect(mods.find((m) => m.path === 'packages/core')?.removable).toBe(false);
  });

  it('omits the scenario and engine for a 2D application', () => {
    const p = paths({ visualization: 'none' });
    expect(p).not.toContain('packages/engine-r3f');
    expect(p).not.toContain('scenarios/rts-silicon');
    expect(p).not.toContain('tools/asset-pipeline');
  });
});
