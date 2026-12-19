// Progression + auth + save scenarios against the REAL Express app, bcrypt/JWT, validation, ProgressStore and
// Session, over real HTTP with per-device cookie jars. Only the database is a test double (tests/memoryRepo.js):
// no MongoDB server was available when this was written, so server/mongoRepo.js is not exercised here.
import { registry } from '../src/progress/registry.js';
import { ProgressStore } from '../src/cloud/ProgressStore.js';
import { Session } from '../src/cloud/Session.js';
import { createApiProvider } from '../src/cloud/api.js';
import { createApp } from '../server/app.js';
import { createMemoryRepo } from './memoryRepo.js';
import { User, Progress } from '../server/models.js';
import jwt from 'jsonwebtoken';
import * as S from '../src/progress/save.js';

let fails = 0;
const ok = (c, name) => { console.log(`${c ? 'PASS' : 'FAIL'} ${name}`); if (!c) fails++; };
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), _m: m }; };
const IDS = registry.ids;
const N = IDS.length;
const par = (id) => registry.byId(id).par;
const finish = (store, id, tl) => store.complete(id, { seconds: 20 + id, timelines: tl ?? par(id), par: par(id) });
const play = async (store, upTo) => { for (let i = 1; i <= upTo; i++) { store.start(i); finish(store, i); } await store.flush(); };
const tick = () => new Promise((r) => setTimeout(r, 5));

const SECRET = 'test-secret-0123456789-0123456789-0123456789';
const mkConfig = (o = {}) => ({ prod: false, jwtSecret: SECRET, sessionDays: 30, clientOrigin: '', appUrl: 'http://x.test', smtp: null, rateLimit: 1000, ...o });
const sent = [];
async function startServer(o = {}) {
  const repo = createMemoryRepo();
  const app = createApp({ repo, config: mkConfig(o), mailer: o.noMail ? null : { send: async (m) => { sent.push(m); } } });
  const srv = await new Promise((r) => { const x = app.listen(0, '127.0.0.1', () => r(x)); });
  return { repo, srv, base: `http://127.0.0.1:${srv.address().port}`, close: () => new Promise((r) => srv.close(r)) };
}
// a "browser": its own cookie jar, switchable network
function browser(base) {
  const jar = new Map();
  const b = { jar, down: false };
  b.fetch = async (url, init = {}) => {
    if (b.down) throw new TypeError('fetch failed');
    const headers = { ...(init.headers || {}) };
    if (jar.size) headers.Cookie = [...jar].map(([k, v]) => `${k}=${v}`).join('; ');
    const res = await fetch(url, { ...init, headers });
    for (const c of res.headers.getSetCookie?.() || []) {
      const [kv, ...attrs] = c.split(';'); const [k, ...v] = kv.split('='); const val = v.join('=');
      const expired = attrs.some((a) => /expires=thu, 01 jan 1970/i.test(a) || /max-age=0/i.test(a));
      if (expired || !val) jar.delete(k.trim()); else jar.set(k.trim(), val);
    }
    return res;
  };
  b.raw = (path, method = 'GET', body, extra = {}) => b.fetch(base + path, { method, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'afterimage', ...extra }, body: body === undefined ? undefined : JSON.stringify(body) });
  b.session = () => { const s = new Session({ ids: IDS, storage: b.storage ||= mem(), provider: createApiProvider({ baseUrl: base, fetchImpl: b.fetch }) }); s.start(); return s; };
  return b;
}
const until = async (f, ms = 3000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await f()) return true; await new Promise((r) => setTimeout(r, 10)); } return false; };
const ready = (s) => until(() => s.phase === 'ready' && s.store.status !== 'syncing');
const authed = (s) => until(() => s.phase === 'auth');

(async () => {
  const T = await startServer();

  // --- TEST 1/2/3: register, login, level 1 unlocked, 2-15 locked
  const b1 = browser(T.base); b1.storage = mem();
  let s1 = b1.session();
  ok(await authed(s1), 'new visitor sees the login screen (no session)');
  ok(!!(await s1.signUp('Ada@Example.com ', 'secret-pass-1', ' Ada Lovelace ')) && await ready(s1), 'TEST 1: register creates the account and enters the game');
  ok(s1.user.displayName === 'Ada Lovelace' && s1.user.email === 'ada@example.com', 'name trimmed, email normalised');
  ok(s1.store.completed === 0 && s1.store.frontier === 1 && s1.store.isUnlocked(1) && IDS.slice(1).every((id) => !s1.store.isUnlocked(id)), 'TEST 3: Level 1 unlocked, every later level locked');
  const row = [...T.repo.users.values()][0];
  ok(row.passwordHash.startsWith('$2') && !row.passwordHash.includes('secret-pass-1'), 'password stored only as a bcrypt hash');
  ok(!!T.repo.progress.get(row.id), 'registration created the player progress profile');

  // --- TEST 4-8: complete 1-3, logout, login, refresh
  await play(s1.store, 3);
  ok(T.repo.progress.get(row.id).completedLevels.join() === '1,2,3' && T.repo.progress.get(row.id).highestUnlockedLevel === 4, 'progress stored in the database for that user id (levels 1-3, next 4)');
  await s1.signOut();
  ok(s1.phase === 'auth' && !b1.jar.has('afterimage_session') && s1.store.completed === 0, 'TEST 5: logout ends the session, clears the cookie and in-memory progress');
  ok(!(await s1.signIn('ada@example.com', 'wrong-password')) && /Wrong email or password/.test(s1.error), 'wrong password -> friendly error');
  await s1.signIn('ada@example.com', 'secret-pass-1'); await ready(s1);
  ok(s1.store.completed === 3 && s1.store.frontier === 4 && s1.store.isUnlocked(4) && !s1.store.isUnlocked(5), 'TEST 6/7: relogin restores levels 1-3, Level 4 unlocked');
  const r = b1.session(); await ready(r);   // "refresh": new page load, same cookie jar
  ok(r.user?.email === 'ada@example.com' && r.store.completed === 3, 'TEST 8: refresh keeps the session and progress');

  // --- TEST 9/10/11: second account, same browser
  await s1.signOut();
  const s2 = b1.session(); await authed(s2);
  await s2.signUp('bob@example.com', 'secret-pass-2', 'Bob'); await ready(s2);
  ok(s2.store.completed === 0 && s2.store.frontier === 1 && !s2.store.isUnlocked(2), 'TEST 10: second account starts at Level 1, inherits nothing');
  await play(s2.store, 1);
  await s2.signOut();
  const s3 = b1.session(); await authed(s3);
  await s3.signIn('ada@example.com', 'secret-pass-1'); await ready(s3);
  ok(s3.store.completed === 3 && s3.store.frontier === 4, 'TEST 11: first account\'s progress restored, not overwritten by the second');

  // --- examples: 1-6 -> L7 ; cross-device; 1-10 -> 11
  { const b = browser(T.base); const s = b.session(); await authed(s);
    await s.signUp('six@example.com', 'secret-pass-3', 'Six'); await ready(s); await play(s.store, 6); await s.signOut();
    const other = browser(T.base).session(); await authed(other);          // different browser/device
    await other.signIn('six@example.com', 'secret-pass-3'); await ready(other);
    ok(other.store.completed === 6 && other.store.frontier === 7 && other.store.isUnlocked(7) && !other.store.isUnlocked(8), 'EXAMPLE 1 + cross-device: 1-6 completed, Level 7 unlocked, 8+ locked'); }
  { const b = browser(T.base); const s = b.session(); await authed(s);
    await s.signUp('ten@example.com', 'secret-pass-4', 'Ten'); await ready(s); await play(s.store, 10); await s.signOut();
    await s.signIn('ten@example.com', 'secret-pass-4'); await ready(s);
    ok(s.store.completed === 10 && s.store.frontier === 11 && s.store.isUnlocked(11) && !s.store.finished, 'EXAMPLE 2: 1-10 done -> Continue targets Level 11, nothing to replay'); }
  { const b = browser(T.base); const s = b.session(); await authed(s);
    await s.signUp('all@example.com', 'secret-pass-5', 'All'); await ready(s); await play(s.store, N);
    ok(s.store.finished && s.store.completed === N, 'TEST 13: every registered level (incl. the last, 20) recorded as complete, and that is not a hard "game over" state'); }

  // --- TEST 14: new levels appear; accounts untouched
  { const doc = T.repo.progress.get(row.id);
    const next = [...IDS, IDS.length + 1];
    const sv = S.sanitize(doc.data, next);
    ok(S.completedCount(sv, next) === 3 && S.frontier(sv, next) === 4, 'TEST 14: stored saves stay valid when a level is added');
    const done = S.sanitize({ v: 2, levels: Object.fromEntries(IDS.map((i) => [i, { done: true }])) }, IDS);
    ok(S.isUnlocked(done, next.at(-1), next) && S.frontier(done, next) === next.at(-1), 'TEST 14: finished players get the next level unlocked without a reset'); }

  // --- TEST 15: Levels 16-20 (existing 1-15 account vs brand-new account)
  { const old15 = IDS.filter((i) => i <= 15);
    ok(old15.length === 15 && IDS.includes(16) && IDS.includes(20), 'TEST 15: registry holds Levels 1-20');
    const legacy = S.sanitize({ v: 2, levels: Object.fromEntries(old15.map((i) => [i, { done: true, best: { stars: 2, seconds: 40, timelines: 5 } }])) }, IDS);
    ok(S.completedCount(legacy, IDS) === 15 && S.frontier(legacy, IDS) === 16 && S.isUnlocked(legacy, 16, IDS) && !S.isUnlocked(legacy, 17, IDS), 'TEST 15: an account that finished 1-15 keeps its progress and Level 16 unlocks, 17 stays locked');
    const skip = S.sanitize({ v: 2, levels: { 1: { done: true }, 18: { done: true } } }, IDS);
    ok(S.completedCount(skip, IDS) === 1 && !S.isUnlocked(skip, 18, IDS), 'TEST 15: Level 18 cannot be completed without 16 and 17 (sequential)');
    // a real 1-15 account stored on the server, then loaded by a client that knows 20 levels
    const b = browser(T.base); const s = b.session(); await authed(s);
    await s.signUp('legacy15@example.com', 'secret-pass-7', 'Legacy'); await ready(s);
    await play(s.store, 15); await s.signOut();
    await s.signIn('legacy15@example.com', 'secret-pass-7'); await ready(s);
    ok(s.store.completed === 15 && s.store.frontier === 16 && s.store.isUnlocked(16) && !s.store.isUnlocked(17) && !s.store.finished, 'TEST 15: 1-15 account after logout/login -> Level 16 playable, not finished');
    await play(s.store, 16); const b2 = browser(T.base); const r = b2.session(); await authed(r);
    await r.signIn('legacy15@example.com', 'secret-pass-7'); await ready(r);
    ok(r.store.completed === 16 && r.store.isUnlocked(17) && !r.store.isUnlocked(18), 'TEST 15: Level 16 completion persists across devices and unlocks only 17');
    await play(r.store, N); await r.signOut(); await r.signIn('legacy15@example.com', 'secret-pass-7'); await ready(r);
    ok(r.store.completed === N && r.store.ids.length === N, 'TEST 15: Level 20 completion persists after logout/login');
    const doc = T.repo.progress.get([...T.repo.users.values()].find((u) => u.email === 'legacy15@example.com').id);
    ok(!('maxLevel' in doc) && doc.completedLevels.length === N, 'TEST 15: server stores completions, no hard-coded level cap'); }

  // --- TEST 16: Chapter 5 (Levels 21-25): existing 1-20 account, sequential unlocks, refresh, logout/login
  { const old20 = IDS.filter((i) => i <= 20);
    ok(old20.length === 20 && IDS.includes(21) && IDS.includes(25), 'TEST 16: registry holds Levels 1-25');
    const legacy = S.sanitize({ v: 2, levels: Object.fromEntries(old20.map((i) => [i, { done: true, best: { stars: 2, seconds: 40, timelines: 5 } }])) }, IDS);
    ok(S.completedCount(legacy, IDS) === 20 && S.frontier(legacy, IDS) === 21 && S.isUnlocked(legacy, 21, IDS) && !S.isUnlocked(legacy, 22, IDS), 'TEST 16: an account that finished 1-20 keeps it all and Level 21 unlocks (22 stays locked)');
    const b = browser(T.base); const s = b.session(); await authed(s);
    await s.signUp('legacy20@example.com', 'secret-pass-8', 'Legacy20'); await ready(s);
    ok(s.store.completed === 0 && s.store.frontier === 1 && !s.store.isUnlocked(2), 'TEST 16: a brand-new account still starts at Level 1');
    await play(s.store, 20); await s.signOut();
    await s.signIn('legacy20@example.com', 'secret-pass-8'); await ready(s);
    ok(s.store.completed === 20 && s.store.frontier === 21 && s.store.isUnlocked(21) && !s.store.isUnlocked(22) && !s.store.finished, 'TEST 16: 1-20 account after logout/login -> Level 21 playable, 22 locked, game not finished');
    let prev = 20;
    for (const id of [21, 22, 23, 24, 25]) {
      const st = s.store;
      ok(st.isUnlocked(id) && (id === 25 || !st.isUnlocked(id + 1)), `TEST 16: Level ${id} unlocked, Level ${id + 1} still locked`);
      st.start(id); finish(st, id); await st.flush();
      const refreshed = b.session(); await ready(refreshed); // same browser, new page load
      ok(refreshed.store.completed === id && refreshed.store.isUnlocked(id) && refreshed.store.frontier === Math.min(id + 1, N), `TEST 16: after completing Level ${id} and refreshing, progress is ${id}`);
      s.store = refreshed.store; prev = id;
    }
    const fin = s.store;
    ok(fin.completed === N && fin.ids.length === N, 'TEST 16: Level 25 completion persists');
    const next = [...IDS, IDS.length + 1];
    const full = S.sanitize(fin.save, IDS);
    ok(S.isUnlocked(full, next.at(-1), next) && S.completedCount(full, next) === N && S.frontier(full, next) === next.at(-1), 'TEST 16: Levels 26+ can be registered later and unlock for finished players (no hard-coded cap)');
    const doc = T.repo.progress.get([...T.repo.users.values()].find((u) => u.email === 'legacy20@example.com').id);
    ok(doc.completedLevels.length === N && !('maxLevel' in doc), 'TEST 16: server stores completions, not a maximum level'); }

  // --- API security
  { const anon = browser(T.base);
    ok((await anon.raw('/api/progress')).status === 401 && (await anon.raw('/api/progress/merge', 'POST', { save: {} })).status === 401 && (await anon.raw('/api/auth/me')).status === 401, 'unauthenticated progress/me calls are rejected (401)');
    const forged = jwt.sign({ sub: row.id, tv: 0 }, 'some-other-secret'); anon.jar.set('afterimage_session', forged);
    ok((await anon.raw('/api/progress')).status === 401, 'forged session token rejected');
    const none = jwt.sign({ sub: row.id, tv: 0 }, SECRET, { algorithm: 'HS256', expiresIn: -10 }); anon.jar.set('afterimage_session', none);
    ok((await anon.raw('/api/progress')).status === 401, 'expired session token rejected');
    const x = browser(T.base);
    ok((await x.fetch(T.base + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'ada@example.com', password: 'secret-pass-1' }) })).status === 403, 'state-changing call without the CSRF header is blocked');
    ok((await x.fetch(T.base + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'text/plain', 'X-Requested-With': 'afterimage' }, body: '{}' })).status === 403, 'non-JSON POST blocked');
    // tampered save: claims levels 5 and 9 without 2-4 / 6-8
    const t = browser(T.base); const ts = t.session(); await authed(ts); await ts.signUp('tam@example.com', 'secret-pass-6', 'Tam'); await ready(ts);
    const res = await (await t.raw('/api/progress/merge', 'POST', { save: { v: 2, levels: { 1: { done: true }, 5: { done: true }, 9: { done: true } }, playtime: 'lots', userId: row.id } })).json();
    ok(S.completedCount(S.sanitize(res.save, IDS), IDS) === 1 && !S.isUnlocked(S.sanitize(res.save, IDS), 3, IDS), 'tampered save cannot skip levels (server-side)');
    ok((await t.raw('/api/progress/merge', 'POST', { save: 'x' })).status === 400, 'malformed save rejected');
    const mine = await (await t.raw('/api/progress')).json();
    ok(S.completedCount(S.sanitize(mine.save, IDS), IDS) === 1, 'a user only ever reads their own document (identity comes from the cookie)');
    // stale/empty save can't wipe newer progress
    const g = browser(T.base); const gs = g.session(); await authed(gs); await gs.signIn('ada@example.com', 'secret-pass-1'); await ready(gs);
    const after = await (await g.raw('/api/progress/merge', 'POST', { save: S.emptySave() })).json();
    ok(S.completedCount(S.sanitize(after.save, IDS), IDS) === 3, 'an empty/stale save never overwrites existing progress');
  }

  // --- validation + duplicates
  { const b = browser(T.base);
    const reg = async (o) => b.raw('/api/auth/register', 'POST', o);
    ok((await reg({ name: 'A', email: 'ada@example.com', password: 'secret-pass-9' })).status === 409, 'duplicate email rejected (409)');
    ok((await reg({ name: 'A', email: 'ADA@example.com ', password: 'secret-pass-9' })).status === 409, 'duplicate email is case-insensitive');
    ok((await reg({ name: 'A', email: 'v@example.com', password: '123' })).status === 400, 'weak password rejected');
    ok((await reg({ name: 'A', email: 'not-an-email', password: 'secret-pass-9' })).status === 400, 'invalid email rejected');
    ok((await reg({ name: '   ', email: 'v@example.com', password: 'secret-pass-9' })).status === 400, 'empty name rejected');
    const l1 = await (await b.raw('/api/auth/login', 'POST', { email: 'ada@example.com', password: 'nope-nope-1' })).json();
    const l2 = await (await b.raw('/api/auth/login', 'POST', { email: 'ghost@example.com', password: 'nope-nope-1' })).json();
    ok(l1.error.message === l2.error.message, 'unknown email and wrong password give the same message (no account enumeration)');
    ok(!JSON.stringify(await (await b.raw('/api/auth/login', 'POST', { email: 'ada@example.com', password: 'secret-pass-1' })).json()).includes('passwordHash'), 'API never returns the password hash'); }

  // --- rate limiting
  { const L = await startServer({ rateLimit: 3 }); const b = browser(L.base);
    let last = 0; for (let i = 0; i < 5; i++) last = (await b.raw('/api/auth/login', 'POST', { email: 'a@b.co', password: 'x' })).status;
    ok(last === 429, 'brute-force attempts are rate limited (429)'); await L.close(); }

  // --- forgot / reset password
  { const b = browser(T.base);
    const f = await b.raw('/api/auth/forgot', 'POST', { email: 'ada@example.com' });
    ok(f.status === 200 && (await b.raw('/api/auth/forgot', 'POST', { email: 'ghost@example.com' })).status === 200, 'forgot password answers identically for unknown emails');
    const link = /#reset=([0-9a-f]{64})/.exec(sent.at(-1)?.text || '');
    ok(!!link && sent.at(-1).to === 'ada@example.com', 'reset email sent with a one-time link');
    const keep = browser(T.base); const ks = keep.session(); await authed(ks); await ks.signIn('ada@example.com', 'secret-pass-1'); await ready(ks);
    ok((await b.raw('/api/auth/reset', 'POST', { token: 'f'.repeat(64), password: 'brand-new-pass' })).status === 400, 'bad reset token rejected');
    ok((await b.raw('/api/auth/reset', 'POST', { token: link[1], password: 'brand-new-pass' })).status === 200, 'reset with the emailed token works');
    ok((await b.raw('/api/auth/reset', 'POST', { token: link[1], password: 'another-pass-1' })).status === 400, 'reset token is single-use');
    ok(!(await b.raw('/api/auth/login', 'POST', { email: 'ada@example.com', password: 'secret-pass-1' })).ok && (await b.raw('/api/auth/login', 'POST', { email: 'ada@example.com', password: 'brand-new-pass' })).ok, 'old password stops working, new one works');
    // session on another device was invalidated by the reset: next save returns to login with a notice
    await ks.store.flush();
    ok(await authed(ks) && /expired/.test(ks.notice || ''), 'session expiry (password reset elsewhere): back to login with a message');
    const l = browser(T.base); const ls = l.session(); await authed(ls); await ls.signIn('ada@example.com', 'brand-new-pass'); await ready(ls);
    ok(ls.store.completed === 3, 'progress intact after password reset'); }

  // --- server down / offline resilience
  { const b = browser(T.base); b.down = true; const s = b.session();
    ok(await until(() => s.phase === 'serverdown') && /Cannot reach/.test(s.error), 'server unreachable at startup => clear connection error (not a fake login)');
    b.down = false; s.retry(); ok(await authed(s), 'Retry reaches the server and shows the login screen');
    await s.signIn('ada@example.com', 'brand-new-pass'); await ready(s);
    b.down = true; s.store.start(4); finish(s.store, 4); await until(() => s.store.status === 'offline');
    ok(s.store.status === 'offline' && s.store.dirty && s.store.completed === 4, 'completion while offline kept locally and marked pending');
    const re = new Session({ ids: IDS, storage: b.storage, provider: createApiProvider({ baseUrl: T.base, fetchImpl: b.fetch }) }); // refresh while still offline
    re.start(); await until(() => re.phase === 'serverdown');
    b.down = false; await s.store.flush();
    ok(s.store.status === 'synced' && T.repo.progress.get([...T.repo.users.values()].find((u) => u.email === 'ada@example.com').id).completedLevels.includes(4), 'pending progress syncs when the server is back'); }

  // --- Firebase / guest / google are gone
  { const src = (await import('node:fs')).readFileSync(new URL('../package.json', import.meta.url), 'utf8');
    ok(!/firebase/i.test(src), 'firebase is not a dependency');
    const s = b1.session();
    ok(typeof s.google === 'undefined' && typeof s.continueGuest === 'undefined', 'no Google / guest entry points'); }

  // --- Mongoose models (validation only; no database connection)
  { const u = new User({}); const e = await u.validate().then(() => null, (x) => x);
    ok(!!e?.errors?.name && !!e?.errors?.email && !!e?.errors?.passwordHash, 'User schema requires name, email and passwordHash');
    ok(!!(await new Progress({}).validate().then(() => null, (x) => x))?.errors?.userId, 'Progress schema requires userId');
    ok(User.schema.path('email').options.unique === true && Progress.schema.path('userId').options.unique === true, 'unique indexes on user email and progress.userId (one progress doc per user)'); }

  await T.close();
  console.log(fails ? `\n${fails} FAILED` : '\nall cloud/progression tests passed');
  process.exit(fails ? 1 : 0);
})();
