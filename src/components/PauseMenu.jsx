import React from 'react';

export default function PauseMenu({ onResume, onRestartTimeline, onRestartLevel, onMenu }) {
  return (
    <div className="overlay">
      <div className="panel">
        <h2>Paused</h2>
        <button className="btn primary" onClick={onResume}>Resume</button>
        <button className="btn" onClick={onRestartTimeline}>Restart Timeline</button>
        <button className="btn" onClick={onRestartLevel}>Restart Level</button>
        <button className="btn" onClick={onMenu}>Main Menu</button>
      </div>
    </div>
  );
}
