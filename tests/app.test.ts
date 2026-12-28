import { describe, expect, it } from 'vitest';
import raw from '../src/progressions.json';
import {
  ALL_CHORD_KEYS,
  CHORD_GROUPS,
  INVERTIBLE_KEYS,
  PROGRESSIONS,
  STARTER,
  fits,
  inAllKeys,
  originOf,
  loadProgressions,
  parseBars,
  progressionByKey,
  suits,
  type Settings,
} from '../src/library';
import { isPlayable, pickNext, type Turn } from '../src/practice';
import { RHYTHMS, rhythmById } from '../src/rhythms';
import { pianoNote } from '../src/piano';
import { clicksAt, leftNotes, notesAt, ringing } from '../src/sound';
import { decode } from '../src/storage';
import {
  NO_INVERSIONS,
  arrange,
  chordKey,
  parseChord,
  prettyChord,
  voice,
  type Chord,
  type Inversions,
} from '../src/theory';

const chord = (s: string): Chord => {
  const c = parseChord(s);
  if (!c) throw new Error(s);
  return c;
};
const bars = (s: string) => {
  const b = parseBars(s);
  if (!b) throw new Error(s);
  return b;
};

const EVERYTHING: Settings = {
  known: ALL_CHORD_KEYS,
  training: [],
  slash: 1,
  middle: INVERTIBLE_KEYS,
  backwards: INVERTIBLE_KEYS,
};
const FOUR = rhythmById('hbb'),
  THREE = rhythmById('three');

describe('chords', () => {
  it('forms the right-hand shapes', () => {
    expect(voice(chord('C'), 'root')).toEqual([60, 64, 67]);
    expect(voice(chord('C'), 'middle')).toEqual([55, 60, 64]);
    expect(voice(chord('C'), 'backwards')).toEqual([64, 67, 72]);
    // The root moved two keys left.
    expect(voice(chord('C7'), 'root')).toEqual([58, 64, 67]);
    // This looks like Em.
    expect(voice(chord('Cmaj7'), 'backwards')).toEqual([64, 67, 71]);
    // This is C over D.
    expect(voice(chord('Dsus4'), 'root')).toEqual([60, 64, 67]);
  });
  it('can play chords below or above middle C', () => {
    expect(voice(chord('G'), 'root')).toEqual([55, 59, 62]);
    expect(voice(chord('G'), 'root', true)).toEqual([67, 71, 74]);
    // There is no room for it higher up.
    expect(voice(chord('C'), 'root', true)).toEqual([60, 64, 67]);
    const g = (allowed: Inversions) =>
      arrange(bars('G | C | D | G'), allowed, true)
        .flat()
        .map((c) => c.notes);
    expect(g(NO_INVERSIONS)[0]).toEqual([67, 71, 74]);
    expect(g(EVERYTHING)[3]).toEqual(g(EVERYTHING)[0]);
  });
  it('reads slash chords and spellings', () => {
    expect(chord('Am7/G:m')).toMatchObject({
      name: 'Am7/G',
      body: 'Am7',
      bass: 'G',
      hint: 'middle',
      key: '9m7',
    });
    expect(arrange([[chord('C/B')]], NO_INVERSIONS)[0]?.[0]?.low).toBe(47);
    expect(chordKey('C#m')).toBe(chordKey('Dbm'));
    expect(chordKey('Cadd2')).toBe(chordKey('Cadd9'));
    expect(chordKey('C7')).not.toBe(chordKey('C'));
    expect(prettyChord(chord('F#m7-5'))).toBe('F♯m7♭5');
    for (const bad of ['', 'H', 'Cfoo', 'C/', 'C/H', 'C:x']) expect(parseChord(bad)).toBeNull();
  });
  it('names inversions only where asked', () => {
    const keys = (...names: string[]) => names.map(chordKey),
      used = (allowed: Inversions, progression = 'C | Am | F | G7') =>
        arrange(bars(progression), allowed)
          .flat()
          .map((c) => c.inversion);
    expect(used(NO_INVERSIONS)).toEqual(['root', 'root', 'root', 'root']);
    const simple = keys('C', 'Am', 'F');
    expect(used({ middle: simple, backwards: simple })).toEqual([
      'root',
      'backwards',
      'middle',
      'root',
    ]);
    expect(used(EVERYTHING)[3]).not.toBe('root');
    // Each chord has its own choice, for each inversion.
    expect(used({ middle: keys('F'), backwards: [] }, 'C | F | C | Am')).toEqual([
      'root',
      'middle',
      'root',
      'root',
    ]);
    expect(used({ middle: [], backwards: keys('Am') }).slice(0, 2)).toEqual(['root', 'backwards']);
    expect(used({ middle: keys('Am'), backwards: [] })[1]).not.toBe('backwards');
    // A chord that comes back moves with the hand: G is nearest in the middle inversion after C, but
    // in root position after A.
    expect(used({ middle: keys('G'), backwards: [] }, 'C | G | A | G')).toEqual([
      'root',
      'middle',
      'root',
      'root',
    ]);
    // Written inversions win.
    expect(
      arrange(bars('C:m | F'), EVERYTHING)
        .flat()
        .map((c) => c.inversion),
    ).toEqual(['middle', 'root']);
  });
});

describe('chord groups', () => {
  it('hold every chord that occurs once, and the basic ones sorted by black keys', () => {
    expect(new Set(ALL_CHORD_KEYS).size).toBe(ALL_CHORD_KEYS.length);
    expect(new Set(ALL_CHORD_KEYS)).toEqual(new Set(PROGRESSIONS.flatMap((p) => p.needs)));
    const black = (c: Chord) =>
      voice(c, 'root').filter((n) => [1, 3, 6, 8, 10].includes(n % 12)).length;
    const basic = CHORD_GROUPS.slice(0, 3).map((g) => g.chords);
    expect(basic.flat()).toHaveLength(25);
    expect(basic.map((chords) => [...new Set(chords.map(black))].sort())).toEqual([
      [0],
      [1],
      [2, 3],
    ]);
  });
});

describe('progressions', () => {
  it('has every pattern once, in all 12 keys', () => {
    expect(PROGRESSIONS).toHaveLength(raw.length * 12);
    expect(new Set(PROGRESSIONS.map((p) => p.pattern)).size).toBe(raw.length);
  });
  it('never holds a chord for four or more bars in a row', () => {
    const longestHold = (rows: readonly string[]): number => {
      let longest = 0;
      let held = 0;
      rows.forEach((row, i) => {
        held = i > 0 && row === rows[i - 1] && !row.includes(' ') ? held + 1 : 1;
        longest = Math.max(longest, held);
      });
      return longest;
    };
    for (const p of PROGRESSIONS) {
      const names = p.bars.map((b) => [...new Set(b.map((c) => c.name))].join(' '));
      expect(longestHold(names)).toBeLessThanOrEqual(3);
    }
  });
  it('moves and spells chords for the key', () => {
    const keys = inAllKeys(['C | G/B | Am7 | Fm']);
    expect(keys[0]).toBe('C | G/B | Am7 | Fm');
    expect(keys[2]).toBe('D | A/C# | Bm7 | Gm');
    expect(keys[3]).toBe('Eb | Bb/D | Cm7 | G#m');
    expect(keys[9]).toBe('A | E/G# | F#m7 | Dm');
  });
  it('has unique codes and keys', () => {
    expect(new Set(PROGRESSIONS.map((p) => p.code)).size).toBe(PROGRESSIONS.length);
    expect(new Set(PROGRESSIONS.map((p) => p.key)).size).toBe(PROGRESSIONS.length);
  });
  it('stays on the drawn keyboard with every inversion', () => {
    const chords = new Map(PROGRESSIONS.flatMap((p) => p.bars.flat()).map((c) => [c.name, c]));
    for (const c of chords.values())
      for (const i of ['root', 'middle', 'backwards'] as const)
        for (const high of [false, true]) {
          const v = voice(c, i, high);
          expect(new Set(v).size).toBe(v.length);
          expect(Math.min(...v)).toBeGreaterThanOrEqual(48);
          expect(Math.max(...v)).toBeLessThanOrEqual(76);
        }
  });
  it('has plenty to start with, and everything once all is switched on', () => {
    expect(PROGRESSIONS.filter((p) => fits(p, STARTER)).length).toBeGreaterThan(50);
    expect(PROGRESSIONS.filter((p) => fits(p, EVERYTHING))).toHaveLength(PROGRESSIONS.length);
  });
  it('leaves out every progression with a chord you do not know', () => {
    for (const off of ALL_CHORD_KEYS) {
      const s = { ...EVERYTHING, known: ALL_CHORD_KEYS.filter((k) => k !== off) };
      expect(PROGRESSIONS.filter((p) => fits(p, s) && p.needs.includes(off))).toEqual([]);
    }
  });
  it('only has progressions with one of the chords in training, if there are any', () => {
    const focus = ['F#', 'Bbm'].map(chordKey),
      has = (p: (typeof PROGRESSIONS)[number]) => p.needs.some((n) => focus.includes(n)),
      fitting = PROGRESSIONS.filter((p) => fits(p, { ...EVERYTHING, training: focus }));
    expect(fitting).toEqual(PROGRESSIONS.filter(has));
    // One of them is enough.
    for (const k of focus) expect(fitting.some((p) => !p.needs.includes(k))).toBe(true);
    // G7 is not the same as G.
    const [g7] = loadProgressions(['C | G7']);
    const training = (name: string) =>
      g7 && fits(g7, { ...EVERYTHING, training: [chordKey(name)] });
    expect([training('G7'), training('G')]).toEqual([true, false]);
  });
  it('leaves out slash chords unless they are switched on', () => {
    const without = PROGRESSIONS.filter((p) => fits(p, { ...EVERYTHING, slash: 0 }));
    expect(without.flatMap((p) => p.bars.flat()).every((c) => c.bass === null)).toBe(true);
    expect(without.length).toBeLessThan(PROGRESSIONS.length);
    // Training them leaves the others.
    const only = PROGRESSIONS.filter((p) => fits(p, { ...EVERYTHING, slash: 2 }));
    expect(only.every((p) => p.bars.flat().some((c) => c.bass !== null))).toBe(true);
    expect(only.length + without.length).toBe(PROGRESSIONS.length);
    // With chords in training, every progression has both.
    const training = [chordKey('Am')],
      both = PROGRESSIONS.filter((p) => fits(p, { ...EVERYTHING, slash: 2, training }));
    expect(both.length).toBeGreaterThan(0);
    expect(both).toEqual(only.filter((p) => p.needs.includes('9m')));
  });
  it('still opens turns from an earlier set', () => {
    const old = 'C Cadd2/E|Bbdim|Ebm7/Db';
    expect(PROGRESSIONS.some((p) => p.key === old)).toBe(false);
    expect(progressionByKey(old)?.bars).toHaveLength(3);
    // Older keys start with a number.
    const keys = [`4 ${old}`, `3 ${old}`, old, 'C|nope', '5 C|G', '4 '];
    expect(decode.history(keys.map((key) => ({ key }))).map((t) => t.key)).toEqual([old, old, old]);
  });
  it('knows how far a progression is from the stored one', () => {
    PROGRESSIONS.forEach((p, i) => {
      const o = originOf(p),
        first = PROGRESSIONS[i - (i % 12)];
      expect(o?.stored).toBe(first);
      expect(o?.shift).toBe([0, 1, 2, 3, 4, 5, 6, -5, -4, -3, -2, -1][i % 12]);
    });
    expect(originOf(PROGRESSIONS[2] as (typeof PROGRESSIONS)[number])?.home).toBe('D');
    expect(loadProgressions(['Caug | Bbdim7 | F#']).map(originOf)).toEqual([undefined]);
  });
  it('skips broken rows', () => {
    expect(loadProgressions([null, 5, ['C'], 'nope', '- | C', '', 'C | -'])).toHaveLength(1);
  });
});

describe('practice', () => {
  it('only gives progressions that are switched on and suit the rhythm', () => {
    for (const s of [
      STARTER,
      { ...STARTER, known: ALL_CHORD_KEYS },
      { ...STARTER, training: ['11dim'] },
      EVERYTHING,
    ] satisfies Settings[]) {
      let history: Turn[] = [];
      for (let i = 0; i < 300; i++) {
        const rhythm = i % 2 ? THREE : FOUR,
          t = pickNext(PROGRESSIONS, s, rhythm, history),
          p = PROGRESSIONS.find((x) => x.key === t?.key);
        if (!t || !p) throw new Error('nothing to play');
        expect(fits(p, s)).toBe(true);
        expect(suits(p, rhythm)).toBe(true);
        if (rhythm === THREE) expect(p.bars.every((b) => b.length === 1)).toBe(true);
        expect(t.key).not.toBe(history.at(-1)?.key);
        history = [...history, t];
      }
    }
  });
  it('does not repeat a pattern in another key, and uses every key that fits', () => {
    let history: Turn[] = [];
    const seen = new Set<string>(),
      pattern = (t: Turn) => progressionByKey(t.key)?.pattern;
    for (let i = 0; i < 400; i++) {
      const t = pickNext(PROGRESSIONS, EVERYTHING, FOUR, history);
      if (!t) throw new Error('nothing to play');
      expect(history.slice(-40).map(pattern)).not.toContain(pattern(t));
      seen.add(progressionByKey(t.key)?.bars[0]?.[0]?.root ?? '');
      history = [...history, t].slice(-60);
    }
    expect(seen.size).toBeGreaterThanOrEqual(12);
  });
  it('gives each chord in training a fair share, and can use it before it is known', () => {
    // Far fewer progressions have Bdim than G.
    const rare = chordKey('Bdim'),
      training = [rare, chordKey('G')],
      s = { ...STARTER, known: STARTER.known.filter((k) => !training.includes(k)), training };
    let history: Turn[] = [];
    for (let i = 0; i < 300; i++) {
      const t = pickNext(PROGRESSIONS, s, FOUR, history.slice(-60));
      if (!t) throw new Error('nothing to play');
      expect(t.key).not.toBe(history.at(-1)?.key);
      history = [...history, t];
    }
    const withRare = history.filter((t) => progressionByKey(t.key)?.needs.includes(rare)).length;
    expect(withRare).toBeGreaterThan(100);
    expect(withRare).toBeLessThan(230);
  });
  it('mostly gives 8 bars, from the first chords on', () => {
    for (const s of [STARTER, EVERYTHING]) {
      let history: Turn[] = [];
      for (let i = 0; i < 300; i++) {
        const t = pickNext(PROGRESSIONS, s, FOUR, history.slice(-60));
        if (t) history = [...history, t];
      }
      const long = history.filter((t) => (progressionByKey(t.key)?.bars.length ?? 0) >= 8).length;
      expect(long).toBeGreaterThan(170);
      expect(long).toBeLessThan(250);
    }
  });
  it('mostly gives one chord per bar to a walking left hand', () => {
    const share = (r: typeof FOUR) => {
      let history: Turn[] = [];
      for (let i = 0; i < 300; i++) {
        const t = pickNext(PROGRESSIONS, EVERYTHING, r, history.slice(-60));
        if (t) history = [...history, t];
      }
      const steady = history.filter((t) =>
        progressionByKey(t.key)?.bars.every((b) => b.length === 1),
      );
      return steady.length / history.length;
    };
    const walking = share(rhythmById('twist'));
    expect(walking).toBeGreaterThan(0.88);
    expect(walking).toBeLessThan(1);
    expect(share(FOUR)).toBeLessThan(0.88);
  });
  it('copes with nothing, or a single progression', () => {
    expect(pickNext(PROGRESSIONS, { ...STARTER, known: [] }, FOUR, [])).toBeNull();
    const one = PROGRESSIONS.filter((p) => fits(p, STARTER)).slice(0, 1),
      first = pickNext(one, STARTER, FOUR, []);
    expect(first && pickNext(one, STARTER, FOUR, [first])).not.toBeNull();
    const split = loadProgressions(['C F | G']);
    expect(pickNext(split, STARTER, THREE, [])).toBeNull();
    const turn: Turn = { key: 'C F|G', high: false };
    expect(isPlayable(turn, STARTER, FOUR)).toBe(true);
    expect(isPlayable(turn, STARTER, THREE)).toBe(false);
  });
});

describe('rhythms', () => {
  it('place every note inside the bar and always sound a new chord', () => {
    const played = arrange(bars('C G/B'), NO_INVERSIONS);
    for (const r of RHYTHMS) {
      for (const hand of [r.right, r.left, r.again ?? {}])
        for (const [s, [, length]] of Object.entries(hand)) {
          const end = Number(s) + length;
          expect(end).toBeLessThanOrEqual(r.count.length);
          // A hand lets go before it plays again.
          for (const other of Object.keys(hand).map(Number))
            expect(other <= Number(s) || other >= end).toBe(true);
        }
      const first = Number(Object.keys(r.left)[0]);
      expect(notesAt(r, played, 0, first).left[0]).toBe(48);
      expect(notesAt(r, played, 0, r.count.length / 2 + first)).toMatchObject({
        left: [47],
        chord: 1,
      });
    }
  });
});

describe('count-in', () => {
  it('clicks once per beat, or per count in 6/8', () => {
    const clicks = (id: Parameters<typeof rhythmById>[0]) => {
      const r = rhythmById(id);
      return r.count.flatMap((_, step) => (clicksAt(r, step) ? [step] : []));
    };
    expect(clicks('hbb')).toEqual([0, 2, 4, 6]);
    expect(clicks('three')).toEqual([0, 2, 4]);
    expect(clicks('reggae')).toEqual([0, 4, 8, 12]);
    expect(clicks('shuffle')).toEqual([0, 3, 6, 9]);
    expect(clicks('split68')).toEqual([0, 1, 2, 3, 4, 5]);
  });
});

describe('note lengths', () => {
  const lefts = (id: Parameters<typeof rhythmById>[0], s: string) => {
    const r = rhythmById(id),
      played = arrange(bars(s), NO_INVERSIONS);
    return played.flatMap((_, bar) =>
      r.count.flatMap((_, step) => {
        const { left, leftLength } = notesAt(r, played, bar, step);
        return left.map((n) => [bar, step, n, leftLength]);
      }),
    );
  };
  it('are as written, and end with the chord', () => {
    expect(lefts('oompah', 'C')).toEqual([
      [0, 0, 48, 4],
      [0, 4, 43, 4],
    ]);
    expect(lefts('twist', 'C G').map(([, step, , length]) => [step, length])).toEqual([
      [0, 3],
      [3, 1],
      [4, 2],
      [6, 2],
    ]);
  });
  it('change when a chord lasts longer than one bar', () => {
    expect(lefts('oompahpah', 'C | C | C | G').map(([, , n]) => n)).toEqual([48, 43, 48, 43]);
    expect(lefts('straight', 'C | C | C | G')).toEqual([
      [0, 0, 48, 16],
      [2, 0, 48, 8],
      [3, 0, 43, 8],
    ]);
  });
  it('grow with the pedal until the chord ends or the note comes again', () => {
    const one = arrange(bars('C'), NO_INVERSIONS),
      two = arrange(bars('C G'), NO_INVERSIONS);
    expect(ringing(rhythmById('split68'), one, 0, 0, 48, 1)).toBe(6);
    expect(ringing(rhythmById('split68'), one, 0, 1, 55, 1)).toBe(4);
    expect(ringing(rhythmById('hbb'), two, 0, 2, 60, 2)).toBe(2);
    expect(
      ringing(rhythmById('straight'), arrange(bars('C | C'), NO_INVERSIONS), 0, 0, 48, 16),
    ).toBe(16);
    expect(ringing(rhythmById('oompah'), one, 0, 0, 48, 4)).toBe(4);
  });
});

describe('left-hand notes', () => {
  const shown = (id: 'lnrc' | 'oompah' | 'split68' | 'twist', s: string) =>
    [...leftNotes(rhythmById(id), arrange(bars(s), NO_INVERSIONS)).values()].map((notes) => [
      ...notes,
    ]);
  it('are the ones that the rhythm plays', () => {
    expect(shown('lnrc', 'C')).toEqual([[48]]);
    expect(shown('oompah', 'C | G')).toEqual([
      [48, 43],
      [43, 38],
    ]);
    expect(shown('split68', 'C')).toEqual([[48, 55]]);
    expect(shown('twist', 'Am')).toEqual([[45, 48, 52]]);
  });
  it('go up with the right hand', () => {
    const [f] = arrange(bars('F'), NO_INVERSIONS, true).flat();
    expect(f).toMatchObject({ low: 53, notes: [65, 69, 72] });
    expect([
      ...leftNotes(rhythmById('oompah'), arrange(bars('F'), NO_INVERSIONS, true)).values(),
    ]).toEqual([new Set([53, 48])]);
    // There is no room between the hands here.
    expect(arrange(bars('F'), NO_INVERSIONS).flat()[0]?.low).toBe(41);
  });
  it('leave out what a short chord or a slash chord does not get', () => {
    expect(shown('oompah', 'C G')).toEqual([[48], [43]]);
    expect(shown('oompah', 'C/E')).toEqual([[52]]);
  });
});

describe('piano notes', () => {
  it('start and end silent, never distort, and ring longer when low', () => {
    const rate = 44100,
      loudness = (d: Float32Array, from: number) =>
        Math.hypot(...d.slice(from * rate, from * rate + 4000));
    const left = [36, 60, 76].map((midi) => {
      const d = pianoNote(midi, rate);
      expect(d[0]).toBeCloseTo(0);
      expect(d.at(-1)).toBeCloseTo(0);
      expect(d.reduce((max, v) => Math.max(max, Math.abs(v)), 0)).toBeCloseTo(1);
      return loudness(d, 2) / loudness(d, 0.1);
    });
    expect(left).toEqual([...left].sort((a, b) => b - a));
  });
});

describe('saved data', () => {
  it('survives anything', () => {
    for (const junk of [
      null,
      1,
      'x',
      [],
      {},
      { step: 99 },
      [null, { key: 'x' }],
      { '2026-01-01': null },
    ]) {
      expect(decode.settings(junk)).toBeNull();
      expect(decode.theme(junk)).toBeNull();
      expect(decode.history(junk)).toEqual([]);
    }
    expect(decode.bpm(9999)).toBe(80);
    for (const bad of [null, '2', 3, -1]) expect(decode.repeats(bad)).toBe(0);
    expect(decode.repeats(2)).toBe(2);
    expect(decode.rhythm('three')).toBe('three');
    for (const bad of [null, 'gone', 3]) expect(decode.rhythm(bad)).toBe('lnrc');
    // A chord is in one place only, and unknown ones are dropped.
    expect(decode.settings({ known: ['0', '7', 'x'], training: ['7', 'y'] })).toMatchObject({
      known: ['0'],
      training: ['7'],
      slash: 0,
    });
  });
  it('reads slash chords as one of three choices', () => {
    const slash = (x: unknown) => decode.settings({ known: [], slash: x })?.slash;
    expect([0, 1, 2, true, false, 'x', undefined].map(slash)).toEqual([0, 1, 2, 1, 0, 0, 0]);
  });
  it('reads inversions for each chord, with none by default', () => {
    const read = (x: object) => {
      const s = decode.settings({ known: [], ...x });
      return s && [s.middle, s.backwards];
    };
    // Unknown chords, and those without inversions, are dropped.
    const add9 = chordKey('Cadd9');
    expect(ALL_CHORD_KEYS).toContain(add9);
    expect(read({ middle: ['0', 'x', add9], backwards: ['7'] })).toEqual([['0'], ['7']]);
    expect(read({ middle: ['0'], inversions: 2 })).toEqual([['0'], []]);
    // Older versions had one switch for all chords.
    for (const none of [0, 1, 2, 'x', undefined])
      expect(read({ inversions: none })).toEqual([[], []]);
  });
  it('moves old settings over', () => {
    const keys = (...names: string[]) => names.map(chordKey).sort(),
      old = (x: object) => {
        const s = decode.settings(x);
        return s && { ...s, known: [...s.known].sort() };
      };
    // There used to be basic chords, and switches for all other kinds.
    const chords = ['0', '7', '9m', 'Bdim'];
    expect(old({ chords, extras: [], focus: ['Bdim'], inversions: 1 })).toEqual({
      known: keys('C', 'G', 'Am'),
      training: ['11dim'],
      slash: 0,
      ...NO_INVERSIONS,
    });
    const sevenths = old({ chords, extras: ['7ths', 'slash'], inversions: 0 });
    expect(sevenths?.slash).toBe(1);
    expect(sevenths?.known).toEqual(expect.arrayContaining(keys('C7', 'Cmaj7', 'G7', 'Am7')));
    for (const no of ['Am', 'F'].map((n) => chordKey(`${n}7`)).filter((k) => k !== '9m7'))
      expect(sevenths?.known).not.toContain(no);
    // Before that, the kinds had three levels.
    expect(old({ chords, depth: 1, slash: true })?.known).toContain(chordKey('G7'));
    expect(old({ chords, depth: 0, slash: false })?.known).toEqual(keys('C', 'G', 'Am', 'Bdim'));
  });
  it('comes back as it was saved', () => {
    expect(decode.settings(JSON.parse(JSON.stringify(EVERYTHING)))).toEqual(EVERYTHING);
    // Earlier versions also stored a step and the rhythms to pick from.
    expect(decode.settings({ ...EVERYTHING, step: 9, rhythms: ['hbb'] })).toEqual(EVERYTHING);
  });
});
