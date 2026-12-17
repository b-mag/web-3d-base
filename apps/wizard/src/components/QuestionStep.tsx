import type { Dispatch } from 'react';
import { currentQuestion, currentQuestions, valueFor, type Action, type WizardState } from '../state';

export function QuestionStep({ state, dispatch }: { state: WizardState; dispatch: Dispatch<Action> }) {
  const q = currentQuestion(state);
  if (!q) return null;
  const total = currentQuestions(state).length;
  const value = valueFor(state, q);
  const isLast = state.questionIndex === total - 1;

  return (
    <section className="step" aria-labelledby="q-title">
      <p className="step-progress">
        Question {state.questionIndex + 1} of {total}
      </p>
      <h1 id="q-title" className="step-title">
        {q.title}
      </h1>
      <p className="step-help">{q.help}</p>

      <fieldset className="choices">
        <legend className="visually-hidden">{q.title}</legend>
        {q.options.map((o) => {
          const disabled = o.available === false;
          return (
            <label key={o.value} className={`choice${value === o.value ? ' is-selected' : ''}${disabled ? ' is-disabled' : ''}`}>
              <input
                type="radio"
                name={q.id}
                value={o.value}
                checked={value === o.value}
                disabled={disabled}
                onChange={() => dispatch({ type: 'answer', id: q.id, value: o.value })}
              />
              <span className="choice-body">
                <span className="choice-label">{o.label}</span>
                {(o.description || o.unavailableReason) && (
                  <span className="choice-desc">{disabled ? o.unavailableReason : o.description}</span>
                )}
              </span>
            </label>
          );
        })}
      </fieldset>

      <div className="step-actions">
        <button type="button" className="btn" onClick={() => dispatch({ type: 'back' })} disabled={state.questionIndex === 0}>
          Back
        </button>
        <button type="button" className="btn btn-primary" onClick={() => dispatch({ type: 'next' })}>
          {isLast ? 'Choose layout' : 'Next'}
        </button>
      </div>
    </section>
  );
}
