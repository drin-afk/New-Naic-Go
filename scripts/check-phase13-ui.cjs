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
const artifacts=process.env.UI_ARTIFACT_DIR || path.join(os.tmpdir(),'naicgo-phase13-ui');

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
    for(const width of widths){
 await page.setViewportSize({width,height:900});await page.goto(base+'/admin/dashboard');await ready(page);
 await page.getByRole('heading',{name:'Transportation data completeness',exact:true}).waitFor();await fits(page,width,'completeness dashboard');
 await page.getByText('Evidence sources and tariff candidates',{exact:true}).click();await page.getByRole('button',{name:'Review tariff',exact:true}).first().click();const dialog=page.getByRole('dialog');await dialog.waitFor();await fits(page,width,'tariff review modal');await close(page);
 await page.getByText('Research review queue',{exact:true}).click();await page.getByRole('combobox',{name:'Research review status',exact:true}).selectOption('pending');await fits(page,width,'bulk research review');
 await page.goto(base+'/admin/terminals');await ready(page);await page.getByRole('button',{name:'Add terminal',exact:true}).click();const modal=page.getByRole('dialog');await modal.getByLabel('Terminal name',{exact:false}).fill('Saulog');await modal.getByRole('button',{name:'Research & Autofill',exact:true}).click();await modal.getByText(/Existing record #1/).waitFor();assert.equal(await modal.getByRole('button',{name:'Accept missing-field suggestions',exact:true}).isDisabled(),true);await fits(page,width,'duplicate-safe terminal autofill');await close(page);
 const quote=await page.evaluate(async()=>await(await fetch('/api/fare-quote?routes=1')).json());assert.equal(quote.data.segments[0].amount,null);
 }
 await page.goto(base+'/admin/dashboard');await ready(page);await page.getByRole('button',{name:'Research & Fill Missing Data',exact:true}).click();
 const status=page.getByRole('status').filter({hasText:/Run #/}).locator('p').first();
 await status.filter({hasText:/^Run #\d+: complete\./}).waitFor({timeout:180000});
 const runId=Number((await status.textContent()).match(/^Run #(\d+)/)[1]);
 const [completed]=await query('SELECT status,summary_json FROM research_runs WHERE id=?',[runId]);assert.equal(completed.status,'complete');const summary=typeof completed.summary_json==='string'?JSON.parse(completed.summary_json):completed.summary_json;assert.equal(summary.sources_checked,7);
 checks.push({check:'actual research job and progress completion',run_id:runId,sources_checked:summary.sources_checked,result:'pass'});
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
