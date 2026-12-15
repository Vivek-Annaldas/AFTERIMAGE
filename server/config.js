// All configuration comes from environment variables (see .env.example). No secrets live in the repo.
import 'dotenv/config';

export function loadConfig(env = process.env) {
  const prod = env.NODE_ENV === 'production';
  const jwtSecret = env.JWT_SECRET || '';
  if (prod && jwtSecret.length < 32) throw new Error('JWT_SECRET must be set to a random string of at least 32 characters in production.');
  return {
    prod,
    port: Number(env.PORT) || 4000,
    mongoUri: env.MONGODB_URI || '',
    jwtSecret: jwtSecret || 'dev-only-insecure-secret-change-me-0123456789',
    sessionDays: Number(env.SESSION_DAYS) || 30,
    clientOrigin: env.CLIENT_ORIGIN || '',       // only needed when the frontend is served from another origin (vite dev)
    appUrl: env.APP_URL || `http://localhost:${Number(env.PORT) || 4000}`,
    smtp: env.SMTP_HOST ? { host: env.SMTP_HOST, port: Number(env.SMTP_PORT) || 587, user: env.SMTP_USER, pass: env.SMTP_PASS, from: env.SMTP_FROM || env.SMTP_USER } : null,
    rateLimit: Number(env.RATE_LIMIT_MAX) || 30,   // auth attempts per 15 min per IP
  };
}
