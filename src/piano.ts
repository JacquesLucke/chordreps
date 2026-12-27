// This file computes the sound of a piano note as plain samples. It does not use Web Audio, so it
// can run before playing.

// This is the loudness of each overtone, with the note itself first.
const OVERTONES = [1, 0.45, 0.22, 0.14, 0.07, 0.05, 0.02, 0.02, 0, 0] as const;
// This is the same for low strings. Small speakers cannot play their lowest part, but the ear fills
// it in from strong overtones.
const LOW_OVERTONES = [0.6, 0.9, 0.8, 0.6, 0.45, 0.32, 0.22, 0.15, 0.1, 0.06] as const;
const SECONDS = 3.2;

// Computes one note, which is about 1.0 at its loudest.
export function pianoNote(midi: number, rate: number): Float32Array<ArrayBuffer> {
  const out = new Float32Array(Math.ceil(rate * SECONDS)),
    pitch = 440 * 2 ** ((midi - 69) / 12);
  // This is the number of seconds until the note is silent. Low strings ring longer.
  const fade = 18 * 2 ** ((36 - midi) / 24);
  // This is how much is left after each sample.
  const per = (seconds: number): number => 10 ** (-3 / (seconds * rate));
  // This grows from 0 at middle C to 1 at the C below it.
  const low = Math.min(1, Math.max(0, (60 - midi) / 12));
  OVERTONES.forEach((high, i) => {
    // The overtones of real strings are slightly sharp.
    const loud = high + ((LOW_OVERTONES[i] ?? 0) - high) * low,
      n = i + 1,
      step = (2 * Math.PI * pitch * n * Math.sqrt(1 + 0.0002 * n * n)) / rate;
    if (step > 2.8 || loud === 0) return;
    const slow = per(fade / (1 + (0.5 - 0.25 * low) * i)),
      quick = per(0.7 / (1 + 0.2 * i)),
      twice = 2 * Math.cos(step);
    let ring = loud * 0.7,
      strike = loud * (0.2 - 0.12 * low),
      now = 0,
      before = -Math.sin(step);
    for (let t = 0; t < out.length; t++) {
      out[t] = (out[t] ?? 0) + now * (ring + strike);
      // This is the next point of a sine wave, without the slow Math.sin.
      const next = twice * now - before;
      before = now;
      now = next;
      ring *= slow;
      strike *= quick;
    }
  });
  addRoom(out, rate);
  // The start is smooth, and slower for low notes. On a small speaker anything harder sounds like a
  // knock.
  const attack = (0.012 + 0.008 * low) * rate,
    end = 0.3 * rate;
  let peak = 0;
  for (let t = 0; t < out.length; t++) {
    const v =
      (out[t] ?? 0) *
      (t < attack ? Math.sin(((Math.PI / 2) * t) / attack) ** 2 : 1) *
      Math.min(1, (out.length - 1 - t) / end);
    out[t] = v;
    peak = Math.max(peak, Math.abs(v));
  }
  return out.map((v) => v / peak);
}

// Adds the echo of a small room with four delays that feed back into themselves, a little duller
// each time round.
function addRoom(out: Float32Array, rate: number): void {
  const dry = out.slice();
  for (const seconds of [0.0297, 0.0371, 0.0411, 0.0437]) {
    const line = new Float32Array(Math.round(seconds * rate)),
      back = 10 ** ((-3 * seconds) / 0.8);
    let dull = 0;
    for (let t = 0, i = 0; t < out.length; t++) {
      const echo = line[i] ?? 0;
      dull += (echo - dull) * 0.5;
      line[i] = (dry[t] ?? 0) + dull * back;
      out[t] = (out[t] ?? 0) + echo * 0.02;
      if (++i === line.length) i = 0;
    }
  }
}
