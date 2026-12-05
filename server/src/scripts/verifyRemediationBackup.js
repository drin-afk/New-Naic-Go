// Restores into a randomly named PostgreSQL database, compares all rows, then removes only that database.
require('../shared/utils/verify-pg-backup').verifyBackupRestore().then(report=>console.log(JSON.stringify(report,null,2))).catch(error=>{console.error(error.code || error.message);process.exitCode=1;});
