import { LAYOUTS } from '@web3d/stack-rules';
import type { Dispatch } from 'react';
import { derive, type Action, type WizardState } from '../state';
import { LayoutPreview } from './LayoutPreview';

export function LayoutStep({ state, dispatch }: { state: WizardState; dispatch: Dispatch<Action> }) {
  const { layout, recommendation } = derive(state);
  const noViewport = derive(state).selection.renderer3d === 'none';

  return (
    <section className="step" aria-labelledby="layout-title">
      <h1 id="layout-title" className="step-title">
        Pick the screen layout
      </h1>
      <p className="step-help">
        {noViewport
          ? 'Without 3D, the hatched area becomes the main content area.'
          : 'The hatched area is the 3D viewport. You can change the layout later in the generated code.'}
      </p>

      <div className="layouts" role="radiogroup" aria-label="Screen layout">
        {LAYOUTS.map((l) => {
          const selected = layout === l.id;
          const recommended = recommendation.layout === l.id;
          return (
            <button
              key={l.id}
              type="button"
              role="radio"
              aria-checked={selected}
              className={`layout-card${selected ? ' is-selected' : ''}`}
              onClick={() => dispatch({ type: 'setLayout', layout: l.id })}
            >
              <LayoutPreview id={l.id} />
              <span className="layout-name">
                {l.name}
                {recommended && <span className="tag">Recommended</span>}
              </span>
              <span className="layout-summary">{l.summary}</span>
              <span className="layout-best">{l.bestFor}</span>
            </button>
          );
        })}
      </div>
      <p className="note">{recommendation.layoutRationale}</p>

      <div className="step-actions">
        <button type="button" className="btn" onClick={() => dispatch({ type: 'back' })}>
          Back
        </button>
        <button type="button" className="btn btn-primary" onClick={() => dispatch({ type: 'next' })}>
          Review stack
        </button>
      </div>
    </section>
  );
}
