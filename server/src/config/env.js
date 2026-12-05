const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });

const isProd = process.env.NODE_ENV === 'production';
if (isProd && !require('./runtime').supportedRuntime()) {
  throw new Error('Production requires patched Node.js 24.22.1+ (24.x) or 26.12.1+ (26.x). See .node-version.');
}

function required(name, fallback) {
  const v = process.env[name];
  if (v === undefined || v === '') {
    if (fallback !== undefined && !isProd) return fallback;
    if (fallback !== undefined && isProd && name !== 'JWT_SECRET') return fallback;
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return v;
}

const jwtSecret = required('JWT_SECRET', isProd ? undefined : require('node:crypto').randomBytes(48).toString('hex'));
if (isProd && (jwtSecret.length < 32 || /^(?:change-me|replace-with|dev-only)/i.test(jwtSecret))) {
  throw new Error('JWT_SECRET must be a long random value in production.');
}

module.exports = {
  isProd,
  nodeEnv: process.env.NODE_ENV || 'development',
  port: parseInt(process.env.PORT || '5000', 10),
  db: {
    host: process.env.PGHOST || '127.0.0.1',
    port: parseInt(process.env.PGPORT || '5432', 10),
    name: process.env.PGDATABASE || 'naicgo_db',
    user: process.env.PGUSER || 'postgres',
    password: process.env.PGPASSWORD || '',
    ssl: process.env.PGSSL === 'true' ? {
      rejectUnauthorized: true,
      ...(process.env.PGSSL_CA_FILE ? { ca: require('node:fs').readFileSync(process.env.PGSSL_CA_FILE, 'utf8') } : {}),
    } : false,
  },
  jwt: {
    secret: jwtSecret,
    expiresIn: process.env.JWT_EXPIRES_IN || '8h',
  },
  cookieName: 'naicgo_session',
  clientOrigin: (process.env.CLIENT_ORIGIN || 'http://localhost:5173').split(',').map((s) => s.trim()),
  availabilityFreshMinutes: parseInt(process.env.AVAILABILITY_FRESH_MINUTES || '120', 10),
  upload: {
    dir: path.resolve(__dirname, '../..', process.env.UPLOAD_DIR || 'storage/evidence'),
    maxBytes: parseFloat(process.env.UPLOAD_MAX_MB || '5') * 1024 * 1024,
    maxFiles: parseInt(process.env.UPLOAD_MAX_FILES || '3', 10),
  },
  requireEmailVerification: process.env.REQUIRE_EMAIL_VERIFICATION === 'true',
  routing: {
    apiKey: (process.env.OPENROUTESERVICE_API_KEY || '').trim(),
    osrmBaseUrl: (process.env.OSRM_BASE_URL || ((!isProd && process.env.NODE_ENV !== 'test') ? 'https://router.project-osrm.org' : '')).trim().replace(/\/$/, ''),
    valhallaBaseUrl: (process.env.VALHALLA_BASE_URL || ((!isProd && process.env.NODE_ENV !== 'test') ? 'https://valhalla1.openstreetmap.de' : '')).trim().replace(/\/$/, ''),
  },
  smtp: {
    host: process.env.SMTP_HOST || '',
    port: parseInt(process.env.SMTP_PORT || '587', 10),
    secure: process.env.SMTP_SECURE === 'true',
    user: process.env.SMTP_USER || '',
    password: process.env.SMTP_PASSWORD || '',
    from: process.env.MAIL_FROM || 'NaicGo <no-reply@naicgo.local>',
  },
  trustProxy: process.env.TRUST_PROXY === 'true',
};
