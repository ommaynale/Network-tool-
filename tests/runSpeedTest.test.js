import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CancelledError, runSpeedTest } from '../src/runSpeedTest.js';

let engine;
class FakeEngine {
  constructor(config) {
    this.config = config;
    this.pause = vi.fn();
    this.play = vi.fn();
    engine = this;
  }
}
const results = (over = {}) => ({
  getDownloadBandwidth: () => 42_500_000,
  getUploadBandwidth: () => 9_000_000,
  getUnloadedLatency: () => 20,
  getUnloadedJitter: () => 1.5,
  ...over,
});
const start = (options) => runSpeedTest({ Engine: FakeEngine, ...options });

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.stubGlobal('navigator', { onLine: true });
  vi.stubGlobal('window', new EventTarget());
  vi.stubGlobal('document', Object.assign(new EventTarget(), { hidden: false }));
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('runSpeedTest', () => {
  it('converts bits per second to Mbps and reports phases', async () => {
    const onPhase = vi.fn();
    const promise = start({ onPhase });
    engine.onResultsChange({ type: 'download' });
    engine.onFinish(results());
    await expect(promise).resolves.toEqual({ download: 42.5, upload: 9, latency: 20, jitter: 1.5 });
    expect(onPhase).toHaveBeenCalledWith('download');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('refuses to start when offline', async () => {
    navigator.onLine = false;
    engine = null;
    await expect(start()).rejects.toThrow('offline');
    expect(engine).toBeNull();
  });

  it.each([
    ['no download', { getDownloadBandwidth: () => 0 }],
    ['no upload', { getUploadBandwidth: () => undefined }],
    ['no jitter', { getUnloadedJitter: () => null }],
  ])('rejects a finished test with %s', async (_, over) => {
    const promise = start();
    engine.onFinish(results(over));
    await expect(promise).rejects.toThrow('without complete results');
  });

  it('fails on a request error even if the engine later finishes', async () => {
    const promise = start();
    engine.onError('Connection failed');
    engine.onFinish(results());
    await expect(promise).rejects.toThrow('Could not complete');
    expect(engine.pause).toHaveBeenCalled();
  });

  it('fails if the connection drops', async () => {
    const promise = start();
    window.dispatchEvent(new Event('offline'));
    await expect(promise).rejects.toThrow('dropped');
  });

  it('fails if the app goes to the background', async () => {
    const promise = start();
    document.hidden = true;
    document.dispatchEvent(new Event('visibilitychange'));
    await expect(promise).rejects.toThrow('background');
  });

  it('fails after 30 seconds without progress', async () => {
    const promise = start();
    const check = expect(promise).rejects.toThrow('stalled');
    await vi.advanceTimersByTimeAsync(29_000);
    engine.onResultsChange({ type: 'latency' });
    await vi.advanceTimersByTimeAsync(29_000);
    expect(engine.pause).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1_000);
    await check;
  });

  it('can be cancelled', async () => {
    const controller = new AbortController();
    const promise = start({ signal: controller.signal });
    controller.abort();
    await expect(promise).rejects.toBeInstanceOf(CancelledError);
  });
});
