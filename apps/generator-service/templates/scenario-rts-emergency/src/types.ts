/** RTS-EMERGENCY's shared shapes: plan items (kept in the scene) and the practice data feeds (runtime/). */
export type LonLat = [number, number];

export const MISSION_TYPES = {
  'air-route': { label: 'Air route', geometry: 'line', air: true, color: '#22c55e' },
  'air-area': { label: 'Air operating area', geometry: 'area', air: true, color: '#38bdf8' },
  'drone-area': { label: 'Drone survey area', geometry: 'area', air: true, color: '#a78bfa' },
  tfr: { label: 'Temporary flight restriction', geometry: 'area', air: true, color: '#f87171' },
  'ground-route': { label: 'Ground convoy route', geometry: 'line', air: false, color: '#f59e0b' },
  'boat-area': { label: 'Boat rescue area', geometry: 'area', air: false, color: '#2dd4bf' },
} as const;
export type MissionType = keyof typeof MISSION_TYPES;

export const MISSION_STATUSES = ['Planned', 'Approved', 'Active', 'Complete'] as const;
export const USES = ['Search and rescue', 'Medical evacuation', 'Damage survey', 'Supply delivery', 'Restricted', 'Transit'] as const;

export interface Mission {
  id: string;
  name: string;
  type: MissionType;
  use: (typeof USES)[number];
  authority: string;
  frequency: string;
  asset: string | null;
  /** Feet above ground (air items). */
  floorFt: number;
  ceilingFt: number;
  /** Corridor width for routes, nautical miles. */
  widthNm: number;
  start: string;
  end: string;
  status: (typeof MISSION_STATUSES)[number];
  points: LonLat[];
  notes: string;
}

export type AssetKind = 'helicopter' | 'airplane' | 'drone' | 'truck' | 'boat';

export interface Asset {
  id: string;
  name: string;
  kind: AssetKind;
  base: string;
  baseAt: LonLat;
  status: 'Available' | 'Unavailable';
  reason?: string;
}

export interface Track {
  id: string;
  callsign: string;
  kind: AssetKind | 'unknown';
  lon: number;
  lat: number;
  altFt: number;
  heading: number;
  speedKt: number;
  note: string;
}

export interface WeatherCell {
  id: string;
  kind: 'Rain band' | 'Storm cell';
  lon: number;
  lat: number;
  radiusKm: number;
  topFt: number;
  intensity: 'Light' | 'Moderate' | 'Heavy';
  movingDeg: number;
  speedKt: number;
}

export interface FloodArea {
  id: string;
  name: string;
  polygon: LonLat[];
  depthFt: number;
  trend: 'Rising' | 'Steady' | 'Falling';
}

export interface Gauge {
  id: string;
  name: string;
  lon: number;
  lat: number;
  stageFt: number;
  floodStageFt: number;
  trend: 'Rising' | 'Steady' | 'Falling';
}

export interface Closure {
  id: string;
  road: string;
  lon: number;
  lat: number;
  reason: string;
}

export interface Outage {
  id: string;
  area: string;
  lon: number;
  lat: number;
  radiusKm: number;
  customersOut: number;
  pct: number;
}

export interface Shelter {
  id: string;
  name: string;
  lon: number;
  lat: number;
  capacity: number;
  occupancy: number;
  status: 'Open' | 'Full' | 'Closed';
}

export interface RescueRequest {
  id: string;
  lon: number;
  lat: number;
  people: number;
  priority: 'Life threat' | 'Urgent' | 'Routine';
  status: 'Open' | 'Assigned' | 'Rescued';
  reportedAt: string;
  note: string;
}

export interface Depot {
  id: string;
  name: string;
  lon: number;
  lat: number;
  water: number;
  meals: number;
  tarps: number;
  generators: number;
}

export interface SituationEvent {
  id: string;
  at: string;
  kind: 'levee-breach' | 'rescue-cluster' | 'storm-band' | 'road-washout' | 'shelter-full' | 'mechanical' | 'unknown-drone' | 'info';
  title: string;
  detail: string;
  lon: number;
  lat: number;
  severity: 'info' | 'warning' | 'critical';
}

export interface Situation {
  at: string;
  storm: { name: string; landfall: string };
  assets: Asset[];
  tracks: Track[];
  weather: WeatherCell[];
  floods: FloodArea[];
  gauges: Gauge[];
  closures: Closure[];
  outages: Outage[];
  shelters: Shelter[];
  rescues: RescueRequest[];
  depots: Depot[];
  events: SituationEvent[];
}
