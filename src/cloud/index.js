import { registry } from '../progress/registry.js';
import { Session } from './Session.js';
import { createApiProvider } from './api.js';

let session = null;
export async function getSession() {
  if (session) return session;
  const storage = typeof localStorage !== 'undefined' ? localStorage : { getItem: () => null, setItem() {}, removeItem() {} };
  // Same origin by default (the Express server serves the game). VITE_API_URL only for a separately hosted frontend.
  const provider = createApiProvider({ baseUrl: import.meta.env.VITE_API_URL || '' });
  session = new Session({ ids: registry.ids, storage, provider });
  session.start();
  if (typeof window !== 'undefined' && import.meta.env.VITE_E2E === '1') window.__session = session; // test builds only
  if (typeof window !== 'undefined') {
    window.addEventListener('online', () => session.store.flush().catch(() => {}));
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') session.store.flush().catch(() => {}); });
    window.addEventListener('pagehide', () => { session.store.flush().catch(() => {}); });
  }
  return session;
}
export function peekSession() { return session; }
