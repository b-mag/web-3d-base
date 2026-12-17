import type { AppApi } from '@app/core';
import { createMapState, GeoCircle, GeoLine, GeoMap, GeoPolygon, Markers, useGeo, type MarkerItem } from '@app/geo';
import { Line } from '@react-three/drei';
import { useThree } from '@react-three/fiber';
import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { getEmergency, type EmergencyClient } from '../client';
import { assetPositions, insidePolygon } from '../plan';
import { MISSION_TYPES, type AssetKind, type Mission } from '../types';
import { MapSymbol } from '../ui/symbols';

export const MAP_STATE = createMapState('rts-emergency:map', { mode: '3d', basemap: 'satellite', terrain: true });
export const HOME = { lon: -93.35, lat: 30.08, distanceKm: 190 };
/** Altitudes are drawn taller than life so 500–5,000 ft bands are easy to tell apart at a regional view. */
export const ALT_EXAGGERATION = 6;
const ftToWorld = (ft: number) => ft * 0.0003048 * ALT_EXAGGERATION;

export function EmergencyMap(_: { api: AppApi }) {
  const client = getEmergency();
  if (!client) return null;
  return (
    <GeoMap store={MAP_STATE} home={HOME} terrainExaggeration={2}>
      <Layers client={client} />
    </GeoMap>
  );
}

function Layers({ client }: { client: EmergencyClient }) {
  useSyncExternalStore(client.subscribe, client.getVersion);
  const geo = useGeo();
  const s = client.situation;
  const is3d = geo.view.mode === '3d';
  const conflicted = new Set(client.conflicts.flatMap((c) => c.missionIds));
  const time = client.viewTime();
  useMapClicks(client);

  const markers: MarkerItem[] = [];
  if (s) {
    for (const r of s.rescues.filter((q) => q.status !== 'Rescued'))
      markers.push({ id: r.id, position: geo.toWorld3(r.lon, r.lat), node: <MapSymbol kind="rescue" label={String(r.people)} tone={r.priority === 'Life threat' ? 'critical' : r.status === 'Assigned' ? 'muted' : 'warning'} title={`${r.priority}: ${r.note} (${r.people})`} /> });
    for (const sh of s.shelters)
      markers.push({ id: sh.id, position: geo.toWorld3(sh.lon, sh.lat), node: <MapSymbol kind="shelter" label={`${Math.round((sh.occupancy / sh.capacity) * 100)}%`} tone={sh.status === 'Full' ? 'critical' : sh.occupancy / sh.capacity > 0.85 ? 'warning' : 'ok'} title={sh.name} /> });
    for (const g of s.gauges) markers.push({ id: g.id, position: geo.toWorld3(g.lon, g.lat), node: <MapSymbol kind="gauge" label={`${g.stageFt} ft`} tone={g.stageFt >= g.floodStageFt ? 'critical' : 'ok'} title={`${g.name}: ${g.stageFt} ft (flood stage ${g.floodStageFt} ft, ${g.trend.toLowerCase()})`} /> });
    for (const c of s.closures) markers.push({ id: c.id, position: geo.toWorld3(c.lon, c.lat), node: <MapSymbol kind="closure" tone="critical" title={`${c.road}: ${c.reason}`} /> });
    for (const d of s.depots) markers.push({ id: d.id, position: geo.toWorld3(d.lon, d.lat), node: <MapSymbol kind="depot" tone="ok" title={d.name} /> });
    for (const t of s.tracks)
      markers.push({ id: t.id, position: geo.toWorld3(t.lon, t.lat, is3d ? ftToWorld(t.altFt) : 0), node: <MapSymbol kind={t.kind === 'unknown' ? 'drone' : t.kind} tone={t.kind === 'unknown' ? 'hostile' : 'neutral'} heading={t.heading} label={t.callsign} title={`${t.callsign} — ${t.altFt.toLocaleString()} ft, ${t.speedKt} kt. ${t.note}`} /> });
    for (const p of assetPositions(client.missions, s.assets, time))
      markers.push({
        id: `asset-${p.asset.id}`,
        position: geo.toWorld3(p.at[0], p.at[1], is3d ? ftToWorld(p.altFt) : 0),
        node: <MapSymbol kind={p.asset.kind as AssetKind} tone={p.asset.status === 'Unavailable' ? 'critical' : 'friendly'} heading={p.heading} label={p.asset.name} title={`${p.asset.name}${p.missionId ? '' : ` — at ${p.asset.base}`}${p.asset.reason ? ` (${p.asset.reason})` : ''}`} />,
      });
  }
  for (const c of client.conflicts)
    markers.push({ id: `conf-${c.id}`, position: geo.toWorld3(c.at[0], c.at[1], is3d && c.alt ? ftToWorld(c.alt[1]) : 0), interactive: true, node: <button type="button" className="em-conflict-pin" title={`${c.title}: ${c.detail}`} onClick={() => client.select(c.missionIds[0]!)}>!</button> });

  return (
    <>
      {s?.floods.map((f) => <GeoPolygon key={f.id} points={f.polygon} color="#2563eb" opacity={0.32} lineWidth={1} />)}
      {s?.outages.map((o) => <GeoCircle key={o.id} lon={o.lon} lat={o.lat} radiusKm={o.radiusKm} color="#facc15" opacity={0.06} />)}
      {s?.weather.map((w) => <GeoCircle key={w.id} lon={w.lon} lat={w.lat} radiusKm={w.radiusKm} color={w.intensity === 'Heavy' ? '#ef4444' : w.intensity === 'Moderate' ? '#eab308' : '#22c55e'} opacity={w.kind === 'Storm cell' ? 0.3 : 0.15} />)}
      {client.missions.map((m) => (
        <MissionShape key={m.id} mission={m} is3d={is3d} selected={m.id === client.selectedId} conflict={conflicted.has(m.id)} dim={Date.parse(m.end) < time || Date.parse(m.start) > time + 6 * 3600_000} />
      ))}
      {client.drawing && <DrawingPreview points={client.drawing.points} color={MISSION_TYPES[client.drawing.type].color} closed={MISSION_TYPES[client.drawing.type].geometry === 'area'} />}
      <Markers items={markers} />
    </>
  );
}

function MissionShape({ mission: m, is3d, selected, conflict, dim }: { mission: Mission; is3d: boolean; selected: boolean; conflict: boolean; dim: boolean }) {
  const info = MISSION_TYPES[m.type];
  const color = conflict ? '#ef4444' : info.color;
  const opacity = dim ? 0.08 : selected ? 0.38 : 0.22;
  const air = info.air && m.ceilingFt > 0;
  if (info.geometry === 'area') {
    return <GeoPolygon points={m.points} color={color} opacity={opacity} lineWidth={selected ? 3 : 2} {...(is3d && air ? { extrude: { bottom: ftToWorld(m.floorFt), top: ftToWorld(m.ceilingFt) } } : {})} />;
  }
  if (is3d && air) return <Corridor mission={m} color={color} opacity={opacity} selected={selected} />;
  return (
    <>
      {selected && <GeoLine points={m.points} color="#ffffff" width={9} opacity={0.6} />}
      <GeoLine points={m.points} color={color} width={m.type === 'ground-route' ? 4 : 5} dashed={m.type === 'ground-route'} opacity={dim ? 0.35 : 1} />
    </>
  );
}

/** An air route as a 3D tube of airspace: its width on the map, from floor to ceiling. */
function Corridor({ mission: m, color, opacity, selected }: { mission: Mission; color: string; opacity: number; selected: boolean }) {
  const geo = useGeo();
  const width = Math.max(0.3, m.widthNm * 1.852);
  const boxes = useMemo(() => {
    const bottom = ftToWorld(m.floorFt);
    const top = ftToWorld(m.ceilingFt);
    const out: { pos: [number, number, number]; len: number; angle: number; h: number }[] = [];
    for (let i = 1; i < m.points.length; i++) {
      const a = geo.toWorld3(m.points[i - 1]![0], m.points[i - 1]![1]);
      const b = geo.toWorld3(m.points[i]![0], m.points[i]![1]);
      const len = Math.hypot(b[0] - a[0], b[2] - a[2]);
      const ground = Math.max(a[1], b[1]);
      out.push({ pos: [(a[0] + b[0]) / 2, ground + (bottom + top) / 2, (a[2] + b[2]) / 2], len, angle: Math.atan2(b[0] - a[0], b[2] - a[2]), h: Math.max(0.05, top - bottom) });
    }
    return out;
  }, [m.points, m.floorFt, m.ceilingFt, geo]);
  return (
    <group>
      {boxes.map((b, i) => (
        <mesh key={i} position={b.pos} rotation={[0, b.angle, 0]} renderOrder={1}>
          <boxGeometry args={[width, b.h, b.len + width * 0.5]} />
          <meshBasicMaterial color={color} transparent opacity={opacity + 0.08} depthWrite={false} />
        </mesh>
      ))}
      <GeoLine points={m.points} color={selected ? '#ffffff' : color} width={selected ? 3 : 2} lift={ftToWorld(m.ceilingFt)} />
    </group>
  );
}

function DrawingPreview({ points, color, closed }: { points: [number, number][]; color: string; closed: boolean }) {
  const geo = useGeo();
  const world = points.map(([lon, lat]) => geo.toWorld3(lon, lat, 0.05));
  const line = closed && world.length > 2 ? [...world, world[0]!] : world;
  return (
    <>
      {line.length > 1 && <Line points={line} color={color} lineWidth={3} dashed dashSize={6} gapSize={4} depthTest={false} renderOrder={3} />}
      <Markers items={points.map((p, i) => ({ id: `v${i}`, position: geo.toWorld3(p[0], p[1]), node: <span className="em-vertex" /> }))} />
    </>
  );
}

/** Clicks on the map: add points while drawing; otherwise select the plan item under the pointer. */
function useMapClicks(client: EmergencyClient) {
  const geo = useGeo();
  const gl = useThree((s) => s.gl);
  useEffect(() => {
    const el = gl.domElement;
    let down: [number, number] | null = null;
    const onDown = (e: PointerEvent) => void (down = [e.clientX, e.clientY]);
    const onUp = (e: PointerEvent) => {
      if (!down || e.button !== 0 || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return;
      if (client.drawing) {
        const p = geo.pick(e.clientX, e.clientY);
        if (p) client.addPoint(p);
        return;
      }
      // Nearest plan item on screen (lines within 10 px, or inside an area).
      const lonlat = geo.pick(e.clientX, e.clientY);
      let best: string | null = null;
      let bestD = 10;
      for (const m of client.missions) {
        const scr = m.points.map((p) => geo.project(p[0], p[1]));
        if (scr.some((p) => !p)) continue;
        const pts = scr as [number, number][];
        const closed = MISSION_TYPES[m.type].geometry === 'area';
        for (let i = 1; i < pts.length + (closed ? 1 : 0); i++) {
          const a = pts[i - 1]!;
          const b = pts[i % pts.length]!;
          const d = distToSeg([e.clientX, e.clientY], a, b);
          if (d < bestD) {
            bestD = d;
            best = m.id;
          }
        }
        if (!best && closed && lonlat && insidePolygon(lonlat, m.points)) best = m.id;
      }
      client.select(best);
    };
    const onDbl = (e: MouseEvent) => {
      if (!client.drawing) return;
      e.preventDefault();
      client.finishDrawing();
    };
    const onKey = (e: KeyboardEvent) => {
      if (!client.drawing) return;
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      if (e.key === 'Enter') client.finishDrawing();
      if (e.key === 'Escape') client.cancelDrawing();
      if (e.key === 'Backspace') client.undoPoint();
    };
    el.addEventListener('pointerdown', onDown);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('dblclick', onDbl);
    window.addEventListener('keydown', onKey);
    return () => {
      el.removeEventListener('pointerdown', onDown);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('dblclick', onDbl);
      window.removeEventListener('keydown', onKey);
    };
  }, [gl, geo, client]);
}

function distToSeg(p: [number, number], a: [number, number], b: [number, number]) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}
