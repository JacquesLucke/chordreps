import '@fontsource-variable/besley';
import './style.css';
import { keepOffline } from './offline';
import {
  CHORD_GROUPS,
  INVERTIBLE_KEYS,
  PROGRESSIONS,
  STARTER,
  fits,
  originOf,
  progressionByKey,
  suits,
  type Progression,
  type Settings,
} from './library';
import { button, byId, h, svg } from './dom';
import { BPM, REPEATS, inRange, isPlayable, pickNext } from './practice';
import { CREDIT, RHYTHMS, rhythmById, type Hand, type Rhythm } from './rhythms';
import { chordId, clicksAt, leftNotes, Player } from './sound';
import { loadSaved, save, type Saved, type Theme } from './storage';
import {
  INVERSIONS,
  NO_INVERSIONS,
  arrange,
  parseChord,
  prettyChord,
  prettyNote,
  type Chord,
  type Inversion,
  type Inversions,
  type PlayedChord,
  voice,
} from './theory';

const el = {
  main: byId('main', HTMLElement),
  card: byId('card', HTMLElement),
  empty: byId('empty', HTMLElement),
  emptyText: byId('emptytext', HTMLElement),
  emptyRhythm: byId('emptyRhythm', HTMLButtonElement),
  emptyBtn: byId('emptybtn', HTMLButtonElement),
  openSettings: byId('openSettings', HTMLButtonElement),
  update: byId('update', HTMLButtonElement),
  theme: byId('theme', HTMLButtonElement),
  fullscreen: byId('fullscreen', HTMLButtonElement),
  rhythm: byId('rhythm', HTMLButtonElement),
  rhythmName: byId('rname', HTMLElement),
  chooseRhythm: byId('chooseRhythm', HTMLButtonElement),
  repeats: byId('repeats', HTMLButtonElement),
  repeatsText: byId('repeatsText', HTMLElement),
  code: byId('code', HTMLButtonElement),
  chords: byId('chords', HTMLElement),
  countIn: byId('countIn', HTMLElement),
  bars: byId('bars', HTMLElement),
  back: byId('back', HTMLButtonElement),
  slower: byId('slower', HTMLButtonElement),
  faster: byId('faster', HTMLButtonElement),
  bpm: byId('bpm', HTMLOutputElement),
  play: byId('play', HTMLButtonElement),
  next: byId('next', HTMLButtonElement),
  untilNext: byId('untilNext', HTMLElement),
  notice: byId('notice', HTMLElement),
  rhythmDlg: byId('rhythmDlg', HTMLDialogElement),
  rhythmBody: byId('rhythmBody', HTMLElement),
  hear: byId('hear', HTMLButtonElement),
  chooseDlg: byId('chooseDlg', HTMLDialogElement),
  choices: byId('choices', HTMLElement),
  aboutDlg: byId('aboutDlg', HTMLDialogElement),
  aboutCode: byId('aboutCode', HTMLElement),
  about: byId('about', HTMLElement),
  settingsDlg: byId('settingsDlg', HTMLDialogElement),
  inversions: byId('inv', HTMLElement),
  chordGroups: byId('chordgroups', HTMLElement),
  slash: byId('slash', HTMLElement),
  done: byId('done', HTMLElement),
  practice: byId('practice', HTMLButtonElement),
  selection: byId('selection', HTMLElement),
  moveHead: byId('movehead', HTMLElement),
  moveTo: byId('moveto', HTMLElement),
  deselect: byId('deselect', HTMLButtonElement),
  peek: byId('peek', HTMLElement),
  matches: byId('matches', HTMLElement),
};

// This section shows messages.

let noticeTimer: ReturnType<typeof setTimeout> | undefined;
function notify(text: string): void {
  el.notice.textContent = text;
  el.notice.hidden = false;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => {
    el.notice.hidden = true;
  }, 6000);
}
let saveWarned = false;
function store<K extends keyof Saved>(name: K, value: Saved[K]): void {
  if (save(name, value) || saveWarned) return;
  saveWarned = true;
  notify('This browser is not letting the app save. Your settings will be gone when you close it.');
}

// This section holds the state of the app.

const saved = loadSaved();
let settings: Settings = saved.settings ?? STARTER;
let rhythm: Rhythm = rhythmById(saved.rhythm);
let bpm = saved.bpm;
let repeats = saved.repeats;
let history = saved.history;
let at = history.length - 1;

interface Current {
  readonly progression: Progression;
  readonly bars: PlayedChord[][];
}
let current: Current | null = null;
let playing = false;
// What plays is the example in the explanation of a rhythm, not the progression.
let hearing = false;
const player = new Player();

// Finds the nearest earlier (-1) or later (1) turn that suits the rhythm. Older turns may not, since
// you can choose another rhythm at any time.
function nearest(step: -1 | 1): number | undefined {
  for (let i = at + step; i >= 0 && i < history.length; i += step) {
    const p = progressionByKey(history[i]?.key ?? '');
    if (p && suits(p, rhythm)) return i;
  }
  return undefined;
}
function next(): void {
  const later = nearest(1);
  if (later !== undefined) at = later;
  else {
    const turn = pickNext(PROGRESSIONS, settings, rhythm, history);
    if (!turn) {
      showEmpty();
      return;
    }
    history = [...history, turn].slice(-60);
    at = history.length - 1;
  }
  show();
}
function back(): void {
  const earlier = nearest(-1);
  if (earlier === undefined) return;
  at = earlier;
  show();
}

// Changes what is on screen. If it was playing, the new progression or rhythm starts by itself, after a
// count-in.
function go(move: () => void): void {
  const wasPlaying = playing;
  move();
  if (wasPlaying && !playing && current) togglePlay();
}

// This section draws the progression.

function showEmpty(): void {
  halt();
  current = null;
  el.card.hidden = true;
  el.empty.hidden = false;
  el.play.disabled = el.back.disabled = true;
  el.emptyText.textContent =
    settings.slash === 2
      ? 'No progression with a slash chord fits. Add a few more chords, or allow slash chords without training them.'
      : settings.training.length
        ? 'No progression has a chord in focus and otherwise only chords you know. Add a few more chords to either.'
        : 'Add a few more chords to the ones you know.';
  // Rhythms with four beats suit every progression, so another one would not help.
  el.emptyRhythm.hidden = rhythm.meter === 4;
}

function show(): void {
  halt();
  const turn = history[at],
    progression = turn && progressionByKey(turn.key);
  if (!turn || !progression) {
    showEmpty();
    return;
  }
  current = {
    progression,
    bars: arrange(progression.bars, settings, turn.high),
  };
  el.card.hidden = false;
  el.empty.hidden = true;
  el.play.disabled = false;
  el.back.disabled = nearest(-1) === undefined;
  el.code.textContent = progression.code;
  el.rhythmName.textContent = rhythm.name;
  drawTempo();

  const used = new Map(current.bars.flat().map((c) => [chordId(c), c])),
    left = leftNotes(rhythm, current.bars),
    // All pictures show the same keys, so that they are easy to compare.
    lowest = Math.min(...[...left.values()].flatMap((notes) => [...notes]));
  el.chords.className = used.size > 12 ? 'many' : used.size > 6 ? 'some' : '';
  el.chords.replaceChildren(
    ...[...used].map(([id, c]) => chordCard(c, [...(left.get(id) ?? [])], lowest)),
  );
  el.bars.replaceChildren(
    ...current.bars.map((bar) =>
      h('div', { class: 'bar' }, ...bar.map((c) => h('span', {}, ...chordName(c, true)))),
    ),
  );
  fit();
  store('history', history);
  el.main.scrollTop = 0;
}

// Explains what the code stands for, which is the progression and how far it is moved from the
// stored one.
function openAbout(): void {
  if (!current) return;
  const { progression } = current,
    origin = originOf(progression);
  const inBars = (p: Progression): string =>
    p.bars.map((bar) => bar.map(prettyChord).join('  ')).join(' | ');
  const rows: [string, string][] = [['Progression', inBars(progression)]];
  if (origin) {
    const { shift, home } = origin,
      keys = Math.abs(shift);
    rows.push(
      ['Base', inBars(origin.stored)],
      [
        'Shift',
        shift
          ? `${keys} ${keys === 1 ? 'key' : 'keys'} ${shift > 0 ? 'up' : 'down'}, from C to ${prettyNote(home)}, counting black keys`
          : 'None, this is the base progression',
      ],
    );
  }
  el.aboutCode.textContent = progression.code;
  el.about.replaceChildren(
    ...rows.flatMap(([name, value]) => [h('dt', {}, name), h('dd', {}, value)]),
  );
  el.aboutDlg.showModal();
}

// Puts four bars in a row if the chords of each bar fit next to each other, and makes the bars
// wider otherwise.
function fitBars(): void {
  el.bars.classList.remove('split');
  const tooNarrow = [...el.bars.children].some((bar) => {
    // The mark that moves through the bar being played does not count.
    const tops = [...bar.querySelectorAll('span')].map((c) => c.getBoundingClientRect().top);
    return bar.scrollWidth > bar.clientWidth || tops.some((top) => top !== tops[0]);
  });
  el.bars.classList.toggle('split', tooNarrow);
}

// This matches the phone layouts in style.css.
const phone = window.matchMedia('(max-width: 700px), (max-height: 500px)');
const phoneOnItsSide = window.matchMedia('(max-height: 500px) and (orientation: landscape)');
// Lays out the bars, and on a phone makes the chord pictures as large as they can be without
// scrolling. If even small pictures do not fit, the bars get smaller too. On larger screens
// style.css alone decides the sizes.
function fit(): void {
  el.chords.style.gridTemplateColumns = '';
  el.bars.classList.remove('tight', 'roomy');
  fitBars();
  if (phone.matches && !fitChords()) {
    el.bars.classList.add('tight');
    fitBars();
    fitChords();
  } else if (phoneOnItsSide.matches) growBars();
  fitNames();
}
// Makes the chord names in the bars larger if that needs neither scrolling nor wider bars.
function growBars(): void {
  const split = el.bars.classList.contains('split');
  el.bars.classList.add('roomy');
  fitBars();
  if (el.bars.classList.contains('split') === split && !tooTall() && !tooWide()) return;
  el.bars.classList.remove('roomy');
  fitBars();
}
const tooTall = (): boolean => el.main.scrollHeight > el.main.clientHeight;
const tooWide = (): boolean =>
  [...el.bars.children].some((bar) => bar.scrollWidth > bar.clientWidth);
// Uses the fewest columns that need no scrolling. Returns false if there are none, and leaves the
// most columns in place then.
function fitChords(): boolean {
  const SMALLEST = 84,
    GAP = 14;
  const count = el.chords.children.length,
    fewest = Math.min(count, window.innerWidth > window.innerHeight ? 3 : 2),
    most = Math.min(count, Math.floor((el.chords.clientWidth + GAP) / (SMALLEST + GAP)));
  for (let columns = fewest; columns <= most; columns++) {
    // A single picture in the last row looks lost.
    if (columns > 2 && count % columns === 1) continue;
    el.chords.style.gridTemplateColumns = `repeat(${columns}, 1fr)`;
    if (!tooTall()) return true;
  }
  return false;
}
// Shortens the inversion over a picture if the name is wider than the picture.
function fitNames(): void {
  for (const card of el.chords.children) {
    const word = card.querySelector('em'),
      inversion = word?.dataset.inversion as Inversion | undefined;
    if (!word || !inversion) continue;
    word.textContent = inversion;
    if (card.scrollWidth > card.clientWidth) word.textContent = SHORT[inversion];
  }
}

// The bars and the chords to choose from use these short forms.
const SHORT: Readonly<Record<Inversion, string>> = { root: '', middle: 'mid', backwards: 'bk' };
// Writes "C", "C middle" or "C middle /G". The inversion is about the right hand, so it goes before
// the left hand's note. Root position is not named.
function chordName(c: PlayedChord, short = false): HTMLElement[] {
  if (c.inversion === 'root') return [h('b', {}, prettyChord(c))];
  return [
    h('b', {}, prettyChord({ ...c, bass: null })),
    h('em', { 'data-inversion': c.inversion }, short ? SHORT[c.inversion] : c.inversion),
    ...(c.bass ? [h('b', { class: 'over' }, `/${prettyNote(c.bass)}`)] : []),
  ];
}
function chordCard(c: PlayedChord, left: readonly number[], lowest: number): HTMLElement {
  const card = button('', { class: 'chord', 'aria-label': `Hear ${prettyChord(c)}` }, () => {
    halt();
    player.chord(c).catch(soundFailed);
  });
  card.append(...chordName(c), keyboard(c.notes, left, lowest));
  return card;
}

// Draws the keys up to E5, with the right hand in red, the left hand in blue and a mark under middle
// C. The keys start at C3, or further down if the lowest note needs it.
function keyboard(
  right: readonly number[],
  left: readonly number[] = [],
  lowest = 48,
): SVGSVGElement {
  const OFFSETS = [0, 0.5, 1, 1.5, 2, 3, 3.5, 4, 4.5, 5, 5.5, 6],
    W = 10,
    // These are C3, F2, C2 and B1.
    LOW = [48, 41, 36].find((k) => k <= lowest) ?? 35,
    HIGH = 76;
  const place = (midi: number): number => (OFFSETS[midi % 12] ?? 0) + 7 * Math.floor(midi / 12),
    x = (midi: number): number => place(midi) - place(LOW);
  const isBlack = (midi: number): boolean => x(midi) % 1 !== 0;
  const keys = Array.from({ length: HIGH - LOW + 1 }, (_, i) => LOW + i),
    white = keys.filter((k) => !isBlack(k));
  // Half a dot goes over a dot of the other hand, when both hands play the same key.
  const dot = (k: number, cls: string, half = false): SVGPathElement =>
    svg('path', {
      class: isBlack(k) ? `${cls} onblack` : cls,
      d: `M${x(k) * W + 5} ${isBlack(k) ? 20.5 : 34.5}a4 4 0 0 1 0-8${half ? '' : 'a4 4 0 0 1 0 8'}z`,
    });
  return svg(
    'svg',
    { viewBox: `-.5 -.5 ${white.length * W + 1} 45`, 'aria-hidden': true },
    ...white.map((k) => svg('rect', { class: 'w', x: x(k) * W, y: 0, width: W, height: 38 })),
    ...keys
      .filter(isBlack)
      .map((k) => svg('rect', { class: 'k', x: x(k) * W + 2, y: 0, width: 6, height: 23 })),
    ...right.map((k) => dot(k, 'd')),
    ...left.map((k) => dot(k, 'd left', right.includes(k))),
    svg('path', { class: 'mid', d: `M${x(60) * W + 5} 39.5l3 4.5h-6z` }),
  );
}

// This section plays the progression and sets the tempo.

function halt(): void {
  player.stop();
  playing = hearing = false;
  showUntilNext();
  el.play.textContent = 'Play';
  el.hear.textContent = 'Hear it on C';
  el.countIn.replaceChildren();
  el.bars.querySelector('.progress')?.remove();
  for (const e of document.querySelectorAll('.now')) e.classList.remove('now');
}
function soundFailed(): void {
  halt();
  notify('Sound is not available in this browser.');
}
function togglePlay(): void {
  if (playing || !current) {
    halt();
    return;
  }
  halt();
  playing = true;
  showUntilNext();
  el.play.textContent = 'Stop';
  // One block per click fills up during the count-in, and they are gone when the first chord starts.
  const steps = rhythm.count.length,
    meter = rhythm.meter,
    clicks = [...rhythm.count.keys()].filter((step) => clicksAt(rhythm, step)),
    blocks = clicks.map(() => h('i'));
  el.countIn.replaceChildren(...blocks);
  // After that a mark moves through the bar being played, so that you can join in again after a
  // mistake.
  const mark = h('i'),
    progress = h('div', { class: 'progress', 'aria-hidden': true }, mark);
  // The bar in the Next button fills up over all rounds. When it is full, the next progression starts.
  const filled = h('i'),
    count = current.bars.length;
  el.untilNext.replaceChildren(filled);
  el.bars.firstElementChild?.scrollIntoView({ block: 'nearest' });
  let lit: Element | undefined;
  player
    .loop(
      current.bars,
      rhythm,
      () => bpm,
      (bar, chord, step, round) => {
        if (bar < 0) {
          blocks.forEach((block, i) => block.classList.toggle('on', (clicks[i] ?? 0) <= step));
          return;
        }
        el.countIn.replaceChildren();
        const played = el.bars.children[bar],
          cell = played?.children[chord];
        // The mark goes last, so that the chords keep their places.
        if (progress.parentElement !== played) played?.append(progress);
        // Each step moves it on by one step, so it stays with the music when the tempo changes.
        const timing = { duration: (meter * 60_000) / bpm / steps, fill: 'forwards' } as const;
        mark.animate(
          { left: [`${(step / steps) * 100}%`, `${((step + 1) / steps) * 100}%`] },
          timing,
        );
        // This round is always played to its end, even if fewer rounds were chosen meanwhile.
        const done = (round * count + bar) * steps + step,
          total = Math.max(repeats, round + 1) * count * steps;
        filled.animate(
          { width: [`${(done / total) * 100}%`, `${((done + 1) / total) * 100}%`] },
          timing,
        );
        if (cell === lit) return;
        lit?.classList.remove('now');
        cell?.classList.add('now');
        cell?.scrollIntoView({ block: 'nearest' });
        lit = cell;
      },
      {
        countIn: true,
        times: () => repeats,
        onEnd: () => {
          go(next);
        },
      },
    )
    .catch(soundFailed);
}
const quarterNote = (): SVGSVGElement =>
  svg(
    'svg',
    { viewBox: '0 0 10 24', 'aria-hidden': true },
    svg('ellipse', { cx: 4.3, cy: 20, rx: 4.2, ry: 3, transform: 'rotate(-20 4.3 20)' }),
    svg('path', { d: 'M7.4 19.5V1h1v18z' }),
  );
function drawTempo(): void {
  el.bpm.replaceChildren(quarterNote(), ` = ${bpm}`);
  el.bpm.setAttribute('aria-label', `${bpm} beats per minute`);
}
function changeTempo(by: number): void {
  bpm = inRange(bpm + by);
  store('bpm', bpm);
  drawTempo();
}
function drawRepeats(): void {
  el.repeatsText.replaceChildren(
    ...(repeats ? [`${repeats}×`, h('span', {}, ' then next')] : ['Endless']),
  );
  describe(
    el.repeats,
    repeats
      ? `Plays ${repeats === 1 ? 'once' : `${repeats} times`}, then goes on to the next progression`
      : 'Repeats until you go on to the next progression',
  );
}
// The bar in the Next button is only there while the next progression will start by itself.
function showUntilNext(): void {
  el.untilNext.hidden = !playing || !repeats;
}
// Goes through the choices. This also counts for the progression that is playing.
function changeRepeats(): void {
  repeats = REPEATS[(REPEATS.indexOf(repeats) + 1) % REPEATS.length] ?? 0;
  store('repeats', repeats);
  drawRepeats();
  showUntilNext();
  // The text may need more room now.
  fit();
}

// This section explains a rhythm and lets you choose another one.

// Says whether the left hand plays something else in the second bar of a chord.
const hasSecondBar = ({ again }: Rhythm): boolean =>
  again !== undefined && Object.keys(again).length > 0;

// The music goes on while you read, unless you listen to the example.
function openRhythm(): void {
  const { name, text, count, right, left, again, pedal } = rhythm;
  const row = (title: string, cls: string, hand: Hand<string>): HTMLElement =>
    h(
      'tr',
      { class: cls },
      h('th', {}, title),
      ...count.map((_, i) => {
        const [part, length = 0] = hand[i] ?? [];
        return h(
          'td',
          {},
          ...(part
            ? [
                h(
                  'div',
                  { class: 'hit' },
                  h('span', { class: 'held', style: `--steps: ${length}` }),
                  h('i', { class: part === 'thumb' || part === 'upper two' ? 'part' : '' }),
                ),
                h('small', {}, part),
              ]
            : []),
        );
      }),
    );
  el.rhythmBody.replaceChildren(
    h('h1', {}, name),
    h('p', {}, text),
    h(
      'table',
      { class: `grid n${count.length}` },
      row('Right', 'rh', right),
      row('Left', 'lh', left),
      hasSecondBar(rhythm) && again ? row('Left, 2nd bar', 'lh second', again) : null,
      h(
        'tr',
        { class: 'cnt' },
        h('th', {}, 'Count'),
        ...count.map((c) => h('td', { class: /\d/.test(c) ? 'beat' : '' }, c)),
      ),
    ),
    h('p', {}, 'The lines show how long to hold the keys. Where there is no line, the hand rests.'),
    h('p', {}, h('b', {}, `${pedal}.`)),
    h(
      'p',
      { class: 'credit' },
      'Rhythm names from ',
      h('a', { href: CREDIT.url, target: '_blank', rel: 'noopener noreferrer' }, CREDIT.title),
      '.',
    ),
  );
  el.rhythmDlg.showModal();
}
function toggleHear(): void {
  const c = parseChord('C');
  if (hearing || !c) {
    halt();
    return;
  }
  halt();
  playing = hearing = true;
  el.hear.textContent = 'Stop';
  const two = hasSecondBar(rhythm),
    rows = [...el.rhythmBody.querySelectorAll('tr')].map((r) => ({
      // The left hand has a row for each bar. The other rows are for both.
      bar: two && r.matches('.lh') ? Number(r.matches('.second')) : null,
      cells: [...r.querySelectorAll('td')],
    }));
  player
    .loop(
      arrange(two ? [[c], [c]] : [[c]], NO_INVERSIONS),
      rhythm,
      () => bpm,
      (now, _chord, step) => {
        for (const { bar, cells } of rows)
          cells.forEach((cell, i) =>
            cell.classList.toggle('now', i === step && (bar === null || bar === now)),
          );
      },
    )
    .catch(soundFailed);
}
// The music goes on while you choose, and then with the new rhythm.
function openChoices(): void {
  el.choices.replaceChildren(
    ...RHYTHMS.map((r) => {
      const choice = button(r.name, { 'aria-pressed': r.id === rhythm.id }, () => {
        el.chooseDlg.close();
        if (r.id === rhythm.id) return;
        rhythm = r;
        store('rhythm', r.id);
        go(refresh);
      });
      choice.append(' ', h('small', {}, r.time));
      return choice;
    }),
  );
  el.chooseDlg.showModal();
}

// This section handles the settings.

interface Option<T> {
  readonly label: string;
  readonly value: T;
}
function segment<T>(
  box: HTMLElement,
  options: readonly Option<T>[],
  selected: T,
  choose: (value: T) => void,
): void {
  box.replaceChildren(
    ...options.map((o) =>
      button(o.label, { 'aria-pressed': o.value === selected }, () => {
        choose(o.value);
      }),
    ),
  );
}
const toggled = <T>(items: readonly T[], item: T): T[] =>
  items.includes(item) ? items.filter((i) => i !== item) : [...items, item];
function change(part: Partial<Settings>): void {
  settings = { ...settings, ...part };
  store('settings', settings);
  drawSettings();
}

type Place = 'training' | 'known' | 'unknown';
const PLACES: readonly (Option<Place> & { readonly hint: string })[] = [
  {
    label: 'Focus',
    value: 'training',
    hint: 'Practice these now: every progression has at least one chord in focus',
  },
  {
    label: 'Known',
    value: 'known',
    hint: 'You can play these: they may come up in any progression',
  },
  { label: 'Later', value: 'unknown', hint: 'Not learned yet: these never come up' },
];
const placeOf = (key: string): Place =>
  settings.training.includes(key) ? 'training' : settings.known.includes(key) ? 'known' : 'unknown';
// These chords are selected, to be changed together.
let selected: readonly string[] = [];
// These groups of unknown chords were opened or closed by hand.
const opened = new Map<string, boolean>();

function moveSelected(to: Place): void {
  const rest = (keys: readonly string[]): string[] => keys.filter((k) => !selected.includes(k)),
    known = rest(settings.known),
    training = rest(settings.training);
  if (to === 'known') known.push(...selected);
  if (to === 'training') training.push(...selected);
  selected = [];
  change({ known, training });
  // The button that was pressed is gone now.
  el.practice.focus({ preventScroll: true });
}
function deselect(): void {
  selected = [];
  drawSettings();
  el.practice.focus({ preventScroll: true });
}
// Allows an inversion for all selected chords, or forbids it if all of them have it already. They stay
// selected, so that the other inversion can be changed too.
function toggleInversion(inversion: keyof Inversions): void {
  const keys = selected.filter((k) => INVERTIBLE_KEYS.includes(k)),
    rest = settings[inversion].filter((k) => !keys.includes(k)),
    all = keys.every((k) => settings[inversion].includes(k));
  change({ [inversion]: all ? rest : [...rest, ...keys] });
  // The button that was pressed has been replaced.
  el.inversions
    .querySelector<HTMLElement>(`[data-inversion='${inversion}']`)
    ?.focus({ preventScroll: true });
}
// While chords are selected, the bottom rows offer to move them and to change their inversions.
function drawSelection(): void {
  el.selection.hidden = !selected.length;
  el.done.hidden = selected.length > 0;
  el.moveHead.textContent = `Move ${selected.length} to`;
  el.moveTo.replaceChildren(
    ...PLACES.map(({ label, value, hint }) =>
      button(label, { title: hint, disabled: selected.every((k) => placeOf(k) === value) }, () => {
        moveSelected(value);
      }),
    ),
  );
  const keys = selected.filter((k) => INVERTIBLE_KEYS.includes(k));
  el.inversions.replaceChildren(
    ...INVERSIONS.map((inversion) => {
      const n = keys.filter((k) => settings[inversion].includes(k)).length;
      const b = button(
        inversion === 'middle' ? 'Middle' : 'Backwards',
        {
          'aria-pressed': n > 0 && n < keys.length ? 'mixed' : n > 0,
          'data-inversion': inversion,
          disabled: !keys.length,
          title: keys.length
            ? `Allow the ${inversion} inversion for the selected chords`
            : 'These chords have no inversions',
        },
        () => {
          toggleInversion(inversion);
        },
      );
      if (n > 0 && n < keys.length) b.append(h('small', {}, `${n} of ${keys.length}`));
      return b;
    }),
  );
}

// This shows how a chord looks while the mouse is over it, or while a finger is held on it.
let peekTimer: ReturnType<typeof setTimeout> | undefined;
// The finger was held long enough to show the chord, so lifting it must not select the chord.
let held = false;
function hidePeek(): void {
  clearTimeout(peekTimer);
  el.peek.hidden = true;
}
function showPeek(chip: HTMLElement, c: Chord): void {
  const GAP = 8;
  el.peek.replaceChildren(h('b', {}, prettyChord(c)), keyboard(voice(c, 'root')));
  el.peek.hidden = false;
  const at = chip.getBoundingClientRect(),
    { width, height } = el.peek.getBoundingClientRect(),
    left = at.left + at.width / 2 - width / 2,
    above = at.top - height - GAP;
  el.peek.style.left = `${Math.max(GAP, Math.min(left, window.innerWidth - width - GAP))}px`;
  // A finger would cover it below the chord, so it only goes there if there is no room above.
  el.peek.style.top = `${above >= GAP ? above : at.bottom + GAP}px`;
}
function addPeek(chip: HTMLElement, c: Chord): void {
  chip.addEventListener('pointerenter', (e) => {
    if (e.pointerType !== 'mouse') return;
    clearTimeout(peekTimer);
    peekTimer = setTimeout(showPeek, 200, chip, c);
  });
  chip.addEventListener('pointerdown', (e) => {
    held = false;
    if (e.pointerType === 'mouse') return;
    clearTimeout(peekTimer);
    peekTimer = setTimeout(() => {
      held = true;
      showPeek(chip, c);
    }, 400);
  });
  chip.addEventListener('pointerup', (e) => {
    if (e.pointerType !== 'mouse') hidePeek();
  });
  // The browser cancels a touch when it turns into scrolling.
  for (const type of ['pointerleave', 'pointercancel'] as const)
    chip.addEventListener(type, hidePeek);
  // Holding a finger down would also open the menu of the browser.
  chip.addEventListener('contextmenu', (e) => {
    e.preventDefault();
  });
}
function chordChips(chords: readonly Chord[]): HTMLElement {
  return h(
    'div',
    { class: 'chips' },
    ...chords.map((c) => {
      const name = prettyChord(c),
        allowed = INVERSIONS.filter((i) => settings[i].includes(c.key));
      const chip = button(
        name,
        {
          'aria-pressed': selected.includes(c.key),
          'aria-label': [name, ...allowed].join(', '),
        },
        () => {
          if (held) {
            held = false;
            return;
          }
          selected = toggled(selected, c.key);
          chip.setAttribute('aria-pressed', String(selected.includes(c.key)));
          drawSelection();
        },
      );
      if (allowed.length) chip.append(h('small', {}, allowed.map((i) => SHORT[i]).join(' ')));
      addPeek(chip, c);
      return chip;
    }),
  );
}
function drawChords(fitting: readonly Progression[]): void {
  const all = CHORD_GROUPS.flatMap((g) => g.chords),
    at = (place: Place): Chord[] => all.filter((c) => placeOf(c.key) === place);
  const section = (title: string, hint: string, ...content: (HTMLElement | null)[]): HTMLElement =>
    h('section', { 'aria-label': title }, h('h2', {}, title, h('small', {}, hint)), ...content);
  const note = (text: string): HTMLElement => h('p', { class: 'note' }, text);

  const training = at('training'),
    known = at('known'),
    idle = training.filter((c) => !fitting.some((p) => p.needs.includes(c.key)));
  const groups = CHORD_GROUPS.map(({ title, chords }) => ({
    title,
    chords: chords.filter((c) => placeOf(c.key) === 'unknown'),
  })).filter((g) => g.chords.length);
  el.chordGroups.replaceChildren(
    section(
      'Focus',
      'one of these in every progression',
      training.length ? chordChips(training) : note('Tap chords below to move them here.'),
      idle.length
        ? note(
            `Nothing to play yet with ${idle.map(prettyChord).join(', ')}. Add more chords you know${settings.slash === 2 ? ', or do not train slash chords at the same time' : ''}.`,
          )
        : null,
    ),
    section('Known', 'may come up too', known.length ? chordChips(known) : note('None yet.')),
    section(
      'Later',
      'never come up, easy to hard',
      ...(groups.length ? [] : [note('None. You know them all!')]),
      ...groups.map(({ title, chords }, i) => {
        const group = h(
          'details',
          { open: opened.get(title) ?? i === 0 },
          h('summary', {}, title, h('small', {}, String(chords.length))),
          chordChips(chords),
        );
        // This runs before the group opens or closes.
        group.querySelector('summary')?.addEventListener('click', () => {
          opened.set(title, !group.open);
        });
        return group;
      }),
    ),
  );
}
function drawSettings(): void {
  hidePeek();
  segment<Settings['slash']>(
    el.slash,
    [
      { label: 'Not yet', value: 0 },
      { label: 'Allowed', value: 1 },
      { label: 'Train', value: 2 },
    ],
    settings.slash,
    (slash) => {
      change({ slash });
    },
  );
  const fitting = PROGRESSIONS.filter((p) => fits(p, settings) && suits(p, rhythm)),
    n = new Set(fitting.map((p) => p.pattern)).size;
  drawChords(fitting);
  drawSelection();
  el.matches.textContent = `${n === 1 ? '1 pattern fits' : `${n} patterns fit`}, ${fitting.length} counting every key`;
}
function openSettings(): void {
  halt();
  selected = [];
  drawSettings();
  el.settingsDlg.showModal();
}

// Runs after the rhythm or settings changed. Keeps the current progression if it still
// fits, and moves on otherwise.
function refresh(): void {
  // Anything ahead was picked with the old choices.
  history = history.slice(0, at + 1);
  const turn = history[at];
  if (!turn || !isPlayable(turn, settings, rhythm)) {
    next();
    return;
  }
  show();
}

// Names a button that is only an icon.
function describe(b: HTMLButtonElement, text: string): void {
  b.title = text;
  b.setAttribute('aria-label', text);
}

// This section switches between light and dark.

const deviceDark = window.matchMedia('(prefers-color-scheme: dark)');
let theme = saved.theme;
const deviceTheme = (): Theme => (deviceDark.matches ? 'dark' : 'light');
const otherTheme = (): Theme => ((theme ?? deviceTheme()) === 'dark' ? 'light' : 'dark');
function drawTheme(): void {
  if (theme) document.documentElement.dataset.theme = theme;
  else delete document.documentElement.dataset.theme;
  describe(el.theme, `Switch to ${otherTheme()} mode`);
}
// Switches the theme. Going back to what the device uses means following the device again.
function toggleTheme(): void {
  const wanted = otherTheme();
  theme = wanted === deviceTheme() ? null : wanted;
  store('theme', theme);
  drawTheme();
}

// Draws the full screen button. It is hidden where the browser has no full screen for pages, such
// as on iPhones.
function drawFullscreen(): void {
  el.fullscreen.hidden = !document.fullscreenEnabled;
  describe(el.fullscreen, document.fullscreenElement ? 'Leave full screen' : 'Full screen');
}
async function toggleFullscreen(): Promise<void> {
  try {
    await (document.fullscreenElement
      ? document.exitFullscreen()
      : document.documentElement.requestFullscreen());
  } catch {
    notify('This browser did not allow full screen.');
  }
}

// This keeps the screen on where the browser allows it, which is only on https or localhost.
let wakeLock: WakeLockSentinel | null = null;
async function keepAwake(): Promise<void> {
  if (!('wakeLock' in navigator) || (wakeLock && !wakeLock.released)) return;
  try {
    wakeLock = await navigator.wakeLock.request('screen');
  } catch {
    // The browser may refuse, for example on a low battery. Practice goes on, but the screen may dim.
    wakeLock = null;
  }
}

// This section connects everything and starts the app.

function start(): void {
  el.next.addEventListener('click', () => {
    go(next);
  });
  el.back.addEventListener('click', () => {
    go(back);
  });
  el.play.addEventListener('click', togglePlay);
  el.slower.addEventListener('click', () => {
    changeTempo(-BPM.step);
  });
  el.faster.addEventListener('click', () => {
    changeTempo(BPM.step);
  });
  el.repeats.addEventListener('click', changeRepeats);
  drawRepeats();
  el.rhythm.addEventListener('click', openRhythm);
  el.code.addEventListener('click', openAbout);
  el.hear.addEventListener('click', toggleHear);
  el.chooseRhythm.addEventListener('click', openChoices);
  el.emptyRhythm.addEventListener('click', openChoices);
  el.openSettings.addEventListener('click', openSettings);
  el.emptyBtn.addEventListener('click', openSettings);
  el.update.addEventListener('click', () => {
    window.location.reload();
  });
  el.theme.addEventListener('click', toggleTheme);
  deviceDark.addEventListener('change', drawTheme);
  drawTheme();
  el.fullscreen.addEventListener('click', () => {
    void toggleFullscreen();
  });
  document.addEventListener('fullscreenchange', drawFullscreen);
  drawFullscreen();
  el.deselect.addEventListener('click', deselect);
  el.settingsDlg.addEventListener('scroll', hidePeek);
  el.settingsDlg.addEventListener('close', () => {
    hidePeek();
    store('settings', settings);
    refresh();
  });
  for (const dialog of document.querySelectorAll('dialog')) {
    dialog.addEventListener('click', (e) => {
      if (e.target === dialog || (e.target instanceof Element && e.target.closest('[data-close]')))
        dialog.close();
    });
    dialog.addEventListener('close', () => {
      if (hearing || dialog === el.settingsDlg) halt();
    });
  }
  for (const type of ['pointerdown', 'keydown'] as const)
    window.addEventListener(
      type,
      () => {
        void keepAwake();
      },
      true,
    );
  window.addEventListener('keydown', (e) => {
    if (document.querySelector('dialog[open]')) return;
    if (e.key === 'ArrowRight') go(next);
    else if (e.key === 'ArrowLeft') go(back);
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) halt();
  });

  window.addEventListener('resize', fit);
  // The bars are measured again once the real letters are there.
  document.fonts.addEventListener('loadingdone', fit);

  const turn = history[at];
  if (turn && isPlayable(turn, settings, rhythm)) show();
  else next();
}

const unexpected = (): void => {
  notify('Something went wrong. Reload the page if it does not carry on.');
};
window.addEventListener('error', unexpected);
window.addEventListener('unhandledrejection', unexpected);
start();
void keepOffline(() => {
  el.update.hidden = false;
});
