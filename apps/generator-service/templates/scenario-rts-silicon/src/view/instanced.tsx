import { curveMaterial, useCurvature } from '@app/engine-r3f';
import { useGLTF } from '@react-three/drei';
import { Suspense, useEffect, useMemo, type ReactNode } from 'react';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { Color, InstancedMesh, Matrix4, type Material, type Mesh, type Object3D } from 'three';
import { buildModel, glbUrl, normalize, type ModelName } from './models';

export interface InstancedParts {
  meshes: InstancedMesh[];
  /** Per mesh: how strongly the faction colour tints it (0 = not at all, 1 = fully). */
  tints: number[];
  /** Sets one instance's matrix and faction colour on every part. */
  set(index: number, matrix: Matrix4, color: Color): void;
  setCount(count: number): void;
  commit(): void;
  dispose(): void;
}

const WHITE = new Color('#ffffff');
const tmpColor = new Color();
const tmpMatrix = new Matrix4();

/** Turns a model into one InstancedMesh per part, so thousands of copies cost a handful of draw calls. */
export function makeInstanced(template: Object3D, capacity: number, curve: Parameters<typeof curveMaterial>[1] | null, depth: Material | null): InstancedParts {
  template.updateMatrixWorld(true);
  const meshes: InstancedMesh[] = [];
  const tints: number[] = [];
  const offsets: Matrix4[] = [];
  template.traverse((o) => {
    const m = o as Mesh;
    if (!m.isMesh) return;
    const materials = (Array.isArray(m.material) ? m.material : [m.material]).map((x) => (curve ? curveMaterial(x.clone(), curve) : x.clone()));
    const inst = new InstancedMesh(m.geometry, materials.length === 1 ? materials[0]! : materials, capacity);
    inst.castShadow = true;
    inst.receiveShadow = true;
    inst.frustumCulled = false;
    inst.count = 0;
    if (depth) inst.customDepthMaterial = depth;
    meshes.push(inst);
    tints.push(m.userData.paint ? 1 : typeof m.userData.tint === 'number' ? m.userData.tint : 0);
    offsets.push(m.matrixWorld.clone());
  });
  return {
    meshes,
    tints,
    set(index, matrix, color) {
      for (let p = 0; p < meshes.length; p++) {
        tmpMatrix.multiplyMatrices(matrix, offsets[p]!);
        meshes[p]!.setMatrixAt(index, tmpMatrix);
        tmpColor.copy(WHITE).lerp(color, tints[p]!);
        meshes[p]!.setColorAt(index, tmpColor);
      }
    },
    setCount(count) {
      for (const m of meshes) m.count = count;
    },
    commit() {
      for (const m of meshes) {
        m.instanceMatrix.needsUpdate = true;
        if (m.instanceColor) m.instanceColor.needsUpdate = true;
      }
    },
    dispose() {
      for (const m of meshes) m.dispose();
    },
  };
}

/**
 * Renders `children(template)` with the model's template: the Meshy .glb when assets/models/<name>.glb exists,
 * otherwise the code-built model. While a Meshy model loads, the code-built one is shown.
 */
export function ModelTemplate({ name, children }: { name: ModelName; children: (template: Object3D) => ReactNode }) {
  const url = glbUrl(name);
  const fallback = useMemo(() => buildModel(name), [name]);
  if (!url) return <>{children(fallback)}</>;
  return (
    <Suspense fallback={<>{children(fallback)}</>}>
      <MeshyModel name={name} url={url}>
        {children}
      </MeshyModel>
    </Suspense>
  );
}

function MeshyModel({ name, url, children }: { name: ModelName; url: string; children: (template: Object3D) => ReactNode }) {
  const gltf = useGLTF(url, '/decoders/draco/', true);
  const template = useMemo(() => normalize(name, cloneSkinned(gltf.scene), true), [gltf.scene, name]);
  return <>{children(template)}</>;
}

/** Builds instanced parts for a template and keeps them for the component's lifetime. */
export function useInstanced(template: Object3D, capacity: number): InstancedParts {
  const curvature = useCurvature();
  const parts = useMemo(() => makeInstanced(template, capacity, curvature, curvature?.depthMaterial ?? null), [template, capacity, curvature]);
  useEffect(() => () => parts.dispose(), [parts]);
  return parts;
}
