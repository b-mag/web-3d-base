import type { Mode, Unit, UnitKind, World, WorldEvent } from './world';
import { createWorld, UnitState } from './world';

/**
 * The world as sent to other people and saved with the scene: compact JSON.
 * Units are a flat number array (STRIDE numbers per unit) to keep snapshots small even with thousands of harvesters.
 */
export interface Snapshot {
  v: 1;
  seed: number;
  t: number;
  mode: Mode;
  nextId: number;
  host: string;
  f: { id: number; name: string; color: string; kind: 'human' | 'ai'; credits: number; members: string[]; spot: number; harvested: number; sab: number }[];
  b: { id: number; faction: number; x: number; z: number; h: number; dis: number; q: [UnitKind, number, number][] }[];
  u: number[];
  e: WorldEvent[];
  acks: Record<string, number>;
}

export const STRIDE = 11;
const KIND_CODE: Record<UnitKind, number> = { harvester: 0, saboteur: 1 };
const CODE_KIND: UnitKind[] = ['harvester', 'saboteur'];

const r2 = (n: number) => Math.round(n * 100) / 100;

export function encode(world: World, host: string): Snapshot {
  const u: number[] = [];
  for (const x of world.units) {
    u.push(x.id, KIND_CODE[x.kind], x.faction, r2(x.x), r2(x.z), r2(x.heading), x.state, Math.round(x.cargo), r2(Number.isNaN(x.tx) ? 0 : x.tx), r2(Number.isNaN(x.tz) ? 0 : x.tz), x.target);
  }
  return {
    v: 1,
    seed: world.seed,
    t: r2(world.t),
    mode: world.mode,
    nextId: world.nextId,
    host,
    f: world.factions.map((f) => ({ id: f.id, name: f.name, color: f.color, kind: f.kind, credits: Math.round(f.credits), members: f.members, spot: f.spot, harvested: Math.round(f.harvested), sab: f.nextSabotageAt })),
    b: world.buildings.map((b) => ({ id: b.id, faction: b.faction, x: b.x, z: b.z, h: r2(b.heading), dis: r2(b.disabledUntil), q: b.queue.map((q) => [q.kind, r2(q.remaining), q.total]) })),
    u,
    e: world.events,
    acks: { ...world.acks },
  };
}

export interface UnitView {
  id: number;
  kind: UnitKind;
  faction: number;
  x: number;
  z: number;
  heading: number;
  state: UnitState;
  cargo: number;
}

export function unitsOf(s: Snapshot): UnitView[] {
  const out: UnitView[] = [];
  for (let i = 0; i < s.u.length; i += STRIDE) {
    out.push({ id: s.u[i]!, kind: CODE_KIND[s.u[i + 1]!]!, faction: s.u[i + 2]!, x: s.u[i + 3]!, z: s.u[i + 4]!, heading: s.u[i + 5]!, state: s.u[i + 6]! as UnitState, cargo: s.u[i + 7]! });
  }
  return out;
}

/** Rebuilds a full world from a snapshot (used when another person takes over running the simulation). */
export function decode(s: Snapshot, silicon: Uint8Array | null): World {
  const world = createWorld(s.seed, s.mode);
  world.t = s.t;
  world.nextId = s.nextId;
  world.acks = { ...s.acks };
  world.events = s.e;
  world.factions = s.f.map((f) => ({ id: f.id, name: f.name, color: f.color, kind: f.kind, credits: f.credits, members: [...f.members], spot: f.spot, harvested: f.harvested, nextSabotageAt: f.sab }));
  world.buildings = s.b.map((b) => ({ id: b.id, kind: 'refinery' as const, faction: b.faction, x: b.x, z: b.z, heading: b.h, disabledUntil: b.dis, queue: b.q.map(([kind, remaining, total]) => ({ kind, remaining, total })) }));
  world.units = [];
  for (let i = 0; i < s.u.length; i += STRIDE) {
    const unit: Unit = {
      id: s.u[i]!,
      kind: CODE_KIND[s.u[i + 1]!]!,
      faction: s.u[i + 2]!,
      x: s.u[i + 3]!,
      z: s.u[i + 4]!,
      heading: s.u[i + 5]!,
      state: s.u[i + 6]! as UnitState,
      cargo: s.u[i + 7]!,
      tx: s.u[i + 8]!,
      tz: s.u[i + 9]!,
      target: s.u[i + 10]!,
      fx: NaN,
      fz: NaN,
      repathAt: 0,
    };
    if (unit.state === UnitState.Harvesting) {
      unit.fx = unit.x;
      unit.fz = unit.z;
    }
    world.units.push(unit);
  }
  if (silicon && silicon.length === world.silicon.length) world.silicon.set(silicon);
  return world;
}

export function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

export function fromBase64(text: string): Uint8Array {
  const s = atob(text);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
