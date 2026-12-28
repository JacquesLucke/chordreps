// This file holds the rhythms, as grids.

export type Meter = 3 | 4;
export type RightPart = 'chord' | 'thumb' | 'upper two';
export type LeftPart = 'root' | '3rd' | '5th' | '5th below';
// This is what a hand plays at each step, and for how many steps the notes are written.
export type Hand<P> = Readonly<Partial<Record<number, readonly [part: P, length: number]>>>;

const all = <P extends string>(slots: readonly number[], part: P, length: number): Hand<P> =>
  Object.fromEntries(slots.map((s) => [s, [part, length]]));
const C8 = ['1', '&', '2', '&', '3', '&', '4', '&'],
  C6 = ['1', '&', '2', '&', '3', '&'],
  C68 = ['1', '2', '3', '4', '5', '6'],
  C12 = ['1', '2', '3', '1', '2', '3', '1', '2', '3', '1', '2', '3'],
  C16 = ['1', '', '&', '', '2', '', '&', '', '3', '', '&', '', '4', '', '&', ''];

export interface Rhythm {
  readonly id: RhythmId;
  readonly name: string;
  // This is the number of beats in a bar.
  readonly meter: Meter;
  // This is the time signature, as written.
  readonly time: '3/4' | '4/4' | '6/8' | '12/8';
  // This is what you count on each step of a bar.
  readonly count: readonly string[];
  readonly right: Hand<RightPart>;
  readonly left: Hand<LeftPart>;
  // The left hand plays this in every second bar of a chord that lasts longer than one bar. If it
  // plays nothing, the note before it goes on.
  readonly again?: Hand<LeftPart>;
  // The left hand walks through the chord, which works best with one chord per bar.
  readonly walks?: true;
  readonly pedal: string;
  readonly text: string;
}

// This is shown with every rhythm and says where its name comes from.
export const CREDIT = {
  title: 'Pianoforall by Robin Hall',
  url: 'https://pianoforall.com/',
} as const;

export const RHYTHM_IDS = [
  'lnrc',
  'straight',
  'hbb',
  'oompah',
  'oompahpah',
  'split68',
  'split',
  'shuffle',
  'twist',
  'static',
  'three',
  'bossa',
  'twist2',
  'reggae',
  'lnsplit',
  'bounce68',
  'range',
  'doublebang',
  'triadblues',
  'blueberry',
] as const;
export type RhythmId = (typeof RHYTHM_IDS)[number];

const TABLE: Readonly<Record<RhythmId, Omit<Rhythm, 'id'>>> = {
  lnrc: {
    name: 'Left note / right chord',
    meter: 4,
    time: '4/4',
    count: C8,
    pedal: 'No pedal',
    right: all([2, 6], 'chord', 2),
    left: all([0, 4], 'root', 4),
    text: 'The hands take turns: one low root note in the left hand, then the whole chord in the right.',
  },
  straight: {
    name: 'Straight beat',
    meter: 4,
    time: '4/4',
    count: C8,
    pedal: 'Pedal, fresh on every chord',
    right: all([0, 2, 4, 6], 'chord', 2),
    left: { 0: ['root', 8] },
    again: {},
    text: 'The right hand plays the chord on every beat. The left hand plays the root when the chord changes. If a chord lasts two bars, it holds the root through both.',
  },
  hbb: {
    name: 'Half beat bounce',
    meter: 4,
    time: '4/4',
    count: C8,
    pedal: 'Pedal, fresh on every chord',
    right: all([0, 2, 4, 6], 'chord', 2),
    left: { ...all([0, 4], 'root', 3), ...all([3, 7], 'root', 1) },
    text: 'Steady chords on all four beats. The left hand plays on 1 and 3, and bounces on the half beat after 2 and after 4. Good for slow songs.',
  },
  oompah: {
    name: 'Oom pah',
    meter: 4,
    time: '4/4',
    count: C8,
    pedal: 'No pedal',
    right: all([0, 2, 4, 6], 'chord', 2),
    left: { 0: ['root', 4], 4: ['5th below', 4] },
    text: 'The left hand rocks from the root down to the 5th, two beats each. The right hand keeps all four beats. For an easier version, leave out the right-hand chords on 1 and 3.',
  },
  oompahpah: {
    name: 'Oom pah pah',
    meter: 3,
    time: '3/4',
    count: C6,
    pedal: 'No pedal',
    right: all([2, 4], 'chord', 2),
    left: { 0: ['root', 2] },
    again: { 0: ['5th below', 2] },
    text: 'A waltz. Left hand on 1, right-hand chords on 2 and 3. If a chord lasts two bars, play the root in the first and the 5th in the second.',
  },
  split68: {
    name: '6/8 split',
    meter: 3,
    time: '6/8',
    count: C68,
    pedal: 'Pedal down for the whole bar',
    right: { 2: ['thumb', 1], 3: ['upper two', 1], 4: ['thumb', 1] },
    left: { 0: ['root', 1], 1: ['5th', 1], 5: ['5th', 1] },
    text: 'One wave up and back down. Left root, left 5th, right thumb, the upper two notes together, thumb again, left 5th.',
  },
  split: {
    name: 'Split chord',
    meter: 4,
    time: '4/4',
    count: C8,
    pedal: 'Pedal down for the whole chord',
    right: { 0: ['chord', 1], ...all([1, 3, 5, 7], 'thumb', 1), ...all([2, 4, 6], 'upper two', 1) },
    left: { 0: ['root', 8] },
    text: 'Start with the whole chord, then rock between your thumb and the upper two notes in half beats. The left hand holds the root.',
  },
  shuffle: {
    name: '12/8 country shuffle',
    meter: 4,
    time: '12/8',
    count: C12,
    pedal: 'Pedal, fresh every bar',
    right: { ...all([2, 5, 8, 11], 'thumb', 1), ...all([3, 9], 'upper two', 2) },
    left: { 0: ['root', 6], 6: ['5th below', 6] },
    text: 'Four groups of three, playing only on the 1st and 3rd of each. An oom pah left hand under a split chord: thumb, upper two, thumb.',
  },
  twist: {
    name: 'Twist',
    meter: 4,
    time: '4/4',
    walks: true,
    count: C8,
    pedal: 'No pedal',
    right: all([0, 1, 2, 3, 4, 5, 6, 7], 'chord', 1),
    left: { 0: ['root', 3], 3: ['3rd', 3], 6: ['5th', 2] },
    text: 'Eight fast chords in the right hand. The left hand walks up the same chord: root on 1, 3rd on the half beat after 2, 5th on 4.',
  },
  static: {
    name: 'Static broken chord',
    meter: 4,
    time: '4/4',
    count: C8,
    pedal: 'Pedal, fresh on every chord',
    right: { 0: ['chord', 4], 4: ['thumb', 1], 5: ['upper two', 3] },
    left: { 0: ['root', 8] },
    text: 'For slow songs. Play each chord once with its root, then pick at the notes already under your fingers in any order you like. This grid is just one example.',
  },
  three: {
    name: '3 beat bounce',
    meter: 3,
    time: '3/4',
    count: C6,
    pedal: 'Pedal, fresh every bar',
    right: all([0, 2, 4], 'chord', 2),
    left: { 0: ['root', 2], ...all([3, 5], 'root', 1) },
    text: 'Steady chords on 1, 2 and 3. The left hand plays on 1, then on the half beats after 2 and after 3. For slow songs, leave out the one after 2.',
  },
  bossa: {
    name: 'Bossa nova bounce',
    meter: 4,
    time: '4/4',
    count: C8,
    pedal: 'Pedal is optional',
    right: { ...all([0, 3], 'chord', 3), 6: ['chord', 2] },
    left: { 0: ['root', 4], 5: ['root', 2], 7: ['root', 1] },
    text: 'Both hands together on 1. Right hand on the half beat after 2, left after 3, right on 4, left after 4. Tap it on the table first.',
  },
  twist2: {
    name: 'Twist #2',
    meter: 4,
    time: '4/4',
    walks: true,
    count: C8,
    pedal: 'No pedal',
    right: { ...all([1, 5], 'chord', 2), 7: ['chord', 1] },
    left: { 0: ['root', 3], 3: ['3rd', 3], 6: ['5th', 2] },
    text: 'The same left hand as Twist, but the right hand plays only on the half beats after 1, 3 and 4. Lighter and more laid back.',
  },
  reggae: {
    name: 'Reggae basic bang',
    meter: 4,
    time: '4/4',
    count: C16,
    pedal: 'No pedal',
    right: all([2, 6, 10, 14], 'chord', 1),
    left: all([0, 5, 8, 13], 'root', 2),
    text: 'The right hand plays only on the half beats, short and crisp. The left hand plays on 1 and 3, and again just before the chords after 2 and 4.',
  },
  lnsplit: {
    name: 'Left note / right split chord',
    meter: 4,
    time: '4/4',
    count: C8,
    pedal: 'Pedal, fresh on every chord',
    right: { ...all([1, 3, 5, 7], 'thumb', 1), ...all([2, 6], 'upper two', 1) },
    left: all([0, 4], 'root', 4),
    text: 'A mix of the first rhythm and the split chord. The left hand plays on 1 and 3. After each, the right hand plays thumb, upper two, thumb in half beats.',
  },
  bounce68: {
    name: '6/8 bounce',
    meter: 3,
    time: '6/8',
    count: C68,
    pedal: 'Pedal, fresh on every chord',
    right: { ...all([0, 3], 'chord', 1), ...all([1, 4], 'thumb', 2) },
    left: { ...all([0, 3], 'root', 2), ...all([2, 5], 'root', 1) },
    text: 'Count to six, with the weight on 1 and 4. The right hand plays the chord there and the thumb right after. The left hand plays on 1, 3, 4 and 6. For a lighter version, leave out the left hand on 4.',
  },
  range: {
    name: 'Home on the range',
    meter: 3,
    time: '3/4',
    count: C6,
    pedal: 'Pedal, fresh every bar',
    right: { 2: ['thumb', 2], 4: ['upper two', 2] },
    left: { 0: ['root', 6] },
    again: { 0: ['5th below', 6] },
    text: 'A country waltz. Left hand on 1, thumb on 2, the upper two notes on 3. If a chord lasts two bars, play the root in the first and the 5th below in the second.',
  },
  doublebang: {
    name: 'Reggae double bang',
    meter: 4,
    time: '4/4',
    count: C16,
    pedal: 'No pedal',
    right: all([2, 3, 6, 7, 10, 11, 14, 15], 'chord', 1),
    left: all([1, 5, 9, 13], 'root', 1),
    text: 'Nothing plays on the beat. After each one comes the left hand, then two quick chords on the half beat and just after it. Count slowly.',
  },
  triadblues: {
    name: 'Triad blues',
    meter: 4,
    time: '4/4',
    walks: true,
    count: C8,
    pedal: 'No pedal',
    right: all([1, 3, 5, 7], 'chord', 1),
    left: { 0: ['root', 2], 2: ['3rd', 2], 4: ['5th', 2], 6: ['3rd', 2] },
    text: 'The left hand walks up and back down the chord, one note on each beat. The right hand plays the chord in between, on every half beat.',
  },
  blueberry: {
    name: 'Blueberry Hill',
    meter: 4,
    time: '12/8',
    walks: true,
    count: C12,
    pedal: 'No pedal',
    right: all([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], 'chord', 1),
    left: { 0: ['root', 4], 5: ['3rd', 1], 6: ['5th', 3], 9: ['3rd', 2], 11: ['5th', 1] },
    text: 'Four groups of three, with a chord on every count. The left hand plays the notes of the same chord: root, 3rd and 5th, then 3rd and 5th again. Practice it slowly.',
  },
};

export const RHYTHMS: readonly Rhythm[] = RHYTHM_IDS.map((id) => ({ id, ...TABLE[id] }));
export const rhythmById = (id: RhythmId): Rhythm => ({ id, ...TABLE[id] });
export const isRhythmId = (x: unknown): x is RhythmId =>
  (RHYTHM_IDS as readonly unknown[]).includes(x);
