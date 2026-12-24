// Real-browser check using installed Chrome. Needs `npm run build` first.
// Uses temporary data files, so your saved readings are never touched.
// The "real" flow runs two genuine speed tests; failure cases are simulated.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright-core';

const root = path.resolve(import.meta.dirname, '..');
const out = path.join(root, 'e2e', 'output');
await mkdir(out, { recursive: true });
const log = (msg) => console.log(`ok  ${msg}`);

const lanAddress = Object.entries(os.networkInterfaces())
  .sort(([a], [b]) => /wi-?fi|wlan/i.test(b) - /wi-?fi|wlan/i.test(a))
  .flatMap(([, list]) => list)
  .find((a) => a.family === 'IPv4' && !a.internal)?.address;

async function withServer(port, run) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'room-speed-e2e-'));
  const server = spawn(process.execPath, ['server/index.js'], {
    cwd: root,
    env: { ...process.env, PORT: port, DATA_FILE: path.join(dir, 'readings.json') },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  try {
    await new Promise((resolve, reject) => {
      server.stdout.on('data', (d) => String(d).includes('is running') && resolve());
      server.on('exit', () => reject(new Error(`Server on port ${port} did not start`)));
    });
    await run();
  } finally {
    server.kill();
    await rm(dir, { recursive: true, force: true });
  }
}

async function openPage(browser, url, options) {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  page.problems = [];
  page.on('pageerror', (e) => page.problems.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && page.problems.push(m.text()));
  await page.goto(url);
  await page.waitForFunction(() => document.querySelectorAll('.label strong').length >= 5);
  return page;
}

const label = (page, id) => page.locator(`[data-label="${id}"]`);
const position = async (page, id) => {
  const b = await label(page, id).boundingBox();
  return [b.x, b.y];
};
const spread = async (page) => {
  const [a, b] = [await position(page, 'back-left'), await position(page, 'back-right')];
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
};
const state = (page) => page.evaluate(() => fetch('/api/state').then((r) => r.json()));

async function measure(page, id) {
  await page.locator(`[data-spot="${id}"]`).click();
  const started = Date.now();
  await page.getByRole('button', { name: /^Measure/ }).click();
  await page.locator('.running').waitFor();
  await page.locator('.running').waitFor({ state: 'detached', timeout: 190_000 });
  assert.equal(await page.locator('.alert').count(), 0, await page.locator('.alert').allTextContents().then(String));
  const reading = (await state(page)).readings[id];
  assert.ok(reading, 'reading saved');
  console.log(`    ${id}: ${JSON.stringify(reading)} in ${((Date.now() - started) / 1000).toFixed(1)} s`);
  const shown = await label(page, id).locator('strong').textContent();
  assert.ok(Math.abs(parseFloat(shown) - reading.download) <= 0.51, `3D label "${shown}" matches the saved value`);
  return reading;
}

async function realFlow(browser) {
  const desktop = await openPage(browser, 'http://localhost:3101', { viewport: { width: 1280, height: 800 } });
  assert.deepEqual(await desktop.locator('.label strong').allTextContents(), Array(5).fill('Not measured'));
  log('desktop: all 5 spots start as "Not measured"');

  const box = await desktop.locator('canvas').boundingBox();
  const clip = { x: box.x + box.width * 0.25, y: box.y + 5, width: box.width * 0.5, height: box.height * 0.45 };
  const first = await desktop.screenshot({ clip });
  await desktop.waitForTimeout(700);
  assert.ok(!first.equals(await desktop.screenshot({ clip })));
  log('desktop: the scene moves on its own (ceiling fan)');

  const one = await measure(desktop, 'front-left');
  await desktop.screenshot({ path: path.join(out, 'desktop.png') });
  log('desktop: real measurement appears in the 3D room');

  const before = await position(desktop, 'front-left');
  const mid = [box.x + box.width / 2, box.y + box.height * 0.85];
  await desktop.mouse.move(...mid);
  await desktop.mouse.down();
  await desktop.mouse.move(mid[0] + 220, mid[1], { steps: 8 });
  await desktop.mouse.up();
  await desktop.waitForTimeout(800);
  assert.notDeepEqual(await position(desktop, 'front-left'), before);
  await desktop.screenshot({ path: path.join(out, 'desktop-rotated.png') });
  const wide = await spread(desktop);
  await desktop.mouse.wheel(0, -500);
  await desktop.waitForTimeout(800);
  assert.ok((await spread(desktop)) > wide);
  log('desktop: mouse rotates and zooms');

  await desktop.reload();
  await label(desktop, 'front-left').getByText('Mbps').waitFor();
  log('desktop: reading survives a reload');

  // Plain http on the LAN address, like a phone would use.
  assert.ok(lanAddress, 'This computer has no network address');
  const phone = await openPage(browser, `http://${lanAddress}:3101`, {
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
  });
  await label(phone, 'front-left').getByText('Mbps').waitFor();
  const overflow = await phone.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert.ok(overflow <= 0, `no sideways scrolling (${overflow}px)`);
  log(`phone size: opens on http://${lanAddress}, shows the laptop's reading, fits the screen`);

  const two = await measure(phone, 'front-left');
  assert.ok(two.measuredAt > one.measuredAt);
  await phone.evaluate(() => window.scrollTo(0, 0));
  await phone.screenshot({ path: path.join(out, 'phone.png'), fullPage: true });
  log('phone size: measuring again replaces the reading');

  const cdp = await phone.context().newCDPSession(phone);
  const touch = (type, points) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
  const c = await phone.locator('canvas').boundingBox();
  const [cx, cy] = [c.x + c.width / 2, c.y + c.height * 0.8];
  const start = await position(phone, 'back-left');
  await touch('touchStart', [[cx, cy]]);
  for (let i = 1; i <= 6; i++) await touch('touchMove', [[cx + i * 12, cy]]);
  await touch('touchEnd', []);
  await phone.waitForTimeout(800);
  assert.notDeepEqual(await position(phone, 'back-left'), start);
  const small = await spread(phone);
  await touch('touchStart', [[cx - 30, cy], [cx + 30, cy]]);
  for (let i = 1; i <= 6; i++) await touch('touchMove', [[cx - 30 - i * 8, cy], [cx + 30 + i * 8, cy]]);
  await touch('touchEnd', []);
  await phone.waitForTimeout(800);
  assert.ok((await spread(phone)) > small);
  log('phone size: touch rotates and pinch zooms');

  await phone.getByRole('button', { name: 'Delete reading' }).click();
  await label(phone, 'front-left').getByText('Not measured').waitFor();
  await label(desktop, 'front-left').getByText('Not measured').waitFor({ timeout: 10_000 });
  log('deleting on the phone also updates the laptop');
  assert.deepEqual([...desktop.problems, ...phone.problems], []);
  log('no browser console errors');
}

async function failureFlow(browser) {
  const page = await openPage(browser, 'http://localhost:3102', { viewport: { width: 360, height: 740 } });
  const measureButton = page.getByRole('button', { name: 'Measure', exact: true });
  const nothingSaved = async () => {
    assert.deepEqual((await state(page)).readings, {});
    assert.deepEqual(new Set(await page.locator('.label strong').allTextContents()), new Set(['Not measured']));
  };

  await page.waitForTimeout(500);
  const view = await page.locator('canvas').boundingBox();
  for (const item of await page.locator('.label').all()) {
    const b = await item.boundingBox();
    assert.ok(b.x >= view.x && b.x + b.width <= view.x + view.width, 'label fits in the 3D view');
  }
  log('small phone size: no 3D label is cut off');

  await page.route('https://speed.cloudflare.com/**', (route) => route.abort());
  await measureButton.click();
  await page.locator('.alert', { hasText: 'Could not complete' }).waitFor();
  await nothingSaved();
  log('failure: unreachable test server shows an error, saves nothing');

  await page.unroute('https://speed.cloudflare.com/**');
  await page.route('https://speed.cloudflare.com/**', () => {}); // never answers
  await measureButton.click();
  await page.locator('.running').waitFor();
  await page.context().setOffline(true);
  await page.locator('.alert', { hasText: 'connection dropped' }).waitFor();
  await page.locator('.alert', { hasText: 'You are offline' }).waitFor();
  assert.ok(await measureButton.isDisabled());
  await page.context().setOffline(false);
  await nothingSaved();
  log('failure: going offline mid-test shows an error, saves nothing');

  await measureButton.click();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await measureButton.waitFor();
  await nothingSaved();
  log('cancel stops the test, saves nothing');

  await page.getByText('Add a sixth spot').click();
  await page.getByLabel('Name').fill('Bed');
  await page.getByRole('button', { name: 'Add spot' }).click();
  await label(page, 'extra').getByText('Bed').waitFor();
  await page.screenshot({ path: path.join(out, 'sixth-spot.png'), fullPage: true });
  await page.getByRole('button', { name: 'Remove spot' }).click();
  await label(page, 'extra').waitFor({ state: 'detached' });
  log('sixth spot can be added and removed');
  assert.deepEqual(page.problems.filter((p) => !/Speed test error|Failed to load resource/.test(p)), []);
}

// Separate browsers, so one page never pushes another into the background.
async function flow(port, run) {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
  try {
    await withServer(port, () => run(browser));
  } finally {
    await browser.close();
  }
}

const results = await Promise.allSettled([flow(3101, realFlow), flow(3102, failureFlow)]);
const failed = results.filter((r) => r.status === 'rejected');
failed.forEach((r) => console.error('FAILED', r.reason));
console.log(failed.length ? 'Browser check failed' : 'Browser check passed');
process.exitCode = failed.length ? 1 : 0;
