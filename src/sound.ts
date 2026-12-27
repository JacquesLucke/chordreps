/** Plays chords and rhythms with Web Audio. Everything is made in the browser; no sound files. */
import { pianoNote } from './piano';
import { leftHand, type PlayedChord } from './theory';
import type { LeftPart, Rhythm } from './rhythms';

export interface StepNotes { readonly right: readonly number[]; readonly left: readonly number[]; /** which chord of the bar */ readonly chord: number }

/** The notes of one step of a bar. Chords share the bar equally. */
export function notesAt(rhythm: Rhythm, bar: readonly PlayedChord[], step: number): StepNotes {
  const steps = rhythm.count.length, index = Math.floor(step * bar.length / steps), chord = bar[index];
  if (!chord) return { right: [], left: [], chord: 0 };
  const begins = Math.ceil(index * steps / bar.length) === step;
  const part = rhythm.right[step];
  const right = !part ? [] : part === 'chord' ? chord.notes : part === 'thumb' ? chord.notes.slice(0, 1) : chord.notes.slice(1);
  const low = (p: LeftPart): number => {
    if (p === 'root' || chord.bass !== null) return chord.low;      // a slash chord keeps its own bass note
    const { third, fifth, fifthBelow } = leftHand(chord);
    return p === '3rd' ? third : p === '5th' ? fifth : fifthBelow;
  };
  const left = begins ? 'root' : rhythm.left[step];                  // a new chord always gets its bass note
  return { right, left: left ? [low(left)] : [], chord: index };
}

/** Plays a note computed earlier, with a slightly different touch each time: harder is brighter, not just louder */
export function playNote(ctx: BaseAudioContext, sound: AudioBuffer, out: AudioNode, when: number, length: number, volume: number): AudioScheduledSourceNode {
  const touch = 0.86 + Math.random() * 0.28, source = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), gain = ctx.createGain();
  source.buffer = sound;
  filter.type = 'lowpass';
  filter.frequency.value = 3500 * touch ** 4;
  gain.gain.value = volume * touch;
  gain.gain.setTargetAtTime(0, when + length, 0.09);                 // the key is let go
  source.connect(filter).connect(gain).connect(out);
  source.start(when);
  source.stop(when + length + 0.8);
  return source;
}

interface Engine { readonly ctx: AudioContext; readonly out: AudioNode }

export class Player {
  private engine: Engine | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private run = 0;
  /** Everything since the last stop() goes through here, so that it can fade out together */
  private bus: GainNode | null = null;
  private readonly sounds = new Map<number, AudioBuffer>();
  private readonly ringing = new Set<AudioScheduledSourceNode>();

  /** Call from a tap: browsers only allow sound after one. Throws if there is no Web Audio. */
  private async start(): Promise<Engine> {
    if (!this.engine) {
      const ctx = new AudioContext({ latencyHint: 'playback' });       // steady sound matters more than a few ms of delay
      const out = ctx.createDynamicsCompressor();
      out.connect(ctx.destination);
      this.engine = { ctx, out };
    }
    if (this.engine.ctx.state !== 'running') await this.engine.ctx.resume();
    return this.engine;
  }

  /** The sound of a note, computed the first time it is needed */
  private sound(ctx: AudioContext, midi: number): AudioBuffer {
    let sound = this.sounds.get(midi);
    if (!sound) {
      const samples = pianoNote(midi, ctx.sampleRate);
      sound = ctx.createBuffer(1, samples.length, ctx.sampleRate);
      sound.copyToChannel(samples, 0);
      this.sounds.set(midi, sound);
    }
    return sound;
  }

  private note({ ctx, out }: Engine, midi: number, when: number, length: number, volume: number): void {
    if (!this.bus) { this.bus = ctx.createGain(); this.bus.connect(out); }
    const source = playNote(ctx, this.sound(ctx, midi), this.bus, when, length, volume);
    this.ringing.add(source);
    source.onended = () => { this.ringing.delete(source); };
  }

  stop(): void {
    this.run++;
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
    const { bus, engine } = this;
    if (!bus || !engine) return;
    const now = engine.ctx.currentTime;
    bus.gain.setTargetAtTime(0, now, 0.02);                          // a short fade: cutting a sound off clicks
    for (const source of this.ringing) source.stop(now + 0.15);
    this.ringing.clear();
    this.bus = null;
    setTimeout(() => { bus.disconnect(); }, 400);
  }

  async chord(c: PlayedChord): Promise<void> {
    this.stop();
    const run = this.run, engine = await this.start();
    if (run !== this.run) return;
    const notes = [c.low, ...c.notes];
    for (const n of notes) this.sound(engine.ctx, n);                 // all ready before the first one plays
    const when = engine.ctx.currentTime + 0.03;
    for (const n of notes) this.note(engine, n, when, 1.4, 0.16);
  }

  /** Repeats the bars until stop(). onStep follows what is heard. */
  async loop(bars: readonly (readonly PlayedChord[])[], rhythm: Rhythm, bpm: () => number, onStep: (bar: number, chord: number, step: number) => void): Promise<void> {
    this.stop();
    const run = this.run, engine = await this.start();
    if (run !== this.run || !bars.length) return;                     // stopped while the sound was starting
    const steps = rhythm.count.length, dry = rhythm.pedal === 'No pedal';
    for (const b of bars) for (let i = 0; i < steps; i++) {           // all ready before the first one plays
      const { right, left } = notesAt(rhythm, b, i);
      for (const n of [...right, ...left]) this.sound(engine.ctx, n);
    }
    let bar = 0, step = 0, at = engine.ctx.currentTime + 0.12;
    const schedule = (): void => {
      const now = engine.ctx.currentTime;
      if (at < now) at = now + 0.05;                                 // the page was asleep: carry on from here
      while (at < now + 0.3) {
        const length = rhythm.meter * 60 / bpm() / steps, held = dry ? Math.max(0.16, length * 1.1) : Math.max(0.5, length * 3);
        const { right, left, chord } = notesAt(rhythm, bars[bar] ?? [], step);
        for (const n of right) this.note(engine, n, at, held, 0.13);
        for (const n of left) this.note(engine, n, at, held * 1.4, 0.24);
        const b = bar, s = step;
        setTimeout(() => { if (run === this.run) onStep(b, chord, s); }, (at - now + (engine.ctx.outputLatency || 0)) * 1000);      // some browsers do not know their delay
        at += length;
        if (++step === steps) { step = 0; bar = (bar + 1) % bars.length; }
      }
    };
    schedule();
    this.timer = setInterval(schedule, 40);
  }
}
