/**
 * The practice "situation feed" behind RTS-EMERGENCY: the aftermath of a fictional hurricane on the Texas–Louisiana
 * Gulf Coast. Weather bands drift through, flood water spreads, river gauges rise and fall, shelters fill, rescue
 * requests come in, and every few minutes something unexpected happens (a levee breach, a road washout, an
 * aircraft out of service…) that forces the plan to change. Places are real towns; everything else is fictional.
 */
import type { Asset, Closure, Depot, FloodArea, Gauge, LonLat, Outage, RescueRequest, Shelter, Situation, SituationEvent, Track, WeatherCell } from '../src/types';

export const SITUATION = {
  stormName: 'Hurricane Delia (fictional)',
  /** Real-time seconds between surprise events (random within the range). */
  eventEverySeconds: [120, 240] as [number, number],
};

type Rng = () => number;
function rng(seed: number): Rng {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const TOWNS: Record<string, LonLat> = {
  'Lake Charles': [-93.217, 30.226],
  Sulphur: [-93.377, 30.236],
  Westlake: [-93.253, 30.242],
  Cameron: [-93.325, 29.797],
  Hackberry: [-93.405, 29.996],
  Vinton: [-93.581, 30.191],
  Orange: [-93.736, 30.093],
  'Bridge City': [-93.846, 30.02],
  'Port Arthur': [-93.929, 29.885],
  Beaumont: [-94.101, 30.08],
  Vidor: [-94.015, 30.131],
  Jennings: [-92.657, 30.222],
  Iowa: [-93.013, 30.236],
  'Lake Arthur': [-92.684, 30.081],
  'Grand Chenier': [-92.968, 29.773],
  DeRidder: [-93.289, 30.846],
  Lafayette: [-92.02, 30.224],
};

const ASSETS: Omit<Asset, 'status'>[] = [
  { id: 'rescue-1', name: 'Air Rescue 1', kind: 'helicopter', base: 'Lake Charles staging', baseAt: [-93.223, 30.126] },
  { id: 'rescue-2', name: 'Air Rescue 2', kind: 'helicopter', base: 'Lake Charles staging', baseAt: [-93.223, 30.126] },
  { id: 'rescue-3', name: 'Air Rescue 3', kind: 'helicopter', base: 'Beaumont staging', baseAt: [-94.02, 29.951] },
  { id: 'medevac-1', name: 'Medevac 1', kind: 'helicopter', base: 'Lafayette', baseAt: [-91.988, 30.205] },
  { id: 'airlift-1', name: 'Airlift 1', kind: 'airplane', base: 'Lafayette', baseAt: [-91.988, 30.205] },
  { id: 'uas-1', name: 'Survey UAS 1', kind: 'drone', base: 'Sulphur', baseAt: [-93.36, 30.2] },
  { id: 'uas-2', name: 'Survey UAS 2', kind: 'drone', base: 'Orange', baseAt: [-93.75, 30.07] },
  { id: 'convoy-a', name: 'Convoy A (water)', kind: 'truck', base: 'Lafayette depot', baseAt: [-92.05, 30.2] },
  { id: 'convoy-b', name: 'Convoy B (generators)', kind: 'truck', base: 'Beaumont depot', baseAt: [-94.13, 30.09] },
  { id: 'boat-1', name: 'Swift Water Boat 1', kind: 'boat', base: 'Westlake', baseAt: [-93.25, 30.24] },
  { id: 'boat-2', name: 'Swift Water Boat 2', kind: 'boat', base: 'Vinton', baseAt: [-93.58, 30.18] },
];

const around = (c: LonLat, r: Rng, km: number): LonLat => [c[0] + ((r() - 0.5) * km * 2) / (111 * Math.cos((c[1] * Math.PI) / 180)), c[1] + ((r() - 0.5) * km * 2) / 111];

function blob(c: LonLat, rx: number, ry: number, r: Rng, n = 14): LonLat[] {
  const out: LonLat[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const k = 0.7 + r() * 0.5;
    out.push([c[0] + Math.cos(a) * rx * k, c[1] + Math.sin(a) * ry * k]);
  }
  return out;
}

const PEOPLE_NOTES = ['Family of four on roof', 'Elderly resident, needs oxygen', 'Water rising inside home', 'Stranded vehicle in flood water', 'Nursing home, 12 residents', 'Pets and owner on porch roof', 'Injured adult, cannot walk', 'Mobile home park flooding'];

export class SituationSim {
  private readonly r: Rng;
  now: number;
  private nextEventAt: number;
  private counter = 0;
  private readonly unavailable = new Map<string, { until: number; reason: string }>();
  tracks: Track[] = [];
  weather: WeatherCell[] = [];
  floods: FloodArea[] = [];
  gauges: Gauge[] = [];
  closures: Closure[] = [];
  outages: Outage[] = [];
  shelters: Shelter[] = [];
  rescues: RescueRequest[] = [];
  depots: Depot[] = [];
  events: SituationEvent[] = [];
  readonly landfall: string;

  constructor(seed = 917, now = Date.now()) {
    this.r = rng(seed);
    this.now = now;
    this.landfall = new Date(now - 30 * 3600_000).toISOString();
    const r = this.r;
    this.nextEventAt = now + 45_000;

    this.floods = [
      { id: 'f-calcasieu', name: 'Calcasieu River overflow', polygon: blob([-93.29, 30.12], 0.08, 0.06, r), depthFt: 4, trend: 'Rising' },
      { id: 'f-cameron', name: 'Cameron storm surge', polygon: blob([-93.33, 29.83], 0.16, 0.06, r), depthFt: 6, trend: 'Falling' },
      { id: 'f-sabine', name: 'Sabine River backwater', polygon: blob([-93.77, 30.05], 0.06, 0.07, r), depthFt: 3, trend: 'Rising' },
      { id: 'f-port-arthur', name: 'Port Arthur street flooding', polygon: blob([-93.95, 29.9], 0.05, 0.035, r), depthFt: 2, trend: 'Steady' },
    ];
    this.gauges = [
      { id: 'g1', name: 'Calcasieu River at Lake Charles', lon: -93.24, lat: 30.23, stageFt: 9.8, floodStageFt: 5, trend: 'Rising' },
      { id: 'g2', name: 'Sabine River near Orange', lon: -93.71, lat: 30.1, stageFt: 6.1, floodStageFt: 4, trend: 'Rising' },
      { id: 'g3', name: 'Neches River at Beaumont', lon: -94.08, lat: 30.08, stageFt: 4.2, floodStageFt: 5, trend: 'Steady' },
      { id: 'g4', name: 'Mermentau River at Lake Arthur', lon: -92.68, lat: 30.08, stageFt: 5.4, floodStageFt: 4.5, trend: 'Falling' },
      { id: 'g5', name: 'Calcasieu Ship Channel at Hackberry', lon: -93.36, lat: 30.0, stageFt: 3.9, floodStageFt: 3.5, trend: 'Steady' },
    ];
    this.closures = [
      { id: 'c1', road: 'I-10 eastbound at the Calcasieu River bridge', lon: -93.26, lat: 30.235, reason: 'Bridge inspection after storm' },
      { id: 'c2', road: 'LA-27 south of Sulphur', lon: -93.38, lat: 30.05, reason: 'Water over road' },
      { id: 'c3', road: 'TX-87 at Bridge City', lon: -93.85, lat: 30.01, reason: 'Debris' },
    ];
    this.outages = Object.entries({ 'Lake Charles': 0.82, Sulphur: 0.74, Cameron: 0.99, Orange: 0.61, 'Port Arthur': 0.55, Beaumont: 0.33, Jennings: 0.28, Vinton: 0.7 }).map(([town, pct], i) => ({
      id: `o${i}`,
      area: town,
      lon: TOWNS[town]![0],
      lat: TOWNS[town]![1],
      radiusKm: 8 + pct * 10,
      customersOut: Math.round((4000 + r() * 30000) * pct),
      pct: Math.round(pct * 100),
    }));
    this.shelters = [
      { id: 's1', name: 'Civic Center shelter — Lake Charles', lon: -93.22, lat: 30.235, capacity: 1200, occupancy: 870, status: 'Open' },
      { id: 's2', name: 'High school gym — Sulphur', lon: -93.37, lat: 30.24, capacity: 450, occupancy: 410, status: 'Open' },
      { id: 's3', name: 'Convention center — Beaumont', lon: -94.1, lat: 30.085, capacity: 1500, occupancy: 640, status: 'Open' },
      { id: 's4', name: 'Fairgrounds — Jennings', lon: -92.66, lat: 30.23, capacity: 600, occupancy: 220, status: 'Open' },
      { id: 's5', name: 'Church hall — Vinton', lon: -93.58, lat: 30.19, capacity: 180, occupancy: 175, status: 'Open' },
      { id: 's6', name: 'Arena — Lafayette', lon: -92.03, lat: 30.21, capacity: 2500, occupancy: 900, status: 'Open' },
    ];
    this.depots = [
      { id: 'd1', name: 'Lafayette staging depot', lon: -92.05, lat: 30.2, water: 42000, meals: 30000, tarps: 2500, generators: 60 },
      { id: 'd2', name: 'Beaumont depot', lon: -94.13, lat: 30.09, water: 18000, meals: 12000, tarps: 900, generators: 22 },
      { id: 'd3', name: 'Lake Charles point of distribution', lon: -93.2, lat: 30.2, water: 3500, meals: 2600, tarps: 150, generators: 2 },
    ];
    this.weather = [
      { id: 'w1', kind: 'Rain band', lon: -93.9, lat: 29.7, radiusKm: 35, topFt: 25000, intensity: 'Moderate', movingDeg: 30, speedKt: 18 },
      { id: 'w2', kind: 'Storm cell', lon: -93.0, lat: 29.9, radiusKm: 12, topFt: 38000, intensity: 'Heavy', movingDeg: 45, speedKt: 22 },
    ];
    for (let i = 0; i < 9; i++) this.rescues.push(this.rescue(around(TOWNS[['Lake Charles', 'Sulphur', 'Cameron', 'Orange', 'Port Arthur', 'Hackberry', 'Vinton'][i % 7]!]!, r, 6)));
    this.tracks = [
      { id: 'news-12', callsign: 'News 12 helicopter', kind: 'helicopter', lon: -93.5, lat: 30.15, altFt: 1200, heading: 90, speedKt: 80, note: 'Media flight' },
      { id: 'lifeline', callsign: 'Lifeline 4 (hospital)', kind: 'helicopter', lon: -93.0, lat: 30.3, altFt: 1500, heading: 250, speedKt: 120, note: 'Hospital transfer' },
      { id: 'utility-1', callsign: 'Power line patrol', kind: 'helicopter', lon: -93.7, lat: 30.3, altFt: 500, heading: 180, speedKt: 60, note: 'Utility survey' },
      { id: 'airliner', callsign: 'SKY 2210', kind: 'airplane', lon: -94.5, lat: 30.6, altFt: 21000, heading: 75, speedKt: 380, note: 'Airline, overflight' },
    ];
  }

  private id(prefix: string) {
    return `${prefix}${++this.counter}`;
  }

  private rescue(at: LonLat): RescueRequest {
    const r = this.r;
    const pr = r();
    return {
      id: this.id('r'),
      lon: at[0],
      lat: at[1],
      people: 1 + Math.floor(r() * 6),
      priority: pr < 0.25 ? 'Life threat' : pr < 0.7 ? 'Urgent' : 'Routine',
      status: 'Open',
      reportedAt: new Date(this.now - r() * 3600_000).toISOString(),
      note: PEOPLE_NOTES[Math.floor(r() * PEOPLE_NOTES.length)]!,
    };
  }

  private event(e: Omit<SituationEvent, 'id' | 'at'>) {
    this.events.unshift({ ...e, id: this.id('e'), at: new Date(this.now).toISOString() });
    this.events = this.events.slice(0, 100);
  }

  /** Something unexpected that should make planners change the plan. */
  surprise() {
    const r = this.r;
    const kinds = ['levee-breach', 'rescue-cluster', 'storm-band', 'road-washout', 'shelter-full', 'mechanical', 'unknown-drone'] as const;
    const kind = kinds[Math.floor(r() * kinds.length)]!;
    const town = Object.keys(TOWNS).filter((t) => !['Lafayette', 'DeRidder', 'Beaumont'].includes(t))[Math.floor(r() * 12)] ?? 'Sulphur';
    const at = around(TOWNS[town]!, r, 5);
    if (kind === 'levee-breach') {
      this.floods.push({ id: this.id('f'), name: `Levee breach near ${town}`, polygon: blob(at, 0.04, 0.03, r), depthFt: 5, trend: 'Rising' });
      for (let i = 0; i < 4; i++) this.rescues.push({ ...this.rescue(around(at, r, 3)), priority: 'Life threat', reportedAt: new Date(this.now).toISOString() });
      this.event({ kind, title: `Levee breach near ${town}`, detail: 'Water spreading fast; four new life-threat rescue requests.', lon: at[0], lat: at[1], severity: 'critical' });
    } else if (kind === 'rescue-cluster') {
      const n = 3 + Math.floor(r() * 4);
      for (let i = 0; i < n; i++) this.rescues.push({ ...this.rescue(around(at, r, 4)), reportedAt: new Date(this.now).toISOString() });
      this.event({ kind, title: `${n} new rescue requests near ${town}`, detail: '911 calls from a flooded neighbourhood.', lon: at[0], lat: at[1], severity: 'warning' });
    } else if (kind === 'storm-band') {
      const start: LonLat = [-94.2 + r() * 1.2, 29.55];
      this.weather.push({ id: this.id('w'), kind: 'Storm cell', lon: start[0], lat: start[1], radiusKm: 10 + r() * 10, topFt: 32000 + r() * 12000, intensity: 'Heavy', movingDeg: 15 + r() * 40, speedKt: 18 + r() * 12 });
      this.event({ kind, title: 'New storm cell moving onshore', detail: 'Lightning and gusts to 50 kt; check air routes in its path.', lon: start[0], lat: start[1], severity: 'warning' });
    } else if (kind === 'road-washout') {
      const road = ['I-10 near Vinton', 'US-90 west of Lake Charles', 'LA-14 at Lake Arthur', 'TX-73 near Port Arthur', 'LA-27 at Hackberry'][Math.floor(r() * 5)]!;
      const roadAt = { 'I-10 near Vinton': [-93.58, 30.19], 'US-90 west of Lake Charles': [-93.3, 30.2], 'LA-14 at Lake Arthur': [-92.68, 30.08], 'TX-73 near Port Arthur': [-94.0, 29.92], 'LA-27 at Hackberry': [-93.4, 30.0] }[road] as LonLat;
      this.closures.push({ id: this.id('c'), road, lon: roadAt[0], lat: roadAt[1], reason: 'Road washed out' });
      this.event({ kind, title: `Road washed out: ${road}`, detail: 'Re-route any convoys using this road.', lon: roadAt[0], lat: roadAt[1], severity: 'warning' });
    } else if (kind === 'shelter-full') {
      const open = this.shelters.filter((s) => s.status === 'Open');
      const s = open[Math.floor(r() * open.length)];
      if (s) {
        s.occupancy = s.capacity;
        s.status = 'Full';
        this.event({ kind, title: `Shelter full: ${s.name}`, detail: 'Send new evacuees elsewhere; consider opening another site.', lon: s.lon, lat: s.lat, severity: 'warning' });
      }
    } else if (kind === 'mechanical') {
      const candidates = ASSETS.filter((a) => !this.unavailable.has(a.id) && a.kind !== 'truck');
      const a = candidates[Math.floor(r() * candidates.length)];
      if (a) {
        const reason = a.kind === 'drone' ? 'Lost link, returned to base' : a.kind === 'boat' ? 'Outboard motor failure' : 'Chip light, precautionary landing';
        this.unavailable.set(a.id, { until: this.now + 30 * 60_000, reason });
        this.event({ kind, title: `${a.name} out of service`, detail: `${reason}. Reassign its mission.`, lon: a.baseAt[0], lat: a.baseAt[1], severity: 'critical' });
      }
    } else {
      this.tracks.push({ id: this.id('u'), callsign: 'Unknown drone', kind: 'unknown', lon: at[0], lat: at[1], altFt: 300, heading: r() * 360, speedKt: 25, note: 'Not in the plan; may conflict with rescue flights' });
      this.event({ kind, title: `Unauthorized drone near ${town}`, detail: 'Unknown operator at 300 ft; warn air crews in the area.', lon: at[0], lat: at[1], severity: 'warning' });
    }
  }

  step(seconds: number) {
    const dt = seconds;
    this.now += dt * 1000;
    const r = this.r;
    const move = (lon: number, lat: number, deg: number, kt: number): LonLat => {
      const km = (kt * 1.852 * dt) / 3600;
      const a = (deg * Math.PI) / 180;
      return [lon + (Math.sin(a) * km) / (111 * Math.cos((lat * Math.PI) / 180)), lat + (Math.cos(a) * km) / 111];
    };
    for (const w of this.weather) [w.lon, w.lat] = move(w.lon, w.lat, w.movingDeg, w.speedKt);
    this.weather = this.weather.filter((w) => w.lat < 31.2 && w.lon < -91.5);
    if (this.weather.length < 2) this.weather.push({ id: this.id('w'), kind: 'Rain band', lon: -94.3 + r() * 1.5, lat: 29.5, radiusKm: 25 + r() * 25, topFt: 22000, intensity: 'Moderate', movingDeg: 25 + r() * 30, speedKt: 15 });
    for (const t of this.tracks) {
      [t.lon, t.lat] = move(t.lon, t.lat, t.heading, t.speedKt);
      if (t.kind !== 'airplane' && r() < dt / 90) t.heading = (t.heading + 90 + r() * 180) % 360;
      // Keep local traffic inside the area.
      if (t.lon < -94.4 || t.lon > -92.3 || t.lat < 29.6 || t.lat > 30.6) {
        if (t.kind === 'airplane') [t.lon, t.lat] = [-94.6, 30.4 + r() * 0.4];
        else t.heading = (t.heading + 180) % 360;
      }
    }
    for (const g of this.gauges) {
      const d = g.trend === 'Rising' ? 0.08 : g.trend === 'Falling' ? -0.06 : 0;
      g.stageFt = Math.max(0, g.stageFt + ((d + (r() - 0.5) * 0.02) * dt) / 60);
      if (r() < dt / 1800) g.trend = (['Rising', 'Steady', 'Falling'] as const)[Math.floor(r() * 3)]!;
    }
    for (const f of this.floods) {
      if (f.trend === 'Steady') continue;
      const k = 1 + ((f.trend === 'Rising' ? 0.0004 : -0.0003) * dt) / 10;
      const cx = f.polygon.reduce((a, p) => a + p[0], 0) / f.polygon.length;
      const cy = f.polygon.reduce((a, p) => a + p[1], 0) / f.polygon.length;
      f.polygon = f.polygon.map(([x, y]) => [cx + (x - cx) * k, cy + (y - cy) * k]);
    }
    for (const s of this.shelters) {
      if (s.status !== 'Open') continue;
      if (r() < dt / 20) s.occupancy = Math.min(s.capacity, s.occupancy + 1 + Math.floor(r() * 4));
      if (s.occupancy >= s.capacity) s.status = 'Full';
    }
    for (const o of this.outages) if (r() < dt / 60) o.customersOut = Math.max(0, o.customersOut - Math.floor(r() * 40));
    for (const [id, u] of this.unavailable) if (u.until < this.now) this.unavailable.delete(id);
    if (r() < dt / 150) {
      const town = ['Lake Charles', 'Sulphur', 'Orange', 'Port Arthur', 'Cameron'][Math.floor(r() * 5)]!;
      this.rescues.push({ ...this.rescue(around(TOWNS[town]!, r, 6)), reportedAt: new Date(this.now).toISOString() });
    }
    this.rescues = this.rescues.filter((q) => q.status !== 'Rescued' || this.now - Date.parse(q.reportedAt) < 3 * 3600_000).slice(-80);
    if (this.now >= this.nextEventAt) {
      this.surprise();
      const [a, b] = SITUATION.eventEverySeconds;
      this.nextEventAt = this.now + (a + r() * (b - a)) * 1000;
    }
  }

  setRescueStatus(id: string, status: RescueRequest['status']): RescueRequest | null {
    const q = this.rescues.find((x) => x.id === id);
    if (!q) return null;
    q.status = status;
    return q;
  }

  snapshot(): Situation {
    return {
      at: new Date(this.now).toISOString(),
      storm: { name: SITUATION.stormName, landfall: this.landfall },
      assets: ASSETS.map((a) => {
        const u = this.unavailable.get(a.id);
        return u ? { ...a, status: 'Unavailable' as const, reason: u.reason } : { ...a, status: 'Available' as const };
      }),
      tracks: this.tracks,
      weather: this.weather,
      floods: this.floods,
      gauges: this.gauges.map((g) => ({ ...g, stageFt: Math.round(g.stageFt * 10) / 10 })),
      closures: this.closures,
      outages: this.outages,
      shelters: this.shelters,
      rescues: this.rescues,
      depots: this.depots,
      events: this.events,
    };
  }
}

/** The opening plan, so the scenario starts with something to look at (with two conflicts to resolve). */
export function defaultPlan(now: number) {
  const h = (n: number) => new Date(now + n * 3600_000).toISOString();
  return [
    { name: 'Route Hawk', type: 'air-route', use: 'Search and rescue', asset: 'rescue-1', floorFt: 500, ceilingFt: 1500, widthNm: 1, start: h(-1), end: h(5), status: 'Active', points: [[-93.223, 30.126], [-93.3, 30.05], [-93.38, 29.95], [-93.33, 29.8]] },
    { name: 'Route Eagle', type: 'air-route', use: 'Search and rescue', asset: 'rescue-3', floorFt: 800, ceilingFt: 2000, widthNm: 1, start: h(0), end: h(6), status: 'Approved', points: [[-94.02, 29.951], [-93.9, 30.0], [-93.75, 30.06], [-93.5, 30.08], [-93.3, 30.06]] },
    { name: 'Route Parrot', type: 'air-route', use: 'Supply delivery', asset: 'airlift-1', floorFt: 3000, ceilingFt: 5000, widthNm: 2, start: h(1), end: h(3), status: 'Planned', points: [[-91.988, 30.205], [-92.6, 30.22], [-93.2, 30.2]] },
    { name: 'Medevac Corridor', type: 'air-route', use: 'Medical evacuation', asset: 'medevac-1', floorFt: 1000, ceilingFt: 2500, widthNm: 1, start: h(-0.5), end: h(8), status: 'Active', points: [[-91.988, 30.205], [-92.66, 30.23], [-93.22, 30.235]] },
    { name: 'Survey Area North', type: 'drone-area', use: 'Damage survey', asset: 'uas-1', floorFt: 0, ceilingFt: 400, widthNm: 0, start: h(0), end: h(4), status: 'Approved', points: [[-93.42, 30.27], [-93.2, 30.28], [-93.18, 30.18], [-93.43, 30.17]] },
    { name: 'Survey Area Sabine', type: 'drone-area', use: 'Damage survey', asset: 'uas-2', floorFt: 0, ceilingFt: 400, widthNm: 0, start: h(2), end: h(6), status: 'Planned', points: [[-93.86, 30.13], [-93.68, 30.13], [-93.68, 30.0], [-93.86, 30.0]] },
    { name: 'TFR Disaster Area', type: 'tfr', use: 'Restricted', asset: null, floorFt: 0, ceilingFt: 3000, widthNm: 0, start: h(-24), end: h(48), status: 'Active', points: [[-93.55, 30.0], [-93.1, 30.0], [-93.05, 29.72], [-93.6, 29.72]] },
    { name: 'Boat Ops Calcasieu', type: 'boat-area', use: 'Search and rescue', asset: 'boat-1', floorFt: 0, ceilingFt: 0, widthNm: 0, start: h(-2), end: h(6), status: 'Active', points: [[-93.36, 30.17], [-93.22, 30.17], [-93.22, 30.08], [-93.36, 30.08]] },
    { name: 'Convoy A: water to Lake Charles', type: 'ground-route', use: 'Supply delivery', asset: 'convoy-a', floorFt: 0, ceilingFt: 0, widthNm: 0.2, start: h(0.5), end: h(4), status: 'Approved', points: [[-92.05, 30.2], [-92.37, 30.21], [-92.66, 30.22], [-93.01, 30.23], [-93.2, 30.2]] },
    { name: 'Convoy B: generators to Orange', type: 'ground-route', use: 'Supply delivery', asset: 'convoy-b', floorFt: 0, ceilingFt: 0, widthNm: 0.2, start: h(1), end: h(3), status: 'Planned', points: [[-94.13, 30.09], [-94.0, 30.11], [-93.85, 30.1], [-93.74, 30.09]] },
  ] as const;
}
