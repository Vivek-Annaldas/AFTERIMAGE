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

console.log(failed ? `\n${failed} FAILED` : '\nall behaviour tests passed');
process.exit(failed ? 1 : 0);
