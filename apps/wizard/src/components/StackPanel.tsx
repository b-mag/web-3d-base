import { CATALOG, getOption, type CategoryId, type StackSelection } from '@web3d/stack-rules';
import { useEffect, useRef, useState } from 'react';

/**
 * The live bill of materials. Rows that changed since the last render are marked briefly so the
 * user sees exactly what their last answer changed.
 */
export function StackPanel({ selection }: { selection: StackSelection }) {
  const previous = useRef<StackSelection>(selection);
  const [changed, setChanged] = useState<Set<CategoryId>>(new Set());

  useEffect(() => {
    const diff = new Set<CategoryId>();
    for (const c of CATALOG) if (previous.current[c.id] !== selection[c.id]) diff.add(c.id);
    previous.current = selection;
    if (diff.size === 0) return;
    setChanged(diff);
    const t = setTimeout(() => setChanged(new Set()), 1400);
    return () => clearTimeout(t);
  }, [selection]);

  const included = CATALOG.filter((c) => getOption(c.id, selection[c.id])?.isNone !== true);
  const excluded = CATALOG.length - included.length;

  return (
    <aside className="bom" aria-label="Stack so far">
      <h2 className="bom-title">Your stack</h2>
      <p className="bom-sub">Updates as you answer.</p>
      <dl className="bom-list">
        {included.map((c) => (
          <div key={c.id} className={`bom-row${changed.has(c.id) ? ' is-changed' : ''}`} data-category={c.id}>
            <dt>{c.label}</dt>
            <dd>{getOption(c.id, selection[c.id])?.label}</dd>
          </div>
        ))}
      </dl>
      {excluded > 0 && <p className="bom-foot">{excluded} components not needed</p>}
    </aside>
  );
}
