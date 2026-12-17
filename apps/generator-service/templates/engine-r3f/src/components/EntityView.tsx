import type { AppApi, SceneEntity } from '@app/core';
import { useAnimations, useCursor, useGLTF } from '@react-three/drei';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { Component, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Box3, Vector3, type Group, type Mesh, type Object3D } from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { gltfLoaderArgs, type MeshCompression } from '../lib/config';
import { shortestAngle } from '../lib/math';
import { applyCurvature } from '../lib/curvature';
import { useCurvature } from './CurvatureContext';

interface EntityViewProps {
  entity: SceneEntity;
  selected: boolean;
  /** Colour of another user who has this entity selected. */
  highlight?: string;
  api: AppApi;
  compression: MeshCompression;
  onObject: (id: string, object: Object3D | null) => void;
}

/** Draws one scene entity: its .glb model, or a marker when it has no model. */
export function EntityView({ entity, selected, highlight, api, compression, onObject }: EntityViewProps) {
  const ref = useRef<Group>(null);
  const [hovered, setHovered] = useState(false);
  useCursor(hovered);

  useEffect(() => {
    onObject(entity.id, ref.current);
    return () => onObject(entity.id, null);
  }, [entity.id, onObject]);

  const { position, rotation, scale } = entity.transform;
  // Entities updated by a feed glide to their new position instead of jumping.
  const interpolate = entity.meta.interpolate === true;
  const target = useRef({ position, rotation });
  target.current = { position, rotation };
  const placed = useRef(false);
  useFrame((_, delta) => {
    const g = ref.current;
    if (!g || !interpolate) return;
    const [x, y, z] = target.current.position;
    if (!placed.current) {
      g.position.set(x, y, z);
      g.rotation.set(...target.current.rotation);
      placed.current = true;
      return;
    }
    const k = 1 - Math.exp(-delta * 4);
    g.position.x += (x - g.position.x) * k;
    g.position.y += (y - g.position.y) * k;
    g.position.z += (z - g.position.z) * k;
    g.rotation.y += shortestAngle(g.rotation.y, target.current.rotation[1]) * k;
  });
  const ring = selected ? '#2f5bea' : highlight;

  const select = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    api.selection.set(entity.id);
  };

  return (
    <group
      ref={ref}
      name={`entity:${entity.id}`}
      {...(interpolate ? {} : { position, rotation })}
      scale={scale}
      onClick={select}
      onPointerOver={(e) => {
        e.stopPropagation();
        setHovered(true);
      }}
      onPointerOut={() => setHovered(false)}
    >
      {entity.asset ? (
        <ModelErrorBoundary entity={entity} api={api} fallback={<Marker color="#d93a2b" ring={ring} />}>
          <Suspense fallback={<Marker color="#9aa5ae" ring={ring} />}>
            <Model url={entity.asset} compression={compression} animate={entity.meta.animate === true} ring={ring} />
          </Suspense>
        </ModelErrorBoundary>
      ) : (
        <Marker color={typeof entity.meta.color === 'string' ? entity.meta.color : '#2f5bea'} ring={ring} />
      )}
    </group>
  );
}

function Model({ url, compression, animate, ring }: { url: string; compression: MeshCompression; animate: boolean; ring?: string }) {
  const { draco, meshopt } = gltfLoaderArgs(compression);
  const gltf = useGLTF(url, draco, meshopt);
  const curvature = useCurvature();
  // Clone so the same .glb can be placed many times with independent animation state.
  const object = useMemo(() => {
    const copy = cloneSkinned(gltf.scene);
    if (curvature) {
      // Clone materials too: curving is per material and the cached .glb is shared.
      copy.traverse((o) => {
        const m = o as Mesh;
        if (m.isMesh) m.material = Array.isArray(m.material) ? m.material.map((x) => x.clone()) : m.material.clone();
      });
      applyCurvature(copy, curvature);
    }
    copy.traverse((o) => {
      if ((o as Mesh).isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    return copy;
  }, [gltf.scene, curvature]);

  const radius = useMemo(() => {
    const size = new Box3().setFromObject(object).getSize(new Vector3());
    return Math.max(size.x, size.z) * 0.62;
  }, [object]);

  const { actions } = useAnimations(gltf.animations, object);
  useEffect(() => {
    const all = Object.values(actions);
    for (const a of all) {
      if (!a) continue;
      if (animate) a.reset().play();
      else a.stop();
    }
  }, [actions, animate]);

  return (
    <>
      <primitive object={object} />
      {ring && <SelectionRing radius={radius} color={ring} />}
    </>
  );
}

function Marker({ color, ring }: { color: string; ring?: string }) {
  return (
    <>
      <mesh castShadow position={[0, 0.9, 0]}>
        <capsuleGeometry args={[0.35, 1, 6, 16]} />
        <meshStandardMaterial color={color} roughness={0.4} metalness={0.2} />
      </mesh>
      {ring && <SelectionRing radius={0.8} color={ring} />}
    </>
  );
}

/** Animated ring on the ground under a selected entity (blue for you, the other user's colour otherwise). */
function SelectionRing({ radius, color }: { radius: number; color: string }) {
  const ref = useRef<Mesh>(null);
  useFrame(({ clock }) => {
    if (!ref.current) return;
    const s = 1 + Math.sin(clock.elapsedTime * 4) * 0.04;
    ref.current.scale.set(s, s, s);
  });
  return (
    <mesh ref={ref} name="selection-ring" rotation-x={-Math.PI / 2} position={[0, 0.03, 0]} raycast={() => null}>
      <ringGeometry args={[radius, radius + 0.12, 64]} />
      <meshBasicMaterial color={color} transparent opacity={0.9} depthWrite={false} toneMapped={false} />
    </mesh>
  );
}

class ModelErrorBoundary extends Component<{ entity: SceneEntity; api: AppApi; fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override componentDidCatch(error: unknown) {
    this.props.api.store.log('error', `Could not load ${this.props.entity.asset}: ${String(error)}`, 'engine');
  }
  override render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

