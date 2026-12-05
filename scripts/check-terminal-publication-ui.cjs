const {createDatabase}=require('../server/tests/fixtures/postgres');
/* Real browser/API/SQL lifecycle. Copies transport data into a uniquely named
 * disposable database; never creates test terminals in the working database. */
process.env.NODE_ENV='test';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const crypto=require('node:crypto');
const {createConnection}=require('../server/src/config/postgres');
const bcrypt=require('../server/node_modules/bcrypt');
const express=require('../server/node_modules/express');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE || path.join(os.tmpdir(),'naicgo-ui-check/node_modules/playwright'));
const env=require('../server/src/config/env');
const db=require('../server/src/config/db');
const sourceDatabase=env.db.name;
const testDatabase='naicgo_map_ui_test_'+crypto.randomBytes(8).toString('hex');
let conn,browser,server,created=false;
const checks=[],errors=[];
const directory=path.resolve(__dirname,'../database/backups/terminal-publication-ui');
fs.mkdirSync(directory,{recursive:true});
const execute=async(sql,params=[]) => (await conn.query(sql,params))[0];
db.query=execute;
db.transaction=async callback=>{await conn.beginTransaction();try{const result=await callback(conn);await conn.commit();return result;}catch(error){await conn.rollback();throw error;}};
const app=require('../server/src/app');
function pass(check,details={}){checks.push({check,result:'pass',...details});console.log(check+': pass');}
async function ready(page){await page.locator('main').waitFor();await page.waitForFunction(()=>!document.querySelector('.skeleton'));}
async function api(page,method,url,body){return page.evaluate(async({method,url,body})=>{const res=await fetch(url,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});return {status:res.status,...await res.json()};},{method,url,body});}
async function edit(page,name){await ready(page);const row=page.getByRole('row').filter({has:page.getByText(name,{exact:true})});await row.getByRole('button',{name:'Edit terminal',exact:true}).click();return page.getByRole('dialog');}
async function save(dialog){const button=dialog.getByRole('button',{name:/Save as unverified|Save terminal/});await button.waitFor();await button.click();await dialog.waitFor({state:'hidden'});}
async function fits(page,width,label){await page.setViewportSize({width,height:960});await page.waitForTimeout(150);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),label+': overflow at '+width);pass(label,{width});}
(async()=>{
try{
  assert.match(sourceDatabase,/^[a-zA-Z0-9_]+$/);assert.match(testDatabase,/^naicgo_map_ui_test_[a-f0-9]{16}$/);
  conn=await createDatabase(testDatabase,{referenceData:false});created=true;
  const source=await createConnection();
  try{
    await source.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    await conn.beginTransaction();await conn.query('SET CONSTRAINTS ALL DEFERRED');
    const {tableSql,quoteIdentifier,syncSequences}=require('../server/src/shared/utils/postgres-metadata');
    for(const {TABLE_NAME:table}of (await source.query(tableSql))[0]){
      const rows=(await source.query('SELECT * FROM '+quoteIdentifier(table)))[0];
      for(const row of rows){const columns=Object.keys(row);await execute('INSERT INTO '+quoteIdentifier(table)+' ('+columns.map(quoteIdentifier).join(',')+') VALUES ('+columns.map(()=>'?').join(',')+')',columns.map(key=>row[key]));}
    }
    await syncSequences(execute);await conn.commit();
  }catch(error){await conn.rollback();throw error;}finally{await source.rollback();await source.end();}
  const originalTerminals=await execute('SELECT * FROM terminals ORDER BY id');
  const routeSnapshot=await execute('SELECT * FROM routes ORDER BY id');
  const pathSnapshot=await execute('SELECT * FROM route_paths ORDER BY route_id');
  const fareSnapshot=await execute('SELECT * FROM fares ORDER BY id');
  await execute("INSERT INTO users (username,email,password_hash,full_name,role,status) VALUES ('map_ui_admin','map_ui@test.local',?,'Isolated browser test administrator','admin','active') RETURNING id",[await bcrypt.hash('MapUiTest123!',10)]);
  const web=express();web.use((req,res,next)=>req.path.startsWith('/api/')?app(req,res,next):next());web.use(express.static(path.resolve(__dirname,'../client/dist')));web.get('*',(req,res)=>res.sendFile(path.resolve(__dirname,'../client/dist/index.html')));
  server=await new Promise(resolve=>{const listener=web.listen(0,'127.0.0.1',()=>resolve(listener));});
  const base='http://127.0.0.1:'+server.address().port;
  browser=await chromium.launch({channel:'msedge',headless:true});
  const adminContext=await browser.newContext({viewport:{width:1440,height:1000},reducedMotion:'reduce'});
  const commuterContext=await browser.newContext({viewport:{width:1440,height:1000},reducedMotion:'reduce'});
  const admin=await adminContext.newPage(),commuter=await commuterContext.newPage();
  for(const page of [admin,commuter])page.on('pageerror',error=>errors.push(error.message));
  await admin.goto(base+'/login');await admin.getByLabel('Username or email').fill('map_ui_admin');await admin.getByLabel(/^Password/).fill('MapUiTest123!');await admin.getByRole('button',{name:'Log in',exact:true}).click();await admin.waitForURL('**/admin/dashboard');
  pass('Administrator login through existing form');
  await admin.goto(base+'/admin/terminals');await ready(admin);
  const initialAdminMarkers=await admin.locator('.leaflet-marker-icon').count();assert.equal(initialAdminMarkers,originalTerminals.filter(t=>t.latitude!=null&&t.longitude!=null).length);
  await admin.screenshot({path:path.join(directory,'admin-imported-map-1440.png'),fullPage:true});
  pass('Admin map renders every saved coordinate',{markers:initialAdminMarkers});
  const markerNames=await admin.locator('.leaflet-marker-icon').evaluateAll(nodes=>nodes.map(node=>node.title));
  for(const terminal of originalTerminals.filter(t=>t.latitude!=null))assert.ok(markerNames.some(title=>title===terminal.name || title.startsWith(terminal.name+' (')),terminal.name);
  pass('Every imported physical pin has a rendered marker',{names:markerNames});
  for (const terminal of originalTerminals.filter(t=>t.latitude!=null)) {
    await admin.locator('.leaflet-marker-icon').evaluateAll((nodes,name)=>nodes.find(node=>node.title.startsWith(name))?.click(),terminal.name);
    await admin.locator('.leaflet-popup').getByText(terminal.name,{exact:true}).waitFor();
  }
  pass('Imported marker popups show the corresponding terminal details');
  await admin.reload();await ready(admin);assert.equal(await admin.locator('.leaflet-marker-icon').count(),initialAdminMarkers);pass('All saved admin markers persist after browser refresh');
  await commuter.goto(base+'/terminals');await ready(commuter);await commuter.getByRole('button',{name:'Map',exact:true}).click();await commuter.locator('.leaflet-marker-icon').first().waitFor();
  const publicBefore=(await api(commuter,'GET','/api/terminals?map=1')).data;
  assert.equal(await commuter.locator('.leaflet-marker-icon').count(),publicBefore.length);
  await commuter.locator('.leaflet-marker-icon[title^="Naic Jeepney Terminal"]').click();
  await commuter.locator('.leaflet-popup').getByText('Unverified terminal information',{exact:true}).waitFor();
  await commuter.locator('.leaflet-popup').getByText('Exact boarding location pending confirmation',{exact:true}).waitFor();
  pass('Published unverified terminal appears with boarding-point warning',{ids:publicBefore.map(t=>t.id)});
  await commuter.reload();await ready(commuter);await commuter.getByRole('button',{name:'Map',exact:true}).click();await commuter.locator('.leaflet-marker-icon').first().waitFor();assert.equal(await commuter.locator('.leaflet-marker-icon').count(),publicBefore.length);pass('All published imported markers persist after browser refresh');
  await commuter.screenshot({path:path.join(directory,'commuter-map-1440.png'),fullPage:true});
  for(const name of ['Import Research Terminals','Validate Coordinates','Publish Eligible Terminals','Synchronize Map','Review Missing Information','Review Duplicate Terminals']){
    await admin.getByRole('button',{name,exact:true}).click();await admin.getByRole('button',{name,exact:true}).waitFor();await admin.waitForFunction(()=>![...document.querySelectorAll('button')].some(b=>b.textContent==='Import Research Terminals'&&b.disabled));
  }
  assert.equal((await execute('SELECT COUNT(*) AS n FROM terminals'))[0].n,originalTerminals.length);
  pass('All six import and synchronization controls execute; reimport is idempotent');
  await admin.getByRole('button',{name:'Add terminal',exact:true}).click();let dialog=admin.getByRole('dialog');
  const name='Synthetic Browser Lifecycle Terminal';
  await dialog.getByLabel('Terminal name',{exact:false}).fill(name);await dialog.getByLabel('Address / documented location',{exact:false}).fill('Synthetic isolated test location');
  await dialog.getByRole('checkbox',{name:'Tricycle',exact:true}).check();await dialog.getByLabel('Latitude',{exact:true}).fill('14.35');await dialog.getByLabel('Longitude',{exact:true}).fill('120.84');
  await dialog.getByLabel('Verification source / evidence reference',{exact:false}).fill('Synthetic browser test location evidence');
  await save(dialog);await ready(admin);
  const [saved]=await execute('SELECT * FROM terminals WHERE name=?',[name]);assert.ok(saved.id);assert.equal(saved.verification_status,'unverified');assert.equal(await commuter.locator('.leaflet-marker-icon').count(),publicBefore.length);
  pass('Add and save terminal returns a persisted ID; draft excluded publicly',{id:saved.id});
  dialog=await edit(admin,name);
  await dialog.getByRole('combobox',{name:'Location category',exact:true}).selectOption('terminal_facility');
  await dialog.getByRole('combobox',{name:'Municipality evidence',exact:true}).selectOption('documented_naic');
  await dialog.getByRole('combobox',{name:'Main-road scope',exact:true}).selectOption('direct_main_road');
  await dialog.getByRole('combobox',{name:'Coordinate evidence',exact:true}).selectOption('approximate');
  await dialog.getByLabel('Source URL',{exact:true}).fill('https://example.test/synthetic-location');
  await dialog.getByLabel('Naic jurisdiction and main-road evidence',{exact:false}).fill('Synthetic isolated browser test evidence of location and road access.');
  await dialog.getByRole('combobox',{name:'Directory publication',exact:true}).selectOption('published');await save(dialog);
  await commuter.locator('.leaflet-marker-icon[title^="'+name+'"]').waitFor();
  assert.equal(await commuter.locator('.leaflet-marker-icon').count(),publicBefore.length+1);
  await commuter.locator('.leaflet-marker-icon[title^="'+name+'"]').click();await commuter.locator('.leaflet-popup').getByText(/Approximate location/).waitFor();
  assert.equal((await execute('SELECT verification_status FROM terminals WHERE id=?',[saved.id]))[0].verification_status,'unverified');
  pass('Publish updates an already-open independent commuter session through server events without reload');
  const oldPosition=await commuter.locator('.leaflet-marker-icon[title^="'+name+'"]').getAttribute('style');
  dialog=await edit(admin,name);await dialog.getByLabel('Latitude',{exact:true}).fill('14.36');await save(dialog);
  await commuter.waitForFunction(async(id)=>(await(await fetch('/api/terminals/'+id)).json()).data.latitude===14.36,saved.id);
  await commuter.waitForFunction(({name,oldPosition})=>{const node=[...document.querySelectorAll('.leaflet-marker-icon')].find(node=>node.title.startsWith(name));return node&&node.getAttribute('style')!==oldPosition;},{name,oldPosition});
  pass('Editing coordinates moves the rendered commuter marker without reload');
  await commuter.reload();await ready(commuter);await commuter.getByRole('button',{name:'Map',exact:true}).click();await commuter.locator('.leaflet-marker-icon[title^="'+name+'"]').waitFor();
  pass('Published coordinates and marker persist after browser refresh');
  await commuter.getByRole('textbox',{name:'Search terminals',exact:true}).fill(name);await commuter.waitForFunction(()=>document.querySelectorAll('.leaflet-marker-icon').length===1);
  pass('Terminal search finds the newly published record');
  await commuter.getByRole('textbox',{name:'Search terminals',exact:true}).fill('');
  dialog=await edit(admin,name);await dialog.getByRole('combobox',{name:'Directory publication',exact:true}).selectOption('unpublished');await save(dialog);
  await commuter.locator('.leaflet-marker-icon[title^="'+name+'"]').waitFor({state:'detached'});pass('Unpublication removes marker from already-open commuter map');
  await admin.getByRole('button',{name:'Publish Eligible Terminals',exact:true}).click();await ready(admin);assert.equal((await api(commuter,'GET','/api/terminals/'+saved.id)).status,404);pass('Bulk publication respects explicit unpublication');
  const options=await api(admin,'GET','/api/admin/options');assert.ok(options.data.terminals.some(t=>t.id===saved.id));pass('Terminal selectable in route-management options');
  const overlapName='Synthetic overlapping bay';
  const overlap=await api(admin,'POST','/api/admin/terminals',{name:overlapName,address:'Synthetic isolated overlap test',latitude:publicBefore[0].latitude,longitude:publicBefore[0].longitude,status:'active',verification_status:'unverified',verification_source:'Synthetic overlap test evidence',vehicle_type_ids:[1,2,3],duplicates_confirmed:true,research:{category:'loading_point',jurisdiction_status:'documented_naic',road_access:'direct_main_road',coordinate_status:'map_supported',publication_status:'published',scope_evidence:'Synthetic test evidence of separate bays in the same location'}});
  assert.equal(overlap.status,201,JSON.stringify(overlap));
  await commuter.locator('.leaflet-marker-icon[title^="'+overlapName+'"]').waitFor();await commuter.locator('.leaflet-marker-icon[title^="'+overlapName+'"]').click();
  await commuter.locator('.leaflet-popup').getByText('Nearby / overlapping terminals: select one',{exact:true}).waitFor();
  await commuter.locator('.leaflet-popup').getByRole('button',{name:publicBefore[0].name,exact:true}).click();await commuter.locator('.leaflet-popup strong').getByText(publicBefore[0].name,{exact:true}).waitFor();
  pass('Overlapping combined-transport marker provides a terminal chooser');
  assert.equal((await api(admin,'PATCH','/api/admin/terminals/'+overlap.data.id+'/status',{status:'inactive'})).status,200);
  await commuter.locator('.leaflet-marker-icon[title^="'+overlapName+'"]').waitFor({state:'detached'});pass('Deactivation removes public marker without browser reload');
  assert.deepEqual(await execute('SELECT * FROM routes ORDER BY id'),routeSnapshot);assert.deepEqual(await execute('SELECT * FROM route_paths ORDER BY route_id'),pathSnapshot);assert.deepEqual(await execute('SELECT * FROM fares ORDER BY id'),fareSnapshot);pass('Existing route IDs, route geometry, and documented fares preserved');
  for(const width of [320,390,768,1440]){await fits(admin,width,'Responsive admin terminal management');await fits(commuter,width,'Responsive commuter map');}
  await admin.screenshot({path:path.join(directory,'admin-final-1440.png'),fullPage:true});
  assert.deepEqual(errors,[]);pass('No browser runtime exceptions');
}catch(error){checks.push({result:'fail',error:error.stack});console.error(error.stack);process.exitCode=1;}
finally{
  await browser?.close();if(server)await new Promise(resolve=>server.close(resolve));
  if(conn&&created&&/^naicgo_map_ui_test_[a-f0-9]{16}$/.test(testDatabase))await conn.dropTestDatabase();
  await conn?.end();await db.pool.end();
  const result={executed_at:new Date().toISOString(),database_mode:'Disposable schema and transport-data copy; working database read only',checks,errors,artifacts:directory};
  fs.writeFileSync(path.resolve(__dirname,'../docs/terminal-publication-ui-results.json'),JSON.stringify(result,null,2)+'\n');
  console.log(JSON.stringify({passed:checks.filter(c=>c.result==='pass').length,failed:checks.filter(c=>c.result==='fail').length,artifacts:directory}));
}
})();
