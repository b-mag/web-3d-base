import type { AppApi } from '@app/core';
import { TransformControls } from '@react-three/drei';
import { Canvas, useFrame } from '@react-three/fiber';
import { useCallback, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import type { Object3D } from 'three';
import { isHidden } from '@app/core';
import type { CameraControlsMode, GizmoMode, MeshCompression } from '../lib/config';
import { createCurvature } from '../lib/curvature';
import { CurvatureContext, CurvatureDriver } from './CurvatureContext';
import { FrameSampler, frameStats } from '../lib/frame-stats';
import { DEFAULT_CAMERA_POSITION } from '../lib/view-commands';
import { CameraRig } from './CameraRig';
import { EntityView } from './EntityView';
import { SceneEnvironment } from './SceneEnvironment';

export interface ViewportProps {
  api: AppApi;
  controls: CameraControlsMode;
  compression: MeshCompression;
  /** Gizmo shown on the selected entity; null hides it. */
  gizmoMode?: GizmoMode | null;
  showGrid?: boolean;
  /** Entity id -> colour: entities selected by other users (multi-user mode). */
  highlights?: Record<string, string>;
  /** 'custom' hides the default sky, lights, ground and grid (a scenario draws its own). */
  environment?: 'default' | 'custom';
  /** Planet-style curvature of the world (0 = flat). */
  curvature?: number;
  /** Where the camera starts: looking at `target`, from `target + offset`. */
  initialCamera?: { target: [number, number, number]; offset: [number, number, number] };
  /** Camera clipping planes (e.g. a map that spans a continent needs a far plane in the thousands). */
  clip?: { near: number; far: number };
  /** Logarithmic depth buffer: avoids flickering when near and far are very far apart. */
  logDepth?: boolean;
  /** Extra 3D content, e.g. from scenarios. Rendered inside the canvas. */
  children?: ReactNode;
  /**
   * Test mode: keeps the last frame readable and exposes the three.js scene and camera as
   * `window.__engine` so end-to-end tests can check what was rendered.
   */
  testHooks?: boolean;
}

declare global {
  interface Window {
    __engine?: { scene: import('three').Scene; camera: import('three').Camera; gl: import('three').WebGLRenderer };
  }
}

export function Viewport({ api, controls, compression, gizmoMode = 'translate', showGrid = true, highlights, environment = 'default', curvature = 0, initialCamera, clip, logDepth = false, children, testHooks = false }: ViewportProps) {
  const scene = useSyncExternalStore(api.store.subscribe, api.store.getScene);
  const selection = useSyncExternalStore(api.store.subscribe, api.store.getSelection);
  const [objects, setObjects] = useState<Record<string, Object3D>>({});

  const onObject = useCallback((id: string, object: Object3D | null) => {
    setObjects((prev) => {
      if (object) return prev[id] === object ? prev : { ...prev, [id]: object };
      if (!(id in prev)) return prev;
      const { [id]: _gone, ...rest } = prev;
      return rest;
    });
  }, []);

  const selectedObject = selection ? objects[selection] : undefined;
  const curve = useMemo(() => (curvature > 0 ? createCurvature(curvature) : null), [curvature]);

  return (
    <div className="viewport-canvas" data-testid="viewport">
      <Canvas
        // PCF: three.js removed PCFSoftShadowMap; soft edges come from the shadow radius.
        shadows="percentage"
        dpr={[1, 2]}
        camera={{ position: DEFAULT_CAMERA_POSITION, fov: 45, near: clip?.near ?? 0.1, far: clip?.far ?? 1000 }}
        gl={{ antialias: true, preserveDrawingBuffer: testHooks, logarithmicDepthBuffer: logDepth }}
        onCreated={({ scene, camera, gl }) => {
          if (testHooks) window.__engine = { scene, camera, gl };
        }}
        onPointerMissed={(e) => {
          if (e.type === 'click') api.selection.set(null);
        }}
      >
        <CurvatureContext.Provider value={curve}>
        {environment === 'default' && <SceneEnvironment showGrid={showGrid} />}
        <CameraRig mode={controls} initial={initialCamera} />
        {curve && <CurvatureDriver curvature={curve} />}
        <FrameMonitor />

        {Object.values(scene.entities).filter((e) => !isHidden(e)).map((entity) => (
          <EntityView
            key={entity.id}
            entity={entity}
            selected={entity.id === selection}
            highlight={highlights?.[entity.id]}
            api={api}
            compression={compression}
            onObject={onObject}
          />
        ))}

        {selection && selectedObject && gizmoMode && (
          <TransformControls
            object={selectedObject}
            mode={gizmoMode}
            size={0.8}
            onMouseUp={() => {
              const o = selectedObject;
              api.scene.setTransform(selection, {
                position: [o.position.x, o.position.y, o.position.z],
                rotation: [o.rotation.x, o.rotation.y, o.rotation.z],
                scale: [o.scale.x, o.scale.y, o.scale.z],
              });
            }}
          />
        )}

        {children}
        </CurvatureContext.Provider>
      </Canvas>
    </div>
  );
}

/** Samples frame times every frame and publishes them for the FPS overlay. */
function FrameMonitor() {
  const sampler = useMemo(() => new FrameSampler(500), []);
  useFrame(() => {
    const sample = sampler.tick(performance.now());
    if (sample) frameStats.publish(sample);
  });
  return null;
}
