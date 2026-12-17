import type { AppApi } from '@app/core';
import type { Incident, IncidentInput, RoadAlert, SafetyEvent, VehicleDetail, VehicleFlag, VehicleSummary } from './types';

const ID = 'rts-trucking';

export type FleetFilter = 'all' | 'moving' | 'stopped' | 'attention' | 'flagged';

/**
 * RTS-TRUCKING in this browser: polls the practice telematics API (wherever the stack serves it) and keeps
 * what the panels and the map show. Positions are smoothed between polls.
 */
export class FleetClient {
  vehicles: VehicleSummary[] = [];
  /** Previous positions, for smooth movement between polls. */
  private before = new Map<string, VehicleSummary>();
  receivedAt = 0;
  interval = 2000;
  serverTime = '';
  alerts: RoadAlert[] = [];
  events: SafetyEvent[] = [];
  incidents: Incident[] = [];
  selectedId: string | null = null;
  detail: VehicleDetail | null = null;
  filter: FleetFilter = 'all';
  search = '';
  error: string | null = null;
  incidentFormFor: string | null = null;
  private timers: ReturnType<typeof setInterval>[] = [];
  private listeners = new Set<() => void>();
  private version = 0;

  constructor(private readonly api: AppApi) {}

  start() {
    const every = (ms: number, fn: () => Promise<void>) => {
      void fn();
      this.timers.push(setInterval(() => void fn(), ms));
    };
    every(this.interval, () => this.loadVehicles());
    every(this.interval, () => this.loadDetail());
    every(5000, () => this.loadEvents());
    every(15000, () => this.loadAlerts());
    every(15000, () => this.loadIncidents());
    return () => this.timers.forEach(clearInterval);
  }

  private async call<T>(fn: () => Promise<T>): Promise<T | null> {
    try {
      const result = await fn();
      if (this.error) {
        this.error = null;
        this.notify();
      }
      return result;
    } catch (err) {
      this.error = err instanceof Error ? err.message : String(err);
      this.notify();
      return null;
    }
  }

  private async loadVehicles() {
    const r = await this.call(() => this.api.scenarioApi.get<{ at: string; vehicles: VehicleSummary[] }>(ID, 'vehicles'));
    if (!r) return;
    this.before = new Map(this.vehicles.map((v) => [v.id, v]));
    this.vehicles = r.vehicles;
    this.serverTime = r.at;
    this.receivedAt = performance.now();
    this.notify();
  }

  private async loadDetail() {
    const id = this.selectedId;
    if (!id) return;
    const d = await this.call(() => this.api.scenarioApi.get<VehicleDetail>(ID, `vehicles/${id}`));
    if (d && this.selectedId === id) {
      this.detail = d;
      this.notify();
    }
  }

  private async loadEvents() {
    const r = await this.call(() => this.api.scenarioApi.get<{ events: SafetyEvent[] }>(ID, 'events'));
    if (r) {
      const known = new Set(this.events.map((e) => e.id));
      const fresh = r.events.filter((e) => !known.has(e.id));
      if (this.events.length && fresh.length) {
        for (const e of fresh.slice(0, 3)) this.api.log(`Safety event: ${e.unit} (${e.driver}) — ${e.detail}, ${e.near}`, ID);
      }
      this.events = r.events;
      this.notify();
    }
  }

  private async loadAlerts() {
    const r = await this.call(() => this.api.scenarioApi.get<{ alerts: RoadAlert[] }>(ID, 'alerts'));
    if (r) {
      this.alerts = r.alerts;
      this.notify();
    }
  }

  async loadIncidents() {
    const r = await this.call(() => this.api.scenarioApi.get<{ incidents: Incident[] }>(ID, 'incidents'));
    if (r) {
      this.incidents = r.incidents;
      this.notify();
    }
  }

  // ---------- actions ----------

  select(id: string | null) {
    if (id === this.selectedId) return;
    this.selectedId = id;
    this.detail = null;
    this.notify();
    void this.loadDetail();
  }

  setFilter(f: FleetFilter) {
    this.filter = f;
    this.notify();
  }

  setSearch(s: string) {
    this.search = s;
    this.notify();
  }

  async flag(id: string, reason: string) {
    const r = await this.call(() => this.api.scenarioApi.call<VehicleFlag>(ID, 'POST', `vehicles/${id}/flag`, { reason }));
    if (r) {
      const v = this.vehicles.find((x) => x.id === id);
      this.api.log(`Flagged ${v?.unit ?? id}: ${reason}`, ID);
      await Promise.all([this.loadVehicles(), this.loadDetail()]);
    }
    return !!r;
  }

  async unflag(id: string) {
    const r = await this.call(() => this.api.scenarioApi.call(ID, 'DELETE', `vehicles/${id}/flag`));
    if (r) await Promise.all([this.loadVehicles(), this.loadDetail()]);
  }

  /** Returns the saved incident, or throws with the API's message. */
  async reportIncident(input: IncidentInput): Promise<Incident> {
    const incident = await this.api.scenarioApi.call<Incident>(ID, 'POST', 'incidents', input);
    this.api.log(`Incident ${incident.id} logged for ${incident.unit}: ${incident.type} (${incident.severity}).`, ID);
    await this.loadIncidents();
    return incident;
  }

  async setIncidentStatus(id: string, status: Incident['status']) {
    await this.call(() => this.api.scenarioApi.call(ID, 'PUT', `incidents/${id}`, { status }));
    await this.loadIncidents();
  }

  openIncidentForm(vehicleId: string | null) {
    this.incidentFormFor = vehicleId;
    this.notify();
  }

  // ---------- reading ----------

  /** Vehicles with positions smoothed between the last two polls. */
  smoothed(now: number): VehicleSummary[] {
    const t = Math.min(1, (now - this.receivedAt) / this.interval);
    return this.vehicles.map((v) => {
      const p = this.before.get(v.id);
      if (!p || t >= 1) return v;
      return { ...v, lon: p.lon + (v.lon - p.lon) * t, lat: p.lat + (v.lat - p.lat) * t };
    });
  }

  needsAttention(v: VehicleSummary) {
    return !!v.flag || v.alerts.some((a) => a === 'late' || a === 'late-risk' || a === 'hos-low' || a === 'fault' || a === 'temp' || a === 'speeding');
  }

  visible(): VehicleSummary[] {
    const q = this.search.trim().toLowerCase();
    return this.vehicles.filter((v) => {
      if (q && !`${v.unit} ${v.driver} ${v.near}`.toLowerCase().includes(q)) return false;
      if (this.filter === 'moving') return v.status === 'driving';
      if (this.filter === 'stopped') return v.status !== 'driving';
      if (this.filter === 'attention') return this.needsAttention(v);
      if (this.filter === 'flagged') return !!v.flag;
      return true;
    });
  }

  subscribe = (l: () => void) => {
    this.listeners.add(l);
    return () => {
      this.listeners.delete(l);
    };
  };

  getVersion = () => this.version;

  private notify() {
    this.version++;
    for (const l of [...this.listeners]) l();
  }
}

let current: FleetClient | null = null;

export function startFleet(api: AppApi): () => void {
  current = new FleetClient(api);
  const stop = current.start();
  return () => {
    stop();
    current = null;
  };
}

export function getFleet(): FleetClient | null {
  return current;
}
