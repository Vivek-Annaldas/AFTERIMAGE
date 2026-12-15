import Phaser from 'phaser';
import { WIDTH, HEIGHT } from './constants.js';
import { GameScene } from './GameScene.js';
import { LevelManager } from './LevelManager.js';

// Bridge between React UI and the Phaser scene. React never touches Phaser objects.
export class GameController {
  constructor(parent, handlers) {
    this.h = handlers; // { onHud, onWin, onFailed, onPause, onToast }
    this.pendingLevel = null;
    this.scene = null;
    this.lastHud = '';
    this.game = new Phaser.Game({
      type: Phaser.AUTO,
      parent,
      width: WIDTH,
      height: HEIGHT,
      backgroundColor: '#03040c',
      scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
      render: { antialias: true, powerPreference: 'high-performance' },
      scene: [GameScene],
    });
    this.game.registry.set('controller', this);
    if (typeof window !== 'undefined') window.__afterimage = this; // debug / test hook
    this.onBlur = () => this.h.onPause?.();
    window.addEventListener('blur', this.onBlur);
  }

  sceneReady(scene) {
    this.scene = scene;
    if (this.pendingLevel) this.startLevel(this.pendingLevel, this.pendingPaused);
  }
  startLevel(id, startPaused = false) {
    this.pendingLevel = id;
    this.pendingPaused = startPaused;
    if (this.scene) this.scene.loadLevel(id, startPaused);
  }
  get api() { return this.scene?.api; }
  requestPause() { this.h.onPause?.(); }
  toast(msg) { this.h.onToast?.(msg); }
  onFailed() { this.h.onFailed?.(); }

  onWin(scene) {
    const sim = scene.sim;
    const seconds = sim.totalTicks / 60;
    const res = LevelManager.complete(scene.levelId, seconds, sim.timelines);
    this.h.onWin?.({ level: scene.levelId, seconds, timelines: sim.timelines, par: scene.level.par, ...res });
  }

  emitHud(scene, force = false) {
    const s = scene.sim;
    const hud = {
      level: scene.levelId,
      name: scene.level.name,
      timeLeft: s.timeLeft,
      tick: s.tick,
      ghosts: s.ghosts.length,
      maxGhosts: scene.level.maxGhosts,
      timeline: s.timelines,
      status: s.status,
      hint: scene.level.hints[Math.min(s.ghosts.length, scene.level.hints.length - 1)],
      elapsed: s.totalTicks / 60,
      dims: s.dims,
      dim: s.player.dim,
    };
    const key = `${hud.timeLeft.toFixed(1)}|${hud.ghosts}|${hud.status}|${hud.level}|${hud.timeline}|${hud.dim}`;
    if (force || key !== this.lastHud) {
      this.lastHud = key;
      this.h.onHud?.(hud);
    }
  }

  destroy() {
    window.removeEventListener('blur', this.onBlur);
    this.game.destroy(true);
  }
}
