import { IN, PLAYER_HALF, PLAYER_SPEED, PLAYER_SMOOTH, DT } from './constants.js';

// The live, controllable actor. Pure logic: movement + axis-separated collision.
export class Player {
  constructor(x, y) {
    this.isGhost = false;
    this.spawn(x, y);
  }
  spawn(x, y) {
    this.x = x;
    this.y = y;
    this.vx = 0;
    this.vy = 0;
    this.act = false;
    this.dim = 'A';
    this.dimHeld = false; // edge detection for the dimension key
  }
  // blocked(cx, cy) -> true if a player-sized box centred there hits a solid.
  update(input, blocked) {
    let tx = (input & IN.R ? 1 : 0) - (input & IN.L ? 1 : 0);
    let ty = (input & IN.D ? 1 : 0) - (input & IN.U ? 1 : 0);
    if (tx && ty) {
      tx *= Math.SQRT1_2;
      ty *= Math.SQRT1_2;
    }
    this.vx += (tx * PLAYER_SPEED - this.vx) * PLAYER_SMOOTH;
    this.vy += (ty * PLAYER_SPEED - this.vy) * PLAYER_SMOOTH;
    if (Math.abs(this.vx) < 0.5) this.vx = 0;
    if (Math.abs(this.vy) < 0.5) this.vy = 0;
    this.act = (input & IN.ACT) !== 0;

    // X axis then Y axis so the player slides along walls.
    const nx = this.x + this.vx * DT;
    if (!blocked(nx, this.y)) this.x = nx;
    else this.vx = 0;
    const ny = this.y + this.vy * DT;
    if (!blocked(this.x, ny)) this.y = ny;
    else this.vy = 0;
  }
}
export { PLAYER_HALF };
