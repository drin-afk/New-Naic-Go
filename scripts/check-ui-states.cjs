/* Browser-only fixtures for states absent from the local database.
 * All API responses are intercepted. Nothing is saved to the app or database.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || path.join(os.tmpdir(), 'naicgo-ui-check/node_modules/playwright'));
const base = process.env.UI_BASE_URL || 'http://127.0.0.1:5173';
const widths = [320, 360, 375, 390, 430, 768, 1024, 1440];
const artifactDir = process.env.UI_ARTIFACT_DIR || path.join(os.tmpdir(), 'naicgo-ui-artifacts');
const fixture = (id) => ({
  id, code: `UI-TEST-${id}`, name: `UI test route ${id} with a long destination name`,
  origin: 'UI test boarding point', destination: 'UI test destination', vehicle_type: id === 1 ? 'bus' : 'jeepney',
  verification_status: 'demo', is_demo: true, status: 'active',
  fare: { fare_type: 'requires_confirmation' }, last_updated: '2026-11-14',
  terminals: [{ id: 9001, name: 'UI test terminal', role: 'origin', is_demo: true }], fares: [], fare_history: [], obstructions: [], alternatives: [],
  stops: [
    { id: 1, stop_order: 1, name: 'UI test boarding point', latitude: 14.32, longitude: 120.77, terminal_id: 9001, is_boarding: true },
    { id: 2, stop_order: 2, name: 'UI test destination', latitude: 14.325, longitude: 120.775, is_dropoff: true },
  ], availability: { vehicles: [] },
});
let user = null;
let state = 'populated';
let submitted;
let delay = 0;
const checks = [];
const errors = [];
let browser;
async function ready(page) {
  await page.locator('main').waitFor();
  await page.waitForFunction(() => !document.querySelector('.skeleton'));
}
async function fits(page, width, label) {
  const content = await page.evaluate(() => document.documentElement.scrollWidth);
  assert.ok(content <= width + 1, `${label}: ${content}px at ${width}px`);
  checks.push({ width, state: label, result: 'pass' });
}

(async () => {
  try {
    await fs.mkdir(artifactDir, { recursive: true });
    browser = await chromium.launch({ channel: 'msedge', headless: true });
    const context = await browser.newContext({ reducedMotion: 'reduce' });
    await context.route('**/api/**', async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      const endpoint = url.pathname.replace('/api', '');
      const send = (data, status = 200) => route.fulfill({ status, json: status >= 400 ? { success: false, message: 'UI test service unavailable' } : { success: true, data } });
      if (endpoint === '/auth/me') return user ? send({ user, unread_notifications: 0 }) : send(null, 401);
      if (endpoint === '/routes') {
        if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
        return state === 'error' ? send(null, 503) : send({ results: state === 'empty' ? [] : [fixture(1), fixture(2)], connections: [], suggestions: [] });
      }
      if (/^\/routes\/\d+$/.test(endpoint)) return send(fixture(1));
      if (endpoint === '/terminals') return send([]);
      if (endpoint === '/places') return send([{ name: 'UI test boarding point' }]);
      if (endpoint === '/driver/options') return send({ terminals: [{ id: 9001, name: 'UI test terminal' }] });
      if (endpoint === '/driver/vehicles') return send([{
        id: 9001, identifier: 'UI-TEST-VEHICLE', vehicle_type: 'bus', status: 'active', is_demo: true,
        description: 'Browser-only fixture', color: 'Maroon', capacity: 20,
        latest_status: 'available', latest_reported_at: new Date().toISOString(),
        assignments: [{ id: 1, terminal_id: 9001, terminal_name: 'UI test terminal', route_code: 'UI-TEST-1' }],
      }]);
      if (endpoint === '/driver/availability') {
        if (request.method() === 'POST') { submitted = request.postDataJSON(); return send({ id: 1 }, 201); }
        return send([]);
      }
      return send([]);
    });
    const page = await context.newPage();
    page.on('pageerror', (error) => errors.push(error.message));
    for (const width of widths) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(base + '/routes');
      await ready(page);
      await fits(page, width, 'populated route results');
      if (width < 1024) await page.getByRole('button', { name: 'Show map', exact: true }).click();
      await page.getByRole('button', { name: 'Show UI-TEST-2 on map' }).click();
      assert.equal(await page.getByRole('combobox', { name: 'Route shown on map' }).inputValue(), '2');
      assert.equal(await page.getByRole('button', { name: 'Show UI-TEST-2 on map' }).getAttribute('aria-pressed'), 'true');
      await page.getByRole('region', { name: 'Interactive transportation map of Naic' }).waitFor({ state: 'visible' });
      const marker = page.locator('.leaflet-marker-icon').first();
      await marker.focus();
      await page.keyboard.press('Enter');
      await page.locator('.leaflet-popup-content').waitFor({ state: 'visible' });
      await fits(page, width, 'map selection and keyboard marker popup');
      await page.goto(base + '/routes/1');
      await ready(page);
      await fits(page, width, 'route detail');
    }
    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(base + '/routes');
      await ready(page);
      if (width < 1024) await page.getByRole('button', { name: 'Show map', exact: true }).click();
      await page.screenshot({ path: path.join(artifactDir, `routes-fixture-${width}.png`), fullPage: true });
    }
    state = 'empty';
    await page.goto(base + '/routes?to=unknown');
    await ready(page);
    await page.getByText('No documented route matches your search', { exact: true }).waitFor();
    state = 'error';
    await page.reload();
    await ready(page);
    await page.getByRole('button', { name: 'Try again', exact: true }).waitFor();
    state = 'populated';
    delay = 800;
    await page.reload();
    await page.locator('.skeleton').first().waitFor({ state: 'visible' });
    await ready(page);
    delay = 0;
    checks.push({ state: 'route empty, error, retry action and loading skeleton', result: 'pass' });
    user = { id: 9001, role: 'driver', status: 'active', approval_status: 'approved', full_name: 'UI test driver', username: 'ui_test_driver', email: 'ui@test.local' };
    for (const width of widths) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(base + '/driver/vehicles');
      await ready(page);
      await fits(page, width, 'driver vehicle and availability');
      await page.getByRole('button', { name: 'Report availability', exact: true }).click();
      const dialog = page.getByRole('dialog');
      await dialog.waitFor();
      await fits(page, width, 'driver availability dialog');
      await dialog.getByRole('radio', { name: 'Unavailable', exact: true }).check();
      await dialog.getByLabel('Note (optional)').fill('Browser-only verification');
      await dialog.getByRole('button', { name: 'Submit report', exact: true }).click();
      await dialog.waitFor({ state: 'hidden' });
      assert.equal(submitted.status, 'unavailable');
      assert.equal(submitted.vehicle_id, 9001);
      await page.getByText('Availability reported.', { exact: true }).waitFor();
    }
    assert.deepEqual(errors, []);
  } catch (error) {
    checks.push({ failure: error.stack });
    process.exitCode = 1;
  } finally {
    await browser?.close();
    await fs.writeFile(path.join(artifactDir, 'fixture-results.json'), JSON.stringify({ checks, errors }, null, 2));
    console.log(JSON.stringify({ checks: checks.length, errors, failure: checks.find((c) => c.failure), artifacts: artifactDir }, null, 2));
  }
})();
