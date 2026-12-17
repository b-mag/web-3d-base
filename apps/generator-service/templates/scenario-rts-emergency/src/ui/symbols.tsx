import type { AssetKind } from '../types';

export type SymbolKind = AssetKind | 'rescue' | 'shelter' | 'gauge' | 'closure' | 'depot';
export type Tone = 'friendly' | 'neutral' | 'hostile' | 'ok' | 'warning' | 'critical' | 'muted';

const TONES: Record<Tone, { fill: string; stroke: string }> = {
  friendly: { fill: '#80c7ff', stroke: '#0b3a66' },
  neutral: { fill: '#aaffaa', stroke: '#14532d' },
  hostile: { fill: '#ffe66d', stroke: '#6b5400' },
  ok: { fill: '#dbeafe', stroke: '#1e3a8a' },
  warning: { fill: '#fde68a', stroke: '#92400e' },
  critical: { fill: '#fecaca', stroke: '#991b1b' },
  muted: { fill: '#e5e7eb', stroke: '#4b5563' },
};

/** Glyphs drawn inside the frame (24×24 box). */
const GLYPHS: Record<SymbolKind, string> = {
  helicopter: 'M4 8h16M12 8v3M8 11h8l1 3h-10zM12 14v3M9 17h6',
  airplane: 'M12 4v16M5 11l7-2 7 2M9 18l3-1 3 1',
  drone: 'M7 7l10 10M17 7L7 17M5 5h4v4H5zM15 5h4v4h-4zM5 15h4v4H5zM15 15h4v4h-4z',
  truck: 'M4 8h9v8H4zM13 11h4l3 3v2h-7zM7 18a1.5 1.5 0 1 0 0.1 0M16 18a1.5 1.5 0 1 0 0.1 0',
  boat: 'M4 13h16l-3 5H7zM12 6v7M12 6l5 5h-5',
  rescue: '',
  shelter: 'M5 12l7-6 7 6M7 11v7h10v-7M11 18v-4h2v4',
  gauge: 'M12 5l7 13H5zM12 10v4M12 16v0.5',
  closure: 'M8 8l8 8M16 8l-8 8',
  depot: 'M5 9l7-4 7 4v8l-7 4-7-4zM5 9l7 4 7-4M12 13v8',
};

/**
 * Map symbols in the spirit of standard emergency/military symbology: the frame shape and colour say who it is
 * (blue rectangle = our asset, yellow diamond = unknown, green square = other traffic), the glyph says what it is.
 */
export function MapSymbol({ kind, tone, label, title, heading }: { kind: SymbolKind; tone: Tone; label?: string; title?: string; heading?: number }) {
  const t = TONES[tone];
  const mover = kind === 'helicopter' || kind === 'airplane' || kind === 'drone' || kind === 'truck' || kind === 'boat';
  return (
    <div className={`em-sym em-sym-${kind}`} title={title}>
      <svg width="30" height="30" viewBox="-3 -3 30 30" aria-hidden="true">
        {mover && heading !== undefined && <line x1="12" y1="12" x2={12 + Math.sin((heading * Math.PI) / 180) * 15} y2={12 - Math.cos((heading * Math.PI) / 180) * 15} stroke={t.stroke} strokeWidth="2" />}
        {kind === 'rescue' ? (
          <circle cx="12" cy="12" r="10" fill={t.fill} stroke={t.stroke} strokeWidth="2" />
        ) : tone === 'hostile' ? (
          <path d="M12 0L24 12L12 24L0 12Z" fill={t.fill} stroke={t.stroke} strokeWidth="1.6" />
        ) : tone === 'neutral' ? (
          <rect x="1" y="1" width="22" height="22" fill={t.fill} stroke={t.stroke} strokeWidth="1.6" />
        ) : kind === 'closure' ? (
          <path d="M7 1h10l6 6v10l-6 6H7l-6-6V7z" fill="#dc2626" stroke="#7f1d1d" strokeWidth="1.4" />
        ) : (
          <rect x="0" y="3" width="24" height="18" rx="2" fill={t.fill} stroke={t.stroke} strokeWidth="1.6" />
        )}
        {kind === 'rescue' ? (
          <text x="12" y="16.5" textAnchor="middle" fontSize="12" fontWeight="700" fill={t.stroke}>
            {label}
          </text>
        ) : (
          <path d={GLYPHS[kind]} fill="none" stroke={kind === 'closure' ? '#fff' : t.stroke} strokeWidth={kind === 'closure' ? 2.6 : 1.6} strokeLinecap="round" strokeLinejoin="round" />
        )}
      </svg>
      {label && kind !== 'rescue' && <span className="em-sym-label">{label}</span>}
    </div>
  );
}
