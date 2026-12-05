/** Browser smoke check of the cleaned application database. No records are written. */
process.env.NODE_ENV='test';
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const base=process.env.UI_BASE_URL || 'http://127.0.0.1:5173';process.env.CLIENT_ORIGIN=base;
const {chromium}=require(process.env.PLAYWRIGHT_MODULE || path.join(os.tmpdir(),'naicgo-ui-check/node_modules/playwright'));
const db=require('../server/src/config/db'),env=require('../server/src/config/env'),app=require('../server/src/app');
const {signSession}=require('../server/src/shared/utils/tokens');
const checks=[],errors=[];let server,browser;
const artifacts=path.join(os.tmpdir(),'naicgo-cleanup-ui');
(async()=>{try{
  await fs.mkdir(artifacts,{recursive:true});
  server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));
  const apiBase='http://127.0.0.1:'+server.address().port;
  browser=await chromium.launch({channel:'msedge',headless:true});
  const context=await browser.newContext({reducedMotion:'reduce'});
  await context.route('**/api/**',route=>{const url=new URL(route.request().url());return route.continue({url:apiBase+url.pathname+url.search});});
  const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
  page.on('response',response=>{if(response.url().includes(apiBase) && response.status()>=500)errors.push('API '+response.status()+' '+response.url());});
  const visit=async(url)=>{await page.goto(base+url);await page.locator('main').waitFor();await page.waitForFunction(()=>!document.querySelector('.skeleton'));assert.doesNotMatch(await page.locator('main').innerText(),/DEMO Terminal|DEMO-[JTB]|Demonstration value|Neighboring Town Boundary/);checks.push(url);};
  for(const url of ['/','/terminals','/routes','/fares','/transport/bus','/transport/jeepney','/transport/tricycle','/advisories'])await visit(url);
  await visit('/terminals/19');await page.locator('.leaflet-container').waitFor();assert.ok(await page.locator('.leaflet-control-attribution').innerText().then(t=>t.includes('OpenStreetMap')));
  await visit('/terminals/21');await page.locator('.leaflet-container').waitFor();
  await visit('/routes?from=ImpossiblePlaceCleanupCheck');await page.getByRole('heading',{name:'No documented route matches your search'}).waitFor();
  await visit('/fares');await page.getByText('No verified fares match your search. Fare awaiting official confirmation.').waitFor();
  for(const role of ['commuter','driver','admin']) {
    const [user]=await db.query('SELECT id,role FROM users WHERE role=? AND status=\'active\' ORDER BY id LIMIT 1',[role]);if(!user)continue;
    await context.addCookies([{name:env.cookieName,value:signSession(user),url:base,httpOnly:true,sameSite:'Lax'}]);
    await visit('/'+role+'/dashboard');
    if(role==='admin')for(const url of ['/admin/terminals','/admin/routes','/admin/fares','/admin/vehicles','/admin/assignments','/admin/research'])await visit(url);
    await context.clearCookies();
  }
  for(const width of [390,1440]){await page.setViewportSize({width,height:900});await visit('/terminals');assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await page.screenshot({path:path.join(artifacts,'terminals-'+width+'.png'),fullPage:true});}
  assert.deepEqual(errors,[]);
}catch(error){errors.push(error.stack);process.exitCode=1;}
finally{await browser?.close();if(server){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}await db.pool.end();const result={status:errors.length?'FAIL':'PASS',checks,errors,artifacts};await fs.writeFile(path.join(__dirname,'../docs/transportation-data-cleanup-ui-results.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result,null,2));}})();
