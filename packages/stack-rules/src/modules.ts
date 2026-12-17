import type { StackSelection } from './types';

export interface PlannedModule {
  /** Folder inside the generated project. */
  path: string;
  purpose: string;
  /** Deleting this folder must not break the application. */
  removable: boolean;
}

/**
 * The folders a given stack produces. Each optional capability is its own module so it can be
 * understood, replaced or removed independently.
 */
export function planModules(s: StackSelection): PlannedModule[] {
  const m: PlannedModule[] = [];
  const add = (path: string, purpose: string, removable = false) => m.push({ path, purpose, removable });

  add('apps/web', `React web shell (${s.renderer3d === 'none' ? '2D' : '3D'}) with the selected layout and FPS overlay.`);
  if (s.backend !== 'none') add('apps/server', 'Node.js + Fastify API server.');
  add('packages/core', 'Shared types, event bus and the scenario plug-in API.');
  if (s.renderer3d === 'r3f') add('packages/engine-r3f', 'Viewport, camera navigation, selection, lighting, shadows and .glb loading.');
  add('packages/storage', `State storage adapter (${s.storage}).`);
  if (s.database !== 'none') add('packages/db', 'Drizzle ORM schema, migrations and database access (SQLite built into Node.js by default).');
  if (s.realtime !== 'none') add('packages/realtime', 'WebSocket client and server for shared live state.');
  if (s.auth !== 'none') add('packages/auth', `OIDC sign-in (${s.identityProvider})${s.authorization === 'rbac' ? ' with viewer / operator / admin roles' : ''}.`);
  if (s.externalFeed !== 'none') add('packages/feeds', `External data feed adapter (${s.externalFeed}) with a simulated truck feed for local testing.`);
  if (s.assetStorage !== 'none') add('tools/asset-pipeline', `Optimizes .glb files (mesh: ${s.meshCompression}, textures: ${s.textureCompression}).`);
  if (s.identityProvider === 'keycloak') add('infra/keycloak', 'Docker Compose file and realm import for a local Keycloak.');
  if (s.sanityScenario === 'rts-silicon') {
    add('scenarios/rts-silicon', 'RTS-SILICON sanity-check scenario. Delete this folder when you start your own application.', true);
    add('tools/meshy', 'Script that generates RTS-SILICON models with your Meshy API key.', true);
  }
  if (s.scenarioTrucking === 'rts-trucking' || s.scenarioEmergency === 'rts-emergency') {
    add('packages/geo', 'Real-world maps for the viewport: street and satellite tiles, terrain, 2D/3D toggle, attribution.');
  }
  if (s.scenarioEmergency === 'rts-emergency') add('scenarios/rts-emergency', 'RTS-EMERGENCY hurricane-response planning scenario with practice situation feeds. Delete this folder when you no longer need it.', true);
  if (s.scenarioTrucking === 'rts-trucking') add('scenarios/rts-trucking', 'RTS-TRUCKING fleet tracking scenario with practice telematics APIs. Delete this folder when you no longer need it.', true);
  add('e2e', 'Playwright end-to-end tests for the stack.');
  add('scripts/win', 'Windows .bat launchers (install, start, test).');
  return m;
}
