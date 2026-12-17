import {
  findConflicts,
  pruneAnswers,
  recommend,
  visibleQuestions,
  withDefaults,
  type AnswerMap,
  type CategoryId,
  type Conflict,
  type ConflictFix,
  type LayoutId,
  type Question,
  type QuestionId,
  type Recommendation,
  type StackSelection,
} from '@web3d/stack-rules';

export const STEPS = ['questions', 'layout', 'stack', 'generate'] as const;
export type Step = (typeof STEPS)[number];

export const STEP_LABELS: Record<Step, string> = {
  questions: 'Requirements',
  layout: 'Screen layout',
  stack: 'Stack',
  generate: 'Generate',
};

export interface WizardState {
  step: Step;
  questionIndex: number;
  answers: AnswerMap;
  /** Null = use the recommended layout. */
  layout: LayoutId | null;
  /** Components the user changed away from the recommendation. */
  overrides: Partial<StackSelection>;
  projectName: string;
  parentDir: string;
}

export const initialState: WizardState = {
  step: 'questions',
  questionIndex: 0,
  answers: {},
  layout: null,
  overrides: {},
  projectName: '',
  parentDir: '',
};

export type Action =
  | { type: 'answer'; id: QuestionId; value: string }
  | { type: 'next' }
  | { type: 'back' }
  | { type: 'goToQuestion'; index: number }
  | { type: 'goToStep'; step: Step }
  | { type: 'setLayout'; layout: LayoutId }
  | { type: 'override'; category: CategoryId; value: string }
  | { type: 'applyFix'; fix: ConflictFix }
  | { type: 'resetOverrides' }
  | { type: 'setProjectName'; value: string }
  | { type: 'setParentDir'; value: string };

/** Questions to show given the answers so far (unanswered questions shown with their default). */
export function currentQuestions(state: WizardState): Question[] {
  return visibleQuestions(withDefaults(state.answers));
}

export function currentQuestion(state: WizardState): Question | undefined {
  return currentQuestions(state)[state.questionIndex];
}

export function valueFor(state: WizardState, q: Question): string {
  return state.answers[q.id] ?? q.defaultValue;
}

export function reducer(state: WizardState, action: Action): WizardState {
  switch (action.type) {
    case 'answer':
      return { ...state, answers: pruneAnswers({ ...state.answers, [action.id]: action.value }) };

    case 'next': {
      if (state.step === 'questions') {
        const q = currentQuestion(state);
        // Commit the shown value (default if the user did not change it).
        const answers = q ? pruneAnswers({ ...state.answers, [q.id]: valueFor(state, q) }) : state.answers;
        const next = { ...state, answers };
        const total = currentQuestions(next).length;
        if (state.questionIndex + 1 < total) return { ...next, questionIndex: state.questionIndex + 1 };
        return { ...next, answers: withDefaults(answers), step: 'layout' };
      }
      const i = STEPS.indexOf(state.step);
      return i < STEPS.length - 1 ? { ...state, step: STEPS[i + 1]! } : state;
    }

    case 'back': {
      if (state.step === 'questions') return { ...state, questionIndex: Math.max(0, state.questionIndex - 1) };
      const i = STEPS.indexOf(state.step);
      if (STEPS[i - 1] === 'questions') {
        return { ...state, step: 'questions', questionIndex: currentQuestions(state).length - 1 };
      }
      return { ...state, step: STEPS[i - 1]! };
    }

    case 'goToQuestion':
      return { ...state, step: 'questions', questionIndex: Math.max(0, Math.min(action.index, currentQuestions(state).length - 1)) };

    case 'goToStep':
      if (!canEnterStep(state, action.step)) return state;
      return { ...state, step: action.step, answers: action.step === 'questions' ? state.answers : withDefaults(state.answers) };

    case 'setLayout':
      return { ...state, layout: action.layout };

    case 'override': {
      const overrides = { ...state.overrides, [action.category]: action.value };
      return { ...state, overrides: dropRedundant(state, overrides) };
    }

    case 'applyFix':
      return { ...state, overrides: dropRedundant(state, { ...state.overrides, ...action.fix.changes }) };

    case 'resetOverrides':
      return { ...state, overrides: {} };

    case 'setProjectName':
      return { ...state, projectName: action.value };

    case 'setParentDir':
      return { ...state, parentDir: action.value };
  }
}

/** Overrides equal to the recommendation are not overrides. */
function dropRedundant(state: WizardState, overrides: Partial<StackSelection>): Partial<StackSelection> {
  const rec = recommend(state.answers).selection;
  const result: Partial<StackSelection> = {};
  for (const [k, v] of Object.entries(overrides) as [CategoryId, string][]) {
    if (rec[k] !== v) result[k] = v;
  }
  return result;
}

/** Later steps open only once every question has been answered at least once. */
export function canEnterStep(state: WizardState, step: Step): boolean {
  if (step === 'questions') return true;
  const answered = withDefaults(state.answers);
  return state.step !== 'questions' || Object.keys(state.answers).length >= visibleQuestions(answered).length;
}

export interface Derived {
  recommendation: Recommendation;
  selection: StackSelection;
  conflicts: Conflict[];
  layout: LayoutId;
}

export function derive(state: WizardState): Derived {
  const recommendation = recommend(state.answers);
  const selection = { ...recommendation.selection, ...state.overrides } as StackSelection;
  return {
    recommendation,
    selection,
    conflicts: findConflicts(selection),
    layout: state.layout ?? recommendation.layout,
  };
}
