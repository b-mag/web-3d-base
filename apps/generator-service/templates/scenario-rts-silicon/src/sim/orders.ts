import { RULES, START_SPOTS } from '../config';
import { cellAt, createFaction, spawnUnit, UnitState, type Mode, type UnitKind, type World } from './world';

export type Order =
  | { type: 'move'; units: number[]; x: number; z: number }
  | { type: 'harvest'; units: number[]; x: number; z: number }
  | { type: 'return'; units: number[] }
  | { type: 'stop'; units: number[] }
  | { type: 'sabotage'; units: number[]; target: number }
  | { type: 'build'; kind: UnitKind }
  | { type: 'spawn'; count: number }
  | { type: 'mode'; mode: Mode }
  | { type: 'join'; mode: 'coop' | 'vs'; name: string }
  | { type: 'reset' };

export interface OrderEnvelope {
  seq: number;
  by: string;
  order: Order;
}

export function factionOf(world: World, userId: string) {
  return world.factions.find((f) => f.kind === 'human' && f.members.includes(userId)) ?? null;
}

/**
 * Applies one person's order to the world, if they are allowed to give it.
 * Returns a message for the activity log, or null.
 */
export function applyOrder(world: World, by: string, order: Order, log: (text: string) => void): 'reset' | null {
  if (order.type === 'join') {
    if (factionOf(world, by)) return null;
    const humans = world.factions.filter((f) => f.kind === 'human');
    if (order.mode === 'coop' && humans.length > 0) {
      humans[0]!.members.push(by);
      log(`${order.name} joined ${humans[0]!.name} (CO-OP).`);
      return null;
    }
    const free = [0, 2, 3].find((spot) => !world.factions.some((f) => f.spot === spot));
    if (free === undefined) {
      humans[0]?.members.push(by);
      log(`${order.name} joined ${humans[0]?.name ?? 'a team'} — every base site is taken.`);
      return null;
    }
    const f = createFaction(world, free, 'human', [by]);
    world.events.push({ id: world.nextId++, type: 'joined', x: START_SPOTS[free]![0], z: START_SPOTS[free]![1], t: world.t, faction: f.id, text: order.name });
    log(`${order.name} took a base as ${f.name}${humans.length ? ' (VS)' : ''}.`);
    return null;
  }

  const faction = factionOf(world, by);
  if (!faction) return null;

  if (order.type === 'reset') return 'reset';
  if (order.type === 'mode') {
    if (world.mode !== order.mode) log(order.mode === 'sandshark' ? 'Sand shark mode: unlimited credits for load testing.' : 'Standard mode.');
    world.mode = order.mode;
    return null;
  }
  if (order.type === 'spawn') {
    if (world.mode !== 'sandshark') return null;
    const n = Math.max(1, Math.min(500, Math.floor(order.count)));
    let made = 0;
    for (let i = 0; i < n; i++) if (spawnUnit(world, 'harvester', faction.id, true)) made++;
    log(`Spawned ${made} harvesters (${world.units.length} units in the world).`);
    return null;
  }
  if (order.type === 'build') {
    const refinery = world.buildings.find((b) => b.faction === faction.id);
    if (!refinery) return null;
    const cost = order.kind === 'harvester' ? RULES.harvesterCost : RULES.saboteurCost;
    if (world.mode === 'standard') {
      if (faction.credits < cost) return null;
      faction.credits -= cost;
    }
    const total = order.kind === 'harvester' ? RULES.harvesterBuildSeconds : RULES.saboteurBuildSeconds;
    refinery.queue.push({ kind: order.kind, remaining: total, total });
    return null;
  }

  // Unit orders: only for this faction's own units.
  const units = world.units.filter((u) => u.faction === faction.id && order.units.includes(u.id));
  for (const u of units) {
    switch (order.type) {
      case 'move':
        u.state = UnitState.Moving;
        u.tx = order.x + (units.length > 1 ? (Math.random() - 0.5) * Math.sqrt(units.length) * 2.5 : 0);
        u.tz = order.z + (units.length > 1 ? (Math.random() - 0.5) * Math.sqrt(units.length) * 2.5 : 0);
        break;
      case 'harvest':
        if (u.kind !== 'harvester') break;
        if (cellAt(order.x, order.z) < 0) break;
        u.fx = order.x;
        u.fz = order.z;
        u.state = u.cargo >= RULES.capacity ? UnitState.Returning : UnitState.ToField;
        u.tx = order.x;
        u.tz = order.z;
        break;
      case 'return':
        if (u.kind === 'harvester') u.state = UnitState.Returning;
        break;
      case 'stop':
        u.state = UnitState.Idle;
        break;
      case 'sabotage':
        if (u.kind !== 'saboteur') break;
        u.state = UnitState.Attacking;
        u.target = order.target;
        break;
    }
  }
  return null;
}
