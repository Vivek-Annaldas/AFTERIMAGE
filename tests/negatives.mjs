// Targeted behaviour tests for the new mechanics (dimensions, corrupted echoes,
// crystals, cycles, restarts, determinism).
import { LEVELS } from '../src/game/levels.js';
import { Simulation } from '../src/game/Simulation.js';
import { IN } from '../src/game/constants.js';
import { makeBot, SCRIPTS, runTimeline } from './bot.mjs';

let failed = 0;
const check = (name, cond, extra = '') => {
  if (!cond) failed++;
  console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${extra ? ' - ' + extra : ''}`);
};
const lvl = (id) => LEVELS[id - 1];
const make = (id) => { const sim = new Simulation(lvl(id)); return { sim, bot: makeBot(() => sim) }; };

// ---- L6: dimension switching never leaves you inside a wall --------------
{
  const { sim, bot } = make(6);
  runTimeline(sim, bot.path([[4.5, 7]], 5)); // A side, west of the barrier
  runTimeline(sim, bot.flip());              // -> B
  check('L6 switch A->B allowed in open floor', sim.player.dim === 'B');
  // put the player inside the barrier column in B (gap exists in B, wall in A)
  sim.player.x = 6.5 * 32; sim.player.y = 7 * 32; sim.player.dimHeld = false;
  const ok = sim.trySwitchDimension();
  check('L6 switch refused when it would embed you in a wall', !ok && sim.player.dim === 'B');
  const denied = sim.drain().some((e) => e.type === 'denied' && e.why === 'dim');
  check('L6 refusal reports a denied event', denied);
}

// ---- L6: ghost replays its own dimension ---------------------------------
{
  const { sim, bot } = make(6);
  const scripts = SCRIPTS[6](bot);
  runTimeline(sim, scripts[0]());
  runTimeline(sim, scripts[1]());
  const g2 = sim.ghosts[1];
  let sawB = false;
  for (let t = 0; t < g2.recording.length; t++) if (g2.recording.frame(t).dim === 'B') sawB = true;
  check('L6 echo 2 recorded dimension B', sawB);
  g2.update(g2.recording.length + 5);
  check('L6 echo 2 rests in B holding the B plate', g2.dim === 'B');
}

// ---- L7: corrupted echo is deterministic and matches its declaration -------
{
  const { sim, bot } = make(7);
  const scripts = SCRIPTS[7](bot);
  runTimeline(sim, scripts[0]());
  runTimeline(sim, scripts[1]());
  const [g1, g2] = sim.ghosts;
  check('L7 echo 1 is stable', g1.corrupt === null);
  check('L7 echo 2 is flagged unstable', g2.corrupt && g2.corrupt.slot === 2);
  g2.update(40); const before = { x: g2.x, y: g2.y };
  const raw40 = g2.recording.frame(40);
  check('L7 before the glitch echo 2 replays exactly', before.x === raw40.x && before.y === raw40.y && !g2.glitching);
  g2.update(90); const raw90 = g2.recording.frame(90);
  check('L7 after the glitch echo 2 is displaced by exactly +96px', g2.x === raw90.x + 96 && g2.y === raw90.y && g2.glitching);
  // run twice -> identical
  const run = () => { const m = make(7); const sc = SCRIPTS[7](m.bot); runTimeline(m.sim, sc[0]()); runTimeline(m.sim, sc[1]()); m.sim.ghosts[1].update(300); return [m.sim.ghosts[1].x, m.sim.ghosts[1].y]; };
  const a = run(), b = run();
  check('L7 corruption is deterministic across runs', a[0] === b[0] && a[1] === b[1]);
}

// ---- L7: standing ON the plate sends the unstable echo onto the trap ------
{
  const { sim, bot } = make(7);
  const sc = SCRIPTS[7](bot);
  runTimeline(sim, sc[0]());
  runTimeline(sim, (function* () {
    yield* bot.path([[3.5, 7.5], [7.5, 7.5]]);
    yield* bot.waitUntil(() => bot.door('D1').open, 600);
    yield* bot.path([[9.5, 7], [12.5, 10.5]], 5);   // naive: right on S2
    yield* bot.wait(40); yield* bot.commit();
  })());
  sim.step(0);
  for (let i = 0; i < 400; i++) sim.step(0);
  check('L7 naive placement arms the trap laser', bot.laser('LT').on);
  check('L7 naive placement leaves plate S2 released', !sim.puzzle.plates.find((p) => p.id === 'S2').active);
  // finishing the run with the naive echo cannot win
  runTimeline(sim, sc[2]());
  check('L7 naive placement cannot win', sim.status !== 'won');
}

// ---- L7: burning the unstable slot and trusting echo 3 also works -----------
{
  const { sim, bot } = make(7);
  const sc = SCRIPTS[7](bot);
  runTimeline(sim, sc[0]());
  runTimeline(sim, (function* () { yield* bot.wait(40); yield* bot.commit(); })()); // harmless burner
  runTimeline(sim, (function* () {   // reliable slot 3 holds S2 directly
    yield* bot.path([[3.5, 7.5], [7.5, 7.5]]);
    yield* bot.waitUntil(() => bot.door('D1').open, 600);
    yield* bot.path([[9.5, 7], [12.5, 10.5]], 5); yield* bot.wait(40); yield* bot.commit();
  })());
  runTimeline(sim, (function* () {
    yield* bot.path([[3.5, 7.5], [7.5, 7.5]]);
    yield* bot.waitUntil(() => bot.door('D1').open, 600);
    yield* bot.path([[13.5, 7]], 5);
    yield* bot.waitUntil(() => bot.door('E').open, 900);
    yield* bot.path([[15.5, 7], [17.5, 7], [22.5, 7]], 6); yield* bot.wait(30);
  })());
  check('L7 alternative: discard the unstable echo and trust a stable one', sim.status === 'won');
}

// ---- L8: cycles are pure functions of the tick (echoes can synchronise) -------
{
  const { sim } = make(8);
  const d = sim.puzzle.doors.find((x) => x.id === 'CD1');
  const open = (t) => sim.puzzle.doorCycleOpen(d, t);
  check('L8 cycle door repeats every period', [0, 50, 119].every((t) => open(t) && open(t + 300) && open(t + 600)) && [120, 200, 299].every((t) => !open(t) && !open(t + 300)));
}

// ---- L9: crystals obey slot order + sequence ------------------------------
{
  const { sim, bot } = make(9);
  // echo 1 presses the WRONG crystal (cB belongs to echo 2)
  runTimeline(sim, (function* () { yield* bot.path([[3.5, 10.5]]); yield* bot.wait(30); yield* bot.press(6); yield* bot.commit(); })());
  for (let i = 0; i < 120; i++) sim.step(0);
  const rejected = sim.drain().some((e) => e.type === 'crystal-reject' && e.id === 'cB');
  check('L9 wrong echo is rejected by a crystal', rejected && !bot.crystal('cB').active);
}
{
  const { sim, bot } = make(9);
  const sc = SCRIPTS[9](bot);
  runTimeline(sim, sc[0]());
  // echo 2 presses cB BEFORE cA is glowing: must be rejected by the sequence rule
  runTimeline(sim, (function* () { yield* bot.path([[3.5, 10.5]]); yield* bot.press(6); yield* bot.commit(); })());
  for (let i = 0; i < 10; i++) sim.step(0);
  sim.drain();
  for (let i = 0; i < 60; i++) sim.step(0);
  const ev = sim.drain();
  check('L9 sequence: cB ignores echo 2 while cA is dark', ev.some((e) => e.type === 'crystal-reject' && e.why === 'seq') || !bot.crystal('cB').active);
}
{
  const { sim, bot } = make(9);
  const sc = SCRIPTS[9](bot);
  runTimeline(sim, sc[0]());
  runTimeline(sim, sc[1]());
  for (let i = 0; i < 200; i++) sim.step(0);
  check('L9 two overlapping memories raise the bridge', bot.bridge('b1').active);
  for (let i = 0; i < 500; i++) sim.step(0);
  check('L9 the bridge disappears when a memory fades', !bot.bridge('b1').active);
}

// ---- L9: standing on a vanished bridge is fatal (temporary) ---------------
{
  const { sim, bot } = make(9);
  sim.player.x = 9 * 32; sim.player.y = 7 * 32;
  sim.step(0);
  check('L9 no bridge, no footing', sim.status === 'dead' && sim.reason === 'fell');
}

// ---- L10: trap armed by the naive crystal position --------------------------
{
  const { sim, bot } = make(10);
  const sc = SCRIPTS[10](bot);
  runTimeline(sim, sc[0]());
  runTimeline(sim, (function* () {
    yield* bot.path([[3.5, 5.5]], 5);   // naive: stand right on the crystal
    yield* bot.waitUntil(() => bot.pz().isActive('RS'), 900);
    yield* bot.wait(60); yield* bot.press(8); yield* bot.wait(10); yield* bot.commit();
  })());
  for (let i = 0; i < 240; i++) sim.step(0);
  check('L10 naive crystal placement lands on the trap plate', sim.puzzle.plates.find((p) => p.id === 'T2').active);
  check('L10 naive crystal placement does not wake the crystal', !bot.crystal('cM').active);
}

// ---- restarts reset everything -----------------------------------------------
{
  const { sim, bot } = make(9);
  const sc = SCRIPTS[9](bot);
  runTimeline(sim, sc[0]());
  runTimeline(sim, sc[1]());
  for (let i = 0; i < 100; i++) sim.step(0);
  sim.restartTimeline();
  check('restart timeline keeps echoes', sim.ghosts.length === 2);
  check('restart timeline resets time and puzzle state', sim.tick === 0 && !bot.crystal('cA').active && !bot.bridge('b1').active && sim.status === 'playing');
  const idsBefore = sim.ghosts.map((g) => g.id);
  sim.restartLevel();
  check('restart level clears echoes and counters', sim.ghosts.length === 0 && sim.tick === 0 && sim.timelines === 1 && sim.totalTicks === 0);
  runTimeline(sim, sc[0]());
  check('re-recording after a restart yields a fresh echo', sim.ghosts.length === 1 && !idsBefore.includes(sim.ghosts[0].id));
}
{
  const { sim, bot } = make(6);
  runTimeline(sim, bot.flip());
  sim.restartTimeline();
  check('restart returns the player to dimension A', sim.player.dim === 'A');
}

// ---- undo removes the newest echo only --------------------------------------
{
  const { sim, bot } = make(3);
  const sc = SCRIPTS[3](bot);
  runTimeline(sim, sc[0]()); runTimeline(sim, sc[1]());
  const first = sim.ghosts[0];
  sim.undoGhost();
  check('undo drops only the newest echo', sim.ghosts.length === 1 && sim.ghosts[0] === first && sim.timelines === 2);
}


// ======================= Expansion 2 (levels 11-15) =========================
const runAll = (id, skip = []) => {
  const { sim, bot } = make(id);
  const sc = SCRIPTS[id](bot);
  sc.forEach((fn, i) => { if (!skip.includes(i)) runTimeline(sim, fn()); });
  return sim;
};

// ---- L11: the AI mirrors the LATEST echo, deterministically ------------------
{
  const { sim, bot } = make(11);
  const sc = SCRIPTS[11](bot);
  check('L11 no AI before any echo exists', !sim.ai.present);
  runTimeline(sim, sc[0]());
  sim.step(0);
  const rec = sim.ghosts[0].recording.frame(sim.tick - 1);
  check('L11 AI mirrors echo 1 across the room (x -> W-x)', sim.ai.present && Math.abs(sim.ai.x - (768 - rec.x)) < 0.01 && Math.abs(sim.ai.y - rec.y) < 0.01);
  runTimeline(sim, sc[1]()); runTimeline(sim, sc[2]());
  for (let i = 0; i < 90; i++) sim.step(0);
  check('L11 AI now follows echo 3 and trips sensor X', sim.puzzle.plates.find((p) => p.id === 'X').active && !sim.puzzle.lasers.find((l) => l.id === 'LR').on);
  // deterministic: same inputs -> same AI path
  const a = runAll(11, [3]), c = runAll(11, [3]);
  check('L11 AI behaviour is reproducible', a.ai.x === c.ai.x && a.ai.y === c.ai.y);
}
{ // misleading order: record the A-holder LAST and the AI trips the lockdown sensor instead
  const { sim, bot } = make(11);
  const sc = SCRIPTS[11](bot);
  runTimeline(sim, sc[1]()); runTimeline(sim, sc[2]()); runTimeline(sim, sc[0]()); // A holder last
  for (let i = 0; i < 200; i++) sim.step(0);
  const z = sim.puzzle.plates.find((p) => p.id === 'Z').active;
  const lr = sim.puzzle.lasers.find((l) => l.id === 'LR').on;
  const le = sim.puzzle.lasers.find((l) => l.id === 'LE').on;
  check('L11 wrong lesson: AI trips lockdown sensor, barrier stays up', z && lr && le);
  const w = makeBot(() => sim);
  runTimeline(sim, w.path([[10.5, 7]], 5)); runTimeline(sim, w.path([[13.5, 7]], 5));
  runTimeline(sim, w.wait(60)); runTimeline(sim, w.path([[17, 7]], 6));
  check('L11 wrong lesson: player dies at the barrier', sim.status === 'dead');
}

// ---- L12: three realities, reality-specific objects --------------------------
{
  const { sim, bot } = make(12);
  runTimeline(sim, bot.flip()); runTimeline(sim, bot.flip());
  check('L12 Q cycles A > B > C', sim.player.dim === 'C');
  runTimeline(sim, bot.flip());
  check('L12 ...and back to A', sim.player.dim === 'A');
  const wallA = sim.solidAt(5, 6, 'A'), wallB = sim.solidAt(5, 6, 'B');
  check('L12 centre wall exists in A, absent in B (layout changes per reality)', wallA && !wallB);
  const pc = sim.puzzle.plates.find((p) => p.id === 'PC');
  sim.player.x = 3.5 * 32; sim.player.y = 2.5 * 32;
  sim.puzzle.update(0, [sim.player], sim.player);
  check('L12 C-only plate ignores someone standing there in A', !pc.active);
  sim.player.dim = 'C'; sim.puzzle.update(1, [sim.player], sim.player);
  check('L12 C-only plate works in C', pc.active);
  check('L12 platform does not exist in A (void is deadly)', !sim.puzzle.onPlatform(12 * 32, 5 * 32, 'A'));
  const s2 = runAll(12);
  check('L12 full solution wins', s2.status === 'won');
  const noRealityHop = make(12); // naive: walk straight in A cannot cross the wall
  runTimeline(noRealityHop.sim, noRealityHop.bot.path([[8, 7]], 5, 300));
  check('L12 cannot pass the wall while staying in A', noRealityHop.sim.player.x < 5 * 32);
}

// ---- L13: relay energy, hand-off, three-way combination -----------------------
{
  const { sim, bot } = make(13);
  const sc = SCRIPTS[13](bot);
  runTimeline(sim, sc[0]()); runTimeline(sim, sc[1]());
  // without echo 3 the hand-off never happens and the great door never opens
  for (let i = 0; i < 700; i++) sim.step(0);
  check('L13 no echo 3 => no charged plate => great door stays shut', !sim.puzzle.doors.find((d) => d.id === 'D2').open);
}
{
  const { sim, bot } = make(13);
  const sc = SCRIPTS[13](bot);
  for (let i = 0; i < 3; i++) runTimeline(sim, sc[i]());
  let handed = false, charged3 = false;
  for (let i = 0; i < 700; i++) {
    sim.step(0);
    if (sim.drain().some((e) => e.type === 'transfer')) handed = true;
    if (sim.puzzle.chargeOf(sim.ghosts[2]) > 0) charged3 = true;
  }
  check('L13 energy is handed from echo 2 to echo 3', handed && charged3);
  check('L13 charged plate + plate + button latch the great door open', sim.puzzle.doors.find((d) => d.id === 'D2').open);
  // charge is temporary: a plain actor on the charged plate does nothing
  const cp = sim.puzzle.plates.find((p) => p.id === 'CP');
  const plain = { x: cp.rect.x + 16, y: cp.rect.y + 16, act: false, dim: 'A', isGhost: false };
  sim.puzzle.reset();
  sim.puzzle.update(0, [plain], plain);
  check('L13 uncharged actor cannot press a charged plate', !cp.active);
}

// ---- L14: unstable zones and frozen echoes -----------------------------------------
{
  const { sim, bot } = make(14);
  runTimeline(sim, bot.path([[4.5, 10.5]], 5));
  const inZone = sim.burn;
  const q = make(14);
  runTimeline(q.sim, q.bot.path([[1.5, 9.5]], 5));
  check('L14 unstable zone burns the recording window', inZone > 0 && q.sim.burn === 0 && sim.timeLeft < q.sim.timeLeft + 5);
  check('L14 timeline ends early when the window burns out', (() => {
    const z = make(14).sim;
    for (let i = 0; i < 40; i++) z.step(0);
    z.player.x = 4.5 * 32; z.player.y = 10.5 * 32;
    let ended = false;
    for (let i = 0; i < 1800 && !ended; i++) { z.step(0); ended = z.ghosts.length === 1; }
    return ended && z.tick < 1800 / 4;
  })());
}
{
  const { sim, bot } = make(14);
  const sc = SCRIPTS[14](bot);
  runTimeline(sim, sc[0]());
  const g = sim.ghosts[0];
  g.update(10); const before = g.x;
  g.update(100); const frozenPos = g.x; const f1 = g.frozen;
  g.update(300); const f2 = g.x;
  g.update(330); const resumed = g.frozen;
  check('L14 echo 1 is frozen in place, then resumes', f1 && frozenPos === f2 && !resumed && before !== undefined);
  check('L14 frozen echo wakes its crystal late (shifted by the freeze)', (() => {
    const s = make(14).sim; const b = makeBot(() => s); runTimeline(s, SCRIPTS[14](b)[0]());
    let first = -1; for (let i = 0; i < 700; i++) { s.step(0); if (first < 0 && s.puzzle.isActive('cA')) first = i; }
    return first >= 300;
  })());
}

// ---- L15: everything, and the AI ordering matters -----------------------------------
{
  const win = runAll(15);
  check('L15 full solution wins', win.status === 'won');
  const { sim, bot } = make(15);
  const sc = SCRIPTS[15](bot);
  runTimeline(sim, sc[3]()); runTimeline(sim, sc[0]()); runTimeline(sim, sc[1]()); runTimeline(sim, sc[2]());
  for (let i = 0; i < 60; i++) sim.step(0);
  check('L15 echo order matters: last echo is not the AI lesson => barrier stays', sim.puzzle.lasers.find((l) => l.id === 'LR').on);
}

// ---- restart resets all new state ------------------------------------------------------
{
  const { sim, bot } = make(13);
  const sc = SCRIPTS[13](bot);
  runTimeline(sim, sc[0]()); runTimeline(sim, sc[1]());
  for (let i = 0; i < 150; i++) sim.step(0);
  sim.restartTimeline();
  check('restart timeline clears relay charge and keeps echoes', sim.puzzle.charge.size === 0 && sim.ghosts.length === 2 && sim.burn === 0);
  sim.restartLevel();
  check('restart level clears echoes', sim.ghosts.length === 0 && !sim.ai?.present);
}

// ======================= Expansion 3 (levels 16-20) =========================
const stand = (sim, px, py) => { sim.player.x = px * 32; sim.player.y = py * 32; sim.player.vx = sim.player.vy = 0; };
const idle = (sim, n) => { for (let i = 0; i < n && sim.status === 'playing'; i++) sim.step(0); };

// ---- sequence lock: in order opens, wrong order / too slow fails ----------------
{
  const A = make(18).sim;
  const sq = A.puzzle.sequences[0];
  stand(A, 10.5, 2.5); idle(A, 5); // S1 (dim A)
  check('L18 first pad in order advances the sequence', sq.idx === 1 && !sq.failed);
  const B = make(18).sim;
  stand(B, 13.5, 6.5); idle(B, 5); // S3 first
  check('L18 wrong order marks the sequence failed (SQ! on)', B.puzzle.sequences[0].failed && B.puzzle.triggers['SQ!'] && !B.puzzle.triggers.SQ);
  check('L18 failed sequence arms the laser LF', B.puzzle.lasers.find((l) => l.id === 'LF').on);
  const sim = runAll(18);
  check('L18 correct sequence + echoes wins', sim.status === 'won');
  const C = runAll(18, [3]); // drop echo 4 (S2 holder)
  check('L18 without the S2 echo the player cannot win', C.status !== 'won');
}

// ---- jam windows on a ghost (multi-window freeze) --------------------------------
{
  const sim = runAll(16, [2]);
  const g = sim.ghosts[1];
  const w = g.windows.find((x) => x.kind === 'jam');
  check('L16 echo 2 carries a jam window', !!w && g.windowAt(w.from + 1)?.kind === 'jam' && g.frozenLeft(w.from + 1) > 0);
  check('L16 replay clock resumes after the jam (shifted)', g.replayTick(w.to + 20) < w.to + 20 && g.replayTick(w.from - 1) === w.from - 1);
  check('L16 jam only hits echo 2', !sim.ghosts[0].windows.some((x) => x.kind === 'jam'));
}
{
  const sim = runAll(16);
  check('L16 full solution wins', sim.status === 'won');
  const bad = runAll(16, [1]);
  check('L16 without echo 2 the sequence never completes', bad.status !== 'won' && !bad.puzzle.triggers.SQ);
}

// ---- levers toggle on the rising edge, '!' negation swaps bridges ----------------------
{
  const { sim } = make(17);
  const lv = sim.puzzle.levers[0];
  stand(sim, lv.cx / 32, lv.cy / 32);
  const press = () => { sim.step(IN.ACT); sim.step(0); };
  const before = lv.on; press();
  check('L17 lever toggles once per press', lv.on === !before);
  sim.step(IN.ACT); sim.step(IN.ACT); sim.step(IN.ACT);
  check('L17 holding ACT does not re-toggle', lv.on === before);
  const b1 = sim.puzzle.bridges.find((b) => b.id === 'b1'), b2 = sim.puzzle.bridges.find((b) => b.id === 'b2');
  sim.step(0); sim.step(0);
  check('L17 exactly one of the two bridges is solid', b1.active !== b2.active || (!!b1.on !== !!b2.on));
}
{
  const sim = runAll(17);
  check('L17 full solution wins', sim.status === 'won');
  const bad = runAll(17, [1]);
  check('L17 without the late lever echo the player cannot cross twice', bad.status !== 'won');
}

// ---- L19: the floor really collapses; echoes are immune ------------------------------------
{
  const { sim } = make(19);
  idle(sim, 700);
  check('L19 a player who lingers is lost to the collapsing floor', sim.status === 'dead');
  const win = runAll(19);
  check('L19 full solution wins before the wave arrives', win.status === 'won' && win.tick < 620);
  const c = win.collapse[0];
  check('L19 collapse wave is deterministic and monotonic', win.collapsedAt(1, 1, c.from + 200) && !win.collapsedAt(22, 1, c.from + 1));
  const late = runAll(19, [1]);
  check('L19 without the button echo the exit door stays shut', late.status !== 'won');
}

// ---- L20: the AI sensor needs the right lesson -------------------------------------------------
{
  const sim = runAll(20);
  check('L20 full solution wins', sim.status === 'won');
  const noLesson = runAll(20, [4]);
  check('L20 without the AI lesson the barrier stays on and the level is not won', noLesson.status !== 'won' && noLesson.puzzle.lasers.find((l) => l.id === 'LR').on);
  const lvl20 = lvl(20);
  check('L20 is a finale gate, not the end of the game', lvl20.finale && lvl20.ending === 'source' && lvl20.id === 20);
}

// ---- structure: chapter-2 levels are well-formed -----------------------------------------------
for (const id of [16, 17, 18, 19, 20]) {
  const L = lvl(id);
  check(`L${id} has intro (kicker/mechanic/objective/text), outro, theme and hints`, !!(L.intro?.kicker && L.intro.mechanic && L.intro.objective && L.intro.text && L.outro && L.theme?.A && L.hints?.length));
}
check('Levels 16-20 have distinct themes', new Set([16, 17, 18, 19, 20].map((i) => JSON.stringify(lvl(i).theme))).size === 5);

// ======================= Expansion 4 (levels 21-25, Chapter 5) =========================
const overlapBox = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
const finals = (id) => { const sim = runAll(id); return sim; };

// ---- observation zones count bodies exactly ------------------------------------------------------------
{
  const { sim, bot } = make(21);
  const sc = SCRIPTS[21](bot);
  runTimeline(sim, sc[0]());
  idle(sim, 300);
  check('L21 one echo in zone 1 opens door 1', sim.puzzle.isActive('Z1') && sim.puzzle.doors.find((d) => d.id === 'D1').open);
  sim.restartTimeline();
  runTimeline(sim, sc[0]()); // a second echo in the same zone: "exactly one" is broken
  idle(sim, 400);
  check('L21 two echoes in zone 1 (exactly-one) closes door 1', !sim.puzzle.isActive('Z1') && !sim.puzzle.doors.find((d) => d.id === 'D1').open);
}
{
  const { sim, bot } = make(21);
  const sc = SCRIPTS[21](bot);
  runTimeline(sim, sc[0]()); runTimeline(sim, sc[1]()); runTimeline(sim, sc[2]());
  idle(sim, 500);
  check('L21 exactly two echoes switch the first beam off', sim.puzzle.isActive('Z2') && !sim.puzzle.lasers.find((l) => l.id === 'LG').on);
  sim.restartTimeline();
  runTimeline(sim, sc[2]()); // a third echo in zone 2
  idle(sim, 700);
  check('L21 a third echo in zone 2 breaks the count: beam back on', !sim.puzzle.isActive('Z2') && sim.puzzle.lasers.find((l) => l.id === 'LG').on);
}
{
  const sim = runAll(21, [4]);
  check('L21 a lone echo in the last zone is not enough (player must be there too)', !sim.puzzle.isActive('Z3'));
  const full = runAll(21);
  check('L21 full solution wins', full.status === 'won');
  const noPlayerZone = make(21); const sc = SCRIPTS[21](noPlayerZone.bot);
  for (let i = 0; i < 4; i++) runTimeline(noPlayerZone.sim, sc[i]());
  idle(noPlayerZone.sim, 800);
  check('L21 final door stays shut while only the echo stands in zone 3', !noPlayerZone.sim.puzzle.doors.find((d) => d.id === 'DX').open);
}

// ---- L22: false memories ---------------------------------------------------------------------------------
{
  const L = lvl(22);
  const real = (x, y) => L.map[y][x];
  const lies = L.mirage.every((m) => { for (let y = m.y; y < m.y + m.h; y++) for (let x = m.x; x < m.x + m.w; x++) { if (m.show === 'floor' ? real(x, y) !== 'v' : real(x, y) !== '.') return false; } return true; });
  check('L22 every shimmering "floor" tile is really void and every shimmering "void" tile is really floor', lies);
  const decoysOk = L.decoys.every((d) => !L.plates.some((p) => p.x === d.x && p.y === d.y) && real(d.x, d.y) !== '#');
  check('L22 decoy plates are not real plates', decoysOk);
  const a = make(22).sim; stand(a, 13.5, 6.5); idle(a, 3);
  check('L22 stepping on a shimmering floor drops you into the void', a.status === 'dead' && a.reason === 'fell');
  const b2 = make(22).sim; stand(b2, 11.5, 4.5); idle(b2, 3);
  check('L22 a shimmering "void" tile is actually safe floor', b2.status === 'playing');
  const sim = runAll(22);
  check('L22 full solution wins', sim.status === 'won');
  // false memory: echo 2 slides off its plate at the scripted tick - deterministic
  const { sim: s2, bot } = make(22); const sc = SCRIPTS[22](bot);
  runTimeline(s2, sc[0]()); runTimeline(s2, sc[1]());
  const c = lvl(22).corrupt[0];
  let before = false, after = true;
  for (let i = 0; i < c.at + 40; i++) {
    s2.step(0);
    if (s2.tick === c.at - 5) before = s2.puzzle.isActive('P2');
    if (s2.tick === c.at + 30) after = s2.puzzle.isActive('P2');
  }
  check('L22 echo 2 holds its plate until its memory breaks, then drops it', before && !after);
  const late = runAll(22); // the same plan, but linger: finish only after the glitch
  const { sim: s3, bot: b3 } = make(22); const sc3 = SCRIPTS[22](b3);
  runTimeline(s3, sc3[0]()); runTimeline(s3, sc3[1]()); runTimeline(s3, sc3[2]());
  idle(s3, c.at + 60 - s3.tick);
  check('L22 once echo 2 has glitched the red wall is back on (the player must beat the clock)', s3.puzzle.lasers.find((l) => l.id === 'LR').on);
}

// ---- L23: moving structures ------------------------------------------------------------------------------
{
  const { sim, bot } = make(23);
  const sc = SCRIPTS[23](bot);
  const F1 = sim.puzzle.movers.find((m) => m.id === 'F1');
  runTimeline(sim, sc[0]());
  idle(sim, 300);
  check('L23 floor F1 slides out only while plate A is held', F1.prog === 1 && F1.x === 10 * 32);
  sim.puzzle.triggers.PA = false; for (let i = 0; i < 70; i++) sim.puzzle.advanceMovers(null);
  check('L23 floor F1 glides back when the plate is released', F1.prog === 0);
  sim.restartTimeline();
  check('L23 restart resets the movers', F1.prog === 0 && F1.x === 7 * 32);
}
{
  const { sim } = make(23);
  const F1 = sim.puzzle.movers.find((m) => m.id === 'F1');
  stand(sim, 7.5, 6.5); sim.puzzle.triggers.PA = true;
  for (let i = 0; i < 80; i++) sim.puzzle.advanceMovers(sim.player);
  check('L23 a floor mover carries the player standing on it', F1.prog === 1 && sim.player.x > 10 * 32 && sim.player.x < 12 * 32);
}
{
  const { sim } = make(23);
  const W1 = sim.puzzle.movers.find((m) => m.id === 'W1');
  sim.puzzle.triggers.PB = true; for (let i = 0; i < 100; i++) sim.puzzle.advanceMovers(null);
  check('L23 shutter W1 retracts while plate B is held', W1.prog === 1 && !sim.puzzle.doorBlocks(14.5 * 32, 6.5 * 32));
  stand(sim, 14.5, 6.5); sim.puzzle.triggers.PB = false;
  for (let i = 0; i < 400; i++) sim.puzzle.advanceMovers(sim.player);
  check('L23 a closing shutter never crushes the player standing in it', !overlapBox({ x: W1.x, y: W1.y, w: W1.w, h: W1.h }, { x: sim.player.x - 9, y: sim.player.y - 9, w: 18, h: 18 }));
  const { sim: s2 } = make(23); s2.puzzle.triggers.PB = false; for (let i = 0; i < 10; i++) s2.puzzle.advanceMovers(null);
  check('L23 shutter blocks the doorway by default', s2.puzzle.doorBlocks(14.5 * 32, 6.5 * 32));
}
{
  const win = runAll(23);
  check('L23 full solution wins', win.status === 'won');
  const noButton = runAll(23, [3]);
  check('L23 without echo 4 pressing the control node the red wall stays on', noButton.status !== 'won');
  const { sim, bot } = make(23); const sc = SCRIPTS[23](bot);
  runTimeline(sim, sc[1]());   // echo 2 recorded WITHOUT echo 1: nobody holds plate A
  check('L23 order matters: with nobody holding plate A the floor never comes and the rider falls', sim.status === 'dead' && sim.reason === 'fell');
}

// ---- L24: the perfect loop ---------------------------------------------------------------------------------
{
  const { sim, bot } = make(24); const sc = SCRIPTS[24](bot);
  for (let i = 0; i < 3; i++) runTimeline(sim, sc[i]());
  idle(sim, 700);
  const LV = sim.puzzle.levers[0];
  check('L24 echo 3 pulls the lever and the floor stays across', LV.on && sim.puzzle.movers[0].prog === 1);
  sim.restartTimeline();
  check('L24 the lever and floor reset with the timeline', !sim.puzzle.levers[0].on && sim.puzzle.movers[0].prog === 0);
}
{
  const { sim, bot } = make(24); const sc = SCRIPTS[24](bot);
  for (let i = 0; i < 4; i++) runTimeline(sim, sc[i]());
  const g4 = sim.ghosts[3];
  check('L24 echo 4 carries a signal jam', g4.windows.some((w) => w.kind === 'jam') && g4.replayTick(500) < 500);
  const q = sim.puzzle.sequences[0];
  stand(sim, 19.5, 3.5); idle(sim, 3);
  check('L24 pressing pad 3 first spoils the sequence', q.failed && !q.done);
}
{
  const win = runAll(24);
  check('L24 full solution wins', win.status === 'won');
  const { sim, bot } = make(24); const sc = SCRIPTS[24](bot);
  for (let i = 0; i < 5; i++) runTimeline(sim, sc[i]());
  stand(sim, 19.5, 9.5); idle(sim, 900);
  check('L24 zone 3 alone does not open the exit door: pad 3 was never pressed', !sim.puzzle.doors.find((d) => d.id === 'DX').open && sim.puzzle.isActive('Z3') === true && !sim.puzzle.sequences[0].done);
}

// ---- L25: plate, then zone, then sensor ------------------------------------------------------------------
{
  const win = runAll(25);
  check('L25 full solution wins', win.status === 'won');
  const { sim, bot } = make(25); const sc = SCRIPTS[25](bot);
  for (let i = 0; i < 3; i++) runTimeline(sim, sc[i]()); // crystals + the zone echo only: the plate is never pressed
  const q = sim.puzzle.sequences[0];
  stand(sim, 13.5, 3.5); idle(sim, 1500); // the player sits in the zone from tick 0; the echo arrives later
  check('L25 stepping into the zone before the plate spoils the sequence', q.failed && !q.done);
}
{
  // the sensor only answers the AI
  const { sim } = make(25); stand(sim, 19.5, 10.5); idle(sim, 10);
  check('L25 the red sensor ignores the player', !sim.puzzle.isActive('X'));
  // a hasty echo 5 (no wait) makes the sensor fire before the zone: wrong order
  const { sim: s, bot } = make(25); const sc = SCRIPTS[25](bot);
  for (let i = 0; i < 4; i++) runTimeline(s, sc[i]());
  runTimeline(s, (function* () { yield* bot.path([[4.5, 10.5]], 5); yield* bot.wait(10); yield* bot.commit(); })());
  runTimeline(s, sc[5]());
  check('L25 a hasty last lesson (sensor too early) cannot win', s.status !== 'won');
  const noLesson = runAll(25, [4]);
  check('L25 without the AI lesson the exit stays shut', noLesson.status !== 'won');
}

// ---- determinism of the new chapter ----------------------------------------------------------------------------------
for (const id of [21, 22, 23, 24, 25]) {
  const a = runAll(id), b = runAll(id);
  const same = a.status === b.status && a.tick === b.tick && a.ghosts.length === b.ghosts.length &&
    a.ghosts.every((g, i) => g.recording.length === b.ghosts[i].recording.length && [0, 100, 300, 600].every((t) => { const f = g.recording.frame(Math.min(t, g.recording.length - 1)), h = b.ghosts[i].recording.frame(Math.min(t, g.recording.length - 1)); return f.x === h.x && f.y === h.y && f.act === h.act; }));
  check(`L${id} replay is deterministic (two full runs identical)`, same);
}
for (const id of [21, 22, 23, 24, 25]) {
  const L = lvl(id);
  check(`L${id} has intro (kicker/mechanic/objective/text), outro, theme, hints and chapter 3`, !!(L.chapter === 3 && L.intro?.kicker && L.intro.mechanic && L.intro.objective && L.intro.text && L.outro && L.theme?.A && L.hints?.length));
}
check('Levels 21-25 have distinct themes', new Set([21, 22, 23, 24, 25].map((i) => JSON.stringify(lvl(i).theme))).size === 5);
check('Level 25 is a chapter milestone, not the end of the game', lvl(25).ending === 'architect' && lvl(25).finale && !/THE END|GAME COMPLETED/i.test(JSON.stringify(lvl(25))));

console.log(failed ? `\n${failed} FAILED` : '\nall behaviour tests passed');
process.exit(failed ? 1 : 0);
