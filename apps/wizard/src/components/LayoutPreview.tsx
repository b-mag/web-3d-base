import type { LayoutId } from '@web3d/stack-rules';

/** Schematic drawing of each shell layout; the viewport is the hatched region. */
export function LayoutPreview({ id }: { id: LayoutId }) {
  return (
    <svg className="layout-svg" viewBox="0 0 160 100" role="img" aria-label={`${id} schematic`}>
      <defs>
        <pattern id={`hatch-${id}`} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1="0" y1="0" x2="0" y2="6" className="hatch" />
        </pattern>
      </defs>
      <rect x="1" y="1" width="158" height="98" className="frame" />
      {id === 'immersive-hud' && (
        <>
          <rect x="1" y="1" width="158" height="98" fill={`url(#hatch-${id})`} />
          <rect x="8" y="8" width="70" height="10" className="panel" />
          <rect x="120" y="8" width="32" height="10" className="panel" />
          <rect x="40" y="82" width="80" height="10" className="panel" />
          <rect x="8" y="66" width="30" height="26" className="panel" />
        </>
      )}
      {id === 'sidebar-inspector' && (
        <>
          <rect x="1" y="1" width="34" height="98" className="panel" />
          <rect x="35" y="1" width="88" height="98" fill={`url(#hatch-${id})`} />
          <rect x="123" y="1" width="36" height="98" className="panel" />
          {[12, 22, 32, 42].map((y) => (
            <line key={y} x1="7" x2="29" y1={y} y2={y} className="text-line" />
          ))}
          {[12, 20, 28].map((y) => (
            <line key={y} x1="129" x2="153" y1={y} y2={y} className="text-line" />
          ))}
        </>
      )}
      {id === 'topbar-bottompanel' && (
        <>
          <rect x="1" y="1" width="158" height="14" className="panel" />
          <rect x="1" y="15" width="158" height="56" fill={`url(#hatch-${id})`} />
          <rect x="1" y="71" width="158" height="28" className="panel" />
          {[79, 86, 93].map((y) => (
            <line key={y} x1="8" x2="120" y1={y} y2={y} className="text-line" />
          ))}
        </>
      )}
    </svg>
  );
}
