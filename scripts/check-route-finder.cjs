/** Browser acceptance on REAL existing records. No database writes or invented service data. */
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE || path.join(os.tmpdir(),'naicgo-ui-check/node_modules/playwright'));
const base=process.env.UI_BASE_URL || 'http://localhost:5173';
process.env.CLIENT_ORIGIN=base;
const db=require('../server/src/config/db'),app=require('../server/src/app');
const artifacts=path.resolve(__dirname,'../docs/route-finder-qa');
let server,browser,page;const checks=[],errors=[];
const record=check=>{checks.push({check,result:'pass'});console.log(check);};
const ready=async()=>{await page.locator('main').waitFor();await page.waitForFunction(()=>!document.querySelector('.skeleton'));};
(async()=>{try{
  await fs.mkdir(artifacts,{recursive:true});
  const [terminal]=await db.query("SELECT id,name,latitude,longitude FROM terminals WHERE name LIKE '%Indang%' AND status='active' AND publication_state='published' LIMIT 1");
  assert.ok(terminal,'The acceptance test requires the existing Naic–Indang terminal');
  const [destination]=await db.query('SELECT s.id,s.name,r.id AS route_id FROM route_stops s JOIN routes r ON r.id=s.route_id JOIN route_stops a ON a.route_id=r.id AND a.stop_order=1 WHERE a.terminal_id=? ORDER BY s.stop_order DESC LIMIT 1',[terminal.id]);
  const [hills]=await db.query("SELECT id FROM terminals WHERE name='Hillsview' AND status='active'");
  server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s));});
  const apiBase='http://127.0.0.1:'+server.address().port;
  browser=await chromium.launch({channel:'msedge',headless:true});
  const context=await browser.newContext({viewport:{width:1440,height:1000},reducedMotion:'reduce'});
  await context.route('**/api/**',async route=>{const u=new URL(route.request().url()),url=apiBase+u.pathname+u.search;if(u.pathname==='/api/terminals/events')return route.continue({url});const response=await route.fetch({url,headers:await route.request().allHeaders()});return route.fulfill({response});});
  page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  await page.goto(base+'/routes');await ready();
  const origin=page.getByRole('combobox',{name:'Starting location'}),target=page.getByRole('combobox',{name:'Destination',exact:true});
  await origin.fill('indang');await page.getByRole('option').filter({hasText:terminal.name}).first().click();
  await target.fill('Indang');await page.getByRole('option').filter({hasText:/^Indang/}).first().click();
  await page.getByRole('button',{name:'Search routes',exact:true}).click();await ready();
  await page.waitForURL(u=>u.searchParams.get('fromTerminalId')===String(terminal.id) && u.searchParams.get('toStopId')===String(destination.id));
  await page.getByRole('heading',{name:terminal.name+' → '+destination.name,exact:true}).waitFor();
  await page.getByText('Registered transportation with walking access.',{exact:false}).waitFor();
  assert.ok(await page.locator('.leaflet-marker-icon').count()>=2);
  assert.ok(await page.locator('.leaflet-overlay-pane path').count()>0);
  record('Guest selects actual database suggestions; IDs survive submission; registered route, road polyline and both endpoint markers appear');
  for(const width of [320,390,768,1440]) {
    await page.setViewportSize({width,height:1000});
    if(width<1024 && !(await page.locator('#route-map-panel').isVisible()))await page.getByRole('button',{name:'Show map',exact:true}).click();
    await page.waitForFunction(()=>document.documentElement.scrollWidth<=innerWidth+1);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    await page.waitForFunction(()=>{const map=document.querySelector('.leaflet-container')?.getBoundingClientRect();if(!map)return false;return [...document.querySelectorAll('.leaflet-marker-icon')].every(n=>{const r=n.getBoundingClientRect();return r.x>=map.x-10 && r.right<=map.right+10 && r.y>=map.y-10 && r.bottom<=map.bottom+10;});});
    await page.screenshot({path:path.join(artifacts,`route-${width}.png`),fullPage:true});record('Route finder and map fit '+width+' px');
  }
  const directUrl=page.url();
  await page.getByRole('button',{name:'Swap starting location and destination'}).click();
  await page.getByRole('button',{name:'Search routes',exact:true}).click();await ready();
  await page.getByText('No registered transportation journey connects these locations',{exact:true}).waitFor();
  assert.equal(new URL(page.url()).searchParams.get('fromStopId'),String(destination.id));
  record('Swap preserves destination identity and does not fabricate a reverse service');
  if(hills){
    await page.goto(base+`/routes?from=Hillsview&fromTerminalId=${hills.id}&to=Indang&toStopId=${destination.id}`);await ready();
    await page.getByText('1 transfer',{exact:true}).waitFor();
    assert.ok(await page.getByText(/^Walk:/).count()>0);assert.ok(await page.getByText('View Route',{exact:true}).count()>=2);
    record('Actual Hillsview bus → walking transfer → Naic–Indang jeepney timeline appears');
    await page.screenshot({path:path.join(artifacts,'connecting-journey.png'),fullPage:true});
  }
  await page.route('**/api/journeys/directions',r=>r.fulfill({status:503,contentType:'application/json',body:JSON.stringify({success:false,message:'QA simulated routing outage'})}));
  await page.goto(directUrl);await ready();await page.getByText('QA simulated routing outage',{exact:true}).waitFor();
  assert.ok(await page.getByRole('button',{name:'Retry directions'}).isVisible());
  assert.ok(await page.getByRole('link',{name:'View Route',exact:true}).count());
  record('Routing outage offers Retry directions while retaining the registered service and saved map');
  await page.unroute('**/api/journeys/directions');await page.getByRole('button',{name:'Retry directions'}).click();
  await page.getByText('Registered transportation with walking access.',{exact:false}).waitFor();
  record('Directions retry recovers');
  await context.clearPermissions();await page.getByRole('button',{name:'Use current location',exact:true}).click();
  await page.getByText(/Location permission was denied or your position is unavailable/).waitFor();record('Denied location permission leaves terminal and address search usable');
  await context.grantPermissions(['geolocation']);await context.setGeolocation({latitude:Number(terminal.latitude),longitude:Number(terminal.longitude)});
  await page.getByRole('button',{name:'Use current location',exact:true}).click();await page.getByRole('combobox',{name:'Starting location'}).waitFor();
  await page.waitForFunction(()=>[...document.querySelectorAll('input[role=combobox]')].some(n=>n.value==='Current location'));
  await page.getByRole('button',{name:'Search routes',exact:true}).click();await ready();
  await page.waitForURL(u=>u.searchParams.get('fromLat')===String(terminal.latitude) && !u.searchParams.has('fromTerminalId'));
  await page.getByRole('link',{name:'View Route',exact:true}).waitFor();record('Permitted current location retains real coordinates and finds the registered boarding service');
  await page.route('**/api/routes?*',r=>r.fulfill({status:503,contentType:'application/json',body:JSON.stringify({success:false,message:'QA simulated search outage'})}));
  await page.goto(base+'/routes?from=Naic&to=Indang');await ready();await page.getByText('QA simulated search outage',{exact:true}).waitFor();
  assert.equal(await page.getByText('No registered transportation journey connects these locations',{exact:true}).count(),0);
  record('Search API failure is displayed as a technical error, not an empty transportation result');
  await page.unroute('**/api/routes?*');
  const [commuter]=await db.query("SELECT id,role FROM users WHERE role='commuter' AND status='active' LIMIT 1");
  if(commuter){
    await context.addCookies([{name:require('../server/src/config/env').cookieName,value:require('../server/src/shared/utils/tokens').signSession(commuter),url:base,httpOnly:true,sameSite:'Lax'}]);
    const loggedIn=page.waitForResponse(r=>r.url().includes('/api/auth/me') && r.status()===200);
    await page.goto(directUrl);await loggedIn;await ready();await page.getByRole('link',{name:'View Route',exact:true}).waitFor();record('Existing registered commuter can run the same public route search');
  }
  assert.deepEqual(errors,[]);record('No browser runtime errors');
}catch(e){process.exitCode=1;checks.push({result:'fail',error:e.stack});console.error(e.stack);if(page){await page.screenshot({path:path.join(artifacts,'failure.png'),fullPage:true}).catch(()=>{});await fs.writeFile(path.join(artifacts,'failure.txt'),await page.locator('body').innerText().catch(()=>''));}}
finally{await browser?.close();if(server){server.closeAllConnections();await new Promise(r=>server.close(r));}await db.pool.end();await fs.writeFile(path.join(artifacts,'browser-results.json'),JSON.stringify({checks,errors,records:'Existing database records; no transportation data inserted or modified. Provider outage tests explicitly simulated.'},null,2));}})();
