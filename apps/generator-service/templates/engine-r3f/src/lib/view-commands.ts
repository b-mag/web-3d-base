/**
 * Requests from the UI to the camera (reset view, focus the selection). The viewport subscribes;
 * UI code just calls the functions. Kept outside React so toolbars in any layout can use it.
 */
export type ViewRequest = { type: 'reset' } | { type: 'focus'; target: [number, number, number]; offset?: [number, number, number] };

const listeners = new Set<(r: ViewRequest) => void>();

export const viewCommands = {
  reset: () => emit({ type: 'reset' }),
  /** Looks at `target`; with `offset` the camera moves to target + offset, otherwise it keeps its current angle and distance. */
  focus: (target: [number, number, number], offset?: [number, number, number]) => emit({ type: 'focus', target, ...(offset ? { offset } : {}) }),
  subscribe(listener: (r: ViewRequest) => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};

function emit(r: ViewRequest) {
  for (const l of [...listeners]) l(r);
}

export const DEFAULT_CAMERA_POSITION: [number, number, number] = [11, 8, 13];
export const DEFAULT_CAMERA_TARGET: [number, number, number] = [0, 1, 0];
