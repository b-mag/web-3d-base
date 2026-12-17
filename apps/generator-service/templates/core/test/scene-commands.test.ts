import { describe, expect, it } from 'vitest';
import { applyCommand, CommandError } from '../src/commands';
import { createId, emptyScene, IDENTITY_TRANSFORM, parseScene, type SceneEntity } from '../src/scene';

const entity = (id = 'a', extra: Partial<SceneEntity> = {}): SceneEntity => ({
  id,
  name: 'Thing',
  kind: 'model',
  transform: structuredClone(IDENTITY_TRANSFORM),
  meta: {},
  ...extra,
});

describe('scene', () => {
  it('creates an empty scene with the FPS overlay on by default', () => {
    expect(emptyScene()).toEqual({ version: 1, entities: {}, settings: { showFps: true } });
  });

  it('creates unique ids with a prefix', () => {
    const ids = new Set(Array.from({ length: 500 }, () => createId('x')));
    expect(ids.size).toBe(500);
    expect([...ids][0]).toMatch(/^x_/);
  });

  it('parses a valid document and drops invalid entities', () => {
    const doc = parseScene({
      version: 1,
      settings: { showFps: false },
      entities: {
        a: entity('a', { asset: '/models/a.glb', meta: { color: 'red' } }),
        b: { ...entity('b'), transform: { position: [0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] } },
        c: { ...entity('wrong-key') },
        d: { ...entity('d'), transform: { position: [Number.NaN, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] } },
      },
    });
    expect(doc?.settings.showFps).toBe(false);
    expect(Object.keys(doc!.entities)).toEqual(['a']);
    expect(doc!.entities.a!.meta).toEqual({ color: 'red' });
  });

  it.each([null, 'x', 42, { version: 2, entities: {} }, {}])('rejects %j', (input) => {
    expect(parseScene(input)).toBeNull();
  });
});

describe('applyCommand', () => {
  const base = applyCommand(emptyScene(), { type: 'entity/add', entity: entity() });

  it('adds without mutating the input', () => {
    const empty = emptyScene();
    const next = applyCommand(empty, { type: 'entity/add', entity: entity() });
    expect(Object.keys(empty.entities)).toHaveLength(0);
    expect(next.entities.a?.name).toBe('Thing');
  });

  it('refuses duplicate ids and invalid transforms', () => {
    expect(() => applyCommand(base, { type: 'entity/add', entity: entity() })).toThrow(CommandError);
    const bad = entity('z', { transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1] as never } });
    expect(() => applyCommand(base, { type: 'entity/add', entity: bad })).toThrow(CommandError);
  });

  it('removes, renames and transforms', () => {
    expect(applyCommand(base, { type: 'entity/remove', id: 'a' }).entities).toEqual({});
    expect(applyCommand(base, { type: 'entity/rename', id: 'a', name: '  Truck 7 ' }).entities.a?.name).toBe('Truck 7');
    const moved = applyCommand(base, { type: 'entity/transform', id: 'a', transform: { position: [1, 2, 3] } });
    expect(moved.entities.a?.transform).toEqual({ position: [1, 2, 3], rotation: [0, 0, 0], scale: [1, 1, 1] });
  });

  it('rejects empty names, unknown ids and non-finite transforms', () => {
    expect(() => applyCommand(base, { type: 'entity/rename', id: 'a', name: '  ' })).toThrow(CommandError);
    expect(() => applyCommand(base, { type: 'entity/remove', id: 'nope' })).toThrow(CommandError);
    expect(() =>
      applyCommand(base, { type: 'entity/transform', id: 'a', transform: { position: [Infinity, 0, 0] } }),
    ).toThrow(CommandError);
  });

  it('merges meta and settings', () => {
    const withMeta = applyCommand(base, { type: 'entity/meta', id: 'a', meta: { speed: 3 } });
    expect(applyCommand(withMeta, { type: 'entity/meta', id: 'a', meta: { load: 1 } }).entities.a?.meta).toEqual({ speed: 3, load: 1 });
    expect(applyCommand(base, { type: 'settings/update', settings: { showFps: false } }).settings.showFps).toBe(false);
  });

  it('replaces the whole scene', () => {
    expect(applyCommand(base, { type: 'scene/replace', scene: emptyScene() })).toEqual(emptyScene());
  });
});
