/**
 * The simulated fleet behind RTS-TRUCKING's practice telematics API. Trucks drive real Interstate routes between
 * US freight cities in real time, with hours-of-service clocks, fuel, engine faults, reefer temperatures,
 * delivery windows, safety events, and weather and traffic alerts that slow them down. All names are fictional.
 */
import { CITIES, type City } from '../data/cities';
import type {
  AlertCode,
  EngineFault,
  EtaStatus,
  Load,
  RoadAlert,
  SafetyEvent,
  SafetyEventType,
  VehicleDetail,
  VehicleStatus,
  VehicleSummary,
} from '../src/types';
import { along, km, RoadNetwork, type LonLat, type Route } from './roads';

export const FLEET = {
  trucks: 60,
  /** 1 = real time. Raise it (e.g. 30) to watch trips play out faster in a demo. */
  timeScale: 1,
  cruiseMph: 62,
  speedLimitMph: 70,
  weatherAlerts: 4,
  trafficAlerts: 6,
};

const KM_PER_MI = 1.609344;
const FIRST = ['Alex', 'Jordan', 'Maria', 'Dwayne', 'Priya', 'Luis', 'Tanya', 'Marcus', 'Grace', 'Omar', 'Kelly', 'Ray', 'Nina', 'Hector', 'Bonnie', 'Samir', 'Joan', 'Curtis', 'Mei', 'Darnell', 'Rosa', 'Travis', 'Ingrid', 'Kofi', 'Ellen', 'Victor', 'Paige', 'Andre', 'Lena', 'Wes'];
const LAST = ['Hale', 'Ortega', 'Brennan', 'Okafor', 'Lindqvist', 'Reyes', 'Patel', 'Morrow', 'Castillo', 'Nguyen', 'Duval', 'Harper', 'Kowalski', 'Bishop', 'Yates', 'Ferreira', 'Mendez', 'Abbott', 'Sato', 'Whitfield', 'Grant', 'Ibarra', 'Novak', 'Quinn', 'Rivers', 'Stroud', 'Tran', 'Vance', 'Wolfe', 'Zamora'];
const CUSTOMERS = ['Northwind Grocers', 'Blue Ridge Appliances', 'Redwood Home Supply', 'Prairie Mills', 'Harborline Electronics', 'Summit Outdoor Co.', 'Lakeside Beverages', 'Copperfield Auto Parts', 'Evergreen Pharma Logistics', 'Granite State Paper', 'Sunbelt Furniture', 'Cascade Fresh Produce'];
const DRY = ['Paper products', 'Packaged foods', 'Appliances', 'Auto parts', 'Furniture', 'Electronics', 'Building materials', 'Beverages'];
const COLD = ['Fresh produce', 'Dairy', 'Frozen foods', 'Pharmaceuticals', 'Meat and poultry'];
const FLAT = ['Steel coils', 'Lumber', 'Machinery', 'Pipe'];
const FAULTS: [string, string][] = [
  ['SPN 110 FMI 0', 'Engine coolant temperature high'],
  ['SPN 100 FMI 1', 'Engine oil pressure low'],
  ['SPN 3216 FMI 2', 'Aftertreatment NOx sensor erratic'],
  ['SPN 520 FMI 9', 'Retarder communication lost'],
  ['SPN 1761 FMI 1', 'DEF tank level low'],
];
const WEATHER: [string, string, number][] = [
  ['Severe thunderstorm warning', 'Hail and 60 mph gusts', 45],
  ['Winter storm warning', 'Heavy snow, chains may be required', 35],
  ['High wind warning', 'Gusts to 70 mph — high-profile vehicles at risk', 40],
  ['Dense fog advisory', 'Visibility under 1/4 mile', 45],
  ['Flash flood watch', 'Water over roadways possible', 50],
];
const TRAFFIC: [string, string, number][] = [
  ['Crash', 'Two right lanes blocked', 20],
  ['Construction', 'Lane closures, 45 mph work zone', 40],
  ['Disabled vehicle', 'Shoulder blocked, slow traffic', 45],
  ['Congestion', 'Heavy traffic, stop-and-go', 25],
];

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
const pick = <T>(r: Rng, list: readonly T[]): T => list[Math.floor(r() * list.length)]!;

interface Truck {
  id: string;
  unit: string;
  driver: string;
  trailer: VehicleDetail['trailer'];
  status: VehicleStatus;
  route: Route | null;
  distKm: number;
  origin: City;
  destination: City;
  at: LonLat;
  heading: number;
  speedMph: number;
  /** Seconds left in the current stop / rest. */
  waitS: number;
  driveLeftH: number;
  dutyLeftH: number;
  fuelPct: number;
  odometerMi: number;
  faults: EngineFault[];
  reefer: { setF: number; actualF: number } | null;
  load: Omit<Load, 'eta' | 'milesRemaining'> | null;
  speeding: number;
  speedingMph: number;
  lastEventAt: number;
}

export class Fleet {
  readonly net = new RoadNetwork();
  private readonly r: Rng;
  private readonly cityNodes = new Map<string, number>();
  readonly trucks: Truck[] = [];
  events: SafetyEvent[] = [];
  alerts: RoadAlert[] = [];
  private eventCounter = 0;
  private alertCounter = 0;
  private loadCounter = 4100;
  now: number;

  constructor(seed = 20261216, now = Date.now(), warmUpMinutes = 45) {
    this.r = rng(seed);
    // Start a little in the past and run up to now, so there is already some history (safety events) to see.
    this.now = now - warmUpMinutes * 60_000;
    for (const c of CITIES) this.cityNodes.set(c.name, this.net.nearestNode([c.lon, c.lat]));
    for (let i = 0; i < FLEET.trucks; i++) this.trucks.push(this.createTruck(i));
    for (let i = 0; i < FLEET.weatherAlerts; i++) this.alerts.push(this.weatherAlert());
    for (let i = 0; i < FLEET.trafficAlerts; i++) this.alerts.push(this.trafficAlert());
    const scale = FLEET.timeScale;
    FLEET.timeScale = 1;
    for (let i = 0; i < warmUpMinutes * 6; i++) this.step(10);
    FLEET.timeScale = scale;
  }

  // ---------- creating things ----------

  private createTruck(i: number): Truck {
    const r = this.r;
    const trailer: Truck['trailer'] = r() < 0.3 ? 'Reefer' : r() < 0.15 ? 'Flatbed' : 'Dry van';
    const origin = pick(r, CITIES);
    const truck: Truck = {
      id: `t${1001 + i}`,
      unit: `T-${1001 + i}`,
      driver: `${pick(r, FIRST)} ${pick(r, LAST)}`,
      trailer,
      status: 'driving',
      route: null,
      distKm: 0,
      origin,
      destination: origin,
      at: [origin.lon, origin.lat],
      heading: 0,
      speedMph: FLEET.cruiseMph,
      waitS: 0,
      driveLeftH: 0.6 + r() * 10.4,
      dutyLeftH: 14,
      fuelPct: 25 + r() * 75,
      odometerMi: Math.round(80_000 + r() * 520_000),
      faults: [],
      reefer: trailer === 'Reefer' ? { setF: pick(r, [34, 36, 0, -10]), actualF: 0 } : null,
      load: null,
      speeding: 0,
      speedingMph: 0,
      lastEventAt: 0,
    };
    if (truck.reefer) truck.reefer.actualF = truck.reefer.setF + (r() - 0.5) * 2;
    truck.dutyLeftH = Math.min(14, truck.driveLeftH + 1 + r() * 2);
    this.assignTrip(truck, origin, true);
    if (r() < 0.08) truck.faults.push(this.fault());
    return truck;
  }

  private assignTrip(t: Truck, from: City, midway = false) {
    const r = this.r;
    let to = pick(r, CITIES);
    for (let tries = 0; tries < 10 && (to === from || km([to.lon, to.lat], [from.lon, from.lat]) < 400); tries++) to = pick(r, CITIES);
    const route = this.net.route(this.cityNodes.get(from.name)!, this.cityNodes.get(to.name)!);
    t.origin = from;
    t.destination = to;
    t.route = route;
    t.distKm = midway && route ? route.km * (0.05 + r() * 0.85) : 0;
    t.status = 'driving';
    const hours = (route?.km ?? 1000) / KM_PER_MI / 55;
    const restH = Math.floor(hours / 11) * 10;
    const total = (hours + restH) * 3600_000;
    const start = this.now - (midway && route ? (t.distKm / route.km) * total : 0);
    const due = start + total * (1.1 + r() * 0.3);
    const commodity = t.trailer === 'Reefer' ? pick(r, COLD) : t.trailer === 'Flatbed' ? pick(r, FLAT) : pick(r, DRY);
    t.load = {
      id: `L-${++this.loadCounter}`,
      customer: pick(r, CUSTOMERS),
      commodity,
      weightLb: Math.round((18_000 + r() * 26_000) / 100) * 100,
      origin: `${from.name}, ${from.state}`,
      destination: `${to.name}, ${to.state}`,
      deliveryWindow: { from: new Date(due - 2 * 3600_000).toISOString(), to: new Date(due).toISOString() },
    };
    if (route) {
      const p = along(route, t.distKm);
      t.at = p.at;
      t.heading = p.heading;
    }
  }

  private fault(): EngineFault {
    const [code, description] = pick(this.r, FAULTS);
    return { code, description, since: new Date(this.now).toISOString() };
  }

  private randomRoadPoint(): LonLat {
    const a = this.net.nodes[Math.floor(this.r() * this.net.nodes.length)]!;
    return a;
  }

  private weatherAlert(): RoadAlert {
    const [title, detail] = pick(this.r, WEATHER);
    const [lon, lat] = this.randomRoadPoint();
    return {
      id: `w${++this.alertCounter}`,
      kind: 'weather',
      title,
      detail,
      lon,
      lat,
      radiusKm: 60 + this.r() * 160,
      severity: title.includes('warning') ? 'warning' : title.includes('watch') ? 'watch' : 'advisory',
      until: new Date(this.now + (1 + this.r() * 4) * 3600_000).toISOString(),
    };
  }

  private trafficAlert(): RoadAlert {
    const [title, detail] = pick(this.r, TRAFFIC);
    const [lon, lat] = this.randomRoadPoint();
    return {
      id: `x${++this.alertCounter}`,
      kind: 'traffic',
      title,
      detail,
      lon,
      lat,
      radiusKm: 6 + this.r() * 8,
      severity: title === 'Crash' ? 'warning' : 'advisory',
      until: new Date(this.now + (0.5 + this.r() * 1.5) * 3600_000).toISOString(),
    };
  }

  // ---------- simulation ----------

  /** Advances the fleet by `seconds` of real time (scaled by FLEET.timeScale). */
  step(seconds: number) {
    const dt = seconds * FLEET.timeScale;
    this.now += dt * 1000;
    const r = this.r;

    // Alerts drift east with the weather and expire.
    for (const a of this.alerts) if (a.kind === 'weather') a.lon += (30 * dt) / 3600 / (111 * Math.cos((a.lat * Math.PI) / 180));
    this.alerts = this.alerts.map((a) => (Date.parse(a.until) > this.now ? a : a.kind === 'weather' ? this.weatherAlert() : this.trafficAlert()));

    for (const t of this.trucks) {
      // Engine faults come and go.
      if (r() < dt / (3600 * 40)) t.faults.push(this.fault());
      if (t.faults.length && r() < dt / (3600 * 3)) t.faults.shift();
      // Reefer temperature hovers near the set point, with the occasional excursion.
      if (t.reefer) {
        const drift = r() < dt / (3600 * 20) ? 8 : 0;
        t.reefer.actualF += (t.reefer.setF - t.reefer.actualF) * Math.min(1, dt / 900) + drift + (r() - 0.5) * 0.02 * dt;
      }

      if (t.status !== 'driving') {
        t.speedMph = 0;
        t.waitS -= dt;
        if (t.status === 'resting') {
          t.driveLeftH = Math.min(11, t.driveLeftH + dt / 3600 * 1.1);
          t.dutyLeftH = 14;
        }
        if (t.waitS <= 0) {
          if (t.status === 'resting') t.driveLeftH = 11;
          if (t.status === 'loading') this.assignTrip(t, t.destination);
          t.status = 'driving';
        }
        continue;
      }

      if (!t.route) {
        this.assignTrip(t, t.origin);
        continue;
      }

      // Speed: cruise, slowed by weather or traffic, sometimes a little too fast.
      let target = FLEET.cruiseMph + (r() - 0.5) * 4;
      for (const a of this.alerts) {
        if (km([a.lon, a.lat], t.at) < a.radiusKm) {
          const slow = a.kind === 'traffic' ? (TRAFFIC.find(([n]) => n === a.title)?.[2] ?? 30) : (WEATHER.find(([n]) => n === a.title)?.[2] ?? 45);
          target = Math.min(target, slow);
        }
      }
      if (t.speeding > 0) {
        t.speeding -= dt;
        target = Math.max(target, t.speedingMph);
      } else if (r() < dt / (3600 * 6)) {
        t.speeding = 60 + r() * 240;
        t.speedingMph = FLEET.speedLimitMph + 5 + r() * 12;
      }
      t.speedMph += (target - t.speedMph) * Math.min(1, dt / 20);

      const distKm = (t.speedMph * KM_PER_MI * dt) / 3600;
      t.distKm += distKm;
      t.odometerMi += distKm / KM_PER_MI;
      t.fuelPct = Math.max(0, t.fuelPct - (distKm / KM_PER_MI) * 0.05);
      t.driveLeftH = Math.max(0, t.driveLeftH - dt / 3600);
      t.dutyLeftH = Math.max(0, t.dutyLeftH - dt / 3600);
      const p = along(t.route, t.distKm);
      t.at = p.at;
      t.heading = p.heading;

      this.maybeSafetyEvent(t, dt);

      if (t.distKm >= t.route.km) {
        t.status = 'loading';
        t.waitS = 1800 + r() * 2700;
        t.speedMph = 0;
      } else if (t.driveLeftH <= 0 || t.dutyLeftH <= 0) {
        t.status = 'resting';
        t.waitS = 10 * 3600;
      } else if (t.fuelPct < 12) {
        t.status = 'stopped';
        t.waitS = 1500;
        t.fuelPct = 100;
      }
    }
  }

  private maybeSafetyEvent(t: Truck, dt: number) {
    const r = this.r;
    if (this.now - t.lastEventAt < 10 * 60_000) return;
    let type: SafetyEventType | null = null;
    let detail = '';
    let severity: SafetyEvent['severity'] = 'low';
    if (t.speedMph > FLEET.speedLimitMph + 4 && r() < dt / 90) {
      type = 'speeding';
      const mph = Math.round(t.speedMph);
      detail = `${mph} mph in a ${FLEET.speedLimitMph} mph zone`;
      severity = mph > FLEET.speedLimitMph + 10 ? 'high' : 'medium';
    } else if (r() < dt / (3600 * 10)) {
      type = pick(r, ['harsh-braking', 'harsh-cornering', 'lane-departure', 'following-distance'] as const);
      const g = (0.4 + r() * 0.35).toFixed(2);
      detail = { 'harsh-braking': `Deceleration ${g} g`, 'harsh-cornering': `Lateral ${g} g`, 'lane-departure': 'Lane departure without signal', 'following-distance': 'Under 1.5 s behind the vehicle ahead for 40 s' }[type];
      severity = r() < 0.2 ? 'high' : r() < 0.5 ? 'medium' : 'low';
    }
    if (!type) return;
    t.lastEventAt = this.now;
    this.events.unshift({
      id: `e${++this.eventCounter}`,
      vehicleId: t.id,
      unit: t.unit,
      driver: t.driver,
      type,
      severity,
      at: new Date(this.now).toISOString(),
      lon: t.at[0],
      lat: t.at[1],
      near: this.near(t.at),
      detail,
    });
    this.events = this.events.slice(0, 300);
  }

  // ---------- reading ----------

  near(p: LonLat): string {
    let best = CITIES[0]!;
    let bestKm = Infinity;
    for (const c of CITIES) {
      const d = km([c.lon, c.lat], p);
      if (d < bestKm) {
        bestKm = d;
        best = c;
      }
    }
    return bestKm < 25 ? `${best.name}, ${best.state}` : `${Math.round(bestKm / KM_PER_MI)} mi from ${best.name}, ${best.state}`;
  }

  private etaFor(t: Truck): { eta: number; milesRemaining: number; status: EtaStatus } {
    if (!t.route || !t.load) return { eta: this.now, milesRemaining: 0, status: 'none' };
    const milesRemaining = Math.max(0, (t.route.km - t.distKm) / KM_PER_MI);
    const driveH = milesRemaining / 55;
    const restH = driveH > t.driveLeftH ? Math.ceil((driveH - t.driveLeftH) / 11) * 10 : 0;
    const waitH = t.status === 'driving' ? 0 : Math.max(0, t.waitS) / 3600;
    const eta = this.now + (driveH + restH + waitH) * 3600_000;
    const due = Date.parse(t.load.deliveryWindow.to);
    const status: EtaStatus = t.status === 'loading' ? 'none' : this.now > due ? 'late' : eta > due - 30 * 60_000 ? 'at-risk' : 'on-time';
    return { eta, milesRemaining, status };
  }

  private alertsFor(t: Truck, eta: EtaStatus): AlertCode[] {
    const out: AlertCode[] = [];
    if (eta === 'late') out.push('late');
    else if (eta === 'at-risk') out.push('late-risk');
    if (t.driveLeftH < 1 && t.status === 'driving') out.push('hos-low');
    if (t.speedMph > FLEET.speedLimitMph + 2) out.push('speeding');
    if (t.faults.length) out.push('fault');
    if (t.reefer && Math.abs(t.reefer.actualF - t.reefer.setF) > 4) out.push('temp');
    if (t.fuelPct < 20) out.push('fuel');
    for (const a of this.alerts) {
      if (km([a.lon, a.lat], t.at) < a.radiusKm) {
        if (!out.includes(a.kind)) out.push(a.kind);
      }
    }
    return out;
  }

  summary(t: Truck): Omit<VehicleSummary, 'flag'> {
    const { status: eta } = this.etaFor(t);
    return {
      id: t.id,
      unit: t.unit,
      driver: t.driver,
      status: t.status,
      lon: Math.round(t.at[0] * 1e5) / 1e5,
      lat: Math.round(t.at[1] * 1e5) / 1e5,
      heading: Math.round(t.heading),
      speedMph: Math.round(t.speedMph),
      near: this.near(t.at),
      eta,
      alerts: this.alertsFor(t, eta),
    };
  }

  detail(t: Truck): Omit<VehicleDetail, 'flag'> {
    const { eta, milesRemaining } = this.etaFor(t);
    const remaining: LonLat[] = [];
    if (t.route) {
      const { index } = along(t.route, t.distKm);
      remaining.push(t.at);
      const step = Math.max(1, Math.floor((t.route.points.length - index) / 400));
      for (let i = index + 1; i < t.route.points.length; i += step) remaining.push(t.route.points[i]!);
      remaining.push(t.route.points.at(-1)!);
    }
    const hosStatus: VehicleDetail['hos']['status'] = t.status === 'resting' ? 'Sleeper berth' : t.status === 'driving' ? 'Driving' : 'On duty';
    return {
      ...this.summary(t),
      trailer: t.trailer,
      reefer: t.reefer ? { setF: t.reefer.setF, actualF: Math.round(t.reefer.actualF * 10) / 10 } : null,
      fuelPct: Math.round(t.fuelPct),
      odometerMi: Math.round(t.odometerMi),
      faults: t.faults,
      hos: { driveLeftH: Math.round(t.driveLeftH * 10) / 10, dutyLeftH: Math.round(t.dutyLeftH * 10) / 10, status: hosStatus },
      load: t.load ? { ...t.load, eta: new Date(eta).toISOString(), milesRemaining: Math.round(milesRemaining) } : null,
      roads: (t.route?.roads ?? []).filter((r, i, all) => all.indexOf(r) === i).slice(0, 8),
      route: remaining,
      recentEvents: this.events.filter((e) => e.vehicleId === t.id).slice(0, 10),
    };
  }

  get(id: string): Truck | undefined {
    return this.trucks.find((t) => t.id === id);
  }
}
