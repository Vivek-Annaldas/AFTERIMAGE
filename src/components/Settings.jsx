import React, { useEffect, useState } from 'react';
import { audio } from '../game/Audio.js';

export default function Settings({ onBack, session }) {
  const [s, setS] = useState({ ...audio.settings });
  useEffect(() => audio.subscribe((n) => setS({ ...n })), []);
  const set = (k, v) => { audio.set(k, v); if (k === 'music') { v ? audio.startMusic() : null; } };
  return (
    <div className="screen">
      <h2 className="title">Settings</h2>
      <div className="settings">
        <label className="row"><span>Master volume</span>
          <input type="range" min="0" max="1" step="0.05" value={s.volume} onChange={(e) => set('volume', +e.target.value)} />
        </label>
        <label className="row"><span>Sound effects</span>
          <input type="checkbox" checked={s.sfx} onChange={(e) => set('sfx', e.target.checked)} />
        </label>
        <label className="row"><span>Background music</span>
          <input type="checkbox" checked={s.music} onChange={(e) => { audio.init(); set('music', e.target.checked); if (e.target.checked) audio.startMusic(); }} />
        </label>
        <label className="row"><span>Screen shake</span>
          <input type="checkbox" checked={s.shake} onChange={(e) => set('shake', e.target.checked)} />
        </label>
        <div className="row"><span>Account<small className="auth-fine"> {session.user?.email}</small></span></div>
        <div className="row"><span>Progress<small className="auth-fine"> stored in your account ({session.store.status === 'synced' ? 'synced' : session.store.status})</small></span>
          <button className="btn small" onClick={() => session.store.flush()}>Sync now</button>
        </div>
        <div className="row"><span>Signed in</span>
          <button className="btn small" disabled={session.busy} onClick={() => session.signOut()}>Log out</button>
        </div>
      </div>
      <button className="btn" onClick={onBack}>Back</button>
    </div>
  );
}
