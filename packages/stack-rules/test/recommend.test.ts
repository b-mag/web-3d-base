import { describe, expect, it } from 'vitest';
import { getOption } from '../src/catalog';
import { recommend } from '../src/recommend';
import { CATEGORY_IDS } from '../src/types';
import { findConflicts } from '../src/validate';
import { allAnswerPaths } from './helpers';

describe('recommend — every reachable answer path', () => {
  const paths = allAnswerPaths();

  it('enumerates a meaningful number of paths', () => {
    expect(paths.length).toBeGreaterThan(100);
  });

  it('always produces a conflict-free stack of available components', () => {
    for (const answers of paths) {
      const { selection } = recommend(answers);
      const conflicts = findConflicts(selection);
      expect(conflicts, JSON.stringify(answers)).toEqual([]);
      for (const id of CATEGORY_IDS) {
        expect(getOption(id, selection[id])?.available, `${id} for ${JSON.stringify(answers)}`).toBe(true);
      }
    }
  });

  it('always explains every choice', () => {
    for (const answers of paths) {
      const { rationale } = recommend(answers);
      for (const id of CATEGORY_IDS) expect(rationale[id].length, id).toBeGreaterThan(5);
    }
  });

  it('never recommends KTX2 in this build', () => {
    for (const answers of paths) expect(recommend(answers).selection.textureCompression).toBe('none');
  });
});

describe('recommend — specific scenarios', () => {
  it('defaults to a React + R3F single-user viewer with no backend', () => {
    const { selection } = recommend({});
    expect(selection.frontend).toBe('react');
    expect(selection.renderer3d).toBe('r3f');
    expect(selection.backend).toBe('none');
    expect(selection.storage).toBe('local-storage');
    expect(selection.sanityScenario).toBe('rts-silicon');
  });

  it('drops the 3D engine and everything 3D when no 3D is needed', () => {
    const { selection } = recommend({ visualization: 'none' });
    expect(selection.renderer3d).toBe('none');
    expect(selection.cameraControls).toBe('none');
    expect(selection.meshCompression).toBe('none');
    expect(selection.assetStorage).toBe('none');
    expect(selection.sanityScenario).toBe('none');
  });

  it('builds the truck-tracking stack: map camera, Node backend, live sync, feed adapter, SSO + roles, database', () => {
    const r = recommend({
      visualization: 'secondary',
      sceneScale: 'region',
      users: 'multi-user-live',
      externalData: 'poll',
      modelUploads: 'no',
      targetDevices: 'mixed',
      auth: 'sso',
      roles: 'yes',
    });
    expect(r.selection).toMatchObject({
      cameraControls: 'map',
      backend: 'node-fastify',
      realtime: 'websocket',
      storage: 'server-database',
      database: 'sqlite-drizzle',
      auth: 'oidc',
      identityProvider: 'keycloak',
      authorization: 'rbac',
      externalFeed: 'rest-poll',
    });
    expect(r.layout).toBe('topbar-bottompanel');
  });

  it('uses server JSON files (no database) for a single user who wants server storage', () => {
    const { selection } = recommend({ users: 'single-device', persistence: 'server' });
    expect(selection.backend).toBe('node-fastify');
    expect(selection.storage).toBe('server-json-file');
    expect(selection.database).toBe('none');
  });

  it('chooses Draco for phones and Meshopt otherwise', () => {
    expect(recommend({ targetDevices: 'mobile' }).selection.meshCompression).toBe('draco');
    expect(recommend({ targetDevices: 'desktop' }).selection.meshCompression).toBe('meshopt');
  });

  it('pushes any external feed to the browser over WebSocket, even for one user', () => {
    expect(recommend({ users: 'single-device', externalData: 'stream' }).selection.realtime).toBe('websocket');
    expect(recommend({ users: 'single-device', externalData: 'poll' }).selection.realtime).toBe('websocket');
  });

  it('stores uploaded models on the server with a database', () => {
    const { selection } = recommend({ modelUploads: 'yes' });
    expect(selection.assetStorage).toBe('server-upload');
    expect(selection.database).toBe('sqlite-drizzle');
  });

  it('respects excluding the sanity scenario', () => {
    // One question picks one scenario (or none); more can be added on the review screen.
    const pick = (scenario: string) => recommend({ scenario }).selection;
    expect([pick('rts-silicon').sanityScenario, pick('rts-silicon').scenarioTrucking, pick('rts-silicon').scenarioEmergency]).toEqual(['rts-silicon', 'none', 'none']);
    expect([pick('rts-trucking').sanityScenario, pick('rts-trucking').scenarioTrucking]).toEqual(['none', 'rts-trucking']);
    expect(pick('rts-emergency').scenarioEmergency).toBe('rts-emergency');
    expect([pick('none').sanityScenario, pick('none').scenarioTrucking, pick('none').scenarioEmergency]).toEqual(['none', 'none', 'none']);
    expect(recommend({ visualization: 'none', scenario: 'rts-trucking' }).selection.scenarioTrucking).toBe('none');
  });

  it('recommends a full-screen layout for a single object', () => {
    expect(recommend({ visualization: 'primary', sceneScale: 'object' }).layout).toBe('immersive-hud');
  });

  it('is deterministic', () => {
    expect(recommend({ users: 'multi-user-live' })).toEqual(recommend({ users: 'multi-user-live' }));
  });
});
