import { isHidden } from '@app/core';
import { formatBytes } from '@app/storage';
import { useRef, useState, useSyncExternalStore } from 'react';
import { appConfig } from '../app.config';
import { useApp, useCanEdit, useScene, useSelectedEntity, type GizmoMode } from '../hooks';
import { Presence } from './Presence';
import { UserMenu } from './UserMenu';
import { viewActions } from '../viewport';
import { switchScenario } from '../scenarios/runtime';

const GIZMO_LABELS: Record<GizmoMode, string> = { translate: 'Move', rotate: 'Rotate', scale: 'Scale' };

export function Toolbar() {
  const { api, assets, gizmoMode, setGizmoMode, scenarios } = useApp();
  const canEdit = useCanEdit();
  const scene = useScene();
  const selected = useSelectedEntity();
  // Re-render when history changes.
  useSyncExternalStore(api.store.subscribe, () => `${api.history.canUndo()}${api.history.canRedo()}`);

  const addModel = () => {
    const count = Object.values(scene.entities).filter((e) => !isHidden(e)).length;
    const id = api.scene.add({
      name: `${appConfig.is3d ? 'Truck' : 'Item'} ${count + 1}`,
      kind: appConfig.is3d ? 'model' : 'item',
      ...(appConfig.is3d ? { asset: appConfig.sampleModel } : {}),
      position: [((count % 5) - 2) * 4, 0, -Math.floor(count / 5) * 7 - 7],
      meta: { animate: false },
    });
    api.selection.set(id);
  };

  const fileInput = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const uploadModel = async (file: File) => {
    setUploading(true);
    try {
      const { url, stats, asset } = await assets.upload(file, file.name);
      api.store.log(
        'info',
        `Uploaded ${asset.name}: ${formatBytes(stats.originalSize)} -> ${formatBytes(stats.size)} (${stats.compression}, ${stats.savedPercent}% smaller)`,
        'assets',
      );
      const count = Object.values(api.store.getScene().entities).filter((e) => !isHidden(e)).length;
      const id = api.scene.add({ name: asset.name.replace(/\.glb$/i, ''), asset: url, position: [((count % 5) - 2) * 4, 0, 6], meta: { animate: false, assetId: asset.id } });
      api.selection.set(id);
    } catch (err) {
      api.store.log('error', err instanceof Error ? err.message : String(err), 'assets');
    } finally {
      setUploading(false);
      if (fileInput.current) fileInput.current.value = '';
    }
  };

  return (
    <div className="toolbar" role="toolbar" aria-label="Main toolbar">
      <span className="app-title">{appConfig.title}</span>

      {scenarios.choices.length > 0 && (
        <label className="tool-group scenario-picker">
          <span>Scenario</span>
          <select value={scenarios.activeId ?? ''} onChange={(e) => switchScenario(e.target.value || null)}>
            <option value="">Main scene</option>
            {scenarios.choices.map((c) => (
              <option key={c.id} value={c.id} title={c.description}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
      )}

      {/* Model editing belongs to the main scene; scene-owning scenarios bring their own tools. */}
      {!scenarios.activeId && (
        <>
      <div className="tool-group">
        <button type="button" className="tool" disabled={!canEdit} onClick={addModel}>
          {appConfig.is3d ? 'Add model' : 'Add item'}
        </button>
        {appConfig.assetUploads && (
          <>
            <button type="button" className="tool" disabled={uploading || !canEdit} onClick={() => fileInput.current?.click()}>
              {uploading ? 'Uploading…' : 'Upload model'}
            </button>
            <input
              ref={fileInput}
              type="file"
              accept=".glb,model/gltf-binary"
              hidden
              data-testid="upload-input"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void uploadModel(file);
              }}
            />
          </>
        )}
        <button type="button" className="tool" disabled={!selected || !canEdit} onClick={() => selected && api.scene.remove(selected.id)}>
          Delete
        </button>
      </div>

      <div className="tool-group">
        <button type="button" className="tool" disabled={!canEdit || !api.history.canUndo()} onClick={() => api.history.undo()} title="Ctrl+Z">
          Undo
        </button>
        <button type="button" className="tool" disabled={!canEdit || !api.history.canRedo()} onClick={() => api.history.redo()} title="Ctrl+Y">
          Redo
        </button>
      </div>

        </>
      )}

      {viewActions.is3d && (
        <>
          {!scenarios.activeId && (
          <div className="tool-group" role="radiogroup" aria-label="Gizmo">
            {(Object.keys(GIZMO_LABELS) as GizmoMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                role="radio"
                aria-checked={gizmoMode === mode}
                className={`tool${gizmoMode === mode ? ' is-on' : ''}`}
                onClick={() => setGizmoMode(mode)}
              >
                {GIZMO_LABELS[mode]}
              </button>
            ))}
          </div>
          )}
          <div className="tool-group">
            <button type="button" className="tool" onClick={() => viewActions.resetView()}>
              Reset view
            </button>
            <button
              type="button"
              className={`tool${scene.settings.showFps ? ' is-on' : ''}`}
              aria-pressed={scene.settings.showFps}
              onClick={() => api.settings.setShowFps(!scene.settings.showFps)}
            >
              FPS
            </button>
          </div>
        </>
      )}
      {!canEdit && <span className="badge-readonly">View only</span>}
      <div className="toolbar-end">
        <Presence />
        <UserMenu />
      </div>
    </div>
  );
}
