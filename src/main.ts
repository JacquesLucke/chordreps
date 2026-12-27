import '@fontsource-variable/besley';
import './style.css';
import {
  CHORD_GROUPS,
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
import { BPM, inRange, isPlayable, pickNext, pickTempo, type Turn } from './practice';
import { CREDIT, RHYTHMS, rhythmById, type Rhythm } from './rhythms';
import { Player } from './sound';
import { loadSaved, save, type Saved, type Theme } from './storage';
import {
  EXTRAS,
  arrange,
  chordKey,
  parseChord,
  prettyChord,
  prettyNote,
  type Extra,
  type Inversion,
  type PlayedChord,
} from './theory';

const el = {
  main: byId('main', HTMLElement),
  card: byId('card', HTMLElement),
  empty: byId('empty', HTMLElement),
  emptyText: byId('emptytext', HTMLElement),
  emptyRhythm: byId('emptyRhythm', HTMLButtonElement),
  emptyBtn: byId('emptybtn', HTMLButtonElement),
  openFavs: byId('openFavs', HTMLButtonElement),
  openSettings: byId('openSettings', HTMLButtonElement),
  theme: byId('theme', HTMLButtonElement),
  fullscreen: byId('fullscreen', HTMLButtonElement),
  rhythm: byId('rhythm', HTMLButtonElement),
  rhythmName: byId('rname', HTMLElement),
  chooseRhythm: byId('chooseRhythm', HTMLButtonElement),
  code: byId('code', HTMLButtonElement),
  chords: byId('chords', HTMLElement),
  bars: byId('bars', HTMLElement),
  back: byId('back', HTMLButtonElement),
  fav: byId('fav', HTMLButtonElement),
  favLabel: byId('favlabel', HTMLElement),
  slower: byId('slower', HTMLButtonElement),
  faster: byId('faster', HTMLButtonElement),
  bpm: byId('bpm', HTMLOutputElement),
  play: byId('play', HTMLButtonElement),
  next: byId('next', HTMLButtonElement),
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
  focus: byId('focus', HTMLElement),
  matches: byId('matches', HTMLElement),
  favsDlg: byId('favsDlg', HTMLDialogElement),
  favOnly: byId('favonly', HTMLElement),
  favNote: byId('favNote', HTMLElement),
  favList: byId('favlist', HTMLElement),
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
  notify(
    'This browser is not letting the app save. Favorites and settings will be gone when you close it.',
  );
}

// This section holds the state of the app.

const saved = loadSaved();
let settings: Settings = saved.settings ?? STARTER;
let favorites = saved.favorites;
let favoritesOnly = saved.favoritesOnly;
let rhythm: Rhythm = rhythmById(saved.rhythm);
let bpm = saved.bpm;
let history = saved.history;
let at = history.length - 1;

interface Current {
  readonly progression: Progression;
  readonly bars: PlayedChord[][];
}
let current: Current | null = null;
let playing = false;
const player = new Player();

function setTurn(turn: Turn): void {
  history[at] = turn;
  store('history', history);
}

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
    const pool = favoritesOnly
      ? favorites.flatMap((key) => progressionByKey(key) ?? [])
      : PROGRESSIONS;
    const turn = pickNext(pool, settings, rhythm, history);
    if (!turn) {
      showEmpty();
      return;
    }
    history = [...history, { ...turn, bpm: pickTempo(bpm) }].slice(-60);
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

// This section draws the progression.

function showEmpty(): void {
  halt();
  current = null;
  el.card.hidden = true;
  el.empty.hidden = false;
  for (const b of [el.fav, el.play, el.back]) b.disabled = true;
  el.emptyText.textContent = favoritesOnly
    ? 'None of your favorites fit your rhythm and the chords you have switched on. Practice everything again, or change those.'
    : settings.focus.length
      ? 'Switch on a few more chords, or change which ones must be included.'
      : 'Switch on a few more chords.';
  el.emptyBtn.textContent = favoritesOnly ? 'Open favorites' : 'Change what I can play';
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
    bars: arrange(progression.bars, settings.inversions, turn.high),
  };
  el.card.hidden = false;
  el.empty.hidden = true;
  el.fav.disabled = el.play.disabled = false;
  el.back.disabled = nearest(-1) === undefined;
  el.code.textContent = progression.code;
  el.rhythmName.textContent = rhythm.name;
  drawTempo();

  const used = new Map(current.bars.flat().map((c) => [`${c.name} ${c.inversion}`, c]));
  el.chords.className = used.size > 12 ? 'many' : used.size > 6 ? 'some' : '';
  el.chords.replaceChildren(...[...used.values()].map(chordCard));
  el.bars.replaceChildren(
    ...current.bars.map((bar) =>
      h('div', { class: 'bar' }, ...bar.map((c) => h('span', {}, ...chordName(c, true)))),
    ),
  );
  fit();
  drawFavorite();
  store('history', history);
  el.main.scrollTop = 0;
}

// Explains what the code stands for, which is the progression and how far it is moved from the
// stored one.
function openAbout(): void {
  if (!current) return;
  halt();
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
    const tops = [...bar.children].map((c) => c.getBoundingClientRect().top);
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

// The bars use these short forms.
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
function chordCard(c: PlayedChord): HTMLElement {
  const card = button('', { class: 'chord', 'aria-label': `Hear ${prettyChord(c)}` }, () => {
    halt();
    player.chord(c).catch(soundFailed);
  });
  card.append(
    ...chordName(c),
    keyboard(c.notes),
    h('span', {}, `Left hand ${prettyNote(c.bass ?? c.root)}`),
  );
  return card;
}

// Draws the keys from C3 to E5, with the notes to play in red and a mark under middle C.
function keyboard(notes: readonly number[]): SVGSVGElement {
  const OFFSETS = [0, 0.5, 1, 1.5, 2, 3, 3.5, 4, 4.5, 5, 5.5, 6],
    W = 10,
    LOW = 48,
    HIGH = 76;
  const x = (midi: number): number =>
    (OFFSETS[midi % 12] ?? 0) + 7 * (Math.floor(midi / 12) - LOW / 12);
  const isBlack = (midi: number): boolean => x(midi) % 1 !== 0;
  const keys = Array.from({ length: HIGH - LOW + 1 }, (_, i) => LOW + i),
    white = keys.filter((k) => !isBlack(k));
  return svg(
    'svg',
    { viewBox: `-.5 -.5 ${white.length * W + 1} 45`, 'aria-hidden': true },
    ...white.map((k) => svg('rect', { class: 'w', x: x(k) * W, y: 0, width: W, height: 38 })),
    ...keys
      .filter(isBlack)
      .map((k) => svg('rect', { class: 'k', x: x(k) * W + 2, y: 0, width: 6, height: 23 })),
    ...notes.map((k) =>
      svg('circle', { class: 'd', cx: x(k) * W + 5, cy: isBlack(k) ? 16.5 : 30.5, r: 4 }),
    ),
    svg('path', { class: 'mid', d: `M${x(60) * W + 5} 39.5l3 4.5h-6z` }),
  );
}

function drawFavorite(): void {
  const on = current !== null && favorites.includes(current.progression.key);
  el.fav.setAttribute('aria-pressed', String(on));
  el.favLabel.textContent = on ? 'Saved' : 'Favorite';
}

// This section plays the progression and sets the tempo.

function halt(): void {
  player.stop();
  playing = false;
  el.play.textContent = 'Play';
  el.hear.textContent = 'Hear it on C';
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
  el.play.textContent = 'Stop';
  let lit: Element | undefined;
  player
    .loop(current.bars, rhythm, tempo, (bar, chord) => {
      const cell = el.bars.children[bar]?.children[chord];
      if (cell === lit) return;
      lit?.classList.remove('now');
      cell?.classList.add('now');
      cell?.scrollIntoView({ block: 'nearest' });
      lit = cell;
    })
    .catch(soundFailed);
}
const quarterNote = (): SVGSVGElement =>
  svg(
    'svg',
    { viewBox: '0 0 10 24', 'aria-hidden': true },
    svg('ellipse', { cx: 4.3, cy: 20, rx: 4.2, ry: 3, transform: 'rotate(-20 4.3 20)' }),
    svg('path', { d: 'M7.4 19.5V1h1v18z' }),
  );
// Returns the tempo of the progression on screen.
const tempo = (): number => history[at]?.bpm ?? bpm;
function drawTempo(): void {
  el.bpm.replaceChildren(quarterNote(), ` = ${tempo()}`);
  el.bpm.setAttribute('aria-label', `${tempo()} beats per minute`);
}
// Changes the tempo of this progression, and the one that the next ones stay near.
function changeTempo(by: number): void {
  const turn = history[at],
    now = inRange(tempo() + by);
  bpm = inRange(bpm + now - tempo());
  store('bpm', bpm);
  if (turn) setTurn({ ...turn, bpm: now });
  drawTempo();
}

// This section explains a rhythm and lets you choose another one.

function openRhythm(): void {
  halt();
  const { name, text, count, right, left, pedal } = rhythm;
  const row = (
    title: string,
    cls: string,
    hand: Readonly<Partial<Record<number, string>>>,
  ): HTMLElement =>
    h(
      'tr',
      { class: cls },
      h('th', {}, title),
      ...count.map((_, i) => {
        const part = hand[i];
        return h(
          'td',
          {},
          ...(part
            ? [
                h('i', { class: part === 'thumb' || part === 'upper two' ? 'part' : '' }),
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
      h(
        'tr',
        { class: 'cnt' },
        h('th', {}, 'Count'),
        ...count.map((c) => h('td', { class: /\d/.test(c) ? 'beat' : '' }, c)),
      ),
    ),
    h('p', {}, h('b', {}, `${pedal}.`)),
    h(
      'p',
      { class: 'credit' },
      'Rhythm name from ',
      h('a', { href: CREDIT.url, target: '_blank', rel: 'noopener noreferrer' }, CREDIT.title),
      '.',
    ),
  );
  el.rhythmDlg.showModal();
}
function toggleHear(): void {
  const c = parseChord('C');
  if (playing || !c) {
    halt();
    return;
  }
  halt();
  playing = true;
  el.hear.textContent = 'Stop';
  const rows = [...el.rhythmBody.querySelectorAll('tr')].map((r) => [...r.querySelectorAll('td')]);
  player
    .loop(arrange([[c]], 0), rhythm, tempo, (_bar, _chord, step) => {
      for (const cells of rows)
        cells.forEach((cell, i) => cell.classList.toggle('now', i === step));
    })
    .catch(soundFailed);
}
function openChoices(): void {
  halt();
  el.choices.replaceChildren(
    ...RHYTHMS.map((r) =>
      button(r.name, { 'aria-pressed': r.id === rhythm.id }, () => {
        el.chooseDlg.close();
        if (r.id === rhythm.id) return;
        rhythm = r;
        store('rhythm', r.id);
        refresh();
      }),
    ),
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
function chips<T>(
  box: HTMLElement,
  options: readonly Option<T>[],
  selected: readonly T[],
  choose: (value: T[]) => void,
): void {
  box.replaceChildren(
    ...options.map((o) =>
      button(o.label, { 'aria-pressed': selected.includes(o.value) }, () => {
        choose(toggled(selected, o.value));
      }),
    ),
  );
}
function change(part: Partial<Settings>): void {
  const { focus, ...rest } = { ...settings, ...part };
  // A chord that is switched off cannot be asked for.
  settings = { ...rest, focus: focus.filter((k) => rest.chords.includes(k)) };
  store('settings', settings);
  drawSettings();
}
const EXTRA_LABELS: Readonly<Record<Extra, string>> = {
  '7ths': '7ths',
  '6ths': '6ths',
  '9ths': '9ths, 11ths',
  sus: 'sus',
  dim: 'dim',
  aug: 'aug',
  slash: 'Slash, like C/G',
};
// Builds a titled row of switches, with a button that changes them all.
function titledRow<T>(
  title: string,
  action: HTMLButtonElement | null,
  options: readonly Option<T>[],
  selected: readonly T[],
  choose: (value: T[]) => void,
): HTMLElement {
  const row = h('div', { class: 'chips' });
  chips(row, options, selected, choose);
  return h(
    'section',
    { 'aria-label': title },
    h('div', { class: 'grouphead' }, h('span', {}, title), action),
    row,
  );
}
// Builds a titled row of switches, with a button to turn them all on or off.
function switchRow<T>(
  title: string,
  options: readonly Option<T>[],
  selected: readonly T[],
  choose: (value: T[]) => void,
): HTMLElement {
  const values = options.map((o) => o.value),
    allOn = values.every((v) => selected.includes(v)),
    others = selected.filter((v) => !values.includes(v));
  const action = button(
    allOn ? 'All off' : 'All on',
    { 'aria-label': `${title}: ${allOn ? 'all off' : 'all on'}` },
    () => {
      choose(allOn ? others : [...others, ...values]);
    },
  );
  return titledRow(title, action, options, selected, choose);
}
const chordOption = (name: string): Option<string> => ({
  label: prettyNote(name).replace('dim', '°'),
  value: chordKey(name),
});
// Offers the chords that are switched on, so that you can train a few of them in particular.
function drawFocus(): void {
  const known = CHORD_GROUPS.flatMap((g) => g.names.map(chordOption)).filter((o) =>
    settings.chords.includes(o.value),
  );
  const title = 'Always include one of these',
    choose = (focus: string[]): void => {
      change({ focus });
    };
  const clear = settings.focus.length
    ? button('Clear', { 'aria-label': `${title}: clear` }, () => {
        choose([]);
      })
    : null;
  el.focus.hidden = !known.length;
  el.focus.replaceChildren(titledRow(title, clear, known, settings.focus, choose));
}
function drawSettings(): void {
  segment<Settings['inversions']>(
    el.inversions,
    [
      { label: 'Not yet', value: 0 },
      { label: 'Simple chords', value: 1 },
      { label: 'All chords', value: 2 },
    ],
    settings.inversions,
    (inversions) => {
      change({ inversions });
    },
  );
  el.chordGroups.replaceChildren(
    ...CHORD_GROUPS.map(({ title, names }) =>
      switchRow(title, names.map(chordOption), settings.chords, (chords) => {
        change({ chords });
      }),
    ),
    switchRow(
      'Other kinds of chords',
      EXTRAS.map((value) => ({ label: EXTRA_LABELS[value], value })),
      settings.extras,
      (extras) => {
        change({ extras });
      },
    ),
  );
  drawFocus();
  const fitting = PROGRESSIONS.filter((p) => fits(p, settings) && suits(p, rhythm)),
    n = new Set(fitting.map((p) => p.pattern)).size;
  el.matches.textContent = `${n === 1 ? '1 pattern fits' : `${n} patterns fit`}, ${fitting.length} counting every key`;
}
function openSettings(): void {
  halt();
  drawSettings();
  el.settingsDlg.showModal();
}

// Runs after the rhythm, settings or favorites changed. Keeps the current progression if it still
// fits, and moves on otherwise.
function refresh(): void {
  // Anything ahead was picked with the old choices.
  history = history.slice(0, at + 1);
  const turn = history[at];
  if (
    !turn ||
    !isPlayable(turn, settings, rhythm) ||
    (favoritesOnly && !favorites.includes(turn.key))
  ) {
    next();
    return;
  }
  show();
}

// This section handles the favorites.

function setFavorites(keys: string[]): void {
  favorites = keys;
  store('favorites', favorites);
  drawFavorite();
}
function drawFavorites(): void {
  segment(
    el.favOnly,
    [
      { label: 'Practice everything', value: false },
      { label: 'Favorites only', value: true },
    ],
    favoritesOnly,
    (only) => {
      favoritesOnly = only;
      store('favoritesOnly', only);
      drawFavorites();
    },
  );
  const shown = favorites.flatMap((key) => progressionByKey(key) ?? []);
  el.favNote.hidden = shown.every((p) => suits(p, rhythm));
  const rows = shown.map((p) => {
    const open = button('', { class: 'open', disabled: !suits(p, rhythm) }, () => {
      openFavorite(p);
    });
    const text = p.bars
      .slice(0, 8)
      .map((b) => b.map(prettyChord).join(' '))
      .join(' | ');
    open.append(h('b', {}, p.code), p.bars.length > 8 ? `${text} …` : text);
    return h(
      'div',
      {},
      open,
      button('Remove', { 'aria-label': `Remove ${p.code}` }, () => {
        setFavorites(favorites.filter((k) => k !== p.key));
        drawFavorites();
      }),
    );
  });
  el.favList.replaceChildren(
    ...(rows.length ? rows : [h('p', {}, 'Tap the heart to keep a progression here.')]),
  );
}
function openFavorite(p: Progression): void {
  history = [
    ...history.slice(0, at + 1),
    { key: p.key, bpm: pickTempo(bpm), high: Math.random() < 0.5, chosen: true },
  ].slice(-60);
  at = history.length - 1;
  el.favsDlg.close();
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
  el.next.addEventListener('click', next);
  el.back.addEventListener('click', back);
  el.play.addEventListener('click', togglePlay);
  el.slower.addEventListener('click', () => {
    changeTempo(-BPM.step);
  });
  el.faster.addEventListener('click', () => {
    changeTempo(BPM.step);
  });
  el.fav.addEventListener('click', () => {
    if (current) setFavorites(toggled(favorites, current.progression.key));
  });
  el.rhythm.addEventListener('click', openRhythm);
  el.code.addEventListener('click', openAbout);
  el.hear.addEventListener('click', toggleHear);
  el.chooseRhythm.addEventListener('click', openChoices);
  el.emptyRhythm.addEventListener('click', openChoices);
  el.openSettings.addEventListener('click', openSettings);
  el.theme.addEventListener('click', toggleTheme);
  deviceDark.addEventListener('change', drawTheme);
  drawTheme();
  el.fullscreen.addEventListener('click', () => {
    void toggleFullscreen();
  });
  document.addEventListener('fullscreenchange', drawFullscreen);
  drawFullscreen();
  const openFavorites = (): void => {
    halt();
    drawFavorites();
    el.favsDlg.showModal();
  };
  el.openFavs.addEventListener('click', openFavorites);
  el.emptyBtn.addEventListener('click', () => {
    if (favoritesOnly) openFavorites();
    else openSettings();
  });
  el.settingsDlg.addEventListener('close', () => {
    store('settings', settings);
    refresh();
  });
  el.favsDlg.addEventListener('close', () => {
    refresh();
  });
  for (const dialog of document.querySelectorAll('dialog')) {
    dialog.addEventListener('click', (e) => {
      if (e.target === dialog || (e.target instanceof Element && e.target.closest('[data-close]')))
        dialog.close();
    });
    dialog.addEventListener('close', halt);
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
    if (e.key === 'ArrowRight') next();
    else if (e.key === 'ArrowLeft') back();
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
  if (!saved.settings) openSettings();
}

const unexpected = (): void => {
  notify('Something went wrong. Reload the page if it does not carry on.');
};
window.addEventListener('error', unexpected);
window.addEventListener('unhandledrejection', unexpected);
start();
