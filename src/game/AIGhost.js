import { COLS, TILE } from './constants.js';

// The facility's AI. It watches the player's previous attempts and imitates them -
// but in a fixed, learnable way, described by level data:
//   ai: { source: 'latest' | 'first' | <slot number>,  // which echo it studies
//         mirror: 'x' | 'y' | 'xy' | null,               // how it reflects what it saw
//         delay:  ticks it waits before acting }
// Because it is a pure function of (echo recordings, tick) it is deterministic and
// can be exploited: leave a decoy echo and the AI will faithfully repeat the decoy.
export class AIGhost {
  constructor(cfg, rows) {
    this.cfg = { source: 'latest', mirror: 'x', delay: 0, ...cfg };
    this.rows = rows;
    this.id = 'ai';
    this.isGhost = true;
    this.isAI = true;
    this.slot = 0; // never answers to slot-bound objects (those are for numbered echoes)
    this.present = false;
    this.x = 0; this.y = 0; this.vx = 0; this.vy = 0; this.act = false; this.dim = 'A';
    this.ended = false;
    this.source = null;
  }
  pick(ghosts) {
    if (!ghosts.length) return null;
    const s = this.cfg.source;
    if (s === 'first') return ghosts[0];
    if (typeof s === 'number') return ghosts.find((g) => g.slot === s) || null;
    return ghosts[ghosts.length - 1];
  }
  // pose (and intended pose) at tick t, derived only from the studied echo
  poseAt(t) {
    const src = this.source;
    if (!src) return null;
    const f = src.recording.frame(Math.max(0, t - this.cfg.delay));
    const W = COLS * TILE, H = this.rows * TILE;
    const m = this.cfg.mirror || '';
    return {
      x: m.includes('x') ? W - f.x : f.x,
      y: m.includes('y') ? H - f.y : f.y,
      vx: m.includes('x') ? -f.vx : f.vx,
      vy: m.includes('y') ? -f.vy : f.vy,
      act: t >= this.cfg.delay && f.act,
      dim: f.dim,
      ended: f.ended,
    };
  }
  update(t, ghosts) {
    this.source = this.pick(ghosts);
    this.present = !!this.source;
    if (!this.present) return;
    const p = this.poseAt(t);
    Object.assign(this, p);
  }
}
