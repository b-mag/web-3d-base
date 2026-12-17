import type { AppApi } from '@app/core';
import { mapCommands } from '@app/geo';
import { useEffect, useRef, useState, useSyncExternalStore, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { getEmergency, ROLES, type EmergencyClient } from '../client';
import { removeMission, updateMission } from '../plan';
import { MISSION_STATUSES, MISSION_TYPES, USES, type Mission, type MissionType } from '../types';
import { HOME } from '../view/EmergencyMap';

function useClient(): EmergencyClient | null {
  const c = getEmergency();
  useSyncExternalStore(c?.subscribe ?? (() => () => {}), () => c?.getVersion() ?? 0);
  return c;
}

const time = (ms: number | string) => new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const dateTime = (ms: number | string) => new Date(ms).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const toLocalInput = (iso: string) => {
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};
const centre = (m: Mission): [number, number] => [m.points.reduce((s, p) => s + p[0], 0) / m.points.length, m.points.reduce((s, p) => s + p[1], 0) / m.points.length];

// ---------------------------------------------------------------------------------------------

/** Toolbar: role, export, clock and the live/rehearsal state. */
export function EmergencyToolbar(_: { api: AppApi }) {
  const c = useClient();
  const [exportOpen, setExportOpen] = useState(false);
  if (!c) return null;
  return (
    <span className="em-toolbar">
      <label className="em-inline">
        Role
        <select value={c.role} onChange={(e) => c.setRole(e.target.value as (typeof ROLES)[number])} title="Roles have no effect yet">
          {ROLES.map((r) => (
            <option key={r}>{r}</option>
          ))}
        </select>
      </label>
      <span className="em-menu">
        <button type="button" className="tool" aria-haspopup="menu" aria-expanded={exportOpen} onClick={() => setExportOpen((o) => !o)} onBlur={() => setTimeout(() => setExportOpen(false), 150)}>
          Export ▾
        </button>
        {exportOpen && (
          <span className="em-menu-list" role="menu">
            <button type="button" role="menuitem" disabled title="Coming later">
              GeoJSON (.geojson)
            </button>
            <button type="button" role="menuitem" disabled title="Coming later">
              KML (.kml)
            </button>
          </span>
        )}
      </span>
      <span className={`em-clock${c.rehearsalAt !== null ? ' is-rehearsal' : ''}`}>{c.rehearsalAt !== null ? `Rehearsal ${dateTime(c.rehearsalAt)}` : `Live ${time(c.viewTime())}`}</span>
      {c.conflicts.length > 0 && <span className="em-badge">{c.conflicts.length} conflicts</span>}
    </span>
  );
}

// ---------------------------------------------------------------------------------------------

/** Side panel: plan items, conflicts and adding new items. */
export function PlanPanel({ api }: { api: AppApi }) {
  const c = useClient();
  const [adding, setAdding] = useState(false);
  if (!c) return null;
  const canEdit = api.permissions.canEdit();
  const s = c.situation;
  return (
    <div className="em">
      {s && (
        <div className="em-storm">
          <strong>{s.storm.name}</strong>
          <span className="em-muted">Landfall {dateTime(s.storm.landfall)}</span>
        </div>
      )}
      {c.error && <p className="em-error">Situation feed unavailable: {c.error}</p>}

      <div className="em-head">
        <h3>Plan</h3>
        {c.drawing ? null : (
          <button type="button" className="tool" disabled={!canEdit} onClick={() => setAdding((a) => !a)} aria-expanded={adding}>
            + New
          </button>
        )}
      </div>
      {c.drawing ? (
        <div className="em-drawing">
          <strong>Drawing: {MISSION_TYPES[c.drawing.type].label}</strong>
          <span>
            Click the map to add points ({c.drawing.points.length} so far). Double-click or press Enter to finish
            {MISSION_TYPES[c.drawing.type].geometry === 'area' ? ' (at least 3 points)' : ' (at least 2 points)'}; Backspace removes the last point; Esc cancels.
          </span>
          <div className="em-row">
            <button type="button" className="tool" onClick={() => c.finishDrawing()} disabled={c.drawing.points.length < (MISSION_TYPES[c.drawing.type].geometry === 'area' ? 3 : 2)}>
              Finish
            </button>
            <button type="button" className="tool" onClick={() => c.cancelDrawing()}>
              Cancel
            </button>
          </div>
        </div>
      ) : (
        adding && (
          <div className="em-add">
            {(Object.keys(MISSION_TYPES) as MissionType[]).map((t) => (
              <button
                key={t}
                type="button"
                className="em-add-item"
                onClick={() => {
                  setAdding(false);
                  c.startDrawing(t);
                }}
              >
                <span className="em-swatch" style={{ background: MISSION_TYPES[t].color }} />
                {MISSION_TYPES[t].label}
              </button>
            ))}
          </div>
        )
      )}

      <ul className="em-list" aria-label="Plan items">
        {c.missions.map((m) => {
          const conflicts = c.conflictsOf(m.id);
          return (
            <li key={m.id}>
              <button type="button" className={`em-item${m.id === c.selectedId ? ' is-selected' : ''}`} onClick={() => c.select(m.id)}>
                <span className="em-swatch" style={{ background: MISSION_TYPES[m.type].color }} />
                <span className="em-item-main">
                  <span className="em-item-top">
                    <strong>{m.name}</strong>
                    <span className={`em-status em-status-${m.status.toLowerCase()}`}>{m.status}</span>
                  </span>
                  <span className="em-muted">
                    {MISSION_TYPES[m.type].air && m.ceilingFt > 0 ? `${m.floorFt.toLocaleString()}–${m.ceilingFt.toLocaleString()} ft · ` : ''}
                    {time(m.start)}–{time(m.end)}
                  </span>
                </span>
                {conflicts.length > 0 && <span className="em-conflict">Conflict</span>}
              </button>
            </li>
          );
        })}
      </ul>

      <h3>Conflicts ({c.conflicts.length})</h3>
      <ul className="em-conflicts">
        {c.conflicts.map((x) => (
          <li key={x.id}>
            <button
              type="button"
              onClick={() => {
                c.select(x.missionIds[0]!);
                mapCommands.flyTo(x.at[0], x.at[1], 60);
              }}
            >
              <span className={`em-kind em-kind-${x.kind}`}>{x.kind}</span>
              <strong>{x.title}</strong>
              <span className="em-muted">{x.detail}</span>
            </button>
          </li>
        ))}
        {c.conflicts.length === 0 && <li className="em-muted">No conflicts. Nice.</li>}
      </ul>
      <button type="button" className="tool" onClick={() => mapCommands.flyTo(HOME.lon, HOME.lat, HOME.distanceKm)}>
        Show whole area
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------

/** Details of the selected plan item (Details / Altitude and time / Coordinates), or the situation board. */
export function MissionPanel({ api }: { api: AppApi }) {
  const c = useClient();
  const [tab, setTab] = useState<'details' | 'alt' | 'coords'>('details');
  if (!c) return null;
  const m = c.missions.find((x) => x.id === c.selectedId);
  if (!m) return <SituationBoard client={c} />;
  const canEdit = api.permissions.canEdit();
  const info = MISSION_TYPES[m.type];
  const set = (patch: Partial<Mission>) => updateMission(api, { ...m, ...patch });
  const conflicts = c.conflictsOf(m.id);
  const assets = c.situation?.assets ?? [];
  return (
    <div className="em em-detail">
      <div className="em-detail-head">
        <span className="em-swatch em-swatch-lg" style={{ background: info.color }} />
        <div>
          <strong>{m.name}</strong>
          <div className="em-muted">{info.label}</div>
        </div>
        <button type="button" className="em-close" aria-label="Close" onClick={() => c.select(null)}>
          ×
        </button>
      </div>
      {conflicts.map((x) => (
        <p key={x.id} className="em-error">
          <strong>{x.title}</strong> — {x.detail}
        </p>
      ))}
      <div className="em-tabs" role="tablist">
        {(
          [
            ['details', 'Details'],
            ['alt', 'Altitude and time'],
            ['coords', 'Coordinates'],
          ] as const
        ).map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} className={`em-tab${tab === id ? ' is-on' : ''}`} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </div>
      <fieldset className="em-form" disabled={!canEdit}>
        {tab === 'details' && (
          <>
            <Field label="Name">
              <DeferredInput value={m.name} onCommit={(name) => name.trim() && set({ name: name.trim() })} />
            </Field>
            <div className="em-two">
              <Field label="Type">
                <select value={m.type} onChange={(e) => set({ type: e.target.value as MissionType })}>
                  {(Object.keys(MISSION_TYPES) as MissionType[]).filter((t) => MISSION_TYPES[t].geometry === info.geometry).map((t) => (
                    <option key={t} value={t}>
                      {MISSION_TYPES[t].label}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Use">
                <select value={m.use} onChange={(e) => set({ use: e.target.value as Mission['use'] })}>
                  {USES.map((u) => (
                    <option key={u}>{u}</option>
                  ))}
                </select>
              </Field>
            </div>
            <div className="em-two">
              <Field label="Status">
                <select value={m.status} onChange={(e) => set({ status: e.target.value as Mission['status'] })}>
                  {MISSION_STATUSES.map((st) => (
                    <option key={st}>{st}</option>
                  ))}
                </select>
              </Field>
              <Field label="Assigned asset">
                <select value={m.asset ?? ''} onChange={(e) => set({ asset: e.target.value || null })}>
                  <option value="">None</option>
                  {assets.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                      {a.status === 'Unavailable' ? ' (out of service)' : ''}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <div className="em-two">
              <Field label="Controlling authority">
                <DeferredInput value={m.authority} onCommit={(authority) => set({ authority })} />
              </Field>
              <Field label="Frequency">
                <DeferredInput value={m.frequency} onCommit={(frequency) => set({ frequency })} />
              </Field>
            </div>
            <Field label="Notes">
              <DeferredInput value={m.notes} multiline onCommit={(notes) => set({ notes })} />
            </Field>
          </>
        )}
        {tab === 'alt' && (
          <>
            {info.air ? (
              <div className="em-two">
                <Field label="Floor (ft)">
                  <NumberInput value={m.floorFt} step={100} onCommit={(floorFt) => set({ floorFt: Math.min(floorFt, m.ceilingFt - 100) })} />
                </Field>
                <Field label="Ceiling (ft)">
                  <NumberInput value={m.ceilingFt} step={100} onCommit={(ceilingFt) => set({ ceilingFt: Math.max(ceilingFt, m.floorFt + 100) })} />
                </Field>
              </div>
            ) : (
              <p className="em-muted">Surface operation — no altitude band.</p>
            )}
            {info.geometry === 'line' && (
              <Field label="Corridor width (nautical miles)">
                <NumberInput value={m.widthNm} step={0.1} onCommit={(widthNm) => set({ widthNm: Math.max(0.1, widthNm) })} />
              </Field>
            )}
            <div className="em-two">
              <Field label="Start">
                <input type="datetime-local" value={toLocalInput(m.start)} onChange={(e) => e.target.value && set({ start: new Date(e.target.value).toISOString() })} />
              </Field>
              <Field label="End">
                <input type="datetime-local" value={toLocalInput(m.end)} onChange={(e) => e.target.value && Date.parse(new Date(e.target.value).toISOString()) > Date.parse(m.start) && set({ end: new Date(e.target.value).toISOString() })} />
              </Field>
            </div>
            <div className="em-row">
              {[-60, -15, 15, 60].map((min) => (
                <button
                  key={min}
                  type="button"
                  className="tool"
                  onClick={() => set({ start: new Date(Date.parse(m.start) + min * 60000).toISOString(), end: new Date(Date.parse(m.end) + min * 60000).toISOString() })}
                >
                  {min > 0 ? '+' : '−'}
                  {Math.abs(min) >= 60 ? `${Math.abs(min) / 60} h` : `${Math.abs(min)} min`}
                </button>
              ))}
            </div>
          </>
        )}
        {tab === 'coords' && (
          <table className="em-coords">
            <thead>
              <tr>
                <th>#</th>
                <th>Latitude</th>
                <th>Longitude</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {m.points.map((p, i) => (
                <tr key={i}>
                  <td>{i + 1}</td>
                  <td>
                    <NumberInput value={Number(p[1].toFixed(4))} step={0.001} onCommit={(lat) => set({ points: m.points.map((q, j) => (j === i ? [q[0], lat] : q)) })} />
                  </td>
                  <td>
                    <NumberInput value={Number(p[0].toFixed(4))} step={0.001} onCommit={(lon) => set({ points: m.points.map((q, j) => (j === i ? [lon, q[1]] : q)) })} />
                  </td>
                  <td>
                    <button type="button" className="em-x" aria-label={`Remove point ${i + 1}`} disabled={m.points.length <= (info.geometry === 'area' ? 3 : 2)} onClick={() => set({ points: m.points.filter((_, j) => j !== i) })}>
                      ×
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </fieldset>
      <div className="em-row">
        <button type="button" className="tool" onClick={() => mapCommands.flyTo(...centre(m), 80)}>
          Show on map
        </button>
        <button
          type="button"
          className="tool em-danger"
          disabled={!canEdit}
          onClick={() => {
            removeMission(api, m.id);
            api.log(`Deleted ${m.name}.`, 'rts-emergency');
          }}
        >
          Delete
        </button>
      </div>
      <p className="em-muted">Every change can be undone (Ctrl+Z){api.people.list().length > 1 ? ' and is shared with everyone online' : ''}.</p>
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="em-field">
      <span>{label}</span>
      {children}
    </label>
  );
}

/** Text that is saved when you leave the field or press Enter (one undo step per edit, not per key). */
function DeferredInput({ value, onCommit, multiline = false }: { value: string; onCommit: (v: string) => void; multiline?: boolean }) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const commit = () => draft !== value && onCommit(draft);
  return multiline ? (
    <textarea rows={2} value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={commit} />
  ) : (
    <input value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && commit()} />
  );
}

function NumberInput({ value, step, onCommit }: { value: number; step: number; onCommit: (v: number) => void }) {
  const [draft, setDraft] = useState(String(value));
  useEffect(() => setDraft(String(value)), [value]);
  const commit = () => {
    const n = Number(draft);
    if (Number.isFinite(n) && n !== value) onCommit(n);
    else setDraft(String(value));
  };
  return <input type="number" step={step} value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && commit()} />;
}

/** When nothing is selected: the situation at a glance. */
function SituationBoard({ client: c }: { client: EmergencyClient }) {
  const s = c.situation;
  if (!s) return <p className="empty">Waiting for the situation feed…</p>;
  const open = s.rescues.filter((r) => r.status === 'Open');
  const people = open.reduce((n, r) => n + r.people, 0);
  const lifeThreat = open.filter((r) => r.priority === 'Life threat').length;
  const sheltered = s.shelters.reduce((n, x) => n + x.occupancy, 0);
  const capacity = s.shelters.reduce((n, x) => n + x.capacity, 0);
  const outages = s.outages.reduce((n, o) => n + o.customersOut, 0);
  const flooded = s.gauges.filter((g) => g.stageFt >= g.floodStageFt).length;
  return (
    <div className="em">
      <div className="em-kpis">
        <Kpi value={open.length} label={`rescue requests (${people} people)`} tone={lifeThreat ? 'bad' : 'warn'} />
        <Kpi value={lifeThreat} label="life threat" tone={lifeThreat ? 'bad' : undefined} />
        <Kpi value={`${Math.round((sheltered / capacity) * 100)}%`} label={`shelter space used (${sheltered.toLocaleString()})`} tone={sheltered / capacity > 0.85 ? 'warn' : undefined} />
        <Kpi value={outages.toLocaleString()} label="customers without power" />
        <Kpi value={`${flooded}/${s.gauges.length}`} label="gauges above flood stage" tone={flooded ? 'warn' : undefined} />
        <Kpi value={s.assets.filter((a) => a.status === 'Available').length + '/' + s.assets.length} label="assets available" />
      </div>
      <h3>Rescue requests</h3>
      <ul className="em-rescues">
        {open
          .sort((a, b) => (a.priority === b.priority ? a.reportedAt.localeCompare(b.reportedAt) : a.priority === 'Life threat' ? -1 : b.priority === 'Life threat' ? 1 : a.priority === 'Urgent' ? -1 : 1))
          .slice(0, 12)
          .map((r) => (
            <li key={r.id}>
              <button type="button" onClick={() => mapCommands.flyTo(r.lon, r.lat, 25)}>
                <span className={`em-prio em-prio-${r.priority === 'Life threat' ? 'life' : r.priority.toLowerCase()}`}>{r.priority}</span>
                {r.note} · {r.people} {r.people === 1 ? 'person' : 'people'}
              </button>
              <button type="button" className="tool" onClick={() => void c.setRescueStatus(r.id, 'Assigned')}>
                Assign
              </button>
            </li>
          ))}
      </ul>
      <h3>Shelters</h3>
      <ul className="em-mini">
        {s.shelters.map((x) => (
          <li key={x.id}>
            <span className="em-meter">
              <span style={{ width: `${Math.round((x.occupancy / x.capacity) * 100)}%`, background: x.status === 'Full' ? '#dc2626' : x.occupancy / x.capacity > 0.85 ? '#f59e0b' : '#16a34a' }} />
            </span>
            {x.name} — {x.occupancy}/{x.capacity}
            {x.status === 'Full' ? ' (full)' : ''}
          </li>
        ))}
      </ul>
      <h3>Supplies</h3>
      <ul className="em-mini">
        {s.depots.map((d) => (
          <li key={d.id}>
            <strong>{d.name}</strong>: {d.water.toLocaleString()} water, {d.meals.toLocaleString()} meals, {d.tarps.toLocaleString()} tarps, {d.generators} generators
          </li>
        ))}
      </ul>
      <p className="em-muted">Select a plan item on the map or in the Plan list to edit it.</p>
    </div>
  );
}

function Kpi({ value, label, tone }: { value: number | string; label: string; tone?: 'warn' | 'bad' }) {
  return (
    <div className={`em-kpi${tone ? ` em-kpi-${tone}` : ''}`}>
      <strong>{value}</strong>
      <span>{label}</span>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------

const WINDOW_BEFORE_H = 2;
const WINDOW_AFTER_H = 10;

/** Bottom panel: timeline (scrub to rehearse the plan) and the situation log. */
export function TimelinePanel({ api }: { api: AppApi }) {
  const c = useClient();
  const [tab, setTab] = useState<'timeline' | 'events'>('timeline');
  const track = useRef<HTMLDivElement>(null);
  if (!c) return null;
  const now = c.situation ? Date.parse(c.situation.at) : Date.now();
  const from = now - WINDOW_BEFORE_H * 3600_000;
  const to = now + WINDOW_AFTER_H * 3600_000;
  const pct = (t: number) => `${Math.max(0, Math.min(100, ((t - from) / (to - from)) * 100))}%`;
  const view = c.viewTime();
  const scrub = (e: ReactPointerEvent) => {
    const r = track.current?.getBoundingClientRect();
    if (!r) return;
    const t = from + ((e.clientX - r.left) / r.width) * (to - from);
    c.setRehearsal(Math.abs(t - now) < 60_000 ? null : t);
  };
  // Hour marks every 3 hours keeps the labels readable even in a narrow panel.
  const hours: number[] = [];
  for (let t = Math.ceil(from / (3 * 3600_000)) * 3 * 3600_000; t <= to; t += 3 * 3600_000) hours.push(t);
  return (
    <div className="em em-timeline">
      <div className="em-tabs-row">
        <div className="em-tabs" role="tablist">
          <button type="button" role="tab" aria-selected={tab === 'timeline'} className={`em-tab${tab === 'timeline' ? ' is-on' : ''}`} onClick={() => setTab('timeline')}>
            Timeline
          </button>
          <button type="button" role="tab" aria-selected={tab === 'events'} className={`em-tab${tab === 'events' ? ' is-on' : ''}`} onClick={() => setTab('events')}>
            Situation log ({c.situation?.events.length ?? 0})
          </button>
        </div>
        <div className="em-row">
          <button type="button" className="tool" onClick={() => c.togglePlay()}>
            {c.playing ? 'Pause' : 'Rehearse ▶'}
          </button>
          <button type="button" className={`tool${c.rehearsalAt === null ? ' is-on' : ''}`} onClick={() => c.setRehearsal(null)}>
            Live
          </button>
          <button type="button" className="tool" disabled={!api.permissions.canEdit()} onClick={() => void c.injectEvent()} title="Make something unexpected happen now (for drills)">
            Inject event
          </button>
        </div>
      </div>
      {tab === 'timeline' ? (
        <div className="em-gantt">
          <div className="em-gantt-names">
            <div className="em-gantt-axis-spacer" />
            {c.missions.map((m) => (
              <button key={m.id} type="button" className={`em-gantt-name${m.id === c.selectedId ? ' is-selected' : ''}`} onClick={() => c.select(m.id)}>
                {m.name}
              </button>
            ))}
          </div>
          <div className="em-gantt-track" ref={track} onPointerDown={(e) => {
            (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
            scrub(e);
          }} onPointerMove={(e) => e.buttons === 1 && scrub(e)}>
            <div className="em-gantt-axis">
              {hours.map((h) => (
                <span key={h} style={{ left: pct(h) }}>
                  {time(h)}
                </span>
              ))}
            </div>
            {c.missions.map((m) => {
              const conflicts = c.conflictsOf(m.id).filter((x) => x.time);
              return (
                <div key={m.id} className="em-gantt-row">
                  <span
                    className={`em-gantt-bar${m.id === c.selectedId ? ' is-selected' : ''}`}
                    style={{ left: pct(Date.parse(m.start)), width: `calc(${pct(Date.parse(m.end))} - ${pct(Date.parse(m.start))})`, background: MISSION_TYPES[m.type].color }}
                    title={`${m.name}: ${time(m.start)}–${time(m.end)}`}
                  />
                  {conflicts.map((x) => (
                    <span key={x.id} className="em-gantt-conflict" style={{ left: pct(Date.parse(x.time![0])), width: `calc(${pct(Date.parse(x.time![1]))} - ${pct(Date.parse(x.time![0]))})` }} />
                  ))}
                </div>
              );
            })}
            <span className="em-gantt-now" style={{ left: pct(now) }} />
            <span className={`em-gantt-playhead${c.rehearsalAt !== null ? ' is-rehearsal' : ''}`} style={{ left: pct(view) }} />
          </div>
        </div>
      ) : (
        <ul className="em-log">
          {(c.situation?.events ?? []).map((e) => (
            <li key={e.id}>
              <button type="button" onClick={() => mapCommands.flyTo(e.lon, e.lat, 40)}>
                <span className={`em-sev em-sev-${e.severity}`}>{e.severity}</span>
                <span className="em-muted">{time(e.at)}</span> <strong>{e.title}</strong> — {e.detail}
              </button>
            </li>
          ))}
          {(c.situation?.events.length ?? 0) === 0 && <li className="em-muted">Nothing unexpected yet. Events arrive every few minutes (or use Inject event).</li>}
        </ul>
      )}
    </div>
  );
}
