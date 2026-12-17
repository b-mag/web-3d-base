/** Tuning for RTS-SILICON. Change freely — nothing outside this scenario depends on these numbers. */

export const WORLD = {
  /** The planet surface is a square of this many units, centred on the origin. */
  size: 220,
  half: 110,
  /** Silicon is tracked on a grid of cells across the whole surface. */
  grid: 110,
  cell: 2,
  /** Units stay inside this radius from the centre. */
  bound: 104,
};

export const RULES = {
  startCredits: 1200,
  harvesterCost: 300,
  saboteurCost: 150,
  harvesterBuildSeconds: 6,
  saboteurBuildSeconds: 4,
  /** Silicon a harvester carries when full. */
  capacity: 700,
  /** Silicon per second while harvesting. */
  harvestRate: 70,
  /** Silicon per second while unloading at a refinery. */
  unloadRate: 400,
  harvesterSpeed: 6,
  saboteurSpeed: 10,
  /** Seconds a sabotaged refinery stays out of action. */
  refineryDisabledSeconds: 25,
  /** Silicon per cell level (cells hold 0–255 levels). */
  siliconPerLevel: 4,
  /** Cells regrowing per second (a slow bloom, like spice in Dune 2). */
  regrowCellsPerSecond: 50,
  maxUnits: 3000,
  /** Simulation steps per second. */
  tickRate: 10,
  /** Snapshots published per second for other users. */
  publishRate: 5,
};

export const SAND_SHARK = {
  /** Sand shark mode: infinite credits, near-instant builds, fast regrowth — for load testing. */
  buildSeconds: 0.25,
  regrowMultiplier: 12,
};

export const AI = {
  harvesterTarget: 4,
  /** First sabotage attempt after this many seconds, then every interval (± jitter). */
  firstSabotageAt: 150,
  sabotageInterval: 95,
  sabotageJitter: 25,
};

/** Base sites, far apart like Dune 2. Index 1 is always the AI opponent. */
export const START_SPOTS: readonly [number, number][] = [
  [-70, -58],
  [70, 58],
  [70, -58],
  [-70, 58],
];

export const FACTIONS: readonly { name: string; color: string }[] = [
  { name: 'Amber Consortium', color: '#ff8a2a' },
  { name: 'Violet Syndicate', color: '#c23cff' },
  { name: 'Teal Collective', color: '#22e3d2' },
  { name: 'Sulfur Guild', color: '#e6dc3a' },
];

/** Gentle planet curvature: enough to feel like the surface of a small world. */
export const CURVATURE = 0.0011;
