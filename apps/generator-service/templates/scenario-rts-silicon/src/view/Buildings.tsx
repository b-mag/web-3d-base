import { applyCurvature, curveMaterial, useCurvature } from '@app/engine-r3f';
import { useFrame } from '@react-three/fiber';
import { useMemo, useRef, useSyncExternalStore } from 'react';
import { Color, Mesh, MeshBasicMaterial, MeshStandardMaterial, RingGeometry, type Group, type Object3D } from 'three';
import type { RtsSession } from '../net/session';
import type { Heightfield } from './heightfield';
import { ModelTemplate } from './instanced';
import { useParticles } from './Particles';

/** One refinery: a copy of the model painted in its faction colour, smoking stacks, sparks when sabotaged. */
function Refinery({ template, id, session, hf }: { template: Object3D; id: number; session: RtsSession; hf: Heightfield }) {
  const curvature = useCurvature();
  const { dust, glow } = useParticles();
  const group = useRef<Group>(null);
  const { object, paints } = useMemo(() => {
    const object = template.clone(true);
    const paints: MeshStandardMaterial[] = [];
    object.traverse((o) => {
      const mesh = o as Mesh;
      if (!mesh.isMesh) return;
      mesh.material = (mesh.material as MeshStandardMaterial).clone();
      if (mesh.userData.paint) paints.push(mesh.material as MeshStandardMaterial);
    });
    if (curvature) applyCurvature(object, curvature);
    return { object, paints };
  }, [template, curvature]);
  const ring = useMemo(() => {
    const geo = new RingGeometry(9.5, 10.2, 64);
    geo.rotateX(-Math.PI / 2);
    const mat = new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.35, depthWrite: false, toneMapped: false });
    return { geo, mat: curvature ? curveMaterial(mat, curvature) : mat };
  }, [curvature]);

  useFrame(({ clock }) => {
    const b = session.curr?.b.find((x) => x.id === id);
    const f = b && session.curr?.f.find((x) => x.id === b.faction);
    if (!b || !group.current) return;
    const color = new Color(f?.color ?? '#ffffff');
    const y = hf.at(b.x, b.z);
    group.current.position.set(b.x, y, b.z);
    group.current.rotation.y = b.h;
    const disabled = (session.curr?.t ?? 0) < b.dis;
    const flicker = disabled ? (Math.sin(clock.elapsedTime * 37) > 0.2 ? 0.15 : 1.6) : 1.6 + Math.sin(clock.elapsedTime * 2) * 0.3;
    for (const p of paints) {
      p.color.copy(color);
      p.emissive.copy(color);
      p.emissiveIntensity = flicker;
    }
    ring.mat.color.copy(color);
    // Smoke from the stacks (black and heavier when sabotaged).
    const cos = Math.cos(b.h);
    const sin = Math.sin(b.h);
    const stack = (lx: number, lz: number, top: number) => [b.x + lx * cos + lz * sin, y + top, b.z - lx * sin + lz * cos] as const;
    if (Math.random() < 0.5) {
      const [sx, sy, sz] = stack(-2.8, -2.2, 7.8);
      const g = disabled ? 0.06 : 0.22;
      dust.emit(sx, sy, sz, 0.6 + Math.random() * 0.4, 1.6 + Math.random(), 0.3, disabled ? 4 : 3, 1.6, g, g * 0.95, g * 0.9);
    }
    if (disabled && Math.random() < 0.7) {
      glow.emit(b.x + (Math.random() - 0.5) * 6, y + 1 + Math.random() * 3, b.z + (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 4, 2 + Math.random() * 3, (Math.random() - 0.5) * 4, 0.6, 0.25, 1, 0.7, 0.3);
    }
  });

  return (
    <group ref={group}>
      <primitive object={object} />
      <mesh geometry={ring.geo} material={ring.mat} position={[0, 0.12, 0]} />
    </group>
  );
}

export function Buildings({ session, hf }: { session: RtsSession; hf: Heightfield }) {
  // Re-render only when refineries appear or disappear.
  const key = useSyncExternalStore(session.subscribe, () => session.curr?.b.map((b) => b.id).join(',') ?? '');
  const ids = key ? key.split(',').map(Number) : [];
  return (
    <ModelTemplate name="refinery">
      {(template) => (
        <>
          {ids.map((id) => (
            <Refinery key={id} template={template} id={id} session={session} hf={hf} />
          ))}
        </>
      )}
    </ModelTemplate>
  );
}
