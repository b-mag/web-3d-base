/** Shapes of RTS-TRUCKING's practice telematics API (runtime/) as the UI receives them. */
export type LonLat = [number, number];

export type VehicleStatus = 'driving' | 'stopped' | 'loading' | 'resting';
export type AlertCode = 'late-risk' | 'late' | 'hos-low' | 'speeding' | 'weather' | 'traffic' | 'fault' | 'temp' | 'fuel';
export type EtaStatus = 'on-time' | 'at-risk' | 'late' | 'none';

export interface VehicleSummary {
  id: string;
  unit: string;
  driver: string;
  status: VehicleStatus;
  lon: number;
  lat: number;
  /** Compass degrees: 0 = north. */
  heading: number;
  speedMph: number;
  /** "near Amarillo, TX". */
  near: string;
  eta: EtaStatus;
  alerts: AlertCode[];
  flag: VehicleFlag | null;
}

export interface VehicleFlag {
  reason: string;
  by: string;
  at: string;
}

export interface EngineFault {
  code: string;
  description: string;
  since: string;
}

export interface Load {
  id: string;
  customer: string;
  commodity: string;
  weightLb: number;
  origin: string;
  destination: string;
  deliveryWindow: { from: string; to: string };
  eta: string;
  milesRemaining: number;
}

export interface VehicleDetail extends VehicleSummary {
  trailer: 'Dry van' | 'Reefer' | 'Flatbed';
  reefer: { setF: number; actualF: number } | null;
  fuelPct: number;
  odometerMi: number;
  faults: EngineFault[];
  hos: { driveLeftH: number; dutyLeftH: number; status: 'Driving' | 'On duty' | 'Off duty' | 'Sleeper berth' };
  load: Load | null;
  roads: string[];
  /** Remaining route as longitude/latitude points (simplified). */
  route: LonLat[];
  recentEvents: SafetyEvent[];
}

export type SafetyEventType = 'speeding' | 'harsh-braking' | 'harsh-cornering' | 'lane-departure' | 'following-distance';

export interface SafetyEvent {
  id: string;
  vehicleId: string;
  unit: string;
  driver: string;
  type: SafetyEventType;
  severity: 'low' | 'medium' | 'high';
  at: string;
  lon: number;
  lat: number;
  near: string;
  detail: string;
}

export interface RoadAlert {
  id: string;
  kind: 'weather' | 'traffic';
  title: string;
  detail: string;
  lon: number;
  lat: number;
  radiusKm: number;
  severity: 'advisory' | 'watch' | 'warning';
  until: string;
}

export const INCIDENT_TYPES = ['Collision', 'Near miss', 'Cargo damage', 'Injury', 'Equipment failure', 'Road hazard', 'Other'] as const;
export const SEVERITIES = ['Low', 'Medium', 'High', 'Critical'] as const;

export interface IncidentInput {
  vehicleId: string;
  occurredAt: string;
  location: string;
  lon?: number;
  lat?: number;
  type: (typeof INCIDENT_TYPES)[number];
  severity: (typeof SEVERITIES)[number];
  description: string;
  injuries: boolean;
  injuryCount?: number;
  injuryDetails?: string;
  policeReport?: string;
  vehicleDrivable: boolean;
  reportedBy: string;
}

export interface Incident extends IncidentInput {
  id: string;
  unit: string;
  driver: string;
  createdAt: string;
  status: 'Open' | 'Under review' | 'Closed';
}

/** Checks an incident report; returns field -> message for everything that needs fixing (empty = valid). */
export function validateIncident(i: Partial<IncidentInput>): Record<string, string> {
  const e: Record<string, string> = {};
  if (!i.vehicleId) e.vehicleId = 'Choose the vehicle.';
  if (!i.occurredAt || Number.isNaN(Date.parse(i.occurredAt))) e.occurredAt = 'Enter when it happened.';
  else if (Date.parse(i.occurredAt) > Date.now() + 5 * 60_000) e.occurredAt = 'This time is in the future.';
  if (!i.location?.trim()) e.location = 'Describe where it happened.';
  if (!i.type || !INCIDENT_TYPES.includes(i.type)) e.type = 'Choose the incident type.';
  if (!i.severity || !SEVERITIES.includes(i.severity)) e.severity = 'Choose the severity.';
  if (!i.description || i.description.trim().length < 20) e.description = 'Describe what happened (at least 20 characters).';
  if (typeof i.injuries !== 'boolean') e.injuries = 'Say whether anyone was hurt.';
  if (i.injuries) {
    if (!i.injuryCount || i.injuryCount < 1) e.injuryCount = 'Enter how many people were hurt.';
    if (!i.injuryDetails?.trim()) e.injuryDetails = 'Describe the injuries.';
  }
  if ((i.type === 'Collision' || i.type === 'Injury') && !i.policeReport?.trim()) e.policeReport = 'A police report number is required for collisions and injuries.';
  if (typeof i.vehicleDrivable !== 'boolean') e.vehicleDrivable = 'Say whether the vehicle can still be driven.';
  if (!i.reportedBy?.trim()) e.reportedBy = 'Enter who is reporting.';
  return e;
}
