import React from 'react';
import { audio } from '../game/Audio.js';

export default function GameHUD({ hud, onPause, onRestart, onCommit, onUndo, onDim }) {
  const [muted, setMuted] = React.useState(audio.muted);
  if (!hud) return null;
  const pct = Math.max(0, Math.min(1, hud.timeLeft / 30));
  const low = hud.timeLeft < 5;
  return (
    <>
      <div className="hud">
        <div className="hud-left">
          <div className="hud-level"><small>LEVEL {hud.level}</small><b>{hud.name}</b></div>
          <div className="hud-ghosts" title="Echoes">
            <small>ECHOES</small>
            <div className="pips">
              {Array.from({ length: hud.maxGhosts }).map((_, i) => <span key={i} className={i < hud.ghosts ? 'on' : ''} />)}
            </div>
            <b>{hud.ghosts}</b>
          </div>
        </div>
        <div className={`hud-timer ${low ? 'low' : ''}`}>
          <small>TIMELINE {hud.timeline}</small>
          <b>{hud.timeLeft.toFixed(1)}</b>
          <div className="bar"><i style={{ width: `${pct * 100}%` }} /></div>
        </div>
        <div className="hud-right">
          {hud.dims && <button className={`icon dim-btn ${hud.dim}`} title="Switch dimension (Q)" onClick={onDim}>DIM {hud.dim}</button>}
          <button className="icon" title="Leave echo now (T)" onClick={onCommit}>ECHO</button>
          <button className="icon" title="Undo newest echo (Z)" onClick={onUndo} disabled={!hud.ghosts}>UNDO</button>
          <button className="icon" title="Restart timeline (R)" onClick={onRestart}>↺</button>
          <button className="icon" title="Mute (M)" onClick={() => { audio.init(); audio.toggleMute(); setMuted(audio.muted); }}>{muted ? '🔇' : '🔊'}</button>
          <button className="icon" title="Pause (Esc)" onClick={onPause}>❚❚</button>
        </div>
      </div>
      <div className="hint" key={hud.hint}>{hud.hint}</div>
    </>
  );
}
