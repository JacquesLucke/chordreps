#!/usr/bin/env python3
"""Build src/progressions.json from the McGill Billboard chord annotations (CC0, public domain).

Keeps 4-bar chord patterns that occur in at least MIN_SONGS different songs, and adds the standard patterns in
THEORY. Then adds 8-bar phrases with three or more chords: those in MIN_SONGS songs, and those in one song if
both halves are such patterns. Patterns that hold a chord for four or more bars in a row are played in half the bars, or left out if that does not work. Each is written once, in C: the app moves it to other keys. A pattern that is another one in
a different key, or the same loop started at another bar, is left out. No titles, artists or lyrics are read into the result.

  J. A. Burgoyne, J. Wild, I. Fujinaga: An Expert Ground Truth Set for Audio Chord Recognition
  and Music Analysis. ISMIR 2011.

Usage: python3 tools/billboard.py path/to/The-McGill-Billboard-Project
The folder is a copy of https://github.com/boomerr1/The-McGill-Billboard-Project.
"""

import collections, hashlib, json, pathlib, re, sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
# This is the hash of all annotation files together, in order.
SHA256 = 'e79fb10958baa63d25896c2b03ac4b23acb811ac30b7b3dbf16a50f67d6787d1'
MIN_SONGS = 2
PC = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}
# This maps each annotation to the name used in the app. Phrases with any other chord are skipped.
TYPES = {
    'maj': '',
    'min': 'm',
    '7': '7',
    'min7': 'm7',
    'maj7': 'maj7',
    'maj6': '6',
    'min6': 'm6',
    'dim': 'dim',
    'dim7': 'dim7',
    'hdim7': 'm7-5',
    'aug': 'aug',
    'sus4': 'sus4',
    'sus2': 'sus2',
    'sus4(b7)': '7sus4',
    'maj(9)': 'add9',
    'min(9)': 'madd9',
    '9': '9',
    '11': '11',
    'min9': 'm9',
    'maj9': 'maj9',
    'maj6(9)': '69',
    'minmaj7': 'mmaj7',
    'aug(b7)': '7aug5',
}
DEGREE = {'1': 0, '2': 2, '3': 4, '4': 5, '5': 7, '6': 9, '7': 11, '9': 2, '11': 5, '13': 9}
# The app respells these names to suit the key.
NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']

# These are textbook patterns that the annotations have little of, such as walking bass lines,
# turnarounds and blues. They are written in C or A minor.
THEORY = """
C | C/B | Am | C/G
C C/B | Am C/G | F | G
C | C/B | C/A | C/G
F | F/E | Dm | G
C | G/B | Am | G
C G/B | Am C/G | F C/E | Dm G
C | C/E | F | G
C C/E | F G | C C/E | F G
F | C/E | Dm | C
F C/E | Dm C | F C/E | G
C | F/C | G/C | C
C | F/G | C | F/G
C | Am | F/G | G
Am | Am/G | F | E
Am | Am/G | Am/F# | F
Am Am/G | F | C/G | G
C | C7/E | F | Fm
C | D/F# | G | C
C | Am | D/F# | G
C C/E | F C/G | F/A G/B | C
Am7 | Am7/G | F | G7
Dm7 | G7/B | C | Am7
Cmaj7 | Am7 | Dm7 | G7
C | Csus4 | C | G
G | Gsus4 | G | C
C | Caug | F | G
C | C#dim | Dm | G7
C | F | Bdim | Em | Am | Dm | G | C
Am | Bdim | E | Am
C | Bdim | Am | G
F | F#dim | C | C
C7 | F7 | C7 | C7 | F7 | F7 | C7 | C7 | G7 | F7 | C7 | G7
C | F | C | C | F | F | C | C | G | F | C | G
Am | Dm | Am | Am | Dm | Dm | Am | Am | E7 | Dm | Am | E7
"""


def from_text(line):
    def one(t):
        m = re.fullmatch(r'([A-G]#?)([^/]*)(?:/([A-G]#?))?', t)
        return pc(m[1]), m[2], pc(m[3]) if m[3] else None

    return tuple(tuple(one(t) for t in bar.split()) for bar in line.split('|'))


def pc(name):
    return (PC[name[0]] + name.count('#') - name.count('b')) % 12


def read_chord(token, tonic):
    """Turn 'F:maj/3' in C into (5, '', 9), which is the root, type and bass above the home note. Return None if the app has no such chord."""
    m = re.fullmatch(r'([A-G][b#]*):([^/]+)(?:/([b#]*)(\d+))?', token)
    if not m or m[2] not in TYPES or (m[4] and m[4] not in DEGREE):
        return None
    root, bass = (pc(m[1]) - tonic) % 12, None
    if m[4]:
        bass = (root + DEGREE[m[4]] + m[3].count('#') - m[3].count('b')) % 12
        if bass == root:
            bass = None
    return root, TYPES[m[2]], bass


def read_bar(text, tonic):
    """Return the chords that share the bar equally, as the app plays them. Return None for anything uneven or unknown."""
    beats = []
    for t in text.split():
        c = (beats[-1] if beats else None) if t == '.' else read_chord(t, tonic)
        if c is None:
            return None
        beats.append(c)
    for parts in (1, 2, 4):
        if beats and len(beats) % parts == 0:
            n = len(beats) // parts
            if all(beats[i] == beats[i // n * n] for i in range(len(beats))):
                return tuple(beats[::n])
    return None


def phrases(text):
    tonic = None
    for line in text.splitlines():
        if line.startswith('# tonic:'):
            tonic = pc(line.split(':')[1].strip())
        if '|' not in line or tonic is None:
            continue
        bars = [read_bar(b, tonic) for b in line[line.index('|') + 1 : line.rindex('|')].split('|')]
        if None in bars:
            continue
        while (
            len(bars) > 4
            and len(bars) % 2 == 0
            and bars[: len(bars) // 2] == bars[len(bars) // 2 :]
        ):
            bars = bars[: len(bars) // 2]
        pieces = [bars] if len(bars) in (4, 8) else []
        if len(bars) >= 8 and len(bars) % 4 == 0:
            pieces += [bars[i : i + 4] for i in range(0, len(bars), 4)]
        for p in pieces:
            if len({c for b in p for c in b}) > 1:
                yield tuple(p)


def long_phrases(text):
    """Yield 8 bars as they occur in the song, from one long line or from lines that follow each other."""
    tonic, runs = None, [[]]
    for line in text.splitlines():
        if line.startswith('# tonic:'):
            tonic = pc(line.split(':')[1].strip())
            runs.append([])
        elif '|' in line and tonic is not None:
            bars = [
                read_bar(b, tonic) for b in line[line.index('|') + 1 : line.rindex('|')].split('|')
            ]
            if None in bars:
                runs.append([])
            else:
                runs[-1].append(bars)
    for run in runs:
        for i, bars in enumerate(run):
            for more in run[i + 1 :]:
                if len(bars) >= 8:
                    break
                bars = bars + more
            if (
                (len(bars) == 8 or len(run[i]) > 8)
                and bars[:4] != bars[4:8]
                and len({c for b in bars[:8] for c in b}) > 2
            ):
                yield tuple(bars[:8])


def write(pattern):
    chord = lambda r, t, b: NAMES[r] + t + ('' if b is None else '/' + NAMES[b])
    return ' | '.join(' '.join(chord(*c) for c in bar) for bar in pattern)


def loop(pattern):
    """Return the same text for a pattern in any key, started at any of its bars."""

    def shape(bars):
        first = bars[0][0][0]
        return repr(
            [
                [((r - first) % 12, t, None if b is None else (b - first) % 12) for r, t, b in bar]
                for bar in bars
            ]
        )

    return min(shape(pattern[i:] + pattern[:i]) for i in range(len(pattern)))


def longest_hold(bars):
    """Return for how many bars in a row the same chord is held."""
    longest = held = 0
    for i, bar in enumerate(bars):
        held = held + 1 if i and len(set(bar)) == 1 and set(bar) == set(bars[i - 1]) else 1
        longest = max(longest, held)
    return longest


def moves(pattern):
    """Tell whether no chord is held for four or more bars in a row."""
    return longest_hold(pattern) <= 3


def halved(pattern):
    """Return the pattern in half as many bars, so C | C | F | G becomes C | F G. Return None if a bar gets too full."""
    bars = []
    for a, b in zip(pattern[::2], pattern[1::2]):
        if a == b:
            bars.append(a)
        elif len(a) == len(b) == 1:
            bars.append(a + b)
        else:
            return None
    return tuple(bars)


def patterns(folder):
    files = sorted(pathlib.Path(folder).glob('billboard-2.0-salami_chords/*/salami_chords.txt'))
    texts = [f.read_bytes() for f in files]
    if hashlib.sha256(b''.join(texts)).hexdigest() != SHA256:
        sys.exit('This folder does not hold the expected billboard-2.0-salami_chords files.')
    songs, long = collections.defaultdict(set), collections.defaultdict(set)
    for text in (t.decode('utf-8') for t in texts):
        # Some songs are listed twice, so they are told apart by title and artist.
        title = tuple(re.search(rf'^# {k}: (.*)$', text, re.M)[1] for k in ('title', 'artist'))
        for p in phrases(text):
            songs[p].add(title)
        for p in long_phrases(text):
            long[p].add(title)
    return songs, long


if __name__ == '__main__':
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    songs, long = patterns(sys.argv[1])
    common = sorted(
        (p for p in songs if len(songs[p]) >= MIN_SONGS), key=lambda p: (-len(songs[p]), repr(p))
    )
    out, known = {}, set()

    # The most common version of a loop stays.
    def add(p):
        if not moves(p):
            p = halved(p)
        if p and len(p) >= 4 and moves(p):
            out.setdefault(loop(p), write(p))

    for p in [*common, *map(from_text, THEORY.split('\n')[1:-1])]:
        known.add(loop(p))
        add(p)
    by_loop = collections.defaultdict(set)
    for p in long:
        by_loop[loop(p)] |= long[p]
    held = lambda half: len({c for b in half for c in b}) == 1
    for p in sorted(long, key=lambda p: (-len(by_loop[loop(p)]), -len(long[p]), repr(p))):
        if len(by_loop[loop(p)]) >= MIN_SONGS or all(
            held(h) or loop(h) in known for h in (p[:4], p[4:])
        ):
            add(p)
    (ROOT / 'src' / 'progressions.json').write_text(json.dumps(list(out.values()), indent=2) + '\n')
    print(
        len(songs),
        'patterns,',
        len(common),
        f'in {MIN_SONGS}+ songs,',
        len(out),
        'written,',
        sum(p.count('|') >= 7 for p in out.values()),
        'of them with 8 bars or more',
    )
