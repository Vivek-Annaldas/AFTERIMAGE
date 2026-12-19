import React from 'react';
import { registry } from '../progress/registry.js';

const STATUS = { local: 'Saved on this device', syncing: 'Syncing...', synced: 'Saved to cloud', offline: 'Offline - will sync later', error: 'Sync problem - retrying' };

function Avatar({ user }) {
  if (user?.photoURL) return <img className="avatar" src={user.photoURL} alt="" referrerPolicy="no-referrer" />;
  const initial = (user?.displayName || user?.email || 'P').trim()[0].toUpperCase();
  return <span className="avatar init" aria-hidden>{initial}</span>;
}

// Main menu + player dashboard
export default function MainMenu({ session, onContinue, onLevels, onHow, onSettings }) {
  const store = session.store;
  const user = session.user;
  const total = store.total, done = store.completed;
  const target = registry.byId(store.frontier);
  const finished = store.finished;
  const name = user?.displayName || user?.email?.split('@')[0] || 'Player';
  const pct = total ? Math.round((done / total) * 100) : 0;
  const returning = store.hasProgress;
  return (
    <div className="screen menu">
      <div className="logo" aria-label="AFTERIMAGE">
        <span className="ghost g3" aria-hidden>AFTERIMAGE</span>
        <span className="ghost g2" aria-hidden>AFTERIMAGE</span>
        <span className="ghost g1" aria-hidden>AFTERIMAGE</span>
        <h1>AFTERIMAGE</h1>
      </div>
      <p className="subtitle">Your past is your greatest ally.</p>

      <div className="dash">
        <div className="dash-who">
          <Avatar user={user} />
          <div>
            <b>{returning ? 'Welcome back' : 'Welcome'}, {name}!</b>
            <small>{user?.email} &middot; <span className={`sync ${store.status}`}>{STATUS[store.status]}</span></small>
          </div>
        </div>
        <div className="dash-journey">
          <small>YOUR JOURNEY</small>
          <b>{done} / {total} Levels Completed</b>
          <small>{pct}% complete</small>
          <div className="progress-bar"><i style={{ width: `${pct}%` }} /></div>
        </div>
        {finished ? (
          <div className="dash-done">
            <b>You have completed the current AFTERIMAGE story arc.</b>
            <small>THE SIGNAL IS STILL TRANSMITTING... <em>NEW LEVELS ARE COMING.</em></small>
          </div>
        ) : (
          <div className="dash-next">
            <small>CURRENT PROGRESS</small>
            <b>Level {target.id} &ndash; {target.name.toUpperCase()}</b>
          </div>
        )}
      </div>

      <nav className="menu-buttons">
        {!finished && <button className="btn primary" onClick={onContinue}>{returning ? 'Continue Game' : 'Play'}</button>}
        <button className={`btn ${finished ? 'primary' : ''}`} onClick={onLevels}>{finished ? 'Replay a Level' : 'Select Level'}</button>
        <button className="btn" onClick={onHow}>How to Play</button>
        <button className="btn" onClick={onSettings}>Settings</button>
        <button className="btn ghosty" onClick={() => session.signOut()} disabled={session.busy}>Log out</button>
      </nav>
      <p className="foot">Every 30 seconds, a ghost of you is born.</p>
    </div>
  );
}
