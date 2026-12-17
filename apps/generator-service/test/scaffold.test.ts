import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { buildProjectSpec, recommend, withDefaults, type AnswerMap, type LayoutId, type StackSelection } from '@web3d/stack-rules';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { listDirectories } from '../src/fs-browse';
import { appConfigTs, IMPLEMENTED_MODULES, rootPackageJson, titleFromName, webPackageJson, webViteConfig } from '../src/scaffold/generated';
import { planFiles, type GeneratedFile } from '../src/scaffold/plan';
import { fillTokens, isBinaryPath } from '../src/scaffold/templates';
import { TargetError, safeJoin, writeProject } from '../src/scaffold/write';

const spec = (answers: AnswerMap = {}, layout?: LayoutId, overrides: Partial<StackSelection> = {}) => {
  const a = withDefaults(answers);
  const r = recommend(a);
  return buildProjectSpec({ projectName: 'demo-app', layout: layout ?? r.layout, selection: { ...r.selection, ...overrides }, answers: a });
};
const text = (files: GeneratedFile[], p: string) => {
  const f = files.find((x) => x.path === p);
  if (!f) throw new Error(`missing ${p}`);
  return typeof f.content === 'string' ? f.content : new TextDecoder().decode(f.content);
};
const paths = (files: GeneratedFile[]) => files.map((f) => f.path);

describe('planFiles — 3D default stack', () => {
  const files = planFiles(spec());

  it('writes root files, every implemented module and a README for modules not implemented yet', () => {
    const p = paths(files);
    for (const f of ['project.spec.json', 'README.md', '.gitignore', 'package.json', 'vitest.config.ts', 'playwright.config.ts', 'tsconfig.base.json', '.gitattributes']) expect(p).toContain(f);
    for (const f of ['apps/web/src/App.tsx', 'apps/web/src/app.config.ts', 'apps/web/vite.config.ts', 'packages/core/src/store.ts', 'packages/storage/src/autosave.ts', 'packages/engine-r3f/src/components/Viewport.tsx', 'e2e/viewport.spec.ts', 'e2e/fixtures/scenario-probe/index.tsx', 'scripts/win/install.bat']) expect(p).toContain(f);
    expect(p).toContain('scenarios/rts-silicon/README.md');
  });

  it('includes the RTS-SILICON scenario, the Meshy tool and its batch file', () => {
    const p = paths(files);
    for (const f of ['scenarios/rts-silicon/src/index.tsx', 'scenarios/rts-silicon/src/sim/step.ts', 'scenarios/rts-silicon/assets/meshy-prompts.json', 'tools/meshy/src/generate.ts', 'scripts/win/generate-models.bat', 'scripts/typecheck-scenarios.mjs']) expect(p).toContain(f);
    expect(JSON.parse(text(files, 'package.json')).scripts.models).toBe('npm run generate -w @app/meshy --');
    expect(text(files, '.gitignore')).toContain('.meshy-state.json');
    const generator = text(files, 'tools/meshy/src/generate.ts');
    expect(generator).toContain('process.env.MESHY_API_KEY');
    expect(generator).not.toMatch(/__MESH_COMPRESSION__/);
  });

  it('includes RTS-TRUCKING with the map package, its runtime and the Interstate data', () => {
    const files = planFiles(spec({ scenario: 'rts-trucking' }));
    const p = paths(files);
    for (const f of ['packages/geo/src/GeoMap.tsx', 'packages/geo/data/us-states.json', 'packages/geo/test/geo.test.ts', 'scenarios/rts-trucking/runtime/index.ts', 'scenarios/rts-trucking/runtime/fleet.ts', 'scenarios/rts-trucking/data/interstates.json', 'scenarios/rts-trucking/src/ui/panels.tsx'])
      expect(p).toContain(f);
    expect(text(files, 'vitest.config.ts')).toContain('packages/geo');
    expect(JSON.parse(text(files, 'package.json')).scripts.typecheck).toContain('tsc -p packages/geo');
    const readme = text(files, 'README.md');
    expect(readme).toContain('## RTS-TRUCKING fleet tracking scenario');
    expect(readme).toContain('running in the browser (this project has no server)');
    expect(p.some((x) => x.startsWith('scenarios/rts-silicon/'))).toBe(false);
    const without = planFiles(spec());
    expect(paths(without).some((x) => x.startsWith('scenarios/rts-trucking/') || x.startsWith('packages/geo/'))).toBe(false);
    expect(text(without, 'README.md')).not.toContain('RTS-TRUCKING');
  });

  it('includes RTS-EMERGENCY with its runtime and the map package, and combinations chosen on the review screen', () => {
    const files = planFiles(spec({ scenario: 'rts-emergency' }));
    const p = paths(files);
    for (const f of ['scenarios/rts-emergency/runtime/situation.ts', 'scenarios/rts-emergency/src/plan.ts', 'scenarios/rts-emergency/src/view/EmergencyMap.tsx', 'packages/geo/src/GeoMap.tsx']) expect(p).toContain(f);
    expect(text(files, 'README.md')).toContain('## RTS-EMERGENCY coordination scenario');
    const all = planFiles(spec({}, undefined, { scenarioTrucking: 'rts-trucking', scenarioEmergency: 'rts-emergency' }));
    for (const dir of ['scenarios/rts-silicon/', 'scenarios/rts-trucking/', 'scenarios/rts-emergency/']) expect(paths(all).some((x) => x.startsWith(dir))).toBe(true);
    const none = planFiles(spec({ scenario: 'none' }));
    expect(paths(none).some((x) => x.startsWith('scenarios/rts-') || x.startsWith('packages/geo/') || x.startsWith('tools/meshy/'))).toBe(false);
  });

  it('serves the fleet API from apps/server and keeps scenario records in the database when there is one', () => {
    const full = planFiles(spec({ users: 'multi-user-live', modelUploads: 'yes', scenario: 'rts-trucking' }));
    expect(text(full, 'apps/server/src/services.ts')).toContain('dbScenarioData(database.db, id)');
    expect(paths(full)).toContain('apps/server/src/db-scenario-data.ts');
    expect(text(full, 'README.md')).toContain('/api/scenarios/rts-trucking/vehicles');
    const json = planFiles(spec({ users: 'single-device', persistence: 'server' }));
    expect(text(json, 'apps/server/src/services.ts')).toContain('jsonScenarioData(dataDir, id)');
    expect(text(json, 'apps/server/src/services.ts')).toContain('startScenarioRuntimes(runtimes, { hub: null');
  });

  it('typechecks optional scenarios without naming them, so deleting one keeps the scripts working', () => {
    const scripts = JSON.parse(text(files, 'package.json')).scripts as Record<string, string>;
    expect(scripts.typecheck).toContain('node scripts/typecheck-scenarios.mjs');
    expect(scripts.typecheck).not.toContain('rts-silicon');
    for (const f of files.filter((x) => !x.path.startsWith('scenarios/') && !x.path.startsWith('tools/meshy/') && x.path !== 'README.md' && x.path !== 'scripts/win/generate-models.bat'))
      // No code outside a scenario imports from it (comments may mention it).
      if (typeof f.content === 'string') expect(f.content, f.path).not.toMatch(/(from|import\()\s*['"][^'"]*(scenario-rts-|scenarios\/rts-)/);
  });

  it('uses the 3D main view and ships the sample model as binary', () => {
    expect(text(files, 'apps/web/src/viewport/index.tsx')).toContain('@app/engine-r3f');
    const glb = files.find((f) => f.path === 'apps/web/public/models/sample-truck.glb')!;
    expect(glb.content).toBeInstanceOf(Uint8Array);
    expect(new TextDecoder().decode((glb.content as Uint8Array).subarray(0, 4))).toBe('glTF');
  });

  it('fills project tokens in templates', () => {
    expect(text(files, 'apps/web/index.html')).toContain('<title>Demo App</title>');
    expect(text(files, 'packages/storage/src/local-storage.ts')).toContain("'demo-app:scene:'");
    for (const f of files) if (typeof f.content === 'string') expect(f.content, f.path).not.toMatch(/__PROJECT_[A-Z]+__/);
  });

  it('keeps Windows batch files with CRLF line endings', () => {
    expect(text(files, 'scripts/win/install.bat')).toContain('\r\n');
  });

  it('uses forward-slash relative paths only and never lists a file twice', () => {
    for (const f of files) expect(f.path).not.toMatch(/\\|^\/|\.\./);
    expect(new Set(paths(files)).size).toBe(files.length);
  });

  it('never ships template build output or the word "game"', () => {
    for (const f of files) {
      expect(f.path).not.toMatch(/node_modules|\/dist\//);
      if (typeof f.content === 'string') expect(f.content.toLowerCase(), f.path).not.toMatch(/\bgam(e|es|ing)\b|multiplayer/);
    }
  });
});

describe('planFiles — 2D stack', () => {
  const files = planFiles(spec({ visualization: 'none' }));
  it('omits the engine, the sample model and engine imports', () => {
    const p = paths(files);
    expect(p.some((x) => x.startsWith('packages/engine-r3f/'))).toBe(false);
    expect(p).not.toContain('apps/web/public/models/sample-truck.glb');
    expect(text(files, 'apps/web/src/viewport/index.tsx')).not.toContain('engine-r3f');
    expect(text(files, 'apps/web/package.json')).not.toContain('engine-r3f');
    expect(text(files, 'apps/web/vite.config.ts')).not.toContain('engineAssets');
    expect(text(files, 'package.json')).not.toContain('packages/engine-r3f');
  });
});

describe('planFiles — server stacks', () => {
  it('JSON-file server: server + JSON store, no database, no uploads', () => {
    const files = planFiles(spec({ users: 'single-device', persistence: 'server' }));
    const p = paths(files);
    expect(p).toContain('apps/server/src/app.ts');
    expect(p).toContain('apps/server/src/json-file-store.ts');
    expect(p).not.toContain('apps/server/src/db-scene-store.ts');
    expect(p.some((x) => x.startsWith('packages/db/'))).toBe(false);
    expect(p).not.toContain('apps/server/src/routes/assets.ts');
    expect(text(files, 'apps/server/src/services.ts')).toContain('new JsonFileSceneStore');
    expect(text(files, 'apps/server/src/server.config.ts')).toContain("sceneStorage: 'json-file'");
    const serverPkg = JSON.parse(text(files, 'apps/server/package.json'));
    expect(serverPkg.dependencies['@app/db']).toBeUndefined();
    expect(serverPkg.dependencies['@fastify/multipart']).toBeUndefined();
  });

  it('database + uploads: db package, db store, asset routes with the database index', () => {
    const files = planFiles(spec({ users: 'multi-user-live', modelUploads: 'yes' }));
    const p = paths(files);
    for (const f of ['packages/db/src/schema.ts', 'packages/db/migrations/0000_init.sql', 'apps/server/src/db-scene-store.ts', 'apps/server/src/routes/assets.ts', 'apps/server/src/assets/db-index.ts', 'tools/asset-pipeline/src/optimize.ts']) expect(p).toContain(f);
    const services = text(files, 'apps/server/src/services.ts');
    expect(services).toContain('new DbSceneStore');
    expect(services).toContain('new DbAssetIndex');
    expect(text(files, 'apps/web/src/app.config.ts')).toContain('assetUploads: true');
  });

  it('uploads without a database use the JSON asset index and leave out database code', () => {
    const files = planFiles(spec({ users: 'multi-user-live', modelUploads: 'yes' }, undefined, { database: 'none', storage: 'server-json-file' }));
    const p = paths(files);
    expect(p).not.toContain('apps/server/src/assets/db-index.ts');
    expect(p).not.toContain('apps/server/test/db-index.test.ts');
    expect(text(files, 'apps/server/src/services.ts')).toContain('new JsonAssetIndex');
  });

  it('proxies /api in dev and preview, runs both processes and starts the API for e2e tests', () => {
    const files = planFiles(spec({ users: 'multi-user-live' }));
    expect(text(files, 'apps/web/vite.config.ts')).toContain("proxy: api");
    const root = JSON.parse(text(files, 'package.json'));
    expect(root.scripts.dev).toContain('concurrently');
    expect(root.scripts.serve).toBe('npm run start -w @app/server');
    expect(root.devDependencies.concurrently).toBeDefined();
    const pw = text(files, 'playwright.config.ts');
    expect(pw).toContain("E2E_RESET_DATA: 'true'");
    expect(pw).toContain('API_PROXY_TARGET');
    expect(text(files, 'scripts/win/build.bat')).toContain('http://127.0.0.1:3001');
  });

  it('frontend-only stacks have no proxy, no server process and preview on 4173', () => {
    const files = planFiles(spec());
    expect(text(files, 'apps/web/vite.config.ts')).not.toContain('proxy');
    expect(text(files, 'playwright.config.ts')).not.toContain('API_PORT');
    expect(text(files, 'scripts/win/build.bat')).toContain('http://127.0.0.1:4173');
    expect(text(files, 'tools/asset-pipeline/src/cli.ts')).toContain("flags.mesh ?? 'meshopt'");
  });
});

describe('planFiles — multi-user, sign-in and feeds', () => {
  const tracking = () =>
    planFiles(spec({ visualization: 'secondary', sceneScale: 'region', users: 'multi-user-live', externalData: 'poll', auth: 'sso', roles: 'yes' }));

  it('includes the realtime, auth and feeds packages, server overlays, Keycloak and the test provider', () => {
    const p = paths(tracking());
    for (const f of [
      'packages/realtime/src/hub.ts',
      'packages/realtime/src/client.ts',
      'packages/auth/src/server.ts',
      'packages/auth/src/browser.ts',
      'packages/feeds/src/adapters.ts',
      'apps/server/src/routes/live.ts',
      'apps/server/src/auth.ts',
      'apps/server/src/feed-service.ts',
      'apps/server/src/routes/mock-feed.ts',
      'infra/keycloak/docker-compose.yml',
      'infra/keycloak/realm-app.json',
      'e2e/fixtures/mock-oidc.ts',
      'e2e/run-with-keycloak.mjs',
      'scripts/win/start-keycloak.bat',
    ])
      expect(p, f).toContain(f);
  });

  it('wires the live hub, sign-in check, role mapping and feed into services.ts', () => {
    const services = text(tracking(), 'apps/server/src/services.ts');
    expect(services).toContain('new LiveHub');
    expect(services).toContain('setupAuth(');
    expect(services).toContain("can(req.user.role, 'edit')");
    expect(services).toContain('new RestPollAdapter');
    expect(services).toContain('startFeed(');
  });

  it('uses the sign-in session and live client in the web app', () => {
    const files = tracking();
    expect(text(files, 'apps/web/src/session.ts')).toContain('startBrowserSession');
    expect(text(files, 'apps/web/src/live.ts')).toContain('new LiveClient');
    const cfg = text(files, 'apps/web/src/app.config.ts');
    for (const flag of ['realtime: true', 'auth: true', 'rbac: true', 'externalFeed: true']) expect(cfg).toContain(flag);
    expect(text(files, 'apps/web/vite.config.ts')).toContain('ws: true');
  });

  it('starts the test OIDC provider for e2e and points the server at it', () => {
    const pw = text(tracking(), 'playwright.config.ts');
    expect(pw).toContain('e2e/fixtures/mock-oidc.ts');
    expect(pw).toContain("OIDC_ISSUER: keycloak ? 'http://localhost:8080/realms/app' : 'http://127.0.0.1:4499'");
  });

  it('fills the project title into the Keycloak realm', () => {
    const realm = JSON.parse(text(tracking(), 'infra/keycloak/realm-app.json'));
    expect(realm.clients[0].clientId).toBe('web-app');
    expect(realm.clients[0].name).toBe('Demo App');
    expect(realm.users.map((u: { username: string }) => u.username)).toEqual(['viewer', 'operator', 'admin']);
  });

  it('documents multi-user, sign-in, roles, Keycloak and the feed', () => {
    const readme = text(tracking(), 'README.md');
    for (const h of ['## Multi-user sync', '## Sign-in and roles', '## External data feed', 'start-keycloak.bat', 'npm run test:e2e:keycloak']) expect(readme).toContain(h);
  });

  it('multi-user without sign-in uses guests and no auth code', () => {
    const files = planFiles(spec({ users: 'multi-user-live', auth: 'none' }));
    const p = paths(files);
    expect(p.some((x) => x.startsWith('packages/auth/'))).toBe(false);
    expect(p).not.toContain('e2e/fixtures/mock-oidc.ts');
    expect(p).not.toContain('scripts/win/start-keycloak.bat');
    expect(text(files, 'apps/server/src/services.ts')).toContain('guestUser()');
    expect(text(files, 'apps/web/src/session.ts')).not.toContain('@app/auth');
  });

  it('sign-in with Entra ID leaves out Keycloak files', () => {
    const files = planFiles(spec({ users: 'multi-user-live', auth: 'sso' }, undefined, { identityProvider: 'entra' }));
    const p = paths(files);
    expect(p.some((x) => x.startsWith('infra/keycloak/'))).toBe(false);
    expect(p).not.toContain('e2e/run-with-keycloak.mjs');
    expect(text(files, 'apps/server/src/server.config.ts')).toContain('login.microsoftonline.com');
  });

  it('frontend-only stacks get the no-op session and live files', () => {
    const files = planFiles(spec());
    expect(text(files, 'apps/web/src/live.ts')).toContain('return null');
    expect(text(files, 'apps/web/src/session.ts')).toContain('required: false');
  });
});

describe('generated config files', () => {
  it('writes the chosen layout, camera, compression and storage into app.config.ts', () => {
    const cfg = appConfigTs(spec({ sceneScale: 'region', targetDevices: 'mobile' }, 'topbar-bottompanel'));
    expect(cfg).toContain("layout: 'topbar-bottompanel'");
    expect(cfg).toContain("cameraControls: 'map'");
    expect(cfg).toContain("meshCompression: 'draco'");
    expect(cfg).toContain("storage: 'local-storage'");
    expect(cfg).toContain('is3d: true');
  });

  it('maps a camera override of none through to the config', () => {
    expect(appConfigTs(spec({}, undefined, { cameraControls: 'none' }))).toContain("cameraControls: 'none'");
  });

  it('produces valid package.json files with workspaces and test scripts', () => {
    const root = JSON.parse(rootPackageJson(spec()));
    expect(root.workspaces).toEqual(['apps/*', 'packages/*', 'tools/*', 'scenarios/*']);
    expect(root.scripts['test:all']).toBeDefined();
    expect(root.scripts.typecheck).toContain('tsc -p packages/engine-r3f');
    const web = JSON.parse(webPackageJson(spec()));
    expect(web.dependencies['@app/engine-r3f']).toBe('*');
    expect(webViteConfig(spec())).toContain('engineAssets()');
  });

  it('builds titles from project names', () => {
    expect(titleFromName('truck-tracker-2')).toBe('Truck Tracker 2');
  });
});

describe('README', () => {
  it('explains install, run scripts, the stack and the tracking example', () => {
    const readme = text(planFiles(spec()), 'README.md');
    expect(readme).toContain('scripts\\win\\install.bat');
    expect(readme).toContain('React Three Fiber');
    expect(readme).toContain('runtime/index.ts');
    expect(readme).toContain('**Scenario** menu');
    expect(readme).toContain('delete the `scenarios/rts-silicon`');
  });

  it('has no modules left for a later version and mentions Docker only for Keycloak', () => {
    const tracking = text(planFiles(spec({ users: 'multi-user-live', auth: 'sso' })), 'README.md');
    expect(tracking).toContain('Docker Desktop');
    expect(tracking).not.toContain('added by a later web-3d-base version');
    expect(text(planFiles(spec()), 'README.md')).not.toContain('Docker Desktop');
  });

  it('documents RTS-SILICON, CO-OP / VS for multi-user, and Meshy only when the scenario is included', () => {
    const live = text(planFiles(spec({ users: 'multi-user-live', auth: 'none' })), 'README.md');
    expect(live).toContain('**CO-OP**');
    expect(live).toContain('generate-models.bat');
    expect(text(planFiles(spec()), 'README.md')).not.toContain('**CO-OP**');
    const without = planFiles(spec({}, undefined, { sanityScenario: 'none' }));
    expect(text(without, 'README.md')).not.toContain('Meshy');
    for (const f of ['scripts/win/generate-models.bat', 'tools/meshy/src/generate.ts', 'scenarios/rts-silicon/src/index.tsx']) expect(paths(without)).not.toContain(f);
    expect(JSON.parse(text(without, 'package.json')).scripts.models).toBeUndefined();
  });

  it('only lists implemented modules as implemented', () => {
    expect(IMPLEMENTED_MODULES.has('apps/server')).toBe(true);
    expect(IMPLEMENTED_MODULES.has('packages/auth')).toBe(true);
    expect(IMPLEMENTED_MODULES.has('scenarios/rts-silicon')).toBe(true);
    expect(IMPLEMENTED_MODULES.has('tools/meshy')).toBe(true);
  });

  it('documents the server, database and asset pipeline only when present', () => {
    const full = text(planFiles(spec({ users: 'multi-user-live', modelUploads: 'yes' })), 'README.md');
    expect(full).toContain('## Server (apps/server)');
    expect(full).toContain('POST /api/assets');
    expect(full).toContain('## Database (packages/db)');
    expect(full).toContain('npm run optimize-glb');
    const front = text(planFiles(spec()), 'README.md');
    expect(front).not.toContain('## Server');
    expect(front).not.toContain('## Database');
    expect(front).toContain('## Asset pipeline');
  });
});

describe('template helpers', () => {
  it('fills known tokens and leaves unknown ones', () => {
    expect(fillTokens('a __PROJECT_NAME__ __OTHER__', { PROJECT_NAME: 'x' })).toBe('a x __OTHER__');
  });
  it('detects binary files by extension', () => {
    expect(isBinaryPath('a/b.GLB')).toBe(true);
    expect(isBinaryPath('a/b.ts')).toBe(false);
  });
});

describe('safeJoin', () => {
  it('joins normal relative paths', () => {
    expect(safeJoin('/root', 'a/b.txt')).toBe(path.join('/root', 'a', 'b.txt'));
  });
  it.each(['../evil', 'a/../../evil', '/abs', 'a\\..\\evil'])('refuses %s', (p) => {
    expect(() => safeJoin('/root', p)).toThrow(TargetError);
  });
});

describe('writeProject', () => {
  let root: string;
  beforeEach(async () => {
    root = await mkdtemp(path.join(os.tmpdir(), 'web3d-write-'));
  });
  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('writes nested text and binary files', async () => {
    const target = await writeProject(root, 'p', [
      { path: 'a/b/c.txt', content: 'hi' },
      { path: 'bin/x.glb', content: new Uint8Array([1, 2, 3]) },
    ]);
    expect(await readFile(path.join(target, 'a', 'b', 'c.txt'), 'utf8')).toBe('hi');
    expect([...(await readFile(path.join(target, 'bin', 'x.glb')))]).toEqual([1, 2, 3]);
  });

  it('leaves nothing behind when a file path is unsafe', async () => {
    await expect(writeProject(root, 'p', [{ path: 'ok.txt', content: '' }, { path: '../x', content: '' }])).rejects.toThrow(TargetError);
    expect(await readdir(root)).toEqual([]);
  });
});

describe('listDirectories', () => {
  it('reports Windows drives only on win32', async () => {
    expect((await listDirectories(os.tmpdir(), 'linux')).drives).toEqual([]);
  });
  it('has no parent at the filesystem root', async () => {
    expect((await listDirectories(path.parse(os.tmpdir()).root)).parent).toBeNull();
  });
});
