// Records the player's state every simulation tick and freezes it into an
// immutable Recording that ghosts can replay by tick index (timestamp).
export class Recording {
  constructor(x, y, vx, vy, act, dim) {
    this.x = Float32Array.from(x);
    this.y = Float32Array.from(y);
    this.vx = Float32Array.from(vx);
    this.vy = Float32Array.from(vy);
    this.act = Uint8Array.from(act);
    this.dim = Uint8Array.from(dim || act.map(() => 0));
    this.length = this.x.length;
    Object.freeze(this);
  }
  // Frame for a given tick; after the recording ends the echo holds its last pose.
  frame(tick) {
    const i = tick < this.length ? tick : this.length - 1;
    return {
      x: this.x[i],
      y: this.y[i],
      vx: tick < this.length ? this.vx[i] : 0,
      vy: tick < this.length ? this.vy[i] : 0,
      act: tick < this.length ? this.act[i] === 1 : false,
      dim: 'ABC'[this.dim[i]] || 'A',
      ended: tick >= this.length,
    };
  }
}

export class TimelineRecorder {
  constructor() {
    this.reset();
  }
  reset() {
    this.x = [];
    this.y = [];
    this.vx = [];
    this.vy = [];
    this.act = [];
    this.dim = [];
  }
  get length() {
    return this.x.length;
  }
  record(x, y, vx, vy, act, dim = 'A') {
    this.x.push(x);
    this.y.push(y);
    this.vx.push(vx);
    this.vy.push(vy);
    this.act.push(act ? 1 : 0);
    this.dim.push(Math.max(0, 'ABC'.indexOf(dim)));
  }
  // Freeze into a Recording and clear the buffer so it can never be reused/duplicated.
  finish() {
    const rec = new Recording(this.x, this.y, this.vx, this.vy, this.act, this.dim);
    this.reset();
    return rec;
  }
}
