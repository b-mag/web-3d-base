import type { FeedRecord } from './types';

interface Route {
  /** Centre and radii of an elliptical loop. */
  cx: number;
  cz: number;
  rx: number;
  rz: number;
}

interface Truck {
  id: string;
  name: string;
  route: Route;
  /** Position along the loop, radians. */
  angle: number;
  /** Radians per second. */
  rate: number;
  /** Seconds left at a stop (0 = moving). */
  stopFor: number;
}

/** Deterministic pseudo-random numbers so the simulation is the same every run. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

/**
 * Simulated fleet for local development and tests: trucks drive elliptical loops, occasionally
 * stopping to load. Replace it with your real feed by pointing FEED_URL at your API.
 */
export class TruckSimulator {
  private readonly trucks: Truck[];

  constructor(count = 8, seed = 7) {
    const random = rng(seed);
    this.trucks = Array.from({ length: count }, (_, i) => ({
      id: `truck-${String(i + 1).padStart(2, '0')}`,
      name: `Truck ${String(i + 1).padStart(2, '0')}`,
      // A depot area behind the origin: in view of the default camera, but never in front of the sample model.
      route: { cx: (random() - 0.5) * 24, cz: -22 + (random() - 0.5) * 8, rx: 4 + random() * 5, rz: 3 + random() * 3 },
      angle: random() * Math.PI * 2,
      rate: (0.08 + random() * 0.12) * (random() > 0.5 ? 1 : -1),
      stopFor: 0,
    }));
    this.random = random;
  }

  private readonly random: () => number;

  /** Advances the simulation by `seconds`. */
  step(seconds: number): void {
    for (const t of this.trucks) {
      if (t.stopFor > 0) {
        t.stopFor = Math.max(0, t.stopFor - seconds);
        continue;
      }
      t.angle += t.rate * seconds;
      if (this.random() < 0.004 * seconds * 10) t.stopFor = 3 + this.random() * 4;
    }
  }

  records(): FeedRecord[] {
    return this.trucks.map((t) => {
      const { cx, cz, rx, rz } = t.route;
      const x = cx + Math.cos(t.angle) * rx;
      const z = cz + Math.sin(t.angle) * rz;
      // Direction of travel = derivative of the ellipse, signed by the direction of rotation.
      const dx = -Math.sin(t.angle) * rx * Math.sign(t.rate);
      const dz = Math.cos(t.angle) * rz * Math.sign(t.rate);
      const moving = t.stopFor === 0;
      return {
        id: t.id,
        name: t.name,
        x: round(x),
        z: round(z),
        heading: round((Math.atan2(dx, dz) * 180) / Math.PI),
        speed: moving ? round(Math.abs(t.rate) * Math.hypot(rx, rz) * 3.6) : 0,
        status: moving ? 'moving' : 'loading',
      };
    });
  }
}

const round = (n: number) => Math.round(n * 100) / 100;
