/** Retired: sample transportation and account generation is disabled. */
function disabled() { throw new Error('Demo generation has been removed. Use create-admin and the reviewed research import workflow.'); }
if (require.main === module) { console.error('Demo generation has been removed. No records were changed.'); process.exitCode = 1; }
module.exports = { runReconciliation: disabled };
