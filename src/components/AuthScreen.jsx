import React, { useState } from 'react';

function Logo() {
  return (
    <div className="logo small" aria-label="AFTERIMAGE">
      <span className="ghost g3" aria-hidden>AFTERIMAGE</span>
      <span className="ghost g2" aria-hidden>AFTERIMAGE</span>
      <span className="ghost g1" aria-hidden>AFTERIMAGE</span>
      <h1>AFTERIMAGE</h1>
    </div>
  );
}

function readResetToken() {
  try { const m = /(?:^|[#&])reset=([0-9a-f]{64})/.exec(window.location.hash); return m ? m[1] : null; } catch { return null; }
}

export default function AuthScreen({ session }) {
  const token = readResetToken();
  const [mode, setMode] = useState(token ? 'newpass' : 'login'); // login | signup | reset | newpass
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [name, setName] = useState('');
  const [show, setShow] = useState(false);
  const [local, setLocal] = useState(null);
  const busy = session.busy;
  const err = local || session.error;

  if (session.phase === 'serverdown') {
    return (
      <div className="screen auth">
        <div className="auth-glow" aria-hidden />
        <Logo />
        <div className="auth-card">
          <div className="auth-msg err" role="alert">
            <b>Server connection error.</b> {session.error || 'Cannot reach the AFTERIMAGE server.'}
          </div>
          <small className="auth-fine">Your progress is safe. The game needs its server to log you in.</small>
          <button className="btn primary" onClick={() => session.retry()}>Retry</button>
        </div>
      </div>
    );
  }

  const submit = async (e) => {
    e.preventDefault();
    setLocal(null);
    if ((mode === 'signup' || mode === 'newpass') && pw !== pw2) { setLocal('Passwords do not match.'); return; }
    if (mode === 'login') await session.signIn(email, pw);
    else if (mode === 'signup') await session.signUp(email, pw, name);
    else if (mode === 'reset') await session.reset(email);
    else if (await session.resetWithToken(token, pw)) { window.location.hash = ''; setPw(''); setPw2(''); setMode('login'); }
  };
  const go = (m) => { session.error = null; session.notice = null; setLocal(null); setPw(''); setPw2(''); setMode(m); };

  const title = { login: 'Log in', signup: 'Create account', reset: 'Reset password', newpass: 'Choose a new password' }[mode];
  const pwType = show ? 'text' : 'password';
  const needsPw = mode !== 'reset';
  const needsConfirm = mode === 'signup' || mode === 'newpass';
  return (
    <div className="screen auth">
      <div className="auth-glow" aria-hidden />
      <Logo />
      <p className="subtitle">Your past is your greatest ally.</p>
      <div className="auth-card">
        {session.notice && <div className="auth-msg ok" role="status">{session.notice}</div>}
        {err && <div className="auth-msg err" role="alert">{err}</div>}
        <form className="auth-stack" onSubmit={submit}>
          <h3>{title}</h3>
          {mode === 'signup' && (
            <label>Full name<input required value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" maxLength={60} /></label>
          )}
          {mode !== 'newpass' && (
            <label>Email address<input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" /></label>
          )}
          {needsPw && (
            <label>{mode === 'newpass' ? 'New password' : 'Password'}<input type={pwType} required minLength={mode === 'login' ? 1 : 8} value={pw} onChange={(e) => setPw(e.target.value)} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} /></label>
          )}
          {needsConfirm && (
            <label>Confirm password<input type={pwType} required minLength={8} value={pw2} onChange={(e) => setPw2(e.target.value)} autoComplete="new-password" /></label>
          )}
          {needsPw && (
            <label className="row"><span>Show password</span><input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} /></label>
          )}
          {needsConfirm && <small className="auth-fine">At least 8 characters.</small>}
          <button className="btn primary" type="submit" disabled={busy}>
            {busy ? 'Please wait...' : { login: 'Login', signup: 'Register', reset: 'Send reset link', newpass: 'Save new password' }[mode]}
          </button>
          {mode === 'login' && <button type="button" className="link" onClick={() => go('reset')}>Forgot password?</button>}
          {mode === 'login' && <button type="button" className="link" onClick={() => go('signup')}>Create new account</button>}
          {mode === 'signup' && <button type="button" className="link" onClick={() => go('login')}>Already have an account? Login</button>}
          {(mode === 'reset' || mode === 'newpass') && <button type="button" className="link" onClick={() => go('login')}>Back to login</button>}
        </form>
        <small className="auth-fine">Log in to play. Your progress is saved to your account.</small>
      </div>
    </div>
  );
}
