require('../shared/utils/mysql-source-backup').backupMySql({verifyRestore:process.argv.includes('--verify-restore')})
  .then(report=>console.log(JSON.stringify(report,null,2)))
  .catch(error=>{console.error(error.code || error.message);process.exitCode=1;});
