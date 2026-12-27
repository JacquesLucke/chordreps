// This file handles chords, right-hand shapes and inversions. It has only pure functions and uses
// no DOM.

export type Inversion = 'root' | 'middle' | 'backwards';
// These are the kinds of chords beyond plain major and minor ones. Each is switched on by itself.
export const EXTRAS = ['7ths', '6ths', '9ths', 'sus', 'dim', 'aug', 'slash'] as const;
export type Extra = (typeof EXTRAS)[number];
// This says which chords get inverted. 0 is none, 1 is simple chords and 2 is all chords.
export type InversionMode = 0 | 1 | 2;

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
  readonly extras: readonly Extra[];
  // This is the basic chord you must know to play this one, as a chordKey.
  readonly needs: string | null;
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
const FAMILIES: readonly (readonly [Extra, readonly ChordType[]])[] = [
  ['7ths', ['7', 'm7', 'maj7', 'mmaj7']],
  ['6ths', ['6', 'm6']],
  ['9ths', ['9', '11', 'm9', 'maj9', 'add2', 'add9', 'madd9', '69']],
  ['sus', ['sus', 'sus2', 'sus4', '7sus', '7sus4']],
  ['dim', ['dim', 'dim7', 'm7-5']],
  ['aug', ['aug', 'aug5', '7aug5']],
];

const LETTERS: Readonly<Record<string, number>> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

// Returns 0 to 11 for the note a name starts with, where C is 0.
export function pitchClass(name: string): number {
  const base = LETTERS[name.charAt(0)];
  if (base === undefined) throw new Error(`Not a note: ${name}`);
  const accidental = name.charAt(1);
  return (base + (accidental === '#' ? 1 : accidental === 'b' ? 11 : 0)) % 12;
}

// Returns the same key for different spellings, such as C#m and Dbm.
export function chordKey(name: string): string {
  return name === 'Bdim' ? name : `${pitchClass(name)}${name.endsWith('m') ? 'm' : ''}`;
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
function readChord(token: string): Chord | null {
  const m = /^(([A-G][b#]?)([^/:]*))(?:\/([A-G][b#]?))?(?::([mb]))?$/.exec(token);
  const body = m?.[1],
    root = m?.[2],
    type = m?.[3];
  if (!m || body === undefined || root === undefined || type === undefined || !isChordType(type))
    return null;
  const bass = m[4] ?? null;
  const basic = type === '' || type === 'm' || body === 'Bdim';
  const family =
    body === 'Bdim' ? undefined : FAMILIES.find(([, types]) => types.includes(type))?.[0];
  const seventh = family === '7ths' || family === '6ths';
  const isMinor = type.startsWith('m') && !type.startsWith('maj');
  return {
    name: bass ? `${body}/${bass}` : body,
    body,
    root,
    type,
    bass,
    hint: m[5] === 'm' ? 'middle' : m[5] === 'b' ? 'backwards' : null,
    extras: [...(family ? [family] : []), ...(bass ? ['slash' as const] : [])],
    needs:
      body === 'Bdim' ? 'Bdim' : basic || seventh ? chordKey(root + (isMinor ? 'm' : '')) : null,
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

// Tells whether this is a plain major or minor chord, or Bdim, over any bass note.
const isBasic = (c: Chord): boolean => c.extras.every((e) => e === 'slash');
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

// Returns the 3rd and 5th of a chord for the left hand.
export function leftHand(c: Chord): { third: number; fifth: number; fifthBelow: number } {
  const root = lowNote(c.root),
    [, third, fifth] = isShape(c.type) ? SHAPES[c.type].triad : major;
  return { third: root + third, fifth: root + fifth, fifthBelow: root + fifth - 12 };
}

function distance(a: readonly number[], b: readonly number[]): number {
  return a.reduce((sum, n, i) => sum + Math.abs(n - (b[Math.min(i, b.length - 1)] ?? n)), 0);
}

// Decides how each chord is played. Written inversions are used if there are any. Otherwise each
// new chord takes the inversion nearest to the hand's last position.
export function arrange(bars: readonly Bar[], mode: InversionMode, high = false): PlayedChord[][] {
  const hinted = bars.some((bar) => bar.some((c) => c.hint));
  const chosen = new Map<string, Inversion>();
  let previous: readonly number[] | null = null;
  const nearest = (c: Chord, from: readonly number[]): Inversion => {
    let best: Inversion = 'root';
    for (const i of ['middle', 'backwards'] as const)
      if (distance(voice(c, i, high), from) < distance(voice(c, best, high), from)) best = i;
    return best;
  };
  return bars.map((bar) =>
    bar.map((c) => {
      let inversion: Inversion = 'root';
      if (canInvert(c) && (mode === 2 || (mode === 1 && isBasic(c)))) {
        if (hinted) inversion = c.hint ?? 'root';
        else inversion = chosen.get(c.body) ?? (previous ? nearest(c, previous) : 'root');
        chosen.set(c.body, inversion);
      }
      const notes = voice(c, inversion, high);
      previous = notes;
      return { ...c, inversion, notes, low: lowNote(c.bass ?? c.root) };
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
