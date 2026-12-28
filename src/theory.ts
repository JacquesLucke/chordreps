// This file handles chords, right-hand shapes and inversions. It has only pure functions and uses
// no DOM.

export type Inversion = 'root' | 'middle' | 'backwards';
// These are the keys of the chords that may be played in each inversion. Root position is always
// allowed.
export interface Inversions {
  readonly middle: readonly string[];
  readonly backwards: readonly string[];
}
export const INVERSIONS = ['middle', 'backwards'] as const satisfies readonly (keyof Inversions)[];
export const NO_INVERSIONS: Inversions = { middle: [], backwards: [] };

export interface Chord {
  // This is the chord as written, such as "Am7/G".
  readonly name: string;
  // This is the chord without the bass note, such as "Am7".
  readonly body: string;
  readonly root: string;
  readonly type: ChordType;
  // This is the left-hand note of a slash chord.
  readonly bass: string | null;
  // This is the inversion written with the chord, if any.
  readonly hint: Inversion | null;
  // This is the same for every spelling of the chord and for any bass note, such as "9m7" for Am7/G.
  readonly key: string;
}
export type Bar = readonly Chord[];

export interface PlayedChord extends Chord {
  readonly inversion: Inversion;
  // The right hand plays these MIDI notes, from low to high.
  readonly notes: readonly number[];
  // The left hand plays this MIDI note.
  readonly low: number;
}

interface Shape {
  // These are the notes above the root.
  readonly triad: readonly [number, number, number];
  // The right hand's root note moves this many keys left to form 7ths and 6ths.
  readonly move: number;
}
const major = [0, 4, 7] as const,
  minor = [0, 3, 7] as const,
  dim = [0, 3, 6] as const,
  aug = [0, 4, 8] as const;
const SHAPES = {
  '': { triad: major, move: 0 },
  m: { triad: minor, move: 0 },
  dim: { triad: dim, move: 0 },
  aug: { triad: aug, move: 0 },
  aug5: { triad: aug, move: 0 },
  '7': { triad: major, move: 2 },
  m7: { triad: minor, move: 2 },
  maj7: { triad: major, move: 1 },
  mmaj7: { triad: minor, move: 1 },
  '6': { triad: major, move: 3 },
  m6: { triad: minor, move: 3 },
  dim7: { triad: dim, move: 3 },
  'm7-5': { triad: dim, move: 2 },
  '7aug5': { triad: aug, move: 2 },
} as const satisfies Record<string, Shape>;

// These right-hand shapes are not inverted.
const FIXED = {
  add2: [0, 2, 4, 7],
  add9: [0, 2, 4, 7],
  madd9: [0, 2, 3, 7],
  maj9: [-1, 2, 4],
  '69': [-3, 2, 4],
} as const satisfies Record<string, readonly number[]>;

// These chords use a simple shape, which is a major chord two keys left of the root, over the root.
const BLUFFED = ['9', '11', 'm9', 'sus', 'sus2', 'sus4', '7sus', '7sus4'] as const;

type ShapeType = keyof typeof SHAPES;
type FixedType = keyof typeof FIXED;
type BluffType = (typeof BLUFFED)[number];
export type ChordType = ShapeType | FixedType | BluffType;

const isShape = (t: string): t is ShapeType => Object.hasOwn(SHAPES, t);
const isFixed = (t: string): t is FixedType => Object.hasOwn(FIXED, t);
const isBluff = (t: string): t is BluffType => (BLUFFED as readonly string[]).includes(t);
const isChordType = (t: string): t is ChordType => isShape(t) || isFixed(t) || isBluff(t);
// These are other ways to write the same chord.
const SAME: Readonly<Partial<Record<ChordType, ChordType>>> = {
  aug5: 'aug',
  add2: 'add9',
  sus: 'sus4',
  '7sus': '7sus4',
};

const LETTERS: Readonly<Record<string, number>> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

// Returns 0 to 11 for the note a name starts with, where C is 0.
export function pitchClass(name: string): number {
  const base = LETTERS[name.charAt(0)];
  if (base === undefined) throw new Error(`Not a note: ${name}`);
  const accidental = name.charAt(1);
  return (base + (accidental === '#' ? 1 : accidental === 'b' ? 11 : 0)) % 12;
}

// Chords are remembered here, because the same few hundred come up thousands of times.
const parsed = new Map<string, Chord | null>();
// Reads "G7", "C/G:m" (middle) or "F:b" (backwards). Returns null if it is not a chord the app
// knows.
export function parseChord(token: string): Chord | null {
  let chord = parsed.get(token);
  if (chord === undefined) parsed.set(token, (chord = readChord(token)));
  return chord;
}
// Returns the key of a chord the app knows, such as "1m" for both C#m and Dbm.
export function chordKey(name: string): string {
  const c = parseChord(name);
  if (!c) throw new Error(`Not a chord: ${name}`);
  return c.key;
}
function readChord(token: string): Chord | null {
  const m = /^(([A-G][b#]?)([^/:]*))(?:\/([A-G][b#]?))?(?::([mb]))?$/.exec(token);
  const body = m?.[1],
    root = m?.[2],
    type = m?.[3];
  if (!m || body === undefined || root === undefined || type === undefined || !isChordType(type))
    return null;
  const bass = m[4] ?? null;
  return {
    name: bass ? `${body}/${bass}` : body,
    body,
    root,
    type,
    bass,
    hint: m[5] === 'm' ? 'middle' : m[5] === 'b' ? 'backwards' : null,
    key: `${pitchClass(root)}${SAME[type] ?? type}`,
  };
}

const SHARPS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;
const FLATS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'] as const;
const FLAT_KEYS: readonly number[] = [0, 1, 3, 5, 8, 10];
// Under these roots a black bass note reads better as a sharp, such as E/G#.
const SHARP_BASS: Readonly<Record<number, readonly string[]>> = {
  1: ['A', 'D', 'E', 'B', 'F#'],
  3: ['B', 'E', 'G#'],
  6: ['C', 'D', 'E', 'G', 'A', 'B', 'F#', 'G#'],
  8: ['E', 'A', 'B', 'D', 'F#', 'C#'],
  10: ['F#', 'B'],
};
const noteName = (names: typeof SHARPS | typeof FLATS, n: number): string => names[n % 12] ?? 'C';

// Moves a chord written in C 0 to 11 keys up, spelled the way it is usually written there.
export function inKey(c: Chord, key: number): string {
  const n = (pitchClass(c.root) + key) % 12;
  const isMinor = (c.type.startsWith('m') && !c.type.startsWith('maj')) || c.type.startsWith('dim');
  const root =
    n === 10
      ? 'Bb'
      : n === 3
        ? 'Eb'
        : n === 6
          ? 'F#'
          : isMinor && (n === 1 || n === 8)
            ? noteName(SHARPS, n)
            : noteName(FLAT_KEYS.includes(key) ? FLATS : SHARPS, n);
  if (c.bass === null) return root + c.type;
  const bass = (pitchClass(c.bass) + key) % 12;
  return `${root}${c.type}/${noteName(SHARP_BASS[bass]?.includes(root) ? SHARPS : FLATS, bass)}`;
}

export const canInvert = (c: Chord): boolean => !isFixed(c.type);

// This is the highest note on the drawn keyboard.
const TOP = 76;
// Returns the right-hand notes around middle C (60). With `high` they are an octave up if there is
// room, so G starts above middle C instead of below.
export function voice(c: Chord, inversion: Inversion, high = false): number[] {
  const root = pitchClass(c.root);
  let notes: number[];
  if (isFixed(c.type)) notes = FIXED[c.type].map((n) => root + n);
  else {
    const shape: Shape = isShape(c.type) ? SHAPES[c.type] : SHAPES[''];
    const from = isShape(c.type) ? root : (root + 10) % 12;
    const [first, third, fifth] = shape.triad;
    notes = [
      from + first - shape.move,
      from + third - (inversion === 'backwards' ? 12 : 0),
      from + fifth - (inversion === 'root' ? 0 : 12),
    ];
  }
  const mean = notes.reduce((a, b) => a + b, 0) / notes.length;
  let shift = Math.ceil((56 - mean) / 12) * 12;
  if (high && Math.max(...notes) + shift + 12 <= TOP) shift += 12;
  return notes.map((n) => n + shift).sort((a, b) => a - b);
}

const lowNote = (name: string): number => {
  const p = pitchClass(name);
  return p < 5 ? 48 + p : 36 + p;
};

// Returns the left hand's main note. It goes up an octave if the hands would be far apart otherwise,
// but only if even the 5th above it, or the raised 5th, stays below the right hand.
function lowNear(name: string, right: readonly number[]): number {
  const low = lowNote(name),
    RAISED_FIFTH = 8;
  return low + 12 + RAISED_FIFTH < Math.min(...right) ? low + 12 : low;
}

// Returns the 3rd and 5th for the left hand of a chord that has its root as the low note.
export function leftHand(c: PlayedChord): { third: number; fifth: number; fifthBelow: number } {
  const root = c.low,
    [, third, fifth] = isShape(c.type) ? SHAPES[c.type].triad : major;
  return { third: root + third, fifth: root + fifth, fifthBelow: root + fifth - 12 };
}

function distance(a: readonly number[], b: readonly number[]): number {
  return a.reduce((sum, n, i) => sum + Math.abs(n - (b[Math.min(i, b.length - 1)] ?? n)), 0);
}

// Decides how each chord is played. Written inversions are used if there are any. Otherwise each
// new chord takes the inversion nearest to the hand's last position. Either way, only the allowed ones
// are used.
export function arrange(bars: readonly Bar[], allowed: Inversions, high = false): PlayedChord[][] {
  const hinted = bars.some((bar) => bar.some((c) => c.hint));
  const chosen = new Map<string, Inversion>();
  let previous: readonly number[] | null = null;
  const allowedFor = (c: Chord): Inversion[] =>
    canInvert(c) ? INVERSIONS.filter((i) => allowed[i].includes(c.key)) : [];
  const nearest = (c: Chord, from: readonly number[]): Inversion => {
    let best: Inversion = 'root';
    for (const i of allowedFor(c))
      if (distance(voice(c, i, high), from) < distance(voice(c, best, high), from)) best = i;
    return best;
  };
  return bars.map((bar) =>
    bar.map((c) => {
      let inversion: Inversion = 'root';
      if (hinted) {
        if (c.hint && allowedFor(c).includes(c.hint)) inversion = c.hint;
      } else inversion = chosen.get(c.body) ?? (previous ? nearest(c, previous) : 'root');
      chosen.set(c.body, inversion);
      const notes = voice(c, inversion, high);
      previous = notes;
      return { ...c, inversion, notes, low: lowNear(c.bass ?? c.root, notes) };
    }),
  );
}

export const prettyNote = (n: string): string => n.replace('b', '♭').replace('#', '♯');
export function prettyChord(c: Chord): string {
  const type = c.type
    .replace('mmaj7', 'm(maj7)')
    .replace('dim', '°')
    .replace(/aug5?/, '+')
    .replace('-5', '♭5');
  return prettyNote(c.root) + type + (c.bass ? `/${prettyNote(c.bass)}` : '');
}
