// The PostgreSQL baseline already includes this historical schema upgrade.
const { main }=require('./verifyPostgresSchema');
module.exports={backup:async()=>require('../shared/utils/backup').backupDatabase('terminal-publication').file};
if(require.main===module)main().catch(error=>{console.error(error.code || error.message);process.exitCode=1;});
