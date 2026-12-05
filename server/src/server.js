const env = require('./config/env');
const app = require('./app');
const { ping, pool } = require('./config/db');

const server = app.listen(env.port, async () => {
  console.log(`NaicGo API listening on http://localhost:${env.port} (${env.nodeEnv})`);
  try {
    await ping();
    console.log(`Connected to PostgreSQL database "${env.db.name}" at ${env.db.host}:${env.db.port}`);
  } catch (err) {
    console.error(`\n[!] Could not connect to PostgreSQL (${err.code || 'connection failed'}).`);
    console.error('    Start the PostgreSQL service and check PG* values in server/.env\n');
  }
});

function shutdown() {
  server.close(() => pool.end().finally(() => process.exit(0)));
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
