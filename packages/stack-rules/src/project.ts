import { isLayoutId } from './layouts';
import { answerErrors } from './questions';
import type { AnswerMap, LayoutId, ProjectSpec, StackSelection } from './types';
import { findConflicts, isCompleteSelection } from './validate';

export const GENERATOR_VERSION = '0.1.0';

const RESERVED = new Set(['node_modules', 'favicon.ico', 'con', 'prn', 'aux', 'nul']);

/** Project names become npm package names and folder names, so keep them portable. */
export function projectNameError(name: string): string | null {
  if (!name) return 'Enter a project name.';
  if (name.length > 64) return 'Use 64 characters or fewer.';
  if (!/^[a-z][a-z0-9-]*$/.test(name)) return 'Use lowercase letters, digits and dashes, starting with a letter.';
  if (name.endsWith('-') || name.includes('--')) return 'Dashes must separate words.';
  if (RESERVED.has(name)) return `"${name}" is a reserved name.`;
  return null;
}

export function buildProjectSpec(input: {
  projectName: string;
  layout: LayoutId;
  selection: StackSelection;
  answers: AnswerMap;
  now?: Date;
}): ProjectSpec {
  return {
    generatorVersion: GENERATOR_VERSION,
    projectName: input.projectName,
    layout: input.layout,
    selection: input.selection,
    answers: input.answers,
    createdAt: (input.now ?? new Date()).toISOString(),
  };
}

/** Full validation of a spec arriving from outside (e.g. the HTTP API). */
export function specErrors(spec: unknown): string[] {
  if (typeof spec !== 'object' || spec === null) return ['Spec must be an object.'];
  const s = spec as Partial<ProjectSpec>;
  const errors: string[] = [];
  const nameError = projectNameError(typeof s.projectName === 'string' ? s.projectName : '');
  if (nameError) errors.push(`Project name: ${nameError}`);
  if (!isLayoutId(s.layout)) errors.push('Layout is missing or unknown.');
  if (typeof s.answers !== 'object' || s.answers === null) errors.push('Answers are missing.');
  else errors.push(...answerErrors(s.answers));
  if (!isCompleteSelection(s.selection)) errors.push('Stack selection is incomplete.');
  else errors.push(...findConflicts(s.selection).map((c) => c.message));
  return errors;
}
