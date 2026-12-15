import React from 'react';
import { COLS, ROWS } from '../game/constants.js';

// A small live diagram of the real level data (walls, void, doors, plates, exit) -
// every thumbnail is generated from the level itself, so each one is unique.
export default function LevelThumb({ level, state }) {
  const map = level.map;
  const rects = [];
  for (let y = 0; y < ROWS; y++) {
    let x = 0;
    while (x < COLS) {
      const ch = map[y][x];
      if (ch === '#') { x++; continue; }
      let e = x;
      while (e < COLS && map[y][e] === ch) e++;
      rects.push(<rect key={`${y}-${x}`} x={x} y={y} width={e - x} height={1} fill={ch === 'v' ? '#05030c' : '#17265e'} />);
      x = e;
    }
  }
  const dot = (k, x, y, c, w = 1, h = 1, r = 0.15) => <rect key={k} x={x + 0.1} y={y + 0.1} width={w - 0.2} height={h - 0.2} rx={r} fill={c} />;
  const o = [];
  (level.plates || []).forEach((p) => o.push(dot(`p${p.id}`, p.x, p.y, p.aiOnly ? '#ff5a6e' : p.dim === 'B' ? '#ff5ccf' : p.dim === 'C' ? '#7dffb5' : '#39f0ff', p.w || 1, p.h || 1)));
  (level.doors || []).forEach((d) => o.push(dot(`d${d.id}`, d.x, d.y, '#b44cff', d.w, d.h, 0)));
  (level.lasers || []).forEach((l) => o.push(dot(`l${l.id}`, l.x, l.y, '#ff2a55', l.w, l.h, 0)));
  (level.crystals || []).forEach((c) => o.push(<circle key={`c${c.id}`} cx={c.x + 0.5} cy={c.y + 0.5} r={0.5} fill="#ffc24d" />));
  (level.nodes || []).forEach((n) => o.push(<circle key={`n${n.id}`} cx={n.x + 0.5} cy={n.y + 0.5} r={0.5} fill="#ffc24d" />));
  const ex = level.exit;
  const sx = level.start;
  return (
    <svg className={`thumb ${state}`} viewBox={`0 0 ${COLS} ${ROWS}`} preserveAspectRatio="xMidYMid meet" aria-hidden>
      <rect width={COLS} height={ROWS} fill="#050816" />
      {rects}
      {o}
      {ex && dot('exit', ex.x, ex.y, '#7dffb5', ex.w || 1, ex.h || 1, 0.3)}
      {sx && <circle cx={sx[0] + 0.5} cy={sx[1] + 0.5} r={0.45} fill="#ffffff" />}
    </svg>
  );
}
