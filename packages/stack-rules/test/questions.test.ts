import { describe, expect, it } from 'vitest';
import {
  QUESTIONS,
  answerErrors,
  needsBackend,
  pruneAnswers,
  visibleQuestions,
  withDefaults,
} from '../src/questions';
import { QUESTION_IDS } from '../src/types';

describe('question definitions', () => {
  it('defines every question id exactly once', () => {
    expect(QUESTIONS.map((q) => q.id).sort()).toEqual([...QUESTION_IDS].sort());
  });

  it('gives every question a selectable default', () => {
    for (const q of QUESTIONS) {
      const def = q.options.find((o) => o.value === q.defaultValue);
      expect(def, q.id).toBeDefined();
      expect(def?.available, q.id).not.toBe(false);
    }
  });

  it('never uses the word "game" in user-facing text', () => {
    const text = JSON.stringify(QUESTIONS).toLowerCase();
    expect(text).not.toMatch(/\bgam(e|es|ing)\b/);
    expect(text).not.toContain('multiplayer');
  });
});

describe('visibleQuestions', () => {
  it('hides 3D questions when no 3D is needed', () => {
    const ids = visibleQuestions({ visualization: 'none' }).map((q) => q.id);
    expect(ids).not.toContain('sceneScale');
    expect(ids).not.toContain('modelUploads');
    expect(ids).not.toContain('targetDevices');
    expect(ids).not.toContain('scenario');
  });

  it('asks where data lives only for single-device users', () => {
    expect(visibleQuestions({ users: 'single-device' }).map((q) => q.id)).toContain('persistence');
    expect(visibleQuestions({ users: 'multi-user-live' }).map((q) => q.id)).not.toContain('persistence');
  });

  it('asks about sign-in only when a backend is needed', () => {
    const noBackend = { visualization: 'primary', users: 'single-device', persistence: 'browser', externalData: 'none', modelUploads: 'no' };
    expect(visibleQuestions(noBackend).map((q) => q.id)).not.toContain('auth');
    expect(visibleQuestions({ ...noBackend, externalData: 'poll' }).map((q) => q.id)).toContain('auth');
  });

  it('asks about roles only after choosing single sign-on', () => {
    const base = { users: 'multi-user-live' };
    expect(visibleQuestions({ ...base, auth: 'none' }).map((q) => q.id)).not.toContain('roles');
    expect(visibleQuestions({ ...base, auth: 'sso' }).map((q) => q.id)).toContain('roles');
  });
});

describe('needsBackend', () => {
  it.each([
    [{ users: 'single-device', persistence: 'browser', externalData: 'none' }, false],
    [{ users: 'single-device', persistence: 'server' }, true],
    [{ users: 'multi-user-separate' }, true],
    [{ users: 'multi-user-live' }, true],
    [{ users: 'single-device', externalData: 'stream' }, true],
    [{ users: 'single-device', visualization: 'primary', modelUploads: 'yes' }, true],
    [{ users: 'single-device', visualization: 'none', modelUploads: 'yes' }, false],
  ] as const)('%o -> %s', (answers, expected) => {
    expect(needsBackend(answers)).toBe(expected);
  });
});

describe('pruneAnswers / withDefaults', () => {
  it('drops answers to questions that became hidden, including chains', () => {
    const pruned = pruneAnswers({ users: 'single-device', persistence: 'browser', auth: 'sso', roles: 'yes' });
    expect(pruned).toEqual({ users: 'single-device', persistence: 'browser' });
  });

  it('fills every visible question with defaults', () => {
    const filled = withDefaults({});
    for (const q of visibleQuestions(filled)) expect(filled[q.id], q.id).toBeDefined();
  });

  it('keeps explicit answers over defaults', () => {
    expect(withDefaults({ users: 'multi-user-live' }).users).toBe('multi-user-live');
  });
});

describe('answerErrors', () => {
  it('accepts valid answers', () => {
    expect(answerErrors(withDefaults({}))).toEqual([]);
  });
  it('rejects unknown questions, unknown options and unavailable options', () => {
    expect(answerErrors({ nope: 'x' } as never)).toHaveLength(1);
    expect(answerErrors({ users: 'everyone' })).toHaveLength(1);
    expect(answerErrors({ auth: 'local' })[0]).toMatch(/not available/);
  });
});

describe('short titles', () => {
  it('gives every question a short rail label', () => {
    for (const q of QUESTIONS) expect(q.shortTitle.length, q.id).toBeGreaterThan(0);
  });
});
