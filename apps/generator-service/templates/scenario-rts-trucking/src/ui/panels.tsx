import type { AppApi } from '@app/core';
import { mapCommands } from '@app/geo';
import { useEffect, useState, useSyncExternalStore, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { getFleet, type FleetClient, type FleetFilter } from '../client';
import { INCIDENT_TYPES, SEVERITIES, validateIncident, type AlertCode, type Incident, type IncidentInput, type VehicleSummary } from '../types';
import { HOME, truckColor } from '../view/FleetMap';

function useFleet(): FleetClient | null {
  const fleet = getFleet();
  useSyncExternalStore(fleet?.subscribe ?? (() => () => {}), () => fleet?.getVersion() ?? 0);
  return fleet;
}

const STATUS_LABEL: Record<VehicleSummary['status'], string> = { driving: 'Driving', stopped: 'Stopped', loading: 'At customer', resting: 'Resting (HOS)' };
const ALERT_LABEL: Record<AlertCode, string> = {
  late: 'Late',
  'late-risk': 'Late risk',
  'hos-low': 'Hours low',
  speeding: 'Speeding',
  weather: 'Weather',
  traffic: 'Traffic',
  fault: 'Engine fault',
  temp: 'Reefer temp',
  fuel: 'Fuel low',
};
const time = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const dateTime = (iso: string) => new Date(iso).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

function select(fleet: FleetClient, v: { id: string; lon: number; lat: number }, zoom = true) {
  fleet.select(v.id);
  if (zoom) mapCommands.flyTo(v.lon, v.lat, 250);
}

// ---------------------------------------------------------------------------------------------

/** Toolbar: fleet at a glance. */
export function FleetStatus(_: { api: AppApi }) {
  const fleet = useFleet();
  if (!fleet) return null;
  const attention = fleet.vehicles.filter((v) => fleet.needsAttention(v)).length;
  return (
    <span className="fleet-status">
      <span>{fleet.vehicles.length} trucks</span>
      {attention > 0 && <span className="fleet-chip fleet-chip-warn">{attention} need attention</span>}
      {fleet.error && <span className="fleet-chip fleet-chip-bad" title={fleet.error}>Data offline</span>}
    </span>
  );
}

/** Side panel: KPIs, filters and the fleet list. */
export function FleetPanel(_: { api: AppApi }) {
  const fleet = useFleet();
  if (!fleet) return null;
  const all = fleet.vehicles;
  const moving = all.filter((v) => v.status === 'driving').length;
  const late = all.filter((v) => v.eta === 'late' || v.eta === 'at-risk').length;
  const open = fleet.incidents.filter((i) => i.status !== 'Closed').length;
  const list = fleet.visible();
  const filters: [FleetFilter, string][] = [
    ['all', 'All'],
    ['moving', 'Moving'],
    ['stopped', 'Stopped'],
    ['attention', 'Attention'],
    ['flagged', 'Flagged'],
  ];
  return (
    <div className="fleet">
      <div className="fleet-kpis">
        <Kpi label="Trucks" value={all.length} />
        <Kpi label="Moving" value={moving} />
        <Kpi label="Late / at risk" value={late} tone={late ? 'warn' : undefined} />
        <Kpi label="Open incidents" value={open} tone={open ? 'bad' : undefined} />
      </div>
      {fleet.error && <p className="fleet-error">Can’t reach the telematics API: {fleet.error}</p>}
      <input className="fleet-search" type="search" placeholder="Search unit, driver or place" value={fleet.search} onChange={(e) => fleet.setSearch(e.target.value)} aria-label="Search the fleet" />
      <div className="fleet-filters" role="radiogroup" aria-label="Filter the fleet">
        {filters.map(([id, label]) => (
          <button key={id} type="button" role="radio" aria-checked={fleet.filter === id} className={`fleet-filter${fleet.filter === id ? ' is-on' : ''}`} onClick={() => fleet.setFilter(id)}>
            {label}
          </button>
        ))}
      </div>
      <ul className="fleet-list" aria-label="Trucks">
        {list.map((v) => (
          <li key={v.id}>
            <button type="button" className={`fleet-row${v.id === fleet.selectedId ? ' is-selected' : ''}`} onClick={() => select(fleet, v)}>
              <span className="fleet-dot" style={{ background: truckColor(v) }} />
              <span className="fleet-row-main">
                <span className="fleet-row-top">
                  <strong>{v.unit}</strong>
                  <span className="fleet-row-driver">{v.driver}</span>
                  {v.flag && <span className="fleet-flag" title={v.flag.reason}>Flagged</span>}
                </span>
                <span className="fleet-row-sub">
                  {v.status === 'driving' ? `${v.speedMph} mph` : STATUS_LABEL[v.status]} · {v.near}
                </span>
                {v.alerts.length > 0 && (
                  <span className="fleet-tags">
                    {v.alerts.map((a) => (
                      <span key={a} className={`fleet-tag fleet-tag-${a}`}>
                        {ALERT_LABEL[a]}
                      </span>
                    ))}
                  </span>
                )}
              </span>
            </button>
          </li>
        ))}
        {list.length === 0 && <li className="fleet-empty">{all.length ? 'No trucks match.' : 'Waiting for the first positions…'}</li>}
      </ul>
      <button type="button" className="tool fleet-home" onClick={() => mapCommands.flyTo(HOME.lon, HOME.lat, HOME.distanceKm)}>
        Show whole country
      </button>
    </div>
  );
}

function Kpi({ label, value, tone }: { label: string; value: number; tone?: 'warn' | 'bad' }) {
  return (
    <div className={`fleet-kpi${tone ? ` fleet-kpi-${tone}` : ''}`}>
      <strong>{value}</strong>
      <span>{label}</span>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------

/** Details of the selected truck, with actions. */
export function VehiclePanel({ api }: { api: AppApi }) {
  const fleet = useFleet();
  const [flagging, setFlagging] = useState(false);
  const [reason, setReason] = useState('');
  useEffect(() => {
    setFlagging(false);
    setReason('');
  }, [fleet?.selectedId]);
  if (!fleet) return null;
  const d = fleet.detail;
  const canEdit = api.permissions.canEdit();
  const form = fleet.incidentFormFor !== null && createPortal(<IncidentDialog fleet={fleet} api={api} />, document.body);
  if (!fleet.selectedId) {
    return (
      <div className="fleet">
        <p className="empty">Select a truck on the map or in the list to see its driver, load and status.</p>
        <button type="button" className="tool" disabled={!canEdit} onClick={() => fleet.openIncidentForm('')}>
          Log an incident
        </button>
        {form}
      </div>
    );
  }
  if (!d) return <p className="empty">Loading…</p>;
  const due = d.load ? Date.parse(d.load.deliveryWindow.to) : 0;
  return (
    <div className="fleet fleet-detail">
      <div className="fleet-detail-head">
        <span className="fleet-dot fleet-dot-lg" style={{ background: truckColor(d) }} />
        <div>
          <h3>
            {d.unit} <span className="fleet-muted">· {d.trailer}</span>
          </h3>
          <div>{d.driver}</div>
          <div className="fleet-muted">
            {d.status === 'driving' ? `${d.speedMph} mph, heading ${compass(d.heading)}` : STATUS_LABEL[d.status]} · {d.near}
          </div>
        </div>
        <button type="button" className="fleet-close" aria-label="Close" onClick={() => fleet.select(null)}>
          ×
        </button>
      </div>

      {d.flag && (
        <div className="fleet-banner fleet-banner-bad">
          <strong>Flagged</strong> — {d.flag.reason}
          <span className="fleet-muted">
            {' '}
            ({d.flag.by}, {dateTime(d.flag.at)})
          </span>
        </div>
      )}

      {d.load && (
        <section className="fleet-card">
          <h4>Load {d.load.id}</h4>
          <dl>
            <dt>Customer</dt>
            <dd>{d.load.customer}</dd>
            <dt>Freight</dt>
            <dd>
              {d.load.commodity}, {d.load.weightLb.toLocaleString()} lb
            </dd>
            <dt>Route</dt>
            <dd>
              {d.load.origin} → {d.load.destination}
              <div className="fleet-muted">{d.roads.join(', ')}</div>
            </dd>
            <dt>Deliver by</dt>
            <dd>
              {dateTime(d.load.deliveryWindow.from)} – {time(d.load.deliveryWindow.to)}
            </dd>
            <dt>ETA</dt>
            <dd className={`fleet-eta fleet-eta-${d.eta}`}>
              {d.status === 'loading' ? 'At the customer now' : `${dateTime(d.load.eta)} · ${d.load.milesRemaining.toLocaleString()} mi to go`}
              {d.eta === 'at-risk' && <span> — at risk ({Math.round((Date.parse(d.load.eta) - due) / 60000)} min past the window)</span>}
              {d.eta === 'late' && <span> — late</span>}
            </dd>
          </dl>
        </section>
      )}

      <section className="fleet-card">
        <h4>Driver hours (HOS)</h4>
        <Meter label="Driving left" value={d.hos.driveLeftH} max={11} unit="h" warnBelow={1} />
        <Meter label="On-duty left" value={d.hos.dutyLeftH} max={14} unit="h" warnBelow={1.5} />
        <div className="fleet-muted">Status: {d.hos.status}</div>
      </section>

      <section className="fleet-card">
        <h4>Vehicle</h4>
        <Meter label="Fuel" value={d.fuelPct} max={100} unit="%" warnBelow={20} />
        <dl>
          <dt>Odometer</dt>
          <dd>{d.odometerMi.toLocaleString()} mi</dd>
          {d.reefer && (
            <>
              <dt>Reefer</dt>
              <dd className={Math.abs(d.reefer.actualF - d.reefer.setF) > 4 ? 'fleet-bad' : ''}>
                {d.reefer.actualF}°F (set {d.reefer.setF}°F)
              </dd>
            </>
          )}
          <dt>Faults</dt>
          <dd>
            {d.faults.length === 0
              ? 'None'
              : d.faults.map((f) => (
                  <div key={f.code} className="fleet-bad">
                    {f.code} — {f.description}
                  </div>
                ))}
          </dd>
        </dl>
      </section>

      {d.recentEvents.length > 0 && (
        <section className="fleet-card">
          <h4>Recent safety events</h4>
          <ul className="fleet-mini">
            {d.recentEvents.map((e) => (
              <li key={e.id}>
                <span className={`fleet-sev fleet-sev-${e.severity}`} />
                {time(e.at)} — {e.detail}
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="fleet-actions">
        {d.flag ? (
          <button type="button" className="tool" disabled={!canEdit} onClick={() => void fleet.unflag(d.id)}>
            Remove flag
          </button>
        ) : flagging ? (
          <form
            className="fleet-flag-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (reason.trim()) void fleet.flag(d.id, reason.trim()).then((ok) => ok && setFlagging(false));
            }}
          >
            <input autoFocus value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Why? e.g. repeated harsh braking" aria-label="Reason for flagging" />
            <button type="submit" className="tool" disabled={!reason.trim()}>
              Flag
            </button>
            <button type="button" className="tool" onClick={() => setFlagging(false)}>
              Cancel
            </button>
          </form>
        ) : (
          <button type="button" className="tool" disabled={!canEdit} onClick={() => setFlagging(true)}>
            Flag vehicle
          </button>
        )}
        <button type="button" className="tool" disabled={!canEdit} onClick={() => fleet.openIncidentForm(d.id)}>
          Log incident
        </button>
        <button type="button" className="tool" disabled title="Coming later: send a new route to the driver’s in-cab device">
          Send re-route
        </button>
      </div>
      {form}
    </div>
  );
}

function Meter({ label, value, max, unit, warnBelow }: { label: string; value: number; max: number; unit: string; warnBelow: number }) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  return (
    <div className={`fleet-meter${value < warnBelow ? ' is-low' : ''}`}>
      <span>{label}</span>
      <span className="fleet-meter-bar">
        <span style={{ width: `${pct}%` }} />
      </span>
      <span>
        {value}
        {unit}
      </span>
    </div>
  );
}

const compass = (deg: number) => ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(deg / 45) % 8];

// ---------------------------------------------------------------------------------------------

/** Bottom panel: safety events, road alerts and incidents. */
export function FeedPanel({ api }: { api: AppApi }) {
  const fleet = useFleet();
  const [tab, setTab] = useState<'events' | 'alerts' | 'incidents'>('events');
  if (!fleet) return null;
  const canEdit = api.permissions.canEdit();
  return (
    <div className="fleet fleet-feed">
      <div className="fleet-tabs" role="tablist">
        {(
          [
            ['events', `Safety events (${fleet.events.length})`],
            ['alerts', `Road alerts (${fleet.alerts.length})`],
            ['incidents', `Incidents (${fleet.incidents.length})`],
          ] as const
        ).map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} className={`fleet-tab${tab === id ? ' is-on' : ''}`} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </div>
      {tab === 'events' && (
        <ul className="fleet-feed-list">
          {fleet.events.slice(0, 50).map((e) => (
            <li key={e.id}>
              <button type="button" onClick={() => select(fleet, { id: e.vehicleId, lon: e.lon, lat: e.lat })}>
                <span className={`fleet-sev fleet-sev-${e.severity}`} />
                <span className="fleet-feed-time">{time(e.at)}</span>
                <strong>{e.unit}</strong> {e.driver} — {e.detail}
                <span className="fleet-muted"> · {e.near}</span>
              </button>
            </li>
          ))}
          {fleet.events.length === 0 && <li className="fleet-empty">No safety events yet.</li>}
        </ul>
      )}
      {tab === 'alerts' && (
        <ul className="fleet-feed-list">
          {fleet.alerts.map((a) => (
            <li key={a.id}>
              <button type="button" onClick={() => mapCommands.flyTo(a.lon, a.lat, Math.max(60, a.radiusKm * 5))}>
                <span className={`fleet-alert-kind fleet-alert-${a.kind}`}>{a.kind === 'weather' ? 'Weather' : 'Traffic'}</span>
                <strong>{a.title}</strong> — {a.detail}
                <span className="fleet-muted"> · until {time(a.until)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {tab === 'incidents' && (
        <ul className="fleet-feed-list">
          {fleet.incidents.map((i) => (
            <IncidentRow key={i.id} incident={i} fleet={fleet} canEdit={canEdit} />
          ))}
          {fleet.incidents.length === 0 && <li className="fleet-empty">No incidents logged. Select a truck and use “Log incident”.</li>}
        </ul>
      )}
    </div>
  );
}

function IncidentRow({ incident: i, fleet, canEdit }: { incident: Incident; fleet: FleetClient; canEdit: boolean }) {
  return (
    <li className="fleet-incident">
      <span className={`fleet-sev fleet-sev-${i.severity === 'Low' ? 'low' : i.severity === 'Medium' ? 'medium' : 'high'}`} />
      <span className="fleet-feed-time">{dateTime(i.occurredAt)}</span>
      <strong>{i.id}</strong> {i.unit} · {i.type} ({i.severity}) — {i.location}
      <select value={i.status} disabled={!canEdit} onChange={(e) => void fleet.setIncidentStatus(i.id, e.target.value as Incident['status'])} aria-label={`Status of ${i.id}`}>
        {(['Open', 'Under review', 'Closed'] as const).map((s) => (
          <option key={s}>{s}</option>
        ))}
      </select>
    </li>
  );
}

// ---------------------------------------------------------------------------------------------

/** Incident report with the fields a carrier's safety team needs. */
function IncidentDialog({ fleet, api }: { fleet: FleetClient; api: AppApi }) {
  const vehicle = fleet.vehicles.find((v) => v.id === fleet.incidentFormFor) ?? null;
  const now = new Date();
  const localNow = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  const [form, setForm] = useState<Partial<IncidentInput> & { occurredLocal: string }>({
    vehicleId: vehicle?.id ?? '',
    occurredLocal: localNow,
    location: vehicle?.near ?? '',
    ...(vehicle ? { lon: vehicle.lon, lat: vehicle.lat } : {}),
    reportedBy: api.people.you()?.name ?? '',
    description: '',
  });
  const [touched, setTouched] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const input: Partial<IncidentInput> = { ...form, occurredAt: form.occurredLocal ? new Date(form.occurredLocal).toISOString() : '' };
  const errors = validateIncident(input);
  const show = (field: string) => (touched && errors[field] ? <span className="fleet-field-error">{errors[field]}</span> : null);
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));
  const close = () => fleet.openIncidentForm(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (Object.keys(errors).length) return;
    setSaving(true);
    setServerError(null);
    try {
      const { occurredLocal: _ignored, ...rest } = form;
      await fleet.reportIncident({ ...(rest as IncidentInput), occurredAt: input.occurredAt! });
      close();
    } catch (err) {
      setServerError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fleet-modal" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <form className="fleet-dialog" role="dialog" aria-modal="true" aria-labelledby="incident-title" onSubmit={submit} noValidate>
        <h2 id="incident-title">Log an incident</h2>
        <p className="fleet-muted">Fields marked * are required. The report is saved with your project’s data and listed under Incidents.</p>
        <div className="fleet-grid">
          <label>
            Vehicle *
            <select value={form.vehicleId} onChange={(e) => {
              const v = fleet.vehicles.find((x) => x.id === e.target.value);
              set({ vehicleId: e.target.value, ...(v ? { location: v.near, lon: v.lon, lat: v.lat } : {}) });
            }}>
              <option value="">Choose…</option>
              {fleet.vehicles.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.unit} — {v.driver}
                </option>
              ))}
            </select>
            {show('vehicleId')}
          </label>
          <label>
            When *
            <input type="datetime-local" value={form.occurredLocal} max={localNow} onChange={(e) => set({ occurredLocal: e.target.value })} />
            {show('occurredAt')}
          </label>
          <label className="fleet-span2">
            Where *
            <input value={form.location ?? ''} onChange={(e) => set({ location: e.target.value })} placeholder="Road, mile marker or nearest town" />
            {show('location')}
          </label>
          <label>
            Type *
            <select value={form.type ?? ''} onChange={(e) => set({ type: e.target.value as IncidentInput['type'] })}>
              <option value="">Choose…</option>
              {INCIDENT_TYPES.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
            {show('type')}
          </label>
          <label>
            Severity *
            <select value={form.severity ?? ''} onChange={(e) => set({ severity: e.target.value as IncidentInput['severity'] })}>
              <option value="">Choose…</option>
              {SEVERITIES.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
            {show('severity')}
          </label>
          <label className="fleet-span2">
            What happened *
            <textarea rows={3} value={form.description ?? ''} onChange={(e) => set({ description: e.target.value })} placeholder="Sequence of events, conditions, other vehicles involved" />
            {show('description')}
          </label>
          <fieldset>
            <legend>Anyone injured? *</legend>
            <label className="fleet-inline">
              <input type="radio" name="injuries" checked={form.injuries === true} onChange={() => set({ injuries: true })} /> Yes
            </label>
            <label className="fleet-inline">
              <input type="radio" name="injuries" checked={form.injuries === false} onChange={() => set({ injuries: false, injuryCount: undefined, injuryDetails: undefined })} /> No
            </label>
            {show('injuries')}
          </fieldset>
          <fieldset>
            <legend>Vehicle still drivable? *</legend>
            <label className="fleet-inline">
              <input type="radio" name="drivable" checked={form.vehicleDrivable === true} onChange={() => set({ vehicleDrivable: true })} /> Yes
            </label>
            <label className="fleet-inline">
              <input type="radio" name="drivable" checked={form.vehicleDrivable === false} onChange={() => set({ vehicleDrivable: false })} /> No
            </label>
            {show('vehicleDrivable')}
          </fieldset>
          {form.injuries && (
            <>
              <label>
                How many people *
                <input type="number" min={1} value={form.injuryCount ?? ''} onChange={(e) => set({ injuryCount: Number(e.target.value) || undefined })} />
                {show('injuryCount')}
              </label>
              <label>
                Injury details *
                <input value={form.injuryDetails ?? ''} onChange={(e) => set({ injuryDetails: e.target.value })} />
                {show('injuryDetails')}
              </label>
            </>
          )}
          <label>
            Police report number{form.type === 'Collision' || form.type === 'Injury' ? ' *' : ''}
            <input value={form.policeReport ?? ''} onChange={(e) => set({ policeReport: e.target.value })} />
            {show('policeReport')}
          </label>
          <label>
            Reported by *
            <input value={form.reportedBy ?? ''} onChange={(e) => set({ reportedBy: e.target.value })} />
            {show('reportedBy')}
          </label>
        </div>
        {serverError && <p className="fleet-error">{serverError}</p>}
        <div className="fleet-dialog-actions">
          <button type="button" className="tool" onClick={close}>
            Cancel
          </button>
          <button type="submit" className="tool is-on" disabled={saving}>
            {saving ? 'Saving…' : 'Save incident'}
          </button>
        </div>
      </form>
    </div>
  );
}
