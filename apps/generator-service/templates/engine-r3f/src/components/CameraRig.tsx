import { MapControls, OrbitControls } from '@react-three/drei';
import { useThree } from '@react-three/fiber';
import { useEffect } from 'react';
import { Vector3 } from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import type { CameraControlsMode } from '../lib/config';
import { DEFAULT_CAMERA_POSITION, DEFAULT_CAMERA_TARGET, viewCommands } from '../lib/view-commands';

/** Camera navigation (orbit or map style) plus handling of reset/focus requests from the UI. */
export function CameraRig({ mode, initial }: { mode: CameraControlsMode; initial?: { target: [number, number, number]; offset: [number, number, number] } }) {
  const camera = useThree((s) => s.camera);
  const controls = useThree((s) => s.controls) as OrbitControlsImpl | null;

  useEffect(
    () =>
      viewCommands.subscribe((request) => {
        if (!controls) return;
        if (request.type === 'reset') {
          camera.position.set(...DEFAULT_CAMERA_POSITION);
          controls.target.set(...DEFAULT_CAMERA_TARGET);
        } else {
          const offset = request.offset ? new Vector3(...request.offset) : camera.position.clone().sub(controls.target);
          controls.target.set(...request.target);
          camera.position.copy(controls.target).add(offset);
        }
        controls.update();
      }),
    [camera, controls],
  );

  // Start position requested by a scenario (applied once controls exist).
  const initialKey = initial ? JSON.stringify(initial) : '';
  useEffect(() => {
    if (!controls || !initial) return;
    controls.target.set(...initial.target);
    camera.position.set(initial.target[0] + initial.offset[0], initial.target[1] + initial.offset[1], initial.target[2] + initial.offset[2]);
    controls.update();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [controls, camera, initialKey]);

  const common = {
    makeDefault: true,
    enableDamping: true,
    dampingFactor: 0.08,
    maxPolarAngle: Math.PI / 2 - 0.05, // stay above the ground
    minDistance: 2,
    maxDistance: 220,
    target: DEFAULT_CAMERA_TARGET,
  };
  if (mode === 'none') return null;
  return mode === 'map' ? <MapControls {...common} screenSpacePanning={false} /> : <OrbitControls {...common} />;
}
