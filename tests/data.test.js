import { describe, expect, it } from 'vitest';
import { formatNumber, parseMetrics, SPEED_BANDS, speedColor, UNMEASURED_COLOR } from '../shared/readings.js';
import { allSpots, FIXED_SPOTS, parseExtraSpot, ROOM } from '../shared/spots.js';

const good = { download: 42.5, upload: 9, latency: 20, jitter: 0 };

describe('parseMetrics', () => {
  it('accepts a complete result and drops unknown fields', () => {
    expect(parseMetrics({ ...good, junk: 1 })).toEqual(good);
  });
  it.each([
    ['download', 0], ['download', -1], ['download', '42'], ['upload', NaN], ['upload', undefined],
    ['latency', 0], ['latency', Infinity], ['jitter', null], ['jitter', -1],
  ])('rejects %s = %s', (key, value) => {
    expect(() => parseMetrics({ ...good, [key]: value })).toThrow(key);
  });
  it('rejects a missing body', () => {
    expect(() => parseMetrics(undefined)).toThrow('download, upload, latency, jitter');
  });
});

describe('display helpers', () => {
  it('uses the grey colour when there is no reading', () => {
    expect(speedColor(undefined)).toBe(UNMEASURED_COLOR);
  });
  it.each([[0.2, 4], [9.99, 4], [10, 3], [25, 2], [50, 1], [100, 0], [900, 0]])('%s Mbps is in band %s', (download, band) => {
    expect(speedColor({ download })).toBe(SPEED_BANDS[band].color);
  });
  it('never shows a slow speed as zero', () => {
    expect([250.4, 42.55, 0.04, 0.001, 0].map(formatNumber)).toEqual(['250', '42.5', '0.04', '<0.01', '0.0']);
  });
});

describe('spots', () => {
  it('has 4 corners and a center inside the room', () => {
    expect(FIXED_SPOTS).toHaveLength(5);
    const quadrants = FIXED_SPOTS.map((s) => `${Math.sign(s.x)},${Math.sign(s.z)}`);
    expect(new Set(quadrants)).toEqual(new Set(['-1,-1', '1,-1', '-1,1', '1,1', '0,0']));
    for (const s of FIXED_SPOTS) expect(Math.max(Math.abs(s.x), Math.abs(s.z))).toBeLessThan(ROOM.width / 2);
  });
  it('adds the optional sixth spot', () => {
    expect(allSpots(null)).toHaveLength(5);
    expect(allSpots({ name: 'Bed', x: 1, z: 1 })[5]).toMatchObject({ id: 'extra', name: 'Bed' });
  });
  it('validates the sixth spot', () => {
    expect(parseExtraSpot({ name: ' Bed ', x: 1, z: -1 })).toEqual({ name: 'Bed', x: 1, z: -1 });
    for (const bad of [{ name: ' ', x: 0, z: 0 }, { name: 'a'.repeat(25), x: 0, z: 0 }, { name: 'Bed', x: 3, z: 0 }, { name: 'Bed', x: 0 }, null]) {
      expect(() => parseExtraSpot(bad)).toThrow();
    }
  });
});
