import { describe, expect, it } from 'vitest';
import { applyCommand, collectRuntimes, createLogChannel, emptyScene, matchRoute, publishState, ScenarioRegistry, type SceneDocument } from '../src';

describe('scenario runtimes (core helpers)', () => {
  it('matches route paths with parameters', () => {
    expect(matchRoute('incidents/:id', 'incidents/42?x=1')).toEqual({ id: '42' });
    expect(matchRoute('vehicles', '/vehicles/')).toEqual({});
    expect(matchRoute('incidents/:id', 'incidents')).toBeNull();
    expect(matchRoute('a/b', 'a/c')).toBeNull();
    expect(matchRoute('files/:name', 'files/a%20b')).toEqual({ name: 'a b' });
  });

  it('publishes hidden state entities (add first, replace after) and batches log lines', async () => {
    let scene: SceneDocument = emptyScene();
    const access = { get: () => scene, apply: (c: Parameters<typeof applyCommand>[1]) => ((scene = applyCommand(scene, c)), null) };
    publishState(access, 's', { v: 1 });
    publishState(access, 's', { v: 2 });
    expect(scene.entities.s?.meta).toEqual({ hidden: true, v: 2 });
    const channel = createLogChannel('demo', access, 2);
    channel.log('one');
    channel.log('two');
    channel.log('three', 'warn');
    await new Promise((r) => setTimeout(r, 350));
    expect(scene.entities['log:demo']?.meta.lines).toEqual([
      { n: 2, text: 'two', level: 'info' },
      { n: 3, text: 'three', level: 'warn' },
    ]);
    // A restarted channel continues the numbering.
    expect((createLogChannel('demo', access), scene.entities['log:demo']?.meta.lines as unknown[]).length).toBe(2);
  });

  it('collects runtimes from modules (default or named export)', () => {
    expect(collectRuntimes({ a: { default: { id: 'a' } }, b: { runtime: { id: 'b' } }, c: { other: 1 } }).map((r) => r.id)).toEqual(['a', 'b']);
  });

  it('runs add-on scenarios always and only the chosen scene-owning one', () => {
    const r = new ScenarioRegistry();
    r.register({ id: 'addon', name: 'Add-on' });
    r.register({ id: 'big', name: 'Big', ownsScene: true });
    r.register({ id: 'other', name: 'Other', ownsScene: true });
    expect(r.choices().map((s) => s.id)).toEqual(['big', 'other']);
    expect(r.active(null).list().map((s) => s.id)).toEqual(['addon']);
    expect(r.active('big').list().map((s) => s.id)).toEqual(['addon', 'big']);
  });
});
