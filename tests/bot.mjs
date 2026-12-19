// Generator-based bot. Every helper yields one input bitmask per simulation tick (or
// the string 'commit'). The SAME scripts drive the headless Simulation (node) and the
// real Phaser scene in the browser, so what passes here passes in the game.
import { IN } from '../src/game/constants.js';

export const T = 32;

// drive one generator against a simulation (headless)
export function runTimeline(sim, gen) {
  for (let r = gen.next(); !r.done; r = gen.next()) {
    if (r.value === 'commit') sim.commit();
    else sim.step(r.value);
  }
}

export function makeBot(getSim) {
  const sim = () => getSim();
  const p = () => sim().player;
  const ok = () => sim().status === 'playing';
  const pz = () => sim().puzzle;
  const door = (id) => pz().doors.find((d) => d.id === id);
  const laser = (id) => pz().lasers.find((l) => l.id === id);
  const crystal = (id) => pz().crystals.find((c) => c.id === id);
  const bridge = (id) => pz().bridges.find((b) => b.id === id);

  function* go(tx, ty, tol = 4, max = 1200) {
    const X = tx * T, Y = ty * T;
    for (let i = 0; i < max && ok(); i++) {
      const dx = X - p().x, dy = Y - p().y;
      if (Math.abs(dx) <= tol && Math.abs(dy) <= tol && Math.hypot(p().vx, p().vy) < 40) break;
      let inp = 0;
      if (dx > tol) inp |= IN.R; else if (dx < -tol) inp |= IN.L;
      if (dy > tol) inp |= IN.D; else if (dy < -tol) inp |= IN.U;
      yield inp;
    }
  }
  function* path(pts, tol) { for (const [x, y] of pts) yield* go(x, y, tol); }
  function* wait(n) { for (let i = 0; i < n && ok(); i++) yield 0; }
  function* waitUntil(fn, max = 900) { for (let i = 0; i < max && ok() && !fn(); i++) yield 0; }
  function* press(n) { for (let i = 0; i < n && ok(); i++) yield IN.ACT; }
  function* commit() { yield* wait(4); yield 'commit'; }
  // flip dimension: press the key for one tick, release for one
  function* flip() { if (ok()) { yield IN.DIM; yield 0; } }
  // wait until the pulsing laser is dark and stays dark for `margin` more ticks
  function* laserWindow(id, margin = 45) {
    const l = laser(id);
    yield* waitUntil(() => !pz().cycleOn(l, sim().tick) && !pz().cycleOn(l, sim().tick + margin) && !l.on, 900);
  }
  // wait until the cycling door has just opened and will stay open `margin` more ticks
  function* doorWindow(id, margin = 30) {
    const d = door(id);
    yield* waitUntil(() => d.open && pz().doorCycleOpen(d, sim().tick + margin), 900);
  }
  return { sim, p, ok, pz, door, laser, crystal, bridge, go, path, wait, waitUntil, press, commit, flip, laserWindow, doorWindow };
}

// ------------------------------------------------------------------ scripts
// Each entry: array of generator functions, one per timeline (last one wins).
export const SCRIPTS = {
  1: (b) => [
    function* () { yield* b.path([[7.5, 6.5], [8.5, 3.5]]); yield* b.commit(); },
    function* () { yield* b.path([[10.5, 6.5], [12.5, 6.5], [21.5, 6.5]]); yield* b.wait(30); },
  ],
  2: (b) => [
    function* () { yield* b.path([[2.5, 6.5]]); yield* b.wait(170); yield* b.press(6); yield* b.commit(); },
    function* () {
      yield* b.path([[5.5, 7.5], [19.5, 6.5]]);
      yield* b.waitUntil(() => b.door('d1').open, 600);
      yield* b.path([[22.5, 6.5]], 6); yield* b.wait(30);
    },
  ],
  3: (b) => {
    const toX = function* () {
      yield* b.path([[2.5, 7.5], [8.5, 7.5]]);
      yield* b.waitUntil(() => b.door('dX').open, 600);
    };
    return [
      function* () { yield* b.path([[2.5, 7.5], [7.5, 7.5], [7.5, 3.5]]); yield* b.commit(); },
      function* () { yield* toX(); yield* b.path([[10.5, 7.5], [11, 2.5], [13.5, 2.5]]); yield* b.commit(); },
      function* () {
        yield* toX();
        yield* b.path([[10.5, 7.5], [11, 11.5], [13.5, 11.5]]);
        yield* b.waitUntil(() => b.door('dY').open, 900);
        yield* b.path([[15.5, 10.5], [15.5, 7], [17.5, 7], [22.5, 7]], 6); yield* b.wait(30);
      },
    ];
  },
  4: (b) => {
    const cross = function* () {
      yield* b.path([[2.5, 2.5]], 6);
      yield* b.path([[2.5, 6.5], [7.5, 6.5]]);
      const f = b.pz().platforms[0];
      yield* b.waitUntil(() => f.x <= 257 && f.y === 160, 600);
      yield* b.go(f.x / T + 1, 6.5, 6);
      yield* b.waitUntil(() => f.x >= 12 * T - 1, 600);
      yield* b.go(14.5, 6.5, 5);
      yield* b.go(15.5, 6.5, 5);
      yield* b.laserWindow('L1');
      yield* b.go(17.5, 6.5, 6);
    };
    return [
      function* () { yield* b.path([[2.5, 2.5], [5.5, 2.5]]); yield* b.commit(); },
      function* () { yield* cross(); yield* b.path([[18.5, 3.5]]); yield* b.commit(); },
      function* () {
        yield* cross();
        yield* b.go(19.5, 6.5, 5);
        yield* b.waitUntil(() => b.door('d1').open, 300);
        yield* b.go(20.5, 6.5, 5);
        yield* b.waitUntil(() => !b.laser('L2').on, 600);
        yield* b.go(22.5, 6.5, 6); yield* b.wait(30);
      },
    ];
  },
  5: (b) => {
    const toDoor = function* () {
      yield* b.path([[3.5, 7.5], [7.5, 7.5]]);
      yield* b.waitUntil(() => b.door('d1').open, 600);
      yield* b.path([[9.5, 7]], 5);
    };
    const toLaser = function* () {
      yield* b.path([[11, 7], [15.5, 7]], 5);
      yield* b.laserWindow('L1');
      yield* b.go(17.5, 7, 6);
    };
    return [
      function* () { yield* b.path([[2.5, 2.5]]); yield* b.press(10); yield* b.path([[2.5, 11.5], [5.5, 11.5]]); yield* b.commit(); },
      function* () { yield* toDoor(); yield* b.path([[10.5, 2.5], [12.5, 2.5]]); yield* b.commit(); },
      function* () { yield* toDoor(); yield* toLaser(); yield* b.path([[17.5, 11.5], [19.5, 11.5]]); yield* b.commit(); },
      function* () {
        yield* toDoor(); yield* toLaser();
        yield* b.go(20.5, 7, 5);
        yield* b.waitUntil(() => b.door('dE').open, 900);
        yield* b.go(22.5, 7, 6); yield* b.wait(30);
      },
    ];
  },
  6: (b) => {
    // west half: walk in A past the B-only beam, then slip to B at the door
    const toDoorB = function* () {
      yield* b.path([[4.5, 10], [4.5, 7]], 5);
      yield* b.flip();
      yield* b.go(5.5, 7, 4);
      yield* b.waitUntil(() => b.door('DB').open, 600);
      yield* b.path([[7.5, 7], [9.5, 7]], 5);
    };
    return [
      // echo 1 holds the A-only plate
      function* () { yield* b.path([[2.5, 3.5]]); yield* b.commit(); },
      // echo 2 holds the B-only plate on the far side of door DB
      function* () { yield* toDoorB(); yield* b.path([[10.5, 2.5]]); yield* b.commit(); },
      // present: B through the door, A across the ferry, through D2 to the exit
      function* () {
        yield* toDoorB();
        yield* b.flip();
        yield* b.go(9.5, 7, 4);
        const f = b.pz().platforms[0];
        yield* b.waitUntil(() => f.x <= 11 * T + 1 && f.y === 160, 900);
        yield* b.go(f.x / T + 1, 6.5, 6);
        yield* b.waitUntil(() => f.x >= 13 * T - 1, 900);
        yield* b.go(15.5, 6.5, 5);
        yield* b.waitUntil(() => b.door('D2').open, 300);
        yield* b.path([[17.5, 7], [19.5, 7], [22.5, 7]], 6); yield* b.wait(30);
      },
    ];
  },
  7: (b) => {
    const toD1 = function* () {
      yield* b.path([[3.5, 7.5], [7.5, 7.5]]);
      yield* b.waitUntil(() => b.door('D1').open, 600);
      yield* b.path([[9.5, 7]], 5);
    };
    return [
      function* () { yield* b.path([[2.5, 3.5]]); yield* b.commit(); },
      // slot 2 is displaced +3 tiles east: stand 3 tiles WEST of plate S2
      function* () { yield* toD1(); yield* b.path([[9.5, 10.5]]); yield* b.wait(40); yield* b.commit(); },
      function* () {
        yield* toD1();
        yield* b.path([[13.5, 7]], 5);
        yield* b.waitUntil(() => b.door('E').open, 900);
        yield* b.path([[15.5, 7], [17.5, 7], [22.5, 7]], 6); yield* b.wait(30);
      },
    ];
  },
  8: (b) => {
    // ghost run: bottom corridor -> cycling door -> ferry -> plate A (and optionally beyond)
    const toA = function* () {
      yield* b.path([[7.5, 11.5]], 5);
      yield* b.doorWindow('CD1', 40);
      yield* b.go(10.5, 11.5, 5);
      const f = b.pz().platforms[0];
      yield* b.waitUntil(() => f.x <= 12 * T + 1, 900);
      yield* b.go(f.x / T + 1, 11.5, 6);
      yield* b.waitUntil(() => f.x >= 14 * T - 1, 900);
      yield* b.path([[16.5, 11.5], [18.5, 11.5]], 5);
    };
    const toB = function* () {
      yield* toA();
      yield* b.path([[21.5, 11.5], [21.5, 9.5]], 5);
      yield* b.doorWindow('CD2', 40);
      yield* b.go(21.5, 6.5, 5);
    };
    const toC = function* () {
      yield* toB();
      yield* b.go(21.5, 4.5, 5);
      yield* b.laserWindow('LC2', 40);
      yield* b.go(21.5, 2.5, 5);
    };
    return [
      function* () { yield* toA(); yield* b.commit(); },
      function* () { yield* toB(); yield* b.commit(); },
      function* () { yield* toC(); yield* b.commit(); },
      function* () {
        yield* b.path([[2.5, 7.5], [2.5, 2.5], [5.5, 2.5]], 5);
        yield* b.laserWindow('LC1', 45);
        yield* b.path([[8, 2.5], [12, 3.5]], 5);
        yield* b.waitUntil(() => b.door('E').open, 1500);
        yield* b.path([[12, 7.5]], 6); yield* b.wait(30);
      },
    ];
  },
  9: (b) => {
    const cross1 = function* () {
      yield* b.path([[6.5, 7]], 5);
      yield* b.waitUntil(() => b.bridge('b1').active, 900);
      yield* b.path([[9, 7], [11.5, 7]], 6);
    };
    return [
      function* () { yield* b.path([[3.5, 3.5]]); yield* b.wait(40); yield* b.press(6); yield* b.commit(); },
      function* () {
        yield* b.path([[3.5, 10.5]]);
        yield* b.waitUntil(() => b.crystal('cA').active, 900);
        yield* b.wait(5); yield* b.press(6); yield* b.commit();
      },
      function* () {
        yield* cross1();
        yield* b.path([[12.5, 3.5]], 5);
        yield* b.press(6); yield* b.commit();
      },
      function* () {
        yield* cross1();
        yield* b.go(14.5, 7, 5);
        yield* b.waitUntil(() => b.bridge('b2').active, 900);
        yield* b.path([[17, 7], [19.5, 7]], 6);
        yield* b.waitUntil(() => !b.laser('LX').on, 300);
        yield* b.path([[22.5, 7]], 6); yield* b.wait(30);
      },
    ];
  },
  10: (b) => {
    const cross = function* () {
      yield* b.path([[6.5, 7]], 5);
      yield* b.waitUntil(() => b.bridge('B1').active, 900);
      yield* b.path([[9, 7], [11.5, 7]], 6);
    };
    return [
      // echo 1: slip to B and press the rift switch
      function* () {
        yield* b.flip();
        yield* b.path([[2.5, 3.2]], 5);
        yield* b.press(6); yield* b.commit();
      },
      // echo 2 (unstable, lands 3 tiles SOUTH): stand 3 tiles north of the crystal
      function* () {
        yield* b.path([[3.5, 2.5]], 5);
        yield* b.waitUntil(() => b.pz().isActive('RS'), 900);
        yield* b.wait(60); yield* b.press(8); yield* b.wait(10); yield* b.commit();
      },
      // echo 3: cross the bridge, slip to B and hold the B-only plate
      function* () {
        yield* cross();
        yield* b.path([[12.5, 4.5]], 5);
        yield* b.flip();
        yield* b.path([[12.5, 2.5]], 5); yield* b.wait(10); yield* b.commit();
      },
      // present: cross, through the door in A, time the beam, shut the core down
      function* () {
        yield* cross();
        yield* b.path([[13.5, 7]], 5);
        yield* b.waitUntil(() => b.door('D3').open, 900);
        yield* b.path([[16.5, 7]], 5);
        yield* b.laserWindow('LC', 45);
        yield* b.path([[19.5, 7], [22.5, 7]], 6); yield* b.wait(30);
      },
    ];
  },
  11: (b) => [
    // echo 1: hold plate A
    function* () { yield* b.path([[3.5, 2.5]], 5); yield* b.wait(10); yield* b.commit(); },
    // echo 2: hold plate C
    function* () { yield* b.path([[7.5, 11.5]], 5); yield* b.wait(10); yield* b.commit(); },
    // echo 3 (the LAST lesson): stand where the AI's mirror lands on sensor X
    function* () { yield* b.path([[3.5, 10.5]], 5); yield* b.wait(10); yield* b.commit(); },
    // present: through the gate, beam is off while AI stands on X
    function* () {
      yield* b.path([[10.5, 7]], 5);
      yield* b.waitUntil(() => b.door('G').open, 900);
      yield* b.path([[13.5, 7]], 5);
      yield* b.waitUntil(() => !b.laser('LR').on, 600);
      yield* b.path([[17, 7], [22.5, 7]], 6); yield* b.wait(30);
    },
  ],
  12: (b) => {
    const op = () => b.pz().platforms[0];
    const ride = function* () {
      yield* b.go(8.3, 7, 6);
      yield* b.waitUntil(() => op().x / 32 < 8.9, 900);
      for (let i = 0; i < 14; i++) yield 2; // IN.R
      yield* b.waitUntil(() => op().x / 32 > 13.1, 900);
      for (let i = 0; i < 80 && b.p().x / 32 < 15.7; i++) yield 2;
    };
    return [
      // echo 1: reality C, hold the C-only plate
      function* () { yield* b.flip(); yield* b.flip(); yield* b.path([[3.5, 2.5]], 5); yield* b.wait(10); yield* b.commit(); },
      // echo 2: reality B, cross the missing wall, ride, hold the B-only plate
      function* () {
        yield* b.flip();
        yield* b.path([[8.3, 7]], 6);
        yield* ride();
        yield* b.path([[16.5, 10.5]], 5); yield* b.wait(10); yield* b.commit();
      },
      // present: same crossing in B, through D2, back to A, through the A-only door
      function* () {
        yield* b.flip();
        yield* b.path([[8.3, 7]], 6);
        yield* ride();
        yield* b.path([[16.5, 7]], 5);
        yield* b.waitUntil(() => b.door('D2').open, 900);
        yield* b.path([[19.5, 7]], 5);
        yield* b.flip(); yield* b.flip(); // B > C > A
        yield* b.waitUntil(() => b.door('DX').open, 600);
        yield* b.path([[22.5, 7]], 6); yield* b.wait(30);
      },
    ];
  },
  13: (b) => [
    // echo 1: hold P1 so door 1 stays open
    function* () { yield* b.path([[5.5, 11.5]], 5); yield* b.wait(10); yield* b.commit(); },
    // echo 2: charge at the pylon, run east, hand off, press the button, hold plate PX
    function* () {
      yield* b.path([[2.5, 3.5]], 4);
      yield* b.press(10);
      yield* b.path([[8.5, 7]], 5);
      yield* b.waitUntil(() => b.door('D1').open, 600);
      yield* b.path([[10.5, 7]], 4);
      yield* b.path([[10.5, 11.5]], 4);
      yield* b.press(10);
      yield* b.path([[12.5, 11.5]], 5); yield* b.wait(10); yield* b.commit();
    },
    // echo 3: wait mid-room for the hand-off, then carry the charge to the charged plate
    function* () {
      yield* b.path([[8.5, 7]], 5);
      yield* b.waitUntil(() => b.door('D1').open, 600);
      yield* b.path([[10.5, 7]], 4);
      yield* b.waitUntil(() => b.pz().chargeOf(b.p()) > 0, 900);
      yield* b.path([[14.5, 2.5]], 5); yield* b.wait(10); yield* b.commit();
    },
    // present
    function* () {
      yield* b.path([[8.5, 7]], 5);
      yield* b.waitUntil(() => b.door('D1').open, 600);
      yield* b.path([[14.5, 7]], 5);
      yield* b.waitUntil(() => b.door('D2').open, 900);
      yield* b.path([[17.5, 7]], 5);
      yield* b.laserWindow('LE', 45);
      yield* b.path([[19.5, 7], [22.5, 7]], 6); yield* b.wait(30);
    },
  ],
  14: (b) => {
    const cross = function* () {
      yield* b.path([[1.5, 7], [8.5, 7]], 5);
      yield* b.waitUntil(() => b.bridge('b1').active, 1200);
      yield* b.path([[15.5, 7]], 6);
    };
    return [
      // echo 1 (frozen at the start): wake crystal 1
      function* () { yield* b.path([[3.5, 3.5]], 5); yield* b.wait(5); yield* b.press(50); yield* b.commit(); },
      // echo 2: wait until crystal 1 will glow, then dash into the zone and wake crystal 2
      function* () {
        yield* b.waitUntil(() => b.pz().isActive('cA') || b.sim().tick > 380, 600);
        yield* b.waitUntil(() => b.sim().tick >= 470, 600);
        yield* b.path([[3.5, 10.5]], 5);
        yield* b.press(30); yield* b.commit();
      },
      // echo 3: cross, slip to B, hold the B plate
      function* () {
        yield* cross();
        yield* b.path([[18.5, 3.5]], 5);
        yield* b.flip();
        yield* b.path([[18.5, 2.5]], 5); yield* b.wait(10); yield* b.commit();
      },
      // echo 4: cross, hold the A plate
      function* () { yield* cross(); yield* b.path([[18.5, 10.5]], 5); yield* b.wait(10); yield* b.commit(); },
      // present
      function* () {
        yield* cross();
        yield* b.path([[19.5, 7]], 5);
        yield* b.waitUntil(() => !b.laser('LX').on, 900);
        yield* b.path([[22.5, 7]], 6); yield* b.wait(30);
      },
    ];
  },
  15: (b) => {
    const cross = function* () {
      yield* b.path([[1.5, 7], [8.3, 7]], 5);
      yield* b.waitUntil(() => b.bridge('b1').active, 1200);
      yield* b.path([[10.5, 7]], 5);
      yield* b.laserWindow('LC', 45);
      yield* b.path([[15.6, 7]], 6);
    };
    return [
      // echo 1: reality C, hold the C-only plate
      function* () { yield* b.flip(); yield* b.flip(); yield* b.path([[2.5, 2.5]], 5); yield* b.wait(10); yield* b.commit(); },
      // echo 2: wake the memory crystal (A)
      function* () { yield* b.path([[3.5, 6.5]], 5); yield* b.wait(5); yield* b.press(20); yield* b.commit(); },
      // echo 3: cross, slip to B, hold the B plate
      function* () {
        yield* cross();
        yield* b.flip();
        yield* b.path([[16.5, 2.5]], 5); yield* b.wait(10); yield* b.commit();
      },
      // echo 4 (the LAST lesson for the AI): stand at the mirror of the sensor
      function* () { yield* b.path([[4.5, 10.5]], 5); yield* b.wait(10); yield* b.commit(); },
      // present
      function* () {
        yield* cross();
        yield* b.flip();
        yield* b.path([[17.5, 7], [19.5, 7]], 5);
        yield* b.waitUntil(() => !b.laser('LR').on && b.door('DC').open, 900);
        yield* b.path([[22.5, 7]], 6); yield* b.wait(30);
      },
    ];
  },
  16: (b) => {
    const toDoor = function* () {
      yield* b.path([[7.5, 7]], 5);
      yield* b.waitUntil(() => b.door('D1').open, 600);
      yield* b.path([[9.5, 7]], 5);
    };
    return [
      // echo 1: hold PM so door 1 stays open
      function* () { yield* b.path([[5.5, 11.5]], 5); yield* b.wait(10); yield* b.commit(); },
      // echo 2 (jammed: everything it does lands 5s late): take pad 1
      function* () { yield* toDoor(); yield* b.path([[10.5, 2.5]], 5); yield* b.wait(10); yield* b.commit(); },
      // echo 3: wait until pad 1 is lit, then take pad 2
      function* () {
        yield* toDoor();
        yield* b.path([[10.5, 7]], 5);
        yield* b.waitUntil(() => b.pz().isActive('P1'), 900);
        yield* b.path([[10.5, 11.5]], 5); yield* b.wait(10); yield* b.commit();
      },
      // present: wait for pad 2, cross the first beam, take pad 3, then time the last beam
      function* () {
        yield* toDoor();
        yield* b.path([[12.5, 7]], 5);
        yield* b.waitUntil(() => b.pz().isActive('P2'), 900);
        yield* b.laserWindow('LG', 60);
        yield* b.path([[17.5, 6.5]], 5);
        yield* b.waitUntil(() => b.door('DS').open, 300);
        yield* b.laserWindow('LE', 50);
        yield* b.path([[22.5, 7]], 6); yield* b.wait(30);
      },
    ];
  },
  17: (b) => {
    // cross: wait for the near half, stand in the overlap, wait for the swap, walk off the far half
    const cross = function* () {
      yield* b.path([[1.5, 7], [8.5, 7]], 5);
      yield* b.waitUntil(() => b.bridge('b1').active, 1200);
      yield* b.go(12, 7, 5);
      yield* b.waitUntil(() => b.bridge('b2').active, 1200);
      yield* b.path([[16.5, 7]], 5);
    };
    return [
      // echo 1: flip the lever early (raises the near half)
      function* () { yield* b.path([[3.5, 2.5]], 4); yield* b.press(10); yield* b.commit(); },
      // echo 2: wait, then flip it back at t=400 (swaps the halves)
      function* () {
        yield* b.path([[3.5, 2.5]], 4);
        yield* b.waitUntil(() => b.sim().tick >= 400, 900);
        yield* b.press(10); yield* b.commit();
      },
      // echo 3: cross, slip into B, hold the B-only plate
      function* () { yield* cross(); yield* b.flip(); yield* b.path([[20.5, 2.5]], 5); yield* b.wait(10); yield* b.commit(); },
      // echo 4: cross, hold the A-only plate
      function* () { yield* cross(); yield* b.path([[20.5, 11.5]], 5); yield* b.wait(10); yield* b.commit(); },
      // present
      function* () {
        yield* cross();
        yield* b.path([[19.5, 7]], 5);
        yield* b.waitUntil(() => b.door('DX').open, 600);
        yield* b.path([[22.5, 7]], 6); yield* b.wait(30);
      },
    ];
  },
  18: (b) => {
    const toDoor = function* () {
      yield* b.path([[7.5, 7]], 5);
      yield* b.waitUntil(() => b.door('D1').open, 900);
      yield* b.path([[9.5, 7]], 5);
    };
    return [
      // echoes 1+2: hold the two plates of stage 1
      function* () { yield* b.path([[3.5, 2.5]], 5); yield* b.wait(10); yield* b.commit(); },
      function* () { yield* b.path([[3.5, 10.5]], 5); yield* b.wait(10); yield* b.commit(); },
      // echo 3: pad 1
      function* () { yield* toDoor(); yield* b.path([[10.5, 2.5]], 5); yield* b.wait(10); yield* b.commit(); },
      // echo 4: wait for pad 1, flip to B, pad 2
      function* () {
        yield* toDoor();
        yield* b.path([[10.5, 7]], 5);
        yield* b.waitUntil(() => b.pz().isActive('S1'), 900);
        yield* b.flip();
        yield* b.path([[10.5, 10.5]], 5); yield* b.wait(10); yield* b.commit();
      },
      // present: wait for pad 2, take pad 3, through door 2, button, time the beam, through the timed door
      function* () {
        yield* toDoor();
        yield* b.path([[11.5, 7]], 5);
        yield* b.waitUntil(() => b.pz().isActive('S2'), 900);
        yield* b.path([[13.5, 6.5]], 5);
        yield* b.waitUntil(() => b.door('D2').open, 300);
        yield* b.path([[15.5, 7], [17.5, 7], [18.5, 11.5]], 5);
        yield* b.press(8);
        yield* b.path([[18.2, 7.5]], 5);
        yield* b.laserWindow('LC', 45);
        yield* b.path([[20.5, 7]], 5);
        yield* b.waitUntil(() => b.door('DE').open, 300);
        yield* b.path([[22.5, 7]], 6); yield* b.wait(30);
      },
    ];
  },
  19: (b) => {
    const toDoor = function* () {
      yield* b.path([[7.5, 7]], 5);
      yield* b.waitUntil(() => b.door('D1').open, 600);
      yield* b.path([[9.5, 7]], 5);
    };
    // through the middle room, the timed east door and the second beam
    const run = function* () {
      yield* toDoor();
      yield* b.path([[12.5, 7]], 5);
      yield* b.laserWindow('L1', 40);
      yield* b.path([[15.5, 7]], 5);
      yield* b.waitUntil(() => b.door('D2').open, 300);
      yield* b.path([[17.4, 7]], 5);
      yield* b.laserWindow('L2', 40);
    };
    return [
      // echo 1: hold P1 so door 1 stays open (commit long before the wave arrives)
      function* () { yield* b.path([[3.5, 2.5]], 5); yield* b.wait(6); yield* b.commit(); },
      // echo 2: press the button; the east door stays open for 2.5s afterwards
      function* () { yield* toDoor(); yield* b.path([[11.5, 3.5]], 4); yield* b.press(6); yield* b.commit(); },
      // echo 3: inside the window, past both beams, to P3 (kills the wall beam)
      function* () { yield* run(); yield* b.path([[19.5, 2.5]], 5); yield* b.wait(6); yield* b.commit(); },
      // present: the same run, then wait for the wall beam to die and take the exit before the wave
      function* () {
        yield* run();
        yield* b.path([[20.4, 7]], 5);
        yield* b.waitUntil(() => !b.laser('LR').on, 400);
        yield* b.path([[22.5, 7]], 6); yield* b.wait(20);
      },
    ];
  },
  20: (b) => {
    // the bridge is up only while both memories glow: cross early, then wait on the far side
    const cross = function* () {
      yield* b.path([[1.5, 7], [8.4, 7]], 5);
      yield* b.waitUntil(() => b.bridge('b1').active, 1200);
      yield* b.path([[15.5, 7]], 6);
    };
    return [
      // echo 1: wake crystal 1
      function* () { yield* b.path([[3.5, 3.5]], 5); yield* b.wait(4); yield* b.press(10); yield* b.commit(); },
      // echo 2: wake crystal 2 while crystal 1 glows
      function* () {
        yield* b.path([[3.5, 10.5]], 5);
        yield* b.waitUntil(() => b.pz().isActive('cA'), 900);
        yield* b.wait(6); yield* b.press(10); yield* b.commit();
      },
      // echo 3 (jammed): cross, slip into B, take pad 1
      function* () { yield* cross(); yield* b.flip(); yield* b.path([[16.5, 2.5]], 5); yield* b.wait(6); yield* b.commit(); },
      // echo 4: cross, wait for pad 1 to light, take pad 2
      function* () {
        yield* cross();
        yield* b.waitUntil(() => b.pz().isActive('S1'), 1200);
        yield* b.path([[16.5, 11.5]], 5); yield* b.wait(6); yield* b.commit();
      },
      // echo 5 (the AI's last lesson): stand at the mirror of its sensor
      function* () { yield* b.path([[4.5, 10.5]], 5); yield* b.wait(10); yield* b.commit(); },
      // present: cross early, wait for pad 2, time the beam, take pad 3, through the opened door
      function* () {
        yield* cross();
        yield* b.waitUntil(() => b.pz().isActive('S2'), 1500);
        yield* b.laserWindow('LC', 40);
        yield* b.path([[19.5, 6.5]], 5);
        yield* b.waitUntil(() => b.door('DX').open && !b.laser('LR').on, 600);
        yield* b.path([[22.5, 7]], 6); yield* b.wait(30);
      },
    ];
  },

  // ---------------------------------------------------------------- Chapter 5
  21: (b) => {
    const mid = function* () { // through door 1, past the dark beam, to the bottom-right room
      yield* b.path([[7.5, 6.5]], 6);
      yield* b.waitUntil(() => b.door('D1').open, 1200);
      yield* b.path([[9.5, 6.5], [13.5, 6.5]], 5);
      yield* b.waitUntil(() => b.pz().isActive('Z2'), 1500);
      yield* b.path([[15.5, 6.5]], 5);
      yield* b.laserWindow('LE', 50);
      yield* b.path([[18.5, 6.5], [19.5, 9.5]], 5);
    };
    return [
      // echo 1: stand in zone 1 so door 1 opens
      function* () { yield* b.path([[4.5, 3.5]], 5); yield* b.wait(8); yield* b.commit(); },
      // echo 2 and 3: stand in zone 2 (exactly two echoes switch the first beam off)
      function* () {
        yield* b.path([[7.5, 6.5]], 6); yield* b.waitUntil(() => b.door('D1').open, 1200);
        yield* b.path([[9.5, 6.5], [10.5, 3.5]], 5); yield* b.wait(8); yield* b.commit();
      },
      function* () {
        yield* b.path([[7.5, 6.5]], 6); yield* b.waitUntil(() => b.door('D1').open, 1200);
        yield* b.path([[9.5, 6.5], [12, 3.5]], 5); yield* b.wait(8); yield* b.commit();
      },
      // echo 4: wait in the bottom-right zone for the player
      function* () { yield* mid(); yield* b.path([[20.5, 9.5]], 4); yield* b.wait(8); yield* b.commit(); },
      // present: step into the same zone beside echo 4 -> the last door latches
      function* () {
        yield* mid();
        yield* b.path([[19.5, 9.5]], 4);
        yield* b.waitUntil(() => b.door('DX').open, 400);
        yield* b.path([[21.5, 6.5], [22.5, 6.5]], 5); yield* b.wait(30);
      },
    ];
  },
  22: (b) => {
    const into = function* () { // start room -> door -> first corner of the true path
      yield* b.path([[7.5, 6.5]], 6);
      yield* b.waitUntil(() => b.door('D1').open, 1500);
      yield* b.path([[8.5, 6.5], [12, 7]], 5);
    };
    return [
      // echo 1: hold plate A so the door to the field stays open
      function* () { yield* b.path([[3.5, 2.5]], 5); yield* b.wait(8); yield* b.commit(); },
      // echo 2: up the left shaft and along the top to the plate at the field's corner
      function* () { yield* into(); yield* b.path([[12, 3], [9.5, 2.5]], 4); yield* b.wait(8); yield* b.commit(); },
      // echo 3: all the way round to the bottom branch
      function* () {
        yield* into();
        yield* b.path([[12, 3], [15, 3], [15, 10], [17.5, 10], [17.5, 12.5]], 4); yield* b.wait(8); yield* b.commit();
      },
      // present: the true path to the exit, while both plates are held
      function* () {
        yield* into();
        yield* b.path([[12, 3], [15, 3], [15, 10], [18, 10], [18, 7], [19.5, 7]], 4);
        yield* b.waitUntil(() => !b.laser('LR').on, 300);
        yield* b.path([[22.5, 7]], 5); yield* b.wait(30);
      },
    ];
  },
  23: (b) => {
    const mv = (id) => b.pz().movers.find((m) => m.id === id);
    const ride1 = function* () { // onto the first floor, carried over the gap
      yield* b.path([[7.5, 6.5]], 4);
      yield* b.waitUntil(() => mv('F1').prog === 1, 1500);
      yield* b.path([[12.5, 6.5]], 4);
    };
    const pastWall = function* () { // through the shutter once it has retracted
      yield* ride1();
      yield* b.path([[13.5, 6.5]], 4);
      yield* b.waitUntil(() => mv('W1').prog === 1, 1500);
      yield* b.path([[15.5, 6.5]], 4);
    };
    const ride2 = function* () {
      yield* pastWall();
      yield* b.path([[17.5, 6.5]], 4);
      yield* b.waitUntil(() => mv('F2').prog === 1, 1500);
      yield* b.path([[20.5, 6.5]], 4);
    };
    return [
      function* () { yield* b.path([[3.5, 2.5]], 5); yield* b.wait(8); yield* b.commit(); },
      function* () { yield* ride1(); yield* b.path([[12.5, 2.5]], 4); yield* b.wait(8); yield* b.commit(); },
      function* () { yield* pastWall(); yield* b.path([[16.5, 2.5]], 4); yield* b.wait(8); yield* b.commit(); },
      function* () { yield* ride2(); yield* b.path([[20.5, 2.5]], 4); yield* b.press(10); yield* b.wait(8); yield* b.commit(); },
      function* () {
        yield* ride2();
        yield* b.waitUntil(() => !b.laser('LR').on, 600);
        yield* b.path([[22.5, 6.5]], 5); yield* b.wait(30);
      },
    ];
  },

  24: (b) => {
    const mv = (id) => b.pz().movers.find((m) => m.id === id);
    const thruDoor = function* () {
      yield* b.path([[5.5, 6.5]], 5);
      yield* b.waitUntil(() => b.door('D1').open, 1500);
      yield* b.path([[7.5, 6.5]], 5);
    };
    const ride = function* () { // onto the sliding floor, carried across, off onto the far bank
      yield* b.path([[8.5, 6.5]], 3);
      yield* b.waitUntil(() => mv('F1').prog === 1, 1500);
      yield* b.path([[12.5, 6.5]], 4);
    };
    const pastBeam = function* () {
      yield* b.path([[16.5, 6.5]], 5);
      yield* b.laserWindow('LC', 50);
      yield* b.path([[18.5, 6.5]], 5);
    };
    return [
      function* () { yield* b.path([[2.5, 2.5]], 5); yield* b.wait(8); yield* b.commit(); },
      function* () { yield* b.path([[2.5, 11.5]], 5); yield* b.wait(8); yield* b.commit(); },
      // echo 3: pull the lever, ride down, take pad 1
      function* () {
        yield* thruDoor(); yield* b.path([[8.5, 6.5]], 3); yield* b.press(6);
        yield* ride(); yield* b.path([[15.5, 2.5]], 4); yield* b.wait(8); yield* b.commit();
      },
      // echo 4 (jammed): wait beside pad 2 until pad 1 lights, then take it
      function* () {
        yield* thruDoor(); yield* ride(); yield* b.path([[14.5, 10.5]], 4);
        yield* b.waitUntil(() => b.pz().isActive('S1'), 1500);
        yield* b.path([[15.5, 11.5]], 4); yield* b.wait(8); yield* b.commit();
      },
      // echo 5: wait in the last zone
      function* () {
        yield* thruDoor(); yield* ride(); yield* pastBeam();
        yield* b.path([[20.5, 9.5]], 4); yield* b.wait(8); yield* b.commit();
      },
      // present
      function* () {
        yield* thruDoor(); yield* ride(); yield* pastBeam();
        yield* b.path([[19.5, 4.5]], 4);
        yield* b.waitUntil(() => b.pz().isActive('S2'), 1500);
        yield* b.path([[19.5, 3.5]], 4); yield* b.wait(6);
        yield* b.path([[19.5, 9.5]], 4);
        yield* b.waitUntil(() => b.door('DX').open, 400);
        yield* b.path([[21.5, 6.5], [22.5, 6.5]], 5); yield* b.wait(30);
      },
    ];
  },
  25: (b) => {
    const mv = (id) => b.pz().movers.find((m) => m.id === id);
    const cross = function* () {
      yield* b.path([[1.5, 7], [5.4, 7]], 5);
      yield* b.waitUntil(() => b.bridge('b1').active, 1500);
      yield* b.path([[12.5, 7]], 6);
    };
    return [
      function* () { yield* b.path([[3.5, 3.5]], 5); yield* b.wait(4); yield* b.press(10); yield* b.commit(); },
      function* () {
        yield* b.path([[3.5, 10.5]], 5);
        yield* b.waitUntil(() => b.pz().isActive('cA'), 900);
        yield* b.wait(6); yield* b.press(10); yield* b.commit();
      },
      // echo 3: cross, wait in the observation zone
      function* () { yield* cross(); yield* b.path([[13.5, 3.5]], 4); yield* b.wait(8); yield* b.commit(); },
      // echo 4: cross, hold the plate (lifts the shutter)
      function* () { yield* cross(); yield* b.path([[12.5, 11.5]], 4); yield* b.wait(8); yield* b.commit(); },
      // echo 5: the red mirror's lesson, delivered late
      function* () { yield* b.wait(520); yield* b.path([[4.5, 10.5]], 5); yield* b.wait(10); yield* b.commit(); },
      // present
      function* () {
        yield* cross();
        yield* b.waitUntil(() => b.pz().isActive('PM'), 1500);
        yield* b.wait(40);
        yield* b.path([[13.5, 3.5]], 4);
        yield* b.waitUntil(() => b.pz().isActive('SQ'), 900);
        yield* b.path([[15.5, 6.5]], 5);
        yield* b.waitUntil(() => mv('W1').prog === 1, 900);
        yield* b.path([[17.5, 6.5]], 5);
        yield* b.laserWindow('LC', 50);
        yield* b.path([[19.4, 6.5]], 5);
        yield* b.waitUntil(() => b.door('DX').open && !b.laser('LR').on, 900);
        yield* b.path([[22.5, 6.5]], 5); yield* b.wait(30);
      },
    ];
  },
};
