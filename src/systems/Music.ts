import { sfx } from '@/systems/Sfx';

/**
 * Background music. Tracks stream from public/assets/audio (made by
 * tools/process_audio.py) through a plain <audio> element, so a 2 MB track
 * never blocks loading, and cross-fade when the track changes.
 *
 * Safe everywhere: with no Audio support, a missing file, or the browser
 * refusing to autoplay, the game simply stays quiet. A refused start is
 * retried on the first key press or tap. Follows the `M` mute toggle.
 */

export type TrackName =
  | 'dungeon'
  | 'forest'
  | 'port'
  | 'mountain'
  | 'capitol'
  | 'boss'
  | 'final-boss'
  | 'shop';

const TRACKS: Record<TrackName, { file: string; volume: number }> = {
  dungeon: { file: 'music/dungeon.mp3', volume: 0.45 },
  forest: { file: 'music/forest.mp3', volume: 0.45 },
  port: { file: 'music/port.mp3', volume: 0.45 },
  mountain: { file: 'music/mountain.mp3', volume: 0.45 },
  capitol: { file: 'music/capitol.mp3', volume: 0.45 },
  boss: { file: 'music/boss.mp3', volume: 0.5 },
  'final-boss': { file: 'music/final-boss.mp3', volume: 0.5 },
  // Not music: the murmur of Mog's shop.
  shop: { file: 'sfx/shop-ambience.mp3', volume: 0.8 },
};

const BASE = 'assets/audio/';
const FADE_MS = 900;

interface Playing {
  name: TrackName;
  el: HTMLAudioElement;
  target: number;
}

class Music {
  private current?: Playing;
  /** The latest fade per element; an older fade stops when a newer one starts. */
  private fades = new WeakMap<HTMLAudioElement, number>();
  private duck = 1;
  private retryArmed = false;

  constructor() {
    sfx.onMuteChange(() => this.applyVolume());
  }

  get track(): TrackName | undefined {
    return this.current?.name;
  }

  /** Switch to `name` (cross-fade). Playing the current track again does nothing. */
  play(name: TrackName): void {
    if (this.current?.name === name) return;
    if (typeof Audio === 'undefined') return;
    this.fadeOut(this.current);
    const spec = TRACKS[name];
    let el: HTMLAudioElement;
    try {
      el = new Audio(`${BASE}${spec.file}`);
    } catch {
      return;
    }
    el.loop = true;
    el.preload = 'auto';
    el.volume = 0;
    this.current = { name, el, target: spec.volume };
    this.start(this.current);
  }

  /** Fade out and stop. */
  stop(): void {
    this.fadeOut(this.current);
    this.current = undefined;
  }

  /** Quieter while the game is paused. */
  setDucked(ducked: boolean): void {
    this.duck = ducked ? 0.35 : 1;
    this.applyVolume();
  }

  private level(playing: Playing): number {
    return sfx.muted ? 0 : playing.target * this.duck;
  }

  private start(playing: Playing): void {
    playing.el
      .play()
      .then(() => this.fadeTo(playing.el, this.level(playing)))
      .catch(() => this.armRetry());
  }

  /** Browsers block audio until the player interacts: try again on the first input. */
  private armRetry(): void {
    if (this.retryArmed || typeof window === 'undefined') return;
    this.retryArmed = true;
    const retry = () => {
      window.removeEventListener('keydown', retry);
      window.removeEventListener('pointerdown', retry);
      this.retryArmed = false;
      if (this.current) this.start(this.current);
    };
    window.addEventListener('keydown', retry);
    window.addEventListener('pointerdown', retry);
  }

  private applyVolume(): void {
    if (this.current && !this.current.el.paused) this.fadeTo(this.current.el, this.level(this.current), 200);
  }

  private fadeOut(playing?: Playing): void {
    if (!playing) return;
    const el = playing.el;
    this.fadeTo(el, 0, FADE_MS, () => {
      el.pause();
      el.removeAttribute('src');
      el.load();
    });
  }

  private fadeTo(el: HTMLAudioElement, volume: number, ms = FADE_MS, done?: () => void): void {
    const from = el.volume;
    const started = performance.now();
    const id = (this.fades.get(el) ?? 0) + 1;
    this.fades.set(el, id);
    const step = () => {
      if (this.fades.get(el) !== id) return;
      const t = Math.min(1, (performance.now() - started) / ms);
      el.volume = Math.max(0, Math.min(1, from + (volume - from) * t));
      if (t < 1) requestAnimationFrame(step);
      else done?.();
    };
    requestAnimationFrame(step);
  }
}

export const music = new Music();
