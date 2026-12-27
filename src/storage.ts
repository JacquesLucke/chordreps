// This file handles everything saved on this device. Saved data is checked on the way in, and
// anything unusable falls back to a default.
import { ALL_CHORD_KEYS, STARTER, progressionByKey, type Settings } from './library';
import { RHYTHM_IDS, isRhythmId, type RhythmId } from './rhythms';
import { EXTRAS, type Extra } from './theory';
import { BPM, type Turn } from './practice';

export type Theme = 'light' | 'dark';
export interface Saved {
  // This is null until the first visit is over.
  settings: Settings | null;
  favorites: string[];
  favoritesOnly: boolean;
  // This is the rhythm you chose. It stays until you choose another one.
  rhythm: RhythmId;
  // This is the tempo you set. Each progression is played near it.
  bpm: number;
  // This is null when the app follows the device.
  theme: Theme | null;
  history: Turn[];
}

const isObject = (x: unknown): x is Record<string, unknown> =>
  typeof x === 'object' && x !== null && !Array.isArray(x);
const list = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);
const level = (x: unknown, or: 0 | 1 | 2): 0 | 1 | 2 => (x === 0 || x === 1 || x === 2 ? x : or);

// Reads old settings, which had three levels of chord types and a switch for slash chords.
const oldExtras = (x: Record<string, unknown>): Extra[] =>
  EXTRAS.filter((e) =>
    e === 'slash'
      ? x.slash === true
      : x.depth === 2 || (x.depth === 1 && (e === '7ths' || e === '6ths')),
  );

const tempo = (x: unknown): number | null =>
  typeof x === 'number' && x >= BPM.min && x <= BPM.max ? Math.round(x) : null;

export const decode = {
  settings(x: unknown): Settings | null {
    if (!isObject(x) || !Array.isArray(x.chords)) return null;
    const chords = ALL_CHORD_KEYS.filter((k) => list(x.chords).includes(k));
    return {
      extras: Array.isArray(x.extras)
        ? EXTRAS.filter((e) => list(x.extras).includes(e))
        : oldExtras(x),
      inversions: level(x.inversions, STARTER.inversions),
      chords,
      focus: chords.filter((k) => list(x.focus).includes(k)),
    };
  },
  favorites: (x: unknown): string[] =>
    [...new Set(list(x).flatMap((k) => (typeof k === 'string' ? currentKey(k) : [])))].filter(
      (k) => progressionByKey(k) !== undefined,
    ),
  favoritesOnly: (x: unknown): boolean => x === true,
  rhythm: (x: unknown): RhythmId => (isRhythmId(x) ? x : RHYTHM_IDS[0]),
  bpm: (x: unknown): number => tempo(x) ?? BPM.initial,
  theme: (x: unknown): Theme | null => (x === 'light' || x === 'dark' ? x : null),
  history: (x: unknown): Turn[] =>
    list(x).flatMap((t) =>
      isObject(t) && typeof t.key === 'string' && progressionByKey(currentKey(t.key))
        ? [
            {
              key: currentKey(t.key),
              bpm: tempo(t.bpm),
              high: t.high === true,
              chosen: t.chosen === true,
            },
          ]
        : [],
    ),
};

// Updates old keys, which started with the beats per bar, as in "4 C|Am".
const currentKey = (key: string): string => key.replace(/^[34] /, '');

const PREFIX = 'chordreps.';
function read(name: string): unknown {
  try {
    const s = localStorage.getItem(PREFIX + name);
    return s === null ? null : (JSON.parse(s) as unknown);
  } catch {
    // Storage is blocked, or the text is not JSON.
    return null;
  }
}
// Loads everything. Favorites used to be saved under the British spelling.
export function loadSaved(): Saved {
  return {
    settings: decode.settings(read('settings')),
    favorites: decode.favorites(read('favorites') ?? read('favourites')),
    favoritesOnly: decode.favoritesOnly(read('favoritesOnly') ?? read('favouritesOnly')),
    rhythm: decode.rhythm(read('rhythm')),
    bpm: decode.bpm(read('bpm')),
    theme: decode.theme(read('theme')),
    history: decode.history(read('history')),
  };
}
// Returns false if the browser refused, for example because storage is blocked or full.
export function save<K extends keyof Saved>(name: K, value: Saved[K]): boolean {
  try {
    localStorage.setItem(PREFIX + name, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}
