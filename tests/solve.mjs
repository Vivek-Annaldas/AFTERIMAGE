// Headless verification: scripted bot plays every level through the real
// Simulation (no Phaser) to prove each is beatable AND needs its ghosts.
import { LEVELS } from '../src/game/levels.js';
import { Simulation } from '../src/game/Simulation.js';
import { makeBot, SCRIPTS, runTimeline } from './bot.mjs';

let failures = 0;
const only = process.argv[2] ? Number(process.argv[2]) : null;
for (const level of LEVELS) {
  if (only && level.id !== only) continue;
  if (!SCRIPTS[level.id]) { console.log(`SKIP L${level.id} (no script)`); continue; }
  const sim = new Simulation(level);
  const bot = makeBot(() => sim);
  const scripts = SCRIPTS[level.id](bot);
  const log = [];
  let broke = false;
  for (let i = 0; i < scripts.length; i++) {
    runTimeline(sim, scripts[i]());
    const last = i === scripts.length - 1;
    log.push(`T${i + 1}:${sim.status}@${sim.tick}`);
    if (!last && (sim.status !== 'playing' || sim.ghosts.length !== i + 1)) {
      console.log(`FAIL L${level.id}: timeline ${i + 1} broke (${sim.status}, ghosts=${sim.ghosts.length})`);
      failures++; broke = true;
      break;
    }
  }
  if (broke) continue;
  const won = sim.status === 'won';

  // negative test: the final script without any echoes must NOT win
  const solo = new Simulation(level);
  const soloBot = makeBot(() => solo);
  const soloScripts = SCRIPTS[level.id](soloBot);
  runTimeline(solo, soloScripts[soloScripts.length - 1]());
  const soloWon = solo.status === 'won';

  // recording integrity: every ghost has a non-empty, distinct recording
  const recs = new Set(sim.ghosts.map((g) => g.recording));
  const integrity = sim.ghosts.length === scripts.length - 1 && recs.size === sim.ghosts.length && sim.ghosts.every((g) => g.recording.length > 0);

  // ablation: leaving out ANY single echo must make the level unwinnable
  let ablationOk = true;
  const ablated = [];
  for (let k = 0; k < scripts.length - 1; k++) {
    const a = new Simulation(level);
    const ab = makeBot(() => a);
    const sc = SCRIPTS[level.id](ab);
    sc.forEach((fn, i) => { if (i !== k) runTimeline(a, fn()); });
    if (a.status === 'won') { ablationOk = false; ablated.push(k + 1); }
  }

  const pass = won && !soloWon && integrity && ablationOk;
  if (!ablationOk) console.log(`  ablation: level won without echo ${ablated.join(',')}`);
  if (!pass) failures++;
  console.log(`${pass ? 'PASS' : 'FAIL'} L${level.id} ${level.name.padEnd(20)} won=${won} solo-won=${soloWon} all-echoes-needed=${ablationOk} ghosts=${sim.ghosts.length} ${log.join(' ')} time=${(sim.totalTicks / 60).toFixed(1)}s`);
}
process.exit(failures ? 1 : 0);
