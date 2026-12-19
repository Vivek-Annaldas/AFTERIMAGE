import {
  TILE, COLS, ROWS, TIMELINE_TICKS, MIN_COMMIT_TICKS, PLAYER_HALF, EXIT_HOLD_TICKS, IN,
} from './constants.js';
import { Player } from './Player.js';
import { Ghost } from './Ghost.js';
import { TimelineRecorder } from './TimelineRecorder.js';
import { PuzzleManager } from './PuzzleManager.js';
import { AIGhost } from './AIGhost.js';

// Deterministic, engine-independent game state. Phaser only renders it.
export class Simulation {
  constructor(level) {
    this.level = level;
    this.map = level.map;
    this.mapB = level.mapB || level.map; // dimension B may have its own layout
    this.mapC = level.mapC || level.map; // optional third reality
    this.realities = level.realities || ['A', 'B'];
    this.ai = level.ai ? new AIGhost(level.ai, ROWS) : null;
    // sweeping floor collapse: { x,y,w,h, from, step?, to?, dir?, stable? }. A column turns to void at
    // from + step * (distance from the start edge). `to` restores it. `stable` = trigger ids that hold it up.
    this.collapse = (level.collapse || []).map((c) => ({ step: 0, dir: 1, to: Infinity, stable: [], ...c }));
    this.zones = (level.zones || []).map((z) => ({ ...z, rect: { x: z.x * TILE, y: z.y * TILE, w: z.w * TILE, h: z.h * TILE } }));
    this.dims = !!level.dims;
    this.startX = (level.start[0] + 0.5) * TILE;
    this.startY = (level.start[1] + 0.5) * TILE;
    this.puzzle = new PuzzleManager(level);
    this.player = new Player(this.startX, this.startY);
    this.recorder = new TimelineRecorder();
    this.events = [];
    this.restartLevel();
  }

  // ---- lifecycle ---------------------------------------------------------
  restartLevel() {
    this.ghosts = [];
    this.totalTicks = 0;
    this.timelines = 0;
    this.deaths = 0;
    this.beginTimeline();
  }

  beginTimeline() {
    this.tick = 0;
    this.burn = 0; // ticks of recording window lost to unstable zones
    this.status = 'playing';
    this.reason = null;
    this.exitHold = 0;
    this.timelines++;
    this.recorder.reset();
    this.player.spawn(this.startX, this.startY);
    this.puzzle.reset();
    this.ghosts.forEach((g) => g.update(0));
    this.ai?.update(0, this.ghosts);
    this.events.push({ type: 'timeline-start', ghosts: this.ghosts.length });
  }

  // discard the in-progress recording; ghosts are untouched
  restartTimeline() {
    if (this.status === 'won') return;
    this.timelines--; // a restart does not count as a new timeline
    this.beginTimeline();
  }

  // leave an echo right now (T key)
  commit() {
    if (this.status !== 'playing') return false;
    if (this.tick < MIN_COMMIT_TICKS) {
      this.events.push({ type: 'denied', why: 'short' });
      return false;
    }
    if (this.ghosts.length >= this.level.maxGhosts) {
      this.events.push({ type: 'denied', why: 'full' });
      return false;
    }
    this.finishTimeline();
    return true;
  }

  finishTimeline() {
    const rec = this.recorder.finish();
    const slot = this.ghosts.length + 1;
    const corrupt = (this.level.corrupt || []).find((c) => c.slot === slot) || null;
    // frozen windows: explicit freezes for this slot plus level-wide / per-slot signal jams
    const freeze = [
      ...(this.level.freeze || []).filter((c) => c.slot === slot),
      ...(this.level.jam || []).filter((c) => !c.slot || c.slot === slot).map((c) => ({ ...c, kind: 'jam' })),
    ];
    const g = new Ghost(rec, this.startX, this.startY, slot, corrupt, freeze);
    this.ghosts.push(g);
    this.events.push({ type: 'ghost-created', ghost: g, x: this.player.x, y: this.player.y });
    this.beginTimeline();
  }

  // remove the newest echo and replay the timeline it came from
  undoGhost() {
    if (!this.ghosts.length || this.status === 'won') return false;
    this.ghosts.pop();
    this.timelines -= 2; // drop the abandoned timeline and the one that made the echo
    this.beginTimeline();
    this.events.push({ type: 'ghost-removed' });
    return true;
  }

  // ---- collision -----------------------------------------------------------
  mapFor(dim) {
    return dim === 'B' ? this.mapB : dim === 'C' ? this.mapC : this.map;
  }
  solidAt(tx, ty, dim = 'A') {
    if (tx < 0 || ty < 0 || tx >= COLS || ty >= ROWS) return true;
    return this.mapFor(dim)[ty][tx] === '#';
  }
  tileAt(px, py, dim = 'A') {
    const tx = Math.floor(px / TILE);
    const ty = Math.floor(py / TILE);
    if (tx < 0 || ty < 0 || tx >= COLS || ty >= ROWS) return '#';
    const ch = this.mapFor(dim)[ty][tx];
    if (ch === '.' && this.collapsedAt(tx, ty, this.tick)) return 'v';
    return ch;
  }
  // tick at which tile column tx of collapse region c gives way (before the stable override)
  collapseTick(c, tx) {
    const d = c.dir < 0 ? c.x + c.w - 1 - tx : tx - c.x;
    return c.from + c.step * d;
  }
  collapsedAt(tx, ty, t) {
    for (const c of this.collapse) {
      if (tx < c.x || tx >= c.x + c.w || ty < c.y || ty >= c.y + c.h) continue;
      if (t < this.collapseTick(c, tx) || t >= c.to) continue;
      if (c.stable.length && c.stable.every((id) => this.puzzle.triggers[id])) continue;
      return true;
    }
    return false;
  }
  // ticks until tile (tx,ty) collapses (<=0 once gone, Infinity if it never does)
  collapseIn(tx, ty, t) {
    let best = Infinity;
    for (const c of this.collapse) {
      if (tx < c.x || tx >= c.x + c.w || ty < c.y || ty >= c.y + c.h) continue;
      if (t >= c.to) continue;
      if (c.stable.length && c.stable.every((id) => this.puzzle.triggers[id])) continue;
      best = Math.min(best, this.collapseTick(c, tx) - t);
    }
    return best;
  }
  // would a player-sized box centred at (cx,cy) be blocked in dimension `dim`?
  blockedFor(cx, cy, dim) {
    const h = PLAYER_HALF;
    const x0 = Math.floor((cx - h) / TILE), x1 = Math.floor((cx + h - 0.01) / TILE);
    const y0 = Math.floor((cy - h) / TILE), y1 = Math.floor((cy + h - 0.01) / TILE);
    for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) if (this.solidAt(i, j, dim)) return true;
    return this.puzzle.doorBlocks(cx, cy, dim);
  }
  blocked = (cx, cy) => this.blockedFor(cx, cy, this.player.dim);

  // Dimension switch (edge triggered). Refused if it would put you inside a solid.
  trySwitchDimension() {
    const p = this.player;
    const r = this.realities;
    const target = r[(r.indexOf(p.dim) + 1) % r.length];
    if (this.blockedFor(p.x, p.y, target)) {
      this.events.push({ type: 'denied', why: 'dim' });
      return false;
    }
    p.dim = target;
    this.events.push({ type: 'dim-switch', dim: target, x: p.x, y: p.y });
    return true;
  }

  // ---- one fixed 60 Hz tick --------------------------------------------------
  step(input) {
    if (this.status !== 'playing') return;
    const t = this.tick;
    const p = this.player;

    this.ghosts.forEach((g) => g.update(t));
    this.ai?.update(t, this.ghosts);
    for (const c of this.collapse) if (t === c.from) this.events.push({ type: 'collapse-start', id: c.id });
    if (this.dims) {
      const want = (input & IN.DIM) !== 0;
      if (want && !p.dimHeld) this.trySwitchDimension();
      p.dimHeld = want;
    }
    this.puzzle.advancePlatforms(t, p);
    this.puzzle.advanceMovers(p);
    p.update(input, this.blocked);
    this.recorder.record(p.x, p.y, p.vx, p.vy, p.act, p.dim);

    const actors = [p, ...this.ghosts];
    if (this.ai?.present) actors.push(this.ai);
    // unstable timeline zones shorten the recording window while the player stands in them
    for (const z of this.zones) {
      if (p.x >= z.rect.x && p.x <= z.rect.x + z.rect.w && p.y >= z.rect.y && p.y <= z.rect.y + z.rect.h && (!z.dim || z.dim.includes(p.dim))) this.burn += z.drain;
    }
    const ev = this.puzzle.update(t, actors, p);
    for (const e of ev) this.events.push(e);

    // hazards: only the live player can die (echoes simply replay)
    if (this.tileAt(p.x, p.y, p.dim) === 'v' && !this.puzzle.onPlatform(p.x, p.y, p.dim)) return this.die('fell');
    if (this.puzzle.playerHitsLaser(p.x, p.y, p.dim)) return this.die('laser');

    // exit
    if (this.puzzle.inExit(p.x, p.y, p.dim)) this.exitHold++;
    else this.exitHold = 0;

    this.tick++;
    this.totalTicks++;
    if (this.exitHold >= EXIT_HOLD_TICKS) {
      this.status = 'won';
      this.events.push({ type: 'win', x: p.x, y: p.y });
      return;
    }
    if (this.tick + this.burn >= TIMELINE_TICKS) this.timeUp();
  }

  timeUp() {
    if (this.ghosts.length >= this.level.maxGhosts) {
      this.status = 'failed';
      this.reason = 'out-of-timelines';
      this.events.push({ type: 'failed' });
      return;
    }
    this.events.push({ type: 'timeline-end' });
    this.finishTimeline();
  }

  die(reason) {
    this.status = 'dead';
    this.reason = reason;
    this.deaths++;
    this.events.push({ type: 'death', reason, x: this.player.x, y: this.player.y });
  }

  drain() {
    const e = this.events;
    this.events = [];
    return e;
  }

  get timeLeft() {
    return Math.max(0, (TIMELINE_TICKS - this.tick - this.burn) / 60);
  }
}
