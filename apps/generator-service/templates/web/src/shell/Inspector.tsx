import type { SceneEntity, Vec3 } from '@app/core';
import { useEffect, useState } from 'react';
import { appConfig } from '../app.config';
import { useApp, useCanEdit, useSelectedEntity } from '../hooks';
import { viewActions } from '../viewport';

const AXES = ['X', 'Y', 'Z'] as const;
const DEG = 180 / Math.PI;

/** Edits the selected entity: name, position, rotation (degrees), scale, animation. */
export function Inspector() {
  const entity = useSelectedEntity();
  return (
    <section className="panel" aria-labelledby="inspector-title">
      <h2 id="inspector-title" className="panel-title">
        Inspector
      </h2>
      {entity ? <EntityForm key={entity.id} entity={entity} /> : <p className="empty">Select something in the scene to edit it.</p>}
    </section>
  );
}

function EntityForm({ entity }: { entity: SceneEntity }) {
  const { api } = useApp();
  const canEdit = useCanEdit();
  const [name, setName] = useState(entity.name);
  useEffect(() => setName(entity.name), [entity.name]);

  const commitName = () => {
    if (name.trim() && name !== entity.name) api.scene.rename(entity.id, name);
    else setName(entity.name);
  };

  const t = entity.transform;
  return (
    <fieldset className="inspector" disabled={!canEdit}>
      <legend className="visually-hidden">Edit {entity.name}</legend>
      <label className="field">
        <span>Name</span>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={commitName}
          onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
        />
      </label>

      <VectorRow label="Position" value={t.position} step={0.1} onChange={(v) => api.scene.move(entity.id, v)} />
      {appConfig.is3d && (
        <>
          <VectorRow
            label="Rotation"
            unit="°"
            value={t.rotation.map((r) => Math.round(r * DEG * 100) / 100) as Vec3}
            step={5}
            onChange={(v) => api.scene.rotate(entity.id, v.map((d) => d / DEG) as Vec3)}
          />
          <VectorRow label="Scale" value={t.scale} step={0.1} onChange={(v) => api.scene.scale(entity.id, v)} />
        </>
      )}

      {entity.asset && (
        <label className="check">
          <input type="checkbox" checked={entity.meta.animate === true} onChange={(e) => api.scene.setMeta(entity.id, { animate: e.target.checked })} />
          Play animation
        </label>
      )}

      <div className="inspector-actions">
        {viewActions.is3d && (
          <button type="button" className="tool" onClick={() => viewActions.focus(t.position)}>
            Focus
          </button>
        )}
        <button type="button" className="tool tool-danger" onClick={() => api.scene.remove(entity.id)}>
          Delete
        </button>
      </div>
      {entity.asset && <p className="meta-line">Model: {entity.asset}</p>}
      <MetaList meta={entity.meta} />
    </fieldset>
  );
}

function VectorRow({ label, value, step, unit, onChange }: { label: string; value: Vec3; step: number; unit?: string; onChange: (v: Vec3) => void }) {
  return (
    <fieldset className="vector">
      <legend>
        {label}
        {unit ? ` (${unit})` : ''}
      </legend>
      {AXES.map((axis, i) => (
        <label key={axis} className="vector-field">
          <span>{axis}</span>
          <NumberInput
            aria-label={`${label} ${axis}`}
            value={value[i]!}
            step={step}
            onCommit={(n) => {
              const next = [...value] as Vec3;
              next[i] = n;
              onChange(next);
            }}
          />
        </label>
      ))}
    </fieldset>
  );
}

/** Number input that only commits valid numbers, so typing "-" or "1." never breaks the scene. */
function NumberInput({ value, step, onCommit, ...rest }: { value: number; step: number; onCommit: (n: number) => void; 'aria-label': string }) {
  const [text, setText] = useState(format(value));
  useEffect(() => setText(format(value)), [value]);
  return (
    <input
      {...rest}
      type="number"
      inputMode="decimal"
      step={step}
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        const n = Number(e.target.value);
        if (e.target.value !== '' && Number.isFinite(n)) onCommit(n);
      }}
      onBlur={() => setText(format(value))}
    />
  );
}

function format(n: number) {
  return String(Math.round(n * 1000) / 1000);
}

const HIDDEN_META = new Set(['animate', 'interpolate', 'assetId']);

/** Shows extra data on the entity (e.g. status and speed from a feed). */
function MetaList({ meta }: { meta: Record<string, unknown> }) {
  const entries = Object.entries(meta).filter(([k, v]) => !HIDDEN_META.has(k) && ['string', 'number', 'boolean'].includes(typeof v));
  if (entries.length === 0) return null;
  return (
    <dl className="meta-list">
      {entries.map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{String(v)}</dd>
        </div>
      ))}
    </dl>
  );
}
