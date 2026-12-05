const {createDatabase,createTestPool}=require('../server/tests/fixtures/postgres');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const postgres = require('../server/src/config/postgres');
const bcrypt = require('../server/node_modules/bcrypt');
const request = require('../server/node_modules/supertest');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const base = process.env.UI_BASE_URL || 'http://localhost:5173';
const database = 'naicgo_landing_test_' + randomBytes(8).toString('hex');
process.env.NODE_ENV = 'test';
process.env.CLIENT_ORIGIN = base;
process.env.PGDATABASE = database;

const env = require('../server/src/config/env');
const { query, pool } = require('../server/src/config/db');
const app = require('../server/src/app');
const password = 'NaicGo-landing-fixture-123!';
const terminalName = 'Landing test boarding point';
const unverifiedName = 'Landing test published unverified';
const draftName = 'Landing test private draft';
const destination = 'Landing test destination';

async function run() {
  const conn = await createDatabase(database,{referenceData:true});
  let createdDatabase = false;
  let browser, server;
  try {
    createdDatabase=true;
    const hash = await bcrypt.hash(password, 6);
    await query(`INSERT INTO users (username,email,password_hash,full_name,role,status) VALUES
      ('landing_admin','landing-admin@test.invalid',?,'Landing Test Admin','admin','active'),
      ('landing_rider','landing-rider@test.invalid',?,'Landing Test Rider','commuter','active') RETURNING id`, [hash,hash]);
    const admin = request.agent(app);
    assert.equal((await admin.post('/api/auth/login').send({identifier:'landing_admin',password})).status,200);
    const { id:busId } = (await query("SELECT id FROM vehicle_types WHERE code='bus'"))[0];
    const { id:tricycleId } = (await query("SELECT id FROM vehicle_types WHERE code='tricycle'"))[0];
    const terminal = { name:terminalName,address:'Isolated test address',barangay:'Test barangay',latitude:14.3218,
      longitude:120.7718,status:'active',vehicle_type_ids:[busId,tricycleId],operating_hours:'Test-only schedule' };
    const added = await admin.post('/api/admin/terminals').send(terminal);
    assert.equal(added.status,201,JSON.stringify(added.body));
    const terminalId = added.body.data.id;
    assert.deepEqual((await request(app).get('/api/terminals?map=1')).body.data,[]);
    assert.equal((await request(app).get('/api/terminals/' + terminalId)).status,404);

    await new Promise((resolve) => { server = app.listen(0,'127.0.0.1',resolve); });
    const api = new URL('http://127.0.0.1:' + server.address().port);
    browser = await chromium.launch({ headless:true, ...(process.env.BROWSER_CHANNEL ? {channel:process.env.BROWSER_CHANNEL} : {}) });
    const context = await browser.newContext({ viewport:{width:1440,height:1000} });
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    const errors = [];
    page.on('pageerror',(error) => errors.push(error.message));
    let failTerminals = false, failLogout = false;
    await context.route('**/api/**',async (intercept) => {
      const url = new URL(intercept.request().url());
      if (url.pathname === '/api/terminals/events') return intercept.abort();
      if ((failTerminals && url.pathname === '/api/terminals') || (failLogout && url.pathname === '/api/auth/logout')) {
        return intercept.fulfill({ status:503,json:{ success:false,message:'Fixture request temporarily unavailable' } });
      }
      const headers = await intercept.request().allHeaders();
      return intercept.fulfill({ response:await intercept.fetch({ url:api.origin + url.pathname + url.search,headers:{ ...headers,host:api.host } }) });
    });

    await page.goto(base);
    await page.getByRole('heading',{name:'No terminals published yet'}).waitFor();
    await page.getByText('No terminal locations have been published yet.').waitFor();

    const toda = await admin.post('/api/admin/operators').send({ name:'Landing test TODA',organization_type:'toda',acronym:'LTT',
      status:'active',verification_status:'verified',verified_at:'2025-01-01',verification_source:'Isolated test association evidence',
      contact_info:'Contact fixture for private field check',vehicle_type_ids:[tricycleId] });
    assert.equal(toda.status,201,JSON.stringify(toda.body));
    const profile = { category:'terminal_facility',jurisdiction_status:'documented_naic',road_access:'direct_main_road',
      coordinate_status:'field_confirmed',publication_status:'published',scope_evidence:'Synthetic evidence used only for the isolated browser test',
      source_url:'https://example.test/location-evidence',admin_notes:'Internal admin fixture must never be public' };
    const evidence = 'Isolated test field evidence';
    const approved = await admin.put('/api/admin/terminals/' + terminalId).send({ ...terminal,verification_status:'verified',
      verified_at:'2025-01-01',verification_source:evidence,research:profile,operator_links:[{
        operator_id:toda.body.data.id,association_kind:'confirmed_service',verification_status:'verified',evidence_reference:evidence,
      }] });
    assert.equal(approved.status,200,JSON.stringify(approved.body));
    const second = await admin.post('/api/admin/terminals').send({ ...terminal,name:unverifiedName,latitude:14.32185,
      duplicates_confirmed:true,verification_source:evidence,research:{ ...profile,coordinate_status:'map_supported' } });
    assert.equal(second.status,201,JSON.stringify(second.body));
    const hidden = await admin.post('/api/admin/terminals').send({ ...terminal,name:draftName,latitude:14.325,longitude:120.775,duplicates_confirmed:true });
    assert.equal(hidden.status,201,JSON.stringify(hidden.body));

    const points = [[120.7718,14.3218],[120.772,14.32195],[120.7724,14.3221]];
    const stops = [terminalName,'Landing test intermediate stop',destination].map((name,index) => ({
      name, terminal_id:index === 0 ? terminalId : null, latitude:points[index][1], longitude:points[index][0],
      is_boarding:index === 0, is_dropoff:index === 2,
    }));
    const route = await admin.post('/api/admin/routes').send({ code:'BUS-LANDING-TEST',name:'Landing test bus route',
      origin:terminalName,destination,vehicle_type_id:busId,status:'active',verification_status:'verified',verified_at:'2025-01-01',
      stops,terminals:[{ terminal_id:terminalId,role:'origin' }],
      path:{ evidence_reference:evidence,segments:[{ type:'bus',waypoints:[points[0],points[2]], geometry:{ type:'LineString',coordinates:points },road_reviewed:true }] } });
    assert.equal(route.status,201,JSON.stringify(route.body));
    const routeId = route.body.data.id;
    const fare = await admin.post('/api/admin/fares').send({ route_id:routeId,passenger_category:'student',fare_type:'fixed',
      amount_min:17.5,source:'Landing test fare source',effective_date:'2025-01-01',verified_at:'2025-01-01',verification_status:'verified',is_current:true });
    assert.equal(fare.status,201,JSON.stringify(fare.body));

    const guest = request(app);
    const stale = { Cookie:env.cookieName + '=expired-test-cookie' };
    for (const endpoint of ['/api/terminals/' + terminalId,'/api/routes/' + routeId,'/api/routes','/api/fares','/api/overview','/api/terminals?map=1']) {
      assert.equal((await guest.get(endpoint).set(stale)).status,200,endpoint);
    }
    const pins = (await guest.get('/api/terminals?map=1').set(stale)).body.data;
    assert.deepEqual(pins.map((record) => record.id).sort(),[terminalId,second.body.data.id].sort());
    assert.equal(pins.find((record) => record.id === terminalId).associations[0].name,'Landing test TODA');
    assert.ok(!JSON.stringify(pins).includes(profile.admin_notes));
    const publicRoute = (await guest.get('/api/routes/' + routeId)).body.data;
    assert.equal(publicRoute.path.reviewed_by,undefined);
    assert.equal(publicRoute.path.evidence_reference,undefined);
    assert.equal((await guest.get('/api/commuter/dashboard').set(stale)).status,401);
    assert.equal((await guest.get('/api/admin/terminals')).status,401);

    await page.reload();
    const card = page.getByRole('article').filter({has:page.getByRole('heading',{name:terminalName,exact:true})});
    await card.waitFor();
    await page.getByText('Landing test TODA (LTT)').first().waitFor();
    const unverifiedCard = page.getByRole('article').filter({has:page.getByRole('heading',{name:unverifiedName,exact:true})});
    await unverifiedCard.getByText('Unverified',{exact:true}).waitFor();
    assert.equal(await page.getByText(draftName,{exact:true}).count(),0);
    const filters = page.getByRole('group',{name:'Filter terminals by transportation'});
    await filters.getByRole('button',{name:'Jeepney',exact:true}).click();
    await page.getByRole('heading',{name:'No published terminals for this type'}).waitFor();
    await filters.getByRole('button',{name:'All types',exact:true}).click();
    await page.locator('.transport-map-cluster').waitFor();
    await page.screenshot({ path:path.join(os.tmpdir(),'naicgo-public-landing-desktop.png') });
    await card.getByRole('button',{name:'View on Map'}).click();
    await page.locator('.leaflet-popup strong').filter({hasText:terminalName}).waitFor();
    console.log('Guest load, publication, filtering, clusters, and pin focus passed.');

    await page.getByLabel('Where are you headed?').fill(destination);
    await page.getByRole('search',{name:'Search by destination'}).getByRole('button',{name:'Search',exact:true}).click();
    await page.getByLabel('Starting location',{exact:true}).fill(terminalName);
    const [search] = await Promise.all([
      page.waitForResponse((res) => {
        const url = new URL(res.url());
        return url.pathname === '/api/routes' && url.searchParams.get('from') === terminalName && url.searchParams.get('to') === destination;
      }),
      page.getByRole('button',{name:'Search routes'}).click(),
    ]);
    assert.equal(search.status(),200);
    const { results } = (await search.json()).data;
    assert.deepEqual(results[0]?.stops.map((stop) => stop.name),stops.map((stop) => stop.name));
    const listedStops = page.locator('#find article details');
    await listedStops.locator('summary').click();
    await listedStops.locator('li').filter({hasText:'Landing test intermediate stop'}).waitFor();
    await page.getByText('Landing test fare source',{exact:true}).waitFor();
    await page.getByRole('article').getByText('₱17.50',{exact:true}).waitFor();
    await card.getByRole('link',{name:'View Routes'}).click();
    await page.waitForURL('**/routes?terminal=' + terminalId);

    failTerminals = true;
    await page.goto(base);
    await page.getByRole('button',{name:'Try again'}).first().waitFor();
    failTerminals = false;
    await page.getByRole('button',{name:'Try again'}).first().click();
    await card.waitFor();
    console.log('Public route search, ordered stops, fares, and retry passed.');

    await page.goto(base + '/login');
    await page.getByLabel(/username or email/i).fill('landing_rider');
    await page.locator('input[autocomplete="current-password"]').fill(password);
    await page.getByRole('button',{name:/log in/i}).click();
    await page.waitForURL('**/commuter/dashboard');
    const logout = page.getByRole('button',{name:'Log out'});
    failLogout = true;
    await logout.click();
    await page.getByText('Could not log out. Please try again.').waitFor();
    assert.equal(new URL(page.url()).pathname,'/commuter/dashboard');
    failLogout = false;
    await logout.click();
    await page.waitForURL(base + '/');
    await page.getByRole('link',{name:'Log in',exact:true}).waitFor();
    await card.waitFor();
    await page.reload();
    await card.waitFor();
    await page.goto(base + '/commuter/dashboard');
    await page.waitForURL('**/login?redirect=*');
    assert.equal((await query('SELECT COUNT(*) AS total FROM terminals'))[0].total,3);

    for (const width of [320,390,768]) {
      await page.setViewportSize({width,height:900});
      await page.goto(base);
      await card.waitFor();
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'Viewport overflow at ' + width);
      await page.getByRole('button',{name:'Toggle menu'}).click();
      await page.getByRole('navigation',{name:'Mobile'}).getByRole('link',{name:'Transportation Fares'}).waitFor();
      if (width === 390) {
        await page.getByRole('button',{name:'Toggle menu'}).click();
        await page.screenshot({ path:path.join(os.tmpdir(),'naicgo-public-landing-mobile.png') });
      }
    }
    assert.deepEqual(errors,[]);
    console.log('Public landing passed guest load and refresh, publication, clustered pins and popups, route search and stops, fares, Retry, login and logout, protected APIs, and 320/390/768 px menus and layouts.');
  } finally {
    if (browser) await browser.close();
    if (server) await new Promise((resolve) => server.close(resolve));
    await pool.end();
    if (createdDatabase && /^naicgo_landing_test_[a-f0-9]{16}$/.test(database)) await conn.dropTestDatabase();
    await conn.end();
  }
}

run().catch((error) => { console.error(error); process.exitCode = 1; });
