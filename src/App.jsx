import React, { useCallback, useEffect, useRef, useState } from 'react';
import MainMenu from './components/MainMenu.jsx';
import LevelSelect from './components/LevelSelect.jsx';
import HowToPlay from './components/HowToPlay.jsx';
import Settings from './components/Settings.jsx';
import GameHUD from './components/GameHUD.jsx';
import PauseMenu from './components/PauseMenu.jsx';
import LevelComplete from './components/LevelComplete.jsx';
import GameOver from './components/GameOver.jsx';
import IntroScreen from './components/IntroScreen.jsx';
import Ending from './components/Ending.jsx';
import { LEVELS } from './game/levels.js';
import TouchControls from './components/TouchControls.jsx';
import { GameController } from './game/GameController.js';
import { LevelManager } from './game/LevelManager.js';
import AuthScreen from './components/AuthScreen.jsx';
import { getSession } from './cloud/index.js';
import { useSession } from './cloud/useSession.js';
import { audio } from './game/Audio.js';

export default function App() {
  const [session, setSession] = useState(null);
  useEffect(() => {
    let alive = true;
    getSession().then((s) => { if (alive) { LevelManager.bind(s.store); setSession(s); } });
    return () => { alive = false; };
  }, []);
  useSession(session);
  const [screen, setScreen] = useState('menu');
  const [level, setLevel] = useState(1);
  const [overlay, setOverlay] = useState(null); // pause | complete | failed
  const [hud, setHud] = useState(null);
  const [result, setResult] = useState(null);
  const [toast, setToast] = useState(null);
  const ctrl = useRef(null);
  const mount = useRef(null);
  const overlayRef = useRef(null);
  overlayRef.current = overlay;
  const levelRef = useRef(1);
  levelRef.current = level;
  const toastTimer = useRef(0);
  const introRef = useRef(null);
  const levelDef = LEVELS.find((l) => l.id === level);

  const showToast = useCallback((msg) => {
    setToast({ msg, k: Math.random() });
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2200);
  }, []);

  const pause = useCallback(() => {
    if (overlayRef.current) return;
    ctrl.current?.api?.setPaused(true);
    setOverlay('pause');
  }, []);

  // create / destroy the Phaser game with the gameplay screen
  useEffect(() => {
    if (screen !== 'game') return undefined;
    const c = new GameController(mount.current, {
      onHud: setHud,
      onWin: (r) => { setResult(r); setOverlay(LEVELS.find((l) => l.id === r.level)?.ending ? 'ending' : 'complete'); },
      onFailed: () => setOverlay('failed'),
      onPause: pause,
      onToast: showToast,
    });
    ctrl.current = c;
    c.startLevel(level, introRef.current === level);
    return () => { c.destroy(); ctrl.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screen]);

  useEffect(() => {
    if (screen === 'game' && ctrl.current) ctrl.current.startLevel(level, introRef.current === level);
  }, [level, screen]);

  const play = (id) => {
    if (!session.store.isUnlocked(id)) { setScreen('levels'); return; } // locked levels cannot be opened
    session.store.start(id);
    audio.init();
    audio.startMusic();
    audio.play('ui');
    const L = LEVELS.find((l) => l.id === id);
    introRef.current = L?.intro ? id : null;
    setOverlay(L?.intro ? 'intro' : null);
    setResult(null);
    setHud(null);
    setLevel(id);
    setScreen('game');
  };
  const nav = (s) => { audio.init(); audio.play('ui'); setScreen(s); };

  const resume = () => { ctrl.current?.api?.setPaused(false); setOverlay(null); };
  const restartTimeline = () => { setOverlay(null); ctrl.current?.api?.setPaused(false); ctrl.current?.api?.restartTimeline(); };
  const restartLevel = () => { setOverlay(null); ctrl.current?.api?.setPaused(false); ctrl.current?.api?.restartLevel(); };
  const undo = () => { setOverlay(null); ctrl.current?.api?.setPaused(false); ctrl.current?.api?.undo(); };
  const begin = () => { introRef.current = null; setOverlay(null); ctrl.current?.api?.begin(); };
  const toMenu = () => { setOverlay(null); setScreen('menu'); };
  const next = () => {
    const nid = session.store.ids[session.store.ids.indexOf(level) + 1];
    if (nid && session.store.isUnlocked(nid)) {
      session.store.start(nid);
      const L = LEVELS.find((l) => l.id === nid);
      introRef.current = L?.intro ? nid : null;
      setOverlay(L?.intro ? 'intro' : null); setResult(null); setLevel(nid);
    }
    else toMenu();
  };

  const phase = session?.phase || 'loading';
  useEffect(() => { if (phase !== 'ready' && screen !== 'menu') { setOverlay(null); setScreen('menu'); } }, [phase, screen]);
  const bg = (
    <div className="bg-fx" aria-hidden>
      <div className="bg-grid" />
      {Array.from({ length: 28 }).map((_, i) => (
        <i key={i} style={{ left: `${(i * 37) % 100}%`, animationDelay: `${(i * 0.7) % 9}s`, animationDuration: `${9 + (i % 7)}s` }} />
      ))}
    </div>
  );
  if (phase === 'loading') return <div className="app">{bg}<div className="screen"><p className="subtitle">Restoring your timeline...</p></div></div>;
  if (phase !== 'ready' || !session.user) return <div className="app">{bg}<AuthScreen session={session} /></div>;

  return (
    <div className="app">
      <div className="bg-fx" aria-hidden>
        <div className="bg-grid" />
        {Array.from({ length: 28 }).map((_, i) => (
          <i key={i} style={{ left: `${(i * 37) % 100}%`, animationDelay: `${(i * 0.7) % 9}s`, animationDuration: `${9 + (i % 7)}s` }} />
        ))}
      </div>

      {screen === 'menu' && <MainMenu session={session} onContinue={() => play(session.store.frontier)} onLevels={() => nav('levels')} onHow={() => nav('how')} onSettings={() => nav('settings')} />}
      {screen === 'levels' && <LevelSelect store={session.store} onPick={play} onBack={() => nav('menu')} />}
      {screen === 'how' && <HowToPlay onBack={() => nav('menu')} />}
      {screen === 'settings' && <Settings session={session} onBack={() => nav('menu')} />}

      {screen === 'game' && (
        <div className="game-wrap">
          <div className="game-canvas" ref={mount} />
          <GameHUD
            hud={hud}
            onPause={pause}
            onRestart={restartTimeline}
            onCommit={() => ctrl.current?.api?.commit()}
            onUndo={undo}
            onDim={() => ctrl.current?.api?.toggleDim()}
          />
          <TouchControls onBits={(b) => ctrl.current?.api?.setTouch(b)} onCommit={() => ctrl.current?.api?.commit()} onDim={() => ctrl.current?.api?.toggleDim()} dims={hud?.dims} />
          {toast && <div className="toast" key={toast.k}>{toast.msg}</div>}
          {overlay === 'intro' && levelDef?.intro && <IntroScreen level={levelDef} onBegin={begin} />}
          {overlay === 'ending' && <Ending variant={levelDef?.ending} result={result} hasNext={!!session.store.ids[session.store.ids.indexOf(level) + 1]} onReplay={restartLevel} onMenu={toMenu} onNext={next} />}
          {overlay === 'pause' && <PauseMenu onResume={resume} onRestartTimeline={restartTimeline} onRestartLevel={restartLevel} onMenu={toMenu} />}
          {overlay === 'complete' && result && <LevelComplete result={result} outro={levelDef?.outro} last={!session.store.ids[session.store.ids.indexOf(level) + 1]} onNext={next} onReplay={restartLevel} onMenu={toMenu} />}
          {overlay === 'failed' && <GameOver onRestartTimeline={restartTimeline} onUndo={undo} onRestartLevel={restartLevel} onMenu={toMenu} />}
        </div>
      )}
    </div>
  );
}
