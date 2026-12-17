import {
  Box3,
  BoxGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DodecahedronGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  OctahedronGeometry,
  SphereGeometry,
  TorusGeometry,
  Vector3,
  type BufferGeometry,
  type Material,
  type Object3D,
} from 'three';
import { grimeMetalTexture } from './textures';

/**
 * Models for RTS-SILICON. Each has a code-built version (always available, grimy industrial style) and is
 * replaced automatically by a Meshy model when assets/models/<name>.glb exists (see tools/meshy).
 */
export type ModelName = 'harvester' | 'refinery' | 'saboteur' | 'crystal' | 'rock' | 'wreck';

/** Target size (largest horizontal extent, in world units) every model is scaled to. */
export const MODEL_SIZE: Record<ModelName, number> = {
  harvester: 3.6,
  refinery: 11,
  saboteur: 1.3,
  crystal: 1.1,
  rock: 3.4,
  wreck: 7,
};

/** Meshy models found at build time. Missing files simply mean the code-built model is used. */
const GLB_URLS = import.meta.glob('../../assets/models/*.glb', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
/** Optional per-model fixes for Meshy output: { "harvester": { "rotateY": 90, "scale": 1.1 } }. */
const OVERRIDES = (Object.values(import.meta.glob('../../assets/models/overrides.json', { eager: true, import: 'default' }))[0] ?? {}) as Partial<
  Record<ModelName, { rotateY?: number; scale?: number }>
>;

export function glbUrl(name: ModelName): string | undefined {
  return Object.entries(GLB_URLS).find(([path]) => path.endsWith(`/${name}.glb`))?.[1];
}

// ---------- materials ----------

const mat = (color: string, options: Partial<{ metal: number; rough: number; emissive: string; intensity: number; grime: boolean; opacity: number }> = {}) => {
  const m = new MeshStandardMaterial({
    color,
    metalness: options.metal ?? 0.6,
    roughness: options.rough ?? 0.75,
    ...(options.grime !== false ? { map: grimeMetalTexture() } : {}),
    ...(options.emissive ? { emissive: new Color(options.emissive), emissiveIntensity: options.intensity ?? 2.5 } : {}),
    ...(options.opacity !== undefined ? { transparent: true, opacity: options.opacity } : {}),
  });
  return m;
};

function part(geometry: BufferGeometry, material: Material, x: number, y: number, z: number, opts: { paint?: boolean; rx?: number; ry?: number; rz?: number } = {}) {
  const m = new Mesh(geometry, material);
  m.position.set(x, y, z);
  m.rotation.set(opts.rx ?? 0, opts.ry ?? 0, opts.rz ?? 0);
  m.castShadow = true;
  m.receiveShadow = true;
  if (opts.paint) m.userData.paint = true;
  return m;
}

// ---------- code-built models (face +Z) ----------

function buildHarvester(): Group {
  const g = new Group();
  const hull = mat('#55524c');
  const paint = mat('#ffffff', { metal: 0.4, rough: 0.6 });
  const dark = mat('#1c1b1a', { metal: 0.3, rough: 0.9 });
  const glass = mat('#ffb347', { emissive: '#ff9a3c', intensity: 3, grime: false });
  const hopper = mat('#9fe8ff', { emissive: '#56d8ff', intensity: 0.8, grime: false, opacity: 0.85 });
  g.add(part(new BoxGeometry(1.0, 0.7, 3.4), dark, -0.85, 0.35, 0)); // tracks
  g.add(part(new BoxGeometry(1.0, 0.7, 3.4), dark, 0.85, 0.35, 0));
  g.add(part(new BoxGeometry(1.7, 0.8, 3.0), hull, 0, 1.0, -0.1));
  g.add(part(new BoxGeometry(1.75, 0.25, 2.2), paint, 0, 1.5, -0.4, { paint: true })); // painted deck stripe
  g.add(part(new BoxGeometry(1.2, 0.8, 1.6), hopper, 0, 1.9, -0.6)); // silicon hopper
  g.add(part(new BoxGeometry(1.1, 0.75, 0.9), hull, 0, 1.75, 1.05)); // cab
  g.add(part(new BoxGeometry(0.95, 0.3, 0.05), glass, 0, 1.85, 1.51)); // windshield glow
  g.add(part(new BoxGeometry(2.0, 0.5, 0.6), dark, 0, 0.55, 1.85, { rx: 0.35 })); // scoop
  g.add(part(new CylinderGeometry(0.12, 0.15, 1.2, 8), hull, 0.65, 2.0, 0.55)); // exhaust
  g.add(part(new SphereGeometry(0.12, 8, 6), mat('#ff5a1f', { emissive: '#ff3d00', intensity: 4, grime: false }), 0.65, 2.65, 0.55));
  return g;
}

function buildRefinery(): Group {
  const g = new Group();
  const concrete = mat('#4a4744', { metal: 0.2, rough: 0.95 });
  const steel = mat('#5f5b55');
  const paint = mat('#ffffff', { metal: 0.3, rough: 0.5, emissive: '#ffffff', intensity: 1.6, grime: false });
  const glow = mat('#9fe8ff', { emissive: '#4fd2ff', intensity: 2.2, grime: false });
  g.add(part(new CylinderGeometry(5.6, 6, 0.5, 24), concrete, 0, 0.25, 0)); // pad
  g.add(part(new BoxGeometry(6, 3.6, 4.2), steel, -0.6, 2.3, -0.8));
  g.add(part(new BoxGeometry(6.1, 0.22, 4.3), paint, -0.6, 3.2, -0.8, { paint: true })); // neon band in faction colour
  g.add(part(new CylinderGeometry(1.3, 1.5, 5.5, 16), steel, 2.9, 3.0, -1.4)); // silo
  g.add(part(new CylinderGeometry(1.32, 1.32, 0.18, 16), paint, 2.9, 4.6, -1.4, { paint: true }));
  g.add(part(new CylinderGeometry(0.45, 0.6, 7, 10), concrete, -2.8, 4.2, -2.2)); // stacks
  g.add(part(new CylinderGeometry(0.4, 0.55, 6, 10), concrete, -1.6, 3.8, -2.4));
  g.add(part(new TorusGeometry(0.5, 0.08, 6, 16), mat('#ff5a1f', { emissive: '#ff3d00', intensity: 4, grime: false }), -2.8, 7.6, -2.2, { rx: Math.PI / 2 }));
  g.add(part(new BoxGeometry(3.2, 0.3, 3.2), steel, 0, 0.6, 3.6)); // dock
  g.add(part(new BoxGeometry(2.6, 0.06, 0.12), glow, 0, 0.78, 2.1));
  g.add(part(new BoxGeometry(2.6, 0.06, 0.12), glow, 0, 0.78, 5.1));
  g.add(part(new CylinderGeometry(0.05, 0.05, 3, 6), steel, 1.6, 5.6, -0.5)); // antenna
  g.add(part(new SphereGeometry(0.14, 8, 6), mat('#ff2a2a', { emissive: '#ff0000', intensity: 5, grime: false }), 1.6, 7.15, -0.5));
  return g;
}

function buildSaboteur(): Group {
  const g = new Group();
  const shell = mat('#2b2a29', { metal: 0.8, rough: 0.4 });
  const paint = mat('#ffffff', { metal: 0.5, rough: 0.5, emissive: '#ffffff', intensity: 0.8 });
  const eye = mat('#ff2a2a', { emissive: '#ff1a1a', intensity: 6, grime: false });
  g.add(part(new SphereGeometry(0.4, 12, 8), shell, 0, 0.55, 0));
  g.add(part(new TorusGeometry(0.42, 0.05, 6, 20), paint, 0, 0.55, 0, { rx: Math.PI / 2, paint: true }));
  g.add(part(new SphereGeometry(0.1, 8, 6), eye, 0, 0.62, 0.36));
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    g.add(part(new BoxGeometry(0.06, 0.06, 0.6), shell, Math.sin(a) * 0.45, 0.3, Math.cos(a) * 0.45, { ry: a, rx: 0.6 }));
  }
  return g;
}

function buildCrystal(): Group {
  const g = new Group();
  const m = mat('#6fe6ff', { metal: 0.1, rough: 0.15, emissive: '#18b8ff', intensity: 1.3, grime: false, opacity: 0.9 });
  g.add(part(new OctahedronGeometry(0.35), m, 0, 0.5, 0, { rz: 0.2 }));
  g.children[0]!.scale.set(0.6, 1.8, 0.6);
  g.add(part(new ConeGeometry(0.16, 0.7, 5), m, 0.28, 0.3, 0.1, { rz: -0.5 }));
  g.add(part(new ConeGeometry(0.12, 0.5, 5), m, -0.25, 0.22, -0.1, { rz: 0.6 }));
  return g;
}

function buildRock(): Group {
  const g = new Group();
  const m = mat('#5b4a42', { metal: 0.05, rough: 1, grime: false });
  const a = part(new DodecahedronGeometry(1.4, 0), m, 0, 1.6, 0);
  a.scale.set(1, 2.2, 0.9);
  g.add(a);
  const b = part(new DodecahedronGeometry(0.9, 0), m, 1.1, 0.7, 0.4, { ry: 0.7 });
  b.scale.set(1.2, 1, 1);
  g.add(b);
  return g;
}

function buildWreck(): Group {
  const g = new Group();
  const rust = mat('#5a3a28', { metal: 0.7, rough: 0.9 });
  const dark = mat('#1d1c1b', { metal: 0.3, rough: 1 });
  g.add(part(new BoxGeometry(5, 1.4, 2.2), rust, 0, 0.5, 0, { rz: 0.25, ry: 0.2 }));
  g.add(part(new BoxGeometry(1.6, 1.2, 1.8), rust, 2.4, 0.4, 0.8, { rz: -0.5 }));
  g.add(part(new CylinderGeometry(0.4, 0.4, 3, 8), dark, -1.5, 0.3, 1.4, { rz: Math.PI / 2, ry: 0.4 }));
  return g;
}

const BUILDERS: Record<ModelName, () => Group> = {
  harvester: buildHarvester,
  refinery: buildRefinery,
  saboteur: buildSaboteur,
  crystal: buildCrystal,
  rock: buildRock,
  wreck: buildWreck,
};

/**
 * Scales a model to its target size, puts its base on y = 0 and centres it.
 * Meshy models also get the optional rotation/scale fix from overrides.json.
 */
export function normalize(name: ModelName, object: Object3D, fromMeshy: boolean): Group {
  const root = new Group();
  const inner = new Group();
  inner.add(object);
  const o = fromMeshy ? OVERRIDES[name] : undefined;
  if (o?.rotateY) inner.rotation.y = (o.rotateY * Math.PI) / 180;
  root.add(inner);
  root.updateMatrixWorld(true);
  const box = new Box3().setFromObject(root);
  const size = box.getSize(new Vector3());
  const scale = (MODEL_SIZE[name] / Math.max(size.x, size.z, 0.001)) * (o?.scale ?? 1);
  const center = box.getCenter(new Vector3());
  inner.position.set(-center.x, -box.min.y, -center.z);
  root.scale.setScalar(scale);
  root.updateMatrixWorld(true);
  if (fromMeshy) {
    object.traverse((x) => {
      const m = x as Mesh;
      if (m.isMesh) {
        m.castShadow = true;
        m.receiveShadow = true;
        m.userData.tint = 0.28; // Meshy textures: a light wash of the faction colour
      }
    });
  }
  return root;
}

export function buildModel(name: ModelName): Group {
  return normalize(name, BUILDERS[name](), false);
}
