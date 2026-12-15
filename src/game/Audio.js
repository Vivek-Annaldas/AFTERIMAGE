// Tiny procedural WebAudio engine: every effect and the ambient music are synthesised,
// so there are no audio assets to load.
const KEY = 'afterimage.settings.v1';

function load() {
  try {
    return { sfx: true, music: true, volume: 0.7, shake: true, ...(JSON.parse(localStorage.getItem(KEY)) || {}) };
  } catch {
    return { sfx: true, music: true, volume: 0.7, shake: true };
  }
}

class AudioEngine {
  constructor() {
    this.settings = load();
    this.ctx = null;
    this.master = null;
    this.musicGain = null;
    this.musicTimer = null;
    this.musicOn = false;
    this.lastStep = 0;
    this.listeners = new Set();
  }
  save() {
    try { localStorage.setItem(KEY, JSON.stringify(this.settings)); } catch { /* ignore */ }
    this.listeners.forEach((f) => f(this.settings));
  }
  subscribe(f) { this.listeners.add(f); return () => this.listeners.delete(f); }

  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.settings.volume;
    const comp = this.ctx.createDynamicsCompressor();
    this.master.connect(comp).connect(this.ctx.destination);
    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.value = this.settings.music ? 0.5 : 0;
    this.musicGain.connect(this.master);
    if (this.wantMusic) this.startMusic();
  }

  set(key, value) {
    this.settings[key] = value;
    if (this.master) this.master.gain.setTargetAtTime(this.settings.volume, this.ctx.currentTime, 0.05);
    if (this.musicGain) this.musicGain.gain.setTargetAtTime(this.settings.music ? 0.5 : 0, this.ctx.currentTime, 0.2);
    this.save();
  }
  toggleMute() {
    const muted = this.settings.sfx || this.settings.music;
    this.settings.sfx = !muted;
    this.settings.music = !muted;
    this.set('sfx', !muted);
    this.set('music', !muted);
    return muted;
  }
  get muted() { return !this.settings.sfx && !this.settings.music; }

  // ---- building blocks --------------------------------------------------
  tone({ f = 440, f2 = null, dur = 0.2, type = 'sine', vol = 0.3, delay = 0, attack = 0.005, dest = null }) {
    if (!this.ctx || !this.settings.sfx) return;
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(dest || this.master);
    o.start(t);
    o.stop(t + dur + 0.05);
  }
  noise({ dur = 0.3, vol = 0.3, hp = 400, lp = 6000, delay = 0 }) {
    if (!this.ctx || !this.settings.sfx) return;
    const t = this.ctx.currentTime + delay;
    const n = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, n, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const h = this.ctx.createBiquadFilter(); h.type = 'highpass'; h.frequency.value = hp;
    const l = this.ctx.createBiquadFilter(); l.type = 'lowpass'; l.frequency.value = lp;
    const g = this.ctx.createGain();
    g.gain.value = vol;
    src.connect(h).connect(l).connect(g).connect(this.master);
    src.start(t);
  }

  // ---- named effects -----------------------------------------------------
  play(name) {
    if (!this.ctx) return;
    switch (name) {
      case 'step': {
        const now = performance.now();
        if (now - this.lastStep < 190) return;
        this.lastStep = now;
        this.tone({ f: 130 + Math.random() * 30, f2: 70, dur: 0.07, type: 'triangle', vol: 0.12 });
        break;
      }
      case 'button':
        this.tone({ f: 660, f2: 990, dur: 0.12, type: 'square', vol: 0.12 });
        this.tone({ f: 1320, dur: 0.2, type: 'sine', vol: 0.15, delay: 0.06 });
        break;
      case 'plateOn':
        this.tone({ f: 300, f2: 520, dur: 0.15, type: 'sine', vol: 0.25 });
        this.tone({ f: 780, dur: 0.18, type: 'triangle', vol: 0.1, delay: 0.05 });
        break;
      case 'plateOff':
        this.tone({ f: 420, f2: 220, dur: 0.15, type: 'sine', vol: 0.18 });
        break;
      case 'doorOpen':
        this.noise({ dur: 0.35, vol: 0.12, hp: 800, lp: 5000 });
        this.tone({ f: 180, f2: 520, dur: 0.4, type: 'sawtooth', vol: 0.09 });
        this.tone({ f: 880, f2: 1320, dur: 0.3, type: 'sine', vol: 0.1, delay: 0.1 });
        break;
      case 'doorClose':
        this.noise({ dur: 0.2, vol: 0.1, hp: 300, lp: 2500 });
        this.tone({ f: 420, f2: 140, dur: 0.25, type: 'sawtooth', vol: 0.07 });
        break;
      case 'latch':
        this.tone({ f: 523, dur: 0.15, type: 'square', vol: 0.1 });
        this.tone({ f: 784, dur: 0.15, type: 'square', vol: 0.1, delay: 0.1 });
        this.tone({ f: 1046, dur: 0.3, type: 'sine', vol: 0.18, delay: 0.2 });
        break;
      case 'ghost':
        [392, 587, 784, 1175].forEach((f, i) => this.tone({ f, f2: f * 1.01, dur: 0.7, type: 'sine', vol: 0.12, delay: i * 0.07, attack: 0.08 }));
        this.tone({ f: 90, f2: 400, dur: 0.6, type: 'sawtooth', vol: 0.07 });
        break;
      case 'timelineEnd':
        this.tone({ f: 1200, f2: 120, dur: 0.8, type: 'sawtooth', vol: 0.1 });
        this.tone({ f: 600, f2: 60, dur: 0.9, type: 'sine', vol: 0.2 });
        break;
      case 'rewind':
        this.tone({ f: 200, f2: 1600, dur: 0.45, type: 'triangle', vol: 0.1 });
        this.noise({ dur: 0.4, vol: 0.06, hp: 2000, lp: 8000 });
        break;
      case 'laserOn':
        this.tone({ f: 90, f2: 70, dur: 0.18, type: 'sawtooth', vol: 0.05 });
        break;
      case 'death':
        this.noise({ dur: 0.5, vol: 0.3, hp: 100, lp: 3000 });
        this.tone({ f: 300, f2: 40, dur: 0.5, type: 'sawtooth', vol: 0.2 });
        break;
      case 'denied':
        this.tone({ f: 140, dur: 0.12, type: 'square', vol: 0.12 });
        this.tone({ f: 110, dur: 0.16, type: 'square', vol: 0.12, delay: 0.1 });
        break;
      case 'ui':
        this.tone({ f: 900, f2: 1200, dur: 0.06, type: 'sine', vol: 0.1 });
        break;
      case 'dim':
        this.tone({ f: 180, f2: 1400, dur: 0.35, type: 'sawtooth', vol: 0.09 });
        this.tone({ f: 1400, f2: 120, dur: 0.4, type: 'sine', vol: 0.12, delay: 0.12 });
        this.noise({ dur: 0.3, vol: 0.07, hp: 1500, lp: 9000 });
        break;
      case 'crystal':
        [660, 880, 1320, 1760].forEach((f, i) => this.tone({ f, dur: 0.6, type: 'sine', vol: 0.13, delay: i * 0.06, attack: 0.01 }));
        break;
      case 'reject':
        this.tone({ f: 200, f2: 90, dur: 0.3, type: 'square', vol: 0.1 });
        this.tone({ f: 213, f2: 95, dur: 0.3, type: 'square', vol: 0.08 });
        break;
      case 'bridgeOn':
        [392, 523, 659, 784, 1046].forEach((f, i) => this.tone({ f, dur: 0.5, type: 'triangle', vol: 0.12, delay: i * 0.05 }));
        this.noise({ dur: 0.4, vol: 0.05, hp: 2500, lp: 9000 });
        break;
      case 'bridgeOff':
        this.tone({ f: 800, f2: 120, dur: 0.5, type: 'triangle', vol: 0.1 });
        break;
      case 'glitch':
        this.noise({ dur: 0.25, vol: 0.18, hp: 600, lp: 7000 });
        this.tone({ f: 740, f2: 90, dur: 0.22, type: 'square', vol: 0.09 });
        this.tone({ f: 1100, f2: 300, dur: 0.15, type: 'square', vol: 0.06, delay: 0.06 });
        break;
      case 'trap':
        [0, 0.14, 0.28].forEach((d) => this.tone({ f: 520, f2: 380, dur: 0.12, type: 'square', vol: 0.11, delay: d }));
        break;
      case 'cycle':
        this.tone({ f: 320, f2: 480, dur: 0.12, type: 'triangle', vol: 0.05 });
        break;
      case 'win':
        [523, 659, 784, 1046, 1318, 1568].forEach((f, i) => {
          this.tone({ f, dur: 0.6, type: 'triangle', vol: 0.18, delay: i * 0.09 });
          this.tone({ f: f / 2, dur: 0.6, type: 'sine', vol: 0.12, delay: i * 0.09 });
        });
        break;
      default:
    }
  }

  // ---- ambient music: slow evolving pad + sparse pentatonic bells ---------
  startMusic() {
    this.wantMusic = true;
    if (!this.ctx || this.musicOn) return;
    this.musicOn = true;
    const ctx = this.ctx;
    const out = this.musicGain;
    const chords = [
      [110, 164.81, 220, 277.18],
      [87.31, 130.81, 174.61, 261.63],
      [98, 146.83, 196, 246.94],
      [82.41, 123.47, 164.81, 207.65],
    ];
    const scale = [440, 523.25, 587.33, 659.25, 783.99, 880, 1046.5];
    let step = 0;
    const playChord = () => {
      const t = ctx.currentTime;
      const chord = chords[step % chords.length];
      chord.forEach((f, i) => {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        const flt = ctx.createBiquadFilter();
        o.type = i % 2 ? 'sawtooth' : 'triangle';
        o.frequency.value = f;
        o.detune.value = (i - 1.5) * 6;
        flt.type = 'lowpass';
        flt.frequency.value = 500;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.05, t + 2.5);
        g.gain.linearRampToValueAtTime(0.0001, t + 7.5);
        o.connect(flt).connect(g).connect(out);
        o.start(t);
        o.stop(t + 8);
      });
      // bells
      for (let i = 0; i < 3; i++) {
        const when = t + 1 + Math.random() * 5;
        const f = scale[Math.floor(Math.random() * scale.length)];
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = 'sine';
        o.frequency.value = f;
        g.gain.setValueAtTime(0.0001, when);
        g.gain.linearRampToValueAtTime(0.045, when + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, when + 2.2);
        o.connect(g).connect(out);
        o.start(when);
        o.stop(when + 2.3);
      }
      step++;
    };
    playChord();
    this.musicTimer = setInterval(playChord, 6000);
  }
  stopMusic() {
    this.wantMusic = false;
    clearInterval(this.musicTimer);
    this.musicOn = false;
  }
}

export const audio = new AudioEngine();
