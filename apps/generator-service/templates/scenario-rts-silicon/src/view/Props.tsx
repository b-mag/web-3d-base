import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import { Color, Euler, Matrix4, Quaternion, Vector3, type Object3D } from 'three';
import { START_SPOTS, WORLD } from '../config';
import type { RtsSession } from '../net/session';
import { rng } from '../sim/terrain';
import { cellCenter, generateFields } from '../sim/world';
import type { Heightfield } from './heightfield';
import { ModelTemplate, useInstanced } from './instanced';

const WHITE = new Color('#ffffff');
const m = new Matrix4();
const q = new Quaternion();
const e = new Euler();
const p = new Vector3();
const s = new Vector3();

/** Places where scenery may stand: away from base sites, the landing pad and silicon fields. */
function clear(x: number, z: number, fields: { x: number; z: number; r: number }[]) {
  if (Math.hypot(x, z) < 14) return false;
  if (START_SPOTS.some(([sx, sz]) => Math.hypot(x - sx, z - sz) < 20)) return false;
  return !fields.some((f) => Math.hypot(x - f.x, z - f.z) < f.r + 3);
}

/** Rock spires and derelict wrecks scattered across the planet (fixed per seed). */
function Scenery({ template, seed, hf, count, salt }: { template: Object3D; seed: number; hf: Heightfield; count: number; salt: number }) {
  const parts = useInstanced(template, count);
  useMemo(() => {
    const random = rng(seed + salt);
    const { fields } = generateFields(seed);
    let n = 0;
    for (let tries = 0; tries < count * 20 && n < count; tries++) {
      const x = (random() - 0.5) * WORLD.size * 0.94;
      const z = (random() - 0.5) * WORLD.size * 0.94;
      if (!clear(x, z, fields)) continue;
      const k = 0.45 + random() * random() * 1.4;
      e.set((random() - 0.5) * 0.25, random() * Math.PI * 2, (random() - 0.5) * 0.25);
      m.compose(p.set(x, hf.at(x, z) - 0.3, z), q.setFromEuler(e), s.set(k, k * (0.8 + random() * 0.7), k));
      parts.set(n++, m, WHITE);
    }
    parts.setCount(n);
    parts.commit();
  }, [parts, seed, hf, count, salt]);
  return (
    <>
      {parts.meshes.map((mesh) => (
        <primitive key={mesh.uuid} object={mesh} />
      ))}
    </>
  );
}

/** Crystal shards standing on silicon cells; they shrink and vanish as the silicon is harvested. */
function Crystals({ template, session, hf }: { template: Object3D; session: RtsSession; hf: Heightfield }) {
  const MAX = 7000;
  const parts = useInstanced(template, MAX);
  const jitter = useMemo(() => {
    const random = rng(1234);
    return Float32Array.from({ length: WORLD.grid * WORLD.grid * 4 }, () => random());
  }, []);
  const lastRev = useRef(-1);
  useFrame(() => {
    if (session.siliconRev === lastRev.current) return;
    lastRev.current = session.siliconRev;
    const amount = session.silicon;
    let n = 0;
    for (let c = 0; c < amount.length && n < MAX; c++) {
      const a = amount[c]!;
      if (a < 40 || jitter[c * 4 + 3]! > 0.25 + (a / 255) * 0.35) continue; // sparse: the ground colour carries the field
      const shards = a > 200 ? 2 : 1;
      for (let k = 0; k < shards && n < MAX; k++) {
        const [cx, cz] = cellCenter(c);
        const x = cx + (jitter[c * 4 + k * 2]! - 0.5) * 1.8;
        const z = cz + (jitter[c * 4 + k * 2 + 1]! - 0.5) * 1.8;
        const size = 0.3 + (a / 255) * 0.65;
        e.set((jitter[c * 4 + 2]! - 0.5) * 0.5, jitter[c * 4 + 3]! * 6.28, (jitter[c * 4]! - 0.5) * 0.5);
        m.compose(p.set(x, hf.at(x, z) - 0.05, z), q.setFromEuler(e), s.set(size, size * (0.8 + jitter[c * 4 + 1]!), size));
        parts.set(n++, m, WHITE);
      }
    }
    parts.setCount(n);
    parts.commit();
  });
  return (
    <>
      {parts.meshes.map((mesh) => (
        <primitive key={mesh.uuid} object={mesh} />
      ))}
    </>
  );
}

export function Props({ session, seed, hf }: { session: RtsSession; seed: number; hf: Heightfield }) {
  return (
    <>
      <ModelTemplate name="rock">{(t) => <Scenery template={t} seed={seed} hf={hf} count={110} salt={11} />}</ModelTemplate>
      <ModelTemplate name="wreck">{(t) => <Scenery template={t} seed={seed} hf={hf} count={6} salt={29} />}</ModelTemplate>
      <ModelTemplate name="crystal">{(t) => <Crystals template={t} session={session} hf={hf} />}</ModelTemplate>
    </>
  );
}
