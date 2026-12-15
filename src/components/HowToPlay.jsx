import React from 'react';

export default function HowToPlay({ onBack }) {
  return (
    <div className="screen">
      <h2 className="title">How to Play</h2>
      <div className="howto">
        <section>
          <h3>The loop</h3>
          <p>You have <b>30 seconds</b> per timeline. When time runs out - or you press <kbd>T</kbd> - everything you did is recorded into an <b>echo</b>. The echo replays your exact movements and button presses, every timeline, while you play again from the start.</p>
        </section>
        <section>
          <h3>Controls</h3>
          <ul>
            <li><kbd>W A S D</kbd> / arrows - move</li>
            <li><kbd>Space</kbd> / <kbd>E</kbd> - press buttons</li>
            <li><kbd>T</kbd> - end timeline now and leave an echo</li>
            <li><kbd>R</kbd> - restart this timeline (echoes are kept)</li>
            <li><kbd>Z</kbd> - undo the newest echo</li>
            <li><kbd>Esc</kbd> - pause &nbsp; <kbd>M</kbd> - mute</li>
          </ul>
        </section>
        <section>
          <h3>The facility</h3>
          <ul>
            <li><b className="c-cyan">Plates</b> are held while someone stands on them. An echo that finishes on a plate holds it forever.</li>
            <li><b className="c-pink">Buttons</b> stay active for a short time after being pressed.</li>
            <li><b className="c-ghost">Purple plates</b> respond only to echoes.</li>
            <li><b className="c-purple">Doors</b> follow their linked switches. Locked passages latch open.</li>
            <li><b className="c-red">Lasers</b> and the <b>void</b> destroy you - echoes are immune. Ferries carry you over the void.</li>
          </ul>
        </section>
        <section>
          <h3>Deeper in</h3>
          <ul>
            <li><kbd>Q</kbd> / <kbd>Tab</kbd> - slip between <b className="c-cyan">Dimension A</b> and <b className="c-pink">Dimension B</b>. Things may exist in only one. Echoes remember their dimension.</li>
            <li><b className="c-ghost">Unstable echoes</b> flicker and jump. They always slip the same way at the same moment - watch where they land.</li>
            <li><b className="c-purple">Cycles</b> repeat forever. The small rings show where each door or beam is in its loop.</li>
            <li><b style={{ color: '#ffc24d' }}>Memory crystals</b> wake only for the echo they are numbered for. Two awake memories raise a temporary bridge.</li>
          </ul>
        </section>
      </div>
      <button className="btn" onClick={onBack}>Back</button>
    </div>
  );
}
