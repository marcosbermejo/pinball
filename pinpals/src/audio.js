// Sonido del juego. Los efectos van por Web Audio (latencia mínima y se pueden solapar);
// la música, por un <audio> en bucle. Los archivos están en public/audio/ (los genera
// scripts/gen-audio.mjs); si falta alguno, ese sonido simplemente no suena.
const BASE = `${import.meta.env.BASE_URL}audio/`;
const MUTE_KEY = 'pinpals-mute';

// Ajustes por sonido: volumen, variación aleatoria de tono (para que no canse) y tiempo
// mínimo entre dos reproducciones (los bumpers pueden sonar decenas de veces por segundo).
const SOUNDS = {
  flipper: { volume: 0.35, pitch: 0.06, gap: 40 },
  bumper: { volume: 0.55, pitch: 0.12, gap: 45 },
  slingshot: { volume: 0.5, pitch: 0.1, gap: 50 },
  launch: { volume: 0.6 },
  gate: { volume: 0.3, gap: 150 },
  drain: { volume: 0.7 },
  gift: { volume: 0.7 },
  'gift-lost': { volume: 0.5 },
  out: { volume: 0.7 },
  beep: { volume: 0.6 },
  tick: { volume: 0.4 },
  win: { volume: 0.8 },
  lose: { volume: 0.8 },
  draw: { volume: 0.8 },
  rollover: { volume: 0.4, pitch: 0.08, gap: 60 },
  drop: { volume: 0.55, pitch: 0.08, gap: 60 },
  ramp: { volume: 0.6 },
  jackpot: { volume: 0.8 },
  'jackpot-lit': { volume: 0.6 },
  monster: { volume: 0.7, pitch: 0.1 },
  mult: { volume: 0.6 },
};

class Audio_ {
  constructor() {
    this.ctx = null;
    this.buffers = {};
    this.lastPlay = {};
    this.muted = localStorage.getItem(MUTE_KEY) === '1';
    this.music = null; // { name, el }
    this.musicVolume = 0.35;
    // El navegador no deja sonar nada hasta que el usuario toca algo: arrancamos con el primer gesto.
    const unlock = () => {
      this.init();
      this.ctx.resume();
      this.music?.el.play().catch(() => {});
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
  }

  init() {
    if (this.ctx) return;
    this.ctx = new AudioContext();
    this.out = this.ctx.createGain();
    this.out.gain.value = this.muted ? 0 : 1;
    this.out.connect(this.ctx.destination);
    for (const name of Object.keys(SOUNDS)) this.load(name);
  }

  async load(name) {
    try {
      const res = await fetch(`${BASE}${name}.mp3`);
      if (!res.ok) return;
      this.buffers[name] = await this.ctx.decodeAudioData(await res.arrayBuffer());
    } catch {
      // sin archivo o formato raro: ese sonido no suena
    }
  }

  play(name, { volume = 1 } = {}) {
    const cfg = SOUNDS[name];
    const buf = this.buffers[name];
    if (!cfg || !buf || this.muted || this.ctx?.state !== 'running') return;
    const now = performance.now();
    if (cfg.gap && now - (this.lastPlay[name] || 0) < cfg.gap) return;
    this.lastPlay[name] = now;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    if (cfg.pitch) src.playbackRate.value = 1 + (Math.random() * 2 - 1) * cfg.pitch;
    const gain = this.ctx.createGain();
    gain.gain.value = (cfg.volume ?? 1) * volume;
    src.connect(gain).connect(this.out);
    src.start();
  }

  playMusic(name) {
    if (this.music?.name === name) return;
    this.music?.el.pause();
    if (!name) {
      this.music = null;
      return;
    }
    const el = new window.Audio(`${BASE}${name}.mp3`);
    el.loop = true;
    el.volume = this.musicVolume;
    el.muted = this.muted;
    el.onerror = () => {}; // si no existe, silencio
    this.music = { name, el };
    el.play().catch(() => {}); // fallará hasta el primer gesto; unlock la reintenta
  }

  setMuted(muted) {
    this.muted = muted;
    localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
    if (this.out) this.out.gain.value = muted ? 0 : 1;
    if (this.music) this.music.el.muted = muted;
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }
}

export const audio = new Audio_();
