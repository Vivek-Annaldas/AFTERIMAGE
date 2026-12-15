import React from 'react';
import { IN } from '../game/constants.js';

const isTouch = typeof window !== 'undefined' && (window.matchMedia?.('(pointer: coarse)').matches || 'ontouchstart' in window);

export default function TouchControls({ onBits, onCommit, onDim, dims }) {
  const bits = React.useRef(0);
  if (!isTouch) return null;
  const bind = (b) => ({
    onPointerDown: (e) => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); bits.current |= b; onBits(bits.current); },
    onPointerUp: () => { bits.current &= ~b; onBits(bits.current); },
    onPointerCancel: () => { bits.current &= ~b; onBits(bits.current); },
  });
  return (
    <div className="touch">
      <div className="dpad">
        <button className="up" {...bind(IN.U)}>▲</button>
        <button className="left" {...bind(IN.L)}>◀</button>
        <button className="right" {...bind(IN.R)}>▶</button>
        <button className="down" {...bind(IN.D)}>▼</button>
      </div>
      <div className="touch-actions">
        {dims && <button className="dimk" onPointerDown={(e) => { e.preventDefault(); onDim(); }}>DIM</button>}
        <button className="echo" onPointerDown={(e) => { e.preventDefault(); onCommit(); }}>ECHO</button>
        <button className="act" {...bind(IN.ACT)}>USE</button>
      </div>
    </div>
  );
}
