import { TILE, COLS, ROWS, WIDTH, HEIGHT, PLAYER_HALF } from './constants.js';

export const C = {
  bg: 0x03040c, floorA: 0x0a1230, floorB: 0x0c1638, line: 0x16265a, wall: 0x060919,
  cyan: 0x39f0ff, purple: 0xb44cff, magenta: 0xff3da5, red: 0xff2a55,
  ghost: 0x6aa8ff, ghostEdge: 0xb9a2ff, mint: 0x7dffb5, white: 0xffffff, amber: 0xffc24d, pink: 0xff5ccf,
};

// Dimension palettes. A is the original facility; B is the "mirror" lab.
export const PAL = {
  A: { floorA: 0x0a1230, floorB: 0x0c1638, line: 0x16265a, wall: 0x060919, edge: C.cyan, edge2: C.purple, bg: C.bg, tint: C.cyan, star: [C.purple, C.cyan] },
  B: { floorA: 0x1a0b2e, floorB: 0x210f3a, line: 0x4a2178, wall: 0x09040f, edge: C.pink, edge2: C.amber, bg: 0x08030f, tint: C.pink, star: [C.amber, C.pink] },
  C: { floorA: 0x0b2418, floorB: 0x0e2c1d, line: 0x1f6a45, wall: 0x030c07, edge: C.mint, edge2: C.amber, bg: 0x030a06, tint: C.mint, star: [C.amber, C.mint] },
};
export const SLOT_COLORS = [0x6aa8ff, 0xb48cff, 0xffc86b, 0x7dffb5, 0xff8ab4];
const CRYSTAL = { cyan: 0x39f0ff, violet: 0xb44cff, amber: 0xffc24d };

const TAU = Math.PI * 2;
const sees = (o, dim) => !o.dim || o.dim.includes(dim);

// All drawing for the game board lives here, separate from game logic.
export class Renderer {
  constructor(scene) {
    this.scene = scene;
    this.bg = scene.add.graphics().setDepth(0);
    this.gfx = scene.add.graphics().setDepth(10);
    this.glow = scene.add.graphics().setDepth(11).setBlendMode(1); // ADD
    this.views = new Map(); // actor -> animation state
    this.labels = [];
    this.texts = new Map(); // small pooled texts keyed by string
    this.stars = [];
    this.doorAmt = new Map();
    this.bridgeAmt = new Map();
    this.flash = new Map(); // crystal id -> reject flash
    this.links = [];
    this.dim = 'A';
    this.sim = null;
    this.diff = [];
  }

  // dimension palette, optionally overridden per level (level.theme = { A: {...}, B: {...} })
  pal(dim) {
    const t = this.sim?.level.theme?.[dim];
    return t ? { ...PAL[dim], ...t } : PAL[dim];
  }

  // ---------------------------------------------------------------- static
  build(sim) {
    this.sim = sim;
    this.dim = 'A';
    this.diff = [];
    for (let y = 0; y < ROWS; y++)
      for (let x = 0; x < COLS; x++) {
        const ch = { A: sim.map[y][x], B: sim.mapB[y][x], C: sim.mapC[y][x] };
        if (ch.A !== ch.B || ch.A !== ch.C) this.diff.push({ x, y, ch });
      }
    this.buildStatic('A');

    // link lines from triggers to what they control
    const pz = sim.puzzle;
    const at = {};
    pz.plates.forEach((p) => (at[p.id] = { x: p.rect.x + p.rect.w / 2, y: p.rect.y + p.rect.h / 2 }));
    pz.buttons.forEach((b) => (at[b.id] = { x: b.cx, y: b.cy }));
    pz.crystals.forEach((c) => (at[c.id] = { x: c.cx, y: c.cy }));
    const ctr = (r) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
    pz.levers.forEach((l) => (at[l.id] = { x: l.cx, y: l.cy }));
    pz.observers.forEach((o) => (at[o.id] = { x: o.rect.x + o.rect.w / 2, y: o.rect.y + o.rect.h / 2 }));
    this.seqOf = new Map();
    pz.sequences.forEach((q) => {
      const pts = q.steps.map((id) => at[id]).filter(Boolean);
      if (pts.length) at[q.id] = at[`${q.id}!`] = { x: pts.reduce((a, b) => a + b.x, 0) / pts.length, y: pts.reduce((a, b) => a + b.y, 0) / pts.length };
      q.steps.forEach((id, i) => this.seqOf.set(id, { q, n: i + 1 }));
    });
    this.links = [];
    const lk = (t, to, extra = {}) => this.links.push({ from: t.replace(/^!/, ''), neg: t[0] === '!', to, ...extra });
    pz.doors.forEach((d) => d.triggers.forEach((t) => lk(t, ctr(d.rect))));
    pz.lasers.forEach((l) => [...l.offWhen, ...l.onWhen].forEach((t) => lk(t, ctr(l.rect), { danger: l.onWhen.includes(t) })));
    pz.bridges.forEach((b) => b.requires.forEach((t) => lk(t, ctr(b.rect), { memory: true })));
    pz.movers.forEach((m) => m.when.forEach((t) => lk(t, ctr({ x: m.a.x, y: m.a.y, w: m.w, h: m.h }))));
    pz.crystals.forEach((c) => c.after.forEach((t) => this.links.push({ from: t, to: { x: c.cx, y: c.cy }, memory: true, seq: true })));
    this.links.forEach((l) => (l.p = at[l.from]));
    this.doorAmt.clear();
    this.bridgeAmt.clear();
    this.flash.clear();
    this.views.clear();
    this.hideLabels(0);
    this.clockText?.destroy();
    this.clockText = null;
  }

  buildStatic(dim) {
    const sim = this.sim;
    const P = this.pal(dim);
    const map = sim.mapFor(dim);
    const g = this.bg;
    g.clear();
    g.fillStyle(P.wall, 1).fillRect(0, 0, WIDTH, HEIGHT);
    this.stars = [];
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        const ch = map[y][x];
        const px = x * TILE, py = y * TILE;
        if (ch === '.') {
          g.fillStyle((x + y) % 2 ? P.floorA : P.floorB, 1).fillRect(px, py, TILE, TILE);
          g.lineStyle(1, P.line, 0.45).strokeRect(px + 0.5, py + 0.5, TILE - 1, TILE - 1);
          if ((x * 7 + y * 13) % 11 === 0) g.fillStyle(P.tint, 0.06).fillRect(px + 8, py + 8, 16, 16);
        } else if (ch === 'v') {
          g.fillStyle(dim === 'B' ? 0x060108 : dim === 'C' ? 0x010603 : 0x020309, 1).fillRect(px, py, TILE, TILE);
          for (let k = 0; k < 2; k++)
            this.stars.push({ x: px + Math.random() * TILE, y: py + Math.random() * TILE, ph: Math.random() * TAU, f: 1 + Math.random() * 2, c: P.star[Math.random() < 0.5 ? 0 : 1] });
        }
      }
    }
    const edge = (x1, y1, x2, y2, col) => {
      g.lineStyle(7, col, 0.1).lineBetween(x1, y1, x2, y2);
      g.lineStyle(2, col, 0.75).lineBetween(x1, y1, x2, y2);
    };
    const cell = (x, y) => (x < 0 || y < 0 || x >= COLS || y >= ROWS ? '#' : map[y][x]);
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        const me = map[y][x];
        if (me === '#') continue;
        const px = x * TILE, py = y * TILE;
        const sides = [
          [cell(x, y - 1), px, py, px + TILE, py],
          [cell(x, y + 1), px, py + TILE, px + TILE, py + TILE],
          [cell(x - 1, y), px, py, px, py + TILE],
          [cell(x + 1, y), px + TILE, py, px + TILE, py + TILE],
        ];
        for (const [n, x1, y1, x2, y2] of sides) {
          if (n === '#') edge(x1, y1, x2, y2, P.edge);
          else if (n !== me) edge(x1, y1, x2, y2, P.edge2);
        }
      }
    }
    this.scene.cameras.main.setBackgroundColor(P.bg);
  }

  setDim(dim) {
    if (dim === this.dim || !this.sim) return;
    this.dim = dim;
    this.buildStatic(dim);
  }

  // ---------------------------------------------------------------- helpers
  halo(x, y, r, color, a) {
    const g = this.glow;
    for (let i = 4; i >= 1; i--) g.fillStyle(color, (a * (5 - i)) / 14).fillCircle(x, y, (r * i) / 4);
  }

  dashed(g, x1, y1, x2, y2, dash, gap, offset) {
    const len = Math.hypot(x2 - x1, y2 - y1);
    if (len < 1) return;
    const ux = (x2 - x1) / len, uy = (y2 - y1) / len;
    for (let d = -offset % (dash + gap); d < len; d += dash + gap) {
      const a = Math.max(0, d), b = Math.min(len, d + dash);
      if (b > a) g.lineBetween(x1 + ux * a, y1 + uy * a, x1 + ux * b, y1 + uy * b);
    }
  }

  dashRect(g, r, col, a, t) {
    g.lineStyle(1, col, a);
    const o = (t * 12) % 10;
    this.dashed(g, r.x, r.y, r.x + r.w, r.y, 4, 6, o);
    this.dashed(g, r.x + r.w, r.y, r.x + r.w, r.y + r.h, 4, 6, o);
    this.dashed(g, r.x + r.w, r.y + r.h, r.x, r.y + r.h, 4, 6, o);
    this.dashed(g, r.x, r.y + r.h, r.x, r.y, 4, 6, o);
  }

  arc(g, cx, cy, r, a0, a1, w, col, al) {
    g.lineStyle(w, col, al);
    g.beginPath();
    g.arc(cx, cy, r, a0, a1, false);
    g.strokePath();
  }

  text(key, x, y, str, color = '#c9d8ff', size = 9, alpha = 1) {
    let t = this.texts.get(key);
    if (!t) {
      t = this.scene.add.text(0, 0, str, { fontFamily: 'Orbitron, Rajdhani, monospace', fontSize: `${size}px`, color }).setOrigin(0.5).setDepth(13);
      this.texts.set(key, t);
    }
    t.setText(str).setColor(color).setPosition(x, y).setAlpha(alpha).setVisible(true);
  }
  hideTexts(prefix, keep) {
    for (const [k, t] of this.texts) if (k.startsWith(prefix) && !keep.has(k)) t.setVisible(false);
  }

  view(actor) {
    let v = this.views.get(actor);
    if (!v) {
      v = { phase: Math.random() * 6, fx: 0, fy: 1, trail: [], glitched: false };
      this.views.set(actor, v);
    }
    return v;
  }

  rejectFlash(id) { this.flash.set(id, 1); }

  // ---------------------------------------------------------------- per frame
  draw(sim, pos, time, fx) {
    const g = this.gfx, gl = this.glow;
    const dim = sim.player.dim;
    this.setDim(dim);
    g.clear();
    gl.clear();
    const t = time / 1000;
    const pz = sim.puzzle;
    const level = sim.level;
    const P = this.pal(dim);
    const rl = sim.realities;
    const other = rl[(rl.indexOf(dim) + 1) % rl.length];
    const OP = this.pal(other);
    const usedTexts = new Set();

    // void sparkle
    for (const s of this.stars) {
      const a = 0.15 + 0.35 * (0.5 + 0.5 * Math.sin(t * s.f + s.ph));
      g.fillStyle(s.c, a).fillRect(s.x, s.y, 2, 2);
    }

    // sweeping floor collapse: cracks warn, then the column is void
    if (sim.collapse.length) {
      const map = sim.mapFor(dim);
      for (const c of sim.collapse) {
        for (let ty = c.y; ty < c.y + c.h; ty++) {
          for (let tx = c.x; tx < c.x + c.w; tx++) {
            if (map[ty][tx] !== '.') continue;
            const px = tx * TILE, py = ty * TILE;
            if (sim.collapsedAt(tx, ty, sim.tick)) {
              g.fillStyle(0x020106, 1).fillRect(px, py, TILE, TILE);
              g.fillStyle(C.amber, 0.04).fillRect(px + 2, py + 2, TILE - 4, TILE - 4);
              continue;
            }
            const left = sim.collapseIn(tx, ty, sim.tick);
            if (left > 0 && left < 80) {
              const k = 1 - left / 80;
              const j = left < 24 ? Math.sin(t * 90 + tx * 3 + ty) * 1.2 : 0;
              g.fillStyle(C.amber, 0.1 + 0.22 * k).fillRect(px + j, py, TILE, TILE);
              g.lineStyle(1, 0xffe0a0, 0.3 + 0.5 * k);
              g.lineBetween(px + 4 + j, py + 3, px + 15, py + 16).lineBetween(px + 15, py + 16, px + 11, py + 29).lineBetween(px + 15, py + 16, px + 28, py + 21);
            }
          }
        }
        // the wave front
        if (c.step > 0 && sim.tick >= c.from - 30) {
          const adv = Math.max(0, (sim.tick - c.from) / c.step);
          const fx0 = (c.dir > 0 ? c.x + adv : c.x + c.w - adv) * TILE;
          if (fx0 >= c.x * TILE - 2 && fx0 <= (c.x + c.w) * TILE + 2) {
            g.lineStyle(3, C.amber, 0.75).lineBetween(fx0, c.y * TILE, fx0, (c.y + c.h) * TILE);
            gl.lineStyle(14, C.amber, 0.14).lineBetween(fx0, c.y * TILE, fx0, (c.y + c.h) * TILE);
          }
        }
        if (sim.tick < c.from && c.from - sim.tick < 360) {
          this.text('colTxt', WIDTH / 2, 26, `THE FLOOR COLLAPSES IN ${((c.from - sim.tick) / 60).toFixed(1)}s`, '#ffb36b', 9, 0.95); usedTexts.add('colTxt');
        }
      }
    }

    // false memories: shimmering tiles lie about the floor. Near an echo the field shows the truth.
    if (level.mirage?.length) {
      const R = (level.lens || 3.5) * TILE;
      const echoes = sim.ghosts.map((gh) => ({ x: gh.x, y: gh.y }));
      const lensed = (cx, cy) => echoes.some((e) => Math.hypot(e.x - cx, e.y - cy) < R);
      for (const m of level.mirage) {
        for (let ty = m.y; ty < m.y + m.h; ty++) {
          for (let tx = m.x; tx < m.x + m.w; tx++) {
            const px = tx * TILE, py = ty * TILE, cx = px + TILE / 2, cy = py + TILE / 2;
            const truth = lensed(cx, cy);
            const floorShown = truth ? m.show === 'void' : m.show === 'floor';
            if (floorShown) {
              g.fillStyle(((tx + ty) & 1) ? P.floorA : P.floorB, 1).fillRect(px, py, TILE, TILE);
              g.lineStyle(1, P.line, 0.7).strokeRect(px + 0.5, py + 0.5, TILE - 1, TILE - 1);
            } else g.fillStyle(0x020106, 1).fillRect(px, py, TILE, TILE);
            if (truth) { g.lineStyle(2, C.mint, 0.75).strokeRect(px + 2, py + 2, TILE - 4, TILE - 4); continue; }
            // the lie: scanline shimmer + chromatic edge flicker
            const ph = t * 6 + tx * 1.3 + ty * 0.7;
            for (let k = 0; k < 4; k++) {
              const yy = py + ((k * 8 + Math.floor(t * 18) * 3) % TILE);
              g.lineStyle(1, 0xffffff, 0.1 + 0.12 * Math.sin(ph + k)).lineBetween(px + 1, yy, px + TILE - 1, yy);
            }
            g.lineStyle(1, C.pink, 0.35 + 0.3 * Math.sin(ph)).strokeRect(px + 1.5, py + 1.5, TILE - 3, TILE - 3);
            g.lineStyle(1, C.cyan, 0.2 + 0.25 * Math.sin(ph + 2)).strokeRect(px + 3, py + 3, TILE - 6, TILE - 6);
          }
        }
      }
      for (const e of echoes) gl.lineStyle(2, C.mint, 0.18).strokeCircle(e.x, e.y, R);
      for (const d of level.decoys || []) {
        const px = d.x * TILE, py = d.y * TILE, cx = px + TILE / 2, cy = py + TILE / 2;
        if (lensed(cx, cy)) { this.dashRect(g, { x: px + 3, y: py + 3, w: TILE - 6, h: TILE - 6 }, C.mint, 0.5, t); continue; }
        const fl = 0.5 + 0.4 * Math.sin(t * 9 + d.x);
        g.fillStyle(P.tint, 0.18 * fl).fillRoundedRect(px + 4, py + 4, TILE - 8, TILE - 8, 6);
        g.lineStyle(2, P.tint, 0.5 + 0.4 * fl).strokeRoundedRect(px + 4, py + 4, TILE - 8, TILE - 8, 6);
        g.lineStyle(1, 0xffffff, 0.3).lineBetween(px + 6, cy + Math.sin(t * 20) * 6, px + TILE - 6, cy + Math.sin(t * 20) * 6);
      }
      this.text('mirageTxt', WIDTH / 2, HEIGHT - 12, 'SHIMMER = FALSE MEMORY   -   ECHOES SHOW THE TRUTH', '#ff9be0', 8, 0.7); usedTexts.add('mirageTxt');
    }

    // observation zones: they count who stands inside
    for (const o of pz.observers) {
      const r = o.rect;
      if (!sees(o, dim)) { this.dashRect(g, r, OP.tint, 0.25, t); continue; }
      const sq = this.seqOf.get(o.id);
      const col = o.active ? C.mint : sq && sq.q.failed ? C.red : P.tint;
      g.fillStyle(col, o.active ? 0.16 + 0.05 * Math.sin(t * 5) : 0.05).fillRect(r.x, r.y, r.w, r.h);
      this.dashRect(g, r, col, o.active ? 0.95 : 0.55, t);
      // the eye
      const ex = r.x + r.w / 2, ey = r.y + 14;
      g.lineStyle(2, col, 0.9).strokeEllipse(ex, ey, 22, 11);
      g.fillStyle(col, 0.95).fillCircle(ex + (o.active ? 0 : Math.sin(t * 1.5) * 3), ey, 3.2);
      const need = ((q) => { const b = []; const [pa, pb] = q.players, [ea, eb] = q.echoes;
        if (pa === 1 && pb === 1) b.push('YOU'); else if (pb === 0) b.push('NOT YOU');
        if (ea === eb) b.push(ea === 0 ? 'NO ECHO' : `${ea} ECHO${ea > 1 ? 'ES' : ''}`); else if (ea > 0) b.push(`${ea}+ ECHOES`);
        return b.join(' + '); })(o);
      this.text(`ob${o.id}`, ex, r.y + r.h - 9, `${need}  [${o.np}${o.ne ? ' + ' + o.ne : ''}]`, o.active ? '#9dffd2' : '#bfe9ff', 7, 0.95); usedTexts.add(`ob${o.id}`);
      if (sq) { this.text(`obn${o.id}`, r.x + 9, r.y + 9, String(sq.n), '#' + (sq.q.failed ? C.red : C.amber).toString(16).padStart(6, '0'), 11, 0.95); usedTexts.add(`obn${o.id}`); }
      if (o.active) this.halo(ex, r.y + r.h / 2, Math.max(r.w, r.h) * 0.7, C.mint, 0.3);
    }

    // walls that only exist in the other dimension: faint dashed hints
    for (const d of this.diff) {
      if (d.ch[dim] === '#') continue;
      const r = rl.find((k) => k !== dim && d.ch[k] === '#');
      if (r) this.dashRect(g, { x: d.x * TILE + 2, y: d.y * TILE + 2, w: TILE - 4, h: TILE - 4 }, this.pal(r).edge, 0.22, t);
    }

    // unstable timeline zones: the clock burns faster in here
    for (const z of sim.zones) {
      if (z.dim && !z.dim.includes(dim)) continue;
      const r = z.rect, pulse = 0.5 + 0.5 * Math.sin(t * 5);
      g.fillStyle(0xb44cff, 0.1 + 0.05 * pulse).fillRect(r.x, r.y, r.w, r.h);
      g.lineStyle(2, 0xd58cff, 0.7);
      this.dashed(g, r.x, r.y, r.x + r.w, r.y, 5, 5, (t * 24) % 10); this.dashed(g, r.x, r.y + r.h, r.x + r.w, r.y + r.h, 5, 5, (t * 24) % 10);
      this.dashed(g, r.x, r.y, r.x, r.y + r.h, 5, 5, (t * 24) % 10); this.dashed(g, r.x + r.w, r.y, r.x + r.w, r.y + r.h, 5, 5, (t * 24) % 10);
      for (let k = -r.h; k < r.w; k += 14) {
        const x1 = Math.max(r.x, r.x + k), y1 = r.y + Math.max(0, -k), x2 = Math.min(r.x + r.w, r.x + k + r.h), y2 = r.y + Math.min(r.h, r.w - k);
        g.lineStyle(1, 0xd58cff, 0.16).lineBetween(x1, y1, x2, y2);
      }
      this.text(`zn${z.id}`, r.x + r.w / 2, r.y - 8, `UNSTABLE  x${z.drain + 1}`, '#e0a8ff', 8, 0.95); usedTexts.add(`zn${z.id}`);
    }

    // relay pylons
    for (const n of pz.nodes) {
      if (!sees(n, dim)) { this.dashRect(g, { x: n.cx - 12, y: n.cy - 16, w: 24, h: 32 }, OP.tint, 0.3, t); continue; }
      const pul = 0.5 + 0.5 * Math.sin(t * 4 + n.cx);
      g.fillStyle(0x1a1204, 1).fillTriangle(n.cx, n.cy - 15, n.cx - 11, n.cy, n.cx, n.cy + 15).fillTriangle(n.cx, n.cy - 15, n.cx + 11, n.cy, n.cx, n.cy + 15);
      g.lineStyle(2, C.amber, 0.95).strokeTriangle(n.cx, n.cy - 15, n.cx - 11, n.cy, n.cx, n.cy + 15).strokeTriangle(n.cx, n.cy - 15, n.cx + 11, n.cy, n.cx, n.cy + 15);
      g.fillStyle(C.amber, n.active ? 1 : 0.35 + 0.3 * pul).fillCircle(n.cx, n.cy, 4);
      g.lineStyle(1, C.amber, 0.4).strokeCircle(n.cx, n.cy, 22 + pul * 3);
      this.halo(n.cx, n.cy, n.active ? 44 : 28, C.amber, n.active ? 0.9 : 0.35);
      this.text(`nd${n.id}`, n.cx, n.cy + 26, 'RELAY', '#ffd88a', 8, 0.9); usedTexts.add(`nd${n.id}`);
    }

    // link lines from triggers to what they control
    for (const l of this.links) {
      if (!l.p) continue;
      const on = !!pz.triggers[l.from] !== !!l.neg;
      const col = l.danger ? C.red : l.memory ? C.amber : P.tint;
      g.lineStyle(on ? 2 : 1, on ? (l.danger ? C.red : l.memory ? C.amber : C.cyan) : (l.memory ? C.amber : C.purple), on ? 0.55 : 0.18);
      this.dashed(g, l.p.x, l.p.y, l.to.x, l.to.y, l.seq ? 2 : 5, l.seq ? 5 : 7, (t * (on ? 40 : 10)) % 12);
      void col;
    }

    // exit portal / core terminal
    {
      const e = pz.exit, cx = e.x + e.w / 2, cy = e.y + e.h / 2;
      const col = level.finale ? C.pink : C.mint;
      const r = 13 + Math.sin(t * 3) * 2;
      this.halo(cx, cy, level.finale ? 58 : 44, col, 0.9);
      g.fillStyle(level.finale ? 0x14040f : 0x04140f, 1).fillCircle(cx, cy, r + 4);
      for (let i = 0; i < 3; i++) {
        g.lineStyle(2, col, 0.85 - i * 0.2);
        g.beginPath();
        g.arc(cx, cy, r + i * 4, t * (2 - i * 0.6) + i, t * (2 - i * 0.6) + i + 3.6);
        g.strokePath();
      }
      g.fillStyle(col, 0.9).fillCircle(cx, cy, 4);
      if (level.finale) this.text('core', cx, cy - 30, level.exitLabel || 'CORE', '#ff9de6', 8, 0.9), usedTexts.add('core');
    }

    // plates
    for (const p of pz.plates) {
      const cx = p.rect.x + p.rect.w / 2, cy = p.rect.y + p.rect.h / 2;
      if (!sees(p, dim)) { this.dashRect(g, p.rect, OP.tint, 0.28, t); continue; }
      const sq = this.seqOf.get(p.id);
      const sqCol = sq ? (sq.q.failed ? C.red : sq.q.done || sq.n <= sq.q.idx ? C.mint : C.amber) : 0;
      const col = p.trap || p.aiOnly ? C.red : p.charged ? C.amber : p.ghostOnly || p.slot ? C.ghostEdge : sq ? sqCol : P.tint;
      const w = p.rect.w, h = p.rect.h;
      g.fillStyle(0x050a1c, 1).fillRoundedRect(p.rect.x + 3, p.rect.y + 3, w - 6, h - 6, 5);
      g.lineStyle(2, col, p.active ? 1 : 0.7).strokeRoundedRect(p.rect.x + 3, p.rect.y + 3, w - 6, h - 6, 5);
      g.fillStyle(col, p.active ? 0.85 : 0.14).fillRoundedRect(p.rect.x + 7, p.rect.y + 7, w - 14, h - 14, 3);
      if (p.trap) {
        // hazard chevrons
        for (let k = 0; k < w; k += 12) g.lineStyle(2, C.red, 0.6).lineBetween(p.rect.x + k + 4, p.rect.y + h - 8, p.rect.x + k + 12, p.rect.y + 8);
        this.text(`pl${p.id}`, cx, cy, '!', '#ffd0da', 11, 0.95); usedTexts.add(`pl${p.id}`);
      } else if (p.aiOnly) {
        this.text(`pl${p.id}`, cx, cy, 'AI', '#ff9aa8', 10, 0.95); usedTexts.add(`pl${p.id}`);
        g.lineStyle(1, C.red, 0.5).strokeCircle(cx, cy, 13 + 2 * Math.sin(t * 5));
      } else if (p.charged) {
        g.lineStyle(2, C.amber, p.active ? 1 : 0.8).lineBetween(cx + 2, cy - 9, cx - 4, cy + 1).lineBetween(cx - 4, cy + 1, cx + 4, cy - 1).lineBetween(cx + 4, cy - 1, cx - 2, cy + 9);
      } else if (p.ghostOnly) {
        g.fillStyle(p.active ? 0x08102a : col, p.active ? 1 : 0.8);
        g.fillCircle(cx, cy - 2, 4.5);
        g.fillRect(cx - 4.5, cy - 2, 9, 5);
        g.fillTriangle(cx - 4.5, cy + 3, cx - 1.5, cy + 3, cx - 3, cy + 6);
        g.fillTriangle(cx + 4.5, cy + 3, cx + 1.5, cy + 3, cx + 3, cy + 6);
      } else if (sq) {
        this.text(`pl${p.id}`, cx, cy, String(sq.n), '#' + sqCol.toString(16).padStart(6, '0'), 13, 0.98); usedTexts.add(`pl${p.id}`);
        if (sq.q.failed) g.lineStyle(2, C.red, 0.8).strokeCircle(cx, cy, 14 + 2 * Math.sin(t * 8));
      } else if (p.slot) {
        this.text(`pl${p.id}`, cx, cy, String(p.slot), '#' + SLOT_COLORS[(p.slot - 1) % 5].toString(16).padStart(6, '0'), 11, 0.95); usedTexts.add(`pl${p.id}`);
      }
      this.halo(cx, cy, p.active ? 34 : 22, col, p.active ? 1 : 0.35 + 0.15 * Math.sin(t * 3 + cx));
    }

    // buttons
    let prompt = null;
    for (const b of pz.buttons) {
      if (!sees(b, dim)) { this.dashRect(g, { x: b.cx - 14, y: b.cy - 14, w: 28, h: 28 }, OP.tint, 0.3, t); continue; }
      const col = dim === 'B' ? C.amber : C.magenta;
      g.fillStyle(0x0a0618, 1).fillCircle(b.cx, b.cy, 15);
      g.lineStyle(2, col, 0.9).strokeCircle(b.cx, b.cy, 15);
      g.fillStyle(col, b.active ? 1 : 0.5).fillCircle(b.cx, b.cy, b.active ? 6 : 9);
      if (b.slot) { this.text(`bt${b.id}`, b.cx, b.cy - 26, String(b.slot), '#' + SLOT_COLORS[(b.slot - 1) % 5].toString(16).padStart(6, '0'), 10); usedTexts.add(`bt${b.id}`); }
      if (b.active) {
        this.arc(g, b.cx, b.cy, 19, -Math.PI / 2, -Math.PI / 2 + TAU * (b.timer / b.duration), 3, C.white, 0.9);
        this.halo(b.cx, b.cy, 38, col, 1);
      } else this.halo(b.cx, b.cy, 24, col, 0.35 + 0.15 * Math.sin(t * 3));
      if (sim.status === 'playing' && !b.slot && Math.hypot(sim.player.x - b.cx, sim.player.y - b.cy) < 56) prompt = { x: b.cx, y: b.cy - 28 };
    }
    // toggle levers
    for (const lv of pz.levers) {
      if (!sees(lv, dim)) { this.dashRect(g, { x: lv.cx - 14, y: lv.cy - 16, w: 28, h: 32 }, OP.tint, 0.3, t); continue; }
      lv.spin += ((lv.on ? 1 : -1) - lv.spin) * 0.25;
      const col = lv.on ? C.mint : C.amber;
      const hx = lv.cx + Math.sin(lv.spin * 0.9) * 13, hy = lv.cy + 2 - Math.cos(lv.spin * 0.9) * 15;
      g.fillStyle(0x0a0618, 1).fillRoundedRect(lv.cx - 14, lv.cy - 2, 28, 16, 4);
      g.lineStyle(2, col, 0.9).strokeRoundedRect(lv.cx - 14, lv.cy - 2, 28, 16, 4);
      g.lineStyle(4, col, 1).lineBetween(lv.cx, lv.cy + 6, hx, hy);
      g.fillStyle(col, 1).fillCircle(hx, hy, 4.5);
      this.halo(lv.cx, lv.cy, lv.on ? 40 : 26, col, lv.on ? 0.9 : 0.35 + 0.15 * Math.sin(t * 3));
      this.text(`lv${lv.id}`, lv.cx, lv.cy + 24, lv.on ? 'LEVER  ON' : 'LEVER  OFF', lv.on ? '#9dffd2' : '#ffd88a', 8, 0.9); usedTexts.add(`lv${lv.id}`);
      if (sim.status === 'playing' && Math.hypot(sim.player.x - lv.cx, sim.player.y - lv.cy) < 56) prompt = { x: lv.cx, y: lv.cy - 28 };
    }
    fx.prompt(prompt);

    // memory crystals
    for (const c of pz.crystals) {
      const col = CRYSTAL[c.color] || C.cyan;
      if (!sees(c, dim)) { this.dashRect(g, { x: c.cx - 12, y: c.cy - 16, w: 24, h: 32 }, OP.tint, 0.3, t); continue; }
      const rej = this.flash.get(c.id) || 0;
      if (rej > 0) this.flash.set(c.id, Math.max(0, rej - 0.04));
      const bob = Math.sin(t * 2 + c.cx) * 2;
      const x = c.cx, y = c.cy + bob;
      g.fillStyle(0x0a0618, 1).fillEllipse(c.cx, c.cy + 16, 26, 8);
      g.lineStyle(1, col, 0.5).strokeEllipse(c.cx, c.cy + 16, 26, 8);
      const pts = [{ x, y: y - 15 }, { x: x + 9, y }, { x, y: y + 15 }, { x: x - 9, y }];
      g.fillStyle(c.active ? col : 0x0d0a22, c.active ? 0.85 : 0.9).fillPoints(pts, true);
      g.lineStyle(2, col, c.active ? 1 : 0.7).strokePoints(pts, true);
      g.lineStyle(1, 0xffffff, c.active ? 0.8 : 0.25).lineBetween(x, y - 15, x, y + 15).lineBetween(x - 9, y, x + 9, y);
      if (c.slot) { this.text(`cr${c.id}`, c.cx, c.cy - 28, `ECHO ${c.slot}`, '#' + SLOT_COLORS[(c.slot - 1) % 5].toString(16).padStart(6, '0'), 8, 0.95); usedTexts.add(`cr${c.id}`); }
      if (c.active) {
        this.arc(g, c.cx, c.cy, 22, -Math.PI / 2, -Math.PI / 2 + TAU * (c.timer / c.linger), 3, col, 0.95);
        for (let k = 0; k < 4; k++) {
          const a = t * 2.4 + (k * TAU) / 4;
          gl.fillStyle(col, 0.9).fillCircle(c.cx + Math.cos(a) * 26, c.cy + Math.sin(a) * 12, 2.2);
        }
        this.halo(c.cx, c.cy, 46, col, 1);
      } else this.halo(c.cx, c.cy, 26, col, 0.3 + 0.12 * Math.sin(t * 3 + c.cx));
      if (rej > 0) {
        g.lineStyle(3, C.red, rej).strokeCircle(c.cx, c.cy, 18 + (1 - rej) * 12);
        gl.fillStyle(C.red, rej * 0.4).fillCircle(c.cx, c.cy, 24);
      }
    }

    // memory bridges
    for (const b of pz.bridges) {
      let a = this.bridgeAmt.get(b) ?? 0;
      a += ((b.active ? 1 : 0) - a) * 0.15;
      this.bridgeAmt.set(b, a);
      const r = b.rect;
      if (a < 0.03) { this.dashRect(g, r, C.amber, 0.28, t); continue; }
      // fading memory: flicker when a required memory is about to expire
      let remain = 999;
      for (const id of b.requires) {
        const o = pz.crystals.find((q) => q.id === id) || pz.buttons.find((q) => q.id === id);
        if (o) remain = Math.min(remain, o.timer);
      }
      const warn = b.active && remain < 80;
      const fl = warn ? (Math.floor(t * 12) % 2 ? 0.35 : 1) : 1;
      g.fillStyle(0x1a1330, 0.9 * a).fillRect(r.x, r.y, r.w, r.h);
      g.fillStyle(C.amber, 0.22 * a * fl).fillRect(r.x, r.y, r.w, r.h);
      for (let x = r.x; x < r.x + r.w; x += TILE) {
        g.lineStyle(1, C.amber, 0.5 * a * fl).lineBetween(x, r.y, x, r.y + r.h);
        const sh = (Math.sin(t * 3 + x * 0.05) + 1) / 2;
        g.fillStyle(0xffffff, 0.12 * sh * a).fillRect(x + 3, r.y + 3, TILE - 6, r.h - 6);
      }
      g.lineStyle(2, C.amber, 0.95 * a * fl).strokeRect(r.x, r.y, r.w, r.h);
      this.halo(r.x + r.w / 2, r.y + r.h / 2, Math.max(r.w, r.h) * 0.6, C.amber, 0.45 * a * fl);
    }

    // platforms (over the void)
    for (const p of pz.platforms) {
      const q = pos(p);
      if (!sees(p, dim)) { this.dashRect(g, { x: q.x, y: q.y, w: p.w, h: p.h }, OP.tint, 0.28, t); continue; }
      const horiz = Math.abs(p.b.x - p.a.x) >= Math.abs(p.b.y - p.a.y);
      g.lineStyle(1, P.tint, 0.2);
      if (p.orbit) g.strokeCircle(p.orbit.cx, p.orbit.cy, p.orbit.r);
      else this.dashed(g, p.a.x + p.w / 2, p.a.y + p.h / 2, p.b.x + p.w / 2, p.b.y + p.h / 2, 4, 6, 0);
      g.fillStyle(dim === 'B' ? 0x2a0b40 : 0x0b1a40, 1).fillRoundedRect(q.x + 1, q.y + 1, p.w - 2, p.h - 2, 8);
      g.lineStyle(2, P.tint, 0.95).strokeRoundedRect(q.x + 1, q.y + 1, p.w - 2, p.h - 2, 8);
      g.lineStyle(1, P.tint, 0.3).strokeRoundedRect(q.x + 6, q.y + 6, p.w - 12, p.h - 12, 5);
      const cx = q.x + p.w / 2, cy = q.y + p.h / 2;
      for (let i = -1; i <= 1; i++) {
        const o = (((t * 0.8 + i * 0.33) % 1) - 0.5) * 24;
        g.lineStyle(2, P.tint, 0.55);
        if (horiz) g.lineBetween(cx + o - 3, cy - 6, cx + o + 3, cy).lineBetween(cx + o + 3, cy, cx + o - 3, cy + 6);
      }
      this.halo(cx, cy, Math.max(p.w, p.h) * 0.8, P.tint, 0.35);
    }

    // movers: structures the Architect repositions while their plate is held
    for (const m of pz.movers) {
      const r = { x: m.x, y: m.y, w: m.w, h: m.h };
      if (!sees(m, dim)) { this.dashRect(g, r, OP.tint, 0.28, t); continue; }
      const home = { x: m.a.x, y: m.a.y, w: m.w, h: m.h }, away = { x: m.b.x, y: m.b.y, w: m.w, h: m.h };
      this.dashRect(g, m.prog < 0.5 ? away : home, P.tint, 0.22, t);
      this.dashed(g, m.a.x + m.w / 2, m.a.y + m.h / 2, m.b.x + m.w / 2, m.b.y + m.h / 2, 3, 6, t * 8);
      const moving = m.prog > 0.001 && m.prog < 0.999;
      const col = m.prog >= 0.999 ? C.mint : P.tint;
      if (m.solid) {
        g.fillStyle(0x0c1220, 1).fillRect(r.x, r.y, r.w, r.h);
        g.lineStyle(2, col, 0.95).strokeRect(r.x + 1, r.y + 1, r.w - 2, r.h - 2);
        g.lineStyle(2, C.amber, 0.5);
        for (let k = 8; k < r.h; k += 10) g.lineBetween(r.x + 3, r.y + k, r.x + r.w - 3, r.y + k);
      } else {
        g.fillStyle(0x0b1a40, 1).fillRoundedRect(r.x + 1, r.y + 1, r.w - 2, r.h - 2, 8);
        g.lineStyle(2, col, 0.95).strokeRoundedRect(r.x + 1, r.y + 1, r.w - 2, r.h - 2, 8);
        g.lineStyle(1, col, 0.35).strokeRoundedRect(r.x + 6, r.y + 6, r.w - 12, r.h - 12, 5);
      }
      this.halo(r.x + r.w / 2, r.y + r.h / 2, Math.max(r.w, r.h) * (moving ? 1 : 0.7), col, moving ? 0.6 : 0.3);
    }

    // doors
    for (const d of pz.doors) {
      const r = d.rect;
      const horizontal = r.w > r.h;
      if (!sees(d, dim)) { this.dashRect(g, r, OP.tint, 0.28, t); continue; }
      let a = this.doorAmt.get(d) ?? 0;
      a += ((d.open ? 1 : 0) - a) * 0.18;
      this.doorAmt.set(d, a);
      const col = d.latched ? C.cyan : d.cycle ? C.amber : dim === 'B' ? C.pink : C.purple;
      const len = horizontal ? r.w : r.h;
      const piece = (len / 2) * (1 - a);
      const draw = (x, y, w, h) => {
        if (w < 1 || h < 1) return;
        g.fillStyle(col, 0.3).fillRect(x, y, w, h);
        g.lineStyle(2, col, 1).strokeRect(x, y, w, h);
        for (let k = 0; k < (horizontal ? w : h); k += 8) {
          g.lineStyle(1, col, 0.35);
          if (horizontal) g.lineBetween(x + k, y, x + k, y + h);
          else g.lineBetween(x, y + k, x + w, y + k);
        }
        this.halo(x + w / 2, y + h / 2, Math.max(w, h) * 0.9 + 12, col, 0.4);
      };
      if (horizontal) { draw(r.x, r.y, piece, r.h); draw(r.x + r.w - piece, r.y, piece, r.h); }
      else { draw(r.x, r.y, r.w, piece); draw(r.x, r.y + r.h - piece, r.w, piece); }
      g.fillStyle(col, 1);
      if (horizontal) { g.fillRect(r.x, r.y, 3, r.h); g.fillRect(r.x + r.w - 3, r.y, 3, r.h); }
      else { g.fillRect(r.x, r.y, r.w, 3); g.fillRect(r.x, r.y + r.h - 3, r.w, 3); }
      if (d.latch) {
        const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
        g.lineStyle(2, col, 1 - a * 0.6).strokeRect(cx - 5, cy - 1, 10, 8);
        g.beginPath(); g.arc(cx, cy - 1, 4, Math.PI, 0); g.strokePath();
      }
      if (d.cycle && level.showCycles) {
        const rx = horizontal ? r.x - 14 : r.x + r.w / 2, ry = horizontal ? r.y + r.h / 2 : r.y - 14;
        this.cycleRing(g, rx, ry, d.cycle.period, (sim.tick + (d.cycle.phase || 0)) % d.cycle.period, [[d.cycle.open[0], d.cycle.open[1]]], C.mint, C.red);
      }
    }

    // lasers
    for (const l of pz.lasers) {
      const r = l.rect;
      const vertical = r.h >= r.w;
      const x1 = vertical ? r.x + r.w / 2 : r.x, y1 = vertical ? r.y : r.y + r.h / 2;
      const x2 = vertical ? r.x + r.w / 2 : r.x + r.w, y2 = vertical ? r.y + r.h : r.y + r.h / 2;
      if (!sees(l, dim)) { g.lineStyle(1, OP.tint, 0.3); this.dashed(g, x1, y1, x2, y2, 3, 7, (t * 10) % 10); continue; }
      const flick = 0.75 + 0.25 * Math.sin(t * 60);
      if (l.on) {
        g.lineStyle(14, C.red, 0.18 * flick).lineBetween(x1, y1, x2, y2);
        g.lineStyle(6, C.red, 0.5).lineBetween(x1, y1, x2, y2);
        g.lineStyle(2, C.white, 0.95).lineBetween(x1, y1, x2, y2);
        gl.lineStyle(18, C.red, 0.18 * flick).lineBetween(x1, y1, x2, y2);
      } else if (l.warn) {
        const on = Math.floor(t * 14) % 2 === 0;
        g.lineStyle(2, C.red, on ? 0.7 : 0.15).lineBetween(x1, y1, x2, y2);
      } else {
        g.lineStyle(1, C.mint, 0.35);
        this.dashed(g, x1, y1, x2, y2, 3, 7, 0);
      }
      const col = l.on ? C.red : l.warn ? 0xff9a3d : C.mint;
      for (const [ex, ey] of [[x1, y1], [x2, y2]]) {
        g.fillStyle(0x10131f, 1).fillCircle(ex, ey, 6);
        g.fillStyle(col, 1).fillCircle(ex, ey, 3);
        this.halo(ex, ey, l.on ? 20 : 12, col, 0.7);
      }
      if (l.cycle && level.showCycles) {
        const per = l.cycle.on + l.cycle.off;
        const rx = vertical ? x1 : x1 - 14, ry = vertical ? y1 - 14 : y1;
        this.cycleRing(g, Math.max(10, rx), Math.max(10, ry), per, (sim.tick + (l.cycle.phase || 0)) % per, [[0, l.cycle.on]], C.red, C.mint);
      }
    }

    // master loop clock
    if (level.clock) {
      const k = level.clock, cx = k.x * TILE, cy = k.y * TILE, R = 38;
      const u = (sim.tick % k.period) / k.period;
      g.fillStyle(0x03050f, 0.8).fillCircle(cx, cy, R + 6);
      g.lineStyle(1, P.tint, 0.5).strokeCircle(cx, cy, R + 6);
      this.arc(g, cx, cy, R, 0, TAU, 2, P.tint, 0.25);
      for (const w of k.windows) this.arc(g, cx, cy, R, -Math.PI / 2 + (w.from / k.period) * TAU, -Math.PI / 2 + (w.to / k.period) * TAU, 5, C.mint, 0.95);
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TAU - Math.PI / 2;
        g.lineStyle(1, P.tint, 0.4).lineBetween(cx + Math.cos(a) * (R - 5), cy + Math.sin(a) * (R - 5), cx + Math.cos(a) * R, cy + Math.sin(a) * R);
      }
      const ha = u * TAU - Math.PI / 2;
      g.lineStyle(2, C.white, 0.95).lineBetween(cx, cy, cx + Math.cos(ha) * (R - 4), cy + Math.sin(ha) * (R - 4));
      this.halo(cx + Math.cos(ha) * (R - 4), cy + Math.sin(ha) * (R - 4), 14, C.white, 0.7);
      this.text('clock', cx, cy + 14, 'LOOP', '#7dffb5', 8, 0.9);
      this.text('clock2', cx, cy - 12, k.windows[0].label, '#7dffb5', 7, 0.7);
      usedTexts.add('clock'); usedTexts.add('clock2');
    }

    // ghosts then player
    const hold = sim.tick;
    let jammed = false;
    sim.ghosts.forEach((gh, i) => {
      const p = pos(gh);
      const v = this.view(gh);
      const here = gh.dim === dim;
      const fade = Math.min(1, hold / 36) * (here ? 1 : 0.28);
      let col = level.slotColors ? SLOT_COLORS[(gh.slot - 1) % SLOT_COLORS.length] : C.ghost;
      const froz = gh.frozenLeft(sim.tick);
      const jam = froz && gh.windowAt(sim.tick)?.kind === 'jam';
      if (froz) col = jam ? 0xffb066 : 0x9fe8ff;
      if (jam) jammed = true;
      const chg = pz.chargeOf(gh);
      if (chg && here) { this.halo(p.x, p.y, 30 + 4 * Math.sin(t * 10), C.amber, 0.75 * Math.min(1, chg / 60)); }
      let glitch = null;
      if (gh.corrupt) {
        const secs = gh.glitchIn(sim.tick);
        const flicker = (sim.tick % 100) < 5 || (secs !== null && secs > 0 && secs < 1.2 && sim.tick % 6 < 2);
        glitch = { flicker, warn: secs !== null && secs > 0 && secs < 1.5, active: gh.glitching };
        if (gh.glitching && !v.glitched) { v.glitched = true; fx.onGlitch?.(p.x, p.y); }
        if (!gh.glitching) v.glitched = false;
        // phantom of where the recording says it SHOULD be: the tell-tale clue
        if (gh.glitching && here) {
          const raw = gh.recording.frame(sim.tick);
          g.lineStyle(1, 0xffffff, 0.35);
          this.dashed(g, raw.x, raw.y, p.x, p.y, 3, 4, (t * 20) % 7);
          g.lineStyle(1, col, 0.55).strokeRoundedRect(raw.x - 8, raw.y - 11, 16, 20, 6);
          this.halo(raw.x, raw.y, 16, col, 0.18);
        }
      }
      this.actor(p.x, p.y, gh.vx, gh.vy, v, col, 0.58 * fade, true, t, gh.ended, glitch);
      let txt = level.attemptLabels ? `ATTEMPT ${4808 + gh.slot}` : String(gh.slot);
      if (froz) {
        txt += `  ${jam ? 'JAMMED' : 'FROZEN'} ${(froz / 60).toFixed(1)}s`;
        const fc = jam ? 0xffb066 : 0x9fe8ff;
        g.lineStyle(2, fc, 0.85).strokeCircle(p.x, p.y, 17 + Math.sin(t * 6) * 1.5);
        this.halo(p.x, p.y, 28, fc, 0.45);
        if (jam && here) {
          for (let k = 0; k < 5; k++) {
            const yy = p.y - 16 + ((Math.floor(t * 40) * 7 + k * 9) % 32);
            g.lineStyle(1, 0xffd0a0, 0.75).lineBetween(p.x - 13, yy, p.x + 8 + ((k * 5 + Math.floor(t * 40)) % 7), yy);
          }
        }
      } else {
        const nx = gh.windows.find((w) => w.kind === 'jam' && w.from > sim.tick);
        if (nx && nx.from - sim.tick < 180) txt += `  STATIC IN ${((nx.from - sim.tick) / 60).toFixed(1)}s`;
      }
      this.label(i, p.x, p.y - 22, txt + (gh.corrupt ? ' !' : ''), gh.corrupt ? '#ffb347' : '#c9d8ff', level.attemptLabels ? 7 : 10, 0.8 * fade);
      if (glitch && glitch.warn && here) {
        // warning triangle
        const wy = p.y - 36 + Math.sin(t * 12) * 2;
        g.fillStyle(C.amber, 0.95).fillTriangle(p.x, wy - 7, p.x - 7, wy + 6, p.x + 7, wy + 6);
        g.fillStyle(0x1a0a00, 1).fillRect(p.x - 1, wy - 2, 2, 5).fillRect(p.x - 1, wy + 4, 2, 1.5);
        this.halo(p.x, wy, 18, C.amber, 0.7);
      }
    });
    if (jammed) {
      const fl = Math.floor(t * 14) % 3 === 0 ? 0.55 : 1;
      this.text('jam', WIDTH / 2, 12, 'SIGNAL STATIC', '#ffb066', 9, fl); usedTexts.add('jam');
    }
    // the facility AI: red ghost that copies the newest echo, plus a preview of what it is about to do
    const ai = sim.ai;
    if (ai?.present) {
      const p = pos(ai);
      const here = ai.dim === dim;
      g.lineStyle(1, C.red, 0.3);
      let prev = null;
      for (let k = 0; k <= 120; k += 8) {
        const q = ai.poseAt(sim.tick + k);
        if (!q) break;
        if (prev && here) this.dashed(g, prev.x, prev.y, q.x, q.y, 2, 4, (t * 20) % 6);
        prev = q;
      }
      this.actor(p.x, p.y, ai.vx, ai.vy, this.view(ai), C.red, 0.7 * (here ? 1 : 0.3), true, t, ai.ended, null);
      this.label(sim.ghosts.length, p.x, p.y - 22, 'AI', '#ff7088', 10, 0.95);
    }
    this.hideLabels(sim.ghosts.length + (ai?.present ? 1 : 0));
    if (sim.status !== 'dead') {
      const p = pos(sim.player);
      const pc = dim === 'B' ? 0xff9bf0 : dim === 'C' ? 0xa8ffcf : C.cyan;
      if (pz.chargeOf(sim.player)) this.halo(p.x, p.y, 32 + 4 * Math.sin(t * 10), C.amber, 0.8);
      this.actor(p.x, p.y, sim.player.vx, sim.player.vy, this.view(sim.player), pc, 1, false, t, false, null);
    }
    this.hideTexts('', usedTexts);
    for (const k of usedTexts) this.texts.get(k)?.setVisible(true);
  }

  cycleRing(g, cx, cy, period, u, windows, good, bad) {
    g.fillStyle(0x03050f, 0.85).fillCircle(cx, cy, 9);
    this.arc(g, cx, cy, 7, 0, TAU, 2, bad, 0.6);
    for (const [a, b] of windows) this.arc(g, cx, cy, 7, -Math.PI / 2 + (a / period) * TAU, -Math.PI / 2 + (b / period) * TAU, 2, good, 0.95);
    const ha = (u / period) * TAU - Math.PI / 2;
    g.fillStyle(0xffffff, 1).fillCircle(cx + Math.cos(ha) * 7, cy + Math.sin(ha) * 7, 1.8);
  }

  label(i, x, y, str, color, size, a) {
    let t = this.labels[i];
    if (!t) {
      t = this.scene.add.text(0, 0, str, { fontFamily: 'Orbitron, Rajdhani, monospace', fontSize: `${size}px`, color }).setOrigin(0.5).setDepth(12);
      this.labels[i] = t;
    }
    t.setText(str).setColor(color).setFontSize(size).setVisible(true).setPosition(x, y).setAlpha(a);
  }
  hideLabels(n) {
    for (let i = n; i < this.labels.length; i++) this.labels[i]?.setVisible(false);
  }

  actor(x, y, vx, vy, v, color, alpha, ghost, t, ended, glitch) {
    const g = this.gfx, gl = this.glow;
    const sp = Math.min(1, Math.hypot(vx, vy) / 150);
    if (sp > 0.08) { v.fx += (vx / (sp * 150) - v.fx) * 0.35; v.fy += (vy / (sp * 150) - v.fy) * 0.35; }
    v.phase += sp * 0.34;

    if (!v.last || Math.hypot(x - v.last.x, y - v.last.y) > 0.5 || v.trail.length === 0) {
      v.trail.push({ x, y });
      v.last = { x, y };
    }
    if (v.trail.length > (ghost ? 22 : 12)) v.trail.shift();
    for (let i = 0; i < v.trail.length; i++) {
      const k = (i + 1) / v.trail.length;
      gl.fillStyle(color, k * (ghost ? 0.22 : 0.12) * (alpha > 0 ? 1 : 0)).fillCircle(v.trail[i].x, v.trail[i].y, 3 + k * 6);
    }

    // corrupted echoes: chromatic split + jitter
    let jx = 0, jy = 0;
    if (glitch && (glitch.flicker || glitch.warn || glitch.active)) {
      const k = glitch.warn ? 3 : glitch.flicker ? 2.5 : 1.2;
      jx = (Math.random() - 0.5) * k;
      jy = (Math.random() - 0.5) * k * 0.5;
      if (glitch.flicker || glitch.warn) {
        this.body(x - 3, y, v, C.red, alpha * 0.4, ghost, sp, ended, t, true);
        this.body(x + 3, y, v, C.cyan, alpha * 0.4, ghost, sp, ended, t, true);
      }
    }
    if (glitch && glitch.flicker && Math.random() < 0.3) return; // dropped frame
    this.body(x + jx, y + jy, v, color, alpha, ghost, sp, ended, t, false);
    this.halo(x, y, ghost ? 22 : 26, color, ghost ? 0.5 * alpha : 0.7);
    if (glitch && glitch.active) {
      // scanline tear
      const ty = y - 10 + ((t * 40) % 20);
      g.lineStyle(1, C.white, 0.35 * alpha).lineBetween(x - 14, ty, x + 14, ty);
    }
  }

  body(x, y, v, color, alpha, ghost, sp, ended, t, ghostCopy) {
    const g = this.gfx;
    const bob = Math.sin(v.phase) * 1.6 * sp;
    const sq = 1 + Math.sin(v.phase * 2) * 0.05 * sp;
    const pulse = ended ? 0.85 + 0.15 * Math.sin(t * 3) : 1;
    const a = alpha * pulse;
    if (!ghostCopy) g.fillStyle(0x000000, 0.35 * (ghost ? 0.5 : 1)).fillEllipse(x, y + 9, 18, 7);
    const sw = Math.sin(v.phase) * 4 * sp;
    g.fillStyle(color, a * 0.9);
    g.fillCircle(x - 4 + v.fx * -sw * 0.5, y + 8 + sw * 0.6, 3.2);
    g.fillCircle(x + 4 + v.fx * sw * 0.5, y + 8 - sw * 0.6, 3.2);
    const w = 17 / sq, h = 19 * sq;
    g.fillStyle(ghost ? 0x2a4a9c : 0x0c2a44, a).fillRoundedRect(x - w / 2, y - h / 2 - 2 + bob, w, h, 6);
    g.lineStyle(2, ghost ? C.ghostEdge : color, a).strokeRoundedRect(x - w / 2, y - h / 2 - 2 + bob, w, h, 6);
    g.fillStyle(color, a * 0.35).fillRoundedRect(x - w / 2 + 3, y - h / 2 + 1 + bob, w - 6, h - 8, 4);
    g.fillStyle(0xffffff, a).fillRoundedRect(x - 5 + v.fx * 2.5, y - 8 + v.fy * 2 + bob, 10, 5, 2);
    g.fillStyle(0xffffff, a * 0.9).fillCircle(x, y + 2 + bob, 1.8);
  }
}

export { PLAYER_HALF };
