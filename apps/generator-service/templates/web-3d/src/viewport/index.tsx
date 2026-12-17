import { mergeViewportOptions, type Vec3 } from '@app/core';
import { frameStats, viewCommands, Viewport } from '@app/engine-r3f';
import { useSyncExternalStore } from 'react';
import { appConfig } from '../app.config';
import { useApp, useCanEdit, useLive, useScene } from '../hooks';

/** View actions the shell can call without knowing which engine is used. */
export const viewActions = {
  is3d: true as const,
  resetView: () => viewCommands.reset(),
  focus: (position: Vec3) => viewCommands.focus([position[0], position[1] + 1, position[2]]),
};

/** The main view: the 3D viewport, scenario 3D content and the FPS overlay. */
export function MainView() {
  const { api, gizmoMode, registry } = useApp();
  const scene = useScene();
  const canEdit = useCanEdit();
  const live = useLive();
  // Entities other people have selected get a ring in their colour.
  const highlights: Record<string, string> = {};
  for (const u of live.users) if (u.selection && u.id !== live.you?.id) highlights[u.selection] = u.color;
  const scenarioViews = registry.list().flatMap((s) => (s.viewport ? [{ id: s.id, View: s.viewport }] : []));
  // Scenarios may ask for their own environment, planet curvature, camera style and start position.
  const options = mergeViewportOptions(registry.list());

  return (
    <div className="main-view">
      <Viewport
        api={api}
        controls={options.controls ?? appConfig.cameraControls}
        environment={options.environment}
        curvature={options.curvature}
        initialCamera={options.camera}
        clip={options.clip}
        logDepth={options.logDepth}
        compression={appConfig.meshCompression}
        gizmoMode={canEdit ? gizmoMode : null}
        highlights={highlights}
        testHooks={import.meta.env.VITE_TEST_SCENARIOS === 'true'}
      >
        {scenarioViews.map(({ id, View }) => (
          <View key={id} api={api} />
        ))}
      </Viewport>
      {scene.settings.showFps && <FpsOverlay />}
    </div>
  );
}

function FpsOverlay() {
  const sample = useSyncExternalStore(frameStats.subscribe, frameStats.get);
  const level = !sample ? '' : sample.fps >= 50 ? 'fps-good' : sample.fps >= 30 ? 'fps-ok' : 'fps-bad';
  return (
    <div className={`fps ${level}`} data-testid="fps-overlay" role="status" aria-label="Frame rate">
      <strong data-testid="fps-value">{sample ? sample.fps : '–'}</strong> FPS
      {sample && (
        <span className="fps-detail">
          {sample.avgMs} ms average, {sample.worstMs} ms slowest
        </span>
      )}
    </div>
  );
}
