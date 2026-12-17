/**
 * RTS-TRUCKING's practice telematics API, served at /api/scenarios/rts-trucking/…
 * It plays the part of a fleet-telematics provider: the simulated fleet (fleet.ts) runs next to these routes —
 * in apps/server when the project has one, otherwise in the browser — and the UI reads it only through them,
 * exactly as it would read a real provider's API. Flags and incidents are kept in the stack's storage.
 */
import { ScenarioHttpError, type ScenarioDataStore, type ScenarioRuntime } from '@app/core';
import { validateIncident, type Incident, type IncidentInput, type VehicleFlag } from '../src/types';
import { Fleet } from './fleet';

let fleet: Fleet | null = null;
/** The simulation, created on first use (routes can be called before `start`). */
function getFleet(): Fleet {
  fleet ??= new Fleet();
  return fleet;
}

async function flags(data: ScenarioDataStore): Promise<Map<string, VehicleFlag>> {
  const list = await data.list<VehicleFlag & { vehicleId: string }>('flags');
  return new Map(list.map((f) => [f.vehicleId, { reason: f.reason, by: f.by, at: f.at }]));
}

function vehicleOr404(id: string) {
  const t = getFleet().get(id);
  if (!t) throw new ScenarioHttpError(404, `No vehicle ${id}.`);
  return t;
}

const runtime: ScenarioRuntime = {
  id: 'rts-trucking',
  // The fleet must run where the API is served, not where the scene lives.
  startWith: 'api',
  routes: [
    {
      method: 'GET',
      path: 'vehicles',
      handler: async (_req, ctx) => {
        const f = getFleet();
        const flagged = await flags(ctx.data);
        return { at: new Date(f.now).toISOString(), vehicles: f.trucks.map((t) => ({ ...f.summary(t), flag: flagged.get(t.id) ?? null })) };
      },
    },
    {
      method: 'GET',
      path: 'vehicles/:id',
      handler: async (req, ctx) => {
        const t = vehicleOr404(req.params.id!);
        return { ...getFleet().detail(t), flag: (await flags(ctx.data)).get(t.id) ?? null };
      },
    },
    {
      method: 'POST',
      path: 'vehicles/:id/flag',
      handler: async (req, ctx) => {
        const t = vehicleOr404(req.params.id!);
        const reason = String((req.body as { reason?: string } | undefined)?.reason ?? '').trim();
        if (!reason) throw new ScenarioHttpError(400, 'Give a reason for flagging this vehicle.');
        const flag: VehicleFlag & { vehicleId: string } = { vehicleId: t.id, reason, by: req.user?.name ?? 'Dispatcher', at: new Date().toISOString() };
        await ctx.data.put('flags', t.id, flag);
        return flag;
      },
    },
    {
      method: 'DELETE',
      path: 'vehicles/:id/flag',
      handler: async (req, ctx) => {
        await ctx.data.remove('flags', vehicleOr404(req.params.id!).id);
        return { ok: true };
      },
    },
    {
      method: 'POST',
      path: 'vehicles/:id/reroute',
      handler: () => {
        // A real system would send the new route to the driver's in-cab device and wait for them to accept it.
        throw new ScenarioHttpError(501, 'Sending a re-route to the driver is not available in this demo yet.');
      },
    },
    {
      method: 'GET',
      path: 'events',
      handler: (req) => {
        const since = req.query.since ? Date.parse(req.query.since) : 0;
        return { events: getFleet().events.filter((e) => Date.parse(e.at) > since).slice(0, 100) };
      },
    },
    { method: 'GET', path: 'alerts', handler: () => ({ alerts: getFleet().alerts }) },
    {
      method: 'GET',
      path: 'incidents',
      handler: async (_req, ctx) => ({ incidents: (await ctx.data.list<Incident>('incidents')).sort((a, b) => b.createdAt.localeCompare(a.createdAt)) }),
    },
    {
      method: 'POST',
      path: 'incidents',
      handler: async (req, ctx) => {
        const input = (req.body ?? {}) as Partial<IncidentInput>;
        const errors = validateIncident(input);
        if (Object.keys(errors).length) throw new ScenarioHttpError(400, Object.values(errors).join(' '));
        const t = vehicleOr404(input.vehicleId!);
        const id = `INC-${Date.now().toString(36).toUpperCase()}`;
        const incident: Incident = { ...(input as IncidentInput), id, unit: t.unit, driver: t.driver, createdAt: new Date().toISOString(), status: 'Open' };
        await ctx.data.put('incidents', id, incident);
        return incident;
      },
    },
    {
      method: 'PUT',
      path: 'incidents/:id',
      handler: async (req, ctx) => {
        const existing = await ctx.data.get<Incident>('incidents', req.params.id!);
        if (!existing) throw new ScenarioHttpError(404, 'No such incident.');
        const status = (req.body as { status?: Incident['status'] } | undefined)?.status;
        if (!status || !['Open', 'Under review', 'Closed'].includes(status)) throw new ScenarioHttpError(400, 'Status must be Open, Under review or Closed.');
        const updated = { ...existing, status };
        await ctx.data.put('incidents', existing.id, updated);
        return updated;
      },
    },
  ],
  start: (ctx) => {
    const f = getFleet();
    let last = Date.now();
    const timer = setInterval(() => {
      const now = Date.now();
      f.step((now - last) / 1000);
      last = now;
    }, 1000);
    ctx.log(`Fleet simulation running: ${f.trucks.length} trucks on ${f.net.nodes.length} Interstate junctions.`);
    return () => clearInterval(timer);
  },
};

export default runtime;
