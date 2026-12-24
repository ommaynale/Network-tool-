import SpeedTest from '@cloudflare/speedtest';
import { parseMetrics } from '../shared/readings.js';

// Smaller than Cloudflare's default (which can use over 1 GB). File sizes ramp
// up and stop once a request takes over a second, so slow links use far less.
export const MEASUREMENTS = [
  { type: 'latency', numPackets: 20 },
  { type: 'download', bytes: 1e5, count: 5 },
  { type: 'download', bytes: 1e6, count: 5 },
  { type: 'download', bytes: 1e7, count: 3 },
  { type: 'download', bytes: 2.5e7, count: 2 },
  { type: 'upload', bytes: 1e5, count: 5 },
  { type: 'upload', bytes: 1e6, count: 5 },
  { type: 'upload', bytes: 1e7, count: 3 },
];
export const MAX_DATA_MB = Math.ceil(
  MEASUREMENTS.reduce((sum, m) => sum + (m.bytes ?? 0) * (m.count ?? 0), 0) / 1e6,
);

const STALL_MS = 30_000;
const TOTAL_MS = 180_000;

export class CancelledError extends Error {}

/**
 * Runs one real test. Resolves with metrics only if every part succeeded;
 * any failed request, disconnect, stall or missing value rejects instead.
 */
export function runSpeedTest({ onPhase, signal, Engine = SpeedTest } = {}) {
  return new Promise((resolve, reject) => {
    if (!navigator.onLine) {
      reject(new Error('You are offline. Connect to the internet and try again.'));
      return;
    }

    const engine = new Engine({
      autoStart: false,
      measurements: MEASUREMENTS,
      measureDownloadLoadedLatency: false,
      measureUploadLoadedLatency: false,
    });

    let settled = false;
    let stallTimer;
    const cleanups = [];
    const settle = (finish, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(stallTimer);
      cleanups.forEach((cleanup) => cleanup());
      finish(value);
    };
    const fail = (error) => {
      if (settled) return;
      settle(reject, error);
      engine.pause();
    };
    const listen = (target, event, handler) => {
      target.addEventListener(event, handler);
      cleanups.push(() => target.removeEventListener(event, handler));
    };
    const watchForStall = () => {
      clearTimeout(stallTimer);
      stallTimer = setTimeout(
        () => fail(new Error('The test stalled: no data for 30 seconds. Check the connection.')),
        STALL_MS,
      );
    };

    const totalTimer = setTimeout(() => fail(new Error('The test took too long and was stopped.')), TOTAL_MS);
    cleanups.push(() => clearTimeout(totalTimer));

    listen(window, 'offline', () => fail(new Error('The connection dropped during the test.')));
    listen(document, 'visibilitychange', () => {
      // Browsers slow down background tabs, which would make the result wrong.
      if (document.hidden) fail(new Error('The test stopped because the app went to the background. Keep it open.'));
    });
    if (signal) listen(signal, 'abort', () => fail(new CancelledError('Cancelled.')));

    engine.onResultsChange = ({ type }) => {
      if (settled) return;
      watchForStall();
      onPhase?.(type);
    };
    engine.onError = (message) => {
      console.error('Speed test error:', message);
      fail(new Error('Could not complete the test with Cloudflare. Check your internet connection and try again.'));
    };
    engine.onFinish = (results) => {
      if (settled) return;
      try {
        const metrics = parseMetrics({
          download: results.getDownloadBandwidth() / 1e6,
          upload: results.getUploadBandwidth() / 1e6,
          latency: results.getUnloadedLatency(),
          jitter: results.getUnloadedJitter() ?? NaN,
        });
        settle(resolve, metrics);
      } catch (err) {
        fail(new Error(`The test finished without complete results. ${err.message}`));
      }
    };

    watchForStall();
    engine.play();
  });
}
