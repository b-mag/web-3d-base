import type { AppApi } from '@app/core';
import { MISSION_TYPES, type Asset, type AssetKind, type LonLat, type Mission, type Situation } from './types';

// ---------------------------------------------------------------------------------------------
// The plan lives in the scene: one hidden entity per mission, so edits are saved, undoable and shared live.

const IDENTITY = { position: [0, 0, 0] as [number, number, number], rotation: [0, 0, 0] as [number, number, number], scale: [1, 1, 1] as [number, number, number] };

export function missionsOf(api: AppApi): Mission[] {
  return Object.values(api.store.getScene().entities)
    .filter((e) => e.kind === 'mission' && e.meta.mission)
    .map((e) => e.meta.mission as Mission)
    .sort((a, b) => a.start.localeCompare(b.start) || a.name.localeCompare(b.name));
}

export function addMission(api: AppApi, m: Mission, record = true) {
  return api.store.dispatch({ type: 'entity/add', entity: { id: m.id, name: m.name, kind: 'mission', transform: IDENTITY, meta: { hidden: true, mission: m } } }, { record });
}

export function updateMission(api: AppApi, m: Mission) {
  return api.store.dispatch({ type: 'entity/meta', id: m.id, meta: { mission: m } });
}

export function removeMission(api: AppApi, id: string) {
  return api.store.dispatch({ type: 'entity/remove', id });
}

export const newMissionId = () => `m-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

// ---------------------------------------------------------------------------------------------
// Geometry on a local flat approximation (fine for a region a few hundred km across).

const KX = 111.32 * Math.cos((30 * Math.PI) / 180);
const KY = 110.57;
type XY = [number, number];
const xy = (p: LonLat): XY => [p[0] * KX, p[1] * KY];

function pointSeg(p: XY, a: XY, b: XY): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = dx * dx + dy * dy || 1e-12;
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

function segsCross(a: XY, b: XY, c: XY, d: XY): boolean {
  const o = (p: XY, q: XY, r: XY) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  return o(a, b, c) !== o(a, b, d) && o(c, d, a) !== o(c, d, b);
}

function segSeg(a: XY, b: XY, c: XY, d: XY): number {
  if (segsCross(a, b, c, d)) return 0;
  return Math.min(pointSeg(a, c, d), pointSeg(b, c, d), pointSeg(c, a, b), pointSeg(d, a, b));
}

export function insidePolygon(p: LonLat, poly: LonLat[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]!;
    const [xj, yj] = poly[j]!;
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function segments(points: LonLat[], closed: boolean): [XY, XY][] {
  const out: [XY, XY][] = [];
  for (let i = 1; i < points.length; i++) out.push([xy(points[i - 1]!), xy(points[i]!)]);
  if (closed && points.length > 2) out.push([xy(points.at(-1)!), xy(points[0]!)]);
  return out;
}

const isArea = (m: Mission) => MISSION_TYPES[m.type].geometry === 'area';
const halfWidthKm = (m: Mission) => (isArea(m) ? 0 : (m.widthNm * 1.852) / 2);

/** Horizontal gap between two plan items in km (0 = they touch or overlap). */
export function horizontalGapKm(a: Mission, b: Mission): number {
  if (isArea(a) && a.points.length > 2 && b.points.some((p) => insidePolygon(p, a.points))) return 0;
  if (isArea(b) && b.points.length > 2 && a.points.some((p) => insidePolygon(p, b.points))) return 0;
  let best = Infinity;
  for (const [p, q] of segments(a.points, isArea(a))) for (const [r, s] of segments(b.points, isArea(b))) best = Math.min(best, segSeg(p, q, r, s));
  return best;
}

/** Distance in km from a point to a plan item (0 = inside an area). */
export function distanceToMissionKm(p: LonLat, m: Mission): number {
  if (isArea(m) && m.points.length > 2 && insidePolygon(p, m.points)) return 0;
  let best = Infinity;
  for (const [a, b] of segments(m.points, isArea(m))) best = Math.min(best, pointSeg(xy(p), a, b));
  return best;
}

// ---------------------------------------------------------------------------------------------
// Conflicts

export interface Conflict {
  id: string;
  kind: 'airspace' | 'weather' | 'traffic' | 'road' | 'asset';
  missionIds: string[];
  title: string;
  detail: string;
  at: LonLat;
  /** Overlapping altitude band, feet. */
  alt?: [number, number];
  /** Overlapping time window. */
  time?: [string, string];
}

const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

/**
 * Everything in the plan that needs a planner's attention:
 *  - airspace: two air items overlap on the map AND in altitude AND in time;
 *  - weather: a storm cell is on an air item that is active now or in the next hour;
 *  - traffic: an unknown drone is inside a low air item;
 *  - road: a closure or flooded area is on a convoy route;
 *  - asset: a mission's aircraft, boat or truck is out of service.
 */
export function findConflicts(missions: Mission[], situation: Situation | null, now = Date.now()): Conflict[] {
  const out: Conflict[] = [];
  const live = missions.filter((m) => m.status !== 'Complete' && m.points.length >= 2);
  for (let i = 0; i < live.length; i++) {
    for (let j = i + 1; j < live.length; j++) {
      const a = live[i]!;
      const b = live[j]!;
      if (!MISSION_TYPES[a.type].air || !MISSION_TYPES[b.type].air) continue;
      const altLo = Math.max(a.floorFt, b.floorFt);
      const altHi = Math.min(a.ceilingFt, b.ceilingFt);
      if (altLo >= altHi) continue;
      const tLo = Math.max(Date.parse(a.start), Date.parse(b.start));
      const tHi = Math.min(Date.parse(a.end), Date.parse(b.end));
      if (tLo >= tHi) continue;
      if (horizontalGapKm(a, b) > halfWidthKm(a) + halfWidthKm(b)) continue;
      const at = closestPoint(a, b);
      out.push({
        id: `air:${a.id}:${b.id}`,
        kind: 'airspace',
        missionIds: [a.id, b.id],
        title: `${a.name} × ${b.name}`,
        detail: `Altitude ${altLo.toLocaleString()}–${altHi.toLocaleString()} ft, ${fmtTime(new Date(tLo).toISOString())}–${fmtTime(new Date(tHi).toISOString())}`,
        at,
        alt: [altLo, altHi],
        time: [new Date(tLo).toISOString(), new Date(tHi).toISOString()],
      });
    }
  }
  if (!situation) return out;
  const soon = now + 3600_000;
  for (const m of live) {
    const active = Date.parse(m.start) < soon && Date.parse(m.end) > now;
    if (MISSION_TYPES[m.type].air && active) {
      for (const w of situation.weather) {
        if (w.kind !== 'Storm cell' || m.floorFt > w.topFt) continue;
        if (distanceToMissionKm([w.lon, w.lat], m) <= w.radiusKm + halfWidthKm(m)) {
          out.push({ id: `wx:${m.id}:${w.id}`, kind: 'weather', missionIds: [m.id], title: `Storm cell on ${m.name}`, detail: `${w.intensity}, tops ${Math.round(w.topFt / 1000)}k ft, moving ${Math.round(w.speedKt)} kt`, at: [w.lon, w.lat] });
        }
      }
      for (const t of situation.tracks) {
        if (t.kind !== 'unknown' || t.altFt < m.floorFt || t.altFt > m.ceilingFt) continue;
        if (distanceToMissionKm([t.lon, t.lat], m) <= halfWidthKm(m) + 1) {
          out.push({ id: `tr:${m.id}:${t.id}`, kind: 'traffic', missionIds: [m.id], title: `Unknown drone in ${m.name}`, detail: `${t.callsign} at ${t.altFt} ft`, at: [t.lon, t.lat] });
        }
      }
    }
    if (m.type === 'ground-route' && active) {
      for (const c of situation.closures) {
        if (distanceToMissionKm([c.lon, c.lat], m) < 1.5) out.push({ id: `rd:${m.id}:${c.id}`, kind: 'road', missionIds: [m.id], title: `${m.name} blocked`, detail: `${c.road}: ${c.reason}`, at: [c.lon, c.lat] });
      }
      for (const f of situation.floods) {
        const hit = m.points.find((p) => insidePolygon(p, f.polygon));
        if (hit) out.push({ id: `fl:${m.id}:${f.id}`, kind: 'road', missionIds: [m.id], title: `${m.name} crosses flood water`, detail: `${f.name}, about ${f.depthFt} ft deep`, at: hit });
      }
    }
    if (m.asset && m.status !== 'Planned') {
      const a = situation.assets.find((x) => x.id === m.asset);
      if (a && a.status === 'Unavailable' && Date.parse(m.end) > now) {
        out.push({ id: `as:${m.id}`, kind: 'asset', missionIds: [m.id], title: `${a.name} out of service`, detail: `${a.reason ?? 'Unavailable'} — reassign ${m.name}`, at: a.baseAt });
      }
    }
  }
  return out;
}

function closestPoint(a: Mission, b: Mission): LonLat {
  let best: LonLat = a.points[0]!;
  let bestD = Infinity;
  for (const p of a.points) {
    const d = distanceToMissionKm(p, b);
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  for (const p of b.points) {
    const d = distanceToMissionKm(p, a);
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  return best;
}

// ---------------------------------------------------------------------------------------------
// Where assets are at a given time, following the plan (for the live picture and for rehearsals)

const SPEED_KT: Record<AssetKind, number> = { helicopter: 110, airplane: 220, drone: 35, truck: 26, boat: 15 };

export interface AssetPosition {
  asset: Asset;
  at: LonLat;
  heading: number;
  altFt: number;
  missionId: string | null;
}

function along(points: LonLat[], distKm: number): { at: LonLat; heading: number } {
  let left = distKm;
  for (let i = 1; i < points.length; i++) {
    const a = xy(points[i - 1]!);
    const b = xy(points[i]!);
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (left <= len || i === points.length - 1) {
      const t = len ? Math.min(1, left / len) : 0;
      const heading = ((Math.atan2(b[0] - a[0], b[1] - a[1]) * 180) / Math.PI + 360) % 360;
      return { at: [points[i - 1]![0] + (points[i]![0] - points[i - 1]![0]) * t, points[i - 1]![1] + (points[i]![1] - points[i - 1]![1]) * t], heading };
    }
    left -= len;
  }
  return { at: points[0]!, heading: 0 };
}

const lengthKm = (points: LonLat[]) => points.slice(1).reduce((s, p, i) => s + Math.hypot(...(xy(p).map((v, k) => v - xy(points[i]!)[k]!) as [number, number])), 0);

export function assetPositions(missions: Mission[], assets: Asset[], time: number): AssetPosition[] {
  return assets.map((asset) => {
    const m = missions.find((x) => x.asset === asset.id && x.status !== 'Complete' && Date.parse(x.start) <= time && Date.parse(x.end) > time && x.points.length >= 2);
    if (!m || asset.status === 'Unavailable') return { asset, at: asset.baseAt, heading: 0, altFt: 0, missionId: null };
    const elapsedH = (time - Date.parse(m.start)) / 3600_000;
    const distKm = elapsedH * SPEED_KT[asset.kind] * 1.852;
    const alt = MISSION_TYPES[m.type].air ? Math.round((m.floorFt + m.ceilingFt) / 2) : 0;
    if (isArea(m)) {
      // Fly a racetrack around the area's centre.
      const c: LonLat = [m.points.reduce((s, p) => s + p[0], 0) / m.points.length, m.points.reduce((s, p) => s + p[1], 0) / m.points.length];
      const r = Math.max(0.5, Math.min(...m.points.map((p) => Math.hypot(...((xy(p).map((v, k) => v - xy(c)[k]!) as [number, number]))))) * 0.6);
      const a = distKm / r;
      return { asset, at: [c[0] + (Math.cos(a) * r) / KX, c[1] + (Math.sin(a) * r) / KY], heading: ((90 - (a * 180) / Math.PI - 90) % 360 + 360) % 360, altFt: alt, missionId: m.id };
    }
    // Out and back along the route.
    const len = Math.max(0.1, lengthKm(m.points));
    const lap = distKm % (2 * len);
    const pts = lap <= len ? m.points : [...m.points].reverse();
    const p = along(pts, lap <= len ? lap : lap - len);
    return { asset, at: p.at, heading: p.heading, altFt: alt, missionId: m.id };
  });
}
