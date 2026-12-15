import React from 'react';

export default function GameOver({ onRestartTimeline, onUndo, onRestartLevel, onMenu }) {
  return (
    <div className="overlay">
      <div className="panel danger">
        <h2>Timeline Collapsed</h2>
        <p>You are out of echoes and the exit is still sealed.</p>
        <button className="btn primary" onClick={onRestartTimeline}>Restart Timeline</button>
        <button className="btn" onClick={onUndo}>Undo Last Echo</button>
        <button className="btn" onClick={onRestartLevel}>Restart Level</button>
        <button className="btn" onClick={onMenu}>Main Menu</button>
      </div>
    </div>
  );
}
