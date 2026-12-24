import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../server/app.js';
import { createStore } from '../server/store.js';

const metrics = { download: 42.5, upload: 9.1, latency: 20, jitter: 1.5 };
let dir;
let file;
let app;

beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'room-speed-'));
  file = path.join(dir, 'data', 'readings.json');
  app = createApp(createStore(file));
});
afterEach(() => rm(dir, { recursive: true, force: true }));

const getState = async () => (await request(app).get('/api/state').expect(200)).body;

describe('readings', () => {
  it('starts with nothing measured', async () => {
    expect(await getState()).toEqual({ extraSpot: null, readings: {} });
  });

  it('saves a reading with a timestamp and keeps it after a restart', async () => {
    const before = Date.now();
    await request(app).put('/api/readings/center').send(metrics).expect(200);
    app = createApp(createStore(file));
    const { center } = (await getState()).readings;
    expect(center).toMatchObject(metrics);
    expect(Date.parse(center.measuredAt)).toBeGreaterThanOrEqual(before);
    expect(JSON.parse(await readFile(file, 'utf8')).readings.center).toEqual(center);
  });

  it('replaces a reading when measured again', async () => {
    await request(app).put('/api/readings/center').send(metrics).expect(200);
    await request(app).put('/api/readings/center').send({ ...metrics, download: 80 }).expect(200);
    expect((await getState()).readings).toMatchObject({ center: { download: 80 } });
  });

  it('deletes only the chosen reading', async () => {
    await request(app).put('/api/readings/center').send(metrics);
    await request(app).put('/api/readings/back-left').send(metrics);
    await request(app).delete('/api/readings/center').expect(200);
    expect(Object.keys((await getState()).readings)).toEqual(['back-left']);
    await request(app).delete('/api/readings/center').expect(404);
  });

  it('rejects incomplete results, unknown spots and bad JSON without saving', async () => {
    await request(app).put('/api/readings/center').send({ ...metrics, upload: 0 }).expect(400);
    await request(app).put('/api/readings/center').expect(400);
    await request(app).put('/api/readings/kitchen').send(metrics).expect(404);
    await request(app).put('/api/readings/__proto__').send(metrics).expect(404);
    await request(app).put('/api/readings/extra').send(metrics).expect(404);
    await request(app).put('/api/readings/center').set('Content-Type', 'application/json').send('{oops').expect(400);
    await request(app).get('/api/nope').expect(404);
    expect((await getState()).readings).toEqual({});
  });

  it('keeps every reading when several are saved at once', async () => {
    const ids = ['front-left', 'front-right', 'back-left', 'back-right', 'center'];
    await Promise.all(ids.map((id) => request(app).put(`/api/readings/${id}`).send(metrics).expect(200)));
    expect(Object.keys((await getState()).readings).sort()).toEqual([...ids].sort());
  });

  it('reports a damaged file and does not overwrite it', async () => {
    await request(app).put('/api/readings/center').send(metrics);
    await writeFile(file, '{"readings":');
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    await request(app).get('/api/state').expect(500);
    await request(app).put('/api/readings/center').send(metrics).expect(500);
    log.mockRestore();
    expect(await readFile(file, 'utf8')).toBe('{"readings":');
  });
});

describe('extra spot', () => {
  const bed = { name: 'Bed', x: 1, z: 1 };

  it('can be added once, measured, and removed with its reading', async () => {
    await request(app).put('/api/extra-spot').send(bed).expect(200);
    await request(app).put('/api/extra-spot').send({ ...bed, x: 0 }).expect(409);
    await request(app).put('/api/readings/extra').send(metrics).expect(200);
    expect((await getState()).extraSpot).toEqual(bed);
    await request(app).delete('/api/extra-spot').expect(200);
    expect(await getState()).toEqual({ extraSpot: null, readings: {} });
    await request(app).delete('/api/extra-spot').expect(404);
  });

  it('rejects a position outside the room', async () => {
    await request(app).put('/api/extra-spot').send({ ...bed, x: 9 }).expect(400);
  });
});
