import { describe, expect, it } from 'vitest';
import { GENERATOR_VERSION, buildProjectSpec, projectNameError, specErrors } from '../src/project';
import { recommend } from '../src/recommend';
import { withDefaults } from '../src/questions';

describe('projectNameError', () => {
  it.each(['truck-tracker', 'a', 'site-twin-2'])('accepts %s', (name) => {
    expect(projectNameError(name)).toBeNull();
  });
  it.each(['', 'Truck', '2fast', 'has space', 'trailing-', 'double--dash', 'con', 'x'.repeat(65), 'a/b', '..'])(
    'rejects %j',
    (name) => {
      expect(projectNameError(name)).not.toBeNull();
    },
  );
});

describe('buildProjectSpec / specErrors', () => {
  const answers = withDefaults({});
  const { selection, layout } = recommend(answers);

  it('builds a valid spec', () => {
    const spec = buildProjectSpec({ projectName: 'demo', layout, selection, answers, now: new Date('2026-01-01T00:00:00Z') });
    expect(spec.generatorVersion).toBe(GENERATOR_VERSION);
    expect(spec.createdAt).toBe('2026-01-01T00:00:00.000Z');
    expect(specErrors(spec)).toEqual([]);
  });

  it('rejects malformed specs with readable errors', () => {
    expect(specErrors(null)).toEqual(['Spec must be an object.']);
    const errors = specErrors({ projectName: 'Bad Name', layout: 'nope', answers: null, selection: {} });
    expect(errors.join('\n')).toMatch(/Project name/);
    expect(errors.join('\n')).toMatch(/Layout/);
    expect(errors.join('\n')).toMatch(/Answers/);
    expect(errors.join('\n')).toMatch(/incomplete/);
  });

  it('rejects specs whose stack has conflicts', () => {
    const spec = buildProjectSpec({ projectName: 'demo', layout, selection: { ...selection, realtime: 'websocket' }, answers });
    expect(specErrors(spec).join()).toMatch(/Real-time sync/);
  });
});
