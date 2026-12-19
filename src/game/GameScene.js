import Phaser from 'phaser';
import { WIDTH, HEIGHT, DT, IN } from './constants.js';
import { Simulation } from './Simulation.js';
import { Renderer, C } from './Renderer.js';
import { LevelManager } from './LevelManager.js';
import { audio } from './Audio.js';

const DIM_COL = { A: 0x39f0ff, B: 0xff5ccf, C: 0x7dffb5 };
export class GameScene extends Phaser.Scene {
  constructor() {
    super('GameScene');
  }

  create() {
    this.ctrl = this.game.registry.get('controller');
    this.cameras.main.setBackgroundColor(C.bg);
    this.makeTextures();
    this.renderer = new Renderer(this);
    this.keys = this.input.keyboard.addKeys({
      up: 'UP', down: 'DOWN', left: 'LEFT', right: 'RIGHT', w: 'W', a: 'A', s: 'S', d: 'D',
      act: 'SPACE', e: 'E', commit: 'T', restart: 'R', undo: 'Z', pause: 'ESC', p: 'P', mute: 'M', dim: 'Q', tab: 'TAB',
    });
    this.input.keyboard.addCapture('UP,DOWN,LEFT,RIGHT,SPACE,TAB');
    this.touch = 0;
    this.paused = false;
    this.acc = 0;
    this.flash = 0;
    this.freeze = 0;
    this.deathTimer = 0;
    this.winTimer = 0;
    this.prev = new Map();
    this.dimFx = null;
    this.dimPulse = 0;

    // atmosphere
    this.dust = this.add.particles(0, 0, 'dot', {
      x: { min: 0, max: WIDTH }, y: { min: 0, max: HEIGHT }, lifespan: 6000,
      speedY: { min: -12, max: -3 }, speedX: { min: -4, max: 4 }, scale: { start: 0.25, end: 0 },
      alpha: { start: 0.35, end: 0 }, tint: [C.cyan, C.purple], frequency: 140, blendMode: 'ADD',
    }).setDepth(5);
    const mk = (tint, speed, life) => this.add.particles(0, 0, 'dot', {
      emitting: false, lifespan: life, speed: { min: speed * 0.3, max: speed }, scale: { start: 0.6, end: 0 },
      alpha: { start: 1, end: 0 }, tint, blendMode: 'ADD',
    }).setDepth(20);
    this.sparks = mk([C.cyan, C.white], 160, 600);
    this.ghostFx = mk([C.ghost, C.ghostEdge], 120, 900);
    this.redFx = mk([C.red, 0xff9a3d], 220, 700);
    this.goldFx = mk([C.mint, C.white, C.cyan, C.purple, C.amber], 300, 1400);
    this.glitchFx = mk([C.red, C.cyan, C.white], 180, 500);

    this.promptText = this.add.text(0, 0, '[SPACE]', { fontFamily: 'Orbitron, monospace', fontSize: '10px', color: '#ff9fd0' })
      .setOrigin(0.5).setDepth(22).setVisible(false);
    this.flashRect = this.add.rectangle(WIDTH / 2, HEIGHT / 2, WIDTH, HEIGHT, 0xffffff, 0).setDepth(30);
    this.scan = this.add.graphics().setDepth(31);
    this.vignette();

    this.api = {
      restartTimeline: () => this.doRestartTimeline(),
      restartLevel: () => this.doRestartLevel(),
      undo: () => this.doUndo(),
      commit: () => this.doCommit(),
      setPaused: (p) => { this.paused = p; },
      toggleDim: () => { this.dimPulse = 1; },
      begin: () => { this.paused = false; this.banner(`LEVEL ${this.levelId}`, this.level.name.toUpperCase()); },
      setTouch: (bits) => { this.touch = bits; },
    };
    this.ctrl.sceneReady(this);
  }

  makeTextures() {
    if (this.textures.exists('dot')) return;
    const g = this.make.graphics({ x: 0, y: 0, add: false });
    for (let i = 8; i >= 1; i--) g.fillStyle(0xffffff, 0.12 + (8 - i) * 0.1).fillCircle(8, 8, i);
    g.generateTexture('dot', 16, 16);
    g.destroy();
  }

  vignette() {
    const g = this.add.graphics().setDepth(25);
    for (let i = 0; i < 10; i++) {
      g.lineStyle(14, 0x000000, 0.045 * (10 - i)).strokeRect(-i * 4 + 4, -i * 4 + 4, WIDTH + i * 8 - 8, HEIGHT + i * 8 - 8);
    }
  }

  // ------------------------------------------------------------- level control
  loadLevel(id, startPaused = false) {
    this.levelId = id;
    this.level = LevelManager.get(id);
    this.sim = new Simulation(this.level);
    this.renderer.build(this.sim);
    this.prev.clear();
    this.acc = 0;
    this.freeze = 40;
    this.deathTimer = 0;
    this.winTimer = 0;
    this.finished = false;
    this.paused = startPaused;
    this.dimFx = null;
    this.sim.drain();
    this.ctrl.emitHud(this, true);
    if (!startPaused) this.banner(`LEVEL ${id}`, this.level.name.toUpperCase());
  }

  banner(title, sub) {
    const t = this.add.text(WIDTH / 2, HEIGHT / 2 - 10, title, { fontFamily: 'Orbitron, monospace', fontSize: '30px', color: '#39f0ff' }).setOrigin(0.5).setDepth(40).setAlpha(0);
    const s = this.add.text(WIDTH / 2, HEIGHT / 2 + 22, sub, { fontFamily: 'Orbitron, monospace', fontSize: '14px', color: '#c8a4ff' }).setOrigin(0.5).setDepth(40).setAlpha(0);
    this.tweens.add({ targets: [t, s], alpha: 1, duration: 300, yoyo: true, hold: 900, onComplete: () => { t.destroy(); s.destroy(); } });
    this.tweens.add({ targets: t, scale: { from: 0.8, to: 1.05 }, duration: 1500 });
  }

  doRestartTimeline() {
    if (!this.sim || this.sim.status === 'won') return;
    this.sim.restartTimeline();
    this.afterRewind();
  }
  doRestartLevel() {
    if (!this.sim) return;
    this.sim.restartLevel();
    this.afterRewind(true);
  }
  doUndo() {
    if (this.sim?.undoGhost()) { audio.play('rewind'); this.afterRewind(); }
  }
  doCommit() {
    if (!this.sim || this.paused || this.freeze > 0) return;
    this.sim.commit();
    this.handleEvents();
  }
  afterRewind(full = false) {
    this.prev.clear();
    this.renderer.views.clear();
    this.deathTimer = 0;
    this.dimFx = null;
    this.finished = false;
    this.freeze = 20;
    this.flash = 0.5;
    audio.play('rewind');
    this.sim.drain();
    this.ctrl.emitHud(this, true);
    if (full) this.banner(`LEVEL ${this.levelId}`, this.level.name.toUpperCase());
  }

  // ------------------------------------------------------------------ events
  shake(d, i) {
    if (audio.settings.shake) this.cameras.main.shake(d, i);
  }
  burst(em, x, y, n) { em.explode(n, x, y); }

  handleEvents() {
    for (const e of this.sim.drain()) {
      switch (e.type) {
        case 'button': audio.play('button'); this.burst(this.sparks, e.x, e.y, 14); this.shake(80, 0.002); break;
        case 'plate-on': audio.play('plateOn'); this.burst(e.ghost ? this.ghostFx : this.sparks, e.x, e.y, 10); break;
        case 'plate-off': audio.play('plateOff'); break;
        case 'door-open':
          if (e.cycle) { audio.play('cycle'); break; }
          audio.play('doorOpen'); this.burst(this.sparks, e.x, e.y, 18); this.shake(140, 0.003); break;
        case 'door-close': audio.play('doorClose'); break;
        case 'latch': audio.play('latch'); this.burst(this.goldFx, e.x, e.y, 24); this.shake(220, 0.005); break;
        case 'laser-on': audio.play('laserOn'); break;
        case 'dim-switch': audio.play('dim'); this.startDimFx(e.dim, e.x, e.y); this.shake(160, 0.004); break;
        case 'crystal': audio.play('crystal'); this.burst(this.goldFx, e.x, e.y, 22); this.shake(120, 0.003); break;
        case 'crystal-reject':
          audio.play('reject'); this.renderer.rejectFlash(e.id); this.burst(this.redFx, e.x, e.y, 10);
          this.ctrl.toast(e.why === 'slot' ? 'This memory belongs to a different echo' : 'This memory needs another crystal awake first');
          break;
        case 'charge': audio.play('crystal'); this.burst(this.goldFx, e.x, e.y, 14); break;
        case 'transfer': audio.play('bridgeOn'); this.burst(this.goldFx, e.x, e.y, 26); this.shake(120, 0.003); break;
        case 'crystal-off': audio.play('plateOff'); break;
        case 'bridge-on': audio.play('bridgeOn'); this.burst(this.goldFx, e.x, e.y, 30); this.shake(200, 0.004); break;
        case 'bridge-off': audio.play('bridgeOff'); break;
        case 'trap': audio.play('trap'); this.burst(this.redFx, e.x, e.y, 24); this.shake(260, 0.006); this.ctrl.toast('TRAP TRIGGERED'); break;
        case 'denied':
          audio.play('denied');
          this.ctrl.toast(e.why === 'full' ? 'No more echoes available - restart the timeline' : e.why === 'dim' ? 'Something solid blocks the other dimension' : 'Record a little longer first');
          break;
        case 'ghost-created':
          audio.play('ghost'); this.burst(this.ghostFx, e.x, e.y, 40); this.shake(260, 0.006);
          this.flashColor = 0x9ff6ff; this.flash = 0.7; this.freeze = 38; this.prev.clear(); this.renderer.views.clear();
          this.ctrl.toast(`Echo ${this.sim.ghosts.length} created`);
          break;
        case 'timeline-end': audio.play('timelineEnd'); this.flash = 0.9; break;
        case 'death':
          audio.play('death'); this.burst(this.redFx, e.x, e.y, 36); this.shake(300, 0.01);
          this.deathTimer = 0.9; this.ctrl.toast(e.reason === 'fell' ? 'Lost to the void' : 'Vaporised by a laser');
          break;
        case 'win':
          audio.play('win'); this.winTimer = 1.5;
          this.burst(this.goldFx, e.x, e.y, 90); this.shake(400, 0.008); this.flash = 0.5;
          this.cameras.main.zoomTo(1.08, 900, 'Sine.easeInOut');
          break;
        case 'observer-on': audio.play('plateOn'); this.burst(this.sparks, e.x, e.y, 14); break;
        case 'observer-off': audio.play('plateOff'); break;
        case 'mover-go': audio.play('cycle'); this.shake(120, 0.0025); break;
        case 'mover-done': audio.play('plateOn'); break;
        case 'lever': audio.play('button'); this.burst(this.sparks, e.x, e.y, 12); this.shake(70, 0.002); break;
        case 'seq-step': audio.play('plateOn'); this.burst(this.sparks, e.x, e.y, 10); this.ctrl.toast(`SEQUENCE ${e.step}/${e.of}`.trim()); break;
        case 'seq-fail': audio.play('reject'); this.burst(this.redFx, e.x, e.y, 14); this.ctrl.toast(e.late ? 'TOO SLOW - SEQUENCE RESET' : 'OUT OF SEQUENCE'); break;
        case 'seq-done': audio.play('latch'); this.burst(this.goldFx, e.x, e.y, 24); this.shake(160, 0.004); this.ctrl.toast('SEQUENCE COMPLETE'); break;
        case 'collapse-start': audio.play('trap'); this.shake(500, 0.006); this.ctrl.toast('THE FLOOR IS COLLAPSING'); break;
        case 'failed': this.ctrl.onFailed(); break;
        default:
      }
    }
  }

  // --------------------------------------------------------------------- loop
  readInput() {
    const k = this.keys;
    let b = this.touch;
    if (k.left.isDown || k.a.isDown) b |= IN.L;
    if (k.right.isDown || k.d.isDown) b |= IN.R;
    if (k.up.isDown || k.w.isDown) b |= IN.U;
    if (k.down.isDown || k.s.isDown) b |= IN.D;
    if (k.act.isDown || k.e.isDown) b |= IN.ACT;
    if (this.sim.dims && (k.dim.isDown || k.tab.isDown)) b |= IN.DIM;
    if (this.dimPulse > 0) { b |= IN.DIM; this.dimPulse--; }
    return b;
  }

  update(time, delta) {
    if (!this.sim) return;
    const k = this.keys;
    const J = Phaser.Input.Keyboard.JustDown;
    if (J(k.mute)) audio.toggleMute();
    if (J(k.pause) || J(k.p)) this.ctrl.requestPause();
    if (!this.paused) {
      if (J(k.commit)) this.doCommit();
      if (J(k.restart)) this.doRestartTimeline();
      if (J(k.undo)) this.doUndo();
    }

    // use real elapsed time (Phaser's smoothed delta can under-report on slow frames)
    const now = performance.now();
    const real = this.lastNow ? now - this.lastNow : delta;
    this.lastNow = now;
    const dt = Math.min(real, 100) / 1000;
    if (this.flash > 0) { this.flash = Math.max(0, this.flash - dt * 1.6); this.flashRect.setFillStyle(this.flashColor || 0x9ff6ff, this.flash * 0.5); }
    else this.flashRect.setFillStyle(0xffffff, 0);

    if (!this.paused) {
      if (this.freeze > 0) this.freeze -= dt * 60;
      else if (this.sim.status === 'playing') {
        this.acc += dt;
        let n = 0;
        while (this.acc >= DT && n++ < 8) {
          this.snapshot();
          const hadGhosts = this.sim.ghosts.length;
          this.sim.step(this.readInput());
          if (this.sim.player.vx || this.sim.player.vy) audio.play('step');
          this.handleEvents();
          this.acc -= DT;
          if (this.freeze > 0 || this.sim.ghosts.length !== hadGhosts) { this.acc = 0; break; }
          if (this.sim.status !== 'playing') break;
        }
      }
      if (this.sim.status === 'dead' && this.deathTimer > 0) {
        this.deathTimer -= dt;
        if (this.deathTimer <= 0) this.doRestartTimeline();
      }
      if (this.sim.status === 'won' && !this.finished) {
        this.winTimer -= dt;
        if (this.winTimer <= 0) { this.finished = true; this.cameras.main.setZoom(1); this.ctrl.onWin(this); }
      }
    }
    this.ctrl.emitHud(this);

    const alpha = this.sim.status === 'playing' && !this.paused && this.freeze <= 0 ? Math.min(1, this.acc / DT) : 1;
    const pos = (o) => {
      const p = this.prev.get(o);
      return p ? { x: p.x + (o.x - p.x) * alpha, y: p.y + (o.y - p.y) * alpha } : { x: o.x, y: o.y };
    };
    this.renderer.draw(this.sim, pos, time, {
      ghostAlpha: 1,
      onGlitch: (x, y) => { audio.play('glitch'); this.burst(this.glitchFx, x, y, 18); this.shake(120, 0.004); },
      prompt: (p) => {
        this.promptText.setVisible(!!p);
        if (p) this.promptText.setPosition(p.x, p.y + Math.sin(time / 200) * 2);
      },
    });
    // timeline-end warning pulse in last 5 seconds
    this.scan.clear();
    this.drawDimFx(dt);
    if (this.sim.status === 'playing' && this.sim.timeLeft < 5) {
      const a = (1 - this.sim.timeLeft / 5) * 0.25 * (0.6 + 0.4 * Math.sin(time / 90));
      this.scan.lineStyle(10, C.purple, a).strokeRect(0, 0, WIDTH, HEIGHT);
    }
  }

  // dimension-switch animation: expanding shock ring, tinted flash and tearing bars
  startDimFx(dim, x, y) {
    this.dimFx = { t: 0, dim, x, y, bars: Array.from({ length: 9 }, () => ({ y: Math.random() * HEIGHT, h: 4 + Math.random() * 18, dx: (Math.random() - 0.5) * 60 })) };
    this.flash = 0.55;
    this.flashColor = DIM_COL[dim] || 0x39f0ff;
    this.prev.clear();
    this.renderer.views.forEach((v) => (v.trail.length = 0));
  }
  drawDimFx(dt) {
    const f = this.dimFx;
    if (!f) return;
    f.t += dt / 0.6;
    if (f.t >= 1) { this.dimFx = null; return; }
    const col = DIM_COL[f.dim] || 0x39f0ff;
    const k = 1 - f.t;
    this.scan.lineStyle(4, col, k).strokeCircle(f.x, f.y, f.t * 520);
    this.scan.lineStyle(2, 0xffffff, k * 0.7).strokeCircle(f.x, f.y, f.t * 380);
    for (const b of f.bars) this.scan.fillStyle(col, k * 0.22).fillRect(b.dx * f.t, b.y, WIDTH, b.h * k);
  }

  snapshot() {
    const s = this.sim;
    const set = (o) => this.prev.set(o, { x: o.x, y: o.y });
    set(s.player);
    s.ghosts.forEach(set);
    s.puzzle.platforms.forEach(set);
  }
}
