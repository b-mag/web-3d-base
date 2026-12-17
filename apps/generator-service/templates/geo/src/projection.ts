/**
 * Web Mercator, the projection every web map uses. World units are kilometres on the Mercator plane, measured
 * from an origin you choose (keeps numbers small for the GPU). x grows east, z grows south (three.js: -z is
 * "into the screen", so north is up on a top-down view).
 */
export const EARTH_RADIUS_KM = 6378.137;
/** Mercator plane width (and height) in km. */
export const WORLD_KM = 2 * Math.PI * EARTH_RADIUS_KM;
const MAX_LAT = 85.05112878;
const rad = Math.PI / 180;

export function mercator(lon: number, lat: number): [number, number] {
  const l = Math.max(-MAX_LAT, Math.min(MAX_LAT, lat));
  return [EARTH_RADIUS_KM * lon * rad, EARTH_RADIUS_KM * Math.log(Math.tan(Math.PI / 4 + (l * rad) / 2))];
}

export function inverseMercator(x: number, y: number): [number, number] {
  return [x / EARTH_RADIUS_KM / rad, (2 * Math.atan(Math.exp(y / EARTH_RADIUS_KM)) - Math.PI / 2) / rad];
}

export interface GeoFrame {
  origin: [number, number];
  /** [x, z] in world units for a longitude/latitude. */
  toWorld(lon: number, lat: number): [number, number];
  toLonLat(x: number, z: number): [number, number];
  /** How many world units one real kilometre is at this latitude (Mercator stretches toward the poles). */
  kmScale(lat: number): number;
}

export function createFrame(originLon: number, originLat: number): GeoFrame {
  const [ox, oy] = mercator(originLon, originLat);
  return {
    origin: [originLon, originLat],
    toWorld(lon, lat) {
      const [x, y] = mercator(lon, lat);
      return [x - ox, -(y - oy)];
    },
    toLonLat(x, z) {
      return inverseMercator(x + ox, -z + oy);
    },
    kmScale: (lat) => 1 / Math.cos(lat * rad),
  };
}

/** Great-circle distance in km. */
export function haversineKm(a: [number, number], b: [number, number]): number {
  const dLat = (b[1] - a[1]) * rad;
  const dLon = (b[0] - a[0]) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Compass bearing from a to b in degrees (0 = north, 90 = east). */
export function bearing(a: [number, number], b: [number, number]): number {
  const y = Math.sin((b[0] - a[0]) * rad) * Math.cos(b[1] * rad);
  const x = Math.cos(a[1] * rad) * Math.sin(b[1] * rad) - Math.sin(a[1] * rad) * Math.cos(b[1] * rad) * Math.cos((b[0] - a[0]) * rad);
  return ((Math.atan2(y, x) / rad) + 360) % 360;
}
