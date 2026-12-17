import type { Dispatch } from 'react';
import { STEPS, STEP_LABELS, canEnterStep, currentQuestions, valueFor, type Action, type WizardState } from '../state';

export function StepRail({ state, dispatch }: { state: WizardState; dispatch: Dispatch<Action> }) {
  const questions = currentQuestions(state);
  return (
    <nav className="rail" aria-label="Wizard steps">
      <p className="brand">
        web-3d-base
        <span>project generator</span>
      </p>
      <ol className="rail-steps">
        {STEPS.map((step, i) => {
          const active = state.step === step;
          const enabled = canEnterStep(state, step);
          return (
            <li key={step} className={active ? 'is-active' : undefined}>
              <button
                type="button"
                className="rail-step"
                disabled={!enabled}
                aria-current={active ? 'step' : undefined}
                onClick={() => dispatch({ type: 'goToStep', step })}
              >
                <span className="rail-num">{i + 1}</span>
                {STEP_LABELS[step]}
              </button>
              {step === 'questions' && (
                <ul className="rail-answers">
                  {questions.map((q, qi) => {
                    const answered = state.answers[q.id] !== undefined;
                    if (!answered && !(active && qi === state.questionIndex)) return null;
                    const label = q.options.find((o) => o.value === valueFor(state, q))?.label;
                    return (
                      <li key={q.id}>
                        <button
                          type="button"
                          className={active && qi === state.questionIndex ? 'rail-answer is-current' : 'rail-answer'}
                          onClick={() => dispatch({ type: 'goToQuestion', index: qi })}
                          title={q.title}
                        >
                          <span className="rail-q">{q.shortTitle}</span>
                          {answered ? label : '…'}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
