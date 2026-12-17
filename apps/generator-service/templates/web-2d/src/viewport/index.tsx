import type { Vec3 } from '@app/core';
import { useApp, useScene, useSelectedEntity } from '../hooks';

/** View actions the shell can call. This app has no 3D engine, so they do nothing. */
export const viewActions = {
  is3d: false as const,
  resetView: () => {},
  focus: (_position: Vec3) => {},
};

/** The main content area for a 2D application: the scene's records as cards. */
export function MainView() {
  const { api } = useApp();
  const scene = useScene();
  const selected = useSelectedEntity();
  const entities = Object.values(scene.entities);
  return (
    <div className="main-view main-view-2d" data-testid="viewport">
      {entities.length === 0 ? (
        <p className="empty">Nothing here yet. Use Add item in the toolbar.</p>
      ) : (
        <ul className="cards">
          {entities.map((e) => (
            <li key={e.id}>
              <button type="button" className={`card${selected?.id === e.id ? ' is-selected' : ''}`} onClick={() => api.selection.set(e.id)}>
                <strong>{e.name}</strong>
                <span>{e.kind}</span>
                <span className="meta-line">
                  x {e.transform.position[0]}, y {e.transform.position[1]}, z {e.transform.position[2]}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
