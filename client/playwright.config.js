import { defineConfig } from '@playwright/test';
const port = (name,fallback) => {
  const value=Number(process.env[name] || fallback);
  if(!Number.isInteger(value)||value<1024||value>65535)throw new Error('Invalid test port: '+name);
  return value;
};
const uiPort=port('NAICGO_E2E_UI_PORT',4188),apiPort=port('NAICGO_E2E_API_PORT',5299);
const uiOrigin=`http://127.0.0.1:${uiPort}`,apiOrigin=`http://127.0.0.1:${apiPort}`;
const node=`"${process.execPath}"`;
export default defineConfig({
  testDir:'./e2e',fullyParallel:false,workers:1,timeout:45000,
  outputDir:process.env.NAICGO_E2E_OUTPUT_DIR || './test-results',
  globalTeardown:'./e2e/cleanup.js',
  expect:{timeout:10000},
  reporter:[['list'],['json',{outputFile:process.env.NAICGO_E2E_REPORT || '../docs/remediation/evidence/browser-results.json'}]],
  use:{baseURL:uiOrigin,headless:true,trace:'retain-on-failure',screenshot:'only-on-failure'},
  webServer:[
    {command:`${node} ../server/scripts/e2e-server.js`,url:apiOrigin+'/api/health',reuseExistingServer:false,timeout:180000},
    {command:`${node} node_modules/vite/bin/vite.js preview --port ${uiPort}`,url:uiOrigin,timeout:180000,env:{E2E_API_ORIGIN:apiOrigin},reuseExistingServer:false},
  ],
  projects:[
    {name:'chromium',use:{browserName:'chromium',...(process.platform==='win32'?{channel:'msedge'}:{})}},
    {name:'firefox',use:{browserName:'firefox'},grep:/@crossbrowser/},
    {name:'webkit',use:{browserName:'webkit'},grep:/@crossbrowser/},
  ],
});
