// Client for the AFTERIMAGE backend (Express + MongoDB). The session lives in an httpOnly cookie that the
// browser keeps across refreshes; JavaScript never sees the token. All progress calls act on the
// authenticated user's own document - the server takes the identity from the cookie, never from the request.
const toUser = (u) => (u ? { uid: u.id, displayName: u.name, email: u.email, photoURL: null } : null);

export function createApiProvider({ baseUrl = '', fetchImpl = null } = {}) {
  const doFetch = (...a) => (fetchImpl || fetch)(...a);
  let cb = () => {};
  let onErr = () => {};

  async function call(method, path, body) {
    let res;
    try {
      res = await doFetch(`${baseUrl}/api${path}`, {
        method, credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'afterimage' },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch {
      throw Object.assign(new Error('Cannot reach the server.'), { code: 'unavailable' });
    }
    let data = null;
    try { data = await res.json(); } catch { /* non-JSON body */ }
    if (!res.ok) {
      const e = data?.error;
      if (res.status >= 502 && res.status <= 504 && !e) throw Object.assign(new Error('Cannot reach the server.'), { code: 'unavailable', status: res.status });
      throw Object.assign(new Error(e?.message || 'Request failed.'), { code: e?.code || `http-${res.status}`, status: res.status });
    }
    return data;
  }

  const auth = {
    kind: 'api',
    // reports the signed-in user (or null) once the server has been asked; onError when the server is unreachable
    onChange(fn, onError) {
      cb = fn; onErr = onError || (() => {});
      let live = true;
      call('GET', '/auth/me').then((d) => live && cb(toUser(d.user)), (e) => {
        if (!live) return;
        if (e.status === 401) cb(null); else onErr(e);
      });
      return () => { live = false; cb = () => {}; };
    },
    async signUp(email, password, name) { const d = await call('POST', '/auth/register', { email, password, name }); const u = toUser(d.user); cb(u); return u; },
    async signIn(email, password) { const d = await call('POST', '/auth/login', { email, password }); const u = toUser(d.user); cb(u); return u; },
    reset: (email) => call('POST', '/auth/forgot', { email }),
    resetWithToken: (token, password) => call('POST', '/auth/reset', { token, password }),
    signOut: () => call('POST', '/auth/logout'),
  };

  const backend = {
    kind: 'api',
    async load() {
      try { return (await call('GET', '/progress')).save; }
      catch (e) { if (e.status === 401) cb(null); throw e; }
    },
    async merge(_uid, save) {
      try { return (await call('POST', '/progress/merge', { save })).save; }
      catch (e) { if (e.status === 401) cb(null); throw e; } // session expired: back to the login screen
    },
  };
  return { auth, backend };
}
