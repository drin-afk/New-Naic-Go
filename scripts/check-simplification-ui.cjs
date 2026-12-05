const {createDatabase,createTestPool}=require('../server/tests/fixtures/postgres');
/** Real browser workflows against a disposable database; never writes operational data. */
process.env.NODE_ENV='test';
process.env.OPENROUTESERVICE_API_KEY='';
process.env.OSRM_BASE_URL='https://simplification-routing.example.test';
global.fetch=async url=>{const p=url.pathname.split('/').at(-1).split(';').map(v=>v.split(',').map(Number)),a=p[0],b=p.at(-1);return {ok:true,json:async()=>({code:'Ok',routes:[{geometry:{type:'LineString',coordinates:[a,[(a[0]+b[0])/2+.0001,(a[1]+b[1])/2],b]},duration:300,legs:[{steps:[{mode:'driving'}]}]}]})};};
const base=process.env.UI_BASE_URL || 'http://127.0.0.1:5173';
process.env.CLIENT_ORIGIN=base;
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const os=require('node:os');
const crypto=require('node:crypto');
const { chromium }=require(process.env.PLAYWRIGHT_MODULE || path.join(os.tmpdir(),'naicgo-ui-check/node_modules/playwright'));
const postgres=require('../server/src/config/postgres');
const env=require('../server/src/config/env');
const db=require('../server/src/config/db');
const { signSession }=require('../server/src/shared/utils/tokens');
const database='naicgo_ui_simplification_test_'+crypto.randomBytes(6).toString('hex');
const artifacts=process.env.UI_ARTIFACT_DIR || path.join(os.tmpdir(),'naicgo-simplification-ui');
const checks=[],errors=[];
let connection,testPool,server,browser,context,createdDatabase=false,page;
const record=label=>{checks.push({ check:label,result:'pass' });console.log(label);};
async function ready(page){await page.locator('main').waitFor();await page.waitForFunction(()=>!document.querySelector('.skeleton'));}
async function fits(page,width,label){const result=await page.evaluate(()=>({ width:innerWidth,content:document.documentElement.scrollWidth,dialog:[...document.querySelectorAll('[role="dialog"] input,[role="dialog"] select,[role="dialog"] textarea')].filter(e=>e.getClientRects().length).every(e=>e.getBoundingClientRect().right<=innerWidth+1 && e.getBoundingClientRect().left>=-1) }));assert.ok(result.content<=result.width+1 && result.dialog,`${label} overflow at ${width}: ${JSON.stringify(result)}`);record(`${label} ${width}px`);}
async function dismiss(page){const dialog=page.getByRole('dialog');if(await dialog.count())await dialog.getByRole('button',{ name:'Cancel',exact:true }).click();}
async function savePublished(page){const dialog=page.getByRole('dialog');await dialog.getByRole('checkbox',{ name:/I confirm|I reviewed this information/ }).last().check();await dialog.getByRole('button',{ name:'Save and Publish',exact:true }).click();await dialog.waitFor({ state:'hidden',timeout:15000 });}

(async()=>{
  try {
    await fs.mkdir(artifacts,{ recursive:true });
    connection=await createDatabase(database);createdDatabase=true;
  testPool=createTestPool(connection);
    db.query=async(sql,params=[],conn=testPool)=>(await conn.query(sql,params))[0];
    db.transaction=async fn=>{const c=await testPool.getConnection();try{await c.beginTransaction();const v=await fn(c);await c.commit();return v;}catch(e){await c.rollback();throw e;}finally{c.release();}};
    db.ping=async()=>testPool.query('SELECT 1');
    await db.query("INSERT INTO users (id,username,email,password_hash,full_name,role,status) VALUES (1,'synthetic_ui_admin',NULL,'not-a-login-password','Synthetic UI Administrator','admin','active') RETURNING id");
    await db.query("INSERT INTO vehicle_types (id,code,name) VALUES (1,'tricycle','Tricycle'),(2,'jeepney','Jeepney'),(3,'bus','Bus') RETURNING id");
    await db.query("INSERT INTO vehicles (id,identifier,vehicle_type_id,status) VALUES (1,'UI-SYNTHETIC-BUS',3,'active') RETURNING id");
    const app=require('../server/src/app');
    server=await new Promise((resolve,reject)=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s));s.once('error',reject);});
    browser=await chromium.launch({ channel:'msedge',headless:true });
    const apiBase='http://127.0.0.1:'+server.address().port;
    const forward=route=>{const u=new URL(route.request().url());return route.continue({url:apiBase+u.pathname+u.search});};
    context=await browser.newContext({ reducedMotion:'reduce' });await context.route('**/api/**',forward);
    await context.addCookies([{ name:env.cookieName,value:signSession({ id:1,role:'admin' }),url:base,httpOnly:true,sameSite:'Lax' }]);
    page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
    await page.goto(base+'/admin/dashboard');await ready(page);
    await page.getByRole('link',{ name:'Add Terminal',exact:true }).click();let dialog=page.getByRole('dialog');await dialog.waitFor();
    await dialog.getByLabel('Terminal name').fill('UI Boarding Terminal');await dialog.getByLabel('Address or location').fill('Synthetic boarding location, Naic');
    await dialog.getByRole('checkbox',{ name:'Bus',exact:true }).check();
    const terminalMap=dialog.getByRole('region',{ name:/Map: click to select a terminal location/ });await terminalMap.scrollIntoViewIfNeeded();let box=await terminalMap.boundingBox();await terminalMap.click({ position:{ x:box.width/2,y:box.height/2 } });
    await page.waitForTimeout(600);await savePublished(page);record('Terminal added and published through dashboard quick action');
    const [origin]=await db.query("SELECT * FROM terminals WHERE name='UI Boarding Terminal'");assert.equal(origin.publication_state,'published');assert.ok(origin.latitude);
    const response=await context.request.post(apiBase+'/api/admin/terminals',{ data:{ name:'UI Destination Terminal',address:'Synthetic destination, Naic',vehicle_type_ids:[3],latitude:14.325,longitude:120.775,duplicates_confirmed:true,publication_action:'publish',accuracy_confirmed:true } });assert.equal(response.status(),201,await response.text());
    await page.goto(base+'/admin/routes?action=new');await ready(page);dialog=page.getByRole('dialog');await dialog.waitFor();
    await dialog.getByLabel('Transportation type').selectOption('3');await dialog.getByLabel('Origin terminal').fill('UI Boarding Terminal');await dialog.getByLabel('Destination terminal or location').fill('UI Destination Terminal');
    await dialog.getByLabel('Route name').fill('UI Published Route');
    await dialog.getByText('Road route ready for review',{exact:true}).waitFor();await dialog.getByRole('checkbox',{name:/I checked the suggested road route/}).check();await savePublished(page);record('Route generated automatically, reviewed and published without coordinate or JSON input');
    const [route]=await db.query("SELECT * FROM routes WHERE name='UI Published Route'");assert.equal(route.status,'active');assert.ok(route.distance_km>0);
    await page.goto(base+'/admin/fares?action=new');await ready(page);dialog=page.getByRole('dialog');await dialog.getByLabel('Transportation type').selectOption('3');await dialog.getByLabel(/^Route\s*\*?$/).fill('UI Published Route');
    await dialog.getByLabel('Fare amount (₱)').fill('25');await dialog.getByLabel('Official source or reference').fill('Synthetic UI fare order only');await dialog.getByRole('button',{ name:'Preview fare',exact:true }).click();await dialog.getByText('₱25.00',{ exact:true }).waitFor();await savePublished(page);record('Official fare previewed and published with source and automatic review date');
    await page.goto(base+'/admin/drivers?action=new');await ready(page);dialog=page.getByRole('dialog');await dialog.getByLabel('Driver name').fill('UI Municipal Driver');await dialog.getByLabel('Transportation type').selectOption('3');await dialog.getByLabel('Username').fill('ui_municipal_driver');await dialog.getByLabel('Password').fill('UiDriverTest123');await dialog.getByLabel('Vehicle',{ exact:true }).fill('UI-SYNTHETIC-BUS');await dialog.getByLabel('Route (optional)',{ exact:true }).fill('UI Published Route');await dialog.getByLabel('Terminal (optional)',{ exact:true }).fill('UI Boarding Terminal');await dialog.getByRole('button',{ name:'Create driver',exact:true }).click();await dialog.waitFor({ state:'hidden' });record('Driver account and complete assignment created in one form without email');
    const guestContext=await browser.newContext({ reducedMotion:'reduce' });await guestContext.route('**/api/**',forward);const guest=await guestContext.newPage();guest.on('pageerror',e=>errors.push(e.message));
    await guest.goto(base+'/advisories');await ready(guest);
    await page.goto(base+'/admin/obstructions?action=new');await ready(page);dialog=page.getByRole('dialog');await dialog.getByLabel('Advisory title').fill('UI Published Advisory');await dialog.getByLabel('Affected location').fill('Synthetic road');await dialog.getByLabel('Description').fill('Synthetic road work advisory for browser verification.');await dialog.getByLabel('Affected route (optional)').fill('UI Published Route');await savePublished(page);
    await guest.getByText('UI Published Advisory',{ exact:true }).waitFor({ timeout:15000 });record('Open guest advisory page updated automatically after publication');
    await page.getByRole('button',{ name:'Mark as Resolved',exact:true }).click();await guest.getByText('UI Published Advisory',{ exact:true }).waitFor({ state:'hidden',timeout:15000 });record('Resolved advisory removed from an already open guest page');
    for(const width of [320,390,768,1440]) {
      await page.setViewportSize({ width,height:900 });
      for(const resource of ['terminals','routes','fares','drivers','obstructions']) {
        await page.goto(`${base}/admin/${resource}?action=new`);await ready(page);await page.getByRole('dialog').waitFor();await fits(page,width,resource+' editor');
        if((width===390 || width===1440) && ['terminals','routes','fares'].includes(resource))await page.screenshot({ path:path.join(artifacts,resource+'-'+width+'.png') });
        await dismiss(page);
      }
      await guest.setViewportSize({ width,height:900 });
      for(const url of ['/','/terminals','/routes','/fares','/advisories']){await guest.goto(base+url);await ready(guest);await fits(guest,width,'Guest '+url);}
    }
    const [driver]=await db.query("SELECT id FROM users WHERE username='ui_municipal_driver'");
    await context.addCookies([{ name:env.cookieName,value:signSession({ id:driver.id,role:'driver' }),url:base,httpOnly:true,sameSite:'Lax' }]);
    await page.setViewportSize({ width:390,height:844 });await page.goto(base+'/driver/dashboard');await ready(page);await fits(page,390,'Driver dashboard');
    await page.getByRole('button',{ name:'On Trip',exact:true }).click();await page.getByText('On Trip reported.',{ exact:true }).waitFor();
    const [latest]=await db.query('SELECT status,note FROM vehicle_availability_reports ORDER BY id DESC LIMIT 1');assert.equal(latest.status,'unavailable');assert.equal(latest.note,'On Trip');record('Driver On Trip action reports unavailable with assignment and timestamp');
    assert.deepEqual(errors,[]);await guestContext.close();
  } catch(e) {checks.push({ failure:e.stack });if(page){await page.screenshot({path:path.join(artifacts,'failure.png')}).catch(()=>{});await fs.writeFile(path.join(artifacts,'failure.txt'),await page.locator('body').innerText().catch(()=>''));}process.exitCode=1;}
  finally {
    await browser?.close();
    if(server){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
    await testPool?.end();await db.pool.end();
    if(connection){if(createdDatabase){assert.match(database,/^naicgo_ui_simplification_test_[a-f0-9]{12}$/);await connection.dropTestDatabase();}await connection.end();}
    await fs.writeFile(path.join(artifacts,'results.json'),JSON.stringify({ checks,errors },null,2));
    console.log(JSON.stringify({ checks:checks.length,errors,failure:checks.find(c=>c.failure),artifacts },null,2));
  }
})();
