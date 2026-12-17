import { AI, RULES, SAND_SHARK, WORLD } from '../config';
import { cellAt, cellCenter, spawnUnit, UnitState, type Building, type Unit, type World } from './world';

type Log = (text: string, important?: boolean) => void;

const DOCK_DISTANCE = 6;

function refineryOf(world: World, faction: number): Building | undefined {
  return world.buildings.find((b) => b.faction === faction);
}

/** Turns towards (tx, tz) and drives; returns true on arrival. */
function drive(u: Unit, tx: number, tz: number, speed: number, dt: number, arriveWithin = 0.8): boolean {
  const dx = tx - u.x;
  const dz = tz - u.z;
  const dist = Math.hypot(dx, dz);
  if (dist <= arriveWithin) return true;
  const want = Math.atan2(dx, dz);
  let diff = want - u.heading;
  diff = Math.atan2(Math.sin(diff), Math.cos(diff));
  const turn = Math.min(Math.abs(diff), 3.2 * dt) * Math.sign(diff);
  u.heading += turn;
  // Slow down while turning hard, like a heavy vehicle.
  const step = Math.min(dist, speed * dt * (1 - Math.min(0.7, Math.abs(diff) / Math.PI)));
  u.x += Math.sin(u.heading) * step;
  u.z += Math.cos(u.heading) * step;
  return false;
}

/** Nearest cell with silicon within `radiusCells` of (x, z). */
function nearestSiliconCell(world: World, x: number, z: number, radiusCells: number): number {
  const ci = Math.floor((x + WORLD.half) / WORLD.cell);
  const cj = Math.floor((z + WORLD.half) / WORLD.cell);
  let best = -1;
  let bestD = Infinity;
  for (let j = Math.max(0, cj - radiusCells); j <= Math.min(WORLD.grid - 1, cj + radiusCells); j++) {
    for (let i = Math.max(0, ci - radiusCells); i <= Math.min(WORLD.grid - 1, ci + radiusCells); i++) {
      const idx = j * WORLD.grid + i;
      if (world.silicon[idx]! < 8) continue;
      const d = (i - ci) ** 2 + (j - cj) ** 2;
      if (d < bestD) {
        bestD = d;
        best = idx;
      }
    }
  }
  return best;
}

/** Nearest field that still has silicon. */
function nearestField(world: World, x: number, z: number) {
  let best = null;
  let bestD = Infinity;
  for (const f of world.fields) {
    if (f.remaining < 50) continue;
    const d = Math.hypot(f.x - x, f.z - z);
    if (d < bestD) {
      bestD = d;
      best = f;
    }
  }
  return best;
}

/** Spatial hash so crowds of harvesters spread out without O(n²) checks. */
function separate(world: World, dt: number) {
  const size = 3;
  const grid = new Map<number, Unit[]>();
  const key = (x: number, z: number) => (Math.floor(x / size) + 1000) * 4096 + (Math.floor(z / size) + 1000);
  for (const u of world.units) {
    const k = key(u.x, u.z);
    const list = grid.get(k);
    if (list) list.push(u);
    else grid.set(k, [u]);
  }
  for (const u of world.units) {
    if (u.state === UnitState.Unloading) continue;
    const gx = Math.floor(u.x / size);
    const gz = Math.floor(u.z / size);
    let px = 0;
    let pz = 0;
    for (let ox = -1; ox <= 1; ox++) {
      for (let oz = -1; oz <= 1; oz++) {
        const list = grid.get((gx + ox + 1000) * 4096 + (gz + oz + 1000));
        if (!list) continue;
        for (const o of list) {
          if (o === u) continue;
          const dx = u.x - o.x;
          const dz = u.z - o.z;
          const d2 = dx * dx + dz * dz;
          const min = u.kind === 'saboteur' || o.kind === 'saboteur' ? 1.2 : 2.6;
          if (d2 > 0.0001 && d2 < min * min) {
            const d = Math.sqrt(d2);
            px += (dx / d) * (min - d);
            pz += (dz / d) * (min - d);
          }
        }
      }
    }
    u.x += Math.max(-1, Math.min(1, px)) * dt * 3;
    u.z += Math.max(-1, Math.min(1, pz)) * dt * 3;
  }
}

function stepHarvester(world: World, u: Unit, dt: number, log: Log) {
  const refinery = refineryOf(world, u.faction);
  switch (u.state) {
    case UnitState.Moving:
      if (drive(u, u.tx, u.tz, RULES.harvesterSpeed, dt)) u.state = UnitState.Idle;
      break;
    case UnitState.ToField: {
      // Pick a target cell near the remembered field spot, or the nearest field.
      if (world.t >= u.repathAt || Number.isNaN(u.tx)) {
        u.repathAt = world.t + 3;
        let cell = Number.isNaN(u.fx) ? -1 : nearestSiliconCell(world, u.fx, u.fz, 6);
        if (cell < 0) {
          const f = nearestField(world, u.x, u.z);
          if (f) cell = nearestSiliconCell(world, f.x, f.z, Math.ceil(f.r / WORLD.cell) + 2);
        }
        if (cell < 0) {
          // Nothing to harvest right now (or totals not counted yet): look again shortly.
          u.repathAt = world.t + 2;
          u.tx = u.x;
          u.tz = u.z;
          break;
        }
        [u.tx, u.tz] = cellCenter(cell);
        u.repathAt = world.t + 3;
      }
      if (drive(u, u.tx, u.tz, RULES.harvesterSpeed, dt, 1)) u.state = UnitState.Harvesting;
      break;
    }
    case UnitState.Harvesting: {
      const cell = cellAt(u.x, u.z);
      if (cell >= 0 && world.silicon[cell]! > 0) {
        const want = Math.min(RULES.harvestRate * dt, RULES.capacity - u.cargo);
        const levels = Math.min(world.silicon[cell]!, Math.ceil(want / RULES.siliconPerLevel));
        world.silicon[cell] = world.silicon[cell]! - levels;
        u.cargo = Math.min(RULES.capacity, u.cargo + levels * RULES.siliconPerLevel);
        world.siliconRev++;
        u.fx = u.x;
        u.fz = u.z;
        // Creep slowly across the field while harvesting.
        u.heading += Math.sin(world.t * 0.7 + u.id) * dt * 0.6;
        u.x += Math.sin(u.heading) * dt * 0.6;
        u.z += Math.cos(u.heading) * dt * 0.6;
      } else {
        const next = nearestSiliconCell(world, u.x, u.z, 5);
        if (next >= 0) {
          [u.tx, u.tz] = cellCenter(next);
          if (drive(u, u.tx, u.tz, RULES.harvesterSpeed * 0.6, dt, 0.6)) {
            /* arrived next to more silicon */
          }
        } else {
          u.state = u.cargo > RULES.capacity * 0.3 ? UnitState.Returning : UnitState.ToField;
          u.fx = NaN;
          u.repathAt = 0;
        }
      }
      if (u.cargo >= RULES.capacity) u.state = UnitState.Returning;
      break;
    }
    case UnitState.Returning: {
      if (!refinery) {
        u.state = UnitState.Idle;
        break;
      }
      const dockX = refinery.x + Math.sin(refinery.heading) * DOCK_DISTANCE;
      const dockZ = refinery.z + Math.cos(refinery.heading) * DOCK_DISTANCE;
      if (drive(u, dockX, dockZ, RULES.harvesterSpeed, dt, 2.2)) {
        if (refinery.disabledUntil > world.t) break; // wait at the dock
        u.state = UnitState.Unloading;
      }
      break;
    }
    case UnitState.Unloading: {
      if (!refinery || refinery.disabledUntil > world.t) {
        u.state = UnitState.Returning;
        break;
      }
      const amount = Math.min(u.cargo, RULES.unloadRate * dt);
      u.cargo -= amount;
      const faction = world.factions.find((f) => f.id === u.faction);
      if (faction) {
        faction.credits += amount;
        faction.harvested += amount;
      }
      if (u.cargo <= 0.5) {
        u.cargo = 0;
        world.events.push({ id: world.nextId++, type: 'unload', x: refinery.x, z: refinery.z, t: world.t, faction: u.faction });
        u.state = UnitState.ToField;
        u.repathAt = 0;
        u.tx = NaN;
      }
      break;
    }
    case UnitState.Idle:
      break;
  }
  void log;
}

function stepSaboteur(world: World, u: Unit, dt: number, log: Log) {
  if (u.state === UnitState.Moving) {
    if (drive(u, u.tx, u.tz, RULES.saboteurSpeed, dt)) u.state = UnitState.Idle;
    return;
  }
  if (u.state !== UnitState.Attacking) return;
  const unitTarget = world.units.find((o) => o.id === u.target);
  const buildingTarget = unitTarget ? undefined : world.buildings.find((b) => b.id === u.target);
  if ((!unitTarget || unitTarget.faction === u.faction) && (!buildingTarget || buildingTarget.faction === u.faction)) {
    u.state = UnitState.Idle;
    return;
  }
  const tx = unitTarget?.x ?? buildingTarget!.x;
  const tz = unitTarget?.z ?? buildingTarget!.z;
  if (!drive(u, tx, tz, RULES.saboteurSpeed, dt, buildingTarget ? 4.5 : 2.2)) return;

  // Boom.
  const attacker = world.factions.find((f) => f.id === u.faction);
  world.units.splice(world.units.indexOf(u), 1);
  world.events.push({ id: world.nextId++, type: 'explode', x: tx, z: tz, t: world.t, faction: u.faction });
  if (unitTarget) {
    world.units.splice(world.units.indexOf(unitTarget), 1);
    const victim = world.factions.find((f) => f.id === unitTarget.faction);
    log(`${attacker?.name ?? 'Someone'} destroyed a ${unitTarget.kind} belonging to ${victim?.name ?? 'another faction'}.`, true);
  } else if (buildingTarget) {
    buildingTarget.disabledUntil = world.t + RULES.refineryDisabledSeconds;
    world.events.push({ id: world.nextId++, type: 'sabotage', x: tx, z: tz, t: world.t, faction: buildingTarget.faction });
    const victim = world.factions.find((f) => f.id === buildingTarget.faction);
    log(`${attacker?.name ?? 'Someone'} sabotaged the ${victim?.name ?? 'enemy'} refinery: offline for ${RULES.refineryDisabledSeconds} s.`, true);
  }
}

function stepBuildings(world: World, dt: number, log: Log) {
  for (const b of world.buildings) {
    if (b.disabledUntil > world.t) continue;
    const job = b.queue[0];
    if (!job) continue;
    job.remaining -= world.mode === 'sandshark' ? dt * (job.total / SAND_SHARK.buildSeconds) : dt;
    if (job.remaining > 0) continue;
    b.queue.shift();
    const u = spawnUnit(world, job.kind, b.faction, true);
    if (u) {
      world.events.push({ id: world.nextId++, type: 'built', x: u.x, z: u.z, t: world.t, faction: b.faction });
      const f = world.factions.find((x) => x.id === b.faction);
      if (f?.kind === 'human' && world.mode === 'standard') log(`${f.name}: ${job.kind} ready.`);
    }
  }
}

function stepAi(world: World, random: () => number, log: Log) {
  for (const f of world.factions) {
    if (f.kind !== 'ai') continue;
    const refinery = refineryOf(world, f.id);
    if (!refinery) continue;
    const mine = world.units.filter((u) => u.faction === f.id);
    const harvesters = mine.filter((u) => u.kind === 'harvester');
    const queued = refinery.queue.filter((q) => q.kind === 'harvester').length;
    if (harvesters.length + queued < AI.harvesterTarget && f.credits >= RULES.harvesterCost + 100) {
      f.credits -= RULES.harvesterCost;
      refinery.queue.push({ kind: 'harvester', remaining: RULES.harvesterBuildSeconds, total: RULES.harvesterBuildSeconds });
    }
    for (const h of harvesters) if (h.state === UnitState.Idle) {
      h.state = UnitState.ToField;
      h.repathAt = 0;
    }
    // Sabotage runs against human harvesters (sometimes the refinery).
    if (world.t >= f.nextSabotageAt && world.factions.some((x) => x.kind === 'human')) {
      f.nextSabotageAt = world.t + AI.sabotageInterval + (random() - 0.5) * 2 * AI.sabotageJitter;
      if (f.credits >= RULES.saboteurCost) {
        f.credits -= RULES.saboteurCost;
        refinery.queue.push({ kind: 'saboteur', remaining: RULES.saboteurBuildSeconds, total: RULES.saboteurBuildSeconds });
        log(`${f.name} is building a saboteur…`, true);
      }
    }
    for (const s of mine) {
      if (s.kind !== 'saboteur' || s.state !== UnitState.Idle) continue;
      const enemyHarvesters = world.units.filter((u) => u.kind === 'harvester' && world.factions.find((x) => x.id === u.faction)?.kind === 'human');
      const enemyRefineries = world.buildings.filter((b) => world.factions.find((x) => x.id === b.faction)?.kind === 'human');
      const pickRefinery = random() < 0.3 && enemyRefineries.length > 0;
      const target = pickRefinery ? enemyRefineries[Math.floor(random() * enemyRefineries.length)] : enemyHarvesters[Math.floor(random() * enemyHarvesters.length)];
      if (target) {
        s.state = UnitState.Attacking;
        s.target = target.id;
      }
    }
  }
}

function regrow(world: World, dt: number, random: () => number) {
  const per = RULES.regrowCellsPerSecond * dt * (world.mode === 'sandshark' ? SAND_SHARK.regrowMultiplier : 1);
  let count = Math.floor(per) + (random() < per % 1 ? 1 : 0);
  let tries = count * 20;
  while (count > 0 && tries-- > 0) {
    const c = Math.floor(random() * world.silicon.length);
    if (world.siliconMax[c]! > world.silicon[c]!) {
      world.silicon[c] = Math.min(world.siliconMax[c]!, world.silicon[c]! + 6);
      world.siliconRev++;
      count--;
    }
  }
}

function updateFieldTotals(world: World) {
  for (const f of world.fields) {
    let sum = 0;
    const r = Math.ceil(f.r / WORLD.cell) + 2;
    const ci = Math.floor((f.x + WORLD.half) / WORLD.cell);
    const cj = Math.floor((f.z + WORLD.half) / WORLD.cell);
    for (let j = Math.max(0, cj - r); j <= Math.min(WORLD.grid - 1, cj + r); j++)
      for (let i = Math.max(0, ci - r); i <= Math.min(WORLD.grid - 1, ci + r); i++) sum += world.silicon[j * WORLD.grid + i]!;
    f.remaining = sum;
  }
}

/** Advances the world by dt seconds. */
export function step(world: World, dt: number, random: () => number, log: Log): void {
  const before = Math.floor(world.t);
  world.t += dt;
  if (Math.floor(world.t) !== before) updateFieldTotals(world);
  if (world.mode === 'sandshark') for (const f of world.factions) f.credits = Math.max(f.credits, 99999);

  stepBuildings(world, dt, log);
  for (const u of [...world.units]) {
    if (u.kind === 'harvester') stepHarvester(world, u, dt, log);
    else stepSaboteur(world, u, dt, log);
  }
  separate(world, dt);
  for (const u of world.units) {
    const r = Math.hypot(u.x, u.z);
    if (r > WORLD.bound) {
      u.x *= WORLD.bound / r;
      u.z *= WORLD.bound / r;
    }
  }
  stepAi(world, random, log);
  regrow(world, dt, random);
  world.events = world.events.filter((e) => world.t - e.t < 4);
}
