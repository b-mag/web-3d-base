#!/usr/bin/env tsx
/**
 * Generates the RTS-SILICON models with Meshy (text to 3D) and drops them into
 * scenarios/rts-silicon/assets/models/<name>.glb, where the scenario picks them up automatically.
 *
 *   npm run models                          generate every model that doesn't exist yet
 *   npm run models -- --dry-run             show what would be generated and what it would cost
 *   npm run models -- --only=harvester      just these (comma-separated)
 *   npm run models -- --force=harvester     regenerate these even if the .glb exists
 *   npm run models -- --budget=200          never spend more than this many credits in one run (default 400)
 *
 * The API key is read from the MESHY_API_KEY environment variable only — it is never written anywhere.
 * Started tasks are remembered in tools/meshy/.meshy-state.json, so if the script is interrupted, running it
 * again picks the same tasks back up instead of paying for them twice.
 */
import { existsSync } from 'node:fs';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';

const API = 'https://api.meshy.ai/openapi';
const AI_MODEL = 'meshy-7.5';
const TEXTURE_MODEL = 'meshy-7';
/** Meshy's price for one model with PBR textures (mesh 20 + texture 10). Used for the budget check. */
const COST_PER_MODEL = 30;
const POLL_MS = 10_000;
const TIMEOUT_MS = 30 * 60_000;

interface ModelPrompt {
  name: string;
  prompt: string;
  texture: string;
  polycount: number;
}
interface PromptFile {
  style: string;
  models: ModelPrompt[];
}
interface Task {
  id: string;
  status: 'PENDING' | 'IN_PROGRESS' | 'SUCCEEDED' | 'FAILED' | 'CANCELED';
  progress?: number;
  model_urls?: { glb?: string };
  output?: { model_urls?: { glb?: string } };
  task_error?: { message?: string };
  consumed_credits?: number;
}
type State = Record<string, { taskId: string; startedAt: string }>;

// ---------- paths ----------

const root = path.resolve(import.meta.dirname, '../../..');
const scenarioDir = path.join(root, 'scenarios', 'rts-silicon');
const promptsFile = path.join(scenarioDir, 'assets', 'meshy-prompts.json');
const modelsDir = path.join(scenarioDir, 'assets', 'models');
const stateFile = path.join(import.meta.dirname, '..', '.meshy-state.json');

// ---------- arguments ----------

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, v] = a.replace(/^--/, '').split('=');
    return [k!, v ?? 'true'];
  }),
);
const list = (v: string | undefined) => (v && v !== 'true' ? v.split(',').map((s) => s.trim()).filter(Boolean) : []);
const dryRun = args['dry-run'] === 'true';
const only = list(args.only);
const force = args.force === 'true' ? ['*'] : list(args.force);
const budget = Number(args.budget ?? 400);

// ---------- helpers ----------

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const say = (text: string) => console.log(text);

function apiKey(): string {
  const key = process.env.MESHY_API_KEY?.trim();
  if (!key) {
    console.error(
      [
        'MESHY_API_KEY is not set.',
        'Windows: setx MESHY_API_KEY "your-key"  (then open a new terminal)',
        'macOS/Linux: export MESHY_API_KEY="your-key"',
        'Get a key at https://www.meshy.ai/api',
      ].join('\n'),
    );
    process.exit(1);
  }
  return key;
}

async function meshy<T>(method: 'GET' | 'POST', route: string, body?: unknown): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`${API}${route}`, {
      method,
      headers: { Authorization: `Bearer ${apiKey()}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    if (res.status === 429 && attempt < 6) {
      const wait = Number(res.headers.get('retry-after') ?? 10) * 1000;
      say(`  Meshy asked us to slow down; waiting ${Math.round(wait / 1000)} s…`);
      await sleep(wait);
      continue;
    }
    if (res.status >= 500 && attempt < 3) {
      await sleep(5000 * (attempt + 1));
      continue;
    }
    const text = await res.text();
    if (!res.ok) {
      const hint =
        res.status === 401 ? ' (check MESHY_API_KEY)' : res.status === 402 ? ' (not enough credits, or the API key has a credit limit)' : '';
      throw new Error(`Meshy ${method} ${route} failed: ${res.status}${hint} ${text.slice(0, 300)}`);
    }
    return (text ? JSON.parse(text) : {}) as T;
  }
}

async function loadState(): Promise<State> {
  try {
    return JSON.parse(await readFile(stateFile, 'utf8')) as State;
  } catch {
    return {};
  }
}
async function saveState(state: State) {
  await writeFile(stateFile, `${JSON.stringify(state, null, 2)}\n`);
}

function glbOf(task: Task) {
  return task.output?.model_urls?.glb ?? task.model_urls?.glb;
}

/** Shrinks the model with the project's asset pipeline when it is part of this project (optional). */
async function optimize(bytes: Uint8Array): Promise<Uint8Array> {
  const pipeline = path.join(root, 'tools', 'asset-pipeline', 'src', 'index.ts');
  if (!existsSync(pipeline)) return bytes;
  try {
    const mod = (await import(pipeline)) as {
      optimizeGlb: (b: Uint8Array, o: { mesh: string }) => Promise<{ output: Uint8Array; stats: { savedPercent: number } }>;
    };
    const { output, stats } = await mod.optimizeGlb(bytes, { mesh: process.env.MESH_COMPRESSION ?? '__MESH_COMPRESSION__' });
    say(`  optimized: ${stats.savedPercent}% smaller`);
    return output;
  } catch (err) {
    say(`  (kept the original file; optimizing failed: ${err instanceof Error ? err.message : String(err)})`);
    return bytes;
  }
}

// ---------- main ----------

const prompts = JSON.parse(await readFile(promptsFile, 'utf8')) as PromptFile;
const unknown = [...only, ...force.filter((f) => f !== '*')].filter((n) => !prompts.models.some((m) => m.name === n));
if (unknown.length) {
  console.error(`Unknown model name(s): ${unknown.join(', ')}. Known: ${prompts.models.map((m) => m.name).join(', ')}`);
  process.exit(1);
}

const state = await loadState();
const wanted = prompts.models.filter((m) => only.length === 0 || only.includes(m.name));
const plan = wanted.map((m) => {
  const file = path.join(modelsDir, `${m.name}.glb`);
  const forced = force.includes('*') || force.includes(m.name);
  const action = state[m.name] ? 'resume' : existsSync(file) && !forced ? 'skip' : 'create';
  return { model: m, file, action };
});
const toCreate = plan.filter((p) => p.action === 'create');
const cost = toCreate.length * COST_PER_MODEL;

say('RTS-SILICON models (Meshy text to 3D)');
for (const p of plan) {
  const label = { create: `generate (~${COST_PER_MODEL} credits)`, resume: 'resume the task already started (no new cost)', skip: 'already exists, skipping' }[p.action];
  say(`  ${p.model.name.padEnd(10)} ${label}`);
}
say(`Estimated cost: ${cost} credits (budget ${budget}).`);

if (dryRun) {
  say('Dry run: nothing was sent to Meshy.');
  process.exit(0);
}
if (plan.every((p) => p.action === 'skip')) {
  say('Nothing to do. Use --force=<name> to regenerate a model.');
  process.exit(0);
}
if (cost > budget) {
  console.error(`That is over the budget of ${budget} credits. Raise it with --budget=${cost}, or pick models with --only=…`);
  process.exit(1);
}
if (cost > 0) {
  const { balance } = await meshy<{ balance: number }>('GET', '/v2/balance');
  say(`Your Meshy balance: ${balance} credits.`);
  if (balance < cost) {
    console.error('Not enough credits for this run.');
    process.exit(1);
  }
}

// Start new tasks.
for (const p of toCreate) {
  const m = p.model;
  const res = await meshy<{ result?: string; id?: string }>('POST', '/v2/text-to-3d', {
    prompt: `${m.prompt}. ${prompts.style}`.slice(0, 800),
    ai_model: AI_MODEL,
    should_texture: true,
    texture_model: TEXTURE_MODEL,
    texture_prompt: `${m.texture}. ${prompts.style}`.slice(0, 600),
    enable_pbr: true,
    texture_resolution: '2k',
    should_remesh: true,
    topology: 'triangle',
    target_polycount: m.polycount,
    target_formats: ['glb'],
    origin_at: 'bottom',
  });
  const taskId = res.result ?? res.id;
  if (!taskId) throw new Error(`Meshy did not return a task id for ${m.name}: ${JSON.stringify(res)}`);
  state[m.name] = { taskId, startedAt: new Date().toISOString() };
  await saveState(state);
  say(`Started ${m.name} (task ${taskId}).`);
}

// Wait for every task we own and download the results.
await mkdir(modelsDir, { recursive: true });
let spent = 0;
const failures: string[] = [];
for (const p of plan.filter((x) => state[x.model.name])) {
  const name = p.model.name;
  const { taskId, startedAt } = state[name]!;
  say(`Waiting for ${name}…`);
  let task: Task;
  let lastProgress = -1;
  for (;;) {
    task = await meshy<Task>('GET', `/v2/tasks/${taskId}`);
    if (task.status === 'SUCCEEDED' || task.status === 'FAILED' || task.status === 'CANCELED') break;
    if ((task.progress ?? 0) !== lastProgress) {
      lastProgress = task.progress ?? 0;
      say(`  ${name}: ${task.status.toLowerCase().replace('_', ' ')} ${lastProgress}%`);
    }
    if (Date.now() - Date.parse(startedAt) > TIMEOUT_MS) break;
    await sleep(POLL_MS);
  }
  spent += task.consumed_credits ?? 0;
  const url = glbOf(task);
  if (task.status !== 'SUCCEEDED' || !url) {
    const why = task.task_error?.message || (task.status === 'SUCCEEDED' ? 'no .glb in the result' : task.status.toLowerCase());
    failures.push(`${name}: ${why}`);
    if (task.status === 'FAILED' || task.status === 'CANCELED') {
      delete state[name]; // a failed task can't be resumed; the next run starts a new one
      await saveState(state);
    }
    continue;
  }
  const res = await fetch(url);
  if (!res.ok) {
    failures.push(`${name}: download failed (${res.status}). Run again within 3 days to retry the download for free.`);
    continue;
  }
  const original = new Uint8Array(await res.arrayBuffer());
  const bytes = await optimize(original);
  const tmp = `${p.file}.tmp`;
  await writeFile(tmp, bytes);
  await rename(tmp, p.file);
  say(`  saved scenarios/rts-silicon/assets/models/${name}.glb (${(bytes.length / 1024).toFixed(0)} KB)`);
  delete state[name];
  await saveState(state);
}

if (spent) say(`Meshy reports ${spent} credits used.`);
if (failures.length) {
  console.error(`Some models did not finish:\n  ${failures.join('\n  ')}`);
  process.exit(1);
}
say('Done. Restart `npm run dev` (or reload the page) to see the new models. If one faces the wrong way, see assets/models/overrides.json in the scenario README.');
