import { describe, expect, it, vi } from 'vitest';
import { DECODER_PATH, gltfLoaderArgs, toDegrees, toRadians } from '../src/lib/config';
import { createFrameStatsStore, FrameSampler } from '../src/lib/frame-stats';
import { viewCommands } from '../src/lib/view-commands';
import { DECODER_URL } from '../vite-plugin';
import { shortestAngle } from '../src/lib/math';
import { MeshStandardMaterial } from 'three';
import { createCurvature, curveDrop, curveMaterial } from '../src/lib/curvature';

describe('FrameSampler', () => {
  it('reports nothing until a full window has passed', () => {
    const s = new FrameSampler(500);
    expect(s.tick(0)).toBeNull();
    expect(s.tick(16)).toBeNull();
  });

  it('computes fps, average and worst frame time for a steady 60 Hz stream', () => {
    const s = new FrameSampler(500);
    let sample = null;
    for (let i = 0; i <= 31 && !sample; i++) sample = s.tick(i * (1000 / 60));
    expect(sample?.fps).toBe(60);
    expect(sample?.avgMs).toBeCloseTo(16.7, 1);
    expect(sample?.worstMs).toBeCloseTo(16.7, 1);
  });

  it('captures a single long frame as the worst frame', () => {
    const s = new FrameSampler(500);
    const times = [0, 16, 32, 132, 148, 164, 180, 196, 212, 228, 244, 260, 276, 292, 308, 324, 340, 356, 372, 388, 404, 420, 436, 452, 468, 484, 500];
    let sample = null;
    for (const t of times) sample = s.tick(t) ?? sample;
    expect(sample?.worstMs).toBe(100);
    expect(sample?.fps).toBe(52);
  });

  it('starts a new window after each sample and can be reset', () => {
    const s = new FrameSampler(100);
    s.tick(0);
    expect(s.tick(100)).not.toBeNull();
    expect(s.tick(150)).toBeNull();
    s.reset();
    expect(s.tick(1000)).toBeNull();
  });
});

describe('frame stats store', () => {
  it('publishes samples to subscribers', () => {
    const store = createFrameStatsStore();
    const fn = vi.fn();
    const off = store.subscribe(fn);
    store.publish({ fps: 60, avgMs: 16.7, worstMs: 20 });
    expect(store.get()?.fps).toBe(60);
    off();
    store.publish({ fps: 30, avgMs: 33, worstMs: 40 });
    expect(fn).toHaveBeenCalledTimes(1);
  });
});

describe('config helpers', () => {
  it('always enables both decoders so any compressed model loads', () => {
    for (const c of ['meshopt', 'draco', 'none'] as const) expect(gltfLoaderArgs(c)).toEqual({ draco: DECODER_PATH, meshopt: true });
  });

  it('serves the decoder from the same path the loader uses', () => {
    expect(DECODER_URL).toBe(DECODER_PATH);
  });

  it('converts degrees and radians', () => {
    expect(toDegrees(Math.PI)).toBe(180);
    expect(toRadians(90)).toBeCloseTo(Math.PI / 2);
    expect(toDegrees(toRadians(33.33))).toBe(33.33);
  });
});

describe('viewCommands', () => {
  it('delivers reset and focus requests to subscribers', () => {
    const fn = vi.fn();
    const off = viewCommands.subscribe(fn);
    viewCommands.reset();
    viewCommands.focus([1, 2, 3]);
    off();
    viewCommands.reset();
    expect(fn.mock.calls).toEqual([[{ type: 'reset' }], [{ type: 'focus', target: [1, 2, 3] }]]);
  });
});

describe('shortestAngle', () => {
  it('turns the short way round', () => {
    expect(shortestAngle(0, Math.PI / 2)).toBeCloseTo(Math.PI / 2);
    expect(shortestAngle(0.1, Math.PI * 2 - 0.1)).toBeCloseTo(-0.2);
    expect(shortestAngle(Math.PI * 2 - 0.1, 0.1)).toBeCloseTo(0.2);
  });
});

describe('curvature', () => {
  it('drops points by k times the squared distance from the focus point', () => {
    const c = createCurvature(0.01);
    expect(curveDrop(0, 0, c)).toBeCloseTo(0);
    expect(curveDrop(10, 0, c)).toBeCloseTo(-1);
    c.uniforms.uCurveCenter.value.set(10, 0);
    expect(curveDrop(10, 0, c)).toBeCloseTo(0);
    expect(curveDrop(0, 0, c)).toBeCloseTo(-1);
  });

  it('patches a material once, keeps its own onBeforeCompile and injects the curve', () => {
    const c = createCurvature(0.002);
    const m = new MeshStandardMaterial();
    const own = vi.fn();
    m.onBeforeCompile = own;
    curveMaterial(m, c);
    curveMaterial(m, c);
    const shader = { uniforms: {}, vertexShader: '#include <project_vertex>\n#include <worldpos_vertex>', fragmentShader: '' } as never;
    m.onBeforeCompile(shader, undefined as never);
    expect(own).toHaveBeenCalledTimes(1);
    const s = shader as unknown as { vertexShader: string; uniforms: Record<string, unknown> };
    expect(s.vertexShader).toContain('curveDrop( curvedWorld.xz )');
    expect(s.vertexShader).toContain('worldPosition.y += curveDrop');
    expect(s.uniforms.uCurvature).toBe(c.uniforms.uCurvature);
    expect(m.customProgramCacheKey()).toContain('curved');
  });
});

describe('viewCommands.focus with an offset', () => {
  it('passes the offset through', () => {
    const fn = vi.fn();
    const off = viewCommands.subscribe(fn);
    viewCommands.focus([1, 0, 2], [0, 30, 25]);
    off();
    expect(fn).toHaveBeenCalledWith({ type: 'focus', target: [1, 0, 2], offset: [0, 30, 25] });
  });
});
