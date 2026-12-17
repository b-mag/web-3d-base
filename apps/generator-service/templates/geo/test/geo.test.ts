import { describe, expect, it } from 'vitest';
import { ancestor, bearing, coveringTiles, createFrame, haversineKm, lonLatToTile, terrariumMeters, tileRect, tileUrl, WORLD_KM, zoomFor } from '../src';

describe('projection', () => {
  const frame = createFrame(-98.5, 39.5);
  it('puts the origin at 0,0 with north toward -z and east toward +x', () => {
    expect(frame.toWorld(-98.5, 39.5).map((v) => Math.abs(v) < 1e-9)).toEqual([true, true]);
    const [x, z] = frame.toWorld(-97.5, 40.5);
    expect(x).toBeGreaterThan(0);
    expect(z).toBeLessThan(0);
  });
  it('round-trips longitude/latitude', () => {
    const [lon, lat] = frame.toLonLat(...frame.toWorld(-122.42, 37.77));
    expect(lon).toBeCloseTo(-122.42, 6);
    expect(lat).toBeCloseTo(37.77, 6);
  });
  it('measures real distances and bearings', () => {
    expect(haversineKm([-87.63, 41.88], [-73.99, 40.73])).toBeGreaterThan(1130);
    expect(haversineKm([-87.63, 41.88], [-73.99, 40.73])).toBeLessThan(1160);
    expect(bearing([0, 0], [0, 1])).toBeCloseTo(0, 3);
    expect(bearing([0, 0], [1, 0])).toBeCloseTo(90, 3);
  });
});

describe('tiles', () => {
  const frame = createFrame(-98.5, 39.5);
  it('finds the standard XYZ tile of a place', () => {
    const [x, y] = lonLatToTile(-0.1276, 51.5072, 10); // London
    expect([Math.floor(x), Math.floor(y)]).toEqual([511, 340]);
  });
  it('places tiles edge to edge in world units', () => {
    const a = tileRect(frame, { z: 5, x: 7, y: 12 });
    const b = tileRect(frame, { z: 5, x: 8, y: 12 });
    expect(b.minX).toBeCloseTo(a.maxX, 6);
    expect(a.size).toBeCloseTo(WORLD_KM / 32, 6);
    // The tile containing the origin contains world 0,0.
    const [tx, ty] = lonLatToTile(-98.5, 39.5, 6);
    const r = tileRect(frame, { z: 6, x: Math.floor(tx), y: Math.floor(ty) });
    expect(r.minX <= 0 && r.maxX >= 0 && r.minZ <= 0 && r.maxZ >= 0).toBe(true);
  });
  it('picks a zoom where tile pixels match screen pixels, and caps the number of tiles', () => {
    expect(zoomFor(WORLD_KM / 256)).toBe(1);
    expect(zoomFor(WORLD_KM / 256 / 2 ** 10)).toBe(10);
    expect(zoomFor(1e-9, 15)).toBe(15);
    const many = coveringTiles(frame, { minX: -3000, maxX: 3000, minZ: -1500, maxZ: 1500 }, 10, 40);
    expect(many.length).toBeLessThanOrEqual(40);
    expect(many[0]!.z).toBeLessThan(10);
  });
  it('finds ancestors with the child’s place inside them and fills URL templates', () => {
    expect(ancestor({ z: 5, x: 21, y: 10 }, 3)).toEqual({ tile: { z: 3, x: 5, y: 2 }, u: 0.25, v: 0.5, scale: 0.25 });
    expect(tileUrl('https://t/{z}/{x}/{y}.png', { z: 1, x: 2, y: 3 })).toBe('https://t/1/2/3.png');
    expect(tileUrl('https://{s}.t/{z}/{y}/{x}', { z: 1, x: 0, y: 1 }, 'ab')).toBe('https://b.t/1/1/0');
  });
  it('decodes Terrarium elevation pixels', () => {
    expect(terrariumMeters(128, 0, 0)).toBe(0);
    expect(terrariumMeters(134, 39, 128)).toBeCloseTo(1575.5, 3);
  });
});
