import crypto from 'node:crypto';

const env = process.env;
const isProd = env.NODE_ENV === 'production';

function required(name, devFallback) {
  const v = env[name];
  if (v) return v;
  if (isProd) throw new Error(`Missing required environment variable ${name}`);
  return devFallback;
}

const list = (v) => (v || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);

export const config = {
  isProd,
  port: Number(env.PORT || 4000),
  appUrl: env.APP_URL || 'http://localhost:5173',
  databaseUrl: required('DATABASE_URL', 'postgresql://postgres@127.0.0.1:5432/securellm'),
  // 32-byte key, base64. Shared with the engine so it can decrypt target credentials.
  encryptionKey: required('ENCRYPTION_KEY', crypto.createHash('sha256').update('dev-only-insecure-key').digest('base64')),
  internalSecret: required('INTERNAL_API_SECRET', 'dev-internal-secret-change-me'),
  engineUrl: env.ENGINE_URL || 'http://127.0.0.1:8000',
  backendInternalUrl: env.BACKEND_INTERNAL_URL || 'http://127.0.0.1:4000',
  sessionTtlHours: Number(env.SESSION_TTL_HOURS || 24 * 7),
  cookieSecure: env.COOKIE_SECURE ? env.COOKIE_SECURE === 'true' : isProd,
  corsOrigins: list(env.CORS_ORIGINS || 'http://localhost:5173'),
  // SSRF: hostnames allowed even if they resolve to private addresses. DEV ONLY (e.g. the bundled demo-target).
  ssrfAllowHosts: list(env.SSRF_ALLOW_HOSTS),
  // Targets treated as ownership-verified without the well-known file. DEV ONLY.
  devTrustedTargets: list(env.DEV_TRUSTED_TARGETS),
  smtp: env.SMTP_HOST
    ? { host: env.SMTP_HOST, port: Number(env.SMTP_PORT || 587), user: env.SMTP_USER, pass: env.SMTP_PASS, from: env.SMTP_FROM || 'SecureLLM <no-reply@securellm.local>' }
    : null,
  razorpay: env.RAZORPAY_KEY_ID ? { keyId: env.RAZORPAY_KEY_ID, keySecret: env.RAZORPAY_KEY_SECRET } : null,
  billingDevMode: !isProd && env.BILLING_DEV_MODE === 'true',
  scanStaleMinutes: Number(env.SCAN_STALE_MINUTES || 15),
};

if (isProd) {
  if (Buffer.from(config.encryptionKey, 'base64').length !== 32) throw new Error('ENCRYPTION_KEY must be 32 bytes, base64-encoded');
  if (config.ssrfAllowHosts.length || config.devTrustedTargets.length) {
    console.warn('[security] SSRF_ALLOW_HOSTS / DEV_TRUSTED_TARGETS are set in production. These are intended for local development only.');
  }
}
