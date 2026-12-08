/**
 * Sound effects synthesised with WebAudio: no audio files, nothing to load.
 *
 * Every call is safe: with no AudioContext (tests, old browsers) or while
 * muted, `play()` does nothing. Browsers only allow audio after a user
 * gesture, so the context is created lazily and resumed on the first key or
 * tap. `M` toggles mute (remembered in localStorage).
 */

export type SfxName =
  | 'jump'
  | 'shoot'
  | 'hit'
  | 'kill'
  | 'stomp'
  | 'coin'
  | 'hurt'
  | 'potion'
  | 'drink'
  | 'checkpoint'
  | 'spring'
  | 'hook'
  | 'block'
  | 'gate'
  | 'roar'
  | 'boom'
  | 'clear'
  | 'death';

const MUTE_KEY = 'decodify.mute';

type Wave = OscillatorType;

interface Tone {
  wave: Wave;
  from: number;
  to?: number;
  ms: number;
  gain?: number;
  delay?: number;
}

const RECIPES: Record<SfxName, { tones?: Tone[]; noise?: { ms: number; gain: number; lowpass: number; delay?: number } }> = {
  jump: { tones: [{ wave: 'square', from: 280, to: 560, ms: 110, gain: 0.08 }] },
  shoot: { tones: [{ wave: 'triangle', from: 900, to: 300, ms: 90, gain: 0.12 }], noise: { ms: 50, gain: 0.08, lowpass: 3000 } },
  hit: { tones: [{ wave: 'square', from: 220, to: 120, ms: 80, gain: 0.1 }] },
  kill: { tones: [{ wave: 'square', from: 400, to: 80, ms: 200, gain: 0.1 }], noise: { ms: 120, gain: 0.08, lowpass: 1500 } },
  stomp: { tones: [{ wave: 'square', from: 180, to: 60, ms: 120, gain: 0.14 }] },
  coin: {
    tones: [
      { wave: 'square', from: 988, ms: 60, gain: 0.07 },
      { wave: 'square', from: 1319, ms: 140, gain: 0.07, delay: 60 },
    ],
  },
  hurt: { tones: [{ wave: 'sawtooth', from: 440, to: 110, ms: 260, gain: 0.12 }] },
  potion: {
    tones: [
      { wave: 'triangle', from: 523, ms: 70, gain: 0.1 },
      { wave: 'triangle', from: 659, ms: 70, gain: 0.1, delay: 70 },
      { wave: 'triangle', from: 784, ms: 120, gain: 0.1, delay: 140 },
    ],
  },
  drink: { tones: [{ wave: 'sine', from: 300, to: 900, ms: 300, gain: 0.14 }] },
  checkpoint: {
    tones: [
      { wave: 'sine', from: 660, ms: 180, gain: 0.12 },
      { wave: 'sine', from: 990, ms: 320, gain: 0.1, delay: 120 },
    ],
  },
  spring: { tones: [{ wave: 'sine', from: 200, to: 900, ms: 220, gain: 0.14 }] },
  hook: { tones: [{ wave: 'square', from: 1400, to: 700, ms: 50, gain: 0.07 }], noise: { ms: 40, gain: 0.05, lowpass: 5000 } },
  block: { tones: [{ wave: 'square', from: 1800, ms: 40, gain: 0.06 }] },
  gate: { noise: { ms: 500, gain: 0.18, lowpass: 400 }, tones: [{ wave: 'sawtooth', from: 70, to: 50, ms: 500, gain: 0.12 }] },
  roar: { noise: { ms: 900, gain: 0.2, lowpass: 600 }, tones: [{ wave: 'sawtooth', from: 110, to: 55, ms: 900, gain: 0.14 }] },
  boom: { noise: { ms: 400, gain: 0.22, lowpass: 800 }, tones: [{ wave: 'sine', from: 120, to: 40, ms: 400, gain: 0.2 }] },
  clear: {
    tones: [
      { wave: 'square', from: 523, ms: 110, gain: 0.08 },
      { wave: 'square', from: 659, ms: 110, gain: 0.08, delay: 110 },
      { wave: 'square', from: 784, ms: 110, gain: 0.08, delay: 220 },
      { wave: 'square', from: 1047, ms: 320, gain: 0.08, delay: 330 },
    ],
  },
  death: {
    tones: [
      { wave: 'square', from: 392, ms: 150, gain: 0.09 },
      { wave: 'square', from: 330, ms: 150, gain: 0.09, delay: 150 },
      { wave: 'square', from: 262, ms: 400, gain: 0.09, delay: 300 },
    ],
  },
};

class Sfx {
  private ctx?: AudioContext;
  private master?: GainNode;
  private noiseBuffer?: AudioBuffer;
  private lastPlayed = new Map<SfxName, number>();
  muted = false;

  constructor() {
    if (typeof window === 'undefined') return;
    try {
      this.muted = window.localStorage.getItem(MUTE_KEY) === '1';
    } catch {
      this.muted = false;
    }
    const unlock = () => this.ensure()?.resume().catch(() => undefined);
    window.addEventListener('keydown', unlock);
    window.addEventListener('pointerdown', unlock);
  }

  private ensure(): AudioContext | undefined {
    if (this.ctx) return this.ctx;
    const Ctor = typeof window !== 'undefined' ? window.AudioContext : undefined;
    if (!Ctor) return undefined;
    try {
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.6;
      this.master.connect(this.ctx.destination);
      const length = Math.floor(this.ctx.sampleRate * 1);
      this.noiseBuffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    } catch {
      this.ctx = undefined;
    }
    return this.ctx;
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    try {
      window.localStorage.setItem(MUTE_KEY, this.muted ? '1' : '0');
    } catch {
      // Storage unavailable: mute just won't persist.
    }
    return this.muted;
  }

  play(name: SfxName): void {
    if (this.muted) return;
    const ctx = this.ensure();
    if (!ctx || !this.master || ctx.state !== 'running') return;
    // Don't stack the same sound many times in one frame (coin trails etc.).
    const now = ctx.currentTime;
    if (now - (this.lastPlayed.get(name) ?? -1) < 0.03) return;
    this.lastPlayed.set(name, now);

    const recipe = RECIPES[name];
    for (const tone of recipe.tones ?? []) this.tone(ctx, tone);
    if (recipe.noise) this.noise(ctx, recipe.noise);
  }

  private tone(ctx: AudioContext, tone: Tone): void {
    const start = ctx.currentTime + (tone.delay ?? 0) / 1000;
    const end = start + tone.ms / 1000;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = tone.wave;
    osc.frequency.setValueAtTime(tone.from, start);
    if (tone.to) osc.frequency.exponentialRampToValueAtTime(tone.to, end);
    gain.gain.setValueAtTime(tone.gain ?? 0.1, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);
    osc.connect(gain).connect(this.master as GainNode);
    osc.start(start);
    osc.stop(end + 0.02);
  }

  private noise(ctx: AudioContext, spec: { ms: number; gain: number; lowpass: number; delay?: number }): void {
    if (!this.noiseBuffer) return;
    const start = ctx.currentTime + (spec.delay ?? 0) / 1000;
    const end = start + spec.ms / 1000;
    const source = ctx.createBufferSource();
    source.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = spec.lowpass;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(spec.gain, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);
    source.connect(filter).connect(gain).connect(this.master as GainNode);
    source.start(start);
    source.stop(end + 0.02);
  }
}

export const sfx = new Sfx();
