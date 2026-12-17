import { needsBackend, withDefaults } from './questions';
import type { AnswerMap, CategoryId, LayoutId, Recommendation, StackSelection } from './types';

type Pick = [value: string, reason: string];

/**
 * Turns wizard answers into the recommended stack. Pure function: same answers, same stack.
 * Unanswered questions are filled with their defaults first.
 */
export function recommend(input: AnswerMap): Recommendation {
  const a = withDefaults(input);
  const is3d = a.visualization !== 'none';
  const backend = needsBackend(a);
  const multiUser = a.users === 'multi-user-separate' || a.users === 'multi-user-live';
  const live = a.users === 'multi-user-live';
  const sso = backend && a.auth === 'sso';
  const roles = sso && a.roles === 'yes';
  const uploads = is3d && a.modelUploads === 'yes';
  const feed = a.externalData === 'poll' || a.externalData === 'stream';

  // A database is chosen when the data is relational/multi-user; simple single-user server
  // storage stays as lightweight JSON files.
  const database = backend && (multiUser || uploads || roles);

  const picks: Record<CategoryId, Pick> = {
    frontend: ['react', 'React is the default UI framework.'],
    buildTool: ['vite', 'Vite is the default dev server and bundler.'],
    renderer3d: is3d
      ? ['r3f', 'You need a 3D view; React Three Fiber fits a React application best.']
      : ['none', 'You said no 3D is needed.'],
    cameraControls: !is3d
      ? ['none', 'No 3D view.']
      : a.sceneScale === 'region'
        ? ['map', 'A large outdoor area is easiest to explore by panning across the ground, like a map.']
        : ['orbit', 'Objects, rooms and sites are easiest to inspect by orbiting around them.'],
    backend: backend
      ? ['node-fastify', backendReason(a)]
      : ['none', 'Single user, data kept in the browser, no uploads or external feeds — no server needed.'],
    realtime: live
      ? ['websocket', 'Users share the same live data, so the server pushes every change to everyone.']
      : feed
        ? ['websocket', 'External feed updates are pushed from the server to the browser as they arrive.']
        : ['none', 'No live data has to reach the browser.'],
    storage: !backend
      ? a.persistence === 'session'
        ? ['none', 'You chose to start fresh every session.']
        : ['local-storage', 'Single-user data is saved in this browser.']
      : database
        ? ['server-database', 'Multi-user data is stored as JSON documents in the database.']
        : ['server-json-file', 'Server storage for one user only needs lightweight JSON files.'],
    database: database
      ? ['sqlite-drizzle', "SQLite is built into Node.js, so there is nothing to install; Drizzle ORM keeps the code portable to PostgreSQL or MySQL later."]
      : ['none', 'Nothing here needs a relational database.'],
    auth: sso
      ? ['oidc', 'You want organization single sign-on.']
      : ['none', backend ? 'You chose no sign-in.' : 'No server, so no sign-in.'],
    identityProvider: sso
      ? ['keycloak', 'Keycloak runs locally in Docker so sign-in can be tested end to end. Switch to Entra ID or Auth0 for production.']
      : ['none', 'No sign-in.'],
    authorization: roles
      ? ['rbac', 'Different users need different permissions: viewer, operator and admin roles from the sign-in token.']
      : ['none', sso ? 'Every signed-in user can do everything.' : 'No sign-in.'],
    assetStorage: !is3d
      ? ['none', 'No 3D view.']
      : uploads
        ? ['server-upload', 'Users upload .glb models, which the server stores and serves.']
        : ['bundled', 'Models ship with the application.'],
    meshCompression: !is3d
      ? ['none', 'No 3D view.']
      : a.targetDevices === 'mobile'
        ? ['draco', 'Phones and slow networks benefit most from the smallest possible downloads.']
        : ['meshopt', 'Meshopt decodes almost instantly and keeps files small on desktops and laptops.'],
    textureCompression: ['none', is3d
      ? 'KTX2 GPU texture compression is planned; textures are left as-is in this build.'
      : 'No 3D view.'],
    externalFeed: feed
      ? a.externalData === 'poll'
        ? ['rest-poll', 'A server-side adapter polls the external API so its credentials stay off the browser.']
        : ['stream', 'A server-side adapter subscribes to the external stream.']
      : ['none', 'No external system.'],
    unitTesting: ['vitest', 'Every generated project includes unit tests for its stack.'],
    e2eTesting: ['playwright', 'Every generated project includes end-to-end browser tests.'],
    sanityScenario: is3d && a.scenario === 'rts-silicon'
      ? ['rts-silicon', 'RTS-SILICON exercises every selected component so you can prove the stack works, then delete it.']
      : ['none', is3d ? 'Not the scenario you chose (add it here if you want more than one).' : 'It needs a 3D view.'],
    scenarioTrucking: is3d && a.scenario === 'rts-trucking'
      ? ['rts-trucking', 'RTS-TRUCKING shows a live fleet on a real map, fed by practice telematics APIs that run where your stack runs them.']
      : ['none', is3d ? 'Not the scenario you chose (add it here if you want more than one).' : 'It needs the 3D view (its map can also be shown flat).'],
    scenarioEmergency: is3d && a.scenario === 'rts-emergency'
      ? ['rts-emergency', 'RTS-EMERGENCY plans and deconflicts emergency missions on a real map, fed by practice situation feeds.']
      : ['none', is3d ? 'Not the scenario you chose (add it here if you want more than one).' : 'It needs the 3D view (its map can also be shown flat).'],
  };

  const selection = {} as StackSelection;
  const rationale = {} as Record<CategoryId, string>;
  for (const [id, [value, reason]] of Object.entries(picks) as [CategoryId, Pick][]) {
    selection[id] = value;
    rationale[id] = reason;
  }

  const [layout, layoutRationale] = recommendLayout(a);
  return { selection, rationale, layout, layoutRationale };
}

function backendReason(a: AnswerMap): string {
  const reasons: string[] = [];
  if (a.users === 'multi-user-separate' || a.users === 'multi-user-live') reasons.push('several users share the application');
  if (a.persistence === 'server') reasons.push('you want data saved on a server');
  if (a.externalData === 'poll' || a.externalData === 'stream') reasons.push('an external feed must be read server-side');
  if (a.modelUploads === 'yes' && a.visualization !== 'none') reasons.push('uploaded models need storage');
  return `A backend is needed because ${reasons.join(', ')}.`;
}

function recommendLayout(a: AnswerMap): [LayoutId, string] {
  if (a.externalData === 'poll' || a.externalData === 'stream') {
    return ['topbar-bottompanel', 'Live external data fits a bottom panel for the event log or table.'];
  }
  if (a.visualization === 'primary' && a.sceneScale === 'object') {
    return ['immersive-hud', 'A single object as the main workspace suits a full-screen view.'];
  }
  if (a.visualization === 'primary' && a.users === 'single-device') {
    return ['immersive-hud', 'The 3D view is the main workspace for a single user.'];
  }
  return ['sidebar-inspector', 'Lists and item details sit naturally beside the 3D view.'];
}
