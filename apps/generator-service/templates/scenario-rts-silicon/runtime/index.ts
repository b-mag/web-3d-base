/**
 * RTS-SILICON's simulation. It runs in apps/server when the project has multi-user live sync (one shared,
 * authoritative world for everyone), otherwise in the browser. Either way it reads orders from the scene and
 * publishes the world back into it, so the browser code is the same in both cases.
 */
import { publishState, type ScenarioRuntime, type ScenarioRuntimeContext } from '@app/core';
import { RULES } from '../src/config';
import { ORDERS_PREFIX, SILICON_ID, WORLD_ID } from '../src/net/ids';
import { applyOrder, type OrderEnvelope } from '../src/sim/orders';
import { decode, encode, fromBase64, toBase64, type Snapshot } from '../src/sim/snapshot';
import { step } from '../src/sim/step';
import { rng } from '../src/sim/terrain';
import { createWorld, type World } from '../src/sim/world';

function run(ctx: ScenarioRuntimeContext): () => void {
  const random = rng(Date.now());
  const lastLog = new Map<string, number>();
  const log = (text: string, important = false) => {
    const now = Date.now();
    if (!important && now - (lastLog.get(text) ?? 0) < 4000) return;
    lastLog.set(text, now);
    ctx.log(text);
  };

  // Resume from the saved world, or start a new planet.
  const entities = ctx.scene.get().entities;
  const saved = entities[WORLD_ID]?.meta.snapshot as Snapshot | undefined;
  const savedSilicon = entities[SILICON_ID]?.meta.data as string | undefined;
  let world: World = saved ? decode(saved, savedSilicon ? fromBase64(savedSilicon) : null) : createWorld(Math.floor(Math.random() * 1e9));

  let tick = 0;
  let publishedSiliconRev = -1;
  const publishEvery = Math.round(RULES.tickRate / RULES.publishRate);

  const apply = (env: OrderEnvelope) => {
    if (env.seq <= (world.acks[env.by] ?? 0)) return;
    world.acks[env.by] = env.seq;
    if (applyOrder(world, env.by, env.order, (t) => log(t)) === 'reset') {
      const acks = world.acks;
      world = createWorld(Math.floor(Math.random() * 1e9), world.mode);
      world.acks = acks;
      publishedSiliconRev = -1;
      log('A new planet was generated.', true);
    }
  };

  const timer = setInterval(() => {
    // Nobody is watching: pause (the server keeps running; a browser runtime always has its person).
    if (ctx.people().length === 0) return;
    for (const e of Object.values(ctx.scene.get().entities)) {
      if (!e.id.startsWith(ORDERS_PREFIX)) continue;
      for (const env of (e.meta.orders ?? []) as OrderEnvelope[]) apply(env);
    }
    step(world, 1 / RULES.tickRate, random, (text, important) => log(text, important));
    tick++;
    if (tick % publishEvery === 0) publishState(ctx.scene, WORLD_ID, { snapshot: encode(world, ctx.where) }, 'rts-state');
    if ((tick % RULES.tickRate === 0 || publishedSiliconRev < 0) && world.siliconRev !== publishedSiliconRev) {
      publishedSiliconRev = world.siliconRev;
      publishState(ctx.scene, SILICON_ID, { data: toBase64(world.silicon), seed: world.seed }, 'rts-state');
    }
  }, 1000 / RULES.tickRate);

  return () => clearInterval(timer);
}

const runtime: ScenarioRuntime = { id: 'rts-silicon', start: run };
export default runtime;
