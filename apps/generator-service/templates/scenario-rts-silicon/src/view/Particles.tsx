import { curveDrop, useCurvature } from '@app/engine-r3f';
import { useFrame } from '@react-three/fiber';
import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { AdditiveBlending, BufferAttribute, BufferGeometry, NormalBlending, ShaderMaterial } from 'three';

export interface ParticleSystem {
  emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, r: number, g: number, b: number): void;
}

const Ctx = createContext<{ dust: ParticleSystem; glow: ParticleSystem } | null>(null);

/** Two pools: "dust" (smoke, dirt — normal blending) and "glow" (sparks, embers — additive). */
export function useParticles() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useParticles must be used inside <ParticlesProvider>.');
  return ctx;
}

function makePool(capacity: number, additive: boolean) {
  const pos = new Float32Array(capacity * 3);
  const vel = new Float32Array(capacity * 3);
  const base = new Float32Array(capacity * 3);
  const color = new Float32Array(capacity * 4);
  const size = new Float32Array(capacity);
  const life = new Float32Array(capacity);
  const age = new Float32Array(capacity).fill(1e9);
  const startSize = new Float32Array(capacity);
  let next = 0;
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(pos, 3));
  geometry.setAttribute('aColor', new BufferAttribute(color, 4));
  geometry.setAttribute('aSize', new BufferAttribute(size, 1));
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: additive ? AdditiveBlending : NormalBlending,
    vertexShader: `
      attribute vec4 aColor; attribute float aSize; varying vec4 vColor;
      void main() {
        vColor = aColor;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = aSize * (300.0 / -mv.z);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      varying vec4 vColor;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        if (d > 0.5) discard;
        gl_FragColor = vec4(vColor.rgb, vColor.a * smoothstep(0.5, 0.1, d));
      }`,
  });
  const system: ParticleSystem = {
    emit(x, y, z, vx, vy, vz, l, s, r, g, b) {
      const i = next;
      next = (next + 1) % capacity;
      base[i * 3] = x;
      base[i * 3 + 1] = y;
      base[i * 3 + 2] = z;
      vel[i * 3] = vx;
      vel[i * 3 + 1] = vy;
      vel[i * 3 + 2] = vz;
      color[i * 4] = r;
      color[i * 4 + 1] = g;
      color[i * 4 + 2] = b;
      life[i] = l;
      age[i] = 0;
      startSize[i] = s;
    },
  };
  return { geometry, material, system, capacity, pos, vel, base, color, size, life, age, startSize };
}

export function ParticlesProvider({ children }: { children: ReactNode }) {
  const curvature = useCurvature();
  const dust = useMemo(() => makePool(5000, false), []);
  const glow = useMemo(() => makePool(2500, true), []);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.1);
    for (const p of [dust, glow]) {
      for (let i = 0; i < p.capacity; i++) {
        if (p.age[i]! >= p.life[i]!) {
          p.color[i * 4 + 3] = 0;
          continue;
        }
        p.age[i]! += dt;
        const k = p.age[i]! / p.life[i]!;
        p.base[i * 3]! += p.vel[i * 3]! * dt;
        p.base[i * 3 + 1]! += p.vel[i * 3 + 1]! * dt;
        p.base[i * 3 + 2]! += p.vel[i * 3 + 2]! * dt;
        p.vel[i * 3 + 1]! *= 0.985;
        const x = p.base[i * 3]!;
        const z = p.base[i * 3 + 2]!;
        p.pos[i * 3] = x;
        p.pos[i * 3 + 1] = p.base[i * 3 + 1]! + (curvature ? curveDrop(x, z, curvature) : 0);
        p.pos[i * 3 + 2] = z;
        p.size[i] = p.startSize[i]! * (1 + k * 2.2);
        p.color[i * 4 + 3] = (1 - k) * (k < 0.1 ? k * 10 : 1) * 0.75;
      }
      p.geometry.attributes.position!.needsUpdate = true;
      p.geometry.attributes.aColor!.needsUpdate = true;
      p.geometry.attributes.aSize!.needsUpdate = true;
    }
  });

  const value = useMemo(() => ({ dust: dust.system, glow: glow.system }), [dust, glow]);
  return (
    <Ctx.Provider value={value}>
      <points geometry={dust.geometry} material={dust.material} frustumCulled={false} renderOrder={5} />
      <points geometry={glow.geometry} material={glow.material} frustumCulled={false} renderOrder={6} />
      {children}
    </Ctx.Provider>
  );
}
