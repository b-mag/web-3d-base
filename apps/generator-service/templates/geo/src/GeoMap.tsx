import { Line, MapControls } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { createContext, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  ExtrudeGeometry,
  Float32BufferAttribute,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  Raycaster,
  Shape,
  ShapeGeometry,
  SRGBColorSpace,
  Texture,
  TextureLoader,
  Vector2,
  Vector3,
  type PerspectiveCamera,
} from 'three';
import usStates from '../data/us-states.json';
import { ElevationCache } from './elevation';
import { Overlay } from './overlay';
import { createFrame, type GeoFrame } from './projection';
import { OUTLINE_ATTRIBUTION, TILE_SOURCES, type Attribution, type TileSource } from './sources';
import type { MapStateStore, MapViewState } from './state';
import { coveringTiles, tileKey, tileRect, tileUrl, zoomFor, type TileId, type WorldBounds } from './tiles';
import './geo.css';

export interface GeoContextValue {
  frame: GeoFrame;
  view: MapViewState;
  /** Ground height (world units) under a longitude/latitude, including terrain in 3D mode. */
  heightAt(lon: number, lat: number): number;
  /** World position of a longitude/latitude on the ground, lifted by `lift` world units. */
  toWorld3(lon: number, lat: number, lift?: number): [number, number, number];
  /** World units covered by one screen pixel at a world point: multiply to keep symbols a constant screen size. */
  pixelSize(x: number, y: number, z: number): number;
  /** Longitude/latitude on the ground under a screen point (client coordinates), or null (sky). */
  pick(clientX: number, clientY: number): [number, number] | null;
  /** Screen position (client coordinates) of a longitude/latitude, or null when behind the camera. */
  project(lon: number, lat: number, lift?: number): [number, number] | null;
}

const GeoContext = createContext<GeoContextValue | null>(null);

export function useGeo(): GeoContextValue {
  const ctx = useContext(GeoContext);
  if (!ctx) throw new Error('useGeo must be used inside <GeoMap>.');
  return ctx;
}

export interface GeoMapProps {
  /** Map origin; defaults to the centre of the contiguous United States. */
  frame?: GeoFrame;
  store: MapStateStore;
  /** Where the camera starts and where "Home" goes back to. */
  home: { lon: number; lat: number; distanceKm: number };
  /** Vertical exaggeration of real terrain in 3D (1 = true scale). */
  terrainExaggeration?: number;
  /** Extra attribution lines (e.g. for the scenario's data). */
  attribution?: Attribution[];
  children?: ReactNode;
}

const US_CENTER = createFrame(-98.5, 39.5);

type FlyTo = { lon: number; lat: number; distanceKm?: number };
const flyListeners = new Set<(f: FlyTo) => void>();
/** Moves the map camera from anywhere (panels, lists): mapCommands.flyTo(lon, lat, distanceKm). */
export const mapCommands = {
  flyTo(lon: number, lat: number, distanceKm?: number) {
    for (const l of [...flyListeners]) l({ lon, lat, ...(distanceKm ? { distanceKm } : {}) });
  },
  home() {
    for (const l of [...flyListeners]) l({ lon: NaN, lat: NaN });
  },
};
const tmp = new Vector3();

/**
 * A real-world map inside the 3D viewport. 2D: flat, top-down, north up. 3D: tilt and rotate, with real terrain.
 * Street or satellite tiles (see sources.ts), with state outlines underneath so the map still reads offline.
 * Overlays go in `children` and use `useGeo()` to place things by longitude/latitude.
 */
export function GeoMap({ frame = US_CENTER, store, home, terrainExaggeration = 3, attribution = [], children }: GeoMapProps) {
  const view = useSyncExternalStore(store.subscribe, store.get);
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const size = useThree((s) => s.size);
  const gl = useThree((s) => s.gl);
  const terrainOn = view.mode === '3d' && view.terrain && view.basemap !== 'outline';
  const elevation = useMemo(() => new ElevationCache(frame, TILE_SOURCES.terrain), [frame]);
  const exaggeration = terrainOn ? terrainExaggeration : 0;

  const value = useMemo<GeoContextValue>(
    () => ({
      frame,
      view,
      heightAt: (lon, lat) => (exaggeration ? (elevation.metersAt(lon, lat) / 1000) * exaggeration : 0),
      toWorld3(lon, lat, lift = 0) {
        const [x, z] = frame.toWorld(lon, lat);
        return [x, (exaggeration ? (elevation.metersAt(lon, lat) / 1000) * exaggeration : 0) + lift, z];
      },
      pixelSize(x, y, z) {
        const d = camera.position.distanceTo(tmp.set(x, y, z));
        return (2 * d * Math.tan(MathUtils.degToRad(camera.fov) / 2)) / Math.max(1, size.height);
      },
      pick(clientX, clientY) {
        const r = gl.domElement.getBoundingClientRect();
        raycaster.setFromCamera(ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1), camera);
        const dir = raycaster.ray.direction;
        if (dir.y >= -1e-6) return null;
        const p = raycaster.ray.at(-camera.position.y / dir.y, tmp);
        return frame.toLonLat(p.x, p.z);
      },
      project(lon, lat, lift = 0) {
        const [x, z] = frame.toWorld(lon, lat);
        const y = (exaggeration ? (elevation.metersAt(lon, lat) / 1000) * exaggeration : 0) + lift;
        const p = tmp.set(x, y, z).project(camera);
        if (p.z > 1) return null;
        const r = gl.domElement.getBoundingClientRect();
        return [r.left + ((p.x + 1) / 2) * r.width, r.top + ((1 - p.y) / 2) * r.height];
      },
    }),
    [frame, view, exaggeration, elevation, camera, size.height, gl],
  );

  const source = view.basemap === 'outline' ? null : TILE_SOURCES[view.basemap];
  const credits = [...(source ? source.attribution : []), ...(terrainOn ? TILE_SOURCES.terrain.attribution : []), OUTLINE_ATTRIBUTION, ...attribution];

  return (
    <>
      <color attach="background" args={[view.basemap === 'street' ? '#aad3df' : '#0b151c']} />
      <hemisphereLight args={['#dfe9f2', '#2b2f24', 1.1]} />
      <directionalLight position={[-3000, 4000, -2000]} intensity={1.6} />
      <OutlineLayer frame={frame} light={view.basemap === 'street'} />
      {source && <TileLayer frame={frame} source={source} terrain={terrainOn ? { cache: elevation, exaggeration: terrainExaggeration } : null} />}
      <GeoControls frame={frame} mode={view.mode} home={home} />
      <MapHud store={store} view={view} credits={credits} />
      <GeoContext.Provider value={value}>{children}</GeoContext.Provider>
    </>
  );
}

// ---------------------------------------------------------------------------------------------
// Camera

function GeoControls({ frame, mode, home }: { frame: GeoFrame; mode: MapViewState['mode']; home: GeoMapProps['home'] }) {
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const controls = useRef<{ target: Vector3; update(): void; minPolarAngle: number; maxPolarAngle: number; getPolarAngle(): number } | null>(null);
  const goal = useRef<number | null>(null);
  const fly = useRef<{ from: Vector3; to: Vector3; fromD: number; toD: number; t: number } | null>(null);

  useEffect(() => {
    const listener = (f: FlyTo) => {
      const c = controls.current;
      if (!c) return;
      const homeTarget = Number.isNaN(f.lon);
      const [x, z] = homeTarget ? frame.toWorld(home.lon, home.lat) : frame.toWorld(f.lon, f.lat);
      const d = camera.position.distanceTo(c.target);
      fly.current = { from: c.target.clone(), to: new Vector3(x, 0, z), fromD: d, toD: homeTarget ? home.distanceKm : (f.distanceKm ?? Math.min(d, 400)), t: 0 };
    };
    flyListeners.add(listener);
    return () => {
      flyListeners.delete(listener);
    };
  }, [camera, frame, home]);

  // Clip planes that suit a continent as well as a street; set once.
  useEffect(() => {
    camera.near = 0.01;
    camera.far = 60000;
    camera.updateProjectionMatrix();
    const [x, z] = frame.toWorld(home.lon, home.lat);
    camera.position.set(x, home.distanceKm, z + 0.001);
    controls.current?.target.set(x, 0, z);
    controls.current?.update();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [camera, frame]);

  // Switching mode tilts (3D) or flattens (2D) the view smoothly.
  useEffect(() => {
    goal.current = mode === '3d' ? 0.95 : 0;
    const c = controls.current;
    if (c) {
      c.minPolarAngle = 0;
      c.maxPolarAngle = 1.3;
    }
  }, [mode]);

  useFrame((_, dt) => {
    const c = controls.current;
    if (c && fly.current) {
      const f = fly.current;
      f.t = Math.min(1, f.t + dt / 1.2);
      const e = f.t < 0.5 ? 4 * f.t ** 3 : 1 - (-2 * f.t + 2) ** 3 / 2;
      const dir = camera.position.clone().sub(c.target).normalize();
      c.target.lerpVectors(f.from, f.to, e);
      // Zoom out a little mid-flight for long jumps, like web maps do.
      const hop = Math.min(2500, f.from.distanceTo(f.to) * 0.6) * Math.sin(Math.PI * e);
      const d = f.fromD + (f.toD - f.fromD) * e + hop;
      camera.position.copy(c.target).addScaledVector(dir, d);
      c.update();
      if (f.t >= 1) fly.current = null;
    }
    if (!c || goal.current === null) return;
    const offset = camera.position.clone().sub(c.target);
    const r = offset.length();
    const polar = Math.acos(MathUtils.clamp(offset.y / r, -1, 1));
    const next = MathUtils.damp(polar, goal.current, 6, dt);
    const azimuth = mode === '2d' && goal.current === 0 && polar < 0.02 ? 0 : Math.atan2(offset.x, offset.z);
    const settled = Math.abs(next - goal.current) < 0.002;
    const p = settled ? goal.current : next;
    camera.position.set(c.target.x + r * Math.sin(p) * Math.sin(azimuth), c.target.y + r * Math.cos(p), c.target.z + r * Math.sin(p) * Math.cos(azimuth) + (p === 0 ? 0.0001 * r : 0));
    camera.lookAt(c.target);
    if (settled) {
      if (mode === '2d') {
        c.minPolarAngle = 0;
        c.maxPolarAngle = 0;
      }
      goal.current = null;
    }
    c.update();
  });

  return (
    <MapControls
      ref={controls as never}
      makeDefault
      screenSpacePanning={false}
      enableRotate={mode === '3d'}
      enableDamping
      dampingFactor={0.12}
      minDistance={0.05}
      maxDistance={12000}
      zoomSpeed={1.2}
      zoomToCursor
    />
  );
}

// ---------------------------------------------------------------------------------------------
// Base outline (always there; the only base map offline)

function OutlineLayer({ frame, light }: { frame: GeoFrame; light: boolean }) {
  const { fill, borders } = useMemo(() => {
    const shapes: Shape[] = [];
    const lines: number[] = [];
    for (const s of (usStates as unknown as { states: { r: [number, number][][] }[] }).states) {
      for (const ring of s.r) {
        const pts = ring.map(([lon, lat]) => frame.toWorld(lon, lat));
        shapes.push(new Shape(pts.map(([x, z]) => new Vector2(x, z))));
        for (let i = 0; i < pts.length; i++) {
          const a = pts[i]!;
          const b = pts[(i + 1) % pts.length]!;
          lines.push(a[0], 0, a[1], b[0], 0, b[1]);
        }
      }
    }
    const fillGeometry = new ShapeGeometry(shapes);
    fillGeometry.rotateX(Math.PI / 2);
    const lineGeometry = new BufferGeometry();
    lineGeometry.setAttribute('position', new Float32BufferAttribute(lines, 3));
    return { fill: fillGeometry, borders: lineGeometry };
  }, [frame]);
  useEffect(() => () => {
    fill.dispose();
    borders.dispose();
  }, [fill, borders]);
  return (
    <group name="geo-outline">
      <mesh geometry={fill} renderOrder={-10}>
        {/* Light under street tiles (matches them while they load or when offline), dark otherwise. */}
        <meshBasicMaterial color={light ? '#f2efe9' : '#1b2a34'} side={DoubleSide} depthWrite={false} />
      </mesh>
      <lineSegments geometry={borders} renderOrder={-9}>
        <lineBasicMaterial color={light ? '#b8a7c4' : '#4f6b7d'} depthWrite={false} transparent opacity={0.9} />
      </lineSegments>
    </group>
  );
}

// ---------------------------------------------------------------------------------------------
// Tiles

const loader = new TextureLoader();
loader.setCrossOrigin('anonymous');
const textures = new Map<string, { texture: Texture | null; failed: boolean; usedAt: number; promise: Promise<Texture | null> }>();

function loadTexture(url: string): Promise<Texture | null> {
  const hit = textures.get(url);
  if (hit) {
    hit.usedAt = performance.now();
    return hit.promise;
  }
  const entry = { texture: null as Texture | null, failed: false, usedAt: performance.now(), promise: null as unknown as Promise<Texture | null> };
  entry.promise = new Promise((resolve) => {
    loader.load(
      url,
      (t) => {
        t.colorSpace = SRGBColorSpace;
        t.anisotropy = 4;
        entry.texture = t;
        resolve(t);
      },
      undefined,
      () => {
        entry.failed = true;
        resolve(null);
      },
    );
  });
  textures.set(url, entry);
  // Forget tiles nobody has asked for in a while.
  if (textures.size > 500) {
    const old = [...textures.entries()].filter(([, e]) => performance.now() - e.usedAt > 15000).sort((a, b) => a[1].usedAt - b[1].usedAt);
    for (const [key, e] of old.slice(0, textures.size - 400)) {
      e.texture?.dispose();
      textures.delete(key);
    }
  }
  return entry.promise;
}

const raycaster = new Raycaster();
const ndc = new Vector2();

/** Ground area visible from the camera (plane y = 0), limited to a few times the camera distance. */
function visibleBounds(camera: PerspectiveCamera, target: Vector3): WorldBounds {
  const d = camera.position.distanceTo(target);
  const limit = d * 5;
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let i = -1; i <= 1; i += 0.5) {
    for (let j = -1; j <= 1; j += 0.5) {
      raycaster.setFromCamera(ndc.set(i, j), camera);
      const dir = raycaster.ray.direction;
      let t = dir.y < -1e-6 ? -camera.position.y / dir.y : Infinity;
      if (!Number.isFinite(t) || t > limit) t = limit;
      const p = raycaster.ray.at(t, tmp);
      minX = Math.min(minX, p.x);
      maxX = Math.max(maxX, p.x);
      minZ = Math.min(minZ, p.z);
      maxZ = Math.max(maxZ, p.z);
    }
  }
  return { minX, maxX, minZ, maxZ };
}

interface TerrainOption {
  cache: ElevationCache;
  exaggeration: number;
}

function TileLayer({ frame, source, terrain }: { frame: GeoFrame; source: TileSource; terrain: TerrainOption | null }) {
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const size = useThree((s) => s.size);
  const controls = useThree((s) => s.controls) as { target: Vector3 } | null;
  const [tiles, setTiles] = useState<{ fine: TileId[]; coarse: TileId[] }>({ fine: [], coarse: [] });
  const last = useRef(0);
  const lastKey = useRef('');

  useFrame(() => {
    const now = performance.now();
    if (now - last.current < 200) return;
    last.current = now;
    const target = controls?.target ?? new Vector3();
    const d = camera.position.distanceTo(target);
    const kmPerPx = (2 * d * Math.tan(MathUtils.degToRad(camera.fov) / 2)) / Math.max(1, size.height);
    const z = zoomFor(kmPerPx * 0.9, source.maxZoom);
    const bounds = visibleBounds(camera, target);
    const fine = coveringTiles(frame, bounds, z, terrain ? 36 : 56);
    const coarse = terrain ? [] : coveringTiles(frame, bounds, Math.max(1, (fine[0]?.z ?? z) - 3), 12);
    const key = `${fine.map(tileKey).join(',')}|${coarse.map(tileKey).join(',')}`;
    if (key === lastKey.current) return;
    lastKey.current = key;
    setTiles({ fine, coarse });
    if (terrain) terrain.cache.request(fine);
  });

  return (
    <group name="geo-tiles">
      {tiles.coarse.map((t) => (
        <TileMesh key={`c${tileKey(t)}`} frame={frame} tile={t} source={source} order={-8} terrain={null} />
      ))}
      {tiles.fine.map((t) => (
        <TileMesh key={`f${tileKey(t)}`} frame={frame} tile={t} source={source} order={-7} terrain={terrain} />
      ))}
    </group>
  );
}

const SEGMENTS = 32;

function TileMesh({ frame, tile, source, order, terrain }: { frame: GeoFrame; tile: TileId; source: TileSource; order: number; terrain: TerrainOption | null }) {
  const [texture, setTexture] = useState<Texture | null>(null);
  const mesh = useRef<Mesh>(null);
  const rect = useMemo(() => tileRect(frame, tile), [frame, tile]);
  const [heightsVersion, setHeightsVersion] = useState(0);

  useEffect(() => {
    let alive = true;
    void loadTexture(tileUrl(source.url, tile)).then((t) => alive && setTexture(t));
    return () => {
      alive = false;
    };
  }, [source.url, tile]);

  // Re-shape when this tile's elevation arrives.
  useEffect(() => {
    if (!terrain) return;
    return terrain.cache.onLoaded(() => setHeightsVersion((v) => v + 1));
  }, [terrain]);

  const geometry = useMemo(() => {
    const g = new PlaneGeometry(rect.size, rect.size, terrain ? SEGMENTS : 1, terrain ? SEGMENTS : 1);
    g.rotateX(-Math.PI / 2);
    g.translate(rect.minX + rect.size / 2, 0, rect.minZ + rect.size / 2);
    if (terrain) {
      const pos = g.attributes.position as BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const [lon, lat] = frame.toLonLat(pos.getX(i), pos.getZ(i));
        pos.setY(i, (terrain.cache.metersAt(lon, lat) / 1000) * terrain.exaggeration);
      }
      g.computeVertexNormals();
    }
    return g;
    // heightsVersion: rebuild when elevation data arrives
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rect, terrain, heightsVersion, frame]);
  useEffect(() => () => geometry.dispose(), [geometry]);

  const material = useMemo(() => {
    if (terrain) return new MeshStandardMaterial({ map: texture, color: texture ? '#ffffff' : '#1b2a34', roughness: 1, metalness: 0 });
    return new MeshBasicMaterial({ map: texture, transparent: true, opacity: texture ? 1 : 0, depthWrite: false });
  }, [texture, terrain]);
  useEffect(() => () => material.dispose(), [material]);

  return <mesh ref={mesh} geometry={geometry} material={material} renderOrder={order} name={`tile ${tileKey(tile)}`} />;
}

// ---------------------------------------------------------------------------------------------
// HUD: mode and base map switches, scale bar, attribution

function MapHud({ store, view, credits }: { store: MapStateStore; view: MapViewState; credits: Attribution[] }) {
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const size = useThree((s) => s.size);
  const controls = useThree((s) => s.controls) as { target: Vector3 } | null;
  const scale = useRef<HTMLSpanElement>(null);
  const bar = useRef<HTMLSpanElement>(null);
  const last = useRef(0);

  useFrame(() => {
    const now = performance.now();
    if (now - last.current < 250 || !scale.current || !bar.current) return;
    last.current = now;
    const d = camera.position.distanceTo(controls?.target ?? tmp.set(0, 0, 0));
    const kmPerPx = (2 * d * Math.tan(MathUtils.degToRad(camera.fov) / 2)) / Math.max(1, size.height);
    // Mercator km → real km at the map centre's latitude is close enough for a scale bar.
    const miles = (kmPerPx * 100) / 1.609;
    const nice = [0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000].find((n) => n >= miles * 0.5) ?? 1000;
    bar.current.style.width = `${Math.round((nice / miles) * 100)}px`;
    scale.current.textContent = nice < 1 ? `${Math.round(nice * 5280)} ft` : `${nice} mi`;
  });

  return (
    <Overlay>
      <div className={`geo-hud${view.basemap === 'street' ? ' geo-hud-light' : ''}`}>
        <div className="geo-hud-controls" role="group" aria-label="Map view">
          <div className="geo-seg" role="radiogroup" aria-label="Map mode">
            {(['2d', '3d'] as const).map((m) => (
              <button key={m} type="button" role="radio" aria-checked={view.mode === m} className={view.mode === m ? 'is-on' : ''} onClick={() => store.set({ mode: m })}>
                {m.toUpperCase()}
              </button>
            ))}
          </div>
          <div className="geo-seg" role="radiogroup" aria-label="Base map">
            {(['street', 'satellite', 'outline'] as const).map((b) => (
              <button key={b} type="button" role="radio" aria-checked={view.basemap === b} className={view.basemap === b ? 'is-on' : ''} onClick={() => store.set({ basemap: b })}>
                {b === 'outline' ? 'Outline' : TILE_SOURCES[b].label}
              </button>
            ))}
          </div>
          {view.mode === '3d' && (
            <label className="geo-check">
              <input type="checkbox" checked={view.terrain} onChange={(e) => store.set({ terrain: e.target.checked })} /> Terrain
            </label>
          )}
        </div>
        <div className="geo-scale" aria-hidden="true">
          <span ref={bar} className="geo-scale-bar" />
          <span ref={scale} />
        </div>
        <div className="geo-credits">
          {credits.map((c, i) =>
            c.href ? (
              <a key={i} href={c.href} target="_blank" rel="noreferrer">
                {c.text}
              </a>
            ) : (
              <span key={i}>{c.text}</span>
            ),
          )}
        </div>
      </div>
    </Overlay>
  );
}

// ---------------------------------------------------------------------------------------------
// Overlay helpers

/** A line through longitude/latitude points, drawn just above the ground (constant pixel width). */
export function GeoLine({ points, color, width = 3, dashed = false, lift = 0, opacity = 1 }: { points: [number, number][]; color: string; width?: number; dashed?: boolean; lift?: number; opacity?: number }) {
  const geo = useGeo();
  const world = useMemo(() => points.map(([lon, lat]) => geo.toWorld3(lon, lat, lift + 0.02)), [points, geo, lift]);
  if (world.length < 2) return null;
  return <Line points={world} color={color} lineWidth={width} dashed={dashed} dashSize={8} gapSize={6} transparent opacity={opacity} depthTest={false} renderOrder={2} />;
}

/** A circle on the ground with a real radius in km (e.g. a weather alert area). */
export function GeoCircle({ lon, lat, radiusKm, color, opacity = 0.18 }: { lon: number; lat: number; radiusKm: number; color: string; opacity?: number }) {
  const geo = useGeo();
  const [x, y, z] = geo.toWorld3(lon, lat, 0.05);
  const r = radiusKm * geo.frame.kmScale(lat);
  const c = useMemo(() => new Color(color), [color]);
  return (
    <group position={[x, y, z]} renderOrder={1}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} renderOrder={1}>
        <circleGeometry args={[r, 64]} />
        <meshBasicMaterial color={c} transparent opacity={opacity} depthWrite={false} side={DoubleSide} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} renderOrder={1}>
        <ringGeometry args={[r * 0.985, r, 96]} />
        <meshBasicMaterial color={c} transparent opacity={Math.min(1, opacity * 4)} depthWrite={false} side={DoubleSide} />
      </mesh>
    </group>
  );
}

/**
 * An area on the map. Flat by default; with `extrude` (world-unit heights above the ground) it becomes a
 * translucent volume — e.g. an airspace block from its floor to its ceiling.
 */
export function GeoPolygon({ points, color, opacity = 0.22, outline = true, extrude, lineWidth = 2 }: { points: [number, number][]; color: string; opacity?: number; outline?: boolean; extrude?: { bottom: number; top: number }; lineWidth?: number }) {
  const geo = useGeo();
  const { fill, ring, base } = useMemo(() => {
    const world = points.map(([lon, lat]) => geo.frame.toWorld(lon, lat));
    const base = points.length ? geo.heightAt(points[0]![0], points[0]![1]) : 0;
    const shape = new Shape(world.map(([x, z]) => new Vector2(x, z)));
    let g: BufferGeometry;
    if (extrude) {
      const e = new ExtrudeGeometry(shape, { depth: Math.max(0.001, extrude.top - extrude.bottom), bevelEnabled: false });
      // Shape is in x/z after rotation; extrusion goes along +y.
      e.rotateX(Math.PI / 2);
      e.translate(0, extrude.top + base, 0);
      g = e;
    } else {
      g = new ShapeGeometry(shape);
      g.rotateX(Math.PI / 2);
      g.translate(0, base + 0.03, 0);
    }
    const y = base + (extrude ? extrude.top : 0.04);
    const ringPts: [number, number, number][] = [...world, world[0]!].map(([x, z]) => [x, y, z]);
    return { fill: g, ring: ringPts, base };
  }, [points, geo, extrude?.bottom, extrude?.top]);
  useEffect(() => () => fill.dispose(), [fill]);
  if (points.length < 3) return null;
  return (
    <group>
      <mesh geometry={fill} renderOrder={1}>
        <meshBasicMaterial color={color} transparent opacity={opacity} depthWrite={false} side={DoubleSide} />
      </mesh>
      {outline && <Line points={ring} color={color} lineWidth={lineWidth} transparent opacity={Math.min(1, opacity * 3.5)} depthTest={false} renderOrder={2} />}
      {outline && extrude && extrude.bottom > 0.001 && <Line points={ring.map(([x, , z]) => [x, base + extrude.bottom, z] as [number, number, number])} color={color} lineWidth={1} transparent opacity={opacity * 2} depthTest={false} renderOrder={2} />}
    </group>
  );
}
