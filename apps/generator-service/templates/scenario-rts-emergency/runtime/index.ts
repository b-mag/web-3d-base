/**
 * RTS-EMERGENCY's practice situation feed, at /api/scenarios/rts-emergency/…
 * It stands in for the many live sources an emergency operations centre pulls together (weather, river gauges,
 * flood mapping, road closures, power outages, shelter counts, 911 rescue requests, aircraft positions). It runs
 * next to its routes: in apps/server when the project has one, otherwise in the browser. The plan itself (routes,
 * areas, times, altitudes) lives in the scene, so it is saved, undoable and shared like any other edit.
 */
import { ScenarioHttpError, type ScenarioRuntime } from '@app/core';
import type { RescueRequest } from '../src/types';
import { defaultPlan, SituationSim } from './situation';

let sim: SituationSim | null = null;
const getSim = () => (sim ??= new SituationSim());

const runtime: ScenarioRuntime = {
  id: 'rts-emergency',
  startWith: 'api',
  routes: [
    { method: 'GET', path: 'situation', handler: () => getSim().snapshot() },
    { method: 'GET', path: 'plan-template', handler: () => ({ missions: defaultPlan(Date.now()) }) },
    {
      method: 'POST',
      path: 'rescues/:id',
      handler: (req) => {
        const status = (req.body as { status?: RescueRequest['status'] } | undefined)?.status;
        if (!status || !['Open', 'Assigned', 'Rescued'].includes(status)) throw new ScenarioHttpError(400, 'Status must be Open, Assigned or Rescued.');
        const q = getSim().setRescueStatus(req.params.id!, status);
        if (!q) throw new ScenarioHttpError(404, 'No such rescue request.');
        return q;
      },
    },
    {
      method: 'POST',
      path: 'surprise',
      handler: () => {
        // For demos and drills: make something happen now.
        getSim().surprise();
        return getSim().events[0];
      },
    },
  ],
  start: (ctx) => {
    const s = getSim();
    let last = Date.now();
    const timer = setInterval(() => {
      const now = Date.now();
      s.step((now - last) / 1000);
      last = now;
    }, 1000);
    ctx.log(`Situation feed running: ${s.snapshot().storm.name}.`);
    return () => clearInterval(timer);
  },
};

export default runtime;
