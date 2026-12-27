// This file plays chords and rhythms with Web Audio. Everything is made in the browser, without
// sound files.
import { pianoNote } from './piano';
import { leftHand, type PlayedChord } from './theory';
import type { LeftPart, Rhythm } from './rhythms';

export interface StepNotes {
  readonly right: readonly number[];
  readonly left: readonly number[];
  // This is the index of the chord within the bar.
  readonly chord: number;
}

// Returns the notes of one step of a bar. Chords share the bar equally.
export function notesAt(rhythm: Rhythm, bar: readonly PlayedChord[], step: number): StepNotes {
  const steps = rhythm.count.length,
    index = Math.floor((step * bar.length) / steps),
    chord = bar[index];
  if (!chord) return { right: [], left: [], chord: 0 };
  const begins = Math.ceil((index * steps) / bar.length) === step;
  const part = rhythm.right[step];
  const right = !part
    ? []
    : part === 'chord'
      ? chord.notes
      : part === 'thumb'
        ? chord.notes.slice(0, 1)
        : chord.notes.slice(1);
  const low = (p: LeftPart): number => {
    // A slash chord keeps its own bass note.
    if (p === 'root' || chord.bass !== null) return chord.low;
    const { third, fifth, fifthBelow } = leftHand(chord);
    return p === '3rd' ? third : p === '5th' ? fifth : fifthBelow;
  };
  // A new chord always gets its bass note.
  const left = begins ? 'root' : rhythm.left[step];
  return { right, left: left ? [low(left)] : [], chord: index };
}

// This is the same for chords that are played the same way.
export const chordId = (c: PlayedChord): string => `${c.name} ${c.inversion}`;
// Returns all left-hand notes that the rhythm plays with each chord, by chord id.
export function leftNotes(
  rhythm: Rhythm,
  bars: readonly (readonly PlayedChord[])[],
): Map<string, Set<number>> {
  const found = new Map<string, Set<number>>();
  for (const bar of bars)
    for (let step = 0; step < rhythm.count.length; step++) {
      const { left, chord } = notesAt(rhythm, bar, step),
        c = bar[chord];
      if (!c) continue;
      const notes = found.get(chordId(c)) ?? new Set();
      for (const n of left) notes.add(n);
      found.set(chordId(c), notes);
    }
  return found;
}

// Plays a note computed earlier, with a slightly different touch each time. A harder touch is
// brighter, not just louder.
export function playNote(
  ctx: BaseAudioContext,
  sound: AudioBuffer,
  out: AudioNode,
  when: number,
  length: number,
  volume: number,
): AudioScheduledSourceNode {
  const touch = 0.86 + Math.random() * 0.28,
    source = ctx.createBufferSource(),
    filter = ctx.createBiquadFilter(),
    gain = ctx.createGain();
  source.buffer = sound;
  filter.type = 'lowpass';
  filter.frequency.value = 3500 * touch ** 4;
  gain.gain.value = volume * touch;
  // The key is let go here.
  gain.gain.setTargetAtTime(0, when + length, 0.09);
  source.connect(filter).connect(gain).connect(out);
  source.start(when);
  source.stop(when + length + 0.8);
  return source;
}

interface Engine {
  readonly ctx: AudioContext;
  readonly out: AudioNode;
}

export class Player {
  private engine: Engine | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private run = 0;
  // Everything since the last stop() goes through here, so that it can fade out together.
  private bus: GainNode | null = null;
  private readonly sounds = new Map<number, AudioBuffer>();
  private readonly ringing = new Set<AudioScheduledSourceNode>();

  // Must be called from a tap, because browsers only allow sound after one. Throws if there is no
  // Web Audio.
  private async start(): Promise<Engine> {
    if (!this.engine) {
      // Steady sound matters more than a few milliseconds of delay.
      const ctx = new AudioContext({ latencyHint: 'playback' });
      const out = ctx.createDynamicsCompressor();
      out.connect(ctx.destination);
      this.engine = { ctx, out };
    }
    if (this.engine.ctx.state !== 'running') await this.engine.ctx.resume();
    return this.engine;
  }

  // Returns the sound of a note, which is computed the first time it is needed.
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

  private note(
    { ctx, out }: Engine,
    midi: number,
    when: number,
    length: number,
    volume: number,
  ): void {
    if (!this.bus) {
      this.bus = ctx.createGain();
      this.bus.connect(out);
    }
    const source = playNote(ctx, this.sound(ctx, midi), this.bus, when, length, volume);
    this.ringing.add(source);
    source.onended = () => {
      this.ringing.delete(source);
    };
  }

  stop(): void {
    this.run++;
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
    const { bus, engine } = this;
    if (!bus || !engine) return;
    const now = engine.ctx.currentTime;
    // A short fade avoids the click of cutting a sound off.
    bus.gain.setTargetAtTime(0, now, 0.02);
    for (const source of this.ringing) source.stop(now + 0.15);
    this.ringing.clear();
    this.bus = null;
    setTimeout(() => {
      bus.disconnect();
    }, 400);
  }

  async chord(c: PlayedChord): Promise<void> {
    this.stop();
    const run = this.run,
      engine = await this.start();
    if (run !== this.run) return;
    const notes = [c.low, ...c.notes];
    // All notes are ready before the first one plays.
    for (const n of notes) this.sound(engine.ctx, n);
    const when = engine.ctx.currentTime + 0.03;
    for (const n of notes) this.note(engine, n, when, 1.4, 0.16);
  }

  // Repeats the bars until stop() is called. The onStep callback follows what is heard.
  async loop(
    bars: readonly (readonly PlayedChord[])[],
    rhythm: Rhythm,
    bpm: () => number,
    onStep: (bar: number, chord: number, step: number) => void,
  ): Promise<void> {
    this.stop();
    const run = this.run,
      engine = await this.start();
    // It may have been stopped while the sound was starting.
    if (run !== this.run || !bars.length) return;
    const steps = rhythm.count.length,
      dry = rhythm.pedal === 'No pedal';
    // All notes are ready before the first one plays.
    for (const b of bars)
      for (let i = 0; i < steps; i++) {
        const { right, left } = notesAt(rhythm, b, i);
        for (const n of [...right, ...left]) this.sound(engine.ctx, n);
      }
    let bar = 0,
      step = 0,
      at = engine.ctx.currentTime + 0.12;
    const schedule = (): void => {
      const now = engine.ctx.currentTime;
      // The page was asleep, so carry on from here.
      if (at < now) at = now + 0.05;
      while (at < now + 0.3) {
        const length = (rhythm.meter * 60) / bpm() / steps,
          held = dry ? Math.max(0.16, length * 1.1) : Math.max(0.5, length * 3);
        const { right, left, chord } = notesAt(rhythm, bars[bar] ?? [], step);
        for (const n of right) this.note(engine, n, at, held, 0.13);
        for (const n of left) this.note(engine, n, at, held * 1.4, 0.24);
        const b = bar,
          s = step;
        // Some browsers do not know their delay.
        setTimeout(
          () => {
            if (run === this.run) onStep(b, chord, s);
          },
          (at - now + (engine.ctx.outputLatency || 0)) * 1000,
        );
        at += length;
        if (++step === steps) {
          step = 0;
          bar = (bar + 1) % bars.length;
        }
      }
    };
    schedule();
    this.timer = setInterval(schedule, 40);
  }
}
