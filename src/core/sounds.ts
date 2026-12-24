import { assetUrl } from './questions';
import { loadSettings, saveSettings } from './storage';

type Wave = OscillatorType;

const PENTATONIC = [523.25, 587.33, 659.25, 783.99, 880, 1046.5];

class SoundEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private jingle: HTMLAudioElement | null = null;
  muted = loadSettings().muted;

  /** Вызывать из обработчика жеста: разблокирует звук в браузере. */
  unlock(): void {
    if (this.muted) return;
    this.ensure();
    void this.ctx?.resume();
  }

  private ensure(): AudioContext | null {
    if (this.ctx) return this.ctx;
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    try {
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.5;
      this.master.connect(this.ctx.destination);
    } catch {
      this.ctx = null;
    }
    return this.ctx;
  }

  private tone(freq: number, startOffset: number, duration: number, wave: Wave = 'sine', gain = 0.2, endFreq?: number): void {
    const ctx = this.ensure();
    if (!ctx || !this.master || this.muted) return;
    const t0 = ctx.currentTime + startOffset;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = wave;
    osc.frequency.setValueAtTime(freq, t0);
    if (endFreq) osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + duration);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(g);
    g.connect(this.master);
    osc.start(t0);
    osc.stop(t0 + duration + 0.03);
  }

  click(): void {
    this.tone(720, 0, 0.05, 'triangle', 0.12);
  }

  tick(): void {
    this.tone(1320, 0, 0.045, 'square', 0.06);
  }

  countdown(): void {
    this.tone(660, 0, 0.12, 'triangle', 0.16);
    this.tone(990, 0, 0.12, 'sine', 0.08);
  }

  whoosh(): void {
    this.tone(880, 0, 0.22, 'sine', 0.1, 220);
  }

  correct(): void {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => this.tone(f, i * 0.085, 0.22, 'triangle', 0.18));
    this.tone(1568, 0.34, 0.3, 'sine', 0.1);
  }

  wrong(): void {
    this.tone(196, 0, 0.24, 'sawtooth', 0.12, 110);
    this.tone(147, 0.02, 0.3, 'square', 0.06, 82);
  }

  join(): void {
    this.tone(880, 0, 0.09, 'triangle', 0.12);
    this.tone(1175, 0.08, 0.12, 'triangle', 0.1);
  }

  fanfare(): void {
    const notes: Array<[number, number, number]> = [
      [523.25, 0, 0.22],
      [659.25, 0.16, 0.22],
      [783.99, 0.32, 0.22],
      [1046.5, 0.48, 0.5],
      [1318.5, 0.7, 0.3],
      [1567.98, 0.86, 0.6],
    ];
    notes.forEach(([f, at, dur]) => {
      this.tone(f, at, dur, 'triangle', 0.2);
      this.tone(f / 2, at, dur, 'sine', 0.12);
    });
  }

  /** Проигрывает джингл из public/audio/jingle.*; не критично, если файла нет. */
  playJingle(loop = false): void {
    if (this.muted) return;
    if (!this.jingle) {
      this.jingle = new Audio(assetUrl('audio/jingle.m4a'));
      this.jingle.preload = 'auto';
    }
    this.jingle.loop = loop;
    this.jingle.currentTime = 0;
    this.jingle.volume = 0.55;
    void this.jingle.play().catch(() => undefined);
  }

  stopJingle(): void {
    this.jingle?.pause();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    saveSettings({ ...loadSettings(), muted });
    if (muted) this.stopJingle();
    if (!muted) this.unlock();
  }

  /** Короткая случайная трель для начисления очков. */
  scorePop(): void {
    const base = PENTATONIC[Math.floor(Math.random() * 3)];
    this.tone(base, 0, 0.09, 'triangle', 0.14, base * 1.5);
  }
}

export const sounds = new SoundEngine();
