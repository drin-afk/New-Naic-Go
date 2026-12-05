const fs = require('node:fs');
const path = require('node:path');
const env = require('../../config/env');

function binary(name) {
  const override = process.env[name === 'pg_dump' ? 'PG_DUMP_PATH' : 'PSQL_PATH'];
  if (override) return override;
  if (process.platform === 'win32') {
    const base = path.join(process.env.ProgramFiles || 'C:/Program Files','PostgreSQL');
    if (fs.existsSync(base)) for (const version of fs.readdirSync(base).sort((a,b)=>Number(b)-Number(a))) {
      const candidate = path.join(base,version,'bin',name+'.exe');
      if (fs.existsSync(candidate)) return candidate;
    }
  }
  return name;
}

function processEnv(database = env.db.name) {
  return { ...process.env, PGHOST: env.db.host, PGPORT: String(env.db.port), PGUSER: env.db.user,
    PGPASSWORD: env.db.password, PGDATABASE: database, PGOPTIONS: '-c timezone=Asia/Manila',
    PGSSLMODE: env.db.ssl ? 'verify-full' : 'disable',
    ...(process.env.PGSSL_CA_FILE ? { PGSSLROOTCERT: process.env.PGSSL_CA_FILE } : {}) };
}
module.exports = { binary, processEnv };
