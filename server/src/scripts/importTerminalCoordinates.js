const fs = require('node:fs');
const path = require('node:path');
const env = require('../config/env');
const { pool,query,transaction } = require('../config/db');
const { backup } = require('./migrateTerminalPublication');
const { dataset,importCoordinates,validateTerminals,publishEligible } = require('../modules/terminals/coordinate-import.service');
(async () => {
  if (env.isProd || env.db.name !== 'naicgo_db' || !['localhost','127.0.0.1','::1'].includes(env.db.host)) throw Error('Only the configured local development database is authorized by this runner.');
  if (!process.argv.includes('--apply')) { console.log(JSON.stringify({ mode:'read-only',dataset_version:dataset.version,validation:await validateTerminals(query) },null,2));return; }
  const backupFile = await backup();
  const result = await transaction(async (conn) => {
    const execute = (sql,params) => query(sql,params,conn);
    await execute("INSERT INTO terminal_import_mutex (id) VALUES (1) ON CONFLICT (id) DO UPDATE SET id=terminal_import_mutex.id");
    const imported = await importCoordinates(execute);
    // This local operator command is explicitly authorized by the workspace owner.
    // No administrator identity, verification date or verification decision is fabricated.
    const published = process.argv.includes('--publish') ? await publishEligible(execute) : null;
    return { imported,published,validation:await validateTerminals(execute) };
  });
  const report = { executed_at:new Date().toISOString(),authority:'Explicit workspace-owner import and bulk-publication request; local CLI actor, no administrator impersonation',backup:backupFile,...result };
  const target = path.resolve(__dirname,'../../../docs/terminal-coordinate-execution.json');
  fs.writeFileSync(target,JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify({ report:target,imported:result.imported,published:result.published,summary:{ total:result.validation.total,eligible:result.validation.eligible,published:result.validation.published,missing_coordinates:result.validation.missing_coordinates } },null,2));
})().catch((error) => { console.error(error.stack);process.exitCode=1; }).finally(() => pool.end());
