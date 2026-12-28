// This file decides which progression comes next. It uses no DOM and no storage.
import { fits, progressionByKey, suits, type Progression, type Settings } from './library';
import type { Rhythm } from './rhythms';

export interface Turn {
  readonly key: string;
  // The tempo is near the one you set. It is null in turns saved before tempos varied.
  readonly bpm: number | null;
  // The right hand plays in the higher of its two places, where there is room.
  readonly high: boolean;
}
// This is how often a progression plays before the next one starts by itself. With 0, it repeats
// until you move on.
export const REPEATS = [0, 1, 2, 4, 8] as const;
export type Repeats = (typeof REPEATS)[number];
type Random = () => number;
export const BPM = { min: 40, max: 180, step: 5, initial: 80 } as const;
export const inRange = (bpm: number): number => Math.min(BPM.max, Math.max(BPM.min, bpm));

const pick = <T>(items: readonly T[], random: Random): T | undefined =>
  items[Math.floor(random() * items.length)];

// Picks your tempo, or one up to two steps slower or faster.
export const pickTempo = (bpm: number, random: Random = Math.random): number =>
  inRange(bpm + (pick([-2, -1, 0, 1, 2], random) ?? 0) * BPM.step);

// This is how often to pick 8 bars or more rather than 4.
const LONG_SHARE = 0.7;
// This is how often a rhythm with a walking left hand only gets one chord per bar.
const STEADY_SHARE = 0.8;

// Picks a pattern that suits the rhythm and that you have not had lately, in any key. Then picks one of the keys in which you know
// all its chords.
export function pickNext(
  pool: readonly Progression[],
  settings: Settings,
  rhythm: Rhythm,
  history: readonly Turn[],
  random: Random = Math.random,
): Turn | null {
  const all = pool.filter((p) => fits(p, settings) && suits(p, rhythm)),
    others = all.filter((p) => p.key !== history.at(-1)?.key),
    playable = others.length ? others : all;
  // Each chord in training gets the same share, even if few progressions have it.
  const target = pick(
    settings.training.filter((k) => playable.some((p) => p.needs.includes(k))),
    random,
  );
  const patterns = new Map<string, Progression[]>();
  for (const p of playable)
    if (target === undefined || p.needs.includes(target))
      patterns.set(p.pattern, [...(patterns.get(p.pattern) ?? []), p]);
  const avoid = Math.min(40, Math.floor(patterns.size * 0.7));
  const recent = new Set(
    avoid ? history.slice(-avoid).map((t) => progressionByKey(t.key)?.pattern) : [],
  );
  const fresh = [...patterns].filter(([pattern]) => !recent.has(pattern)).map(([, keys]) => keys),
    steady =
      rhythm.walks && random() < STEADY_SHARE
        ? fresh.filter(([p]) => p?.bars.every((b) => b.length === 1))
        : [],
    open = steady.length ? steady : fresh;
  const wantLong = random() < LONG_SHARE,
    wanted = open.filter(([p]) => p && p.bars.length >= 8 === wantLong);
  const keys = pick(wanted.length ? wanted : open, random) ?? [];
  const unplayed = keys.filter((p) => !history.some((t) => t.key === p.key));
  const p = pick(unplayed.length ? unplayed : keys, random);
  return p ? { key: p.key, bpm: null, high: random() < 0.5 } : null;
}

export function isPlayable(turn: Turn, settings: Settings, rhythm: Rhythm): boolean {
  const p = progressionByKey(turn.key);
  return p !== undefined && suits(p, rhythm) && fits(p, settings);
}
