import {test,expect} from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
const evidence=path.resolve('../docs/remediation/evidence');
async function login(context,role='admin'){
  const r=await context.request.post('/api/auth/login',{data:{identifier:'e2e_'+role,password:'SyntheticTest123!'}});expect(r.status()).toBe(200);
}
async function ready(page,url){await page.goto(url);await expect(page.locator('h1').first()).toBeVisible();await expect(page.locator('.skeleton').first()).not.toBeVisible();}
test('terminal create, edit and archive retain the map pin and historical record',async({page,context})=>{
  await login(context);await ready(page,'/admin/terminals');await page.getByRole('button',{name:'Add terminal',exact:true}).click();
  const d=page.getByRole('dialog');await d.getByLabel('Terminal name',{exact:false}).fill('Synthetic browser terminal');await d.getByLabel('Tricycle',{exact:true}).check();
  await d.getByText('Coordinates (optional)',{exact:true}).click();await d.getByLabel('Latitude',{exact:true}).fill('14.3276');await d.getByLabel('Longitude',{exact:true}).fill('120.775');
  await expect(d.getByRole('button',{name:'Save Terminal'})).toBeEnabled();await d.getByRole('button',{name:'Save Terminal'}).click();await expect(d).toHaveCount(0);
  const row=page.getByRole('row').filter({hasText:'Synthetic browser terminal'});await expect(row).toBeVisible();await row.getByRole('button',{name:'Edit terminal'}).click();
  await page.getByRole('dialog').getByLabel('Terminal name',{exact:false}).fill('Synthetic browser terminal updated');await page.getByRole('dialog').getByRole('button',{name:'Save Terminal'}).click();await expect(page.getByRole('dialog')).toHaveCount(0);
  const saved=await context.request.get('/api/admin/terminals?q=Synthetic%20browser%20terminal');const terminal=(await saved.json()).data[0];expect(terminal.latitude).toBe(14.3276);expect(terminal.longitude).toBe(120.775);
  page.once('dialog',dialog=>dialog.accept());await page.getByRole('row').filter({hasText:'Synthetic browser terminal updated'}).getByRole('button',{name:'Delete',exact:true}).click();
  await expect.poll(async()=>(await context.request.get('/api/terminals/'+terminal.id)).status()).toBe(404);
  const retained=(await (await context.request.get('/api/admin/terminals?q=Synthetic%20browser%20terminal')).json()).data.find(row=>row.id===terminal.id);
  expect(retained.status).toBe('archived');
});
test('route create/edit/archive generates a synthetic road proposal and retains both named pins',async({page,context})=>{
  await login(context);
  const options=(await (await context.request.get('/api/admin/options')).json()).data;options.road_routing_available=true;options.road_routing_by_type={bus:true,jeepney:true,tricycle:true};
  await page.route('**/api/admin/options',route=>route.fulfill({json:{success:true,data:options}}));
  await page.route('**/api/admin/routes/road-preview',route=>{
    const {waypoints}=route.request().postDataJSON(),a=waypoints[0],b=waypoints.at(-1);
    return route.fulfill({json:{success:true,data:{geometry:{type:'LineString',coordinates:[a,[(a[0]+b[0])/2+.0001,(a[1]+b[1])/2],b]},distance_km:3,duration_seconds:300,duration_basis:'routing_estimate',provider:'synthetic_browser_fixture',warning:'Synthetic road proposal for disposable tests only.'}}});
  });
  await ready(page,'/admin/routes');await page.getByRole('button',{name:'Add route',exact:true}).click();const d=page.getByRole('dialog');
  await d.getByLabel('Transportation type',{exact:false}).selectOption({label:'Tricycle'});await d.getByLabel('Route name',{exact:false}).fill('Synthetic browser route');
  await d.getByLabel('Origin terminal',{exact:false}).fill('DEMO Terminal D – Coastal Barangay');await d.getByLabel('Destination terminal or location',{exact:false}).fill('DEMO Terminal E – School Zone');
  await expect(d.locator('.leaflet-marker-icon[aria-label^="Origin:"]')).toBeVisible();await expect(d.locator('.leaflet-marker-icon[aria-label^="Destination:"]')).toBeVisible();
  await expect(d.getByText('Synthetic road proposal for disposable tests only.')).toBeVisible();await d.getByRole('button',{name:'Save Route',exact:true}).click();await expect(d).toHaveCount(0);
  const found=await context.request.get('/api/admin/routes?q=Synthetic%20browser%20route'),route=(await found.json()).data[0];expect(route).toBeTruthy();expect((await context.request.get('/api/routes/'+route.id)).status()).toBe(200);
  await page.getByRole('row').filter({hasText:'Synthetic browser route'}).getByRole('button',{name:'Edit',exact:true}).click();await page.getByRole('dialog').getByLabel('Route name',{exact:false}).fill('Synthetic browser route updated');await page.getByRole('dialog').getByRole('button',{name:'Save Route',exact:true}).click();await expect(page.getByRole('dialog')).toHaveCount(0);
  const detail=(await (await context.request.get('/api/admin/routes/'+route.id)).json()).data;expect(detail.path.segments[0].geometry.coordinates).toHaveLength(3);
  page.once('dialog',dialog=>dialog.accept());await page.getByRole('row').filter({hasText:'Synthetic browser route updated'}).getByRole('button',{name:'Delete',exact:true}).click();await expect.poll(async()=>(await context.request.get('/api/routes/'+route.id)).status()).toBe(404);
});
test('fare creation, preview and edit publish real entered amounts while retaining history',async({page,context})=>{
  await login(context);await ready(page,'/admin/fares');await page.getByRole('button',{name:'Add fare',exact:true}).click();const d=page.getByRole('dialog');
  await d.getByLabel('Transportation type',{exact:false}).selectOption({label:'Tricycle'});await d.getByLabel('Route *',{exact:true}).fill('Public Market – School Zone (Tricycle)');await d.getByLabel('Fare type',{exact:false}).selectOption('range');
  await d.getByLabel('Minimum amount (₱)',{exact:true}).fill('33');await d.getByLabel('Maximum amount (₱)',{exact:true}).fill('37');await d.getByLabel('Source or reference (optional)',{exact:true}).fill('Synthetic browser fare evidence');
  await d.getByRole('button',{name:'Preview fare',exact:true}).click();await expect(d.getByText(/₱33\.00.*₱37\.00/)).toBeVisible();await d.getByRole('button',{name:'Save',exact:true}).click();await expect(d).toHaveCount(0);
  const row=page.getByRole('row').filter({hasText:'Synthetic browser fare evidence'});await row.getByRole('button',{name:'Edit fare'}).click();await page.getByRole('dialog').getByLabel('Minimum amount (₱)',{exact:true}).fill('34');await page.getByRole('dialog').getByRole('button',{name:'Save',exact:true}).click();await expect(page.getByRole('dialog')).toHaveCount(0);
  const fares=(await (await context.request.get('/api/fares?route_id=4')).json()).data;expect(fares.some(f=>f.amount_min===34&&f.amount_max===37)).toBe(true);
});
test('driver create/edit, assignment create/end and driver reporting work through browser controls',async({page,context,browser,baseURL})=>{
  await login(context);await ready(page,'/admin/drivers');await page.getByRole('button',{name:'Add driver',exact:true}).click();const d=page.getByRole('dialog');
  await d.getByLabel('Driver name',{exact:false}).fill('Synthetic browser driver');await d.getByLabel('Username',{exact:false}).fill('e2e_created_driver');await d.getByLabel('Password',{exact:false}).fill('SyntheticTest123!');await d.getByLabel('Transportation type',{exact:false}).selectOption({label:'Tricycle'});await d.getByRole('button',{name:'Create driver',exact:true}).click();await expect(d).toHaveCount(0);
  const row=page.getByRole('row').filter({hasText:'Synthetic browser driver'});await row.getByRole('button',{name:/Edit/}).click();await page.getByRole('dialog').getByLabel('Driver name',{exact:false}).fill('Synthetic browser driver updated');await page.getByRole('dialog').getByRole('button',{name:'Save driver',exact:true}).click();await expect(page.getByRole('dialog')).toHaveCount(0);
  await ready(page,'/admin/assignments');await page.getByRole('button',{name:'New assignment',exact:true}).click();const assignment=page.getByRole('dialog');
  await assignment.getByLabel('Approved driver',{exact:false}).fill('Synthetic browser driver updated (@e2e_created_driver)');await assignment.getByLabel('Vehicle',{exact:false}).fill('DEMO-TRI-002 (tricycle)');await assignment.getByLabel('Route (optional)',{exact:true}).fill('Town Proper – Coastal Barangay (Tricycle)');await assignment.getByLabel('Terminal (optional)',{exact:true}).fill('DEMO Terminal A – Town Proper');await assignment.getByRole('button',{name:'Save',exact:true}).click();await expect(assignment).toHaveCount(0);
  const driverContext=await browser.newContext({baseURL});try{
    expect((await driverContext.request.post('/api/auth/login',{data:{identifier:'e2e_created_driver',password:'SyntheticTest123!'}})).status()).toBe(200);
    const driverPage=await driverContext.newPage();await ready(driverPage,'/driver/dashboard');await driverPage.getByRole('button',{name:'Available at Terminal',exact:true}).first().click();await expect(driverPage.getByText('Available at Terminal saved.')).toBeVisible();
    const assignmentRow=page.getByRole('row').filter({hasText:'Synthetic browser driver updated'});await assignmentRow.getByRole('button',{name:'End',exact:true}).click();await page.getByRole('dialog').getByRole('button',{name:'End assignment',exact:true}).click();await expect(page.getByRole('dialog')).toHaveCount(0);
    await driverPage.reload();await expect(driverPage.getByRole('button',{name:'Available at Terminal',exact:true})).toHaveCount(0);
  }finally{await driverContext.close();}
});
test('advisory publish, edit and resolve preserve a clear administrative workflow',async({page,context})=>{
  await login(context);await ready(page,'/admin/obstructions');await page.getByRole('button',{name:'Publish advisory',exact:true}).click();const d=page.getByRole('dialog');
  await d.getByLabel('Advisory title',{exact:false}).fill('Synthetic browser advisory');await d.getByLabel('Affected location',{exact:false}).fill('Synthetic fixture location');await d.getByLabel('Description',{exact:false}).fill('Synthetic isolated road advisory for browser verification only.');await d.getByLabel(/I reviewed this information/).check();await d.getByRole('button',{name:'Save and Publish',exact:true}).click();await expect(d).toHaveCount(0);
  const row=page.getByRole('row').filter({hasText:'Synthetic browser advisory'});await expect(row).toBeVisible();await row.getByRole('button',{name:'Edit advisory'}).click();await page.getByRole('dialog').getByLabel('Advisory title',{exact:false}).fill('Synthetic browser advisory updated');await page.getByRole('dialog').getByLabel(/I reviewed this information/).check();await page.getByRole('dialog').getByRole('button',{name:'Save and Publish',exact:true}).click();await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('row').filter({hasText:'Synthetic browser advisory updated'}).getByRole('button',{name:/Resolve|Mark resolved/}).click();const confirm=page.getByRole('dialog');if(await confirm.count())await confirm.getByRole('button',{name:/Resolve|Confirm/}).click();await expect(page.getByRole('row').filter({hasText:'Synthetic browser advisory updated'})).toContainText('Resolved');
});
test('@crossbrowser starting-point keyboard adjustment retains focus after marker regeneration',async({page})=>{
  await ready(page,'/terminals/1');await page.getByLabel('Start from an existing terminal',{exact:true}).selectOption('2');const marker=page.locator('.leaflet-marker-icon[aria-label^="Starting point:"]');await marker.focus();await page.keyboard.press('ArrowUp');await expect(marker).toBeFocused();await page.keyboard.press('ArrowRight');await expect(marker).toBeFocused();
  fs.mkdirSync(path.join(evidence,'screenshots'),{recursive:true});await page.screenshot({path:path.join(evidence,'screenshots','terminal-keyboard.png'),fullPage:true});
});
test('bounded concurrent read requests return valid JSON without server errors',async({request})=>{
  const timings=[],errors=[];const start=Date.now();
  await Promise.all(Array.from({length:10},async(_,worker)=>{for(let i=0;i<10;i++){
    const before=performance.now(),url=['/api/places?q=Town','/api/routes','/api/terminals'][((worker+i)%3)];const r=await request.get(url);timings.push(performance.now()-before);if(r.status()!==200 || !(await r.json()).success)errors.push({url,status:r.status()});
  }}));
  timings.sort((a,b)=>a-b);const result={concurrency:10,requests:timings.length,failures:errors,elapsedMs:Date.now()-start,medianMs:timings[50],p95Ms:timings[94],scope:'Short synthetic local load smoke; no production SLO or long-duration stability claim.'};fs.writeFileSync(path.join(evidence,'load-smoke.json'),JSON.stringify(result,null,2));expect(errors).toEqual([]);
});
test('@crossbrowser registration, password change, revoked-cookie replay and fresh login',async({page,context,browserName})=>{
  const username='e2e_reg_'+browserName;
  await ready(page,'/register');await page.getByLabel('Full name or display name',{exact:false}).fill('Synthetic browser commuter');await page.getByLabel('Username',{exact:false}).fill(username);await page.getByLabel('Email address',{exact:false}).fill(username+'@example.test');
  await page.getByLabel('Password *',{exact:true}).fill('SyntheticTest123!');await page.getByLabel('Confirm password',{exact:false}).fill('SyntheticTest123!');await page.getByRole('checkbox',{name:/I agree/}).check();await page.getByRole('button',{name:'Create account',exact:true}).click();await expect(page).toHaveURL(/\/commuter\/dashboard$/);
  const captured=(await context.cookies()).find(c=>c.name==='naicgo_session').value;
  await ready(page,'/commuter/profile');await page.getByLabel('Current password',{exact:false}).fill('SyntheticTest123!');await page.getByLabel('New password *',{exact:true}).fill('ChangedSynthetic123!');await page.getByLabel('Confirm new password',{exact:false}).fill('ChangedSynthetic123!');await page.getByRole('button',{name:'Update password',exact:true}).click();await expect(page).toHaveURL(/\/login(?:\?|$)/);
  expect((await context.request.get('/api/auth/me',{headers:{Cookie:'naicgo_session='+captured}})).status()).toBe(401);
  await page.getByLabel('Username or email',{exact:false}).fill(username);await page.getByLabel('Password *',{exact:true}).fill('ChangedSynthetic123!');await page.getByRole('button',{name:'Log in',exact:true}).click();await expect(page).toHaveURL(/\/commuter\/(dashboard|profile)$/);
});
test('final assignment and driver screens retain all seven responsive widths',async({page,context})=>{
  for(const role of ['driver','admin']){
    await login(context,role);
    for(const width of [360,390,768,1024,1280,1440,1920]){
      await page.setViewportSize({width,height:900});await ready(page,role==='driver'?'/driver/assignments':'/admin/drivers');expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1);
    }
  }
});

test('assignment labels entered before options arrive resolve to existing record IDs',async({page,context})=>{
  await login(context);
  let release;
  const gate=new Promise(resolve=>{release=resolve;});
  await page.route('**/api/admin/options',async route=>{await gate;await route.continue();});
  try{
    await ready(page,'/admin/assignments');
    await page.getByRole('button',{name:'New assignment',exact:true}).click();
    const dialog=page.getByRole('dialog');
    await dialog.getByLabel('Approved driver',{exact:false}).fill('Synthetic driver (@e2e_driver)');
    await dialog.getByLabel('Vehicle',{exact:false}).fill('DEMO-TRI-002 (tricycle)');
    await expect(dialog.getByRole('button',{name:'Save',exact:true})).toBeDisabled();
    release();
    await expect(dialog.locator('datalist option[value="Synthetic driver (@e2e_driver)"]')).toBeAttached();
    const saved=page.waitForResponse(response=>response.url().endsWith('/api/admin/assignments')&&response.request().method()==='POST');
    await dialog.getByRole('button',{name:'Save',exact:true}).click();
    const response=await saved;expect(response.status()).toBe(201);
    expect(response.request().postDataJSON().driver_id).toBe(3);
    expect(response.request().postDataJSON().vehicle_id).toBe(2);
    await expect(dialog).toHaveCount(0);
  }finally{release();}
});
