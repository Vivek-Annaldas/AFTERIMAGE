import { COLS, ROWS } from './constants.js';

// ---- grid builder: start as solid wall and carve / paint rectangles ----------
function grid(ops) {
  const g = Array.from({ length: ROWS }, () => Array(COLS).fill('#'));
  for (const [op, x, y, w, h] of ops) {
    const ch = op === 'carve' ? '.' : op === 'wall' ? '#' : 'v';
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) g[j][i] = ch;
  }
  return g.map((r) => r.join(''));
}

/*
  Object reference (all coordinates are in TILES, 32px each):
   plates   {id,x,y,ghostOnly?}           pressure plates (held while someone stands on them)
   buttons  {id,x,y,duration}             press with SPACE/E (ghosts replay it); stays on `duration` ticks
   doors    {id,x,y,w,h,triggers,mode,latch?}   mode 'all' | 'any'; latch = locked passage that stays open
   lasers   {id,x,y,w,h,offWhen?,cycle?}  lethal beams; offWhen = trigger ids that switch it off,
                                          cycle = {on,off,phase} pulsing in ticks
   platforms{id,x,y,w,h,to:[x,y],period,dwell,phase}  ferries carrying actors over void
*/
export const LEVELS = [
  // -------------------------------------------------------------------- 1
  {
    id: 1,
    name: 'The First Echo',
    subtitle: 'Leave something behind.',
    map: grid([
      ['carve', 1, 1, 10, 12],
      ['carve', 12, 1, 11, 12],
      ['carve', 11, 6, 1, 2],
      ['wall', 4, 4, 2, 2],
      ['wall', 4, 8, 2, 2],
      ['wall', 17, 4, 2, 2],
      ['wall', 17, 8, 2, 2],
    ]),
    start: [2, 6],
    plates: [{ id: 'p1', x: 8, y: 3 }],
    doors: [{ id: 'd1', x: 11, y: 6, w: 1, h: 2, triggers: ['p1'], mode: 'all' }],
    exit: { x: 21, y: 6, w: 1, h: 2 },
    maxGhosts: 2,
    par: 2,
    hints: [
      'WASD / arrows to move. The door is held shut. Stand on the glowing plate, then press T to leave an echo.',
      'Your echo now holds the plate down. Walk through the open door to the exit.',
    ],
  },
  // -------------------------------------------------------------------- 2
  {
    id: 2,
    name: 'The Second Self',
    subtitle: 'Two of you, one door.',
    map: grid([
      ['carve', 1, 1, 22, 12],
      ['wall', 8, 1, 1, 4],
      ['wall', 8, 9, 1, 4],
      ['wall', 15, 1, 1, 4],
      ['wall', 15, 9, 1, 4],
      ['wall', 20, 1, 1, 12],
      ['carve', 20, 6, 1, 2],
    ]),
    start: [2, 10],
    buttons: [{ id: 'b1', x: 2, y: 6, duration: 150 }],
    doors: [{ id: 'd1', x: 20, y: 6, w: 1, h: 2, triggers: ['b1'], mode: 'all' }],
    exit: { x: 22, y: 6, w: 1, h: 2 },
    maxGhosts: 2,
    par: 2,
    hints: [
      'Press SPACE / E next to the button: it opens the far door - but only briefly. Press it, then T. Too slow? Echoes repeat how long you waited, too.',
      'Your echo will press the button again. Wait at the door and slip through when it opens.',
    ],
  },
  // -------------------------------------------------------------------- 3
  {
    id: 3,
    name: 'Double Existence',
    subtitle: 'Three of you, three roles.',
    map: grid([
      ['carve', 1, 1, 8, 12],
      ['carve', 10, 1, 6, 12],
      ['carve', 17, 1, 6, 12],
      ['carve', 9, 6, 1, 2],
      ['carve', 16, 6, 1, 2],
      ['wall', 4, 5, 2, 2],
      ['wall', 4, 8, 2, 2],
      ['wall', 12, 4, 2, 1],
      ['wall', 12, 9, 2, 1],
      ['wall', 19, 4, 2, 2],
      ['wall', 19, 8, 2, 2],
    ]),
    start: [2, 11],
    plates: [
      { id: 'pA', x: 7, y: 3 },
      { id: 'pB', x: 13, y: 2 },
      { id: 'pC', x: 13, y: 11 },
    ],
    doors: [
      { id: 'dX', x: 9, y: 6, w: 1, h: 2, triggers: ['pA'], mode: 'all' },
      { id: 'dY', x: 16, y: 6, w: 1, h: 2, triggers: ['pB', 'pC'], mode: 'all', latch: true },
    ],
    exit: { x: 22, y: 6, w: 1, h: 2 },
    maxGhosts: 3,
    par: 3,
    hints: [
      'One plate opens the first door - but only while something stands on it.',
      'Use your echo to open door 1, then hold the second plate for another echo. The locked door needs TWO plates at once.',
      'The locked passage latches open once both plates are pressed together. Two echoes hold one plate, you take the other.',
    ],
  },
  // -------------------------------------------------------------------- 4
  {
    id: 4,
    name: 'Fractured Time',
    subtitle: 'Thirty seconds will not stretch.',
    map: grid([
      ['carve', 1, 1, 7, 12],
      ['void', 8, 1, 6, 12],
      ['carve', 14, 1, 9, 12],
      ['wall', 20, 1, 1, 12],
      ['carve', 20, 6, 1, 2],
      ['wall', 4, 4, 2, 2],
      ['wall', 4, 8, 2, 2],
      ['wall', 18, 8, 2, 2],
    ]),
    start: [2, 11],
    plates: [
      { id: 'p1', x: 18, y: 3 },
      { id: 'p2', x: 5, y: 2 },
    ],
    doors: [{ id: 'd1', x: 20, y: 6, w: 1, h: 2, triggers: ['p2'], mode: 'all' }],
    lasers: [
      { id: 'L1', x: 16, y: 1, w: 1, h: 12, cycle: { on: 130, off: 90, phase: 0 } },
      { id: 'L2', x: 21, y: 1, w: 1, h: 12, offWhen: ['p1'] },
    ],
    platforms: [{ id: 'f1', x: 8, y: 5, w: 2, h: 3, to: [12, 5], period: 540, dwell: 0.15, phase: 480 }],
    exit: { x: 22, y: 6, w: 1, h: 2 },
    maxGhosts: 3,
    par: 3,
    hints: [
      'The ferry crosses the void on its own schedule. Step on only when it docks - the void is fatal.',
      'Pulsing lasers kill. Cross the beam while it is dark. Plates beyond it switch the red barrier off.',
      'Two plates guard the exit: one switches off the red laser far away, one opens the door. Hold both with echoes.',
    ],
  },
  // -------------------------------------------------------------------- 5
  {
    id: 5,
    name: 'The Last Memory',
    subtitle: 'Everyone you have ever been.',
    map: grid([
      ['carve', 1, 1, 7, 12],
      ['carve', 9, 1, 7, 12],
      ['carve', 17, 1, 4, 12],
      ['carve', 22, 5, 1, 4],
      ['carve', 8, 6, 1, 2],
      ['carve', 16, 6, 1, 2],
      ['carve', 21, 6, 1, 2],
      ['wall', 4, 5, 1, 2],
      ['wall', 4, 8, 1, 2],
      ['wall', 12, 4, 2, 2],
      ['wall', 12, 8, 2, 2],
      ['wall', 18, 4, 2, 1],
      ['wall', 18, 9, 2, 1],
    ]),
    start: [2, 10],
    buttons: [{ id: 'b1', x: 2, y: 2, duration: 150 }],
    plates: [
      { id: 'g1', x: 5, y: 11, ghostOnly: true },
      { id: 'p2', x: 12, y: 2 },
      { id: 'p3', x: 19, y: 11 },
    ],
    doors: [
      { id: 'd1', x: 8, y: 6, w: 1, h: 2, triggers: ['b1'], mode: 'all' },
      { id: 'dE', x: 21, y: 6, w: 1, h: 2, triggers: ['g1', 'p2', 'p3'], mode: 'all' },
    ],
    lasers: [{ id: 'L1', x: 16, y: 6, w: 1, h: 2, cycle: { on: 130, off: 70, phase: 40 } }],
    exit: { x: 22, y: 6, w: 1, h: 2 },
    maxGhosts: 4,
    par: 4,
    hints: [
      'The purple plate only responds to echoes. The first door only opens briefly after the button is pressed.',
      'Your first echo opens the door by itself - use that window to slip through and hold the next plate.',
      'The final door needs all three plates at once. The laser pulses between the rooms - time it.',
      'Three echoes hold three plates. The present you walks through everything they unlock.',
    ],
  },
  // -------------------------------------------------------------------- 6
  {
    id: 6,
    name: 'The Time Splitter',
    subtitle: 'One room. Two realities.',
    dims: true,
    intro: {
      kicker: 'SECTOR 6 - PARALLEL WING',
      mechanic: 'Parallel dimensions',
      text: 'The lab exists twice. Press Q to slip between Dimension A and Dimension B. Walls, doors, lasers and ferries may exist in only one of them - but switches in one world still move the other. Your echoes remember which dimension they were in.',
    },
    map: grid([
      ['carve', 1, 1, 22, 12],
      ['wall', 6, 1, 1, 12],
      ['wall', 18, 1, 1, 12],
      ['carve', 18, 6, 1, 2],
      ['void', 11, 1, 4, 12],
    ]),
    mapB: grid([
      ['carve', 1, 1, 22, 12],
      ['wall', 6, 1, 1, 12],
      ['carve', 6, 6, 1, 2],
      ['wall', 18, 1, 1, 12],
      ['void', 11, 1, 4, 12],
    ]),
    start: [1, 11],
    plates: [
      { id: 'PA', x: 2, y: 3, dim: 'A' },
      { id: 'PB', x: 10, y: 2, dim: 'B' },
    ],
    doors: [
      { id: 'DB', x: 6, y: 6, w: 1, h: 2, triggers: ['PA'], mode: 'all', dim: 'B' },
      { id: 'D2', x: 18, y: 6, w: 1, h: 2, triggers: ['PB'], mode: 'all', dim: 'A' },
    ],
    lasers: [
      { id: 'LB', x: 3, y: 1, w: 1, h: 12, dim: 'B' },
      { id: 'LA', x: 8, y: 1, w: 1, h: 12, dim: 'A' },
    ],
    platforms: [{ id: 'f1', x: 11, y: 5, w: 2, h: 3, to: [13, 5], period: 480, dwell: 0.15, phase: 400, dim: 'A' }],
    exit: { x: 22, y: 6, w: 1, h: 2 },
    maxGhosts: 3,
    par: 3,
    hints: [
      'This room has two versions. The west wall is solid in A but has a door in B. Hold the plate in A with an echo, then slip to B (Q).',
      'The echo holds the A plate, so the B door is open. Cross to B - the B beam at the start is only deadly in B. Find the B-only plate on the far side.',
      'The ferry exists only in Dimension A, the east wall only opens in A. Leave a second echo on the B plate, then cross in A.',
    ],
  },
  // -------------------------------------------------------------------- 7
  {
    id: 7,
    name: 'The Betrayal',
    subtitle: 'Not every echo remembers you correctly.',
    intro: {
      kicker: 'SECTOR 7 - CONTAINMENT',
      mechanic: 'Corrupted echoes',
      text: 'Something in the facility is rewriting your recordings. One echo no longer replays where you stood: from a fixed moment it slips, always by the same amount, always the same way. Watch the flicker. Watch where it lands. Then decide what to trust.',
    },
    map: grid([
      ['carve', 1, 1, 22, 12],
      ['wall', 8, 1, 1, 12],
      ['carve', 8, 6, 1, 2],
      ['wall', 16, 1, 1, 12],
      ['carve', 16, 6, 1, 2],
    ]),
    start: [1, 11],
    plates: [
      { id: 'S1', x: 2, y: 3 },
      { id: 'S2', x: 12, y: 10 },
      { id: 'T', x: 15, y: 10, trap: true },
    ],
    doors: [
      { id: 'D1', x: 8, y: 6, w: 1, h: 2, triggers: ['S1'], mode: 'all' },
      { id: 'E', x: 16, y: 6, w: 1, h: 2, triggers: ['S1', 'S2'], mode: 'all' },
    ],
    lasers: [{ id: 'LT', x: 16, y: 6, w: 1, h: 2, onWhen: ['T'] }],
    corrupt: [{ slot: 2, at: 60, dx: 96, dy: 0 }],
    exit: { x: 22, y: 6, w: 1, h: 2 },
    maxGhosts: 3,
    par: 2,
    hints: [
      'WARNING: temporal integrity compromised. Hold the first plate with an echo - the door west of the exit chamber needs it.',
      'Echo 1 is stable. The next recording will be slot 2 - slot 2 is flagged unstable. Plate S2 must be held too.',
      'Echo 2 does not replay where you stood: after one second it lands somewhere else. The red trap plate is armed by ANY echo that touches it.',
      'Stand where the unstable echo should END UP, not where you want it. Or give it a harmless job and trust a stable echo instead.',
    ],
  },
  // -------------------------------------------------------------------- 8
  {
    id: 8,
    name: 'The Infinite Loop',
    subtitle: 'The room repeats. So must you.',
    intro: {
      kicker: 'SECTOR 8 - THE RING',
      mechanic: 'Environmental cycles',
      text: 'The ring laboratory runs on a loop that never changes. Doors breathe, beams pulse and ferries swing on fixed rhythms - the glowing rings show where each one is in its cycle. Echoes replay against the same loop, so you can synchronise them. Three plates, one narrow window.',
    },
    map: grid([
      ['carve', 1, 1, 22, 12],
      ['wall', 4, 4, 16, 6],
      ['carve', 10, 5, 4, 4],
      ['carve', 11, 4, 2, 1],
      ['wall', 19, 1, 1, 3],
      ['void', 12, 10, 4, 3],
    ]),
    start: [2, 11],
    plates: [
      { id: 'pA', x: 18, y: 11 },
      { id: 'pB', x: 21, y: 6 },
      { id: 'pC', x: 21, y: 2 },
    ],
    doors: [
      { id: 'CD1', x: 8, y: 10, w: 1, h: 3, triggers: [], cycle: { period: 300, open: [0, 120], phase: 0 } },
      { id: 'CD2', x: 20, y: 8, w: 3, h: 1, triggers: [], cycle: { period: 300, open: [150, 270], phase: 0 } },
      { id: 'E', x: 11, y: 4, w: 2, h: 1, triggers: ['pA', 'pB', 'pC'], mode: 'all', cycle: { period: 360, open: [300, 340], phase: 0 } },
    ],
    lasers: [
      { id: 'LC1', x: 6, y: 1, w: 1, h: 3, cycle: { on: 150, off: 110, phase: 0 } },
      { id: 'LC2', x: 20, y: 3, w: 3, h: 1, cycle: { on: 140, off: 100, phase: 60 } },
    ],
    platforms: [{ id: 'f1', x: 12, y: 10, w: 2, h: 3, to: [14, 10], period: 360, dwell: 0.15, phase: 100 }],
    exit: { x: 11, y: 7, w: 2, h: 1 },
    showCycles: true,
    clock: { x: 7.5, y: 7, period: 360, windows: [{ from: 310, to: 340, label: 'CORE' }] },
    maxGhosts: 4,
    par: 4,
    hints: [
      'Everything here runs on a loop. The rings around doors and beams show their cycle. Plate A lies past a cycling door and a ferry - send an echo.',
      'Echo 1 holds plate A. Plate B is past the east door that breathes every few seconds. Echoes pass the same gates you do.',
      'Plate C hides behind a pulsing beam. Echo 3 must time it. The core door needs all three plates at once.',
      'The core door only opens for a moment each loop. Walk the top corridor, time the beam, and be ready at the door.',
    ],
  },
  // -------------------------------------------------------------------- 9
  {
    id: 9,
    name: 'The Memory Collision',
    subtitle: 'Memories only bridge what they overlap.',
    slotColors: true,
    intro: {
      kicker: 'SECTOR 9 - THE ARCHIVE',
      mechanic: 'Memory crystals',
      text: 'Fragments of old experiments are stored in crystals. Only an echo that presses SPACE beside a crystal can wake it - and each crystal answers to one echo only (look for its number). Some crystals only wake after another is already glowing. Awake memories fade, but while two overlap they build a bridge.',
    },
    map: grid([
      ['carve', 1, 1, 22, 12],
      ['void', 7, 1, 4, 12],
      ['void', 15, 1, 4, 12],
      ['wall', 20, 1, 1, 12],
      ['carve', 20, 6, 1, 2],
    ]),
    start: [1, 11],
    crystals: [
      { id: 'cA', x: 3, y: 3, slot: 1, linger: 420, color: 'cyan' },
      { id: 'cB', x: 3, y: 10, slot: 2, after: ['cA'], linger: 260, color: 'violet' },
      { id: 'cC', x: 12, y: 3, slot: 3, after: ['cB'], linger: 300, color: 'amber' },
    ],
    bridges: [
      { id: 'b1', x: 7, y: 6, w: 4, h: 2, requires: ['cA', 'cB'] },
      { id: 'b2', x: 15, y: 6, w: 4, h: 2, requires: ['cB', 'cC'] },
    ],
    lasers: [{ id: 'LX', x: 20, y: 6, w: 1, h: 2, offWhen: ['cC'] }],
    exit: { x: 22, y: 6, w: 1, h: 2 },
    maxGhosts: 4,
    par: 4,
    hints: [
      'Crystals only wake for echoes that press SPACE beside them, and each answers to one numbered echo. Crystal 1 first: stand beside it, press SPACE, then T.',
      'Crystal 2 only wakes after crystal 1 is glowing. Watch echo 1 light its crystal, then press yours just after.',
      'Two overlapping memories raise a bridge - but only while both still glow. Cross, then wake crystal 3 on the island.',
      'Crystal 3 needs crystal 2 still alive. When echo 3 wakes it, the second bridge appears and the red beam dies - go.',
    ],
  },
  // -------------------------------------------------------------------- 10
  {
    id: 10,
    name: 'The False Ending',
    subtitle: 'The core is dark. The loop is not.',
    dims: true,
    slotColors: true,
    attemptLabels: true,
    finale: true,
    ending: 'false',
    intro: {
      kicker: 'THE CORE',
      mechanic: 'Everything at once',
      text: 'You have reached what looks like the heart of the facility. The echoes are not copies - they are recordings of every escape you already attempted. Wake the rift, wake the memory, hold the plate, and shut the core down. It feels like an ending. Pay attention to that feeling.',
    },
    map: grid([
      ['carve', 1, 1, 22, 12],
      ['void', 7, 1, 4, 12],
      ['wall', 15, 1, 1, 12],
      ['carve', 15, 6, 1, 2],
    ]),
    mapB: grid([
      ['carve', 1, 1, 22, 12],
      ['void', 7, 1, 4, 12],
      ['wall', 15, 1, 1, 12],
    ]),
    start: [1, 11],
    buttons: [{ id: 'RS', x: 2, y: 2, dim: 'B', slot: 1, duration: 540 }],
    crystals: [{ id: 'cM', x: 3, y: 5, dim: 'A', slot: 2, after: ['RS'], linger: 330, color: 'violet' }],
    plates: [
      { id: 'T2', x: 3, y: 8, dim: 'A', trap: true },
      { id: 'P3', x: 12, y: 2, dim: 'B', slot: 3 },
    ],
    bridges: [{ id: 'B1', x: 7, y: 6, w: 4, h: 2, requires: ['RS', 'cM'] }],
    doors: [{ id: 'D3', x: 15, y: 6, w: 1, h: 2, triggers: ['P3'], mode: 'all', dim: 'A' }],
    lasers: [
      { id: 'LZ', x: 15, y: 6, w: 1, h: 2, onWhen: ['T2'], dim: 'A' },
      { id: 'LC', x: 18, y: 1, w: 1, h: 12, cycle: { on: 130, off: 100, phase: 20 } },
    ],
    corrupt: [{ slot: 2, at: 60, dx: 0, dy: 96 }],
    showCycles: true,
    exit: { x: 22, y: 6, w: 1, h: 2 },
    maxGhosts: 4,
    par: 4,
    hints: [
      'Attempt 1: the RIFT switch exists only in Dimension B (Q). Slip across, press SPACE beside it, then leave an echo.',
      'Echo 1 keeps the rift awake for a while. The memory crystal answers only to echo 2 - and echo 2 is unstable: it replays 3 tiles south of where you stood.',
      'The bridge needs the rift AND the crystal awake together. Cross it, slip into B on the far side, and hold the B-only plate for echo 3.',
      'Everything is in place. Cross the bridge, walk through the opened door in A, time the beam and shut the core down.',
    ],
  },
  // -------------------------------------------------------------------- 11
  {
    id: 11,
    name: 'The Ghost Protocol',
    subtitle: 'It has been watching you.',
    ai: { source: 'latest', mirror: 'x', delay: 0 },
    slotColors: true,
    intro: {
      kicker: 'AI CONTROL CENTER',
      mechanic: 'The AI ghost',
      text: 'The facility has been training an intelligence on your recordings. Now it studies you live: a red ghost copies your LATEST echo, mirrored left-to-right. It is predictable. Its sensors trip lockdowns and open barriers - teach it the wrong lesson.',
    },
    map: grid([
      ['carve', 1, 1, 10, 12],
      ['carve', 11, 6, 2, 2],
      ['carve', 13, 1, 10, 12],
      ['wall', 6, 3, 1, 2],
      ['wall', 6, 8, 1, 2],
      ['wall', 17, 3, 1, 2],
      ['wall', 17, 8, 1, 2],
    ]),
    start: [1, 11],
    plates: [
      { id: 'A', x: 3, y: 2 },
      { id: 'C', x: 7, y: 11 },
      { id: 'X', x: 20, y: 10, aiOnly: true },
      { id: 'Z', x: 20, y: 2, aiOnly: true },
    ],
    doors: [{ id: 'G', x: 11, y: 6, w: 2, h: 2, triggers: ['A', 'C'], mode: 'all' }],
    lasers: [
      { id: 'LR', x: 16, y: 1, w: 1, h: 12, offWhen: ['X'] },
      { id: 'LE', x: 21, y: 6, w: 1, h: 2, onWhen: ['Z'] },
    ],
    exit: { x: 22, y: 6, w: 1, h: 2 },
    maxGhosts: 3,
    par: 3,
    hints: [
      'The red AI ghost mirrors your most recent echo across the middle of the room. A plate marked AI ONLY answers to it alone. Gate G needs plates A and C held by echoes.',
      'Echo 1: hold plate A (top left). Echo 2: hold plate C. Watch the red ghost copy each one - plate A is mirrored right onto a sensor that arms the exit beam.',
      'The beam wall (red, centre-right) dies only while the AI stands on the second sensor. That sensor is the mirror image of the bottom-left spot (3,10) on your side.',
      'Make the AI\'s LAST lesson the right one: record the echo that stands in the bottom-left LAST, so the AI copies it. Then walk through.',
    ],
  },
  // -------------------------------------------------------------------- 12
  {
    id: 12,
    name: 'The Shattered Reality',
    subtitle: 'Nothing here is the same twice.',
    dims: true,
    realities: ['A', 'B', 'C'],
    slotColors: true,
    intro: {
      kicker: 'BROKEN DIMENSION',
      mechanic: 'Three realities',
      text: 'The room exists in three states. Press Q to cycle A, B, C. Walls, floors, doors and platforms exist only in some of them - dashed outlines show what lives in the other states. Echoes remember the reality they were recorded in.',
    },
    map: grid([
      ['carve', 1, 1, 4, 12], ['carve', 6, 1, 3, 12], ['void', 9, 1, 6, 12],
      ['carve', 15, 1, 3, 12], ['carve', 18, 6, 1, 2], ['carve', 19, 1, 2, 12], ['carve', 21, 6, 2, 2],
    ]),
    mapB: grid([
      ['carve', 1, 1, 8, 12], ['void', 9, 1, 6, 12],
      ['carve', 15, 1, 3, 12], ['carve', 18, 6, 1, 2], ['carve', 19, 1, 2, 12],
    ]),
    mapC: grid([
      ['carve', 1, 1, 4, 12], ['carve', 6, 1, 3, 12], ['void', 9, 1, 6, 12],
      ['carve', 15, 1, 3, 12], ['carve', 18, 6, 1, 2], ['carve', 19, 1, 2, 12],
    ]),
    start: [1, 11],
    plates: [
      { id: 'PC', x: 3, y: 2, dim: 'C' },
      { id: 'PB', x: 16, y: 10, dim: 'B' },
    ],
    platforms: [{ id: 'OP', x: 11, y: 6, w: 2, h: 2, dim: 'B', orbit: { cx: 12, cy: 7, r: 2.2 }, period: 480, phase: 0 }],
    doors: [
      { id: 'D2', x: 18, y: 6, w: 1, h: 2, triggers: ['PB'], mode: 'all' },
      { id: 'DX', x: 21, y: 6, w: 1, h: 2, dim: 'A', triggers: ['PC'], mode: 'all' },
    ],
    exit: { x: 22, y: 6, w: 1, h: 2, dim: 'A' },
    maxGhosts: 2,
    par: 2,
    hints: [
      'Reality A: the wall at the centre-left is solid. In B it does not exist - and only B has a rotating platform over the void. Press Q to cycle realities.',
      'The final door DX exists only in A and opens for a plate that exists only in C (top left). Switch twice (A>B>C), hold that plate, then leave an echo.',
      'Echo 2: slip into B, cross the wall, ride the platform east, and hold the B-only plate on the far shore. That opens the middle door.',
      'Now do the same crossing yourself in B, pass the middle door, switch back to A on the far side and walk through the A-only door to the exit.',
    ],
  },
  // -------------------------------------------------------------------- 13
  {
    id: 13,
    name: 'The Ghost Syndicate',
    subtitle: 'Four of you. One machine.',
    slotColors: true,
    showCycles: true,
    intro: {
      kicker: 'THE ARCHIVE',
      mechanic: 'Relays and chain reactions',
      text: 'A pylon (gold diamond) charges any echo that presses SPACE beside it - for a few seconds. Charged echoes glow gold and hand their energy to the next echo they touch. Charged plates need that energy; the great door needs three actions at once. Plan four timelines.',
    },
    map: grid([
      ['carve', 1, 1, 7, 12], ['carve', 8, 6, 1, 2], ['carve', 9, 1, 7, 12], ['carve', 16, 6, 1, 2], ['carve', 17, 1, 6, 12],
    ]),
    start: [1, 11],
    nodes: [{ id: 'N1', x: 2, y: 3, carry: 240 }],
    transfer: { range: 30, lock: 50, give: 240 },
    plates: [
      { id: 'P1', x: 5, y: 11 },
      { id: 'PX', x: 12, y: 11 },
      { id: 'CP', x: 14, y: 2, charged: true },
    ],
    buttons: [{ id: 'BT', x: 10, y: 11, duration: 540 }],
    doors: [
      { id: 'D1', x: 8, y: 6, w: 1, h: 2, triggers: ['P1'], mode: 'all' },
      { id: 'D2', x: 16, y: 6, w: 1, h: 2, triggers: ['CP', 'PX', 'BT'], mode: 'all', latch: true },
    ],
    lasers: [{ id: 'LE', x: 19, y: 1, w: 1, h: 12, cycle: { on: 110, off: 110, phase: 0 } }],
    exit: { x: 22, y: 6, w: 1, h: 2 },
    maxGhosts: 3,
    par: 4,
    hints: [
      'Door 1 needs a plate held. Echo 1: hold plate P1 (bottom left) so the way east stays open.',
      'Echo 2: charge at the pylon (stand on it, SPACE), run east through door 1, press the button in room 2, then stand on plate PX.',
      'Echo 3 waits in the middle of room 2 until echo 2 runs past and hands over its energy (gold glow), then carries it to the charged plate at the top right.',
      'Button + plate + charged plate together open the great door for good. Then time the pulsing beam.',
    ],
  },
  // -------------------------------------------------------------------- 14
  {
    id: 14,
    name: 'The Last Experiment',
    subtitle: 'The scientist is you.',
    dims: true,
    slotColors: true,
    intro: {
      kicker: 'SUBJECT ZERO',
      mechanic: 'Timeline instability',
      text: 'The log is signed "Dr. 0117 - you". The facility runs different versions of one person through infinite loops. Here time itself is unstable: purple zones burn your 30 seconds faster, and some echoes freeze in place before resuming. Echoes are limited. Make each count.',
    },
    map: grid([['carve', 1, 1, 8, 12], ['void', 9, 1, 6, 12], ['carve', 15, 1, 6, 12], ['carve', 21, 6, 2, 2]]),
    start: [1, 11],
    crystals: [
      { id: 'cA', x: 3, y: 3, slot: 1, linger: 300, color: 'cyan' },
      { id: 'cB', x: 3, y: 10, slot: 2, linger: 260, color: 'violet' },
    ],
    bridges: [{ id: 'b1', x: 9, y: 6, w: 6, h: 2, requires: ['cA', 'cB'] }],
    plates: [
      { id: 'S1', x: 18, y: 2, dim: 'B' },
      { id: 'S2', x: 18, y: 10, dim: 'A' },
    ],
    lasers: [{ id: 'LX', x: 21, y: 6, w: 1, h: 2, offWhen: ['S1', 'S2'] }],
    zones: [{ id: 'Z1', x: 3, y: 9, w: 4, h: 4, drain: 4 }],
    freeze: [{ slot: 1, from: 20, to: 320 }],
    exit: { x: 22, y: 6, w: 1, h: 2 },
    maxGhosts: 4,
    par: 5,
    hints: [
      'Memory crystals raise the bridge only while BOTH glow. Echo 1 wakes crystal 1 - but it is frozen at the start (ice) and does its work 5 seconds late. Watch it.',
      'Echo 2 must wake crystal 2 while crystal 1 still glows. Wait outside the purple zone: inside it your clock runs five times faster.',
      'The exit beam needs TWO plates at once: one only exists in Dimension B (top right), one only in A (bottom right). Echo 3 takes B, echo 4 takes A. Cross while the bridge stands.',
      'All four are in place. Wait for the bridge, cross, walk through the dead beam.',
    ],
  },
  // -------------------------------------------------------------------- 15
  {
    id: 15,
    name: 'The Eternal Paradox',
    subtitle: 'Every version of you ends here.',
    dims: true,
    realities: ['A', 'B', 'C'],
    ai: { source: 'latest', mirror: 'x', delay: 0 },
    slotColors: true,
    attemptLabels: true,
    showCycles: true,
    finale: true,
    ending: 'final',
    intro: {
      kicker: 'THE CENTRAL CHAMBER',
      mechanic: 'Everything. At once.',
      text: 'The machine at the centre of the facility makes versions of you. Every echo you have left was one of them. Use all of it: three realities, the AI ghost, memory crystals, cycling beams, and the people you used to be.',
    },
    map: grid([
      ['carve', 1, 1, 8, 12], ['void', 9, 1, 6, 12], ['carve', 15, 1, 3, 12], ['carve', 19, 1, 2, 12], ['carve', 21, 6, 2, 2],
    ]),
    mapB: grid([
      ['carve', 1, 1, 8, 12], ['void', 9, 1, 6, 12], ['carve', 15, 1, 6, 12], ['carve', 21, 6, 2, 2],
    ]),
    start: [1, 11],
    plates: [
      { id: 'PC', x: 2, y: 2, dim: 'C' },
      { id: 'P3', x: 16, y: 2, dim: 'B' },
      { id: 'X', x: 19, y: 10, aiOnly: true },
    ],
    crystals: [{ id: 'cM', x: 3, y: 6, dim: 'A', slot: 2, linger: 420, color: 'violet' }],
    bridges: [{ id: 'b1', x: 9, y: 6, w: 6, h: 2, requires: ['PC', 'cM'] }],
    doors: [{ id: 'DC', x: 21, y: 6, w: 1, h: 2, triggers: ['P3'], mode: 'all' }],
    lasers: [
      { id: 'LC', x: 12, y: 5, w: 1, h: 4, cycle: { on: 120, off: 100, phase: 0 } },
      { id: 'LR', x: 20, y: 1, w: 1, h: 12, offWhen: ['X'] },
    ],
    zones: [{ id: 'Z1', x: 2, y: 5, w: 3, h: 3, drain: 2 }],
    exit: { x: 22, y: 6, w: 1, h: 2 },
    maxGhosts: 4,
    par: 4,
    hints: [
      'Four echoes, each a different you. Echo 1 lives in Reality C: hold the C-only plate (top left). Echo 2 wakes the memory crystal in A. Together they raise the bridge.',
      'Echo 3 crosses the bridge (beware the pulsing beam), slips into B, and holds the B-only plate on the far shore - that opens the final door.',
      'The red beam by the core dies only while the AI stands on its sensor. The AI copies your LAST echo, mirrored: leave that one standing at the mirror point (4,10).',
      'Cross the bridge, slip into B to bypass the A/C wall, step through, and shut the core down.',
    ],
  },
];
