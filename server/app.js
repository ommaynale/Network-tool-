import express from 'express';
import { allSpots, EXTRA_ID, parseExtraSpot } from '../shared/spots.js';
import { parseMetrics } from '../shared/readings.js';

function httpError(status, message) {
  return Object.assign(new Error(message), { status, expose: true });
}

function parse(parser, body) {
  try {
    return parser(body);
  } catch (err) {
    throw httpError(400, err.message);
  }
}

export function createApp(store, { staticDir } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '10kb' }));

  app.get('/api/state', async (req, res) => {
    res.set('Cache-Control', 'no-store').json(await store.read());
  });

  // One reading per spot: measuring again replaces it.
  app.put('/api/readings/:spotId', async (req, res) => {
    const metrics = parse(parseMetrics, req.body);
    const { spotId } = req.params;
    res.json(
      await store.update((data) => {
        if (!allSpots(data.extraSpot).some((spot) => spot.id === spotId)) {
          throw httpError(404, 'That spot does not exist.');
        }
        data.readings[spotId] = { ...metrics, measuredAt: new Date().toISOString() };
      }),
    );
  });

  app.delete('/api/readings/:spotId', async (req, res) => {
    const { spotId } = req.params;
    res.json(
      await store.update((data) => {
        if (!Object.hasOwn(data.readings, spotId)) {
          throw httpError(404, 'There is no reading for that spot.');
        }
        delete data.readings[spotId];
      }),
    );
  });

  app.put('/api/extra-spot', async (req, res) => {
    const spot = parse(parseExtraSpot, req.body);
    res.json(
      await store.update((data) => {
        // Moving a measured spot would make its reading wrong, so remove it first.
        if (data.extraSpot) throw httpError(409, 'Remove the current extra spot first.');
        data.extraSpot = spot;
      }),
    );
  });

  app.delete('/api/extra-spot', async (req, res) => {
    res.json(
      await store.update((data) => {
        if (!data.extraSpot) throw httpError(404, 'There is no extra spot.');
        data.extraSpot = null;
        delete data.readings[EXTRA_ID];
      }),
    );
  });

  app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }));
  if (staticDir) app.use(express.static(staticDir));

  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    const status = err.status ?? 500;
    if (status >= 500) console.error(err);
    res.status(status).json({
      error: status < 500 ? err.message : 'The server could not read or save the readings file.',
    });
  });

  return app;
}
