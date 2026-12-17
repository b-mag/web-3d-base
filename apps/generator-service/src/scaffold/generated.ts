import { CATALOG, getLayout, getOption, planModules, type ProjectSpec, type StackSelection } from '@web3d/stack-rules';
import { VERSIONS as V } from './versions';

const json = (value: unknown) => JSON.stringify(value, null, 2) + '\n';

export const is3d = (s: StackSelection) => s.renderer3d !== 'none';
export const hasServer = (s: StackSelection) => s.backend !== 'none';
export const hasDb = (s: StackSelection) => s.database !== 'none';
export const hasUploads = (s: StackSelection) => s.assetStorage === 'server-upload';
export const hasPipeline = (s: StackSelection) => s.assetStorage !== 'none';
export const hasRtsSilicon = (s: StackSelection) => s.sanityScenario === 'rts-silicon';
export const hasRtsTrucking = (s: StackSelection) => s.scenarioTrucking === 'rts-trucking';
export const hasRtsEmergency = (s: StackSelection) => s.scenarioEmergency === 'rts-emergency';
export const hasGeo = (s: StackSelection) => hasRtsTrucking(s) || hasRtsEmergency(s);
export const hasLive = (s: StackSelection) => s.realtime !== 'none';
export const hasAuth = (s: StackSelection) => s.auth !== 'none';
export const hasRbac = (s: StackSelection) => s.authorization === 'rbac';
export const hasFeed = (s: StackSelection) => s.externalFeed !== 'none';
export const hasKeycloak = (s: StackSelection) => s.identityProvider === 'keycloak';
export const MOCK_OIDC_PORT = 4499;

export const SERVER_PORT = 3001;
export const E2E_SERVER_PORT = 3101;
export const serveUrl = (s: StackSelection) => (hasServer(s) ? `http://127.0.0.1:${SERVER_PORT}` : 'http://127.0.0.1:4173');

/** "truck-tracker" -> "Truck Tracker" */
export function titleFromName(name: string): string {
  return name
    .split('-')
    .filter(Boolean)
    .map((w) => w[0]!.toUpperCase() + w.slice(1))
    .join(' ');
}

/** Module folders that have real template code in this generator version. */
export const IMPLEMENTED_MODULES = new Set([
  'apps/web',
  'apps/server',
  'packages/core',
  'packages/storage',
  'packages/engine-r3f',
  'packages/db',
  'tools/asset-pipeline',
  'packages/realtime',
  'packages/auth',
  'packages/feeds',
  'infra/keycloak',
  'scenarios/rts-silicon',
  'tools/meshy',
  'packages/geo',
  'scenarios/rts-trucking',
  'scenarios/rts-emergency',
  'e2e',
  'scripts/win',
]);

/** Folders with a vitest project, in a stable order. */
function testProjects(s: StackSelection): string[] {
  return [
    'packages/core',
    'packages/storage',
    ...(is3d(s) ? ['packages/engine-r3f'] : []),
    ...(hasGeo(s) ? ['packages/geo'] : []),
    ...(hasDb(s) ? ['packages/db'] : []),
    ...(hasPipeline(s) ? ['tools/asset-pipeline'] : []),
    ...(hasLive(s) ? ['packages/realtime'] : []),
    ...(hasAuth(s) ? ['packages/auth'] : []),
    ...(hasFeed(s) ? ['packages/feeds'] : []),
    ...(hasServer(s) ? ['apps/server'] : []),
    'apps/web',
  ];
}

export function rootPackageJson(spec: ProjectSpec): string {
  const s = spec.selection;
  const typecheck = [...[...testProjects(s), 'e2e'].map((p) => `tsc -p ${p}`), 'node scripts/typecheck-scenarios.mjs'].join(' && ');
  const server = hasServer(s);
  return json({
    name: spec.projectName,
    version: '0.1.0',
    private: true,
    type: 'module',
    workspaces: ['apps/*', 'packages/*', 'tools/*', 'scenarios/*'],
    engines: { node: '>=22.13' },
    scripts: {
      dev: server
        ? 'concurrently -k -n server,web -c cyan,magenta "npm run dev -w @app/server" "npm run dev -w @app/web"'
        : 'npm run dev -w @app/web',
      ...(server ? { 'dev:server': 'npm run dev -w @app/server', 'dev:web': 'npm run dev -w @app/web' } : {}),
      build: 'npm run build -w @app/web',
      serve: server ? 'npm run start -w @app/server' : 'npm run preview -w @app/web',
      ...(hasPipeline(s) ? { 'optimize-glb': 'npm run optimize -w @app/asset-pipeline --' } : {}),
      ...(hasDb(s) ? { 'db:generate': 'npm run db:generate -w @app/db' } : {}),
      ...(hasRtsSilicon(s) ? { models: 'npm run generate -w @app/meshy --' } : {}),
      ...(hasKeycloak(s)
        ? {
            'keycloak:start': 'docker compose -f infra/keycloak/docker-compose.yml up -d',
            'keycloak:stop': 'docker compose -f infra/keycloak/docker-compose.yml down',
          }
        : {}),
      typecheck,
      test: 'vitest run',
      'test:watch': 'vitest',
      'test:e2e': 'playwright test',
      ...(hasAuth(s) && hasKeycloak(s) ? { 'test:e2e:keycloak': 'node e2e/run-with-keycloak.mjs' } : {}),
      'test:all': 'npm run typecheck && npm run test && npm run test:e2e',
    },
    devDependencies: {
      '@playwright/test': V.playwright,
      '@types/node': V.typesNode,
      ...(server ? { concurrently: V.concurrently } : {}),
      typescript: V.typescript,
      vitest: V.vitest,
    },
  });
}

export function serverPackageJson(spec: ProjectSpec): string {
  const s = spec.selection;
  return json({
    name: '@app/server',
    version: '0.1.0',
    private: true,
    type: 'module',
    scripts: {
      dev: 'tsx watch src/main.ts',
      start: 'tsx src/main.ts',
      typecheck: 'tsc -p tsconfig.json',
      test: 'vitest run',
    },
    dependencies: {
      ...(hasPipeline(s) && hasUploads(s) ? { '@app/asset-pipeline': '*' } : {}),
      ...(hasAuth(s) ? { '@app/auth': '*' } : {}),
      '@app/core': '*',
      ...(hasDb(s) ? { '@app/db': '*' } : {}),
      ...(hasFeed(s) ? { '@app/feeds': '*' } : {}),
      ...(hasLive(s) ? { '@app/realtime': '*' } : {}),
      ...(hasUploads(s) ? { '@fastify/multipart': V.fastifyMultipart } : {}),
      '@fastify/static': V.fastifyStatic,
      ...(hasLive(s) ? { '@fastify/websocket': V.fastifyWebsocket } : {}),
      fastify: V.fastify,
      tsx: V.tsx,
    },
    ...(hasLive(s) ? { devDependencies: { '@types/ws': V.typesWs, ws: V.ws } } : {}),
  });
}

const ISSUERS: Record<string, string> = {
  keycloak: 'http://localhost:8080/realms/app',
  entra: 'https://login.microsoftonline.com/<your-tenant-id>/v2.0',
  auth0: 'https://<your-tenant>.auth0.com/',
  'generic-oidc': 'https://<your-identity-provider>',
};

export function serverConfigTs(spec: ProjectSpec): string {
  const s = spec.selection;
  const feedPath = s.externalFeed === 'stream' ? 'stream' : 'trucks';
  return `const env = process.env;

/**
 * Server settings, generated from the web-3d-base wizard choices. Environment variables override:
 * PORT, HOST, DATA_DIR (relative to the project root or absolute)${hasAuth(s) ? ', OIDC_ISSUER, OIDC_CLIENT_ID, OIDC_AUDIENCE, OIDC_ROLES_CLAIM' : ''}${hasFeed(s) ? ', FEED_URL, FEED_INTERVAL_MS' : ''}.
 */
export const serverConfig = {
  port: ${SERVER_PORT},
  host: '127.0.0.1',
  /** Scenes, uploads and the database file live here (git-ignored). Relative to the project root. */
  dataDir: 'data',
  /** Built web app, served at / by \`npm run serve\`. Relative to the project root. */
  webDist: 'apps/web/dist',
  /** 'json-file' | 'database' */
  sceneStorage: '${hasDb(s) ? 'database' : 'json-file'}' as 'json-file' | 'database',
  uploads: {
    enabled: ${hasUploads(s)},
    /** 'meshopt' | 'draco' | 'none' */
    compression: '${s.meshCompression}' as 'meshopt' | 'draco' | 'none',
    maxMb: 100,
  },
  /** Multi-user sync over WebSocket (/api/live). */
  live: { enabled: ${hasLive(s)}, saveDelayMs: 300 },
  auth: {
    enabled: ${hasAuth(s)},
    provider: '${hasAuth(s) ? s.identityProvider : 'none'}',
    /** OIDC issuer URL (the "authority"). */
    issuer: env.OIDC_ISSUER ?? '${ISSUERS[s.identityProvider] ?? ''}',
    /** Client id of the web app registered with the identity provider. */
    clientId: env.OIDC_CLIENT_ID ?? 'web-app',
    /** Only for providers that issue tokens for a separate API audience (Entra ID, Auth0). */
    audience: env.OIDC_AUDIENCE || undefined,
    /** Extra claim holding role names (Keycloak and Entra ID need none). */
    rolesClaim: env.OIDC_ROLES_CLAIM || undefined,
    scope: 'openid profile email',
    /** viewer / operator / admin roles. When false every signed-in user can do everything. */
    rbac: ${hasRbac(s)},
  },
  feed: {
    enabled: ${hasFeed(s)},
    /** 'rest-poll' | 'stream' */
    kind: '${hasFeed(s) ? s.externalFeed : 'rest-poll'}' as 'rest-poll' | 'stream',
    /** Your system's URL. By default the built-in simulated truck feed on this server. */
    url: env.FEED_URL || undefined,
    defaultPath: '/api/mock-feed/${feedPath}',
    intervalMs: Number(env.FEED_INTERVAL_MS ?? 2000),
    sceneId: 'main',
    kindName: 'truck',
    asset: ${is3d(s) ? "'/models/sample-truck.glb'" : 'undefined'} as string | undefined,
  },
};
`;
}

export function serverServicesTs(spec: ProjectSpec): string {
  const s = spec.selection;
  const db = hasDb(s);
  const up = hasUploads(s);
  const live = hasLive(s);
  const auth = hasAuth(s);
  const feed = hasFeed(s);
  const imports = [
    `import path from 'node:path';`,
    ...(auth ? [`import { can, createTokenVerifier } from '@app/auth/server';`] : []),
    ...(db ? [`import { openDatabase } from '@app/db';`] : []),
    ...(feed ? [`import { RestPollAdapter, SseStreamAdapter } from '@app/feeds';`] : []),
    ...(live ? [`import { LiveHub } from '@app/realtime/server';`] : []),
    `import type { FastifyInstance, FastifyPluginAsync } from 'fastify';`,
    ...(up ? [`import { AssetService } from './assets/asset-service';`, db ? `import { DbAssetIndex } from './assets/db-index';` : `import { JsonAssetIndex } from './assets/json-index';`] : []),
    ...(auth ? [`import { setupAuth } from './auth';`] : []),
    ...(db ? [`import { dbScenarioData } from './db-scenario-data';`] : []),
    db ? `import { DbSceneStore } from './db-scene-store';` : `import { JsonFileSceneStore } from './json-file-store';`,
    ...(feed ? [`import { startFeed } from './feed-service';`] : []),
    ...(up ? [`import { assetRoutes } from './routes/assets';`] : []),
    ...(live ? [`import { ${auth ? '' : 'guestUser, '}liveRoutes } from './routes/live';`] : []),
    ...(feed ? [`import { mockFeedRoutes } from './routes/mock-feed';`] : []),
    `import type { SceneChangeHook } from './routes/scenes';`,
    `import type { SceneStore } from './scene-store';`,
    `import { ${db ? '' : 'jsonScenarioData, '}loadScenarioRuntimes, scenarioRoutes, startScenarioRuntimes } from './scenarios';`,
    ...(up || live || auth || feed ? [`import { serverConfig } from './server.config';`] : []),
  ];
  const features = [db ? 'database' : 'JSON files', up && 'model uploads', live && 'multi-user sync', auth && 'sign-in', feed && 'external feed'].filter(Boolean).join(', ');
  return `${imports.join('\n')}

/**
 * Creates the server's storage and feature routes for the selected stack
 * (generated by web-3d-base: ${features}).
 */
export async function createServices({ dataDir, repoRoot }: { dataDir: string; repoRoot: string }) {
  const closers: (() => void | Promise<void>)[] = [];
${db ? `  const database = await openDatabase(path.join(dataDir, 'app.db'));
  closers.push(database.close);
  const scenes: SceneStore = new DbSceneStore(database.db);
` : `  const scenes: SceneStore = new JsonFileSceneStore(path.join(dataDir, 'scenes'));
`}
  const plugins: FastifyPluginAsync[] = [];
  const setup: ((app: FastifyInstance) => void | Promise<void>)[] = [];
  let onSceneChange: SceneChangeHook | undefined;
${auth ? `
  // Sign-in: every /api request (except public ones) needs a valid token from the identity provider.
  const verify = createTokenVerifier({
    issuer: serverConfig.auth.issuer,
    clientId: serverConfig.auth.clientId,
    audience: serverConfig.auth.audience,
    rolesClaim: serverConfig.auth.rolesClaim,
    rbac: serverConfig.auth.rbac,
  });
  setup.push(
    setupAuth({
      verify,
      publicConfig: {
        enabled: true,
        provider: serverConfig.auth.provider,
        authority: serverConfig.auth.issuer,
        clientId: serverConfig.auth.clientId,
        scope: serverConfig.auth.scope,
        rbac: serverConfig.auth.rbac,
        rolesClaim: serverConfig.auth.rolesClaim,
      },
    }),
  );
` : ''}${up ? `
  const maxBytes = serverConfig.uploads.maxMb * 1024 * 1024;
  const assets = new AssetService({
    dir: path.join(dataDir, 'assets'),
    index: ${db ? 'new DbAssetIndex(database.db)' : "new JsonAssetIndex(path.join(dataDir, 'assets.json'))"},
    compression: serverConfig.uploads.compression,
    maxBytes,
  });
  plugins.push(assetRoutes(assets, maxBytes));
` : ''}${live ? `
  // Multi-user: the hub holds each scene in memory, orders every change and saves shortly after.
  const hub = new LiveHub({
    load: async (id) => (await scenes.get(id))?.scene ?? null,
    save: async (id, scene) => void (await scenes.put(id, scene)),
    saveDelayMs: serverConfig.live.saveDelayMs,
    onError: (err) => console.error('Live save failed', err),
  });
  plugins.push(
    liveRoutes(hub, ${auth ? `(req) =>
      req.user && req.user.role
        ? { id: req.user.id, name: req.user.name, role: req.user.role, canEdit: can(req.user.role, 'edit'), canReplace: can(req.user.role, 'admin') }
        : null` : '() => guestUser()'}),
  );
  onSceneChange = (id, scene) => hub.replace(id, scene);
  closers.push(() => hub.flush());
` : ''}${feed ? `
  plugins.push(mockFeedRoutes());
` : ''}
  // Scenario runtimes (scenarios/<name>/runtime): their practice data APIs are served here, and their simulations
  // run here once the server is listening${live ? ', so every browser shares one authoritative copy' : ' (those that start with their APIs)'}.
  const runtimes = await loadScenarioRuntimes(repoRoot);
  const scenarioData = (id: string) => ${db ? 'dbScenarioData(database.db, id)' : 'jsonScenarioData(dataDir, id)'};
  plugins.push(scenarioRoutes(runtimes, scenarioData));

  return {
    scenes,
    plugins,
    setup,
    onSceneChange,
    /** Called once the server is listening. */
    start: async ({ port, log }: { port: number; host: string; log: (msg: string) => void }) => {
${feed ? `      const url = serverConfig.feed.url ?? \`http://127.0.0.1:\${port}\${serverConfig.feed.defaultPath}\`;
      const adapter =
        serverConfig.feed.kind === 'stream'
          ? new SseStreamAdapter({ url })
          : new RestPollAdapter({ url, intervalMs: serverConfig.feed.intervalMs });
      const feed = startFeed({ adapter, hub, sceneId: serverConfig.feed.sceneId, kind: serverConfig.feed.kindName, asset: serverConfig.feed.asset, log });
      closers.push(() => feed.stop());
      log(\`Feed source: \${url}\`);
` : `      void port;
`}      closers.push(await startScenarioRuntimes(runtimes, { hub: ${live ? 'hub' : 'null'}, data: scenarioData, log }));
    },
    close: async () => {
      for (const close of closers.reverse()) await close();
    },
  };
}
`;
}

export function playwrightConfig(spec: ProjectSpec): string {
  const s = spec.selection;
  const server = hasServer(s);
  const auth = hasAuth(s);
  const servers: string[] = [];
  if (auth) {
    servers.push(`// Test-only OpenID Connect provider (skipped when testing against a real Keycloak).
    ...(keycloak
      ? []
      : [
          {
            command: 'npx tsx e2e/fixtures/mock-oidc.ts',
            url: \`http://127.0.0.1:${MOCK_OIDC_PORT}/health\`,
            reuseExistingServer: false,
            timeout: 60_000,
            env: { MOCK_OIDC_PORT: '${MOCK_OIDC_PORT}' },
          },
        ]),`);
  }
  if (server) {
    servers.push(`{
      // Fresh, separate data folder for every run (E2E_RESET_DATA wipes it on start).
      command: 'npm run start -w @app/server',
      url: \`http://127.0.0.1:\${API_PORT}/api/health\`,
      reuseExistingServer: false,
      timeout: 120_000,
      env: {
        PORT: String(API_PORT),
        DATA_DIR: '.e2e-data',
        E2E_RESET_DATA: 'true',
        // Only the test-only scenario runtimes, so real scenarios never affect the stack tests.
        SCENARIO_RUNTIMES: 'e2e',
        NODE_ENV: 'test',${auth ? `
        OIDC_ISSUER: keycloak ? 'http://localhost:8080/realms/app' : 'http://127.0.0.1:${MOCK_OIDC_PORT}',` : ''}${hasFeed(s) ? `
        FEED_INTERVAL_MS: '2000',` : ''}
      },
    },`);
  }
  servers.push(`{
      command: \`npm run build -w @app/web && npm run preview -w @app/web -- --port \${PORT} --strictPort --host 127.0.0.1\`,
      url: \`http://127.0.0.1:\${PORT}\`,
      reuseExistingServer: false,
      timeout: 180_000,
      env: { VITE_TEST_SCENARIOS: 'true'${server ? ', API_PROXY_TARGET: `http://127.0.0.1:${API_PORT}`' : ''} },
    },`);
  return `import { defineConfig, devices } from '@playwright/test';

const PORT = 4173;
${server ? `const API_PORT = ${E2E_SERVER_PORT};\n` : ''}${auth ? `/** KEYCLOAK_E2E=1 (npm run test:e2e:keycloak) runs the same tests against the real Keycloak from infra/keycloak. */
const keycloak = process.env.KEYCLOAK_E2E === '1';
` : ''}
/**
 * End-to-end tests run against a production build of apps/web (vite preview)${server ? ' and the API server\n * with its own data folder (.e2e-data)' : ''}${auth ? ', signing in through a test OpenID Connect provider' : ''}.
 * VITE_TEST_SCENARIOS=true loads only the test-only scenario from e2e/fixtures (so real scenarios such as
 * RTS-SILICON never affect the stack tests) and enables the engine's test hooks; normal builds include neither.
 */
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 90_000,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: \`http://127.0.0.1:\${PORT}\`,
    viewport: { width: 1440, height: 900 },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1440, height: 900 },
        // Set PW_CHANNEL=chrome to use your installed Google Chrome instead.
        channel: process.env.PW_CHANNEL || undefined,
        launchOptions: { args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] },
      },
    },
  ],
  webServer: [
    ${servers.join('\n    ')}
  ],
});
`;
}

export function rootVitestConfig(spec: ProjectSpec): string {
  const projects = testProjects(spec.selection).map((p) => `'${p}'`).join(', ');
  return `import { defineConfig } from 'vitest/config';

// Runs the unit tests of every module. Each folder has its own vitest config.
export default defineConfig({
  test: {
    projects: [${projects}],
  },
});
`;
}

export function webPackageJson(spec: ProjectSpec): string {
  const three = is3d(spec.selection);
  return json({
    name: '@app/web',
    version: '0.1.0',
    private: true,
    type: 'module',
    scripts: {
      dev: 'vite',
      build: 'vite build',
      preview: 'vite preview',
      typecheck: 'tsc -p tsconfig.json',
      test: 'vitest run',
    },
    dependencies: {
      ...(hasAuth(spec.selection) ? { '@app/auth': '*' } : {}),
      '@app/core': '*',
      ...(three ? { '@app/engine-r3f': '*' } : {}),
      ...(hasLive(spec.selection) ? { '@app/realtime': '*' } : {}),
      '@app/storage': '*',
      react: V.react,
      'react-dom': V.reactDom,
    },
    devDependencies: {
      '@testing-library/jest-dom': V.testingLibraryJestDom,
      '@testing-library/react': V.testingLibraryReact,
      '@testing-library/user-event': V.testingLibraryUserEvent,
      '@types/react': V.typesReact,
      '@types/react-dom': V.typesReactDom,
      '@vitejs/plugin-react': V.vitePluginReact,
      jsdom: V.jsdom,
      vite: V.vite,
    },
  });
}

export function webViteConfig(spec: ProjectSpec): string {
  const three = is3d(spec.selection);
  const server = hasServer(spec.selection);
  return `import react from '@vitejs/plugin-react';
${hasLive(spec.selection) ? "import { createLogger } from 'vite';\n" : ''}import { defineConfig } from 'vitest/config';
${three ? "import { engineAssets } from '../../packages/engine-r3f/vite-plugin.ts';\n" : ''}${server ? `
// API requests go to apps/server (override with API_PROXY_TARGET, used by the e2e tests).
const api = {
  '/api': {
    target: process.env.API_PROXY_TARGET ?? 'http://127.0.0.1:${SERVER_PORT}',${hasLive(spec.selection) ? `
    ws: true,` : ''}
  },
};
${hasLive(spec.selection) ? `
// Closing a tab resets its live connection (ECONNRESET). That is expected, so the proxy doesn't log it as an error.
const logger = createLogger();
const logError = logger.error.bind(logger);
logger.error = (msg, options) => {
  if (msg.includes('ws proxy') && /ECONNRESET|EPIPE/.test(\`\${msg} \${options?.error?.message ?? ''}\`)) return;
  logError(msg, options);
};
` : ''}` : ''}
export default defineConfig({
  plugins: [react()${three ? ', engineAssets()' : ''}],${hasLive(spec.selection) ? '\n  customLogger: logger,' : ''}
  server: { host: '127.0.0.1', port: 5173, strictPort: true${server ? ', proxy: api' : ''} },
  preview: { host: '127.0.0.1', port: 4173${server ? ', proxy: api' : ''} },
  build: { chunkSizeWarningLimit: 2000 },
  test: {
    name: 'web',
    environment: 'jsdom',
    include: ['test/**/*.test.{ts,tsx}'],
    setupFiles: ['test/setup.ts'],
  },
});
`;
}

export function appConfigTs(spec: ProjectSpec): string {
  const s = spec.selection;
  const camera = s.cameraControls === 'map' || s.cameraControls === 'none' ? s.cameraControls : 'orbit';
  return `/**
 * Application settings, generated from the choices made in the web-3d-base wizard
 * (see project.spec.json). Edit freely — e.g. change \`layout\` to try another screen layout.
 */
export const appConfig = {
  name: '${spec.projectName}',
  title: '${titleFromName(spec.projectName)}',
  /** 'immersive-hud' | 'sidebar-inspector' | 'topbar-bottompanel' */
  layout: '${spec.layout}' as 'immersive-hud' | 'sidebar-inspector' | 'topbar-bottompanel',
  is3d: ${is3d(s)},
  /** 'orbit' | 'map' | 'none' */
  cameraControls: '${camera}' as 'orbit' | 'map' | 'none',
  /** Compression the asset pipeline applies; the viewport can load all of them. */
  meshCompression: '${s.meshCompression}' as 'meshopt' | 'draco' | 'none',
  /** 'local-storage' | 'none' | 'server-json-file' | 'server-database' */
  storage: '${s.storage}' as 'local-storage' | 'none' | 'server-json-file' | 'server-database',
  /** Key the scene is saved under. */
  sceneId: 'main',
  sampleModel: '/models/sample-truck.glb',
  /** Shows "Upload model" (needs apps/server with uploads enabled). */
  assetUploads: ${hasUploads(s)} as boolean,
  /** Multi-user sync (scene comes from and is saved by the server's live hub). */
  realtime: ${hasLive(s)} as boolean,
  /** apps/server exists: scenario practice APIs are served by it (otherwise they run in the browser). */
  server: ${hasServer(s)} as boolean,
  /** Sign-in required; roles viewer / operator / admin when rbac is true. */
  auth: ${hasAuth(s)} as boolean,
  rbac: ${hasRbac(s)} as boolean,
  /** Items from the external feed (e.g. trucks) are added to the scene by the server. */
  externalFeed: ${hasFeed(s)} as boolean,
};
`;
}

export const GITIGNORE = `node_modules/
dist/
build/
*.tsbuildinfo
coverage/
test-results/
playwright-report/
blob-report/
.e2e-data/
.env
.env.*
!.env.example
*.log
data/
*.db
*.db-journal
.DS_Store
Thumbs.db
.meshy-state.json
`;

export function readme(spec: ProjectSpec): string {
  const s = spec.selection;
  const three = is3d(s);
  const layout = getLayout(spec.layout);
  const title = titleFromName(spec.projectName);
  const modules = planModules(s);
  const pending = modules.filter((m) => !IMPLEMENTED_MODULES.has(m.path));
  const stackRows = CATALOG.filter((c) => !getOption(c.id, s[c.id])?.isNone)
    .map((c) => `| ${c.label} | ${getOption(c.id, s[c.id])?.label ?? s[c.id]} |`)
    .join('\n');
  const moduleRows = modules
    .map((m) => `| \`${m.path}\` | ${m.purpose}${IMPLEMENTED_MODULES.has(m.path) ? '' : ' *(added by a later web-3d-base version)*'} |`)
    .join('\n');

  return `# ${title}

Generated by web-3d-base ${spec.generatorVersion} on ${spec.createdAt.slice(0, 10)}.
A modular TypeScript ${three ? '3D ' : ''}web application starter: everything needed for one complete user journey
${three ? '(load a .glb model, navigate, select, move/rotate/scale, save, reload) ' : '(create, select, edit, save, reload) '}is wired up and tested.

## What to install

| Tool | Version | Why |
| --- | --- | --- |
| [Node.js](https://nodejs.org) | 22.13 or newer (24 LTS recommended) | Runs the build, dev server and tests |
| A modern browser | Chrome, Edge or Firefox | ${three ? 'WebGL 2 for the 3D view' : 'To use the app'} |
${s.identityProvider === 'keycloak' ? '| [Docker Desktop](https://www.docker.com/products/docker-desktop/) | Any recent version | Runs the local Keycloak sign-in server |\n' : ''}
Everything else (React, ${three ? 'three.js, ' : ''}Vite, Vitest, Playwright and its browser) is installed by the install script.

## Run it (Windows)

\`\`\`bat
scripts\\win\\install.bat      rem first time only: npm packages + Playwright browser
scripts\\win\\start-web.bat    rem dev server with hot reload, opens http://127.0.0.1:5173
\`\`\`
${hasServer(s) ? `
${hasAuth(s) && hasKeycloak(s) ? `**Sign-in needs Keycloak running first:** run \`scripts\\win\\start-keycloak.bat\` once (Docker Desktop must be running;
the first start takes about a minute). Test users — username / password: \`viewer\` / \`viewer\`, \`operator\` / \`operator\`, \`admin\` / \`admin\`.

` : ''}\`start-web.bat\` starts **both** the API server (http://127.0.0.1:${SERVER_PORT}) and the web app (http://127.0.0.1:5173);
the web app forwards \`/api\` requests to the server. Stop both with Ctrl+C.
` : ''}

| Script | What it does |
| --- | --- |
| \`scripts\\win\\install.bat\` | Checks Node.js, installs packages and the Playwright Chromium browser |
| \`scripts\\win\\start-web.bat\` | Starts the app${hasServer(s) ? ' and the API server' : ''} with hot reload on http://127.0.0.1:5173 |
| \`scripts\\win\\build.bat\` | Production build (\`apps\\web\\dist\`)${hasServer(s) ? `, then the API server hosts it on ${serveUrl(s)} (one process, as you would deploy it)` : ' and a local preview on http://127.0.0.1:4173'} |
| \`scripts\\win\\test.bat\` | Type check, unit tests, end-to-end tests |${hasKeycloak(s) && hasAuth(s) ? `
| \`scripts\\win\\start-keycloak.bat\` | Starts the local Keycloak sign-in server in Docker (http://localhost:8080) |` : ''}${hasRtsSilicon(s) ? `
| \`scripts\\win\\generate-models.bat\` | Generates the RTS-SILICON models with Meshy (needs \`MESHY_API_KEY\`; try \`--dry-run\` first) |` : ''}

macOS / Linux: \`npm install\`, \`npx playwright install chromium\`, \`npm run dev\`, \`npm run test:all\`.

## Sanity check: what you should see

1. ${three ? 'A sample truck on a grid under a sky, with real-time shadows.' : 'A card for the sample item.'}
${three ? `2. The **FPS** overlay in the top-right corner of the viewport (on by default; toggle it with the FPS button — the choice is saved).
3. ${s.cameraControls === 'map' ? 'Drag to pan across the ground, right-drag to rotate, scroll to zoom.' : 'Drag to orbit, right-drag to pan, scroll to zoom.'} **Reset view** puts the camera back.
4. Click the truck: a ring appears under it and the Inspector shows its name, position, rotation and scale. Drag the gizmo, or type values. **Move / Rotate / Scale** switch the gizmo.
5. **Add model** places more trucks — a quick way to watch the frame rate under load. Tick **Play animation** to spin the wheels.
6. Reload the page: everything is where you left it (saved to ${getOption('storage', s.storage)?.label}).` : `2. Click the card and edit it in the Inspector.
3. Reload the page: your changes are still there (saved to ${getOption('storage', s.storage)?.label}).`}
${three ? '7' : '4'}. **Undo / Redo** (Ctrl+Z / Ctrl+Y), **Delete** key and **Esc** to deselect all work. Every change appears in **Activity**.${hasRtsSilicon(s) ? `
8. Pick **RTS-SILICON** in the **Scenario** menu: a curved alien planet with harvesters at work (its own scene — pick **Main scene** to come back).${hasLive(s) ? ' Open a second browser window to join as CO-OP or VS.' : ''}` : ''}${hasRtsTrucking(s) ? `
${hasRtsSilicon(s) ? '9' : '8'}. Pick **RTS-TRUCKING** in the **Scenario** menu: a live fleet on a map of the US (internet needed for the map pictures).` : ''}${hasRtsEmergency(s) ? `
${8 + (hasRtsSilicon(s) ? 1 : 0) + (hasRtsTrucking(s) ? 1 : 0)}. Pick **RTS-EMERGENCY** in the **Scenario** menu: plan and deconflict hurricane-response missions in 2D or 3D.` : ''}

Open the browser console and try the application API:

\`\`\`js
app.scene.list()
const id = app.scene.add({ name: 'From the console', ${three ? "asset: '/models/sample-truck.glb', " : ''}position: [6, 0, 0] })
app.scene.move(id, [6, 0, -6])
app.selection.set(id)
\`\`\`

## Layout

**${layout.name}** — ${layout.summary} To try another layout, change \`layout\` in \`apps/web/src/app.config.ts\`
(\`immersive-hud\`, \`sidebar-inspector\` or \`topbar-bottompanel\`). Layouts only arrange the same building blocks.

## Stack

| Component | Choice |
| --- | --- |
${stackRows}

The full wizard output is in \`project.spec.json\`.

## Modules

| Folder | Purpose |
| --- | --- |
${moduleRows}
${pending.length ? `\n> Folders marked *added by a later version* contain a README only for now; their features arrive with the next web-3d-base versions.\n` : ''}
### How the pieces fit

\`\`\`
apps/web ──► packages/core      scene document (JSON), commands, undo/redo, event bus, app API, scenario registry
         ──► packages/storage   SceneRepository interface + adapters, autosave
${three ? '         ──► packages/engine-r3f viewport, camera, lighting, shadows, .glb loading, selection, gizmo, FPS sampling\n' : ''}         ◄── scenarios/*        optional modules, discovered automatically (UI in src/, runtime/ for APIs and simulations)
\`\`\`

- **All changes are commands** (\`packages/core/src/commands.ts\`): plain JSON, validated, undoable, easy to save or send to a server.
- **The scene is lightweight JSON** (\`SceneDocument\`): entities with a name, kind, optional .glb asset, transform and free-form \`meta\`.
- **Storage is an interface** (\`SceneRepository\`): swap browser storage for a server without touching the UI.
${three ? '- **The engine never owns state**: the viewport draws the scene document and turns clicks/drags into commands.\n' : ''}
${serverSection(spec)}## Scenarios: adding your own application

A scenario is a folder under \`scenarios/\` that the app finds automatically. Deleting the folder removes it;
nothing else changes.

\`\`\`
scenarios/my-app/
  package.json          { "name": "@app/scenario-my-app", "private": true, "type": "module" }
  src/index.tsx         the UI: export default { id, name, ownsScene, setup, panels${three ? ', viewport' : ''} }
  runtime/index.ts      optional, not UI: export default { id, routes, start }
\`\`\`

- **\`ownsScene: true\`** makes it a full application: it appears in the **Scenario** menu in the toolbar, gets its own
  scene (saved separately from the main scene) and starts empty. Leave it out for an add-on that runs alongside the
  main scene. You can also open one directly with \`?scenario=<id>\` in the address.
- **\`runtime/\`** holds what is not UI, and **runs where your stack says it should**:
  - \`routes\` (practice or real data APIs, at \`/api/scenarios/<id>/…\`) run in ${hasServer(s) ? '**apps/server**' : '**the browser** (this project has no server; add one and they move there unchanged)'};
  - \`start\` (simulations) runs ${hasLive(s) ? 'on **the server**, because this project has multi-user live sync: one authoritative copy that every browser sees' : '**in the browser**, which owns the scene in this project (with multi-user live sync it would run on the server)'};
  - keep runtime code platform-neutral (no Node or browser APIs): use the context it is given — \`ctx.scene\` to read
    and change the scene, \`ctx.data\` to store records (${hasDb(s) ? 'the database table \`scenario_records\`' : hasServer(s) ? 'a JSON file per scenario in the server\'s data folder' : 'browser storage'}),
    \`ctx.people()\` and \`ctx.log()\`.
- The UI calls its routes with \`api.scenarioApi.get('my-app', 'vehicles')\` — the same code works with or without a server.

\`\`\`tsx
// scenarios/my-app/src/index.tsx
import type { WebScenario } from '../../../apps/web/src/scenarios/types';

const scenario: WebScenario = {
  id: 'my-app',
  name: 'My application',
  ownsScene: true,
  setup: ({ api }) => {
    const timer = setInterval(async () => {
      const { vehicles } = await api.scenarioApi.get<{ vehicles: { id: string; name: string; x: number; z: number }[] }>('my-app', 'vehicles');
      for (const v of vehicles) {
        if (!api.scene.get(v.id)) api.scene.add({ id: v.id, name: v.name, kind: 'vehicle'${three ? ", asset: '/models/sample-truck.glb'" : ''} });
        api.store.dispatch({ type: 'entity/transform', id: v.id, transform: { position: [v.x, 0, v.z] } }, { source: 'feed', record: false });
      }
    }, 5000);
    return () => clearInterval(timer);
  },
  panels: [{ id: 'fleet', title: 'Fleet', region: 'side', component: FleetPanel }],
};
export default scenario;
\`\`\`

\`\`\`ts
// scenarios/my-app/runtime/index.ts
import type { ScenarioRuntime } from '@app/core';

const runtime: ScenarioRuntime = {
  id: 'my-app',
  routes: [{ method: 'GET', path: 'vehicles', handler: () => ({ vehicles: [{ id: 'v1', name: 'Van 1', x: 0, z: 0 }] }) }],
};
export default runtime;
\`\`\`

Run \`npm install\` once (it links the new workspace) and restart the dev server.
${s.sanityScenario === 'rts-silicon' ? `
## RTS-SILICON sanity-check scenario

\`scenarios/rts-silicon\` exists to prove every part of the stack works. When you start building your own application,
**delete the \`scenarios/rts-silicon\` and \`tools/meshy\` folders** — nothing else references them, and all tests keep passing
(the tests use their own test-only scenario in \`e2e/fixtures\`). Open it from the **Scenario** menu in the toolbar.

Harvesters collect pure silicon on a slightly curved alien planet and haul it to your refinery for credits, while an AI
rival does the same and sends saboteurs after your equipment. Click a unit (Shift+drag for several, **H** for all
harvesters), then click silicon to harvest, the ground to move, or an enemy harvester or refinery to send saboteurs.
**Sand shark** mode gives unlimited credits and instant builds for load testing (spawn 100 harvesters at a time).
${hasLive(s) ? `In multi-user mode, everyone who joins chooses **CO-OP** (control the same base together) or **VS** (their own
base elsewhere on the planet). The simulation runs on the server, so everyone sees the same world.${hasRbac(s) ? ' Viewers spectate.' : ''}
` : ''}
### Models from Meshy

Every model is built in code, so the scenario works with no downloads. To replace them with grimy, neo-noir models
generated by [Meshy](https://www.meshy.ai) (about 30 credits each, 180 for all six):

\`\`\`bat
setx MESHY_API_KEY "your-key"          rem once; then open a new Command Prompt
scripts\\win\\generate-models.bat --dry-run   rem shows what it will do and cost, sends nothing
scripts\\win\\generate-models.bat             rem generates, optimizes and saves the models
\`\`\`

The key is read from the environment only. The prompts are in \`scenarios/rts-silicon/assets/meshy-prompts.json\`; the
results land in \`scenarios/rts-silicon/assets/models/\` and are used automatically on the next reload.
See \`scenarios/rts-silicon/README.md\` for options and for fixing a model that faces the wrong way.
` : ''}${hasRtsTrucking(s) ? `
## RTS-TRUCKING fleet tracking scenario

Pick **RTS-TRUCKING** in the **Scenario** menu: a dispatcher's live map of 60 simulated trucks on real US Interstate
routes, in real time. Switch **2D / 3D** and **Street / Satellite / Outline** on the map. Select a truck for its load,
ETA and late risk, driver hours, fuel, faults and reefer temperature; **flag** it or **log an incident** (saved ${hasDb(s) ? 'in the database' : hasServer(s) ? 'in the server\'s data folder' : 'in browser storage'}).
Everything comes from a practice telematics API in \`scenarios/rts-trucking/runtime\`, ${hasServer(s) ? `served by apps/server at
\`/api/scenarios/rts-trucking/…\` (try ${serveUrl(s)}/api/scenarios/rts-trucking/vehicles)` : 'running in the browser (this project has no server)'}.

The map (\`packages/geo\`) uses street and satellite pictures that need no key (OpenStreetMap, Sentinel-2 cloudless by
EOX) and AWS Terrain Tiles for elevation, so it needs internet access; without it you still get state outlines and
Interstates. OpenStreetMap's tiles are for light use only — for production, set your provider in
\`apps/web/.env.local\` (see \`packages/geo/src/sources.ts\`). Delete \`scenarios/rts-trucking\` when you no longer
need it. Details: \`scenarios/rts-trucking/README.md\`.
` : ''}${hasRtsEmergency(s) ? `
## RTS-EMERGENCY coordination scenario

Pick **RTS-EMERGENCY** in the **Scenario** menu: the aftermath of a fictional hurricane on the Texas–Louisiana coast.
Plan air and ground missions as routes and areas with altitude bands and time windows (**+ New**, then click the map),
see **conflicts** as you plan (airspace overlaps, storm cells, unknown drones, blocked roads, assets out of service),
drag the **timeline** to rehearse the plan, and react to surprise events from the practice situation feed
(${hasServer(s) ? `served by apps/server at \`/api/scenarios/rts-emergency/…\`` : 'running in the browser'}). The plan is part of the scenario's scene: saved, undoable${hasLive(s) ? ' and shared live with everyone online' : ''}.
Delete \`scenarios/rts-emergency\` when you no longer need it. Details: \`scenarios/rts-emergency/README.md\`.
` : ''}
## Tests

| Command | What it covers |
| --- | --- |
| \`npm run test\` | Unit tests (Vitest): core commands/store/API/scenario registry, storage adapters and autosave${three ? ', engine frame sampling and helpers' : ''}${hasServer(s) ? ', server API and both scene stores' : ''}${hasDb(s) ? ', database migrations and queries' : ''}${hasPipeline(s) ? ', .glb validation and compression' : ''}, shell components in every layout |
| \`npm run test:e2e\` | End-to-end (Playwright, real Chromium, production build): layout regions, app API, save + reload${three ? ', .glb loading, shadows, rendered pixels, FPS overlay, click-to-select, inspector → 3D object, load test with 25 models' : ''}${hasServer(s) ? ', saving to the server and loading in a fresh browser' : ''}${hasLive(s) ? ', two users seeing each other and each other’s changes live' : ''}${hasAuth(s) ? ', sign-in, sign-out' : ''}${hasRbac(s) ? ', viewer / operator / admin permissions' : ''}${hasFeed(s) ? ', feed items appearing and moving' : ''}${hasUploads(s) ? ', uploading a .glb (compressed, stored, rendered) and rejecting a bad file' : ''}, scenario plug-in |
| \`npm run typecheck\` | TypeScript across every module |

End-to-end failures leave screenshots and traces in \`playwright-report/index.html\`.
The tests use their own test-only scenario (\`e2e/fixtures\`), never the ones in \`scenarios/\`, so deleting or changing a
scenario can't break them.
${hasAuth(s) ? `
The end-to-end tests sign in through a small test-only OpenID Connect provider (\`e2e/fixtures/mock-oidc.ts\`) that runs the
same sign-in flow as a real provider.${hasKeycloak(s) ? ` To run the whole suite against your real Keycloak instead, start it and run \`npm run test:e2e:keycloak\`.` : ''}
` : ''}
## Troubleshooting

| Problem | Fix |
| --- | --- |
| \`install.bat\` says Node.js is too old | Install Node.js 22.13 or newer (24 LTS recommended) from nodejs.org, then open a new Command Prompt. |
| "Port 5173${hasServer(s) ? ` / ${SERVER_PORT}` : ''} is already in use" | Another copy is still running: close its window, or end the \`node.exe\` process in Task Manager. |
| The 3D view stays black or empty | Your browser needs WebGL 2: update the graphics driver, or try Chrome/Edge with hardware acceleration on. |
| End-to-end tests can't find a browser | Run \`npx playwright install chromium\` (install.bat does this). |${hasAuth(s) && hasKeycloak(s) ? `
| Sign-in page doesn't load | Keycloak isn't running: start Docker Desktop, then \`scripts\\win\\start-keycloak.bat\` (first start takes about a minute). |` : ''}
| You want to start over | Delete the saved data: ${hasServer(s) ? 'the \`data/\` folder (server) and ' : ''}this site's storage in the browser (DevTools → Application → Clear site data). |
`;
}

function serverSection(spec: ProjectSpec): string {
  const s = spec.selection;
  const parts: string[] = [];
  if (hasServer(s)) {
    parts.push(`## Server (apps/server)

Node.js + Fastify, TypeScript run directly with \`tsx\`. Settings: \`apps/server/src/server.config.ts\`
(environment variables \`PORT\`, \`HOST\` and \`DATA_DIR\` override them). Everything the server saves goes into
the git-ignored \`data/\` folder.

| Endpoint | Purpose |
| --- | --- |
| \`GET /api/health\` | Liveness and storage kind |
| \`GET /api/scenes\` | List saved scenes |
| \`GET /api/scenes/:id\` | \`{ scene, revision, updatedAt }\` |
| \`PUT /api/scenes/:id\` | Body \`{ scene, baseRevision? }\` → \`{ revision }\`; 409 when \`baseRevision\` is out of date |
| \`DELETE /api/scenes/:id\` | Delete a scene |
${hasUploads(s) ? `| \`POST /api/assets\` | Upload a .glb (form field \`file\`, up to 100 MB); it is validated and compressed |
| \`GET /api/assets\` | List uploads (newest first) |
| \`GET /api/assets/:id/file\` | The optimized .glb (cached by browsers) |
| \`DELETE /api/assets/:id\` | Delete an upload |
` : ''}
Scenes are stored ${hasDb(s) ? 'in the database (`data/app.db`)' : 'as JSON files (`data/scenes/<id>.json`)'}. Both stores implement the same
\`SceneStore\` interface (\`apps/server/src/scene-store.ts\`) and pass the same contract tests, so you can switch between them in
\`apps/server/src/services.ts\`. Every save increments a revision number; the browser saves with "last save wins" today,
and \`RestRepository\` can send \`baseRevision\` to detect conflicting edits.

The browser talks to the server through \`RestRepository\` in \`packages/storage\` — the same interface as browser storage.

`);
  }
  if (hasDb(s)) {
    parts.push(`## Database (packages/db)

[Drizzle ORM](https://orm.drizzle.team) on SQLite. SQLite is the \`node:sqlite\` module built into Node.js, so there is no
native package to compile and nothing to download. The database file is \`data/app.db\`; migrations in
\`packages/db/migrations\` are applied automatically when the server starts.

- **Change the schema:** edit \`packages/db/src/schema.ts\`, run \`npm run db:generate\`, restart the server.
- **Move to PostgreSQL or MySQL later:** change \`dialect\` in \`packages/db/drizzle.config.ts\`, switch the table helpers in
  \`schema.ts\` (\`sqliteTable\` → \`pgTable\` / \`mysqlTable\`) and the driver in \`client.ts\`; regenerate migrations. Queries stay the same.

`);
  }
  if (hasLive(s)) {
    parts.push(`## Multi-user sync (packages/realtime)

Everyone looking at a scene shares it live over one WebSocket (\`/api/live\`). The server is the single source of truth:

1. Your change is applied in your browser immediately and sent to the server as a command.
2. The server's \`LiveHub\` checks it with the same \`applyCommand\` the browser uses, puts it in order and sends it to everyone.
3. If someone else's change arrives before yours is confirmed, your browser replays your unconfirmed changes on top of the
   server's version, so every browser ends up showing exactly the same scene.
4. The hub saves the scene a moment after changes stop (to ${hasDb(s) ? 'the database' : 'JSON files'}).

The toolbar shows who is online; a ring in a person's colour marks what they have selected. Undo sends only what changed, so it
never wipes out other people's edits. Try it: open the app in two browser windows${hasAuth(s) ? ' (one normal, one private, signed in as different users)' : ''}.

`);
  }
  if (hasAuth(s)) {
    const provider = getOption('identityProvider', s.identityProvider)?.label ?? s.identityProvider;
    parts.push(`## Sign-in${hasRbac(s) ? ' and roles' : ''} (packages/auth)

OpenID Connect with the Authorization Code flow and PKCE: the browser redirects to the identity provider, gets a token back,
and sends it with every API call (and when opening the live connection). The server checks each token's signature against the
provider's published keys, its issuer, expiry and audience. No passwords or secrets ever reach this app.

Provider: **${provider}**. Settings are in \`apps/server/src/server.config.ts\` → \`auth\` (the browser reads them from
\`GET /api/auth/config\`, so there is one place to change). Environment variables: \`OIDC_ISSUER\`, \`OIDC_CLIENT_ID\`, \`OIDC_AUDIENCE\`, \`OIDC_ROLES_CLAIM\`.
${hasRbac(s) ? `
| Role | Can |
| --- | --- |
| \`viewer\` | See everything; the UI switches to view-only |
| \`operator\` | Also add, move, edit and upload |
| \`admin\` | Also delete scenes and uploads, and replace a whole scene |

Roles are read from the token (Keycloak: realm roles; Entra ID: app roles in \`roles\`; others: set \`OIDC_ROLES_CLAIM\`).
A signed-in user with none of these roles gets no access. The server enforces every rule; the UI only reflects them.
` : `
Every signed-in user can do everything (role-based authorization was not selected).
`}${hasKeycloak(s) ? `
**Keycloak (local, Docker):** \`infra/keycloak/docker-compose.yml\` runs Keycloak on http://localhost:8080 and imports
\`realm-app.json\` — realm \`app\`, public client \`web-app\` (PKCE), roles viewer / operator / admin and three test users
(username = password = role). Admin console: http://localhost:8080/admin (admin / admin).
` : ''}
**Switching provider later:** register a single-page application with redirect URI \`http://127.0.0.1:5173/\` (plus your production
URL), then set \`OIDC_ISSUER\` and \`OIDC_CLIENT_ID\` — for Entra ID \`https://login.microsoftonline.com/<tenant-id>/v2.0\`,
for Auth0 \`https://<tenant>.auth0.com/\` (and \`OIDC_AUDIENCE\` / \`OIDC_ROLES_CLAIM\` if your tenant puts roles in a custom claim).

`);
  }
  if (hasFeed(s)) {
    parts.push(`## External data feed (packages/feeds)

The server reads an external system and turns each item into a scene entity (\`feed:<id>\`, kind \`truck\`), which every
connected user sees move in real time; vehicles glide between updates instead of jumping.

- **Adapter:** ${s.externalFeed === 'stream' ? 'Server-Sent Events stream (`SseStreamAdapter`)' : '`RestPollAdapter`, polling every 2 seconds'}. Both live in \`packages/feeds/src/adapters.ts\`.
- **Simulated fleet:** until you set \`FEED_URL\`, the server feeds itself from \`/api/mock-feed/${s.externalFeed === 'stream' ? 'stream' : 'trucks'}\` — eight trucks driving
  loops in a depot area, sometimes stopping to load.
- **Your system:** set \`FEED_URL\` to your API. If its JSON is not an array of \`{ id, name, x, z, heading?, speed?, status? }\`, pass a
  \`map\` function to the adapter in \`apps/server/src/services.ts\` (convert latitude/longitude to scene x/z there). Keep API keys in
  server environment variables — the browser never talks to the feed directly.
- Select a truck to see its status and speed in the Inspector.

`);
  }
  if (hasPipeline(s)) {
    parts.push(`## Asset pipeline (tools/asset-pipeline)

Cleans up and compresses .glb models with [glTF-Transform](https://gltf-transform.dev): removes duplicate and unused data, welds
vertices, simplifies animation keyframes, then applies **${getOption('meshCompression', s.meshCompression)?.label}** mesh compression.
Meshopt and Draco both run as WebAssembly — no OS-specific tools. The viewport can load either kind, plus uncompressed models.
${hasUploads(s) ? 'The server runs it on every upload; the Activity panel shows the size before and after.\n' : ''}
\`\`\`bat
npm run optimize-glb -- my-model.glb                       rem writes my-model.optimized.glb
npm run optimize-glb -- models-folder out-folder --mesh=draco
\`\`\`

KTX2 GPU texture compression is planned for a later version; textures are left unchanged today.

`);
  }
  return parts.join('');
}
