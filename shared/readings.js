const isPositive = (n) => Number.isFinite(n) && n > 0;

/**
 * Returns a clean { download, upload, latency, jitter } or throws.
 * Speeds are in Mbps, times in ms. A speed or latency of zero means the test
 * collected no data, so it is rejected rather than stored as a real value.
 */
export function parseMetrics(input) {
  const { download, upload, latency, jitter } = input ?? {};
  const missing = [];
  if (!isPositive(download)) missing.push('download');
  if (!isPositive(upload)) missing.push('upload');
  if (!isPositive(latency)) missing.push('latency');
  if (!Number.isFinite(jitter) || jitter < 0) missing.push('jitter');
  if (missing.length) throw new Error(`No valid value for: ${missing.join(', ')}.`);
  return { download, upload, latency, jitter };
}

// Colour-blind-friendly (red to blue). `min` is inclusive, in Mbps.
export const SPEED_BANDS = [
  { min: 100, color: '#2166ac', label: '100+' },
  { min: 50, color: '#5aa7d6', label: '50 – 100' },
  { min: 25, color: '#f2c94c', label: '25 – 50' },
  { min: 10, color: '#ee8a3a', label: '10 – 25' },
  { min: 0, color: '#c0322f', label: 'Under 10' },
];
export const UNMEASURED_COLOR = '#8b96a3';

export function speedColor(reading) {
  if (!reading) return UNMEASURED_COLOR;
  return SPEED_BANDS.find((band) => reading.download >= band.min).color;
}

/** Keeps enough digits that a slow result never rounds to a misleading 0. */
export function formatNumber(n) {
  if (n >= 100) return n.toFixed(0);
  if (n >= 1 || n === 0) return n.toFixed(1);
  return n >= 0.01 ? n.toFixed(2) : '<0.01';
}
