const env = require('./config/env');
const app = require('./app');
const { ping, pool, warmPool } = require('./config/db');

const server = app.listen(env.port, async () => {
  console.log(`NaicGo API listening on http://localhost:${env.port} (${env.nodeEnv})`);
  try {
    await ping();
    await warmPool();
    console.log(`Connected to PostgreSQL database "${env.db.name}" at ${env.db.host}:${env.db.port}`);
  } catch (err) {
    console.error(`\n[!] Could not connect to PostgreSQL (${err.code || 'connection failed'}).`);
    console.error('    Start the PostgreSQL service and check PG* values in server/.env\n');
  }
});

server.on('error', err => {
  if (err.code === 'EADDRINUSE') {
    console.error(`[!] NaicGo could not start: port ${env.port} is already in use.`);
    console.error('    Stop the existing API in its terminal (Ctrl+C), then run npm run dev again.');
    console.error(`    To identify the listener in PowerShell: Get-NetTCPConnection -LocalPort ${env.port} -State Listen`);
  } else {
    console.error(`[!] NaicGo could not start (${err.code || 'listen failed'}).`);
  }
  pool.end().catch(() => {}).finally(() => { process.exitCode = 1; });
});

function shutdown() {
  server.close(() => pool.end().finally(() => process.exit(0)));
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
