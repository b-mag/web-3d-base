import { curveDrop, useCurvature, type Curvature } from '@app/engine-r3f';
import { useThree, type ThreeEvent } from '@react-three/fiber';
import { useCallback, useEffect } from 'react';
import { Vector3, type Camera, type Ray } from 'three';
import type { RtsSession } from '../net/session';
import { cellAt } from '../sim/world';
import type { Heightfield } from './heightfield';

const v = new Vector3();

/** Where a camera ray meets the curved planet surface (ray marching, then bisection). */
export function pickGround(ray: Ray, hf: Heightfield, curvature: Curvature | null): [number, number] | null {
  const surface = (x: number, z: number) => hf.at(x, z) + (curvature ? curveDrop(x, z, curvature) : 0);
  let prevT = 0;
  for (let t = 1; t < 600; t += t < 100 ? 1 : 3) {
    ray.at(t, v);
    if (v.y <= surface(v.x, v.z)) {
      let lo = prevT;
      let hi = t;
      for (let k = 0; k < 18; k++) {
        const mid = (lo + hi) / 2;
        ray.at(mid, v);
        if (v.y <= surface(v.x, v.z)) hi = mid;
        else lo = mid;
      }
      ray.at(hi, v);
      return [v.x, v.z];
    }
    prevT = t;
  }
  return null;
}

/** Screen position (CSS px within the canvas) of a world point drawn on the curved surface. */
function toScreen(x: number, y: number, z: number, camera: Camera, w: number, h: number, curvature: Curvature | null): [number, number, boolean] {
  v.set(x, y + (curvature ? curveDrop(x, z, curvature) : 0), z).project(camera);
  return [((v.x + 1) / 2) * w, ((1 - v.y) / 2) * h, v.z < 1];
}

/**
 * Dune 2-style controls:
 *  - click your unit to select it (Shift+click adds), Shift+drag to box-select, H selects all harvesters
 *  - with units selected: click silicon to harvest, ground to move, your refinery to return,
 *    an enemy unit or refinery to send saboteurs at it
 *  - right-click or Esc clears the selection
 */
export function useRtsClick(session: RtsSession, hf: Heightfield) {
  const curvature = useCurvature();
  return useCallback(
    (e: ThreeEvent<MouseEvent>) => {
      e.stopPropagation();
      const snap = session.curr;
      const mine = session.myFaction();
      if (!snap) return;
      const rect = (e.nativeEvent.target as HTMLElement).getBoundingClientRect();
      const sx = e.nativeEvent.clientX - rect.left;
      const sy = e.nativeEvent.clientY - rect.top;
      const units = session.unitsAt(performance.now());

      // Nearest unit on screen.
      let hit: (typeof units)[number] | null = null;
      let best = 30;
      for (const u of units) {
        const [px, py, front] = toScreen(u.x, hf.at(u.x, u.z) + 1, u.z, e.camera, rect.width, rect.height, curvature);
        const d = Math.hypot(px - sx, py - sy);
        if (front && d < best) {
          best = d;
          hit = u;
        }
      }
      let building: (typeof snap.b)[number] | null = null;
      if (!hit) {
        for (const b of snap.b) {
          const [px, py, front] = toScreen(b.x, hf.at(b.x, b.z) + 3, b.z, e.camera, rect.width, rect.height, curvature);
          if (front && Math.hypot(px - sx, py - sy) < 60) building = b;
        }
      }

      if (hit && mine && hit.faction === mine.id) {
        const next = new Set(e.nativeEvent.shiftKey ? session.selection : []);
        if (e.nativeEvent.shiftKey && next.has(hit.id)) next.delete(hit.id);
        else next.add(hit.id);
        session.setSelection(next);
        return;
      }
      if (!mine || session.selection.size === 0) return;
      const selected = units.filter((u) => session.selection.has(u.id));
      const harvesters = selected.filter((u) => u.kind === 'harvester').map((u) => u.id);
      const saboteurs = selected.filter((u) => u.kind === 'saboteur').map((u) => u.id);

      const enemy = (hit && hit.faction !== mine.id ? hit.id : null) ?? (building && building.faction !== mine.id ? building.id : null);
      if (enemy !== null) {
        if (saboteurs.length) {
          session.issue({ type: 'sabotage', units: saboteurs, target: enemy });
          const t = hit ?? building!;
          session.ping(t.x, t.z, '#ff3b2a');
        } else {
          session.notice('Select a saboteur to sabotage enemy equipment.');
        }
        return;
      }
      if (building && building.faction === mine.id && harvesters.length) {
        session.issue({ type: 'return', units: harvesters });
        session.ping(building.x, building.z, '#6fe8ff');
        return;
      }
      const ground = pickGround(e.ray, hf, curvature);
      if (!ground) return;
      const [gx, gz] = ground;
      const cell = cellAt(gx, gz);
      const onSilicon = cell >= 0 && session.silicon[cell]! > 8;
      if (onSilicon && harvesters.length) {
        session.issue({ type: 'harvest', units: harvesters, x: gx, z: gz });
        if (saboteurs.length) session.issue({ type: 'move', units: saboteurs, x: gx, z: gz });
        session.ping(gx, gz, '#9ff3ff');
      } else {
        session.issue({ type: 'move', units: [...harvesters, ...saboteurs], x: gx, z: gz });
        session.ping(gx, gz, mine.color);
      }
    },
    [session, hf, curvature],
  );
}

/** Shift+drag box selection, right-click / Esc to clear, H for all harvesters. */
export function SelectionBox({ session, hf }: { session: RtsSession; hf: Heightfield }) {
  const gl = useThree((s) => s.gl);
  const camera = useThree((s) => s.camera);
  const controls = useThree((s) => s.controls) as { enabled: boolean } | null;
  const curvature = useCurvature();

  useEffect(() => {
    const canvas = gl.domElement;
    const host = canvas.parentElement!;
    const box = document.createElement('div');
    box.className = 'rts-box';
    host.appendChild(box);
    let start: [number, number] | null = null;

    const local = (e: PointerEvent): [number, number] => {
      const r = canvas.getBoundingClientRect();
      return [e.clientX - r.left, e.clientY - r.top];
    };
    const down = (e: PointerEvent) => {
      if (!e.shiftKey || e.button !== 0) return;
      start = local(e);
      if (controls) controls.enabled = false; // runs before the camera controls (capture phase)
      box.style.display = 'block';
    };
    const move = (e: PointerEvent) => {
      if (!start) return;
      const [x, y] = local(e);
      Object.assign(box.style, { left: `${Math.min(x, start[0])}px`, top: `${Math.min(y, start[1])}px`, width: `${Math.abs(x - start[0])}px`, height: `${Math.abs(y - start[1])}px` });
    };
    const up = (e: PointerEvent) => {
      if (!start) return;
      const [x, y] = local(e);
      const [x0, x1] = [Math.min(x, start[0]), Math.max(x, start[0])];
      const [y0, y1] = [Math.min(y, start[1]), Math.max(y, start[1])];
      start = null;
      box.style.display = 'none';
      if (controls) controls.enabled = true;
      if (x1 - x0 < 4 && y1 - y0 < 4) return;
      const mine = session.myFaction();
      if (!mine) return;
      const r = canvas.getBoundingClientRect();
      const picked: number[] = [];
      for (const u of session.unitsAt(performance.now())) {
        if (u.faction !== mine.id) continue;
        const [px, py, front] = toScreen(u.x, hf.at(u.x, u.z) + 0.8, u.z, camera, r.width, r.height, curvature);
        if (front && px >= x0 && px <= x1 && py >= y0 && py <= y1) picked.push(u.id);
      }
      session.setSelection(picked);
    };
    const context = (e: MouseEvent) => {
      if (session.selection.size === 0) return;
      e.preventDefault();
      session.setSelection([]);
    };
    const key = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      if (e.key === 'Escape') session.setSelection([]);
      if (e.key.toLowerCase() === 'h') session.selectAll('harvester');
    };
    host.addEventListener('pointerdown', down, true);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    canvas.addEventListener('contextmenu', context);
    window.addEventListener('keydown', key);
    return () => {
      host.removeEventListener('pointerdown', down, true);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      canvas.removeEventListener('contextmenu', context);
      window.removeEventListener('keydown', key);
      box.remove();
    };
  }, [gl, camera, controls, session, hf, curvature]);
  return null;
}
