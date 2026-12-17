import { describe, expect, it } from 'vitest';
import { CATALOG, getCategory, getOption, noneValue } from '../src/catalog';
import { LAYOUTS, getLayout, isLayoutId } from '../src/layouts';
import { recommend } from '../src/recommend';
import { CATEGORY_IDS, type StackSelection } from '../src/types';
import { applyFix, autoResolve, findConflicts, isCompleteSelection } from '../src/validate';

const base = (): StackSelection => recommend({}).selection;

describe('catalog integrity', () => {
  it('has exactly one category per id', () => {
    expect(CATALOG.map((c) => c.id).sort()).toEqual([...CATEGORY_IDS].sort());
  });

  it('has unique option values and at least one available option per category', () => {
    for (const c of CATALOG) {
      const values = c.options.map((o) => o.value);
      expect(new Set(values).size, c.id).toBe(values.length);
      expect(c.options.some((o) => o.available), c.id).toBe(true);
    }
  });

  it('gives every unavailable option a reason', () => {
    for (const c of CATALOG) for (const o of c.options) if (!o.available) expect(o.unavailableReason, `${c.id}.${o.value}`).toBeTruthy();
  });

  it('only references real categories and values in requirements', () => {
    for (const c of CATALOG) {
      for (const o of c.options) {
        for (const [reqId, values] of Object.entries(o.requires ?? {})) {
          const req = getCategory(reqId as never);
          for (const v of values) expect(req.options.some((x) => x.value === v), `${c.id}.${o.value} -> ${reqId}.${v}`).toBe(true);
        }
      }
    }
  });

  it('shows KTX2 but keeps it unselectable', () => {
    const ktx2 = getOption('textureCompression', 'ktx2');
    expect(ktx2).toBeDefined();
    expect(ktx2?.available).toBe(false);
  });

  it('offers React Three Fiber and lists Three.js and Babylon.js as planned', () => {
    expect(getOption('renderer3d', 'r3f')?.available).toBe(true);
    expect(getOption('renderer3d', 'threejs')?.available).toBe(false);
    expect(getOption('renderer3d', 'babylon')?.available).toBe(false);
  });

  it('never uses "game" or "multiplayer" in user-facing text', () => {
    const text = JSON.stringify(CATALOG).toLowerCase();
    expect(text).not.toMatch(/\bgam(e|es|ing)\b/);
    expect(text).not.toContain('multiplayer');
  });

  it('throws for unknown categories', () => {
    expect(() => getCategory('nope' as never)).toThrow();
  });

  it('finds the none option', () => {
    expect(noneValue('backend')).toBe('none');
    expect(noneValue('frontend')).toBeUndefined();
  });
});

describe('layouts', () => {
  it('defines three layouts with regions including the viewport', () => {
    expect(LAYOUTS).toHaveLength(3);
    for (const l of LAYOUTS) expect(l.regions).toContain('viewport');
  });
  it('validates layout ids', () => {
    expect(isLayoutId('sidebar-inspector')).toBe(true);
    expect(isLayoutId('nope')).toBe(false);
    expect(() => getLayout('nope' as never)).toThrow();
  });
});

describe('findConflicts', () => {
  it('reports real-time sync without a backend and offers both fixes', () => {
    const conflicts = findConflicts({ ...base(), realtime: 'websocket', backend: 'none' });
    const c = conflicts.find((x) => x.category === 'realtime');
    expect(c?.message).toMatch(/Backend server/);
    expect(c?.fixes.map((f) => f.changes)).toEqual([{ backend: 'node-fastify' }, { realtime: 'none' }]);
  });

  it('reports a database storage choice without a database', () => {
    const sel = { ...base(), backend: 'node-fastify', storage: 'server-database', database: 'none' };
    expect(findConflicts(sel).some((c) => c.category === 'storage')).toBe(true);
  });

  it('reports an identity provider left over after sign-in is turned off', () => {
    const sel = { ...base(), backend: 'node-fastify', auth: 'none', identityProvider: 'keycloak' };
    expect(findConflicts(sel).some((c) => c.category === 'identityProvider')).toBe(true);
  });

  it('reports unavailable and unknown options', () => {
    expect(findConflicts({ ...base(), textureCompression: 'ktx2' })[0]?.message).toMatch(/not available/);
    expect(findConflicts({ ...base(), backend: 'cobol' })[0]?.message).toMatch(/not a known option/);
  });

  it('reports an external feed without real-time sync', () => {
    const sel = { ...recommend({ externalData: 'poll' }).selection, realtime: 'none' };
    expect(findConflicts(sel).map((c) => c.category)).toEqual(['externalFeed']);
  });

  it('reports the 3D scenarios without a 3D engine', () => {
    const sel = { ...base(), scenarioTrucking: 'rts-trucking', scenarioEmergency: 'rts-emergency', renderer3d: 'none', cameraControls: 'none', meshCompression: 'none' };
    expect(findConflicts(sel).map((c) => c.category)).toEqual(['sanityScenario', 'scenarioTrucking', 'scenarioEmergency']);
  });
});

describe('applyFix / autoResolve', () => {
  it('applies a fix without mutating the input', () => {
    const sel = base();
    const fixed = applyFix(sel, { label: 'x', changes: { backend: 'node-fastify' } });
    expect(fixed.backend).toBe('node-fastify');
    expect(sel.backend).toBe('none');
  });

  it('resolves a chain of conflicts to a valid stack', () => {
    const messy: StackSelection = { ...base(), authorization: 'rbac', storage: 'server-database', realtime: 'websocket' };
    const resolved = autoResolve(messy);
    expect(findConflicts(resolved)).toEqual([]);
    expect(resolved.auth).toBe('oidc');
    expect(resolved.backend).toBe('node-fastify');
    expect(resolved.database).toBe('sqlite-drizzle');
  });
});

describe('isCompleteSelection', () => {
  it('requires every category', () => {
    expect(isCompleteSelection(base())).toBe(true);
    const { backend: _omit, ...partial } = base();
    expect(isCompleteSelection(partial)).toBe(false);
    expect(isCompleteSelection(null)).toBe(false);
  });
});
