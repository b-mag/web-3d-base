import { useFrame, useThree } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import {
  AdditiveBlending,
  BackSide,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  Object3D,
  PointsMaterial,
  ShaderMaterial,
  SphereGeometry,
  type DirectionalLight,
  type Points,
} from 'three';
import { rng } from '../sim/terrain';

const SUN_DIR: [number, number, number] = [-0.55, 0.32, 0.45];

/**
 * Smoggy dusk on a foreign world: a sodium-orange sun low on the horizon, teal-black sky, thick haze, two moons,
 * a far-off megacity skyline with lit windows, flying lights, and ash drifting through the air.
 */
export function Atmosphere() {
  return (
    <>
      <color attach="background" args={['#120f12']} />
      <fogExp2 attach="fog" args={['#3d2a22', 0.0068]} />
      <hemisphereLight args={['#3f6670', '#3a2215', 0.55]} />
      <ambientLight intensity={0.12} color="#8fb8c4" />
      <Sun />
      <SkyDome />
      <Moons />
      <FlyingLights />
      <Ash />
    </>
  );
}

/** The sun follows the camera's focus so shadows stay sharp wherever you look. */
function Sun() {
  const light = useRef<DirectionalLight>(null);
  const controls = useThree((s) => s.controls) as { target?: { x: number; y: number; z: number } } | null;
  useFrame(() => {
    const l = light.current;
    const t = controls?.target;
    if (!l || !t) return;
    l.position.set(t.x + SUN_DIR[0] * 80, t.y + SUN_DIR[1] * 80, t.z + SUN_DIR[2] * 80);
    l.target.position.set(t.x, t.y, t.z);
    l.target.updateMatrixWorld();
  });
  return (
    <directionalLight
      ref={light}
      castShadow
      color="#ffad6b"
      intensity={2.6}
      shadow-mapSize={[2048, 2048]}
      shadow-camera-left={-45}
      shadow-camera-right={45}
      shadow-camera-top={45}
      shadow-camera-bottom={-45}
      shadow-camera-near={10}
      shadow-camera-far={180}
      shadow-bias={-0.0006}
      shadow-normalBias={0.05}
    />
  );
}

function SkyDome() {
  const material = useMemo(
    () =>
      new ShaderMaterial({
        side: BackSide,
        depthWrite: false,
        fog: false,
        uniforms: { uSun: { value: SUN_DIR } },
        vertexShader: `varying vec3 vDir; void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `
          varying vec3 vDir;
          uniform vec3 uSun;
          void main() {
            float h = clamp(vDir.y, -0.2, 1.0);
            vec3 zenith = vec3(0.03, 0.06, 0.08);
            vec3 haze = vec3(0.24, 0.16, 0.13);
            vec3 col = mix(haze, zenith, smoothstep(-0.02, 0.5, h));
            // Sodium glow of the distant city along the horizon.
            col += vec3(0.55, 0.24, 0.08) * exp(-abs(h - 0.01) * 22.0) * 0.55;
            float sun = max(dot(normalize(vDir), normalize(uSun)), 0.0);
            col += vec3(1.0, 0.55, 0.25) * pow(sun, 24.0) * 0.9 + vec3(0.6, 0.3, 0.15) * pow(sun, 3.0) * 0.25;
            gl_FragColor = vec4(col, 1.0);
          }`,
      }),
    [],
  );
  const controls = useThree((s) => s.controls) as { target?: { x: number; z: number } } | null;
  const ref = useRef<Object3D>(null);
  useFrame(() => {
    if (ref.current && controls?.target) ref.current.position.set(controls.target.x, 0, controls.target.z);
  });
  return (
    <mesh ref={ref} material={material} renderOrder={-10} frustumCulled={false}>
      <sphereGeometry args={[700, 32, 16]} />
    </mesh>
  );
}

function Moons() {
  const big = useMemo(() => new MeshBasicMaterial({ color: '#d8cbb8', fog: false }), []);
  const small = useMemo(() => new MeshBasicMaterial({ color: '#9fb6bd', fog: false }), []);
  const geo = useMemo(() => new SphereGeometry(1, 24, 16), []);
  const ref = useRef<Object3D>(null);
  const controls = useThree((s) => s.controls) as { target?: { x: number; z: number } } | null;
  useFrame(() => {
    if (ref.current && controls?.target) ref.current.position.set(controls.target.x, 0, controls.target.z);
  });
  return (
    <group ref={ref}>
      <mesh geometry={geo} material={big} position={[260, 260, -420]} scale={34} />
      <mesh geometry={geo} material={small} position={[-180, 330, -460]} scale={12} />
    </group>
  );
}

/** Spinner-style lights crossing the sky. */
function FlyingLights() {
  const ref = useRef<Object3D>(null);
  const lights = useMemo(() => {
    const random = rng(99);
    return Array.from({ length: 7 }, () => ({ r: 120 + random() * 160, h: 45 + random() * 50, speed: (0.03 + random() * 0.05) * (random() > 0.5 ? 1 : -1), phase: random() * 6.28, color: random() > 0.5 ? '#ff3b6b' : '#4fe3ff' }));
  }, []);
  useFrame(({ clock }) => {
    const g = ref.current;
    if (!g) return;
    g.children.forEach((c, i) => {
      const l = lights[i]!;
      const a = l.phase + clock.elapsedTime * l.speed;
      c.position.set(Math.cos(a) * l.r, l.h + Math.sin(clock.elapsedTime * 0.7 + i) * 3, Math.sin(a) * l.r);
      (c as unknown as { visible: boolean }).visible = Math.sin(clock.elapsedTime * 6 + i) > -0.6;
    });
  });
  return (
    <group ref={ref}>
      {lights.map((l, i) => (
        <mesh key={i}>
          <sphereGeometry args={[0.7, 8, 6]} />
          <meshBasicMaterial color={l.color} fog={false} toneMapped={false} />
        </mesh>
      ))}
    </group>
  );
}

let dot: CanvasTexture | null = null;
/** A soft round sprite so points read as specks, not squares. */
function softDot() {
  if (dot) return dot;
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.4, 'rgba(255,255,255,0.6)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 32, 32);
  dot = new CanvasTexture(c);
  return dot;
}

/** Ash drifting down around the camera's focus. */
function Ash() {
  const COUNT = 1800;
  const { geometry, material, seeds } = useMemo(() => {
    const random = rng(7);
    const positions = new Float32Array(COUNT * 3);
    const seeds = new Float32Array(COUNT * 3);
    for (let i = 0; i < COUNT; i++) {
      seeds[i * 3] = (random() - 0.5) * 120;
      seeds[i * 3 + 1] = random() * 40;
      seeds[i * 3 + 2] = (random() - 0.5) * 120;
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(positions, 3));
    const material = new PointsMaterial({ color: new Color('#c9a58a'), size: 0.16, map: softDot(), alphaTest: 0.01, transparent: true, opacity: 0.6, depthWrite: false });
    return { geometry, material, seeds };
  }, []);
  const ref = useRef<Points>(null);
  const controls = useThree((s) => s.controls) as { target?: { x: number; z: number } } | null;
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    const cx = controls?.target?.x ?? 0;
    const cz = controls?.target?.z ?? 0;
    const pos = geometry.attributes.position!.array as Float32Array;
    for (let i = 0; i < COUNT; i++) {
      const fall = (seeds[i * 3 + 1]! - t * (1.2 + (i % 7) * 0.15)) % 40;
      const y = fall < 0 ? fall + 40 : fall;
      // Wrap around the camera so the ash always surrounds the view.
      const wx = ((((seeds[i * 3]! + t * 2.2 - cx) % 120) + 180) % 120) - 60 + cx;
      const wz = ((((seeds[i * 3 + 2]! + Math.sin(t * 0.3 + i) * 2 - cz) % 120) + 180) % 120) - 60 + cz;
      pos[i * 3] = wx;
      pos[i * 3 + 1] = y;
      pos[i * 3 + 2] = wz;
    }
    geometry.attributes.position!.needsUpdate = true;
  });
  return <points ref={ref} geometry={geometry} material={material} frustumCulled={false} />;
}
