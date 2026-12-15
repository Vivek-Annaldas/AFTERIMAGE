import {
  emptySave, sanitize, merge, migrateLegacy, recordStart, recordCompletion, isUnlocked, completedCount,
  frontier, allDone, hasProgress,
} from '../progress/save.js';

const LEGACY_KEY = 'afterimage.progress.v1';
const GUEST_KEY = 'afterimage.save.v2.guest';
const BACKUP_KEY = 'afterimage.save.v2.guest.backup';
const CLAIM_KEY = 'afterimage.legacy.claimed';
const userKey = (uid) => `afterimage.save.v2.u.${uid}`;

// Owns the player's progress for the signed-in account (no guest mode).
// - Local copy is written on EVERY change (crash / refresh safe).
// - Accounts also sync to the cloud: debounced, immediate on completion, retried when offline.
// - All merges are monotonic, so stale data can never overwrite newer progress and an
//   empty default can never wipe a cloud save.
export class ProgressStore {
  constructor({ ids, storage, backend = null, now = () => Date.now(), debounceMs = 700 }) {
    this.ids = ids;
    this.storage = storage;
    this.backend = backend;
    this.now = now;
    this.debounceMs = debounceMs;
    this.user = null;
    this.save = emptySave();
    this.status = 'local'; // local | syncing | synced | offline | error
    this.lastError = null;
    this.listeners = new Set();
    this.timer = 0;
    this.pushing = null;
    this.dirty = false;
    this.gen = 0; // identity generation: ignore results of stale async work after a switch
  }

  // ---------- storage helpers
  read(key) {
    try {
      const raw = this.storage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch { return null; }
  }
  write(key, value) {
    try { this.storage.setItem(key, JSON.stringify(value)); } catch { /* storage full / blocked: memory copy still works */ }
  }
  remove(key) { try { this.storage.removeItem(key); } catch { /* ignore */ } }
  get key() { return this.user ? userKey(this.user.uid) : null; }

  loadLocal(key) {
    const w = this.read(key);
    if (!w) return null;
    return { save: sanitize(w.save || w, this.ids), dirty: !!w.dirty };
  }
  persist() { if (this.key) this.write(this.key, { save: this.save, dirty: this.dirty }); }

  // ---------- identity
  // Called by the session whenever auth state is known. user === null => signed out:
  // nothing is loaded and nothing is persisted, so no one can read or write a save.
  async attach(user) {
    const gen = ++this.gen;
    clearTimeout(this.timer);
    this.lastError = null;
    if (!user) {
      this.user = null; this.save = emptySave(); this.dirty = false; this.status = 'local';
      this.emit();
      return;
    }
    this.user = { uid: user.uid, displayName: user.displayName, email: user.email, photoURL: user.photoURL };
    const cached = this.loadLocal(this.key);
    this.save = cached?.save || emptySave();
    this.dirty = !!cached?.dirty;
    this.status = this.backend ? 'syncing' : 'local';
    this.emit();
    if (!this.backend) return;
    try {
      const cloud = await this.backend.load(this.user.uid);
      if (gen !== this.gen) return;
      const cloudSave = cloud ? sanitize(cloud, this.ids) : null;
      if (cloudSave) { this.save = merge(this.save, cloudSave, this.ids); this.dirty = true; }
      // One-time import of pre-account progress (old v1 key / old guest save): only for the first
      // account that ever signs in on this browser, only when that account has no cloud progress
      // and no local cache, and never over existing data.
      let legacy = null;
      if (!this.read(CLAIM_KEY) && !cached && !(cloudSave && hasProgress(cloudSave))) {
        const g = this.loadLocal(GUEST_KEY)?.save || migrateLegacy(this.read(LEGACY_KEY), this.ids);
        if (g && hasProgress(g)) { legacy = g; this.save = merge(this.save, g, this.ids); this.dirty = true; }
      }
      this.persist();
      this.emit();
      await this.flush();
      if (gen !== this.gen) return;
      if (this.status === 'synced') {
        this.write(CLAIM_KEY, { uid: this.user.uid, at: this.now() });
        if (legacy) { this.write(BACKUP_KEY, { save: legacy, at: this.now(), to: this.user.uid }); this.remove(GUEST_KEY); this.remove(LEGACY_KEY); }
      }
    } catch (e) {
      if (gen !== this.gen) return;
      this.fail(e);
    }
  }

  fail(e) {
    this.lastError = e;
    const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
    this.status = offline || e?.code === 'unavailable' || e?.code === 'network' ? 'offline' : 'error';
    this.emit();
  }

  // ---------- reads (all derived)
  isUnlocked(id) { return isUnlocked(this.save, id, this.ids); }
  get completed() { return completedCount(this.save, this.ids); }
  get total() { return this.ids.length; }
  get frontier() { return frontier(this.save, this.ids); }
  get finished() { return allDone(this.save, this.ids); }
  get hasProgress() { return hasProgress(this.save); }
  level(id) { return this.save.levels[id] || null; }

  // ---------- writes
  mutate(next) {
    this.save = next;
    this.dirty = true;
    this.persist();
    this.emit();
  }
  start(id) {
    if (!this.user || !this.isUnlocked(id)) return false;
    this.mutate(recordStart(this.save, id, this.ids, this.now()));
    this.schedule(false);
    return true;
  }
  complete(id, stats) {
    if (!this.user) return { ok: false, reason: 'signed-out' };
    const r = recordCompletion(this.save, id, stats, this.ids, this.now());
    if (!r.ok) return r;
    this.mutate(r.save);
    this.schedule(true); // save immediately after completing a level
    return r;
  }
  schedule(immediate) {
    if (!this.backend || !this.user) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => { this.flush().catch(() => {}); }, immediate ? 0 : this.debounceMs);
  }

  // Push (merge-on-write) to the cloud. Safe to call any time; coalesces concurrent calls.
  async flush() {
    if (!this.backend || !this.user) return;
    if (this.pushing) { await this.pushing.catch(() => {}); if (!this.dirty) return; }
    const gen = this.gen;
    const uid = this.user.uid;
    this.status = 'syncing'; this.emit();
    const snapshot = this.save;
    this.pushing = (async () => {
      try {
        const merged = await this.backend.merge(uid, snapshot, this.user);
        if (gen !== this.gen) return;
        this.save = merge(this.save, sanitize(merged, this.ids), this.ids);
        this.dirty = false;
        this.status = 'synced';
        this.lastError = null;
        this.persist();
      } catch (e) {
        if (gen === this.gen) this.fail(e);
      } finally { this.pushing = null; this.emit(); }
    })();
    await this.pushing;
  }

  // dev/testing: clear this identity's local copy (cloud untouched)
  resetLocal() {
    if (this.key) this.remove(this.key);
    this.save = emptySave(); this.dirty = false; this.emit();
  }

  subscribe(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit() { this.version = (this.version || 0) + 1; this.listeners.forEach((f) => f()); }
}
