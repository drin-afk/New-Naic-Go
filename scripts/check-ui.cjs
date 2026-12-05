/* Optional browser regression check. Uses an externally installed Playwright and
 * the running local API/Vite servers; never adds transportation records.
 * Run from the repo root with PLAYWRIGHT_MODULE pointing to Playwright if needed.
 * Temporary role accounts are removed in finally.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || path.join(os.tmpdir(), 'naicgo-ui-check/node_modules/playwright'));
const bcrypt = require('../server/node_modules/bcrypt');
process.env.NODE_ENV = 'test';
process.env.CLIENT_ORIGIN = process.env.UI_BASE_URL || 'http://127.0.0.1:5173';
const { query, pool } = require('../server/src/config/db');
const app = require('../server/src/app');
const base = process.env.UI_BASE_URL || 'http://127.0.0.1:5173';
const widths = [320, 360, 375, 390, 430, 768, 1024, 1440];
const made = [];
const results = { checks: [], errors: [], limitations: [] };
const run = Date.now().toString(36);
const password = `Verify-${run}-72!`;
let browser;
let context;
let apiServer;
const artifactDir = process.env.UI_ARTIFACT_DIR || path.join(os.tmpdir(), 'naicgo-ui-artifacts');

async function settle(page) {
  await page.locator('main').waitFor();
  await page.waitForFunction(() => !document.querySelector('.skeleton'), { timeout: 20000 });
  await page.waitForTimeout(100);
}

async function inspect(page, route, role, width) {
  await page.setViewportSize({ width, height: 900 });
  await page.goto(base + route, { waitUntil: 'domcontentloaded' });
  await settle(page);
  const geometry = await page.evaluate(() => ({
    viewport: innerWidth,
    content: document.documentElement.scrollWidth,
    h1: document.querySelector('h1')?.textContent,
    invalidInputs: [...document.querySelectorAll('main input:not([type="checkbox"]):not([type="radio"]),main select,main textarea')].filter((e) => !e.closest('.data-scroll') && e.getClientRects().length && (e.getBoundingClientRect().right > innerWidth + 1 || e.getBoundingClientRect().left < -1)).length,
  }));
  assert.ok(geometry.content <= geometry.viewport + 1, `${role} ${route} at ${width}: overflow ${geometry.content}`);
  assert.equal(geometry.invalidInputs, 0, `${role} ${route} at ${width}: cropped controls`);
  assert.ok(geometry.h1, `${route}: missing page heading`);
  results.checks.push({ role, route, width, result: 'pass' });
  if (results.checks.length % 40 === 0) console.log(`${results.checks.length} responsive checks passed (${role}, ${width}px)`);
}

async function login(page, username) {
  await page.goto(base + '/login');
  await page.getByLabel('Username or email').fill(username);
  await page.getByLabel(/^Password/).fill(password);
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await page.waitForURL(/dashboard/);
  await settle(page);
}

async function createAccount(role) {
  const username = `uiv_${role}_${run}`;
  const hash = await bcrypt.hash(password, 10);
  const row = await query("INSERT INTO users (username,email,password_hash,full_name,role,status,email_verified_at,terms_accepted_at) VALUES (?,?,?,'UI verification account',?,'active',NOW(),NOW())", [username, `${username}@test.local`, hash, role]);
  made.push(row.insertId);
  if (role === 'commuter') await query('INSERT INTO commuter_profiles (user_id) VALUES (?)', [row.insertId]);
  if (role === 'driver') await query("INSERT INTO driver_profiles (user_id,vehicle_type_id,approval_status) SELECT ?,id,'approved' FROM vehicle_types WHERE code='bus'", [row.insertId]);
  return { id: row.insertId, username };
}

(async () => {
  await fs.mkdir(artifactDir, { recursive: true });
  try {
    apiServer = await new Promise((resolve) => {
      const server = app.listen(0, '127.0.0.1', () => resolve(server));
    });
    const apiBase = `http://127.0.0.1:${apiServer.address().port}`;
    browser = await chromium.launch({ channel: 'msedge', headless: true });
    context = await browser.newContext({ reducedMotion: 'reduce' });
    // Use the unchanged API in its existing test mode, which disables throttling.
    // Hundreds of viewport navigations must not exhaust the normal preview limit.
    await context.route('**/api/**', async (route) => {
      const response = await route.fetch({ url: route.request().url().replace(base, apiBase) });
      await route.fulfill({ response });
    });
    const page = await context.newPage();
    page.on('pageerror', (error) => results.errors.push(error.message));
    const terminals = await (await context.request.get(apiBase + '/api/terminals')).json();
    const routes = await (await context.request.get(apiBase + '/api/routes')).json();
    const publicRoutes = ['/', '/routes', '/terminals', '/transport/bus', '/transport/jeepney', '/transport/tricycle', '/fares', '/advisories', '/about', '/contact', '/privacy', '/terms', '/login', '/register', '/register/driver', '/forgot-password', '/reset-password', '/verify-email', '/missing-page'];
    if (terminals.data?.[0]) publicRoutes.push(`/terminals/${terminals.data[0].id}`);
    if (routes.data?.results?.[0]) publicRoutes.push(`/routes/${routes.data.results[0].id}`);
    else results.limitations.push('No route records in the local database; populated route results require browser-only fixtures.');
    for (const width of widths) for (const route of publicRoutes) await inspect(page, route, 'guest', width);
    for (const width of [390, 1440]) {
      await inspect(page, '/', 'guest', width);
      await page.screenshot({ path: path.join(artifactDir, `landing-${width}.png`), fullPage: true });
    }
    await page.setViewportSize({ width: 390, height: 900 });
    await page.goto(base + '/');
    await settle(page);
    await page.getByLabel('Starting location', { exact: true }).fill('Boarding location');
    await page.getByLabel('Destination', { exact: true }).fill('Destination location');
    await page.getByRole('button', { name: 'Swap starting location and destination' }).click();
    assert.equal(await page.getByLabel('Starting location', { exact: true }).inputValue(), 'Destination location');
    await page.getByRole('button', { name: 'Find Your Route', exact: true }).click();
    await page.waitForURL(/routes\?from=Destination/);
    await settle(page);
    await page.getByRole('button', { name: 'Show map', exact: true }).click();
    await page.getByRole('region', { name: 'Interactive transportation map of Naic' }).waitFor({ state: 'visible' });
    await page.getByRole('button', { name: 'Toggle menu' }).click();
    await page.getByRole('navigation', { name: 'Mobile', exact: true }).waitFor();
    await page.keyboard.press('Escape');
    assert.equal(await page.getByRole('button', { name: 'Toggle menu' }).getAttribute('aria-expanded'), 'false');
    results.checks.push({ interaction: 'guest search, swap, map expansion, mobile navigation and Escape', result: 'pass' });

    for (const role of ['commuter', 'driver', 'admin']) {
      await context.clearCookies();
      const account = await createAccount(role);
      await login(page, account.username);
      const roleRoutes = {
        commuter: ['/commuter/dashboard', '/commuter/profile', '/commuter/reports', '/commuter/reports/new', '/notifications'],
        driver: ['/driver/dashboard', '/driver/profile', '/driver/vehicles', '/driver/assignments', '/driver/update-requests', '/notifications'],
        admin: ['/admin/dashboard', '/admin/terminals', '/admin/routes', '/admin/fares', '/admin/vehicles', '/admin/assignments', '/admin/drivers', '/admin/users', '/admin/update-requests', '/admin/reports', '/admin/obstructions', '/admin/analytics', '/admin/audit-logs', '/admin/profile', '/notifications'],
      }[role];
      for (const width of widths) for (const route of roleRoutes) await inspect(page, route, role, width);
      if (role === 'commuter') {
        await page.goto(base + '/commuter/reports/new');
        await settle(page);
        await page.getByRole('button', { name: 'Submit report', exact: true }).click();
        const invalid = page.locator('[aria-invalid="true"]');
        assert.ok(await invalid.count() >= 3);
        assert.ok(await invalid.first().getAttribute('aria-describedby'));
        results.checks.push({ interaction: 'report form validation and associated errors', result: 'pass' });
      }
      if (role === 'admin') {
        await page.setViewportSize({ width: 390, height: 900 });
        await page.goto(base + '/admin/terminals');
        await settle(page);
        await page.getByRole('button', { name: /Add terminal/i }).click();
        const dialog = page.getByRole('dialog');
        await dialog.waitFor();
        const nameInput = dialog.getByLabel('Terminal name', { exact: false });
        await nameInput.fill('Unsaved keyboard check');
        assert.equal(await nameInput.inputValue(), 'Unsaved keyboard check');
        assert.ok(await nameInput.evaluate((e) => e === document.activeElement));
        const controls = dialog.locator('a[href],button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex="0"]');
        const visible = await controls.evaluateAll((elements) => elements.filter((e) => e.getClientRects().length).map((e) => e.outerHTML));
        for (let i = 0; i < visible.length + 2; i++) {
          await page.keyboard.press('Tab');
          assert.ok(await dialog.evaluate((e) => e.contains(document.activeElement)), 'focus escaped modal');
        }
        await page.keyboard.press('Escape');
        await dialog.waitFor({ state: 'hidden' });
        results.checks.push({ interaction: 'terminal editor input focus, keyboard containment and Escape', result: 'pass' });
      }
      await page.setViewportSize({ width: 390, height: 900 });
      await page.getByRole('button', { name: 'Open menu', exact: true }).click();
      const drawer = page.getByRole('dialog', { name: 'Account navigation' });
      await drawer.waitFor();
      await page.keyboard.press('Escape');
      await drawer.waitFor({ state: 'hidden' });
      await page.getByRole('button', { name: 'Open menu', exact: true }).click();
      await drawer.getByRole('button', { name: 'Log out', exact: true }).click();
      await page.waitForURL(base + '/');
      results.checks.push({ interaction: `${role} real login, drawer and logout`, result: 'pass' });
    }
    assert.deepEqual(results.errors, []);
  } catch (error) {
    results.failure = error.stack;
    process.exitCode = 1;
  } finally {
    await browser?.close();
    if (apiServer) await new Promise((resolve) => apiServer.close(resolve));
    if (made.length) await query('DELETE FROM users WHERE id IN (?)', [made]);
    await pool.end();
    await fs.writeFile(path.join(artifactDir, 'results.json'), JSON.stringify(results, null, 2));
    console.log(JSON.stringify({ checks: results.checks.length, errors: results.errors, failure: results.failure, limitations: results.limitations, artifacts: artifactDir }, null, 2));
  }
})();
