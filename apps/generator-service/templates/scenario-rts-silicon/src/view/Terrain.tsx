import { curveMaterial, useCurvature } from '@app/engine-r3f';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { BufferAttribute, Color, DataTexture, LinearFilter, MeshStandardMaterial, PlaneGeometry, RGBAFormat, UnsignedByteType } from 'three';
import { START_SPOTS, WORLD } from '../config';
import type { RtsSession } from '../net/session';
import { fbm } from '../sim/terrain';
import { heightfield } from './heightfield';
import { groundDetailTexture } from './textures';

const RUST = new Color('#7a3d24');
const OCHRE = new Color('#a2643a');
const BASALT = new Color('#2b2725');
const VIOLET = new Color('#4a3550');
const PAD = new Color('#4b4a48');
const tmp = new Color();
const OUTLANDS_Y = -1.2;

/**
 * The planet surface: heights from the seed, colours from height/slope/noise, a grit texture, and a silicon
 * overlay drawn in the shader from the live silicon grid — glittering crystal where silicon is, scorched sand
 * where it has been harvested (like spice in Dune 2).
 */
export function Terrain({ session, seed, onClick }: { session: RtsSession; seed: number; onClick: (e: ThreeEvent<MouseEvent>) => void }) {
  const curvature = useCurvature();
  const hf = heightfield(seed);

  const geometry = useMemo(() => {
    const g = new PlaneGeometry(WORLD.size, WORLD.size, WORLD.size, WORLD.size);
    g.rotateX(-Math.PI / 2);
    const pos = g.attributes.position!;
    const colors = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      // Blend the map edge down into the surrounding outlands.
      const edge = Math.min(1, Math.max(0, (Math.max(Math.abs(x), Math.abs(z)) - (WORLD.half - 10)) / 10));
      const h = hf.at(x, z) * (1 - edge) + OUTLANDS_Y * edge;
      pos.setY(i, h);
      const slope = Math.abs(hf.at(x + 1, z) - hf.at(x - 1, z)) + Math.abs(hf.at(x, z + 1) - hf.at(x, z - 1));
      const n = fbm(x * 0.04, z * 0.04, seed + 77, 3);
      tmp.copy(RUST).lerp(OCHRE, Math.min(1, Math.max(0, (h + 0.5) * 0.35 + (n - 0.5) * 1.8 + 0.2)));
      tmp.lerp(BASALT, Math.min(1, Math.max(0, slope * 0.55 + (h - 2.5) * 0.25)));
      tmp.lerp(VIOLET, Math.max(0, fbm(x * 0.015, z * 0.015, seed + 5, 2) - 0.58) * 2.2);
      for (const [px, pz, r] of [[0, 0, 8], ...START_SPOTS.map(([a, b]) => [a, b, 11])] as [number, number, number][]) {
        const d = Math.hypot(x - px, z - pz);
        if (d < r) tmp.lerp(PAD, Math.min(1, (r - d) / 2.5) * 0.85);
      }
      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
    }
    g.setAttribute('color', new BufferAttribute(colors, 3));
    g.computeVertexNormals();
    return g;
  }, [hf, seed]);

  const siliconTex = useMemo(() => {
    const t = new DataTexture(new Uint8Array(WORLD.grid * WORLD.grid * 4), WORLD.grid, WORLD.grid, RGBAFormat, UnsignedByteType);
    t.magFilter = t.minFilter = LinearFilter;
    t.needsUpdate = true;
    return t;
  }, []);

  const uniforms = useMemo(() => ({ uSilicon: { value: siliconTex }, uTime: { value: 0 } }), [siliconTex]);

  const material = useMemo(() => {
    const m = new MeshStandardMaterial({ vertexColors: true, map: groundDetailTexture(), roughness: 0.95, metalness: 0.02 });
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uSilicon = uniforms.uSilicon;
      shader.uniforms.uTime = uniforms.uTime;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vSiWorld;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSiWorld = (modelMatrix * vec4(position, 1.0)).xz;');
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
varying vec2 vSiWorld;
uniform sampler2D uSilicon;
uniform float uTime;
float siHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
vec4 si = texture2D(uSilicon, (vSiWorld + ${WORLD.half.toFixed(1)}) / ${WORLD.size.toFixed(1)});
float crystal = smoothstep(0.03, 0.45, si.r);
float scar = clamp((si.g - si.r) * 3.0, 0.0, 1.0) * step(0.02, si.g);
vec3 crystalCol = mix(vec3(0.22, 0.72, 0.82), vec3(0.52, 0.40, 0.92), siHash(floor(vSiWorld * 1.7)) * 0.7);
diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.45 + vec3(0.04, 0.025, 0.02), scar * 0.75);
diffuseColor.rgb = mix(diffuseColor.rgb, crystalCol, crystal * 0.7);`,
        )
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.22, crystal);')
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
float glint = pow(siHash(floor(vSiWorld * 6.0) + floor(uTime * 1.5)), 240.0) * crystal;
totalEmissiveRadiance += vec3(0.45, 0.85, 1.0) * (glint * 3.0 + crystal * 0.12);`,
        );
    };
    m.customProgramCacheKey = () => 'rts-terrain';
    return curvature ? curveMaterial(m, curvature) : m;
  }, [curvature, uniforms]);

  // Push silicon changes into the texture.
  const rev = useRef(-1);
  useFrame((state) => {
    uniforms.uTime.value = state.clock.elapsedTime;
    if (session.siliconRev === rev.current) return;
    rev.current = session.siliconRev;
    const data = siliconTex.image.data as Uint8Array;
    const amount = session.silicon;
    const max = session.siliconMax;
    for (let c = 0; c < amount.length; c++) {
      data[c * 4] = amount[c]!;
      data[c * 4 + 1] = max[c]!;
    }
    siliconTex.needsUpdate = true;
  });

  useEffect(() => () => geometry.dispose(), [geometry]);

  return (
    <>
      <mesh name="rts-terrain" geometry={geometry} material={material} receiveShadow onClick={onClick} />
      <Outlands seed={seed} />
    </>
  );
}

/**
 * Low, dark plains around the playable map. With curvature they fall away to a real horizon, which is what
 * sells the "small planet" look when the camera tilts up.
 */
function Outlands({ seed }: { seed: number }) {
  const curvature = useCurvature();
  const geometry = useMemo(() => {
    const g = new PlaneGeometry(1400, 1400, 140, 140);
    g.rotateX(-Math.PI / 2);
    const pos = g.attributes.position!;
    const colors = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const inside = Math.max(Math.abs(x), Math.abs(z)) < WORLD.half - 5;
      const n = fbm(x * 0.01, z * 0.01, seed + 91, 3);
      pos.setY(i, inside ? OUTLANDS_Y - 0.5 : OUTLANDS_Y + (n - 0.5) * 6 * Math.min(1, (Math.max(Math.abs(x), Math.abs(z)) - WORLD.half) / 60));
      tmp.copy(RUST).lerp(BASALT, 0.35 + n * 0.5).lerp(VIOLET, Math.max(0, fbm(x * 0.006, z * 0.006, seed + 3, 2) - 0.55) * 2);
      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
    }
    g.setAttribute('color', new BufferAttribute(colors, 3));
    g.computeVertexNormals();
    return g;
  }, [seed]);
  const material = useMemo(() => {
    const m = new MeshStandardMaterial({ vertexColors: true, map: groundDetailTexture(), roughness: 1, metalness: 0 });
    return curvature ? curveMaterial(m, curvature) : m;
  }, [curvature]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return <mesh name="rts-outlands" geometry={geometry} material={material} receiveShadow />;
}
