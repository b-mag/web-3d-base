export interface FrameSample {
  /** Frames per second over the last window. */
  fps: number;
  /** Average frame time in milliseconds. */
  avgMs: number;
  /** Slowest frame in the window, in milliseconds (spikes show up here before they show in FPS). */
  worstMs: number;
}

/**
 * Turns per-frame timestamps into a sample every `windowMs`. Pure logic, so it is unit-tested
 * without WebGL; the viewport calls `tick(performance.now())` once per rendered frame.
 */
export class FrameSampler {
  private windowStart: number | null = null;
  private last: number | null = null;
  private frames = 0;
  private worst = 0;

  constructor(private readonly windowMs = 500) {}

  tick(now: number): FrameSample | null {
    if (this.windowStart === null || this.last === null) {
      this.windowStart = now;
      this.last = now;
      return null;
    }
    const delta = now - this.last;
    this.last = now;
    this.frames++;
    if (delta > this.worst) this.worst = delta;

    const elapsed = now - this.windowStart;
    if (elapsed < this.windowMs) return null;
    const sample: FrameSample = {
      fps: Math.round((this.frames * 1000) / elapsed),
      avgMs: Math.round((elapsed / this.frames) * 10) / 10,
      worstMs: Math.round(this.worst * 10) / 10,
    };
    this.windowStart = now;
    this.frames = 0;
    this.worst = 0;
    return sample;
  }

  reset(): void {
    this.windowStart = null;
    this.last = null;
    this.frames = 0;
    this.worst = 0;
  }
}

/** Tiny external store so the HTML overlay can read samples produced inside the canvas. */
export function createFrameStatsStore() {
  let current: FrameSample | null = null;
  const listeners = new Set<() => void>();
  return {
    get: () => current,
    publish(sample: FrameSample) {
      current = sample;
      for (const l of [...listeners]) l();
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export type FrameStatsStore = ReturnType<typeof createFrameStatsStore>;

/** Shared instance used by the viewport and the FPS overlay. */
export const frameStats = createFrameStatsStore();
