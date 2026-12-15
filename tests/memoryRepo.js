// TEST DOUBLE for server/mongoRepo.js: same interface, kept in memory (no MongoDB server was available
// in the development sandbox). Mirrors the Mongo behaviour that matters: unique email, one progress doc
// per user, revision-checked read-merge-write.
import crypto from 'node:crypto';

export function createMemoryRepo() {
  const users = new Map(), byEmail = new Map(), progress = new Map();
  const out = (u) => (u ? { ...u } : null);
  return {
    kind: 'memory',
    users, progress,
    async createUser({ name, email, passwordHash }) {
      if (byEmail.has(email)) throw Object.assign(new Error('duplicate'), { code: 'DUPLICATE' });
      const u = { id: crypto.randomBytes(12).toString('hex'), name, email, passwordHash, tokenVersion: 0, resetTokenHash: null, resetExpires: null, createdAt: new Date() };
      users.set(u.id, u); byEmail.set(email, u.id); return out(u);
    },
    async findUserByEmail(e) { return out(users.get(byEmail.get(String(e).toLowerCase()))); },
    async findUserById(id) { return out(users.get(id)); },
    async setResetToken(id, hash, expires) { Object.assign(users.get(id), { resetTokenHash: hash, resetExpires: expires }); },
    async findUserByResetToken(hash) { return out([...users.values()].find((u) => u.resetTokenHash === hash && u.resetExpires > new Date())); },
    async setPassword(id, passwordHash) { const u = users.get(id); Object.assign(u, { passwordHash, resetTokenHash: null, resetExpires: null, tokenVersion: u.tokenVersion + 1 }); },
    async getProgress(userId) { const p = progress.get(userId); return p ? JSON.parse(JSON.stringify(p)) : null; },
    async updateProgress(userId, fn) {
      const cur = progress.get(userId) ? JSON.parse(JSON.stringify(progress.get(userId))) : null;
      const next = fn(cur);
      const doc = { userId, ...next, rev: (cur?.rev || 0) + 1 };
      progress.set(userId, JSON.parse(JSON.stringify(doc)));
      return JSON.parse(JSON.stringify(doc));
    },
  };
}
