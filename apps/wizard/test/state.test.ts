import { describe, expect, it } from 'vitest';
import {
  canEnterStep,
  currentQuestion,
  currentQuestions,
  derive,
  initialState,
  reducer,
  type Action,
  type WizardState,
} from '../src/state';

const run = (actions: Action[], start: WizardState = initialState) => actions.reduce(reducer, start);
const nextN = (n: number): Action[] => Array.from({ length: n }, () => ({ type: 'next' }) as const);

/** Clicks Next until the questions step is finished. */
function finishQuestions(state: WizardState): WizardState {
  let s = state;
  for (let i = 0; i < 50 && s.step === 'questions'; i++) s = reducer(s, { type: 'next' });
  return s;
}

describe('question flow', () => {
  it('starts on the first question', () => {
    expect(currentQuestion(initialState)?.id).toBe('visualization');
  });

  it('commits the default when pressing Next without choosing', () => {
    const s = run([{ type: 'next' }]);
    expect(s.answers.visualization).toBe('primary');
    expect(s.questionIndex).toBe(1);
  });

  it('skips 3D questions after choosing no 3D', () => {
    const s = run([{ type: 'answer', id: 'visualization', value: 'none' }]);
    expect(currentQuestions(s).map((q) => q.id)).not.toContain('sceneScale');
  });

  it('moves to the layout step after the last question with all answers filled', () => {
    const s = finishQuestions(initialState);
    expect(s.step).toBe('layout');
    expect(Object.keys(s.answers).length).toBe(currentQuestions(s).length);
  });

  it('goes back through questions and does not go below zero', () => {
    const s = run([...nextN(2), { type: 'back' }, { type: 'back' }, { type: 'back' }]);
    expect(s.questionIndex).toBe(0);
  });

  it('returns to the last question when going back from the layout step', () => {
    const atLayout = finishQuestions(initialState);
    const s = reducer(atLayout, { type: 'back' });
    expect(s.step).toBe('questions');
    expect(s.questionIndex).toBe(currentQuestions(s).length - 1);
  });

  it('prunes answers that became irrelevant', () => {
    const s = run([
      { type: 'answer', id: 'users', value: 'multi-user-live' },
      { type: 'answer', id: 'auth', value: 'sso' },
      { type: 'answer', id: 'roles', value: 'yes' },
      { type: 'answer', id: 'users', value: 'single-device' },
    ]);
    expect(s.answers.roles).toBeUndefined();
    expect(s.answers.auth).toBeUndefined();
  });

  it('clamps goToQuestion to the visible range', () => {
    expect(run([{ type: 'goToQuestion', index: 999 }]).questionIndex).toBe(currentQuestions(initialState).length - 1);
  });
});

describe('step navigation', () => {
  it('blocks later steps until questions are answered', () => {
    expect(canEnterStep(initialState, 'stack')).toBe(false);
    expect(run([{ type: 'goToStep', step: 'stack' }]).step).toBe('questions');
  });

  it('allows jumping between later steps once past the questions', () => {
    const s = finishQuestions(initialState);
    expect(reducer(s, { type: 'goToStep', step: 'generate' }).step).toBe('generate');
  });

  it('walks layout -> stack -> generate and stops at the end', () => {
    const s = run(nextN(4), finishQuestions(initialState));
    expect(s.step).toBe('generate');
  });
});

describe('layout and overrides', () => {
  it('uses the recommended layout until the user picks one', () => {
    const s = finishQuestions(initialState);
    expect(derive(s).layout).toBe(derive(s).recommendation.layout);
    expect(derive(reducer(s, { type: 'setLayout', layout: 'topbar-bottompanel' })).layout).toBe('topbar-bottompanel');
  });

  it('applies overrides on top of the recommendation and reports conflicts', () => {
    const s = run([{ type: 'override', category: 'realtime', value: 'websocket' }], finishQuestions(initialState));
    const d = derive(s);
    expect(d.selection.realtime).toBe('websocket');
    expect(d.conflicts.map((c) => c.category)).toContain('realtime');
  });

  it('resolves a conflict with a fix', () => {
    let s = run([{ type: 'override', category: 'realtime', value: 'websocket' }], finishQuestions(initialState));
    const fix = derive(s).conflicts[0]!.fixes[0]!;
    s = reducer(s, { type: 'applyFix', fix });
    expect(derive(s).conflicts).toEqual([]);
    expect(s.overrides).toEqual({ realtime: 'websocket', backend: 'node-fastify' });
  });

  it('drops overrides that equal the recommendation', () => {
    const s = run([
      { type: 'override', category: 'meshCompression', value: 'draco' },
      { type: 'override', category: 'meshCompression', value: 'meshopt' },
    ], finishQuestions(initialState));
    expect(s.overrides).toEqual({});
  });

  it('resets overrides', () => {
    const s = run([{ type: 'override', category: 'meshCompression', value: 'draco' }, { type: 'resetOverrides' }], finishQuestions(initialState));
    expect(s.overrides).toEqual({});
  });
});

describe('project fields', () => {
  it('stores name and folder', () => {
    const s = run([
      { type: 'setProjectName', value: 'truck-tracker' },
      { type: 'setParentDir', value: 'C:\\Projects' },
    ]);
    expect(s.projectName).toBe('truck-tracker');
    expect(s.parentDir).toBe('C:\\Projects');
  });
});
