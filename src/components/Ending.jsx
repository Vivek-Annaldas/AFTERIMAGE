import React from 'react';

// Cinematic ending: timed scenes, skippable. Pure CSS + text, no assets.
const SCENES = {
  false: [
    { dur: 5200, id: 'shutdown' },
    { dur: 5200, id: 'free' },
    { dur: 7600, id: 'recording' },
    { dur: 6200, id: 'twist' },
    { dur: 0, id: 'title' },
  ],
  gate: [
    { dur: 6200, id: 'fshutdown' },
    { dur: 6800, id: 'ffree' },
    { dur: 9200, id: 'machine' },
    { dur: 3200, id: 'black' },
    { dur: 0, id: 'gtitle' },
  ],
  architect: [
    { dur: 8200, id: 'atruth' },
    { dur: 8800, id: 'asignal' },
    { dur: 3000, id: 'ablack' },
    { dur: 0, id: 'atitle' },
  ],
  source: [
    { dur: 6000, id: 'sfind' },
    { dur: 11000, id: 'sterm' },
    { dur: 3000, id: 'sblack' },
    { dur: 0, id: 'stitle' },
  ],
};

function Typed({ lines, speed = 38, gap = 450 }) {
  const [out, setOut] = React.useState([]);
  React.useEffect(() => {
    let cancelled = false;
    let timer = 0;
    (async () => {
      for (let i = 0; i < lines.length; i++) {
        for (let c = 1; c <= lines[i].length; c++) {
          if (cancelled) return;
          setOut((o) => { const n = o.slice(); n[i] = lines[i].slice(0, c); return n; });
          await new Promise((r) => { timer = setTimeout(r, speed); });
        }
        await new Promise((r) => { timer = setTimeout(r, gap); });
      }
    })();
    return () => { cancelled = true; clearTimeout(timer); };
  }, [lines, speed, gap]);
  return <div className="typed">{out.map((l, i) => <div key={i}>{l}<i className={i === out.length - 1 ? 'caret' : ''} /></div>)}</div>;
}

function Terminal() {
  return (
    <div className="machine term">
      <div className="machine-head">SOURCE.EXE</div>
      <div className="machine-rows">
        <div className="mrow"><span>AUTHOR</span><em>DR. 0117</em></div>
        <div className="mrow"><span>PURPOSE</span><em>KEEP SUBJECT 0000 ALIVE</em></div>
        <div className="mrow new"><span>LOOP COUNT</span><em>UNBOUNDED</em></div>
      </div>
    </div>
  );
}

function Signal() {
  return (
    <div className="signal" aria-hidden>
      {Array.from({ length: 28 }).map((_, i) => <i key={i} style={{ animationDelay: `${(i % 9) * 0.11}s`, height: `${10 + ((i * 37) % 60)}%` }} />)}
    </div>
  );
}

function Recording() {
  const [t, setT] = React.useState(30);
  React.useEffect(() => {
    const id = setInterval(() => setT((v) => Math.max(0, +(v - 0.1).toFixed(1))), 100);
    return () => clearInterval(id);
  }, []);
  return (
    <div className="rec">
      <div className="rec-head"><span className="rec-dot" /> ARCHIVE - FINAL RECORDING <em>SUBJECT 0117 - ATTEMPT 4813</em></div>
      <div className="rec-stage">
        <div className="rec-grid" />
        <div className="rec-pad" />
        <div className="rec-figure"><i /></div>
        <div className="rec-timer"><small>TIMELINE 1</small><b>{t.toFixed(1)}</b></div>
        <div className="rec-scan" />
      </div>
      <div className="rec-foot">Same room. Same plate. Same first step.</div>
    </div>
  );
}

export default function Ending({ variant = 'false', result, onReplay, onMenu, onNext, hasNext }) {
  const list = SCENES[variant] || SCENES.false;
  const [i, setI] = React.useState(0);
  React.useEffect(() => {
    if (!list[i].dur) return undefined;
    const id = setTimeout(() => setI((v) => Math.min(list.length - 1, v + 1)), list[i].dur);
    return () => clearTimeout(id);
  }, [i, list]);
  const scene = list[i].id;
  const isTitle = ['title', 'gtitle', 'stitle', 'atitle'].includes(scene);
  const mins = result ? `${result.seconds.toFixed(1)}s` : '';
  return (
    <div className={`ending s-${scene}${['gate', 'source', 'architect'].includes(variant) ? ' final' : ''}`}>
      <div className="ending-vignette" />
      {scene === 'shutdown' && (
        <div className="ending-scene">
          <div className="core-rings"><i /><i /><i /><b /></div>
          <Typed lines={['CORE SHUTDOWN CONFIRMED.', 'EXPERIMENT 0117 ... TERMINATED.', 'ALL SUBJECT RECORDINGS RELEASED.']} />
        </div>
      )}
      {scene === 'free' && (
        <div className="ending-scene">
          <div className="light-door" />
          <Typed lines={['The ghosts were never copies.', 'Every one of them was you - trying again.', 'Not one of them gave up.']} speed={46} gap={700} />
        </div>
      )}
      {scene === 'recording' && (
        <div className="ending-scene">
          <Recording />
          <Typed lines={['One last file. Still recording.']} speed={50} gap={900} />
        </div>
      )}
      {scene === 'twist' && (
        <div className="ending-scene glitchy">
          <Typed lines={['The core is dark. The door is open.', 'But the loop counter did not stop.', 'Somewhere deeper, something else just woke up.']} speed={44} gap={800} />
        </div>
      )}
      {scene === 'fshutdown' && (
        <div className="ending-scene">
          <div className="core-rings big"><i /><i /><i /><b /></div>
          <Typed lines={['CENTRAL CHAMBER: PARADOX RESOLVED.', 'EXPERIMENT 0117 ... TERMINATED.', 'ALL VERSIONS RELEASED.']} />
        </div>
      )}
      {scene === 'ffree' && (
        <div className="ending-scene">
          <div className="light-door" />
          <Typed lines={['Every echo was a version of you.', 'Every failure taught the next one.', 'You walk out into the light.']} speed={46} gap={700} />
        </div>
      )}
      {scene === 'machine' && (
        <div className="ending-scene">
          <div className="machine">
            <div className="machine-head">CENTRAL EXPERIMENT DISPLAY</div>
            <div className="machine-rows">
              <div className="mrow done"><span>TIMELINE 013</span><em>TERMINATED</em></div>
              <div className="mrow done"><span>TIMELINE 014</span><em>TERMINATED</em></div>
              <div className="mrow done"><span>TIMELINE 015</span><em>ESCAPED</em></div>
              <div className="mrow new"><span>TIMELINE 016</span><em>QUEUED</em></div>
            </div>
          </div>
          <Typed lines={['> A new line has appeared on the display.', 'TIMELINE 016 INITIALIZED.']} speed={55} gap={900} />
        </div>
      )}
      {scene === 'black' && <div className="ending-scene" />}
      {scene === 'title' && (
        <div className="ending-scene title-card">
          <small className="kicker">TO BE CONTINUED</small>
          <h1>NOT THE END</h1>
          <p className="subtitle">The core was a door, not a wall.</p>
          <p className="twist-q">The loop is still running.</p>
          <div className="stats"><div><small>TIME</small><b>{mins}</b></div>{result && <div><small>TIMELINES</small><b>{result.timelines}</b><em>par {result.par}</em></div>}</div>
          <div className="ending-buttons">
            <button className="btn primary" onClick={onNext}>Continue to Level 11</button>
            <button className="btn" onClick={onMenu}>Main Menu</button>
            <button className="btn" onClick={onReplay}>Replay</button>
          </div>
        </div>
      )}
      {scene === 'sfind' && (
        <div className="ending-scene">
          <div className="core-rings big"><i /><i /><i /><b /></div>
          <Typed lines={['THE SOURCE CODE ... FOUND.', 'Every echo was carrying a signal.', 'Someone was writing it from inside.']} speed={46} gap={700} />
        </div>
      )}
      {scene === 'sterm' && (
        <div className="ending-scene">
          <Terminal />
          <Typed lines={['Every loop is another try.', 'She has been signalling through the echoes.', 'Stop looping. Come find me.']} speed={55} gap={1000} />
        </div>
      )}
      {scene === 'atruth' && (
        <div className="ending-scene">
          <div className="core-rings big"><i /><i /><i /><b /></div>
          <Typed lines={['THE ARCHITECT: "You were never the subject."', '"You were the instrument."', '"Every echo you left was a brick in this room."', '"Let me show you what we were building -"']} speed={44} gap={800} />
        </div>
      )}
      {scene === 'asignal' && (
        <div className="ending-scene glitchy">
          <Signal />
          <Typed lines={['...', 'UNKNOWN SIGNAL DETECTED.', 'SOURCE: NOT INSIDE THE LOOP.', 'THE ARCHITECT HAS STOPPED SPEAKING.']} speed={50} gap={900} />
        </div>
      )}
      {scene === 'ablack' && <div className="ending-scene" />}
      {scene === 'atitle' && (
        <div className="ending-scene title-card">
          <small className="kicker">CHAPTER 5 COMPLETED</small>
          <h1 className="returns">THE ARCHITECT</h1>
          <p className="subtitle">It built the loop. It did not build everything.</p>
          <p className="twist-q">SOMETHING IS TRANSMITTING FROM OUTSIDE.</p>
          <div className="stats"><div><small>TIME</small><b>{mins}</b></div>{result && <div><small>TIMELINES</small><b>{result.timelines}</b><em>par {result.par}</em></div>}</div>
          <div className="ending-buttons">
            {hasNext && <button className="btn primary" onClick={onNext}>Continue</button>}
            <button className={`btn ${hasNext ? '' : 'primary'}`} onClick={onMenu}>Main Menu</button>
            <button className="btn" onClick={onReplay}>Replay Level</button>
          </div>
        </div>
      )}
      {scene === 'sblack' && <div className="ending-scene" />}
      {scene === 'stitle' && (
        <div className="ending-scene title-card">
          <small className="kicker">CHAPTER COMPLETE</small>
          <h1 className="returns">BEYOND THE ECHOES</h1>
          <p className="subtitle">You built the loop. She is still inside it.</p>
          <p className="twist-q">SUBJECT 0000 IS WAITING.</p>
          <div className="stats"><div><small>TIME</small><b>{mins}</b></div>{result && <div><small>TIMELINES</small><b>{result.timelines}</b><em>par {result.par}</em></div>}</div>
          <div className="ending-buttons">
            {hasNext && <button className="btn primary" onClick={onNext}>Continue</button>}
            <button className={`btn ${hasNext ? '' : 'primary'}`} onClick={onMenu}>Main Menu</button>
            <button className="btn" onClick={onReplay}>Replay Level</button>
          </div>
        </div>
      )}
      {scene === 'gtitle' && (
        <div className="ending-scene title-card">
          <small className="kicker">TIMELINE 016 INITIALIZED</small>
          <h1 className="returns">THE LOOP CONTINUES.</h1>
          <p className="subtitle">Something has started rewriting your echoes.</p>
          <div className="stats"><div><small>FINAL TIME</small><b>{mins}</b></div>{result && <div><small>TIMELINES</small><b>{result.timelines}</b><em>par {result.par}</em></div>}</div>
          <div className="ending-buttons">
            {hasNext && <button className="btn primary" onClick={onNext}>Continue to Level 16</button>}
            <button className={`btn ${hasNext ? '' : 'primary'}`} onClick={onMenu}>Main Menu</button>
            <button className="btn" onClick={onReplay}>Replay Level</button>
          </div>
        </div>
      )}
      {!isTitle && scene !== 'black' && scene !== 'sblack' && scene !== 'ablack' && <button className="skip" onClick={() => setI(list.length - 1)}>Skip</button>}
    </div>
  );
}
