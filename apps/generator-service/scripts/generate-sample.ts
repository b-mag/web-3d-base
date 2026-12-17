/**
 * Generates a project from a set of wizard answers without the UI — used to verify templates.
 * Usage: tsx scripts/generate-sample.ts <outputParentDir> <projectName> [answersJson] [layout] [overridesJson]
 */
import { rm } from 'node:fs/promises';
import path from 'node:path';
import { buildProjectSpec, findConflicts, recommend, withDefaults, type LayoutId, type StackSelection } from '@web3d/stack-rules';
import { planFiles } from '../src/scaffold/plan';
import { writeProject } from '../src/scaffold/write';

const [parent = '.generated', name = 'sample-app', answersJson = '{}', layoutArg, overridesJson = '{}'] = process.argv.slice(2);
const answers = withDefaults(JSON.parse(answersJson));
const rec = recommend(answers);
const selection = { ...rec.selection, ...JSON.parse(overridesJson) } as StackSelection;
const conflicts = findConflicts(selection);
if (conflicts.length) throw new Error(conflicts.map((c) => c.message).join('\n'));
const spec = buildProjectSpec({ projectName: name, layout: (layoutArg as LayoutId) || rec.layout, selection, answers });
const parentDir = path.resolve(parent);
await rm(path.join(parentDir, name), { recursive: true, force: true });
const target = await writeProject(parentDir, name, planFiles(spec));
console.log(`Generated ${target} (layout ${spec.layout}, 3D: ${selection.renderer3d})`);
