/* Live imported-data UI check. Creates/removes only a temporary administrator;
 * terminal/operator edits are inspected and cancelled, never saved.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || path.join(os.tmpdir(),'naicgo-ui-check/node_modules/playwright'));
process.env.NODE_ENV='test';
const base = process.env.UI_BASE_URL || 'http://127.0.0.1:5174';
process.env.CLIENT_ORIGIN=base;
const { query,pool } = require('../server/src/config/db');
const { signSession } = require('../server/src/shared/utils/tokens');
const env = require('../server/src/config/env');
const app = require('../server/src/app');
const widths=[320,360,375,390,430,768,1024,1440];
const checks=[];
const errors=[];
let browser, server, userId;
const artifacts=process.env.UI_ARTIFACT_DIR || path.join(os.tmpdir(),'naicgo-terminal-research-ui');

async function ready(page) {
  await page.locator('main').waitFor();
  await page.waitForFunction(() => !document.querySelector('.skeleton'));
}
async function fits(page,width,label) {
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth+1),`${label}: page overflow at ${width}`);
  checks.push({ width,check:label,result:'pass' });
}
async function close(page) { await page.getByRole('dialog').getByRole('button',{name:'Close dialog',exact:true}).click(); }

(async () => {
  try {
    await fs.mkdir(artifacts,{recursive:true});
    const run=Date.now().toString(36);
    userId=(await query("INSERT INTO users (username,email,password_hash,full_name,role,status) VALUES (?,?,?,'Temporary UI reviewer','admin','active')",[`research_ui_${run}`,`research_ui_${run}@test.local`,'not-a-login-password'])).insertId;
    server=await new Promise((resolve) => { const s=app.listen(0,'127.0.0.1',() => resolve(s)); });
    const apiBase=`http://127.0.0.1:${server.address().port}`;
    browser=await chromium.launch({channel:'msedge',headless:true});
    const context=await browser.newContext({reducedMotion:'reduce'});
    await context.addCookies([{name:env.cookieName,value:signSession({id:userId,role:'admin'}),url:base,httpOnly:true,sameSite:'Lax'}]);
    await context.route('**/api/**',async (route) => {
      const response=await route.fetch({url:route.request().url().replace(base,apiBase)});
      await route.fulfill({response});
    });
    const page=await context.newPage();
    page.on('pageerror',(e) => errors.push(e.message));
    for (const width of widths) {
      await page.setViewportSize({width,height:900});
      await page.goto(base+'/admin/terminals'); await ready(page);
      await fits(page,width,'terminal list');
      assert.equal(await page.getByRole('row').count(),11);
      await page.getByRole('combobox',{name:'Vehicle',exact:true}).selectOption('tricycle');
      await page.waitForTimeout(400); await ready(page);
      assert.equal(await page.getByRole('row').count(),5);
      await fits(page,width,'vehicle filter');
      await page.getByRole('combobox',{name:'Vehicle',exact:true}).selectOption('');
      await page.waitForTimeout(300); await ready(page);
      const baby=page.getByRole('row').filter({has:page.getByText('Naic Baby Bus Terminal',{exact:true})});
      await baby.getByRole('button',{name:'Edit terminal',exact:true}).click();
      let dialog=page.getByRole('dialog'); await dialog.waitFor();
      assert.equal(await dialog.getByLabel('Latitude',{exact:true}).inputValue(),'');
      assert.equal(await dialog.getByLabel('Longitude',{exact:true}).inputValue(),'');
      assert.equal(await dialog.locator('.leaflet-marker-icon').count(),0);
      assert.equal(await dialog.getByLabel('Directory publication',{exact:true}).inputValue(),'review');
      await fits(page,width,'unknown pin and unpublished editor');
      if (width===390) await page.screenshot({path:path.join(artifacts,'unknown-terminal-editor-390.png')});
      await close(page);
      const grand=page.getByRole('row').filter({has:page.getByText('Naic Grand Central Terminal',{exact:true})});
      await grand.getByRole('button',{name:'Edit terminal',exact:true}).click();
      dialog=page.getByRole('dialog'); await dialog.waitFor();
      assert.equal(await dialog.getByRole('checkbox',{name:'Naic Trece Alliance Transport Service Cooperative',exact:true}).isChecked(),true);
      assert.equal(await dialog.getByRole('checkbox',{name:'Naic Cavite Jeepney Transport Service Cooperative',exact:true}).isChecked(),true);
      assert.equal(await dialog.getByRole('checkbox',{name:'Four Wheelers Transport Service Cooperative',exact:true}).isChecked(),false);
      await dialog.getByText('Imported evidence and possible aliases (2)',{exact:true}).click();
      await dialog.getByText('Naic Grand Terminal',{exact:false}).first().waitFor();
      await fits(page,width,'operator associations and possible alias evidence');
      await close(page);
      await page.getByRole('button',{name:'Transport operators',exact:true}).click(); await ready(page);
      assert.equal(await page.getByRole('row').count(),4);
      const four=page.getByRole('row').filter({has:page.getByText('Four Wheelers Transport Service Cooperative',{exact:true})});
      await four.getByText('No terminal association confirmed',{exact:true}).waitFor();
      await fits(page,width,'operator registry');
      if (width===1440) await page.screenshot({path:path.join(artifacts,'operator-registry-1440.png'),fullPage:true});
      await four.getByRole('button',{name:'Edit operator',exact:true}).click();
      dialog=page.getByRole('dialog'); await dialog.waitFor();
      assert.equal(await dialog.getByRole('checkbox',{checked:true}).count(),0);
      await fits(page,width,'unknown operator vehicle categories');
      await close(page);
      await page.goto(base+'/admin/terminals'); await ready(page);
      if (width===1440) await page.screenshot({path:path.join(artifacts,'terminal-candidates-1440.png'),fullPage:true});
      const saulog=page.getByRole('row').filter({has:page.getByText('Saulog',{exact:true})});
      await saulog.getByRole('button',{name:'Edit terminal',exact:true}).click();
      dialog=page.getByRole('dialog'); await dialog.waitFor();
      assert.notEqual(await dialog.getByLabel('Latitude',{exact:true}).inputValue(),'');
      assert.equal(await dialog.locator('.leaflet-marker-icon').count(),1);
      await fits(page,width,'existing source-supported pin');
      await close(page);
      await page.goto(base+'/terminals'); await ready(page);
      assert.equal(await page.getByText('Naic Baby Bus Terminal',{exact:true}).count(),0);
      await page.getByRole('link',{name:/Saulog/}).first().waitFor();
      await fits(page,width,'approved public directory');
    }
    assert.deepEqual(errors,[]);
  } catch(error) { checks.push({failure:error.stack}); process.exitCode=1; }
  finally {
    await browser?.close();
    if (server) await new Promise((resolve) => server.close(resolve));
    if (userId) await query('DELETE FROM users WHERE id=?',[userId]);
    await pool.end();
    await fs.writeFile(path.join(artifacts,'results.json'),JSON.stringify({checks,errors},null,2));
    console.log(JSON.stringify({checks:checks.length,errors,failure:checks.find((c) => c.failure),artifacts},null,2));
  }
})();
