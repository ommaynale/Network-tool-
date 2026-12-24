import { Component, lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { allSpots, EXTRA_ID, EXTRA_LIMIT, MAX_NAME_LENGTH, ROOM } from '../shared/spots.js';
import { formatNumber, SPEED_BANDS, speedColor, UNMEASURED_COLOR } from '../shared/readings.js';
import { api } from './api.js';
import { CancelledError, MAX_DATA_MB, runSpeedTest } from './runSpeedTest.js';

const Room3D = lazy(() => import('./Room3D.jsx'));

const PHASES = { latency: 'Checking latency…', download: 'Testing download…', upload: 'Testing upload…' };
const REFRESH_MS = 5000;

class RoomBoundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <p className="room-message">
        The 3D room could not start in this browser (WebGL may be off). You can still measure and see readings in the list.
      </p>
    );
  }
}

export default function App() {
  const [state, setState] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [selectedId, setSelectedId] = useState('front-left');
  const [running, setRunning] = useState(null); // { spotId, phase }
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [online, setOnline] = useState(navigator.onLine);
  const abortRef = useRef(null);
  const changes = useRef(0); // lets a slow refresh be ignored after a newer change

  const refresh = useCallback(async () => {
    const seen = changes.current;
    try {
      const next = await api.getState();
      if (seen === changes.current) setState(next);
      setLoadError('');
    } catch (err) {
      setLoadError(err.message);
    }
  }, []);

  // Keep laptop and phone in sync, but stay quiet while a test is running.
  const locked = Boolean(running) || busy;
  useEffect(() => {
    if (locked) return undefined;
    refresh();
    const timer = setInterval(() => !document.hidden && refresh(), REFRESH_MS);
    return () => clearInterval(timer);
  }, [locked, refresh]);

  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);

  const change = async (action) => {
    setBusy(true);
    setError('');
    changes.current++;
    try {
      setState(await action());
      return true;
    } catch (err) {
      setError(err.message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const spots = allSpots(state?.extraSpot);
  const selected = spots.find((spot) => spot.id === selectedId) ?? spots[0];
  const readings = state?.readings ?? {};
  const reading = readings[selected.id];

  const measure = async () => {
    const spot = selected;
    const hadReading = Boolean(reading);
    const controller = new AbortController();
    abortRef.current = controller;
    setError('');
    setRunning({ spotId: spot.id, phase: 'latency' });
    try {
      const metrics = await runSpeedTest({
        signal: controller.signal,
        onPhase: (phase) => setRunning({ spotId: spot.id, phase }),
      });
      await change(() => api.saveReading(spot.id, metrics));
    } catch (err) {
      if (!(err instanceof CancelledError)) {
        setError(`${spot.name}: ${err.message}${hadReading ? ' The earlier reading was kept.' : ' Nothing was saved.'}`);
      }
    } finally {
      setRunning(null);
    }
  };

  return (
    <div className="app">
      <header>
        <h1>Room Speed Map</h1>
        <p>
          Measures <strong>internet speed</strong> at each spot. This is not Wi-Fi signal strength.
        </p>
      </header>

      <section className="room" aria-label="3D room">
        <div className="room-canvas">
          <RoomBoundary>
            <Suspense fallback={<p className="room-message">Loading 3D room…</p>}>
              <Room3D
                spots={spots}
                readings={readings}
                selectedId={selected.id}
                onSelect={(id) => !running && setSelectedId(id)}
              />
            </Suspense>
          </RoomBoundary>
        </div>
        <Legend />
      </section>

      <main className="panel">
        {!online && <p className="alert" role="alert">You are offline. Connect to the internet to measure.</p>}
        {loadError && <p className="alert" role="alert">{loadError}</p>}
        {error && <p className="alert" role="alert">{error}</p>}

        <h2>1. Stand at a spot and pick it</h2>
        <p className="note">Left and right are as you face the window.</p>
        <div className="spots">
          {spots.map((spot) => (
            <button
              key={spot.id}
              type="button"
              className="spot"
              aria-pressed={spot.id === selected.id}
              disabled={Boolean(running)}
              onClick={() => setSelectedId(spot.id)}
              data-spot={spot.id}
            >
              <span className="dot" style={{ background: speedColor(readings[spot.id]) }} />
              <span className="spot-name">{spot.name}</span>
              <span className="spot-value">
                {readings[spot.id] ? `${formatNumber(readings[spot.id].download)} Mbps` : 'Not measured'}
              </span>
            </button>
          ))}
        </div>
        {state && !state.extraSpot && !running && (
          <AddSpot
            busy={busy}
            onAdd={async (spot) => {
              if (await change(() => api.addExtraSpot(spot))) setSelectedId(EXTRA_ID);
            }}
          />
        )}

        <h2>2. Measure</h2>
        <div className="card" data-testid="details">
          <h3>{selected.name}</h3>
          <p className="note">{selected.hint}</p>
          <dl>
            <Metric label="Download" value={reading?.download} unit="Mbps" />
            <Metric label="Upload" value={reading?.upload} unit="Mbps" />
            <Metric label="Latency" value={reading?.latency} unit="ms" />
            <Metric label="Jitter" value={reading?.jitter} unit="ms" />
          </dl>
          {reading && (
            <p className="note">
              Measured <time dateTime={reading.measuredAt}>{new Date(reading.measuredAt).toLocaleString()}</time>
            </p>
          )}

          {running ? (
            <div className="running">
              <p role="status">{PHASES[running.phase] ?? 'Testing…'} Stay at this spot.</p>
              <button type="button" onClick={() => abortRef.current?.abort()}>Cancel</button>
            </div>
          ) : (
            <div className="actions">
              <button type="button" className="primary" disabled={!state || busy || !online} onClick={measure}>
                {reading ? 'Measure again' : 'Measure'}
              </button>
              {reading && (
                <button type="button" disabled={busy} onClick={() => change(() => api.deleteReading(selected.id))}>
                  Delete reading
                </button>
              )}
              {selected.id === EXTRA_ID && (
                <button type="button" disabled={busy} onClick={() => change(() => api.removeExtraSpot())}>
                  Remove spot
                </button>
              )}
            </div>
          )}
        </div>
        <p className="note">
          Each test can use up to {MAX_DATA_MB} MB on a fast connection. Use the same device at every spot for a fair
          comparison. Tests run against Cloudflare, which receives the results.
        </p>
      </main>
    </div>
  );
}

function Metric({ label, value, unit }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>
        {value === undefined ? <span className="unmeasured">Not measured</span> : <>{formatNumber(value)} <small>{unit}</small></>}
      </dd>
    </div>
  );
}

function Legend() {
  return (
    <div className="legend">
      <span className="legend-title">Download, Mbps</span>
      {[...SPEED_BANDS].reverse().map((band) => (
        <span key={band.label}><i className="dot" style={{ background: band.color }} />{band.label}</span>
      ))}
      <span><i className="dot" style={{ background: UNMEASURED_COLOR }} />Not measured</span>
    </div>
  );
}

function AddSpot({ busy, onAdd }) {
  const [name, setName] = useState('');
  const [x, setX] = useState(0);
  const [z, setZ] = useState(1);
  const slider = { type: 'range', min: -EXTRA_LIMIT, max: EXTRA_LIMIT, step: 0.1 };
  return (
    <details className="add-spot">
      <summary>Add a sixth spot</summary>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onAdd({ name, x, z });
        }}
      >
        <label>
          Name
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={MAX_NAME_LENGTH} placeholder="Bed" required />
        </label>
        <label>
          Left to right: {(x + ROOM.width / 2).toFixed(1)} m from the left wall
          <input {...slider} value={x} onChange={(e) => setX(Number(e.target.value))} />
        </label>
        <label>
          Front to back: {(z + ROOM.depth / 2).toFixed(1)} m from the window wall
          <input {...slider} value={z} onChange={(e) => setZ(Number(e.target.value))} />
        </label>
        <button type="submit" disabled={busy || !name.trim()}>Add spot</button>
      </form>
    </details>
  );
}
