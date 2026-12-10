import {test,expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
test.setTimeout(180000);
async function login(context,role){const r=await context.request.post('/api/auth/login',{data:{identifier:'e2e_'+role,password:'SyntheticTest123!'}});expect(r.status()).toBe(200);}
async function ready(page,url){await page.goto(url);await expect(page.locator('h1').first()).toBeVisible({timeout:30000});await expect(page.locator('.skeleton').first()).not.toBeVisible();}

test('live driver updates reach a guest terminal panel and map without refreshing',async({page,browser,baseURL})=>{
  const driver=await browser.newContext({baseURL}),driverPage=await driver.newPage();
  try{
    await login(driver,'driver');await ready(driverPage,'/driver/dashboard');
    await ready(page,'/terminals/1');const panel=page.getByLabel('Transportation availability at DEMO Terminal A – Town Proper',{exact:true});
    await driverPage.getByRole('button',{name:'Available at Terminal',exact:true}).click();
    await expect(panel.getByText('1 available driver',{exact:true})).toBeVisible();
    await driverPage.getByRole('button',{name:'On Trip',exact:true}).click();
    await expect(panel.getByText('No drivers available',{exact:true})).toBeVisible();
    await driverPage.getByRole('button',{name:'Available at Terminal',exact:true}).click();
    await expect(panel.getByText('1 available driver',{exact:true})).toBeVisible();
    await ready(page,'/');await page.locator('.leaflet-marker-icon[aria-label="DEMO Terminal A – Town Proper · tricycle"]').click();
    const popup=page.locator('.leaflet-popup');await expect(popup.getByText('1 available driver',{exact:true})).toBeVisible();
    await driverPage.getByRole('button',{name:'Unavailable',exact:true}).click();
    await expect(popup.getByText('No drivers available',{exact:true})).toBeVisible();
    await expect(popup.getByText('View Details',{exact:true})).toBeVisible();
    await page.setViewportSize({width:390,height:844});
    await ready(page,'/routes/3');
    await page.locator('.leaflet-marker-icon[aria-label="DEMO Terminal A – Town Proper · tricycle"]').click();
    const routePopup=page.locator('.leaflet-popup');
    await expect(routePopup.getByText('No drivers available',{exact:true})).toBeVisible();
    await expect(routePopup.getByText('Routes and fares',{exact:true})).toBeVisible();
    await driverPage.getByRole('button',{name:'Available at Terminal',exact:true}).click();
    await expect(routePopup.getByText('1 available driver',{exact:true})).toBeVisible();
  }finally{await driver.close();}
});

test('bus drivers only change status; arrivals, departures and return estimates synchronize automatically',async({page,context,browser,baseURL})=>{
  const since=Date.now()-1000;
  await login(context,'bus_driver');await ready(page,'/driver/dashboard');
  const controls=page.getByRole('group',{name:'Current driver status',exact:true});await expect(controls.getByRole('button')).toHaveCount(4);
  await expect(page.getByRole('region',{name:'Bus operations'})).toHaveCount(0);
  await controls.getByRole('button',{name:'Available at Terminal',exact:true}).click();
  const guest=await browser.newContext({baseURL}),guestPage=await guest.newPage();
  try{
    await ready(guestPage,'/terminals/3');const panel=guestPage.getByLabel('Transportation availability at DEMO Terminal C – Highway Junction',{exact:true});
    await expect(panel.getByText('Available buses: 1',{exact:true})).toBeVisible();
    await controls.getByRole('button',{name:'On Trip',exact:true}).click();
    await expect(panel.getByText('Departed',{exact:true})).toBeVisible();await expect(panel.getByText(/^Last bus departure: .*PHT$/)).toBeVisible();await expect(panel.getByText('Departed just now',{exact:true})).toBeVisible();
    await expect(panel.getByText('Next arrival not yet available',{exact:true})).toBeVisible();
    await controls.getByRole('button',{name:'On Trip',exact:true}).click();
    const departures=async()=>{const data=(await (await context.request.get('/api/operations/context')).json()).data;return data.history.filter(e=>e.status==='departed'&&new Date(e.occurred_at).getTime()>=since);};
    expect((await departures()).length).toBe(1);
    await controls.getByRole('button',{name:'Returning to Terminal',exact:true}).click();
    await expect(panel.getByText(/Estimated next arrival: .*PHT$/)).toBeVisible();await expect(panel.getByText(/About 20 min wait/)).toBeVisible();
    await guestPage.clock.install();await guestPage.clock.fastForward(61000);await expect(panel.getByText(/About 19 min wait/)).toBeVisible();
    await controls.getByRole('button',{name:'Available at Terminal',exact:true}).click();await expect(panel.getByText('Available buses: 1',{exact:true})).toBeVisible();
    await controls.getByRole('button',{name:'Unavailable',exact:true}).click();await expect(panel.getByText('Available buses: 0',{exact:true})).toBeVisible();expect((await departures()).length).toBe(1);
  }finally{await guest.close();}
});

test('admin monitoring is read-only and updates on-trip counts automatically',async({page,context,browser,baseURL})=>{
  await login(context,'admin');await ready(page,'/admin/availability');
  await expect(page.getByRole('heading',{name:'Terminal monitoring',exact:true})).toBeVisible();
  for(const label of ['Terminal settings and personnel','Authorize terminal personnel (bus terminals)','Arrival and departure history','Duplicate and rejected update review'])await expect(page.getByRole('heading',{name:label,exact:true})).toHaveCount(0);
  await expect(page.getByRole('checkbox')).toHaveCount(0);await expect(page.getByRole('region',{name:'Bus operations'})).toHaveCount(0);
  const driver=await browser.newContext({baseURL}),driverPage=await driver.newPage();
  try{
    await login(driver,'bus_driver');await ready(driverPage,'/driver/dashboard');await driverPage.getByRole('button',{name:'Available at Terminal',exact:true}).click();await driverPage.getByRole('button',{name:'On Trip',exact:true}).click();
    const card=page.getByRole('article').filter({hasText:'DEMO Terminal C – Highway Junction'});await expect(card).toContainText('On trip: 1');await expect(card.getByText('Departed',{exact:true})).toBeVisible();
    expect((await (await driver.request.get('/api/auth/me')).json()).data.user.role).toBe('driver');
  }finally{await driver.close();}
});

for(const width of [390,768,1440])test(`terminal operations responsive and accessible at ${width}px`,async({page,context})=>{
  const errors=[];page.on('pageerror',error=>errors.push(error.message));await page.setViewportSize({width,height:900});
  for(const [role,urls] of [['guest',['/','/terminals','/terminals/3','/routes/5']],['driver',['/driver/dashboard','/driver/vehicles']],['commuter',['/commuter/dashboard']],['admin',['/admin/availability']]]){
    await context.clearCookies();if(role!=='guest')await login(context,role);
    for(const url of urls){await ready(page,url);expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1);
      if(width===390){const result=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa']).analyze();expect(result.violations.map(v=>({id:v.id,targets:v.nodes.map(n=>n.target)}))).toEqual([]);}
    }
  }
  expect(errors).toEqual([]);
});

test('live terminal snapshots recover after network interruptions without fabricated data',async({page,context,browser,baseURL})=>{
  const staff=await browser.newContext({baseURL});
  await ready(page,'/terminals/3');await page.clock.install();await context.setOffline(true);await page.clock.fastForward(31000);
  await expect(page.getByText('You are offline. Live availability is unavailable.',{exact:true}).first()).toBeVisible();
  try{
    await login(staff,'bus_driver');
    const saved=await staff.request.post('/api/driver/availability',{data:{vehicle_id:5,status:'unavailable',operational_action:'unavailable',request_id:crypto.randomUUID()}});expect(saved.status()).toBe(201);
    await context.setOffline(false);
    await expect(page.getByLabel('Transportation availability at DEMO Terminal C – Highway Junction',{exact:true}).getByText('No Available Bus',{exact:true})).toBeVisible({timeout:15000});
  }finally{await staff.close();}
});
