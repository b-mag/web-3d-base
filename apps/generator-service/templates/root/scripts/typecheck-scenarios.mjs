// Typechecks every scenario under scenarios/ (and the scenario's model tool, tools/meshy) when present.
// These folders are optional and deletable, so this finds them instead of listing them.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const dir = join(root, 'scenarios');
const tsc = createRequire(join(root, 'package.json')).resolve('typescript/bin/tsc');
const found = [
  ...(existsSync(dir) ? readdirSync(dir).map((name) => `scenarios/${name}`) : []),
  'tools/meshy',
].filter((p) => existsSync(join(root, p, 'tsconfig.json')));
for (const p of found) {
  console.log(`tsc -p ${p}`);
  execFileSync(process.execPath, [tsc, '-p', join(root, p)], { stdio: 'inherit' });
}
if (found.length === 0) console.log('No scenarios to typecheck.');
