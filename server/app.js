import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import express from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { rateLimit } from 'express-rate-limit';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { registry } from '../src/progress/registry.js';
import { emptySave, sanitize, merge, completedCount, frontier } from '../src/progress/save.js';

const COOKIE = 'afterimage_session';
const IDS = () => registry.ids;                      // read each time: a newly registered level is picked up with no migration
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const err = (status, code, message) => Object.assign(new Error(message), { status, code });
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// derived, readable view stored next to the authoritative `save`
export function derive(save) {
  const ids = IDS();
  const levels = save.levels || {};
  return {
    completedLevels: ids.filter((id) => levels[id]?.done),
    highestUnlockedLevel: frontier(save, ids),
    currentLevel: frontier(save, ids),
    totalPlayTime: save.playtime || 0,
    levelStatistics: Object.entries(levels).map(([k, l]) => ({ levelId: Number(k), bestSeconds: l.bestSeconds ?? null, bestTimelines: l.bestTimelines ?? null, stars: l.stars ?? 0, attempts: l.attempts ?? 0 })),
    lastPlayedAt: save.lastPlayedAt ? new Date(save.lastPlayedAt) : null,
  };
}
const publicUser = (u) => ({ id: u.id, name: u.name, email: u.email, createdAt: u.createdAt });

export function createApp({ repo, config, mailer = null, staticDir = null }) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(helmet({ contentSecurityPolicy: false })); // the single-file build uses inline scripts
  app.use(express.json({ limit: '200kb' }));
  app.use(cookieParser());

  if (config.clientOrigin) { // dev only: frontend on another origin (vite). Credentials allowed for that origin only.
    app.use('/api', (req, res, next) => {
      res.set({ 'Access-Control-Allow-Origin': config.clientOrigin, 'Access-Control-Allow-Credentials': 'true', 'Access-Control-Allow-Headers': 'Content-Type, X-Requested-With', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS', Vary: 'Origin' });
      if (req.method === 'OPTIONS') return res.sendStatus(204);
      next();
    });
  }

  // CSRF defence in depth (cookie is SameSite=Lax too): state-changing calls must be JSON + carry a custom header,
  // which a cross-site form or simple request cannot send.
  app.use('/api', (req, res, next) => {
    if (req.method === 'POST' && (req.get('x-requested-with') !== 'afterimage' || !req.is('application/json'))) {
      return next(err(403, 'csrf', 'Request blocked.'));
    }
    next();
  });

  const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: config.rateLimit, standardHeaders: true, legacyHeaders: false,
    handler: (_req, _res, next) => next(err(429, 'too-many-requests', 'Too many attempts. Wait a few minutes and try again.')) });

  // ---------- session helpers
  const cookieOpts = () => ({ httpOnly: true, sameSite: 'lax', secure: config.prod, path: '/', maxAge: config.sessionDays * 86400000 });
  const issue = (res, user) => {
    const token = jwt.sign({ sub: user.id, tv: user.tokenVersion }, config.jwtSecret, { expiresIn: `${config.sessionDays}d`, algorithm: 'HS256' });
    res.cookie(COOKIE, token, cookieOpts());
  };
  const requireAuth = wrap(async (req, _res, next) => {
    const token = req.cookies?.[COOKIE];
    if (!token) throw err(401, 'unauthenticated', 'Please log in.');
    let claims;
    try { claims = jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] }); } catch { throw err(401, 'session-expired', 'Your session has expired. Please log in again.'); }
    const user = await repo.findUserById(claims.sub);
    if (!user || user.tokenVersion !== claims.tv) throw err(401, 'session-expired', 'Your session has expired. Please log in again.');
    req.user = user;
    next();
  });

  // ---------- validation
  const clean = {
    email(v) { const e = String(v ?? '').trim().toLowerCase(); if (!EMAIL_RE.test(e) || e.length > 254) throw err(400, 'invalid-email', 'That email address does not look right.'); return e; },
    name(v) { const n = String(v ?? '').trim().replace(/\s+/g, ' '); if (!n) throw err(400, 'invalid-name', 'Please enter your full name.'); if (n.length > 60) throw err(400, 'invalid-name', 'Name is too long (max 60 characters).'); return n; },
    password(v) { const p = typeof v === 'string' ? v : ''; if (p.length < 8) throw err(400, 'weak-password', 'Password must be at least 8 characters.'); if (p.length > 128) throw err(400, 'weak-password', 'Password is too long (max 128 characters).'); return p; },
  };
  const DUMMY = bcrypt.hashSync('not-a-real-password', 10);

  const api = express.Router();

  api.get('/health', (_req, res) => res.json({ ok: true }));

  api.post('/auth/register', authLimiter, wrap(async (req, res) => {
    const name = clean.name(req.body?.name), email = clean.email(req.body?.email), password = clean.password(req.body?.password);
    const passwordHash = await bcrypt.hash(password, 12);
    let user;
    try { user = await repo.createUser({ name, email, passwordHash }); }
    catch (e) { if (e.code === 'DUPLICATE') throw err(409, 'email-in-use', 'An account with that email already exists. Try logging in.'); throw e; }
    // new player profile: empty progress => Level 1 only
    await repo.updateProgress(user.id, (cur) => { const s = cur ? sanitize(cur.data, IDS()) : emptySave(); return { data: s, ...derive(s) }; });
    issue(res, user);
    res.status(201).json({ user: publicUser(user) });
  }));

  api.post('/auth/login', authLimiter, wrap(async (req, res) => {
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const user = email ? await repo.findUserByEmail(email) : null;
    const ok = await bcrypt.compare(password.slice(0, 128), user?.passwordHash || DUMMY); // same work whether or not the user exists
    if (!user || !ok) throw err(401, 'invalid-credentials', 'Wrong email or password.');
    issue(res, user);
    res.json({ user: publicUser(user) });
  }));

  api.post('/auth/logout', (_req, res) => { res.clearCookie(COOKIE, { ...cookieOpts(), maxAge: undefined }); res.json({ ok: true }); });

  api.get('/auth/me', requireAuth, (req, res) => res.json({ user: publicUser(req.user) }));

  api.post('/auth/forgot', authLimiter, wrap(async (req, res) => {
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    if (EMAIL_RE.test(email)) {
      const user = await repo.findUserByEmail(email);
      if (user) {
        const token = crypto.randomBytes(32).toString('hex');
        await repo.setResetToken(user.id, crypto.createHash('sha256').update(token).digest('hex'), new Date(Date.now() + 3600e3));
        const link = `${config.appUrl}/#reset=${token}`;
        if (mailer) await mailer.send({ to: user.email, subject: 'Reset your AFTERIMAGE password', text: `Use this link within one hour to choose a new password:\n\n${link}\n\nIf you did not ask for this, ignore this email.` });
        else if (!config.prod) console.log(`[dev] password reset link for ${user.email}: ${link}`);
        else console.warn('Password reset requested but SMTP is not configured; no email was sent.');
      }
    }
    res.json({ ok: true }); // identical answer whether or not the account exists
  }));

  api.post('/auth/reset', authLimiter, wrap(async (req, res) => {
    const token = String(req.body?.token ?? '');
    const password = clean.password(req.body?.password);
    const user = /^[0-9a-f]{64}$/.test(token) ? await repo.findUserByResetToken(crypto.createHash('sha256').update(token).digest('hex')) : null;
    if (!user) throw err(400, 'invalid-reset', 'This reset link is invalid or has expired.');
    await repo.setPassword(user.id, await bcrypt.hash(password, 12)); // also invalidates all existing sessions
    res.json({ ok: true });
  }));

  // ---------- progress (always the authenticated user's own document)
  api.get('/progress', requireAuth, wrap(async (req, res) => {
    const doc = await repo.getProgress(req.user.id);
    res.json({ save: doc ? sanitize(doc.data, IDS()) : null });
  }));

  api.post('/progress/merge', requireAuth, wrap(async (req, res) => {
    const incoming = req.body?.save;
    if (!incoming || typeof incoming !== 'object' || Array.isArray(incoming)) throw err(400, 'invalid-save', 'Invalid save data.');
    // sanitize drops completions that skip a level, clamps numbers, ignores unknown fields => locked levels cannot be unlocked by the client
    const clientSave = sanitize(incoming, IDS());
    const doc = await repo.updateProgress(req.user.id, (cur) => {
      const base = cur ? sanitize(cur.data, IDS()) : emptySave();
      const next = merge(base, clientSave, IDS());          // monotonic: older / empty data can never overwrite newer
      return { data: next, ...derive(next) };
    });
    res.json({ save: sanitize(doc.data, IDS()), completed: completedCount(doc.data, IDS()) });
  }));

  api.use((_req, _res, next) => next(err(404, 'not-found', 'Not found.')));
  app.use('/api', api);

  if (staticDir && fs.existsSync(path.join(staticDir, 'index.html'))) {
    app.use(express.static(staticDir, { index: 'index.html', maxAge: 0 }));
  }

  // eslint-disable-next-line no-unused-vars
  app.use((e, _req, res, _next) => {
    const status = e.status || (e.type === 'entity.parse.failed' ? 400 : e.type === 'entity.too.large' ? 413 : 500);
    if (status >= 500) console.error(e);
    res.status(status).json({ error: { code: e.code || 'server-error', message: status >= 500 ? 'Server error. Please try again.' : e.message } });
  });
  return app;
}
