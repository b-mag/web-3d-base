import { curveDrop, useCurvature } from '@app/engine-r3f';
import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import { AdditiveBlending, Color, Mesh, MeshBasicMaterial, PointLight, RingGeometry, SphereGeometry, type Group } from 'three';
import type { RtsSession } from '../net/session';
import type { Heightfield } from './heightfield';
import { useParticles } from './Particles';

interface Burst {
  kind: 'fire' | 'ring';
  x: number;
  y: number;
  z: number;
  age: number;
  life: number;
  color: Color;
}

/** One-off effects from world events: sabotage explosions, refinery unload pulses, units rolling out. */
export function Effects({ session, hf }: { session: RtsSession; hf: Heightfield }) {
  const curvature = useCurvature();
  const { dust, glow } = useParticles();
  const seen = useRef(new Set<number>());
  const bursts = useRef<Burst[]>([]);
  const group = useRef<Group>(null);

  const pool = useMemo(() => {
    const fire = Array.from({ length: 8 }, () => new Mesh(new SphereGeometry(1, 16, 12), new MeshBasicMaterial({ color: '#ff7a2a', transparent: true, blending: AdditiveBlending, depthWrite: false, toneMapped: false })));
    const rings = Array.from({ length: 12 }, () => {
      const g = new RingGeometry(0.8, 1, 48);
      g.rotateX(-Math.PI / 2);
      return new Mesh(g, new MeshBasicMaterial({ color: '#6fe8ff', transparent: true, blending: AdditiveBlending, depthWrite: false, toneMapped: false }));
    });
    const lights = Array.from({ length: 3 }, () => new PointLight('#ff8a3a', 0, 40, 1.6));
    for (const o of [...fire, ...rings]) o.visible = false;
    return { fire, rings, lights };
  }, []);

  useFrame((_, delta) => {
    const snap = session.curr;
    if (snap) {
      for (const ev of snap.e) {
        if (seen.current.has(ev.id)) continue;
        seen.current.add(ev.id);
        if (snap.t - ev.t > 1.5) continue; // too old (e.g. after a reload)
        const y = hf.at(ev.x, ev.z);
        const faction = snap.f.find((f) => f.id === ev.faction);
        if (ev.type === 'explode') {
          bursts.current.push({ kind: 'fire', x: ev.x, y: y + 0.8, z: ev.z, age: 0, life: 0.9, color: new Color('#ff7a2a') });
          for (let i = 0; i < 60; i++) {
            const a = Math.random() * Math.PI * 2;
            const v = 3 + Math.random() * 8;
            glow.emit(ev.x, y + 0.8, ev.z, Math.cos(a) * v, 2 + Math.random() * 7, Math.sin(a) * v, 0.6 + Math.random() * 0.6, 0.35, 1, 0.55 + Math.random() * 0.3, 0.2);
          }
          for (let i = 0; i < 30; i++) dust.emit(ev.x + (Math.random() - 0.5) * 2, y + 0.5, ev.z + (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, 1.5 + Math.random() * 2, (Math.random() - 0.5) * 2, 4 + Math.random() * 2, 2.2, 0.08, 0.07, 0.07);
        } else if (ev.type === 'unload' || ev.type === 'built' || ev.type === 'joined' || ev.type === 'sabotage') {
          const color = new Color(ev.type === 'sabotage' ? '#ff3b2a' : ev.type === 'unload' ? '#6fe8ff' : (faction?.color ?? '#6fe8ff'));
          bursts.current.push({ kind: 'ring', x: ev.x, y: y + 0.2, z: ev.z, age: 0, life: ev.type === 'joined' ? 2.5 : 1.2, color });
          for (let i = 0; i < 24; i++) glow.emit(ev.x, y + 0.5, ev.z, (Math.random() - 0.5) * 3, 1 + Math.random() * 3, (Math.random() - 0.5) * 3, 0.8, 0.3, color.r, color.g, color.b);
        }
      }
      if (seen.current.size > 2000) seen.current = new Set([...seen.current].slice(-500));
    }

    // Click markers for orders given on this screen.
    for (const ping of session.pings.splice(0)) {
      bursts.current.push({ kind: 'ring', x: ping.x, y: hf.at(ping.x, ping.z) + 0.15, z: ping.z, age: 0, life: 0.7, color: new Color(ping.color) });
    }

    // Animate pooled meshes and lights.
    for (const o of [...pool.fire, ...pool.rings]) o.visible = false;
    for (const l of pool.lights) l.intensity = 0;
    let fi = 0;
    let ri = 0;
    let li = 0;
    bursts.current = bursts.current.filter((b) => (b.age += delta) < b.life);
    for (const b of bursts.current) {
      const k = b.age / b.life;
      const drop = curvature ? curveDrop(b.x, b.z, curvature) : 0;
      if (b.kind === 'fire' && fi < pool.fire.length) {
        const mesh = pool.fire[fi++]!;
        mesh.visible = true;
        mesh.position.set(b.x, b.y + drop, b.z);
        mesh.scale.setScalar(1 + k * 4);
        (mesh.material as MeshBasicMaterial).opacity = (1 - k) * 0.9;
        if (li < pool.lights.length) {
          const light = pool.lights[li++]!;
          light.position.set(b.x, b.y + 2 + drop, b.z);
          light.intensity = (1 - k) * 120;
        }
      } else if (b.kind === 'ring' && ri < pool.rings.length) {
        const mesh = pool.rings[ri++]!;
        mesh.visible = true;
        mesh.position.set(b.x, b.y + drop, b.z);
        mesh.scale.setScalar(1 + k * 9);
        const mat = mesh.material as MeshBasicMaterial;
        mat.color.copy(b.color);
        mat.opacity = (1 - k) * 0.8;
      }
    }
  });

  return (
    <group ref={group}>
      {pool.fire.map((m) => (
        <primitive key={m.uuid} object={m} />
      ))}
      {pool.rings.map((m) => (
        <primitive key={m.uuid} object={m} />
      ))}
      {pool.lights.map((l) => (
        <primitive key={l.uuid} object={l} />
      ))}
    </group>
  );
}
