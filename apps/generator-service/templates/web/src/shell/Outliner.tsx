import { isHidden } from '@app/core';
import { useApp, useScene, useSelectedEntity } from '../hooks';

/** Every entity in the scene; click to select. */
export function Outliner() {
  const { api, scenarios } = useApp();
  const scene = useScene();
  const selected = useSelectedEntity();
  const entities = Object.values(scene.entities).filter((e) => !isHidden(e)).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));

  return (
    <section className="panel" aria-labelledby="outliner-title">
      <h2 id="outliner-title" className="panel-title">
        Scene <span className="count">{entities.length}</span>
      </h2>
      {entities.length === 0 ? (
        <p className="empty">
          {scenarios.activeId ? 'The scene is empty. This scenario draws its own content.' : 'The scene is empty. Use Add to place something.'}
        </p>
      ) : (
        <ul className="outliner" role="listbox" aria-label="Scene entities">
          {entities.map((e) => (
            <li key={e.id} role="option" aria-selected={selected?.id === e.id}>
              <button type="button" className="outliner-item" onClick={() => api.selection.set(e.id)}>
                <span>{e.name}</span>
                <span className="kind">{e.kind}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
