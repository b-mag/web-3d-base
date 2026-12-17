/**
 * Generates representative projects into .generated/ and runs each one's install, type check
 * and unit tests (and end-to-end tests with --e2e). Use it after changing anything in templates/.
 *
 * Usage: npm run verify:templates [-- --e2e] [-- --only=<name>[,<name>...]]
 */
import { spawnSync } from 'node:child_process';
import { rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildProjectSpec, findConflicts, recommend, withDefaults, type AnswerMap, type LayoutId } from '@web3d/stack-rules';
import { planFiles } from '../src/scaffold/plan';
import { writeProject } from '../src/scaffold/write';

const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(here, '..', '..', '..', '.generated');

const CASES: { name: string; answers: AnswerMap; layout: LayoutId }[] = [
  { name: 'verify-viewer', answers: {}, layout: 'sidebar-inspector' },
  { name: 'verify-immersive', answers: { sceneScale: 'object', scenario: 'rts-trucking' }, layout: 'immersive-hud' },
  {
    name: 'verify-tracking',
    answers: { visualization: 'secondary', sceneScale: 'region', users: 'multi-user-live', externalData: 'poll', auth: 'sso', roles: 'yes' },
    layout: 'topbar-bottompanel',
  },
  { name: 'verify-json-server', answers: { users: 'single-device', persistence: 'server', scenario: 'rts-trucking' }, layout: 'immersive-hud' },
  { name: 'verify-full-stack', answers: { users: 'multi-user-live', modelUploads: 'yes', targetDevices: 'mobile' }, layout: 'sidebar-inspector' },
  { name: 'verify-live-guests', answers: { users: 'multi-user-live', auth: 'none', scenario: 'rts-emergency' }, layout: 'sidebar-inspector' },
  { name: 'verify-stream-feed', answers: { users: 'single-device', externalData: 'stream', auth: 'sso', roles: 'no', sceneScale: 'region' }, layout: 'topbar-bottompanel' },
  { name: 'verify-2d', answers: { visualization: 'none' }, layout: 'sidebar-inspector' },
];

const args = process.argv.slice(2);
const e2e = args.includes('--e2e');
const only = args.find((a) => a.startsWith('--only='))?.slice(7).split(',');

function run(cwd: string, command: string): boolean {
  console.log(`  > ${command}`);
  const r = spawnSync(command, { cwd, stdio: 'inherit', shell: true });
  return r.status === 0;
}

const failures: string[] = [];
for (const c of CASES.filter((x) => !only || only.includes(x.name))) {
  console.log(`\n=== ${c.name} (${c.layout})`);
  const answers = withDefaults(c.answers);
  const { selection } = recommend(answers);
  const conflicts = findConflicts(selection);
  if (conflicts.length) throw new Error(`${c.name}: ${conflicts.map((x) => x.message).join('; ')}`);
  await rm(path.join(OUT, c.name), { recursive: true, force: true });
  const dir = await writeProject(OUT, c.name, planFiles(buildProjectSpec({ projectName: c.name, layout: c.layout, selection, answers })));

  const steps = ['npm install --no-audit --no-fund', 'npm run typecheck', 'npm run test', ...(e2e ? ['npx playwright install chromium', 'npm run test:e2e'] : [])];
  for (const step of steps) {
    if (!run(dir, step)) {
      failures.push(`${c.name}: ${step}`);
      break;
    }
  }
}

console.log(failures.length ? `\nFAILED:\n${failures.join('\n')}` : '\nAll generated projects passed.');
process.exit(failures.length ? 1 : 0);
