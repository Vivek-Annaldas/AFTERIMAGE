import { ProgressStore } from './ProgressStore.js';

export function friendlyAuthError(e) {
  const code = e?.code || '';
  if (code === 'unavailable') return 'Cannot reach the AFTERIMAGE server. Check your connection and try again.';
  const own = {
    'invalid-credentials': 'Wrong email or password.',
    'invalid-email': 'That email address does not look right.',
    'invalid-name': e?.message,
    'email-in-use': 'An account with that email already exists. Try logging in.',
    'weak-password': e?.message || 'Password must be at least 8 characters.',
    'too-many-requests': 'Too many attempts. Wait a few minutes and try again.',
    'invalid-reset': 'This reset link is invalid or has expired. Ask for a new one.',
    'csrf': 'Request blocked. Reload the page and try again.',
    'server-error': 'Server error. Please try again in a moment.',
  };
  return own[code] || e?.message || 'Something went wrong. Please try again.';
}

// Glue between the auth provider, the ProgressStore and the UI.
export class Session {
  constructor({ ids, storage, provider = null, store }) {
    this.ids = ids;
    this.storage = storage;
    this.provider = provider; // { auth, backend } from createApiProvider
    this.store = store || new ProgressStore({ ids, storage, backend: provider?.backend || null });
    this.phase = 'loading'; // loading | serverdown | auth | ready
    this.user = null;
    this.busy = false;
    this.error = null;
    this.notice = null;
    this.listeners = new Set();
    this.version = 0;
    this.hadUser = false;
    this.store.subscribe(() => this.emit());
  }
  start() {
    this.unsub = this.provider.auth.onChange((u) => this.resolve(u), (e) => { this.phase = 'serverdown'; this.error = friendlyAuthError(e); this.emit(); });
  }
  stop() { this.unsub?.(); }
  // "Retry" on the server-connection error screen
  retry() { this.stop(); this.phase = 'loading'; this.error = null; this.emit(); this.start(); }

  async resolve(user) {
    if (user) {
      this.hadUser = true; this.user = user; this.error = null;
      this.phase = 'loading'; this.emit();
      await this.store.attach(user);
      if (this.user !== user) return; // signed out while loading
      this.phase = 'ready';
    } else {
      if (this.hadUser && this.user) this.notice = 'Your session expired. Log in again - your progress is safe.';
      this.hadUser = false; this.user = null;
      await this.store.attach(null);
      this.phase = 'auth';
    }
    this.emit();
  }
  async run(fn) {
    this.busy = true; this.error = null; this.notice = null; this.emit();
    try { return await fn(); }
    catch (e) { this.error = friendlyAuthError(e); return null; }
    finally { this.busy = false; this.emit(); }
  }
  requireProvider() { return this.provider.auth; }

  signUp(email, pw, name) { return this.run(async () => { await this.requireProvider().signUp(email.trim(), pw, name?.trim()); return true; }); }
  resetWithToken(token, pw) { return this.run(async () => { await this.requireProvider().resetWithToken(token, pw); this.notice = 'Password changed. Log in with your new password.'; return true; }); }
  signIn(email, pw) { return this.run(async () => { await this.requireProvider().signIn(email.trim(), pw); return true; }); }
  reset(email) {
    return this.run(async () => { await this.requireProvider().reset(email.trim()); this.notice = 'If that email has an account, a reset link is on its way.'; return true; });
  }
  async signOut() {
    this.busy = true; this.emit();
    try { await this.store.flush(); } catch { /* progress is cached locally and re-synced at next login */ }
    this.user = null; this.hadUser = false; // intentional: no 'expired' notice
    try { await this.provider.auth.signOut(); } catch { /* server unreachable: local state is cleared anyway */ }
    this.busy = false;
    await this.resolve(null);
  }
  subscribe(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit() { this.version++; this.listeners.forEach((f) => f()); }
}
