/**
 * A drivable network built from US Interstate geometry (Natural Earth, public domain): line ends that meet are
 * joined into junctions, and trucks are routed with Dijkstra's shortest path. Platform-neutral (no DOM/Node).
 */
import interstates from '../data/interstates.json';

export type LonLat = [number, number];

interface Edge {
  to: number;
  km: number;
  /** Points from this node to `to`, both ends included. */
  points: LonLat[];
  road: string;
}

const rad = Math.PI / 180;
export function km(a: LonLat, b: LonLat): number {
  const dLat = (b[1] - a[1]) * rad;
  const dLon = (b[0] - a[0]) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function headingDeg(a: LonLat, b: LonLat): number {
  const y = Math.sin((b[0] - a[0]) * rad) * Math.cos(b[1] * rad);
  const x = Math.cos(a[1] * rad) * Math.sin(b[1] * rad) - Math.sin(a[1] * rad) * Math.cos(b[1] * rad) * Math.cos((b[0] - a[0]) * rad);
  return ((Math.atan2(y, x) / rad) + 360) % 360;
}

export interface Route {
  points: LonLat[];
  /** Cumulative km at each point. */
  cum: number[];
  km: number;
  roads: string[];
}

export class RoadNetwork {
  readonly nodes: LonLat[] = [];
  private readonly edges: Edge[][] = [];
  private readonly component: number[] = [];
  private mainComponent = 0;
  private readonly cache = new Map<string, Route | null>();

  constructor(snapKm = 6) {
    const lines = (interstates as unknown as { lines: { n: string; c: LonLat[] }[] }).lines;
    const grid = new Map<string, number[]>();
    const cell = 0.1;
    const nodeFor = (p: LonLat): number => {
      const gx = Math.floor(p[0] / cell);
      const gy = Math.floor(p[1] / cell);
      for (let dx = -1; dx <= 1; dx++)
        for (let dy = -1; dy <= 1; dy++)
          for (const id of grid.get(`${gx + dx},${gy + dy}`) ?? []) if (km(this.nodes[id]!, p) < snapKm) return id;
      const id = this.nodes.push(p) - 1;
      this.edges.push([]);
      const key = `${gx},${gy}`;
      grid.set(key, [...(grid.get(key) ?? []), id]);
      return id;
    };
    for (const line of lines) {
      if (line.c.length < 2) continue;
      const a = nodeFor(line.c[0]!);
      const b = nodeFor(line.c.at(-1)!);
      if (a === b) continue;
      let length = 0;
      for (let i = 1; i < line.c.length; i++) length += km(line.c[i - 1]!, line.c[i]!);
      const road = `I-${line.n}`;
      this.edges[a]!.push({ to: b, km: length, points: line.c, road });
      this.edges[b]!.push({ to: a, km: length, points: [...line.c].reverse(), road });
    }
    // Keep to the largest connected part of the network.
    const sizes = new Map<number, number>();
    for (let start = 0; start < this.nodes.length; start++) {
      if (this.component[start] !== undefined) continue;
      const stack = [start];
      this.component[start] = start;
      let count = 0;
      while (stack.length) {
        const n = stack.pop()!;
        count++;
        for (const e of this.edges[n]!) {
          if (this.component[e.to] === undefined) {
            this.component[e.to] = start;
            stack.push(e.to);
          }
        }
      }
      sizes.set(start, count);
    }
    this.mainComponent = [...sizes.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0;
  }

  /** Nearest junction on the main network. */
  nearestNode(p: LonLat): number {
    let best = 0;
    let bestKm = Infinity;
    for (let i = 0; i < this.nodes.length; i++) {
      if (this.component[i] !== this.mainComponent) continue;
      const d = km(this.nodes[i]!, p);
      if (d < bestKm) {
        bestKm = d;
        best = i;
      }
    }
    return best;
  }

  /** Shortest route between two junctions (cached). */
  route(from: number, to: number): Route | null {
    const key = `${from}>${to}`;
    if (this.cache.has(key)) return this.cache.get(key)!;
    const dist = new Float64Array(this.nodes.length).fill(Infinity);
    const prev: (Edge & { from: number })[] = [];
    const done = new Uint8Array(this.nodes.length);
    dist[from] = 0;
    // Binary heap of [distance, node].
    const heap: [number, number][] = [[0, from]];
    const push = (item: [number, number]) => {
      heap.push(item);
      let i = heap.length - 1;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (heap[p]![0] <= heap[i]![0]) break;
        [heap[p], heap[i]] = [heap[i]!, heap[p]!];
        i = p;
      }
    };
    const pop = (): [number, number] => {
      const top = heap[0]!;
      const last = heap.pop()!;
      if (heap.length) {
        heap[0] = last;
        let i = 0;
        for (;;) {
          const l = i * 2 + 1;
          const r = l + 1;
          let m = i;
          if (l < heap.length && heap[l]![0] < heap[m]![0]) m = l;
          if (r < heap.length && heap[r]![0] < heap[m]![0]) m = r;
          if (m === i) break;
          [heap[m], heap[i]] = [heap[i]!, heap[m]!];
          i = m;
        }
      }
      return top;
    };
    while (heap.length) {
      const [d, n] = pop();
      if (done[n]) continue;
      done[n] = 1;
      if (n === to) break;
      for (const e of this.edges[n]!) {
        const nd = d + e.km;
        if (nd < dist[e.to]!) {
          dist[e.to] = nd;
          prev[e.to] = { ...e, from: n };
          push([nd, e.to]);
        }
      }
    }
    if (!Number.isFinite(dist[to]!)) {
      this.cache.set(key, null);
      return null;
    }
    const legs: (Edge & { from: number })[] = [];
    for (let n = to; n !== from; n = prev[n]!.from) legs.unshift(prev[n]!);
    const points: LonLat[] = [this.nodes[from]!];
    const roads: string[] = [];
    for (const leg of legs) {
      points.push(...leg.points.slice(1));
      if (roads.at(-1) !== leg.road) roads.push(leg.road);
    }
    const cum = [0];
    for (let i = 1; i < points.length; i++) cum.push(cum[i - 1]! + km(points[i - 1]!, points[i]!));
    const route = { points, cum, km: cum.at(-1)!, roads };
    this.cache.set(key, route);
    return route;
  }
}

/** Position and heading a distance along a route. */
export function along(route: Route, distKm: number): { at: LonLat; heading: number; index: number } {
  const d = Math.max(0, Math.min(route.km, distKm));
  let lo = 0;
  let hi = route.cum.length - 1;
  while (lo < hi - 1) {
    const mid = (lo + hi) >> 1;
    if (route.cum[mid]! <= d) lo = mid;
    else hi = mid;
  }
  const a = route.points[lo]!;
  const b = route.points[Math.min(lo + 1, route.points.length - 1)]!;
  const span = route.cum[lo + 1]! - route.cum[lo]! || 1;
  const t = (d - route.cum[lo]!) / span;
  return { at: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], heading: headingDeg(a, b), index: lo };
}
