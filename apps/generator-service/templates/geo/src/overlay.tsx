import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { Vector3 } from 'three';

/**
 * Renders normal HTML on top of the 3D canvas from inside the scene. (Like drei's <Html>, but safe with React
 * StrictMode: each mount gets a fresh root, and roots are released after React finishes rendering.)
 */
function useDomRoot(className: string) {
  const gl = useThree((s) => s.gl);
  const [host, setHost] = useState<{ el: HTMLDivElement; root: Root } | null>(null);
  useEffect(() => {
    const parent = gl.domElement.parentElement ?? document.body;
    const el = document.createElement('div');
    el.className = className;
    parent.appendChild(el);
    const root = createRoot(el);
    setHost({ el, root });
    return () => {
      setTimeout(() => {
        root.unmount();
        el.remove();
      }, 0);
    };
  }, [gl, className]);
  return host;
}

/** HTML covering the whole viewport (pointer events pass through except on elements that enable them). */
export function Overlay({ children }: { children: ReactNode }) {
  const host = useDomRoot('geo-overlay');
  useLayoutEffect(() => {
    host?.root.render(children);
  });
  return null;
}

const v = new Vector3();

/**
 * HTML pinned to a world position (hidden behind the camera). Pass `position`, or `follow` — a ref whose
 * `current` position you update every frame (for things that move).
 */
export function Label({
  position = null,
  follow,
  children,
  offsetY = 0,
}: {
  position?: [number, number, number] | null;
  follow?: { current: [number, number, number] | null };
  children: ReactNode;
  offsetY?: number;
}) {
  const host = useDomRoot('geo-label');
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const pos = useRef(position);
  pos.current = position;
  useLayoutEffect(() => {
    host?.root.render(children);
  });
  useFrame(() => {
    if (!host) return;
    const p = follow ? follow.current : pos.current;
    if (!p) {
      host.el.style.display = 'none';
      return;
    }
    v.set(p[0], p[1], p[2]).project(camera);
    const visible = v.z < 1 && Math.abs(v.x) < 1.2 && Math.abs(v.y) < 1.2;
    host.el.style.display = visible ? '' : 'none';
    host.el.style.transform = `translate(${((v.x + 1) / 2) * size.width}px, ${((1 - v.y) / 2) * size.height + offsetY}px) translate(-50%, -50%)`;
  });
  return null;
}

export interface MarkerItem {
  id: string;
  /** World position (use useGeo().toWorld3). */
  position: [number, number, number];
  node: ReactNode;
  /** Let clicks through to the map (default) or catch them (e.g. a clickable marker). */
  interactive?: boolean;
}

/**
 * Many HTML markers (symbols, badges) in one overlay, repositioned every frame. Cheaper than one <Label> each,
 * so hundreds of markers are fine.
 */
export function Markers({ items }: { items: MarkerItem[] }) {
  const host = useDomRoot('geo-markers');
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const latest = useRef(items);
  latest.current = items;
  const container = useRef<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    host?.root.render(
      <div ref={(el) => void (container.current = el)} className="geo-markers-inner">
        {items.map((m) => (
          <div key={m.id} data-mid={m.id} className={`geo-marker${m.interactive ? ' is-interactive' : ''}`}>
            {m.node}
          </div>
        ))}
      </div>,
    );
  });
  useFrame(() => {
    const el = container.current;
    if (!el) return;
    const byId = new Map(latest.current.map((m) => [m.id, m]));
    for (const child of Array.from(el.children) as HTMLElement[]) {
      const m = byId.get(child.dataset.mid ?? '');
      if (!m) continue;
      v.set(m.position[0], m.position[1], m.position[2]).project(camera);
      const visible = v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1;
      child.style.display = visible ? '' : 'none';
      if (visible) child.style.transform = `translate(${((v.x + 1) / 2) * size.width}px, ${((1 - v.y) / 2) * size.height}px) translate(-50%, -50%)`;
    }
  });
  return null;
}
