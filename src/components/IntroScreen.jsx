import React from 'react';

export default function IntroScreen({ level, onBegin }) {
  const intro = level.intro;
  React.useEffect(() => {
    const k = (e) => { if (e.code === 'Enter' || e.code === 'Space') { e.preventDefault(); onBegin(); } };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onBegin]);
  return (
    <div className="overlay intro">
      <div className="intro-card">
        <small className="kicker">{intro.kicker}</small>
        <div className="intro-num">{String(level.id).padStart(2, '0')}</div>
        <h2>{level.name}</h2>
        <p className="intro-sub">{level.subtitle}</p>
        <div className="intro-mech"><small>NEW</small><b>{intro.mechanic}</b></div>
        <p className="intro-text">{intro.text}</p>
        {intro.objective && <p className="intro-obj"><small>OBJECTIVE</small>{intro.objective}</p>}
        {level.dims && <p className="intro-key"><kbd>Q</kbd> switch dimension</p>}
        <button className="btn primary" onClick={onBegin}>Begin</button>
      </div>
    </div>
  );
}
