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

function readSslCa() {
  if (process.env.PGSSL_CA_FILE) {
    return require('node:fs').readFileSync(process.env.PGSSL_CA_FILE, 'utf8');
  }
  const raw = (process.env.PGSSL_CA || '').trim();
  if (!raw) return undefined;
  if (raw.includes('-----BEGIN')) return raw.replace(/\\n/g, '\n');
  return Buffer.from(raw, 'base64').toString('utf8');
}

function parseTrustProxy(raw) {
  const value = String(raw || '').trim();
  if (value === 'true') return 1;
  if (/^[1-9]\d?$/.test(value)) return parseInt(value, 10);
  return false;
}

const supabaseUrl = (process.env.SUPABASE_URL || '').trim().replace(/\/$/, '');
const supabaseKey = (process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
const supabaseBucket = (process.env.SUPABASE_STORAGE_BUCKET || '').trim();
const supabaseParts = [supabaseUrl, supabaseKey, supabaseBucket].filter(Boolean).length;
if (isProd && supabaseParts > 0 && supabaseParts < 3) {
  throw new Error('Incomplete Supabase Storage configuration: set SUPABASE_URL, SUPABASE_SECRET_KEY, and SUPABASE_STORAGE_BUCKET together.');
}
if (isProd && supabaseUrl && !supabaseUrl.startsWith('https://')) {
  throw new Error('SUPABASE_URL must use https:// in production.');
}

const sslCa = readSslCa();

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
      ...(sslCa ? { ca: sslCa } : {}),
    } : false,
  },
  jwt: {
    secret: jwtSecret,
    expiresIn: process.env.JWT_EXPIRES_IN || '8h',
  },
  cookieName: 'naicgo_session',
  clientOrigin: (process.env.CLIENT_ORIGIN || process.env.RENDER_EXTERNAL_URL || 'http://localhost:5173')
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean),
  availabilityFreshMinutes: parseInt(process.env.AVAILABILITY_FRESH_MINUTES || '120', 10),
  upload: {
    dir: path.resolve(__dirname, '../..', process.env.UPLOAD_DIR || 'storage/evidence'),
    maxBytes: parseFloat(process.env.UPLOAD_MAX_MB || '5') * 1024 * 1024,
    maxFiles: parseInt(process.env.UPLOAD_MAX_FILES || '3', 10),
  },
  supabaseStorage: {
    url: supabaseUrl,
    key: supabaseKey,
    bucket: supabaseBucket,
    enabled: supabaseParts === 3,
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
  trustProxy: parseTrustProxy(process.env.TRUST_PROXY),
};
