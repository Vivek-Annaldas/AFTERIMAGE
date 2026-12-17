import { TILE, PLATE_PAD, BTN_RANGE, PLAYER_HALF } from './constants.js';

const smooth = (x) => x * x * (3 - 2 * x);
const rectOf = (o) => ({ x: o.x * TILE, y: o.y * TILE, w: o.w * TILE, h: o.h * TILE });
const overlap = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
const inside = (px, py, r, pad = 0) =>
  px >= r.x - pad && px <= r.x + r.w + pad && py >= r.y - pad && py <= r.y + r.h + pad;
// An object with no `dim` exists in both dimensions; otherwise only in its own.
// `dim` on an object may name several realities at once, e.g. 'AB'
const sees = (o, dim) => !o.dim || o.dim.includes(dim);
const playerBox = (x, y) => ({ x: x - PLAYER_HALF, y: y - PLAYER_HALF, w: PLAYER_HALF * 2, h: PLAYER_HALF * 2 });

// Owns every interactive object: plates, buttons, doors, lasers, moving platforms,
// memory crystals, memory bridges and dimension-only walls.
// Everything is a pure function of (tick, actor positions/dimensions) so ghosts and
// the player drive it identically and the world is fully deterministic.
export class PuzzleManager {
  constructor(level) {
    this.level = level;
    this.plates = (level.plates || []).map((p) => ({
      id: p.id,
      dim: p.dim,
      slot: p.slot,
      trap: !!p.trap,
      ghostOnly: !!p.ghostOnly,
      charged: !!p.charged, // only an actor carrying relay energy can press it
      noAI: !!p.noAI,
      aiOnly: !!p.aiOnly, // a security sensor: only the facility AI trips it
      rect: { x: p.x * TILE, y: p.y * TILE, w: (p.w || 1) * TILE, h: (p.h || 1) * TILE },
      active: false,
      by: null,
    }));
    this.buttons = (level.buttons || []).map((b) => ({
      id: b.id,
      dim: b.dim,
      slot: b.slot,
      cx: (b.x + 0.5) * TILE,
      cy: (b.y + 0.5) * TILE,
      duration: b.duration,
      timer: 0,
      active: false,
    }));
    this.crystals = (level.crystals || []).map((c) => ({
      id: c.id,
      dim: c.dim,
      slot: c.slot,
      after: c.after || [],
      color: c.color || 'cyan',
      cx: (c.x + 0.5) * TILE,
      cy: (c.y + 0.5) * TILE,
      linger: c.linger || 300,
      timer: 0,
      active: false,
      rejecting: false,
    }));
    this.bridges = (level.bridges || []).map((b) => ({
      id: b.id,
      dim: b.dim,
      rect: rectOf(b),
      requires: b.requires,
      active: false,
    }));
    // toggle levers: SPACE beside one flips it (each press by anyone, echoes included); it stays flipped
    this.levers = (level.levers || []).map((l) => ({
      id: l.id, dim: l.dim, cx: (l.x + 0.5) * TILE, cy: (l.y + 0.5) * TILE, on: !!l.start, spin: 0,
    }));
    this.leverHeld = new Map(); // actor key -> was ACT already down (edge detection)
    // sequence locks: the listed triggers must switch on in order, each within `within` ticks of the
    // previous one. An out-of-order step arms the fail trigger `<id>!` for the rest of the timeline.
    this.sequences = (level.sequences || []).map((q) => ({
      id: q.id, steps: q.steps, within: q.within || Infinity, idx: 0, last: -1, done: false, failed: false, prev: {},
    }));
    this.nodes = (level.nodes || []).map((n) => ({
      id: n.id, dim: n.dim, slot: n.slot, cx: (n.x + 0.5) * TILE, cy: (n.y + 0.5) * TILE,
      carry: n.carry || 420, active: false,
    }));
    this.transfer = { range: 30, lock: 50, ...(level.transfer || {}) };
    this.charge = new Map(); // actor key -> ticks of relay energy left
    this.lock = new Map(); // actor key -> hand-off cooldown
    this.walls = (level.walls || []).map((w) => ({ id: w.id, dim: w.dim, rect: rectOf(w) }));
    this.doors = (level.doors || []).map((d) => ({
      id: d.id,
      dim: d.dim,
      rect: rectOf(d),
      triggers: d.triggers || [],
      mode: d.mode || 'all',
      latch: !!d.latch,
      cycle: d.cycle || null,
      latched: false,
      open: false,
    }));
    this.lasers = (level.lasers || []).map((l) => ({
      id: l.id,
      dim: l.dim,
      rect: rectOf(l),
      offWhen: l.offWhen || [],
      onWhen: l.onWhen || [],
      cycle: l.cycle || null,
      on: true,
      warn: false,
    }));
    this.platforms = (level.platforms || []).map((p) => ({
      id: p.id,
      dim: p.dim,
      a: { x: p.x * TILE, y: p.y * TILE },
      b: p.to ? { x: p.to[0] * TILE, y: p.to[1] * TILE } : { x: p.x * TILE, y: p.y * TILE },
      w: p.w * TILE,
      h: p.h * TILE,
      orbit: p.orbit ? { cx: p.orbit.cx * TILE, cy: p.orbit.cy * TILE, r: p.orbit.r * TILE, dir: p.orbit.dir || 1 } : null,
      period: p.period,
      dwell: p.dwell ?? 0.1,
      phase: p.phase || 0,
      x: 0,
      y: 0,
    }));
    this.exit = rectOf(level.exit);
    this.exitDim = level.exit.dim;
    this.triggers = {};
    this.reset();
  }

  reset() {
    this.triggers = {};
    this.plates.forEach((p) => ((p.active = false), (p.by = null)));
    this.buttons.forEach((b) => ((b.timer = 0), (b.active = false)));
    this.crystals.forEach((c) => ((c.timer = 0), (c.active = false), (c.rejecting = false)));
    this.bridges.forEach((b) => (b.active = false));
    this.nodes.forEach((n) => (n.active = false));
    this.levers.forEach((l) => { const o = (this.level.levers || []).find((q) => q.id === l.id); l.on = !!o.start; l.spin = 0; });
    this.leverHeld.clear();
    this.sequences.forEach((q) => { q.idx = 0; q.last = -1; q.done = false; q.failed = false; q.prev = {}; });
    this.charge.clear();
    this.lock.clear();
    this.doors.forEach((d) => ((d.latched = false), (d.open = false)));
    this.lasers.forEach((l) => ((l.on = true), (l.warn = false)));
    this.platforms.forEach((p) => {
      const q = this.platformPos(p, 0);
      p.x = q.x;
      p.y = q.y;
    });
  }

  platformPos(p, t) {
    if (p.orbit) {
      const ang = ((t + p.phase) / p.period) * Math.PI * 2 * p.orbit.dir;
      return { x: p.orbit.cx + Math.cos(ang) * p.orbit.r - p.w / 2, y: p.orbit.cy + Math.sin(ang) * p.orbit.r - p.h / 2 };
    }
    const u = ((t + p.phase) % p.period) / p.period;
    const d = p.dwell;
    let s;
    if (u < d) s = 0;
    else if (u < 0.5) s = smooth((u - d) / (0.5 - d));
    else if (u < 0.5 + d) s = 1;
    else s = 1 - smooth((u - 0.5 - d) / (0.5 - d));
    return { x: p.a.x + (p.b.x - p.a.x) * s, y: p.a.y + (p.b.y - p.a.y) * s };
  }

  // Move platforms to tick t; carry the player if standing on one (in its dimension).
  advancePlatforms(t, player) {
    for (const p of this.platforms) {
      const prev = { x: p.x, y: p.y, w: p.w, h: p.h };
      const cur = this.platformPos(p, t);
      if (player && t > 0 && sees(p, player.dim) && inside(player.x, player.y, prev)) {
        player.x += cur.x - prev.x;
        player.y += cur.y - prev.y;
      }
      p.x = cur.x;
      p.y = cur.y;
    }
  }

  // Is there something to stand on over the void at (x,y) for an actor in `dim`?
  onPlatform(x, y, dim = 'A') {
    return (
      this.platforms.some((p) => sees(p, dim) && inside(x, y, { x: p.x, y: p.y, w: p.w, h: p.h })) ||
      this.bridges.some((b) => b.active && sees(b, dim) && inside(x, y, b.rect))
    );
  }

  cycleOn(l, t) {
    const c = l.cycle;
    if (!c) return true;
    const per = c.on + c.off;
    return (t + (c.phase || 0)) % per < c.on;
  }

  // centre of a plate / button / crystal / lever / node by id (for effects)
  centerOf(id) {
    const p = this.plates.find((o) => o.id === id);
    if (p) return { x: p.rect.x + p.rect.w / 2, y: p.rect.y + p.rect.h / 2 };
    const o = this.buttons.find((q) => q.id === id) || this.crystals.find((q) => q.id === id) || this.levers.find((q) => q.id === id) || this.nodes.find((q) => q.id === id);
    return o ? { x: o.cx, y: o.cy } : { x: 0, y: 0 };
  }

  keyOf(a) { return a.isAI ? 'ai' : a.isGhost ? `g${a.id}` : 'p'; }
  chargeOf(a) { return this.charge.get(this.keyOf(a)) || 0; }

  // Is the named crystal / button / plate currently active? (used for crystal sequences)
  // a trigger reference: 'ID' is true while ID is on, '!ID' while it is off
  on(trig, ref) { return ref[0] === '!' ? !trig[ref.slice(1)] : !!trig[ref]; }

  isActive(id) {
    return !!(this.levers.find((o) => o.id === id)?.on || this.sequences.find((o) => o.id === id)?.done || this.nodes.find((o) => o.id === id)?.active || this.crystals.find((o) => o.id === id)?.active || this.buttons.find((o) => o.id === id)?.active || this.plates.find((o) => o.id === id)?.active);
  }

  // Environmental door cycle: open during window [open[0], open[1]) of each period.
  doorCycleOpen(d, t) {
    const c = d.cycle;
    if (!c) return true;
    const u = (t + (c.phase || 0)) % c.period;
    return u >= c.open[0] && u < c.open[1];
  }

  // Is a player-sized box centred at (cx,cy) blocked by a closed door / phase wall
  // that exists in the actor's dimension?
  doorBlocks(cx, cy, dim = 'A') {
    const box = playerBox(cx, cy);
    return (
      this.doors.some((d) => !d.open && sees(d, dim) && overlap(box, d.rect)) ||
      this.walls.some((w) => sees(w, dim) && overlap(box, w.rect))
    );
  }

  // actors: [{x,y,act,dim,slot,isGhost}] ; player is actors[0] when present
  update(t, actors, player) {
    const events = [];

    // relay energy: decays, is gained at nodes and handed from one echo to another
    for (const [k, v] of this.charge) { if (v <= 1) this.charge.delete(k); else this.charge.set(k, v - 1); }
    for (const [k, v] of this.lock) { if (v <= 1) this.lock.delete(k); else this.lock.set(k, v - 1); }
    for (const n of this.nodes) {
      let on = false;
      for (const a of actors) {
        if (a.isAI || !sees(n, a.dim) || !a.act) continue;
        if (n.slot && (!a.isGhost || a.slot !== n.slot)) continue;
        if (Math.hypot(a.x - n.cx, a.y - n.cy) > BTN_RANGE) continue;
        on = true;
        const key = this.keyOf(a);
        if (!this.charge.get(key)) events.push({ type: 'charge', id: n.id, x: n.cx, y: n.cy });
        this.charge.set(key, n.carry);
      }
      n.active = on;
    }
    {
      const moves = [];
      const live = actors.filter((a) => !a.isAI);
      for (const a of live) {
        const ka = this.keyOf(a);
        if (!this.charge.get(ka) || this.lock.get(ka)) continue;
        for (const b of live) {
          if (a === b) continue;
          const kb = this.keyOf(b);
          if (this.charge.get(kb) || this.lock.get(kb) || a.dim !== b.dim) continue;
          if (Math.hypot(a.x - b.x, a.y - b.y) <= this.transfer.range) { moves.push([ka, kb, a]); break; }
        }
      }
      for (const [ka, kb, a] of moves) {
        if (!this.charge.get(ka) || this.charge.get(kb)) continue;
        this.charge.set(kb, Math.max(this.charge.get(ka), this.transfer.give || 0));
        this.charge.delete(ka);
        this.lock.set(ka, this.transfer.lock);
        this.lock.set(kb, this.transfer.lock);
        events.push({ type: 'transfer', x: a.x, y: a.y });
      }
    }

    // buttons: any actor pressing ACT in range (re)starts the timer
    for (const b of this.buttons) {
      let pressed = false;
      let presser = null;
      for (const a of actors) {
        if (!sees(b, a.dim)) continue;
        if (b.slot && (!a.isGhost || a.slot !== b.slot)) continue;
        if (a.act && Math.hypot(a.x - b.cx, a.y - b.cy) <= BTN_RANGE) {
          pressed = true;
          presser = a;
        }
      }
      if (pressed) {
        if (!b.active) events.push({ type: 'button', id: b.id, ghost: presser.isGhost, x: b.cx, y: b.cy });
        b.timer = b.duration;
      }
      const was = b.active;
      b.active = b.timer > 0;
      if (b.timer > 0) b.timer--;
      if (was && !b.active) events.push({ type: 'button-off', id: b.id });
    }

    // plates
    for (const p of this.plates) {
      let by = null;
      for (const a of actors) {
        if (!sees(p, a.dim)) continue;
        if (p.ghostOnly && !a.isGhost) continue;
        if (p.noAI && a.isAI) continue;
        if (p.aiOnly && !a.isAI) continue;
        if (p.charged && !this.chargeOf(a)) continue;
        if (p.slot && (!a.isGhost || a.slot !== p.slot)) continue;
        if (inside(a.x, a.y, p.rect, PLATE_PAD)) {
          by = a;
          if (a.isGhost) break;
        }
      }
      const was = p.active;
      p.active = !!by;
      p.by = by ? (by.isGhost ? 'ghost' : 'player') : null;
      const cx = p.rect.x + p.rect.w / 2;
      const cy = p.rect.y + p.rect.h / 2;
      if (!was && p.active) events.push({ type: p.trap ? 'trap' : 'plate-on', id: p.id, x: cx, y: cy, ghost: by.isGhost });
      if (was && !p.active) events.push({ type: 'plate-off', id: p.id, x: cx, y: cy });
    }

    // memory crystals: only echoes can charge them, and only the right echo, in the right order
    for (const c of this.crystals) {
      let touch = false;
      let blocked = null;
      for (const a of actors) {
        if (!a.isGhost || !a.act || !sees(c, a.dim)) continue;
        if (Math.hypot(a.x - c.cx, a.y - c.cy) > BTN_RANGE) continue;
        if (c.slot && a.slot !== c.slot) { blocked = 'slot'; continue; }
        if (c.after.some((id) => !this.isActive(id))) { blocked = 'seq'; continue; }
        touch = true;
      }
      if (touch) {
        if (!c.active) events.push({ type: 'crystal', id: c.id, x: c.cx, y: c.cy, color: c.color });
        c.timer = c.linger;
      }
      const rej = !touch && !!blocked;
      if (rej && !c.rejecting) events.push({ type: 'crystal-reject', id: c.id, why: blocked, x: c.cx, y: c.cy });
      c.rejecting = rej;
      const was = c.active;
      c.active = c.timer > 0;
      if (c.timer > 0) c.timer--;
      if (was && !c.active) events.push({ type: 'crystal-off', id: c.id, x: c.cx, y: c.cy });
    }

    // levers: toggled on the rising edge of ACT beside them
    const seen = new Set();
    for (const a of actors) {
      if (a.isAI) continue;
      const k = this.keyOf(a);
      seen.add(k);
      const was = this.leverHeld.get(k) || false;
      this.leverHeld.set(k, !!a.act);
      if (!a.act || was) continue;
      for (const l of this.levers) {
        if (!sees(l, a.dim) || Math.hypot(a.x - l.cx, a.y - l.cy) > BTN_RANGE) continue;
        l.on = !l.on;
        events.push({ type: 'lever', id: l.id, on: l.on, ghost: !!a.isGhost, x: l.cx, y: l.cy });
      }
    }
    for (const k of [...this.leverHeld.keys()]) if (!seen.has(k)) this.leverHeld.delete(k);

    // trigger table
    const trig = {};
    for (const p of this.plates) trig[p.id] = p.active;
    for (const b of this.buttons) trig[b.id] = b.active;
    for (const c of this.crystals) trig[c.id] = c.active;
    for (const n of this.nodes) trig[n.id] = n.active;
    for (const l of this.levers) trig[l.id] = l.on;

    // sequence locks (read the raw switches above, then publish `<id>` and `<id>!`)
    for (const q of this.sequences) {
      if (!q.done && !q.failed) {
        for (let i = 0; i < q.steps.length; i++) {
          const id = q.steps[i];
          const rising = !!trig[id] && !q.prev[id];
          if (!rising) continue;
          const late = q.idx > 0 && t - q.last > q.within;
          if (i === q.idx && !late) {
            q.idx++; q.last = t;
            events.push({ type: 'seq-step', id: q.id, step: q.idx, of: q.steps.length, x: this.centerOf(id).x, y: this.centerOf(id).y });
            if (q.idx === q.steps.length) { q.done = true; events.push({ type: 'seq-done', id: q.id, x: this.centerOf(id).x, y: this.centerOf(id).y }); }
          } else if (i > q.idx || (i === q.idx && late)) {
            q.failed = true;
            events.push({ type: 'seq-fail', id: q.id, late, x: this.centerOf(id).x, y: this.centerOf(id).y });
          }
        }
      }
      for (const id of q.steps) q.prev[id] = !!trig[id];
      trig[q.id] = q.done;
      trig[`${q.id}!`] = q.failed;
    }
    this.triggers = trig;

    // memory bridges exist only while every required memory overlaps
    for (const b of this.bridges) {
      const on = b.requires.every((id) => this.on(trig, id));
      if (on !== b.active) {
        b.active = on;
        events.push({ type: on ? 'bridge-on' : 'bridge-off', id: b.id, x: b.rect.x + b.rect.w / 2, y: b.rect.y + b.rect.h / 2 });
      }
    }

    // doors
    for (const d of this.doors) {
      let cond = true;
      if (d.triggers.length) {
        const states = d.triggers.map((id) => this.on(trig, id));
        cond = d.mode === 'any' ? states.some(Boolean) : states.every(Boolean);
      }
      if (d.cycle) cond = cond && this.doorCycleOpen(d, t);
      if (d.latch && cond && !d.latched) {
        d.latched = true;
        events.push({ type: 'latch', id: d.id, x: d.rect.x + d.rect.w / 2, y: d.rect.y + d.rect.h / 2 });
      }
      let want = cond || d.latched;
      // never crush the player: a door cannot close while the player stands in it
      if (!want && d.open && player && sees(d, player.dim)) {
        if (overlap(playerBox(player.x, player.y), d.rect)) want = true;
      }
      if (want !== d.open) {
        d.open = want;
        events.push({
          type: want ? 'door-open' : 'door-close',
          id: d.id,
          x: d.rect.x + d.rect.w / 2,
          y: d.rect.y + d.rect.h / 2,
          cycle: !!d.cycle,
        });
      }
    }

    // lasers
    for (const l of this.lasers) {
      const forcedOff = l.offWhen.length > 0 && l.offWhen.every((id) => this.on(trig, id));
      const armed = l.onWhen.length === 0 || l.onWhen.every((id) => this.on(trig, id));
      const on = armed && !forcedOff && this.cycleOn(l, t);
      l.warn = armed && !forcedOff && !!l.cycle && !on && this.cycleOn(l, t + 28);
      if (on !== l.on) {
        events.push({ type: on ? 'laser-on' : 'laser-off', id: l.id, x: l.rect.x + l.rect.w / 2, y: l.rect.y + l.rect.h / 2 });
        l.on = on;
      }
    }
    return events;
  }

  playerHitsLaser(px, py, dim = 'A') {
    const box = { x: px - PLAYER_HALF + 2, y: py - PLAYER_HALF + 2, w: PLAYER_HALF * 2 - 4, h: PLAYER_HALF * 2 - 4 };
    return this.lasers.some((l) => l.on && sees(l, dim) && overlap(box, l.rect));
  }

  inExit(x, y, dim = 'A') {
    return (!this.exitDim || this.exitDim === dim) && inside(x, y, this.exit);
  }
}
