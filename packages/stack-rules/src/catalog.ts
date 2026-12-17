import type { CategoryId, ComponentCategory, ComponentOption } from './types';

const PLANNED = 'Planned — not included in this build';

const R3D = ['r3f', 'threejs', 'babylon'] as const;
const NODE = ['node-fastify'] as const;

/**
 * Every component the generator knows about. Unavailable options still appear in the
 * override dropdowns (greyed out) so the roadmap is visible to the developer.
 */
export const CATALOG: readonly ComponentCategory[] = [
  {
    id: 'frontend',
    label: 'Frontend framework',
    group: 'Client',
    description: 'UI framework for the web shell.',
    options: [
      { value: 'react', label: 'React 19 + TypeScript', description: 'Default UI framework.', available: true },
      { value: 'vue', label: 'Vue 3 + TypeScript', description: 'Alternative UI framework.', available: false, unavailableReason: PLANNED },
      { value: 'svelte', label: 'Svelte 5 + TypeScript', description: 'Alternative UI framework.', available: false, unavailableReason: PLANNED },
    ],
  },
  {
    id: 'buildTool',
    label: 'Build tool',
    group: 'Client',
    description: 'Dev server and production bundler.',
    options: [{ value: 'vite', label: 'Vite', description: 'Fast dev server with hot reload.', available: true }],
  },
  {
    id: 'renderer3d',
    label: '3D engine',
    group: '3D',
    description: 'Renders the 3D viewport.',
    options: [
      { value: 'r3f', label: 'React Three Fiber (three.js)', description: 'Declarative three.js for React. Default.', available: true },
      { value: 'threejs', label: 'Three.js (vanilla)', description: 'Imperative three.js with a React host component.', available: false, unavailableReason: PLANNED },
      { value: 'babylon', label: 'Babylon.js', description: 'Full-featured engine with built-in inspector.', available: false, unavailableReason: PLANNED },
      { value: 'none', label: 'None (2D only)', description: 'No 3D viewport.', available: true, isNone: true },
    ],
  },
  {
    id: 'cameraControls',
    label: 'Camera navigation',
    group: '3D',
    description: 'How the user moves around the scene.',
    options: [
      { value: 'orbit', label: 'Orbit (rotate around a target)', description: 'Best for objects, rooms and sites.', available: true, requires: { renderer3d: R3D } },
      { value: 'map', label: 'Map (pan across a ground plane)', description: 'Best for large areas, routes and fleets.', available: true, requires: { renderer3d: R3D } },
      { value: 'none', label: 'None', description: 'No camera controls.', available: true, isNone: true },
    ],
  },
  {
    id: 'backend',
    label: 'Backend server',
    group: 'Server',
    description: 'API server for shared data, uploads, sign-in and integrations.',
    options: [
      { value: 'node-fastify', label: 'Node.js + Fastify', description: 'TypeScript API server. Default backend.', available: true },
      { value: 'node-express', label: 'Node.js + Express', description: 'Alternative Node HTTP framework.', available: false, unavailableReason: PLANNED },
      { value: 'none', label: 'None (frontend only)', description: 'Static web app, no server.', available: true, isNone: true },
    ],
  },
  {
    id: 'realtime',
    label: 'Real-time sync',
    group: 'Server',
    description: 'Pushes shared state to every connected user.',
    options: [
      { value: 'websocket', label: 'WebSocket (server-authoritative)', description: 'Server owns state; all users see the same live state.', available: true, requires: { backend: NODE } },
      { value: 'none', label: 'None', description: 'No live updates between users.', available: true, isNone: true },
    ],
  },
  {
    id: 'storage',
    label: 'State storage',
    group: 'Data',
    description: 'Where scene state (lightweight JSON) is saved.',
    options: [
      { value: 'local-storage', label: 'Browser localStorage', description: 'Saved in this browser only.', available: true },
      { value: 'server-json-file', label: 'Server JSON files', description: 'Saved as JSON files by the backend.', available: true, requires: { backend: NODE } },
      { value: 'server-database', label: 'Server database', description: 'Saved as JSON documents in the database.', available: true, requires: { backend: NODE, database: ['sqlite-drizzle', 'postgres-drizzle'] } },
      { value: 'none', label: 'None (in memory)', description: 'Nothing is saved between sessions.', available: true, isNone: true },
    ],
  },
  {
    id: 'database',
    label: 'Database',
    group: 'Data',
    description: 'Relational database behind an ORM so the engine can be swapped later.',
    options: [
      { value: 'sqlite-drizzle', label: 'SQLite + Drizzle ORM', description: "Built into Node.js — nothing to install. Drizzle also supports PostgreSQL and MySQL.", available: true, requires: { backend: NODE } },
      { value: 'postgres-drizzle', label: 'PostgreSQL + Drizzle ORM', description: 'Production database server.', available: false, unavailableReason: PLANNED },
      { value: 'none', label: 'None', description: 'No database.', available: true, isNone: true },
    ],
  },
  {
    id: 'auth',
    label: 'Authentication',
    group: 'Security',
    description: 'How users sign in.',
    options: [
      { value: 'oidc', label: 'OIDC single sign-on', description: 'Organization sign-in via an OpenID Connect provider.', available: true, requires: { backend: NODE, identityProvider: ['keycloak', 'entra', 'auth0', 'generic-oidc'] } },
      { value: 'local-accounts', label: 'App-managed accounts', description: 'Usernames and passwords stored by the app.', available: false, unavailableReason: PLANNED },
      { value: 'none', label: 'None', description: 'No sign-in.', available: true, isNone: true },
    ],
  },
  {
    id: 'identityProvider',
    label: 'Identity provider',
    group: 'Security',
    description: 'The OIDC provider the app is configured for.',
    options: [
      { value: 'keycloak', label: 'Keycloak (local Docker)', description: 'Runs locally in Docker; fully testable. Default.', available: true, requires: { auth: ['oidc'] } },
      { value: 'entra', label: 'Microsoft Entra ID', description: 'Needs an Azure app registration.', available: true, requires: { auth: ['oidc'] } },
      { value: 'auth0', label: 'Auth0', description: 'Needs an Auth0 tenant.', available: true, requires: { auth: ['oidc'] } },
      { value: 'generic-oidc', label: 'Other OIDC provider', description: 'Any standards-compliant provider.', available: true, requires: { auth: ['oidc'] } },
      { value: 'none', label: 'None', description: 'No provider.', available: true, isNone: true },
    ],
  },
  {
    id: 'authorization',
    label: 'Authorization',
    group: 'Security',
    description: 'What signed-in users are allowed to do.',
    options: [
      { value: 'rbac', label: 'Role-based (viewer / operator / admin)', description: 'Roles come from the identity provider token.', available: true, requires: { auth: ['oidc'] } },
      { value: 'none', label: 'None (all users equal)', description: 'Every user can do everything.', available: true, isNone: true },
    ],
  },
  {
    id: 'assetStorage',
    label: '3D asset source',
    group: 'Assets',
    description: 'Where .glb models come from.',
    options: [
      { value: 'bundled', label: 'Bundled with the app', description: 'Models ship in the frontend build.', available: true },
      { value: 'server-upload', label: 'Bundled + user uploads', description: 'Users upload .glb files to the server at runtime.', available: true, requires: { backend: NODE } },
      { value: 'none', label: 'None', description: 'No 3D assets.', available: true, isNone: true },
    ],
  },
  {
    id: 'meshCompression',
    label: 'Mesh compression',
    group: 'Assets',
    description: 'Geometry compression applied by the asset pipeline.',
    options: [
      { value: 'meshopt', label: 'Meshopt', description: 'Very fast decode, good size. Best for desktops and laptops.', available: true, requires: { renderer3d: R3D } },
      { value: 'draco', label: 'Draco', description: 'Smallest geometry, slower decode. Best for slow networks / phones.', available: true, requires: { renderer3d: R3D } },
      { value: 'none', label: 'None', description: 'Uncompressed geometry.', available: true, isNone: true },
    ],
  },
  {
    id: 'textureCompression',
    label: 'Texture compression',
    group: 'Assets',
    description: 'GPU texture compression applied by the asset pipeline.',
    options: [
      { value: 'ktx2', label: 'KTX2 / Basis Universal', description: 'GPU-compressed textures (WASM encoder, no OS-specific tools).', available: false, unavailableReason: 'Not in the initial build' },
      { value: 'none', label: 'None', description: 'Textures left as-is.', available: true, isNone: true },
    ],
  },
  {
    id: 'externalFeed',
    label: 'External data feed',
    group: 'Integration',
    description: 'Server-side adapter that ingests data from another system.',
    options: [
      { value: 'rest-poll', label: 'REST polling adapter', description: 'Polls an HTTP API on an interval.', available: true, requires: { backend: NODE, realtime: ['websocket'] } },
      { value: 'stream', label: 'Push stream adapter', description: 'Subscribes to a Server-Sent Events stream.', available: true, requires: { backend: NODE, realtime: ['websocket'] } },
      { value: 'none', label: 'None', description: 'No external data.', available: true, isNone: true },
    ],
  },
  {
    id: 'unitTesting',
    label: 'Unit testing',
    group: 'Quality',
    description: 'Unit and component tests.',
    options: [{ value: 'vitest', label: 'Vitest + Testing Library', description: 'Fast unit and React component tests.', available: true }],
  },
  {
    id: 'e2eTesting',
    label: 'End-to-end testing',
    group: 'Quality',
    description: 'Browser tests of the whole stack.',
    options: [{ value: 'playwright', label: 'Playwright', description: 'Drives a real browser against the running app.', available: true }],
  },
  {
    id: 'sanityScenario',
    label: 'Sanity-check scenario',
    group: 'Sanity check',
    description: 'Self-contained module that exercises the whole stack. Delete the folder when you start your own app.',
    options: [
      { value: 'rts-silicon', label: 'RTS-SILICON', description: 'Silicon harvesters, a refinery and units that use every selected component.', available: true, requires: { renderer3d: R3D } },
      { value: 'none', label: 'Exclude', description: 'Plain viewer with the sample model only.', available: true, isNone: true },
    ],
  },
  {
    id: 'scenarioTrucking',
    label: 'Fleet tracking scenario',
    group: 'Sanity check',
    description: 'A dispatcher’s live view of a simulated US truck fleet on a real map, with practice data APIs. Delete the folder when you start your own app.',
    options: [
      { value: 'rts-trucking', label: 'RTS-TRUCKING', description: 'Live fleet map (2D/3D, street or satellite), safety flags and incident logging, served by practice telematics APIs.', available: true, requires: { renderer3d: R3D } },
      { value: 'none', label: 'Exclude', description: 'No fleet tracking scenario.', available: true, isNone: true },
    ],
  },
  {
    id: 'scenarioEmergency',
    label: 'Emergency coordination scenario',
    group: 'Sanity check',
    description: 'Hurricane-aftermath mission planning: routes and areas with altitude and time windows, conflicts, live data feeds.',
    options: [
      { value: 'rts-emergency', label: 'RTS-EMERGENCY', description: 'Plan and deconflict air and ground missions after a hurricane, on a 2D/3D map with live practice feeds.', available: true, requires: { renderer3d: R3D } },
      { value: 'none', label: 'Exclude', description: 'No emergency coordination scenario.', available: true, isNone: true },
    ],
  },
];

export function getCategory(id: CategoryId): ComponentCategory {
  const category = CATALOG.find((c) => c.id === id);
  if (!category) throw new Error(`Unknown category: ${id}`);
  return category;
}

export function getOption(categoryId: CategoryId, value: string): ComponentOption | undefined {
  return getCategory(categoryId).options.find((o) => o.value === value);
}

export function noneValue(categoryId: CategoryId): string | undefined {
  return getCategory(categoryId).options.find((o) => o.isNone)?.value;
}
