import { useReducer } from 'react';
import { GenerateStep } from './components/GenerateStep';
import { LayoutStep } from './components/LayoutStep';
import { QuestionStep } from './components/QuestionStep';
import { StackPanel } from './components/StackPanel';
import { StackStep } from './components/StackStep';
import { StepRail } from './components/StepRail';
import { derive, initialState, reducer, type WizardState } from './state';

export function App({ initial = initialState }: { initial?: WizardState }) {
  const [state, dispatch] = useReducer(reducer, initial);
  const { selection } = derive(state);
  const showPanel = state.step === 'questions' || state.step === 'layout';

  return (
    <div className={`shell${showPanel ? ' with-panel' : ''}`}>
      <StepRail state={state} dispatch={dispatch} />
      <main className="main">
        {state.step === 'questions' && <QuestionStep state={state} dispatch={dispatch} />}
        {state.step === 'layout' && <LayoutStep state={state} dispatch={dispatch} />}
        {state.step === 'stack' && <StackStep state={state} dispatch={dispatch} />}
        {state.step === 'generate' && <GenerateStep state={state} dispatch={dispatch} />}
      </main>
      {showPanel && <StackPanel selection={selection} />}
    </div>
  );
}
