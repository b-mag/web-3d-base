import { FACTIONS, RULES, START_SPOTS, WORLD } from '../config';
import { heightAt, noise2, rng } from './terrain';

export type Mode = 'standard' | 'sandshark';
export type UnitKind = 'harvester' | 'saboteur';

export const UnitState = {
  Idle: 0,
  Moving: 1,
  ToField: 2,
  Harvesting: 3,
  Returning: 4,
  Unloading: 5,
  Attacking: 6,
} as const;
export type UnitState = (typeof UnitState)[keyof typeof UnitState];

export interface Unit {
  id: number;
  kind: UnitKind;
  faction: number;
  x: number;
  z: number;
  heading: number;
  state: UnitState;
  cargo: number;
  /** Destination (moving / to field / returning). */
  tx: number;
  tz: number;
  /** Unit or building being sabotaged. */
  target: number;
  /** Where this harvester was last harvesting (it goes back there after unloading). */
  fx: number;
  fz: number;
  repathAt: number;
}

export interface BuildJob {
  kind: UnitKind;
  remaining: number;
  total: number;
}

export interface Building {
  id: number;
  kind: 'refinery';
  faction: number;
  x: number;
  z: number;
  heading: number;
  disabledUntil: number;
  queue: BuildJob[];
}

export interface Faction {
  id: number;
  name: string;
  color: string;
  kind: 'human' | 'ai';
  credits: number;
  /** userIds of the people controlling this faction (CO-OP = several). */
  members: string[];
  spot: number;
  harvested: number;
  /** AI only: next time it tries a sabotage run. */
  nextSabotageAt: number;
}

export type EventType = 'explode' | 'unload' | 'built' | 'sabotage' | 'joined';

export interface WorldEvent {
  id: number;
  type: EventType;
  x: number;
  z: number;
  t: number;
  faction: number;
  text?: string;
}

export interface Field {
  x: number;
  z: number;
  r: number;
  /** Silicon levels left (updated every second). */
  remaining: number;
}

export interface World {
  seed: number;
  t: number;
  mode: Mode;
  nextId: number;
  factions: Faction[];
  buildings: Building[];
  units: Unit[];
  events: WorldEvent[];
  /** Current silicon level per cell (0–255). */
  silicon: Uint8Array;
  /** Maximum level per cell (where fields are). Rebuilt from the seed, never sent. */
  siliconMax: Uint8Array;
  fields: Field[];
  /** Highest order sequence number processed per userId. */
  acks: Record<string, number>;
  siliconRev: number;
}

/** Cell index for a world position, or -1 outside the grid. */
export function cellAt(x: number, z: number): number {
  const i = Math.floor((x + WORLD.half) / WORLD.cell);
  const j = Math.floor((z + WORLD.half) / WORLD.cell);
  if (i < 0 || j < 0 || i >= WORLD.grid || j >= WORLD.grid) return -1;
  return j * WORLD.grid + i;
}

export function cellCenter(index: number): [number, number] {
  const i = index % WORLD.grid;
  const j = Math.floor(index / WORLD.grid);
  return [-WORLD.half + (i + 0.5) * WORLD.cell, -WORLD.half + (j + 0.5) * WORLD.cell];
}

/** Silicon fields from the seed: one near every base for fairness, more scattered across the planet. */
export function generateFields(seed: number): { fields: Field[]; max: Uint8Array } {
  const random = rng(seed + 7);
  const fields: Field[] = [];
  for (const [sx, sz] of START_SPOTS) {
    const a = Math.atan2(-sz, -sx) + (random() - 0.5) * 0.8; // towards the middle
    fields.push({ x: sx + Math.cos(a) * 26, z: sz + Math.sin(a) * 26, r: 9 + random() * 3, remaining: 0 });
  }
  let attempts = 0;
  while (fields.length < 16 && attempts++ < 400) {
    const x = (random() - 0.5) * WORLD.size * 0.86;
    const z = (random() - 0.5) * WORLD.size * 0.86;
    const r = 6 + random() * 8;
    if (Math.hypot(x, z) < 16) continue; // keep the landing pad clear
    if (START_SPOTS.some(([sx, sz]) => Math.hypot(x - sx, z - sz) < 22)) continue;
    if (fields.some((f) => Math.hypot(x - f.x, z - f.z) < f.r + r + 4)) continue;
    fields.push({ x, z, r, remaining: 0 });
  }
  const max = new Uint8Array(WORLD.grid * WORLD.grid);
  for (let c = 0; c < max.length; c++) {
    const [x, z] = cellCenter(c);
    let best = 0;
    for (const f of fields) {
      const d = Math.hypot(x - f.x, z - f.z) / f.r;
      const wobble = noise2(x * 0.25, z * 0.25, seed + 55) * 0.55;
      const v = 1 - d + wobble - 0.25;
      if (v > best) best = v;
    }
    max[c] = best > 0.05 ? Math.min(255, Math.round(90 + best * 260)) : 0;
  }
  return { fields, max };
}

export function createFaction(world: World, spot: number, kind: 'human' | 'ai', members: string[]): Faction {
  const def = FACTIONS[spot]!;
  const faction: Faction = {
    id: spot,
    name: def.name,
    color: def.color,
    kind,
    credits: RULES.startCredits,
    members,
    spot,
    harvested: 0,
    nextSabotageAt: 0,
  };
  world.factions.push(faction);
  const [sx, sz] = START_SPOTS[spot]!;
  const heading = Math.atan2(-sx, -sz);
  world.buildings.push({ id: world.nextId++, kind: 'refinery', faction: spot, x: sx, z: sz, heading, disabledUntil: 0, queue: [] });
  for (let i = 0; i < 2; i++) spawnUnit(world, 'harvester', spot, true);
  return faction;
}

/** Puts a new unit next to its faction's refinery. `autoHarvest` sends harvesters straight to work (Dune 2 style). */
export function spawnUnit(world: World, kind: UnitKind, faction: number, autoHarvest: boolean): Unit | null {
  if (world.units.length >= RULES.maxUnits) return null;
  const refinery = world.buildings.find((b) => b.faction === faction);
  if (!refinery) return null;
  const angle = refinery.heading + (Math.random() - 0.5) * 2.2;
  const dist = 7 + Math.random() * 3;
  const unit: Unit = {
    id: world.nextId++,
    kind,
    faction,
    x: refinery.x + Math.sin(angle) * dist,
    z: refinery.z + Math.cos(angle) * dist,
    heading: angle,
    state: UnitState.Idle,
    cargo: 0,
    tx: 0,
    tz: 0,
    target: 0,
    fx: NaN,
    fz: NaN,
    repathAt: 0,
  };
  world.units.push(unit);
  if (kind === 'harvester' && autoHarvest) {
    unit.state = UnitState.ToField;
    unit.fx = NaN;
  }
  return unit;
}

/** A brand-new planet with the AI opponent in place. Human factions are added as people join. */
export function createWorld(seed: number, mode: Mode = 'standard'): World {
  const { fields, max } = generateFields(seed);
  const world: World = {
    seed,
    t: 0,
    mode,
    nextId: 1,
    factions: [],
    buildings: [],
    units: [],
    events: [],
    silicon: max.slice(),
    siliconMax: max,
    fields,
    acks: {},
    siliconRev: 1,
  };
  const ai = createFaction(world, 1, 'ai', []);
  ai.nextSabotageAt = 150;
  return world;
}

export function groundY(world: World, x: number, z: number): number {
  return heightAt(x, z, world.seed);
}
