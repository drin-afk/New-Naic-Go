import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
const pages={
  guest:['/','/routes','/terminals','/transport/bus','/transport/jeepney','/transport/tricycle','/fares','/advisories','/about','/contact','/privacy','/terms','/login','/register','/register/driver','/forgot-password','/reset-password','/verify-email','/missing-page','/terminals/1','/routes/1'],
  commuter:['/commuter/dashboard','/commuter/profile','/commuter/reports','/commuter/reports/new','/commuter/reports/1','/notifications'],
  driver:['/driver/dashboard','/driver/vehicles','/driver/assignments','/driver/update-requests','/driver/profile','/notifications'],
  admin:['/admin/dashboard','/admin/terminals','/admin/routes','/admin/fares','/admin/transportation-types','/admin/availability','/admin/research','/admin/vehicles','/admin/assignments','/admin/drivers','/admin/users','/admin/update-requests','/admin/reports','/admin/reports/1','/admin/obstructions','/admin/analytics','/admin/audit-logs','/admin/profile','/notifications'],
};
let states={};
test.beforeAll(async({request})=>{
  for(const role of ['commuter','driver','admin']){
    const r=await request.post('/api/auth/login',{data:{identifier:'e2e_'+role,password:'SyntheticTest123!'}});expect(r.status()).toBe(200);
    states[role]=(await request.storageState()).cookies;
  }
});
async function ready(page,url){
  await page.goto(url);await expect(page.locator('h1').first()).toBeVisible();
  await expect(page.locator('.skeleton').first()).not.toBeVisible();
  await expect.poll(()=>new URL(page.url()).pathname).toBe(url.split('?')[0]);
}
for(const [role,urls] of Object.entries(pages))for(const width of [360,390,768,1024,1280,1440,1920])for(const url of urls){
  test(`responsive ${role} ${width}px ${url}`,async({page,context})=>{
    if(role!=='guest')await context.addCookies(states[role]);
    await page.setViewportSize({width,height:900});const errors=[];page.on('pageerror',e=>errors.push(e.message));
    await ready(page,url);
    const dimensions=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth,cropped:[...document.querySelectorAll('main input,main select,main textarea')].filter(e=>e.getClientRects().length&&!e.closest('.data-scroll')&&(e.getBoundingClientRect().left < -1 || e.getBoundingClientRect().right>innerWidth+1)).map(e=>e.id||e.name)}));
    expect(dimensions.scroll).toBeLessThanOrEqual(width+1);expect(dimensions.cropped).toEqual([]);expect(errors).toEqual([]);
    if(width===390){
      const a=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa']).analyze();
      expect(a.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>({target:n.target,summary:n.failureSummary}))}))).toEqual([]);
    }
  });
}
test('@crossbrowser production bundle navigation, roles, map markers and logout',async({page,context})=>{
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  for(const url of ['/','/routes','/terminals/1','/routes/1','/contact'])await ready(page,url);
  await expect(page.getByText('Official NaicGo support contact details have not yet been published.')).toBeVisible();
  await ready(page,'/terminals/1');await expect(page.locator('.leaflet-container')).toBeVisible();
  await expect(page.locator('.leaflet-marker-icon').first()).toHaveAttribute('title','Terminal destination');
  await context.addCookies(states.driver);await ready(page,'/driver/dashboard');
  await context.clearCookies();await context.addCookies(states.commuter);await ready(page,'/commuter/profile');
  await context.clearCookies();await context.addCookies(states.admin);await ready(page,'/admin/transportation-types');
  await expect(page.getByRole('button',{name:'Restore missing category'})).toHaveCount(0);
  await context.request.post('/api/auth/login',{data:{identifier:'e2e_admin',password:'SyntheticTest123!'}});
  await page.getByRole('button',{name:'Log out',exact:true}).first().click();await expect.poll(()=>new URL(page.url()).pathname).toMatch(/^\/(login)?$/);
  expect(errors).toEqual([]);
});
test('NG-018 fare failures are distinct, retry works and no missing-data message masks an error',async({page})=>{
  let status=503,requests=0;
  await page.route('**/api/fare-quote?*',route=>{requests++;return route.fulfill({status,contentType:'application/json',body:JSON.stringify(status===200?{success:true,data:{segments:[{amount:'25.00',label:'Synthetic fixed fare',source:'Synthetic test fixture'}]}}:{success:false,message:'Synthetic service failure'})});});
  await ready(page,'/routes/1');await page.getByText('Check stop-to-stop / discounted tariff calculator').click();
  await expect(page.getByText('The fare service could not respond. Please try again.')).toBeVisible();
  await expect(page.getByRole('button',{name:'Retry fare calculation'})).toBeVisible();
  const before=requests;status=200;await page.getByRole('button',{name:'Retry fare calculation'}).click();
  await expect(page.getByText('Regular fare: PHP 25.00',{exact:true})).toBeVisible();expect(requests).toBeGreaterThan(before);
});
for(const [status,text] of [[400,'Invalid fare request.'],[422,'Invalid fare request.'],[500,'The fare service could not respond.']]){
  test(`NG-018 HTTP ${status} fare state`,async({page})=>{
    await page.route('**/api/fare-quote?*',r=>r.fulfill({status,contentType:'application/json',body:'{"success":false}'}));await ready(page,'/routes/1');await page.getByText('Check stop-to-stop / discounted tariff calculator').click();await expect(page.getByRole('alert').filter({hasText:text})).toBeVisible();
  });
}
test('NG-018 network failure and empty fare data use separate states',async({page})=>{
  await page.route('**/api/fare-quote?*',r=>r.abort('failed'));await ready(page,'/routes/1');await page.getByText('Check stop-to-stop / discounted tariff calculator').click();await expect(page.getByText('Network failure. Check your connection and try again.')).toBeVisible();
  await page.unroute('**/api/fare-quote?*');await page.route('**/api/fare-quote?*',r=>r.fulfill({contentType:'application/json',body:'{"success":true,"data":{"segments":[]}}'}));
  await page.getByRole('button',{name:'Retry fare calculation'}).click();await expect(page.getByRole('status').filter({hasText:'Fare information unavailable.'})).toBeVisible();
});
test('NG-019 terminal without service keeps directions and explains missing registered data',async({page})=>{
  await ready(page,'/terminals/21');await expect(page.getByText('No registered transportation service documented')).toBeVisible();await expect(page.getByRole('heading',{name:'Get Directions'})).toBeVisible();
});
test('NG-022 simultaneous location suggestions share one request and preserve keyboard selection IDs',async({page})=>{
  let requests=0;await page.route('**/api/places?*',async route=>{requests++;await new Promise(r=>setTimeout(r,100));await route.continue();});
  await ready(page,'/routes');await expect.poll(()=>requests).toBe(1);
  const origin=page.getByRole('combobox',{name:'Starting location',exact:true});await origin.fill('Town Proper');
  await expect(page.getByRole('option').first()).toBeVisible();await origin.press('ArrowDown');await origin.press('Enter');
  await page.getByRole('button',{name:/Search routes|Find Your Route/}).click();await expect(page).toHaveURL(/fromTerminalId=1/);
});
test('location edits hide stale suggestions until the matching lookup completes',async({page})=>{
  await ready(page,'/routes');
  const origin=page.getByRole('combobox',{name:'Starting location',exact:true});
  const suggestions=page.getByRole('listbox').getByRole('option');
  await origin.focus();await expect(suggestions.first()).toBeVisible();
  let release,requested;
  const gate=new Promise(resolve=>{release=resolve;});
  const started=new Promise(resolve=>{requested=resolve;});
  await page.route('**/api/places?*',async route=>{
    if(new URL(route.request().url()).searchParams.get('q')==='Town Proper'){requested();await gate;}
    await route.continue();
  });
  try{
    await origin.fill('Town Proper');
    expect(await suggestions.count()).toBe(0);
    await started;await expect(suggestions).toHaveCount(0);
    release();await expect(suggestions.first()).toBeVisible();
    await origin.press('ArrowDown');await origin.press('Enter');
    await page.getByRole('button',{name:/Search routes|Find Your Route/}).click();
    await expect(page).toHaveURL(/fromTerminalId=1/);
  }finally{release();}
});
for(const [url,button] of [['/admin/terminals','Add terminal'],['/admin/routes','Add route'],['/admin/fares','Add fare'],['/admin/vehicles','Add vehicle'],['/admin/assignments','New assignment'],['/admin/drivers','Add driver']]){
  test(`admin dialog at 360px ${url}`,async({page,context})=>{
    await context.addCookies(states.admin);await page.setViewportSize({width:360,height:800});await ready(page,url);await page.getByRole('button',{name:button,exact:true}).first().click();const dialog=page.getByRole('dialog');await expect(dialog).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(361);
    await page.keyboard.press('Escape');await expect(dialog).toHaveCount(0);
  });
}
test('admin vehicle create/edit and status persist through production UI',async({page,context})=>{
  await context.addCookies(states.admin);await ready(page,'/admin/vehicles');await page.getByRole('button',{name:'Add vehicle',exact:true}).click();
  const dialog=page.getByRole('dialog');await dialog.getByLabel('Plate / body number',{exact:false}).fill('SYNTHETIC-E2E-NEW');await dialog.getByLabel('Vehicle type',{exact:false}).selectOption({label:'Tricycle'});await dialog.getByLabel('Color',{exact:true}).fill('Blue');
  await dialog.getByRole('button',{name:/Save/}).click();await expect(dialog).toHaveCount(0);
  const row=page.getByRole('row').filter({hasText:'SYNTHETIC-E2E-NEW'});await expect(row).toBeVisible();await row.getByRole('button',{name:'Edit vehicle'}).click();await page.getByRole('dialog').getByLabel('Color',{exact:true}).fill('Green');await page.getByRole('dialog').getByRole('button',{name:/Save/}).click();
  await page.reload();await row.getByRole('button',{name:'Edit vehicle'}).click();await expect(page.getByRole('dialog').getByLabel('Color',{exact:true})).toHaveValue('Green');
});
