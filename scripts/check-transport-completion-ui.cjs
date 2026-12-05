const {createDatabase,createTestPool}=require('../server/tests/fixtures/postgres');
/** Completion workflows on an isolated schema and ephemeral API port. */
process.env.NODE_ENV='test';
const base=process.env.UI_BASE_URL || 'http://127.0.0.1:5173';process.env.CLIENT_ORIGIN=base;
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const { chromium }=require(path.join(os.tmpdir(),'naicgo-ui-check/node_modules/playwright'));
const postgres=require('../server/src/config/postgres'),env=require('../server/src/config/env'),db=require('../server/src/config/db');
const name='naicgo_completion_ui_test_'+crypto.randomBytes(6).toString('hex'),artifacts=path.join(os.tmpdir(),'naicgo-transport-completion-ui');
const checks=[],errors=[];let conn,testPool,server,browser,page,created=false;
const record=label=>{checks.push({check:label,result:'pass'});console.log(label);};
async function ready(){await page.locator('main').waitFor();await page.waitForFunction(()=>!document.querySelector('.skeleton'));}
async function fits(label){assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),label+' overflow');record(label);}
(async()=>{try{
  await fs.mkdir(artifacts,{recursive:true});
  conn=await createDatabase(name);created=true;
  testPool=createTestPool(conn);
  db.query=async(sql,p=[],connection=testPool)=>(await connection.query(sql,p))[0];db.transaction=async fn=>{const c=await testPool.getConnection();try{await c.beginTransaction();const r=await fn(c);await c.commit();return r;}catch(e){await c.rollback();throw e;}finally{c.release();}};db.ping=()=>testPool.query('SELECT 1');
  await db.query("INSERT INTO users (id,username,password_hash,full_name,role,status) VALUES (1,'completion_ui_admin','synthetic','Synthetic Administrator','admin','active'),(2,'completion_ui_guest','synthetic','Synthetic Commuter','commuter','active') RETURNING id");
  await db.query("INSERT INTO vehicle_types (id,code,name) VALUES (1,'tricycle','Tricycle'),(2,'jeepney','Jeepney'),(3,'bus','Bus') RETURNING id");
  const coords=[[120.766,14.3186],[120.768,14.3195],[120.771,14.3218]],source='https://www.openstreetmap.org/relation/999999999';
  const terminal=(key,name,p)=>({key,name,longitude:p[0],latitude:p[1],address:'Synthetic browser fixture, Naic',vehicle_type:'bus',category:'loading_point',source_url:source,source_key:'ui',notes:'Synthetic test fixture only'});
  const dataset={version:'synthetic-browser-only',checked_at:'2026-11-26',sources:[{key:'ui',type:'map_relation',title:'Synthetic browser evidence',url:source,confidence:'single_map_listing'}],terminals:[terminal('ui-a','UI Research Boarding',coords[0]),terminal('ui-b','UI Research Destination',coords.at(-1))],
    routes:[{key:'osm-relation-999999999',origin_key:'ui-a',name:'UI Research Service',vehicle_type:'bus',destination:'UI Research Destination',source_key:'ui',source_url:source,stops:[{name:'UI Research Boarding',longitude:coords[0][0],latitude:coords[0][1],is_boarding:true,is_dropoff:false},{name:'UI Research Destination',longitude:coords.at(-1)[0],latitude:coords.at(-1)[1],is_boarding:false,is_dropoff:true}],geometry:{type:'LineString',coordinates:coords},geometry_kind:'proposed',distance_km:0.7,duration_seconds:600,notes:'Synthetic browser service only',issues:[]}],held:[],targets:[{key:'ui-target',name:'Imus research target',reason:'No supported direct service found.'}],fares:[]};
  await require('../server/src/modules/transport/completion-import.service').importCompletion(dataset,db.query);
  const app=require('../server/src/app');server=await new Promise((resolve,reject)=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s));s.once('error',reject);});const apiBase='http://127.0.0.1:'+server.address().port;
  const { signSession }=require('../server/src/shared/utils/tokens');
  browser=await chromium.launch({channel:'msedge',headless:true});const context=await browser.newContext({reducedMotion:'reduce'});
  await context.route('**/api/**',route=>{const url=new URL(route.request().url());return route.continue({url:apiBase+url.pathname+url.search});});
  await context.addCookies([{name:env.cookieName,value:signSession({id:1,role:'admin'}),url:base,httpOnly:true,sameSite:'Lax'}]);
  page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{if(r.url().includes(apiBase) && r.status()>=500)errors.push('API '+r.status()+' '+r.url());});
  const request=require('../server/node_modules/supertest');
  for(const [method,url] of [['get','/api/admin/research/completion'],['post','/api/admin/research/completion/review'],['post','/api/admin/research/completion/run']]) {
    assert.equal((await request(app)[method](url)).status,401);
    assert.equal((await request(app)[method](url).set('Cookie',env.cookieName+'='+signSession({id:2,role:'commuter'}))).status,403);
  }record('Completion endpoints reject guests and non-administrators');
  await page.goto(base+'/admin/research');await ready();await page.getByRole('heading',{name:'Transportation Data Review',exact:true}).waitFor();record('Unified review loads researched terminals, routes and held targets');
  const target=page.locator('article').filter({hasText:'Imus research target'});await target.getByRole('checkbox').check();await page.getByLabel(/I reviewed the boarding/).check();assert.equal(await page.getByRole('button',{name:'Publish selected',exact:true}).isDisabled(),true);record('Unresolved destination evidence cannot publish from the bulk interface');
  await page.getByRole('button',{name:'Clear selection',exact:true}).click();
  const routeCard=page.locator('article').filter({hasText:'UI Research Boarding → UI Research Destination'});await routeCard.locator('summary').click();await routeCard.getByText(/Dashed trace: proposed/).waitFor();assert.equal(await routeCard.locator('.leaflet-overlay-pane path[stroke-dasharray]').count(),1);record('Unapproved road proposal is visibly dashed with OpenStreetMap attribution');
  await page.getByRole('button',{name:'Select eligible records',exact:true}).click();await page.getByLabel(/I reviewed the boarding/).check();await page.getByRole('button',{name:'Publish selected',exact:true}).click();await page.getByRole('status').filter({hasText:'3 records reviewed; 3 published.'}).waitFor();record('Administrator publishes two terminals and their route with one confirmation');
  const [route]=await db.query("SELECT id FROM routes WHERE code='NG-OSM-999999999'");
  await page.goto(base+'/routes/'+route.id);await ready();await page.getByRole('heading',{name:'UI Research Boarding → UI Research Destination',exact:true}).waitFor();await page.getByText('Fare awaiting official confirmation.',{exact:true}).waitFor();await page.getByText('10 min · driving estimate',{exact:true}).waitFor();record('Published route details show classified service, unknown fare and labelled travel-time estimate');
  const sources=page.locator('details').filter({has:page.getByText('Sources and verification',{exact:true})});assert.equal(await sources.getAttribute('open'),null);await sources.locator('summary').click();await sources.getByRole('link',{name:/Source 1/}).waitFor();record('Source URLs remain inside an accessible collapsible section');
  assert.equal(await page.locator('.leaflet-overlay-pane path[stroke-dasharray]').count(),0);assert.equal(await page.getByRole('heading',{name:'Documented alternative routes'}).count(),0);record('Reviewed route uses solid geometry and hides the unused alternatives section');
  for(const width of [320,390,768,1440]) {await page.setViewportSize({width,height:900});await fits('Route details '+width+'px');await page.goto(base+'/admin/research');await ready();await page.getByLabel('Review status',{exact:true}).selectOption('all');await fits('Data review '+width+'px');if(width===390 || width===1440)await page.screenshot({path:path.join(artifacts,'review-'+width+'.png')});await page.goto(base+'/routes/'+route.id);await ready();}
  const [terminalRow]=await db.query("SELECT id FROM terminals WHERE name='UI Research Boarding'");await page.goto(base+'/admin/terminals?edit='+terminalRow.id);await page.getByRole('dialog').waitFor();record('Correction links open the existing terminal editor directly');
  await page.goto(base+'/admin/routes?edit='+route.id);await page.getByRole('dialog').waitFor();record('Correction links open the existing route editor directly');assert.deepEqual(errors,[]);
}catch(error){checks.push({failure:error.stack});process.exitCode=1;if(page){await page.screenshot({path:path.join(artifacts,'failure.png')}).catch(()=>{});await fs.writeFile(path.join(artifacts,'failure.txt'),await page.locator('body').innerText().catch(()=>''));}}
finally{await browser?.close();if(server){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}await testPool?.end();await db.pool.end();if(conn){if(created){assert.match(name,/^naicgo_completion_ui_test_[a-f0-9]{12}$/);await conn.dropTestDatabase();}await conn.end();}const result={checks,errors,artifacts};await fs.writeFile(path.join(__dirname,'../docs/transportation-data-completion-ui-results.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify({checks:checks.length,errors,failure:checks.find(c=>c.failure),artifacts},null,2));}})();
