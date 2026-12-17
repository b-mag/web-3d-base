import { useFrame, useThree } from '@react-three/fiber';
import { createContext, useContext } from 'react';
import type { Curvature } from '../lib/curvature';

export const CurvatureContext = createContext<Curvature | null>(null);

/** The viewport's planet curvature, or null when the ground is flat. Scenario components use it to curve their meshes. */
export function useCurvature(): Curvature | null {
  return useContext(CurvatureContext);
}

/** Keeps the curvature centred on what the camera is looking at. */
export function CurvatureDriver({ curvature }: { curvature: Curvature }) {
  const controls = useThree((s) => s.controls) as { target?: { x: number; z: number } } | null;
  const camera = useThree((s) => s.camera);
  useFrame(() => {
    const t = controls?.target;
    if (t) curvature.uniforms.uCurveCenter.value.set(t.x, t.z);
    else curvature.uniforms.uCurveCenter.value.set(camera.position.x, camera.position.z);
  });
  return null;
}
