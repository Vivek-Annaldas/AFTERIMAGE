import React from 'react';
import { registry } from '../progress/registry.js';
import LevelThumb from './LevelThumb.jsx';

export default function LevelSelect({ store, onPick, onBack }) {
  const frontier = store.frontier;
  const done = store.completed, total = store.total;
  const pct = total ? Math.round((done / total) * 100) : 0;
  return (
    <div className="screen levels-screen">
      <h2 className="title">Select Level</h2>
      <div className="progress-wrap" aria-label={`${done} of ${total} levels completed`}>
        <div className="progress-bar"><i style={{ width: `${pct}%` }} /></div>
        <span>{done} / {total} completed</span>
      </div>
      {registry.chapters().map((ch) => (
        <section key={ch.id} className="chapter">
          {registry.chapters().length > 1 && <h3 className="chapter-name">Part {ch.id} - {ch.name}</h3>}
          <div className="level-grid">
            {ch.levels.map((l) => {
              const unlocked = store.isUnlocked(l.id);
              const rec = store.level(l.id);
              const completed = !!rec?.done;
              const current = unlocked && !completed && l.id === frontier;
              const state = completed ? 'completed' : current ? 'current' : unlocked ? 'open' : 'locked';
              return (
                <button key={l.id} className={`level-card ${state} ${l.id > 5 ? 'deep' : ''}`} disabled={!unlocked} onClick={() => onPick(l.id)} aria-label={`Level ${l.id} ${l.name} ${state}`}>
                  <LevelThumb level={l} state={state} />
                  <span className="lv-head">
                    <span className="lv-num">{String(l.id).padStart(2, '0')}</span>
                    <span className="lv-badge">
                      {completed && <b className="chk" title="Completed">&#10003;</b>}
                      {current && <b className="cur">NOW</b>}
                      {state === 'locked' && <b className="lock" title="Locked">&#128274;</b>}
                    </span>
                  </span>
                  <span className="lv-name">{l.name}</span>
                  <span className="lv-sub">{unlocked ? l.subtitle : 'Locked - finish the previous level'}</span>
                  {l.intro && unlocked && <span className="lv-tag">{l.intro.mechanic}</span>}
                  {completed && (
                    <>
                      <span className="lv-stars">{[1, 2, 3].map((i) => <b key={i} className={rec.stars >= i ? 'on' : ''}>&#9733;</b>)}</span>
                      {rec.bestSeconds > 0 && <span className="lv-best">best {rec.bestSeconds.toFixed(1)}s &middot; {rec.bestTimelines} timelines</span>}
                    </>
                  )}
                </button>
              );
            })}
          </div>
        </section>
      ))}
      <button className="btn" onClick={onBack}>Back</button>
    </div>
  );
}
