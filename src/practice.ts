// This file decides which progression and rhythm come next. It uses no DOM and no storage.
import { fits, progressionByKey, type Progression, type Settings } from './library';
import { RHYTHMS, type RhythmId } from './rhythms';

export interface Turn {
  readonly key: string;
  readonly rhythm: RhythmId;
  // The tempo is near the one you set. It is null in turns saved before tempos varied.
  readonly bpm: number | null;
  // The right hand plays in the higher of its two places, where there is room.
  readonly high: boolean;
  // The turn was opened from favorites, so it is shown even if it uses something switched off.
  readonly chosen: boolean;
}
type Random = () => number;
export const BPM = { min: 40, max: 180, step: 5, initial: 80 } as const;
export const inRange = (bpm: number): number => Math.min(BPM.max, Math.max(BPM.min, bpm));

const pick = <T>(items: readonly T[], random: Random): T | undefined =>
  items[Math.floor(random() * items.length)];

export function pickRhythm(
  p: Progression,
  known: readonly RhythmId[],
  not: RhythmId | null,
  random: Random = Math.random,
): RhythmId | undefined {
  const fitting = RHYTHMS.filter((r) => p.meters.includes(r.meter) && known.includes(r.id)).map(
    (r) => r.id,
  );
  const others = fitting.filter((id) => id !== not);
  return pick(others.length ? others : fitting, random);
}

// Picks your tempo, or one up to two steps slower or faster.
export const pickTempo = (bpm: number, random: Random = Math.random): number =>
  inRange(bpm + (pick([-2, -1, 0, 1, 2], random) ?? 0) * BPM.step);

// This is how often to pick 8 bars or more rather than 4.
const LONG_SHARE = 0.7;

// Picks a pattern you have not had lately, in any key. Then picks one of the keys in which you know
// all its chords.
export function pickNext(
  pool: readonly Progression[],
  settings: Settings,
  history: readonly Turn[],
  random: Random = Math.random,
): Turn | null {
  const patterns = new Map<string, Progression[]>();
  for (const p of pool)
    if (fits(p, settings)) patterns.set(p.pattern, [...(patterns.get(p.pattern) ?? []), p]);
  const avoid = Math.min(40, Math.floor(patterns.size * 0.7));
  const recent = new Set(
    avoid ? history.slice(-avoid).map((t) => progressionByKey(t.key)?.pattern) : [],
  );
  const open = [...patterns].filter(([pattern]) => !recent.has(pattern)).map(([, keys]) => keys);
  const wantLong = random() < LONG_SHARE,
    wanted = open.filter(([p]) => p && p.bars.length >= 8 === wantLong);
  const keys = pick(wanted.length ? wanted : open, random) ?? [];
  const unplayed = keys.filter((p) => !history.some((t) => t.key === p.key)),
    notLast = keys.filter((p) => p.key !== history.at(-1)?.key);
  const p = pick([unplayed, notLast, keys].find((some) => some.length) ?? [], random);
  const rhythm = p && pickRhythm(p, settings.rhythms, history.at(-1)?.rhythm ?? null, random);
  return p && rhythm
    ? { key: p.key, rhythm, bpm: null, high: random() < 0.5, chosen: false }
    : null;
}

export function isPlayable(turn: Turn, settings: Settings): boolean {
  const p = progressionByKey(turn.key);
  return p !== undefined && (turn.chosen || fits(p, settings));
}
