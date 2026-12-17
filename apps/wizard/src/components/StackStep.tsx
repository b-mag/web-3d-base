import { CATALOG, getLayout, getOption, planModules, type ComponentCategory } from '@web3d/stack-rules';
import type { Dispatch } from 'react';
import { derive, type Action, type WizardState } from '../state';

const GROUP_ORDER: ComponentCategory['group'][] = ['Client', '3D', 'Server', 'Data', 'Security', 'Assets', 'Integration', 'Quality', 'Sanity check'];

export function StackStep({ state, dispatch }: { state: WizardState; dispatch: Dispatch<Action> }) {
  const { selection, recommendation, conflicts, layout } = derive(state);
  const overridden = Object.keys(state.overrides).length;
  const conflictByCategory = new Map(conflicts.map((c) => [c.category, c]));
  const modules = planModules(selection);

  return (
    <section className="step step-wide" aria-labelledby="stack-title">
      <h1 id="stack-title" className="step-title">
        Review the stack
      </h1>
      <p className="step-help">
        Every component was chosen from your answers. Change any of them below; greyed-out options are planned but not in this
        build. Layout: <strong>{getLayout(layout).name}</strong>.
      </p>

      {conflicts.length > 0 && (
        <div className="conflicts" role="alert">
          <h2>
            {conflicts.length === 1 ? '1 component needs attention' : `${conflicts.length} components need attention`}
          </h2>
          <ul>
            {conflicts.map((c, i) => (
              <li key={`${c.category}-${i}`}>
                <p>{c.message}</p>
                <div className="fix-row">
                  {c.fixes.map((f) => (
                    <button key={f.label} type="button" className="btn btn-small" onClick={() => dispatch({ type: 'applyFix', fix: f })}>
                      {f.label}
                    </button>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {overridden > 0 && (
        <p className="override-bar">
          {overridden === 1 ? '1 component changed' : `${overridden} components changed`} from the recommendation.
          <button type="button" className="link-btn" onClick={() => dispatch({ type: 'resetOverrides' })}>
            Reset to recommended
          </button>
        </p>
      )}

      {GROUP_ORDER.map((group) => {
        const cats = CATALOG.filter((c) => c.group === group);
        if (cats.length === 0) return null;
        return (
          <div key={group} className="stack-group">
            <h2 className="stack-group-title">{group}</h2>
            {cats.map((c) => {
              const value = selection[c.id];
              const isOverride = state.overrides[c.id] !== undefined;
              const conflict = conflictByCategory.get(c.id);
              const fixed = c.options.length === 1;
              return (
                <div key={c.id} className={`stack-row${conflict ? ' has-conflict' : ''}`}>
                  <label htmlFor={`sel-${c.id}`} className="stack-label">
                    {c.label}
                    {isOverride && <span className="tag tag-override">Changed</span>}
                  </label>
                  <div className="stack-control">
                    <select
                      id={`sel-${c.id}`}
                      value={value}
                      disabled={fixed}
                      onChange={(e) => dispatch({ type: 'override', category: c.id, value: e.target.value })}
                    >
                      {c.options.map((o) => (
                        <option key={o.value} value={o.value} disabled={!o.available}>
                          {o.label}
                          {!o.available ? ` (${o.unavailableReason})` : ''}
                        </option>
                      ))}
                    </select>
                    <p className="stack-why">
                      {isOverride
                        ? `${getOption(c.id, value)?.description} Recommended: ${getOption(c.id, recommendation.selection[c.id])?.label}.`
                        : recommendation.rationale[c.id]}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        );
      })}

      <div className="stack-group">
        <h2 className="stack-group-title">Project structure</h2>
        <ul className="tree">
          {modules.map((m) => (
            <li key={m.path}>
              <code>{m.path}/</code>
              <span>
                {m.purpose}
                {m.removable && <span className="tag">Removable</span>}
              </span>
            </li>
          ))}
        </ul>
      </div>

      <div className="step-actions">
        <button type="button" className="btn" onClick={() => dispatch({ type: 'back' })}>
          Back
        </button>
        <button type="button" className="btn btn-primary" disabled={conflicts.length > 0} onClick={() => dispatch({ type: 'next' })}>
          Continue to generate
        </button>
      </div>
    </section>
  );
}
