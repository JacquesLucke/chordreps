// This file holds the progressions, and the settings that decide which of them fit.
import raw from './progressions.json';
import {
  NO_INVERSIONS,
  canInvert,
  inKey,
  parseChord,
  pitchClass,
  type Bar,
  type Chord,
  type ChordType,
  type Inversions,
} from './theory';
import type { Meter, Rhythm } from './rhythms';

export interface Progression {
  // The chords are the stable identity. The history is saved under it.
  readonly key: string;
  // This is the same for the progression in every key.
  readonly pattern: string;
  // This is the short label shown on screen, such as "E641".
  readonly code: string;
  // Rhythms with these beats in a bar suit it. 3 beats need one chord per bar, as two chords do not
  // split evenly over them.
  readonly meters: readonly Meter[];
  readonly bars: readonly Bar[];
  // It has a chord with another note in the left hand.
  readonly slash: boolean;
  // These are the keys of its chords.
  readonly needs: readonly string[];
}

// Turns "C Am | F | -" into bars, where "-" holds the last bar. Returns null if any chord is
// unreadable.
export function parseBars(text: string): Bar[] | null {
  const bars: Bar[] = [];
  for (const part of text.split('|').map((s) => s.trim())) {
    if (part === '-') {
      const last = bars.at(-1);
      if (!last) return null;
      bars.push(last);
      continue;
    }
    const chords = part.split(/\s+/).map(parseChord);
    if (chords.some((c) => c === null)) return null;
    bars.push(chords.filter((c): c is Chord => c !== null));
  }
  return bars;
}

// Writes the chords as steps from the first one, so that the key does not matter.
function patternOf(bars: readonly Bar[]): string {
  const first = pitchClass(bars[0]?.[0]?.root ?? 'C'),
    step = (note: string): number => (pitchClass(note) - first + 12) % 12;
  return bars
    .map((b) =>
      b.map((c) => `${step(c.root)}${c.type}${c.bass ? `/${step(c.bass)}` : ''}`).join(' '),
    )
    .join('|');
}

function hash(s: string): number {
  let h = 2166136261;
  for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}

// Builds progressions from lines like "C | Am | F G". Unreadable entries are left out.
export function loadProgressions(rows: readonly unknown[]): Progression[] {
  const codes = new Set<string>(),
    out: Progression[] = [];
  for (const text of rows) {
    if (typeof text !== 'string') continue;
    const bars = parseBars(text);
    if (!bars) continue;
    const chords = bars.flat();
    const key = bars.map((b) => b.map((c) => c.name).join(' ')).join('|');
    const letters = 'ABCDEFGHJKLMNPRSTUVWXYZ';
    let h = hash(key),
      code: string;
    do {
      code = letters.charAt(h % 23) + String(100 + (Math.floor(h / 23) % 900));
      h++;
    } while (codes.has(code));
    codes.add(code);
    out.push({
      key,
      code,
      bars,
      pattern: patternOf(bars),
      meters: bars.every((b) => b.length === 1) ? [3, 4] : [4],
      slash: chords.some((c) => c.bass !== null),
      needs: [...new Set(chords.map((c) => c.key))],
    });
  }
  return out;
}

// Writes every line in all 12 keys.
export function inAllKeys(rows: readonly string[]): string[] {
  return rows.flatMap((row) => {
    const bars = parseBars(row);
    return bars
      ? Array.from({ length: 12 }, (_, key) =>
          bars.map((b) => b.map((c) => inKey(c, key)).join(' ')).join(' | '),
        )
      : [];
  });
}

export const PROGRESSIONS: readonly Progression[] = loadProgressions(inAllKeys(raw));
const byKey = new Map(PROGRESSIONS.map((p) => [p.key, p]));
// Finds a progression by its key. This also works for old turns that are no longer in the set,
// since the key spells out their chords.
export function progressionByKey(key: string): Progression | undefined {
  const known = byKey.get(key);
  if (known) return known;
  const [p] = loadProgressions([key]);
  if (p?.key !== key) return undefined;
  byKey.set(key, p);
  return p;
}

const stored = new Map(PROGRESSIONS.filter((_, i) => i % 12 === 0).map((p) => [p.pattern, p]));
// Finds the pattern as stored, in C, and how many keys this progression is from there, from -5
// (down) to 6 (up). Returns undefined for old turns that are no longer in the set.
export function originOf(
  p: Progression,
): { readonly stored: Progression; readonly shift: number; readonly home: string } | undefined {
  const origin = stored.get(p.pattern),
    from = origin?.bars[0]?.[0],
    to = p.bars[0]?.[0],
    c = parseChord('C');
  if (!origin || !from || !to || !c) return undefined;
  const up = (pitchClass(to.root) - pitchClass(from.root) + 12) % 12;
  return { stored: origin, shift: up > 6 ? up - 12 : up, home: inKey(c, up) };
}

export interface Settings extends Inversions {
  // These are the keys of the chords you know, and of those you are training. No chord is in both.
  readonly known: readonly string[];
  // If there are any, every progression has at least one of them.
  readonly training: readonly string[];
  // This says whether chords have another note in the left hand. 0 is never, 1 is sometimes and 2 is
  // at least once in every progression.
  readonly slash: 0 | 1 | 2;
}

interface ChordGroup {
  readonly title: string;
  readonly chords: readonly Chord[];
}
// These are the basic chords, easiest first. The fewer black keys, the easier the shape.
const BASIC: readonly (readonly [string, readonly string[]])[] = [
  ['White keys', ['C', 'F', 'G', 'Am', 'Dm', 'Em', 'Bdim']],
  ['1 black key', ['D', 'E', 'A', 'Bb', 'Gm', 'Cm', 'Fm', 'Bm']],
  ['2–3 black keys', ['Eb', 'Ab', 'Db', 'B', 'F#', 'F#m', 'C#m', 'G#m', 'Bbm', 'Ebm']],
];
// These build on the basic chords, in the order they are usually learned.
const FURTHER: readonly (readonly [string, readonly ChordType[]])[] = [
  ['7ths', ['7']],
  ['Minor 7ths', ['m7']],
  ['Major 7ths', ['maj7', 'mmaj7']],
  ['6ths', ['6', 'm6']],
  ['9ths', ['add9', 'madd9', '9', 'm9', 'maj9', '69', '11']],
  ['Diminished', ['dim', 'dim7', 'm7-5']],
  ['Suspended', ['sus4', 'sus2', '7sus4']],
  ['Augmented', ['aug', '7aug5']],
];
// Further chords come in the order in which their roots appear above.
const ROOTS = [...new Set(BASIC.flatMap(([, names]) => names).map((name) => pitchClass(name)))];
const chordsOf = (names: readonly string[]): Chord[] => names.flatMap((n) => parseChord(n) ?? []);
const used = new Set(PROGRESSIONS.flatMap((p) => p.needs)),
  basicKeys = new Set(chordsOf(BASIC.flatMap(([, names]) => names)).map((c) => c.key));
// These are all chords that occur in the progressions, from easy to hard.
export const CHORD_GROUPS: readonly ChordGroup[] = [
  ...BASIC.map(([title, names]) => ({ title, chords: chordsOf(names) })),
  ...FURTHER.map(([title, types]) => ({
    title,
    chords: chordsOf(
      types.flatMap((type) =>
        chordsOf([`C${type}`]).flatMap((c) => ROOTS.map((root) => inKey(c, root))),
      ),
    ).filter((c) => used.has(c.key) && !basicKeys.has(c.key)),
  })),
];
const ALL_CHORDS = CHORD_GROUPS.flatMap((g) => g.chords);
export const ALL_CHORD_KEYS: readonly string[] = ALL_CHORDS.map((c) => c.key);
// Some shapes have no inversions.
export const INVERTIBLE_KEYS: readonly string[] = ALL_CHORDS.filter(canInvert).map((c) => c.key);

// These most basic chords are known at the first visit.
export const STARTER: Settings = {
  known: chordsOf(['C', 'Dm', 'Em', 'F', 'G', 'Am']).map((c) => c.key),
  training: [],
  slash: 0,
  ...NO_INVERSIONS,
};

export function fits(p: Progression, s: Settings): boolean {
  return (
    (p.slash ? s.slash !== 0 : s.slash !== 2) &&
    p.needs.every((n) => s.known.includes(n) || s.training.includes(n)) &&
    (!s.training.length || p.needs.some((n) => s.training.includes(n)))
  );
}
export const suits = (p: Progression, rhythm: Rhythm): boolean => p.meters.includes(rhythm.meter);
