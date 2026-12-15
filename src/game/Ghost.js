import { GHOST_SPEED, TICKS_PER_SEC } from './constants.js';

// A ghost is the simulation-side actor that replays a Recording by tick.
// Optionally it is *corrupted*: a deterministic glitch described by level data
//   { slot, at, dx, dy, mute }
// At tick `at` the echo's replay jumps by (dx,dy) pixels (and optionally stops
// pressing things). The glitch is a pure function of (recording, tick), so it is
// repeatable, testable and always starts at the same moment.
let NEXT_ID = 1;
export class Ghost {
  constructor(recording, startX, startY, slot = 0, corrupt = null, freeze = null) {
    this.freeze = freeze; // { from, to }: the echo is frozen in place for that window, then resumes
    this.frozen = false;
    this.id = NEXT_ID++;
    this.recording = recording;
    this.slot = slot; // 1-based creation order
    this.corrupt = corrupt;
    this.isGhost = true;
    this.x = startX;
    this.y = startY;
    this.vx = 0;
    this.vy = 0;
    this.act = false;
    this.dim = 'A';
    this.ended = false;
    this.glitching = false; // true once the corruption has kicked in
  }
  // seconds until the glitch fires (negative once it has), or null if reliable
  glitchIn(tick) {
    return this.corrupt ? (this.corrupt.at - tick) / TICKS_PER_SEC : null;
  }
  // Independent of the live player: depends only on the tick.
  // ticks of freeze remaining (0 when not frozen)
  frozenLeft(tick) {
    const z = this.freeze;
    return z && tick >= z.from && tick < z.to ? z.to - tick : 0;
  }
  // recording time seen by this echo: stalls during the freeze, then continues
  replayTick(tick) {
    const z = this.freeze;
    if (!z || tick < z.from) return tick;
    return tick < z.to ? z.from : tick - (z.to - z.from);
  }
  update(tick) {
    this.frozen = this.frozenLeft(tick) > 0;
    const f = this.recording.frame(this.replayTick(tick));
    this.x = f.x;
    this.y = f.y;
    this.vx = f.vx;
    this.vy = f.vy;
    this.act = f.act;
    this.dim = f.dim;
    this.ended = f.ended;
    this.glitching = false;
    const c = this.corrupt;
    if (c && tick >= c.at) {
      this.glitching = true;
      this.x += c.dx;
      this.y += c.dy;
      if (c.mute) this.act = false;
    }
  }
}
export { GHOST_SPEED };
