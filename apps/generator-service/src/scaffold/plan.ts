import { planModules, type ProjectSpec } from '@web3d/stack-rules';
import {
  appConfigTs,
  GITIGNORE,
  hasAuth,
  hasDb,
  hasFeed,
  hasKeycloak,
  hasLive,
  hasRtsSilicon,
  hasUploads,
  IMPLEMENTED_MODULES,
  is3d,
  playwrightConfig,
  readme,
  rootPackageJson,
  rootVitestConfig,
  serveUrl,
  serverConfigTs,
  serverPackageJson,
  serverServicesTs,
  titleFromName,
  webPackageJson,
  webViteConfig,
} from './generated';
import { readTemplateDir, type Tokens } from './templates';

export interface GeneratedFile {
  /** Path inside the project, always with forward slashes. */
  path: string;
  content: string | Uint8Array;
}

/**
 * Every file of the generated project. Static code comes from templates/; files that depend on
 * the chosen stack (package.json, configs, README) are generated in code.
 */
export function planFiles(spec: ProjectSpec): GeneratedFile[] {
  const s = spec.selection;
  const three = is3d(s);
  const tokens: Tokens = {
    PROJECT_NAME: spec.projectName,
    PROJECT_TITLE: titleFromName(spec.projectName),
    MESH_COMPRESSION: s.meshCompression,
    SERVE_URL: serveUrl(s),
  };

  const files: GeneratedFile[] = [
    { path: 'project.spec.json', content: JSON.stringify(spec, null, 2) + '\n' },
    { path: 'README.md', content: readme(spec) },
    { path: '.gitignore', content: GITIGNORE },
    { path: 'package.json', content: rootPackageJson(spec) },
    { path: 'vitest.config.ts', content: rootVitestConfig(spec) },
    { path: 'playwright.config.ts', content: playwrightConfig(spec) },
    ...readTemplateDir('root', '', tokens),
  ];

  for (const m of planModules(s)) {
    switch (m.path) {
      case 'apps/web':
        files.push(
          ...readTemplateDir('web', 'apps/web', tokens, (rel) => three || !rel.startsWith('public/models/')),
          ...readTemplateDir(three ? 'web-3d' : 'web-2d', 'apps/web', tokens),
          ...readTemplateDir(hasAuth(s) ? 'web-session-auth' : 'web-session-none', 'apps/web', tokens),
          ...readTemplateDir(hasLive(s) ? 'web-live-on' : 'web-live-off', 'apps/web', tokens),
          { path: 'apps/web/package.json', content: webPackageJson(spec) },
          { path: 'apps/web/vite.config.ts', content: webViteConfig(spec) },
          { path: 'apps/web/src/app.config.ts', content: appConfigTs(spec) },
        );
        break;
      case 'apps/server':
        files.push(
          ...readTemplateDir('server', m.path, tokens),
          ...(hasDb(s) ? readTemplateDir('server-db', m.path, tokens) : []),
          ...(hasUploads(s) ? readTemplateDir('server-assets', m.path, tokens, (rel) => hasDb(s) || !/db-index/.test(rel)) : []),
          ...(hasLive(s) ? readTemplateDir('server-realtime', m.path, tokens) : []),
          ...(hasAuth(s) ? readTemplateDir('server-auth', m.path, tokens) : []),
          ...(hasFeed(s) ? readTemplateDir('server-feeds', m.path, tokens) : []),
          { path: 'apps/server/package.json', content: serverPackageJson(spec) },
          { path: 'apps/server/src/server.config.ts', content: serverConfigTs(spec) },
          { path: 'apps/server/src/services.ts', content: serverServicesTs(spec) },
        );
        break;
      case 'packages/db':
        files.push(...readTemplateDir('db', m.path, tokens));
        break;
      case 'tools/asset-pipeline':
        files.push(...readTemplateDir('asset-pipeline', m.path, tokens));
        break;
      case 'packages/core':
        files.push(...readTemplateDir('core', m.path, tokens));
        break;
      case 'packages/storage':
        files.push(...readTemplateDir('storage', m.path, tokens));
        break;
      case 'packages/engine-r3f':
        files.push(...readTemplateDir('engine-r3f', m.path, tokens));
        break;
      case 'packages/realtime':
        files.push(...readTemplateDir('realtime', m.path, tokens));
        break;
      case 'packages/auth':
        files.push(...readTemplateDir('auth', m.path, tokens));
        break;
      case 'packages/feeds':
        files.push(...readTemplateDir('feeds', m.path, tokens));
        break;
      case 'scenarios/rts-silicon':
        files.push(...readTemplateDir('scenario-rts-silicon', m.path, tokens));
        break;
      case 'packages/geo':
        files.push(...readTemplateDir('geo', m.path, tokens));
        break;
      case 'scenarios/rts-emergency':
        files.push(...readTemplateDir('scenario-rts-emergency', m.path, tokens));
        break;
      case 'scenarios/rts-trucking':
        files.push(...readTemplateDir('scenario-rts-trucking', m.path, tokens));
        break;
      case 'tools/meshy':
        files.push(...readTemplateDir('tools-meshy', m.path, tokens));
        break;
      case 'infra/keycloak':
        files.push(...readTemplateDir('keycloak', m.path, tokens));
        break;
      case 'e2e':
        files.push(
          ...readTemplateDir('e2e', m.path, tokens),
          ...(hasAuth(s) ? readTemplateDir('e2e-auth', m.path, tokens, (rel) => hasKeycloak(s) || rel !== 'run-with-keycloak.mjs') : []),
        );
        break;
      case 'scripts/win':
        files.push(
          ...readTemplateDir(
            'scripts-win',
            m.path,
            tokens,
            (rel) => (hasKeycloak(s) || rel !== 'start-keycloak.bat') && (hasRtsSilicon(s) || rel !== 'generate-models.bat'),
          ),
        );
        break;
      default:
        files.push({
          path: `${m.path}/README.md`,
          content: `# ${m.path}\n\n${m.purpose}\n\n${IMPLEMENTED_MODULES.has(m.path) ? '' : 'The code for this module is added by a later web-3d-base version.\n'}${m.removable ? '\nThis module is optional: deleting this folder does not stop the application from running.\n' : ''}`,
        });
    }
  }
  return files;
}
