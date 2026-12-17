import { curveMaterial, useCurvature } from '@app/engine-r3f';
import { useFrame } from '@react-three/fiber';
import { useMemo } from 'react';
import { Color, Euler, InstancedMesh, Matrix4, MeshBasicMaterial, Quaternion, RingGeometry, Vector3, type Object3D } from 'three';
import { RULES } from '../config';
import type { RtsSession } from '../net/session';
import { UnitState, type UnitKind } from '../sim/world';
import type { Heightfield } from './heightfield';
import { ModelTemplate, useInstanced } from './instanced';
import { useParticles } from './Particles';

const m = new Matrix4();
const q = new Quaternion();
const e = new Euler();
const p = new Vector3();
const s = new Vector3(1, 1, 1);
const colorCache = new Map<string, Color>();
const colorOf = (hex: string) => {
  let c = colorCache.get(hex);
  if (!c) colorCache.set(hex, (c = new Color(hex)));
  return c;
};

/** Every unit of one kind, drawn with instancing so Sand shark mode can show thousands. */
function UnitInstances({ template, kind, session, hf }: { template: Object3D; kind: UnitKind; session: RtsSession; hf: Heightfield }) {
  const parts = useInstanced(template, RULES.maxUnits);
  const { dust, glow } = useParticles();
  useFrame(({ clock }) => {
    const units = session.unitsAt(performance.now());
    const factions = session.curr?.f ?? [];
    let n = 0;
    for (const u of units) {
      if (u.kind !== kind) continue;
      const y = hf.at(u.x, u.z);
      // Tilt with the ground slope.
      const pitch = Math.atan2(hf.at(u.x + Math.sin(u.heading) * 1.2, u.z + Math.cos(u.heading) * 1.2) - hf.at(u.x - Math.sin(u.heading) * 1.2, u.z - Math.cos(u.heading) * 1.2), 2.4);
      const moving = u.state === UnitState.Moving || u.state === UnitState.ToField || u.state === UnitState.Returning || u.state === UnitState.Attacking;
      const bob = kind === 'saboteur' ? 0.35 + Math.sin(clock.elapsedTime * 6 + u.id) * 0.12 : moving ? Math.sin(clock.elapsedTime * 14 + u.id) * 0.03 : 0;
      e.set(-pitch, u.heading, 0);
      q.setFromEuler(e);
      p.set(u.x, y + bob, u.z);
      m.compose(p, q, s);
      const f = factions.find((x) => x.id === u.faction);
      parts.set(n++, m, colorOf(f?.color ?? '#ffffff'));

      // Dust behind moving harvesters, crystal spray while harvesting.
      if (kind === 'harvester' && n < 400) {
        if (moving && Math.random() < 0.35) dust.emit(u.x - Math.sin(u.heading) * 1.8, y + 0.3, u.z - Math.cos(u.heading) * 1.8, (Math.random() - 0.5) * 0.6, 0.5 + Math.random() * 0.4, (Math.random() - 0.5) * 0.6, 1.6, 0.9, 0.42, 0.29, 0.2);
        if (u.state === UnitState.Harvesting && Math.random() < 0.5)
          glow.emit(u.x + Math.sin(u.heading) * 1.9, y + 0.4, u.z + Math.cos(u.heading) * 1.9, (Math.random() - 0.5) * 1.5, 1.2 + Math.random(), (Math.random() - 0.5) * 1.5, 0.7, 0.35, 0.45, 0.85, 1.0);
      } else if (kind === 'saboteur' && Math.random() < 0.6) {
        glow.emit(u.x, y + 0.5, u.z, 0, 0.2, 0, 0.4, 0.3, 1, 0.15, 0.1);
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

/** Rings under this person's selected units. */
function SelectionRings({ session, hf }: { session: RtsSession; hf: Heightfield }) {
  const curvature = useCurvature();
  const mesh = useMemo(() => {
    const geo = new RingGeometry(1.7, 2.0, 40);
    geo.rotateX(-Math.PI / 2);
    const mat = new MeshBasicMaterial({ color: '#7cf3ff', transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false });
    const inst = new InstancedMesh(geo, curvature ? curveMaterial(mat, curvature) : mat, 1000);
    inst.frustumCulled = false;
    inst.count = 0;
    return inst;
  }, [curvature]);
  useFrame(({ clock }) => {
    let n = 0;
    const pulse = 1 + Math.sin(clock.elapsedTime * 5) * 0.05;
    for (const u of session.unitsAt(performance.now())) {
      if (!session.selection.has(u.id) || n >= 1000) continue;
      const r = (u.kind === 'saboteur' ? 0.45 : 1) * pulse;
      m.compose(p.set(u.x, hf.at(u.x, u.z) + 0.08, u.z), q.identity(), s.set(r, 1, r));
      mesh.setMatrixAt(n++, m);
    }
    s.set(1, 1, 1);
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = true;
  });
  return <primitive object={mesh} />;
}

export function Units({ session, hf }: { session: RtsSession; hf: Heightfield }) {
  return (
    <>
      <ModelTemplate name="harvester">{(t) => <UnitInstances template={t} kind="harvester" session={session} hf={hf} />}</ModelTemplate>
      <ModelTemplate name="saboteur">{(t) => <UnitInstances template={t} kind="saboteur" session={session} hf={hf} />}</ModelTemplate>
      <SelectionRings session={session} hf={hf} />
    </>
  );
}
