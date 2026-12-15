import React from 'react';

export default function LevelComplete({ result, last, onNext, onReplay, onMenu }) {
  return (
    <div className="overlay win">
      <div className="rings" aria-hidden><i /><i /><i /></div>
      <div className="panel">
        <small className="kicker">LOOP CLOSED</small>
        <h2>{last ? 'Escaped' : 'Level Complete'}</h2>
        <div className="stars">
          {[1, 2, 3].map((i) => <b key={i} className={result.stars >= i ? 'on' : ''} style={{ animationDelay: `${0.3 + i * 0.25}s` }}>★</b>)}
        </div>
        <div className="stats">
          <div><small>TIME</small><b>{result.seconds.toFixed(1)}s</b></div>
          <div><small>TIMELINES</small><b>{result.timelines}</b><em>par {result.par}</em></div>
        </div>
        {result.record && <p className="record">New best!</p>}
        {last && <p>You solved every loop. Your past selves are proud.</p>}
        {!last && <button className="btn primary" onClick={onNext}>Next Level</button>}
        <button className={`btn ${last ? 'primary' : ''}`} onClick={onReplay}>Replay</button>
        <button className="btn" onClick={onMenu}>Main Menu</button>
      </div>
    </div>
  );
}
