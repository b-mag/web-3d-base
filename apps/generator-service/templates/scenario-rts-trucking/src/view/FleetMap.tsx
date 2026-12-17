import type { AppApi } from '@app/core';
import { createMapState, GeoCircle, GeoLine, GeoMap, Label, useGeo } from '@app/geo';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { BoxGeometry, BufferGeometry, Color, Float32BufferAttribute, DoubleSide, InstancedMesh, Matrix4, MeshBasicMaterial, MeshStandardMaterial, Quaternion, Shape, ShapeGeometry, Vector3, type Mesh } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import interstates from '../../data/interstates.json';
import { getFleet, type FleetClient } from '../client';
import type { VehicleSummary } from '../types';

export const MAP_STATE = createMapState(`rts-trucking:map`, { mode: '2d', basemap: 'street', terrain: true });
export const HOME = { lon: -97, lat: 38.5, distanceKm: 4600 };

/** Colour that says the most important thing about a truck. */
export function truckColor(v: VehicleSummary): string {
  if (v.flag) return '#e5383b';
  if (v.alerts.includes('late')) return '#ff6b35';
  if (v.alerts.some((a) => a === 'late-risk' || a === 'hos-low' || a === 'fault' || a === 'temp' || a === 'speeding')) return '#f4b400';
  return { driving: '#1fbf75', stopped: '#8a99a6', loading: '#3d8bfd', resting: '#9a7fd6' }[v.status];
}

export function FleetMap(_: { api: AppApi }) {
  const fleet = getFleet();
  if (!fleet) return null;
  return (
    <GeoMap store={MAP_STATE} home={HOME} attribution={[{ text: 'Roads: Natural Earth', href: 'https://www.naturalearthdata.com' }]}>
      <FleetLayers fleet={fleet} />
    </GeoMap>
  );
}

function FleetLayers({ fleet }: { fleet: FleetClient }) {
  useSyncExternalStore(fleet.subscribe, fleet.getVersion);
  const geo = useGeo();
  const d = fleet.detail;
  return (
    <>
      {geo.view.basemap !== 'street' && <Interstates satellite={geo.view.basemap === 'satellite'} />}
      {fleet.alerts.map((a) => (
        <GeoCircle key={a.id} lon={a.lon} lat={a.lat} radiusKm={a.radiusKm} color={a.kind === 'weather' ? '#7b61ff' : '#ff8c1a'} opacity={a.kind === 'weather' ? 0.14 : 0.3} />
      ))}
      {d && d.route.length > 1 && (
        <>
          <GeoLine points={d.route} color="#0b5cff" width={6} opacity={0.35} />
          <GeoLine points={d.route} color="#4aa3ff" width={3} />
          <Destination lon={d.route.at(-1)![0]} lat={d.route.at(-1)![1]} label={d.load?.destination ?? ''} />
        </>
      )}
      <SafetyMarkers fleet={fleet} />
      <Trucks fleet={fleet} />
    </>
  );
}

/** The Interstate network (street tiles already show roads, so this is for the outline and satellite maps). */
function Interstates({ satellite }: { satellite: boolean }) {
  const geo = useGeo();
  const geometry = useMemo(() => {
    const positions: number[] = [];
    for (const line of (interstates as unknown as { lines: { c: [number, number][] }[] }).lines) {
      for (let i = 1; i < line.c.length; i++) {
        const a = geo.toWorld3(line.c[i - 1]![0], line.c[i - 1]![1], 0.01);
        const b = geo.toWorld3(line.c[i]![0], line.c[i]![1], 0.01);
        positions.push(...a, ...b);
      }
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(positions, 3));
    return g;
    // Rebuild when terrain heights change the ground.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [geo.frame, geo.view.mode, geo.view.terrain]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <lineSegments geometry={geometry} renderOrder={1}>
      <lineBasicMaterial color={satellite ? '#ffd27a' : '#557a91'} transparent opacity={satellite ? 0.55 : 0.8} depthTest={false} />
    </lineSegments>
  );
}

function Destination({ lon, lat, label }: { lon: number; lat: number; label: string }) {
  const geo = useGeo();
  return (
    <Label position={geo.toWorld3(lon, lat, 0.05)}>
      <div className="fleet-pin">
        <span className="fleet-pin-dot" />
        {label}
      </div>
    </Label>
  );
}

// ---------------------------------------------------------------------------------------------

const CAPACITY = 2000;
const m = new Matrix4();
const q = new Quaternion();
const up = new Vector3(0, 1, 0);
const pos = new Vector3();
const scl = new Vector3();
const color = new Color();

function chevron(): BufferGeometry {
  const s = new Shape();
  s.moveTo(0, -1);
  s.lineTo(0.72, 0.8);
  s.lineTo(0, 0.38);
  s.lineTo(-0.72, 0.8);
  s.closePath();
  const g = new ShapeGeometry(s);
  g.rotateX(Math.PI / 2);
  return g;
}

/** A simple tractor-trailer, nose toward -z, about 1 unit long. */
function truckModel(): BufferGeometry {
  const trailer = new BoxGeometry(0.34, 0.38, 0.74);
  trailer.translate(0, 0.27, 0.12);
  const cab = new BoxGeometry(0.34, 0.32, 0.22);
  cab.translate(0, 0.22, -0.39);
  const chassis = new BoxGeometry(0.3, 0.08, 1);
  chassis.translate(0, 0.05, 0);
  return mergeGeometries([trailer, cab, chassis])!;
}

function Trucks({ fleet }: { fleet: FleetClient }) {
  const geo = useGeo();
  const gl = useThree((s) => s.gl);
  const camera = useThree((s) => s.camera);
  const is3d = geo.view.mode === '3d';
  const flat = useMemo(() => {
    const mesh = new InstancedMesh(chevron(), new MeshBasicMaterial({ side: DoubleSide, depthTest: false, transparent: true }), CAPACITY);
    mesh.renderOrder = 5;
    mesh.frustumCulled = false;
    return mesh;
  }, []);
  const border = useMemo(() => {
    const mesh = new InstancedMesh(chevron(), new MeshBasicMaterial({ color: '#10181e', side: DoubleSide, depthTest: false, transparent: true }), CAPACITY);
    mesh.renderOrder = 4;
    mesh.frustumCulled = false;
    return mesh;
  }, []);
  const solid = useMemo(() => {
    const mesh = new InstancedMesh(truckModel(), new MeshStandardMaterial({ roughness: 0.55, metalness: 0.2 }), CAPACITY);
    mesh.frustumCulled = false;
    return mesh;
  }, []);
  const ring = useRef<Mesh>(null);
  const labelAt = useRef<[number, number, number] | null>(null);
  const screen = useRef<{ id: string; x: number; y: number }[]>([]);

  useFrame(() => {
    const list = fleet.smoothed(performance.now());
    const rect = gl.domElement.getBoundingClientRect();
    const shown: { id: string; x: number; y: number }[] = [];
    let i = 0;
    for (const v of list) {
      if (i >= CAPACITY) break;
      const [x, y, z] = geo.toWorld3(v.lon, v.lat, 0);
      const px = geo.pixelSize(x, y, z);
      const selected = v.id === fleet.selectedId;
      const size = (is3d ? 26 : 8) * (selected ? 1.4 : 1) * px;
      q.setFromAxisAngle(up, (-v.heading * Math.PI) / 180);
      color.set(truckColor(v));
      if (is3d) {
        m.compose(pos.set(x, y, z), q, scl.set(size, size, size));
        solid.setMatrixAt(i, m);
        solid.setColorAt(i, color);
      } else {
        m.compose(pos.set(x, y + px, z), q, scl.set(size, size, size));
        flat.setMatrixAt(i, m);
        flat.setColorAt(i, color);
        m.compose(pos.set(x, y + px * 0.5, z), q, scl.set(size * 1.35, size * 1.35, size * 1.35));
        border.setMatrixAt(i, m);
      }
      if (selected) {
        ring.current?.position.set(x, y + px, z);
        ring.current?.scale.setScalar(size * (is3d ? 0.9 : 1.5));
        labelAt.current = [x, y + size * (is3d ? 0.8 : 0.2), z];
      }
      pos.set(x, y, z).project(camera);
      if (pos.z < 1) shown.push({ id: v.id, x: ((pos.x + 1) / 2) * rect.width, y: ((1 - pos.y) / 2) * rect.height });
      i++;
    }
    for (const mesh of [flat, border, solid]) {
      mesh.count = i;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    flat.visible = border.visible = !is3d;
    solid.visible = is3d;
    if (ring.current) ring.current.visible = !!fleet.selectedId && list.some((v) => v.id === fleet.selectedId);
    screen.current = shown;
  });

  // Click a truck to select it (a drag pans the map instead).
  useEffect(() => {
    const el = gl.domElement;
    let down: [number, number] | null = null;
    const onDown = (e: PointerEvent) => {
      down = [e.clientX, e.clientY];
    };
    const onUp = (e: PointerEvent) => {
      if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5 || e.button !== 0) return;
      const r = el.getBoundingClientRect();
      const x = e.clientX - r.left;
      const y = e.clientY - r.top;
      let best: string | null = null;
      let bestD = 18;
      for (const s of screen.current) {
        const d = Math.hypot(s.x - x, s.y - y);
        if (d < bestD) {
          bestD = d;
          best = s.id;
        }
      }
      if (best) fleet.select(best);
    };
    el.addEventListener('pointerdown', onDown);
    el.addEventListener('pointerup', onUp);
    return () => {
      el.removeEventListener('pointerdown', onDown);
      el.removeEventListener('pointerup', onUp);
    };
  }, [gl, fleet]);

  const selected = fleet.vehicles.find((v) => v.id === fleet.selectedId);
  return (
    <>
      <primitive object={border} />
      <primitive object={flat} />
      <primitive object={solid} />
      <mesh ref={ring} rotation={[-Math.PI / 2, 0, 0]} renderOrder={3}>
        <ringGeometry args={[0.8, 1, 48]} />
        <meshBasicMaterial color="#ffffff" depthTest={false} transparent opacity={0.9} side={DoubleSide} />
      </mesh>
      {selected && <SelectedLabel at={labelAt} text={`${selected.unit}`} sub={selected.status === 'driving' ? `${selected.speedMph} mph` : selected.status} />}
    </>
  );
}

/** Follows the selected truck (position written by the trucks layer every frame). */
function SelectedLabel({ at, text, sub }: { at: { current: [number, number, number] | null }; text: string; sub: string }) {
  return (
    <Label follow={at} offsetY={-24}>
      <div className="fleet-label">
        <strong>{text}</strong> {sub}
      </div>
    </Label>
  );
}

function SafetyMarkers({ fleet }: { fleet: FleetClient }) {
  const geo = useGeo();
  const mesh = useMemo(() => {
    const g = new BoxGeometry(1, 0.01, 1);
    g.rotateY(Math.PI / 4);
    const im = new InstancedMesh(g, new MeshBasicMaterial({ depthTest: false, transparent: true, opacity: 0.85 }), 40);
    im.renderOrder = 3;
    im.frustumCulled = false;
    return im;
  }, []);
  useFrame(() => {
    const recent = fleet.events.slice(0, 40);
    recent.forEach((e, i) => {
      const [x, y, z] = geo.toWorld3(e.lon, e.lat, 0.02);
      const s = 7 * geo.pixelSize(x, y, z);
      m.compose(pos.set(x, y, z), q.identity(), scl.set(s, s, s));
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, color.set(e.severity === 'high' ? '#e5383b' : e.severity === 'medium' ? '#f4b400' : '#9aa7b1'));
    });
    mesh.count = recent.length;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  });
  return <primitive object={mesh} />;
}
