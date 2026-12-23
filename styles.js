/* Musical styles, and the reader that turns a description like
   "slow sad jazz with saxophone, no drums" into settings.

   Patterns are one bar of 16th notes (3/4 styles use the first 12).
   Drums:  X loud, x normal, o soft, . nothing
   Chords: x ring until next hit, s short, . nothing
   Bass:   R root, 5 fifth, 3 third, 6 sixth, 7 seventh, 8 octave,
           a step towards the next chord, - hold, . silence            */
(function (root) {
  const base = {
    beats: 4, swing: 0, swingUnit: 0.5, sevenths: false, chordsPerBar: 1, human: 1,
    kit: 'acoustic', fx: {}, mood: null, guide: 0.32,
    comp: { r: 'x.......x.......', kind: 'block' },
    bass: 'R-------5-------', arp: null,
    progs: {
      major: ['I V vi IV', 'I vi IV V', 'vi IV I V', 'I IV vi V'],
      minor: ['i VI III VII', 'i iv VI V', 'i VII VI VII', 'i VI iv V'],
    },
    vol: {},
  };
  const S = (o) => Object.assign({}, base, o);

  const STYLES = {
    pop: S({
      vol: { chords: 0.9 },
      name: 'Pop', bpm: [84, 108, 132],
      inst: { melody: 'piano', chords: 'steelguitar', pad: 'strings', bass: 'bass', arp: 'pluck', counter: 'strings' },
      comp: { r: 'x...x.x...x.x.x.', kind: 'strum' }, bass: 'R--.R-R---R-R-a-',
      arp: { rate: 0.5, oct: 1 },
      drums: {
        light: { k: 'X.......X.x.....', s: '....x.......x...', h: 'x...x...x...x...' },
        full: { k: 'X.....x.X.x.....', s: '....X.......X..o', h: 'x.o.x.o.x.o.x.o.', c: '............x...' },
      },
    }),
    rock: S({
      name: 'Rock', bpm: [100, 124, 156],
      inst: { melody: 'leadguitar', chords: 'powerguitar', pad: 'organ', bass: 'bass', arp: null, counter: 'organ' },
      comp: { r: 'x.s.s.x.s.s.x.s.', kind: 'power' }, bass: 'R-R-R-R-R-R-R-a-',
      progs: { major: ['I bVII IV I', 'I V vi IV', 'I IV V IV'], minor: ['i VII VI VII', 'i VI VII i', 'i III VII VI'] },
      drums: {
        light: { k: 'X.......X.x.....', s: '....X.......X...', h: 'x.x.x.x.x.x.x.x.' },
        full: { k: 'X..x..x.X.x...x.', s: '....X.......X...', o: 'o.o.o.o.o.o.o.o.' },
      },
    }),
    metal: S({
      vol: { drums: 0.7 },
      name: 'Metal', bpm: [132, 160, 188], mood: 'minor',
      inst: { melody: 'leadguitar', chords: 'powerguitar', pad: 'choir', bass: 'bass', arp: null, counter: 'strings' },
      comp: { r: 'x.ssx.ssx.ssx.s.', kind: 'power' }, bass: 'R-RRR-RRR-RRR-a-',
      progs: { major: ['I bVII IV V', 'vi IV V vi'], minor: ['i VI VII i', 'i VI iv V', 'i VII VI V'] },
      drums: {
        light: { k: 'X.x.X.x.X.x.X.x.', s: '....X.......X...', h: 'x...x...x...x...' },
        full: { k: 'XxxxXxxxXxxxXxxx', s: '....X.......X...', r: 'x...x...x...x...' },
      },
    }),
    jazz: S({
      vol: { drums: 1.4 },
      name: 'Swing jazz', bpm: [100, 136, 184], swing: 0.16, sevenths: true, chordsPerBar: 2, kit: 'brush',
      inst: { melody: 'sax', chords: 'piano', pad: null, bass: 'upright', arp: null, counter: 'vibes' },
      comp: { r: ['x.....s.........', '......x.......s.', 'x.........s.....', '..s...........x.'], kind: 'rootless' }, bass: 'walk',
      progs: { major: ['ii V I vi', 'I vi ii V', 'iii vi ii V'], minor: ['iio V i i', 'i VI iio V', 'iv VII III VI'] },
      drums: {
        light: { r: 'x...x.o.x...x.o.', p: '....x.......x...', k: 'o.......o.......' },
        full: { r: 'x...X.x.x...X.x.', p: '....x.......x...', k: 'o...o...o...o...', s: '......o........o' },
      },
    }),
    bossa: S({
      name: 'Bossa nova', bpm: [108, 132, 156], sevenths: true, kit: 'brush',
      inst: { melody: 'flute', chords: 'nylon', pad: 'strings', bass: 'upright', arp: null, counter: 'vibes' },
      comp: { r: ['x..s..x...s..x..', '..x..s..x..s..x.'], kind: 'rootless' }, bass: 'R-----5-5-----R-',
      progs: { major: ['I ii V I', 'I vi ii V', 'I IV iii vi'], minor: ['i iv VII III', 'i iio V i', 'i VI iio V'] },
      drums: {
        light: { t: 'x..x..x...x..x..', a: 'o.ooo.ooo.ooo.oo' },
        full: { t: 'x..x..x...x..x..', a: 'xoooxoooxoooxooo', k: 'x.....xxx.....xx' },
      },
    }),
    latin: S({
      vol: { melody: 1.15, drums: 0.9 },
      name: 'Latin', bpm: [88, 104, 128], sevenths: false,
      inst: { melody: 'trumpet', chords: 'piano', pad: null, bass: 'upright', arp: null, counter: 'brass' },
      comp: { r: 'x.s..s.s.s.s..s.', kind: 'octaves' }, bass: '......5-....R---',
      progs: { major: ['I IV V IV', 'I ii V I'], minor: ['i iv V iv', 'i VII VI V'] },
      drums: {
        light: { t: 'x..x..x...x.x...', a: 'x.x.x.x.x.x.x.x.', g: 'x.....xxx.....xx' },
        full: { t: 'x..x..x...x.x...', a: 'xoxoxoxoxoxoxoxo', g: 'x.o.x.xxx.o.x.xx', k: 'x.....x.x.....x.', b: 'x...x.x.x...x.x.' },
      },
    }),
    lofi: S({
      name: 'Lo-fi hip hop', bpm: [66, 78, 94], sevenths: true, swing: 0.06, swingUnit: 0.25, kit: 'lofi', human: 1.6,
      inst: { melody: 'piano', chords: 'epiano', pad: 'pad', bass: 'upright', arp: null, counter: 'vibes' },
      comp: { r: ['x.........s.x...', 'x.....s.x.......'], kind: 'rootless' }, bass: 'R-----R---5---a-',
      progs: { major: ['ii V I vi', 'IV iii ii I', 'I vi ii V'], minor: ['i iv VII III', 'VI v i i', 'i VI iv v'] },
      drums: {
        light: { k: 'X.........x.....', s: '....x.......x...', h: 'x.o.x.o.x.o.x.o.' },
        full: { k: 'X......x..x.....', s: '....X.......X..o', h: 'x.oox.o.x.o.x.oo' },
      },
      fx: { crackle: true, warm: true },
    }),
    soul: S({
      vol: { melody: 1.15, drums: 0.9, chords: 0.85 },
      name: 'Soul and R&B', bpm: [68, 84, 104], sevenths: true, swing: 0.05, swingUnit: 0.25,
      inst: { melody: 'sax', chords: 'epiano', pad: 'organ', bass: 'bass', arp: null, counter: 'brass' },
      comp: { r: ['x.....x...x.....', 'x..s....x.....s.'], kind: 'rootless' }, bass: 'R--R....5-R-..a-',
      progs: { major: ['I iii IV V', 'ii iii IV V', 'I vi ii V'], minor: ['i iv VII III', 'i VI iv V'] },
      drums: {
        light: { k: 'X..x......x.....', s: '....x.......x...', h: 'x.x.x.x.x.x.x.x.' },
        full: { k: 'X..x...x..x.....', s: '....X..o.o..X...', h: 'xox.xox.xox.xoxo' },
      },
    }),
    trap: S({
      vol: { drums: 0.8, bass: 0.8 },
      name: 'Trap and hip hop', bpm: [120, 140, 160], mood: 'minor', kit: '808', human: 0.3,
      inst: { melody: 'bell', chords: 'pad', pad: 'choir', bass: 'sub', arp: null, counter: 'pluck' },
      comp: { r: 'x...............', kind: 'block' }, bass: 'R-----R---..R---',
      progs: { major: ['vi IV I V', 'I iii vi IV'], minor: ['i VI i V', 'i i VI VII', 'i iv VI V'] },
      drums: {
        light: { k: 'X.....x.........', s: '........X.......', h: 'x.x.x.x.x.x.x.x.' },
        full: { k: 'X.....x...x.x...', s: '........X.......', c: '........X.......', h: 'x.x.x.x.x.x.x.x.', o: '..............o.' },
      },
      rolls: true,
    }),
    house: S({
      vol: { melody: 1.2, drums: 0.8, chords: 0.85 },
      name: 'House', bpm: [116, 124, 130], kit: 'electro', human: 0.2, sevenths: true,
      inst: { melody: 'pluck', chords: 'housepiano', pad: 'pad', bass: 'synthbass', arp: 'pluck', counter: 'pad' },
      comp: { r: 'x..s..x...s..x..', kind: 'block' }, bass: '..R-..R-..R-..8-',
      progs: { major: ['vi IV I V', 'ii iii IV V', 'IV V vi I'], minor: ['i VI III VII', 'i VII iv VI', 'iv v i i'] },
      drums: {
        light: { k: 'X...X...X...X...', h: '..x...x...x...x.' },
        full: { k: 'X...X...X...X...', c: '....X.......X...', o: '..x...x...x...x.', h: 'xo.xxo.xxo.xxo.x' },
      },
      fx: { pump: true },
    }),
    edm: S({
      vol: { melody: 1.35, drums: 0.8 },
      name: 'Dance and techno', bpm: [122, 130, 144], kit: 'electro', human: 0,
      inst: { melody: 'supersaw', chords: 'pad', pad: 'strings', bass: 'synthbass', arp: 'pluck', counter: 'pad' },
      comp: { r: 'x.......x.......', kind: 'block' }, bass: '..R-..R-..R-..R-', arp: { rate: 0.25, oct: 2 },
      progs: { major: ['vi IV I V', 'I V vi IV', 'IV V vi I'], minor: ['i VI III VII', 'VI VII i i', 'i VI iv VII'] },
      drums: {
        light: { k: 'X...X...X...X...', h: '..x...x...x...x.' },
        full: { k: 'X...X...X...X...', c: '....X.......X...', o: '..X...X...X...X.', h: 'x.xxx.xxx.xxx.xx' },
      },
      fx: { pump: true, delay: true },
    }),
    synthwave: S({
      vol: { melody: 1.3, drums: 0.9 },
      name: 'Synthwave', bpm: [84, 100, 118], kit: 'electro', human: 0.2,
      inst: { melody: 'lead', chords: 'pad', pad: 'strings', bass: 'synthbass', arp: 'pluck', counter: 'pad' },
      comp: { r: 'x...............', kind: 'block' }, bass: 'R.R.R.R.R.R.R.8.', arp: { rate: 0.25, oct: 2 },
      progs: { major: ['vi IV I V', 'I V vi IV'], minor: ['i VI III VII', 'i VII VI VII', 'VI VII i i'] },
      drums: {
        light: { k: 'X.......X.......', s: '....X.......X...', h: 'x.x.x.x.x.x.x.x.' },
        full: { k: 'X.....x.X.......', s: '....X.......X...', c: '....X.......X...', h: 'xoxoxoxoxoxoxoxo' },
      },
      fx: { delay: true, pump: false },
    }),
    chiptune: S({
      vol: { melody: 1.35, drums: 0.6, bass: 0.8 },
      name: 'Video game', bpm: [112, 140, 168], kit: 'chip', human: 0,
      inst: { melody: 'square', chords: 'chiparp', pad: null, bass: 'triangle', arp: 'square', counter: 'square' },
      comp: { r: 'ssssssssssssssss', kind: 'arp' }, bass: 'R-8-R-8-R-8-5-a-',
      progs: { major: ['I V vi IV', 'I IV V I', 'IV V iii vi'], minor: ['i VI VII i', 'i VII VI V'] },
      drums: {
        light: { k: 'X.......X.......', s: '....x.......x...', h: 'x.x.x.x.x.x.x.x.' },
        full: { k: 'X..x..x.X..x..x.', s: '....X.......X.xx', h: 'x.x.x.x.x.x.x.x.' },
      },
    }),
    ambient: S({
      vol: { melody: 1.3, chords: 0.8, pad: 0.8 },
      name: 'Ambient', bpm: [54, 68, 84], sevenths: true, human: 1.5,
      inst: { melody: 'piano', chords: 'pad', pad: 'choir', bass: 'sub', arp: 'bell', counter: 'flute' },
      comp: { r: 'x...............', kind: 'block' }, bass: 'R---------------', arp: { rate: 1, oct: 2, sparse: true },
      progs: { major: ['I IV vi IV', 'I iii IV I', 'IV I V vi'], minor: ['i VI III VII', 'i iv i VI'] },
      drums: null, fx: { space: true, delay: true },
    }),
    cinematic: S({
      vol: { melody: 1.4, drums: 0.4, chords: 0.75 },
      name: 'Cinematic', bpm: [76, 92, 116], kit: 'epic',
      inst: { melody: 'strings', chords: 'staccato', pad: 'brass', bass: 'cello', arp: null, counter: 'choir' },
      comp: { r: 'x.sss.ssx.sss.ss', kind: 'ostinato' }, bass: 'R-------R-------',
      progs: { major: ['I V vi IV', 'vi IV I V', 'I iii vi IV'], minor: ['i VI III VII', 'i iv VI V', 'i VII VI V'] },
      drums: {
        light: { m: 'X.......x.......' },
        full: { m: 'X..x..x.X..x..xx', k: 'X.......X.......', s: '............o.oo' },
      },
      fx: { space: true },
    }),
    classical: S({
      vol: { melody: 1.4, bass: 0.7, chords: 0.95 },
      name: 'Classical', bpm: [66, 84, 116], human: 1.4,
      inst: { melody: 'violin', chords: 'piano', pad: 'strings', bass: 'cello', arp: 'harp', counter: 'flute' },
      comp: { r: 'x.x.x.x.x.x.x.x.', kind: 'alberti' }, bass: 'R-------5-------', arp: { rate: 0.5, oct: 2, sparse: true },
      progs: { major: ['I V vi iii', 'I IV V I', 'I vi ii V'], minor: ['i iv V i', 'i VI iio V', 'i VII III VI'] },
      drums: null, fx: { space: true },
    }),
    waltz: S({
      vol: { chords: 1.4 },
      name: 'Waltz', bpm: [96, 138, 184], beats: 3,
      inst: { melody: 'violin', chords: 'piano', pad: 'strings', bass: 'cello', arp: null, counter: 'flute' },
      comp: { r: '....s...s...', kind: 'block' }, bass: 'R---........',
      progs: { major: ['I V V I', 'I IV V I', 'I vi ii V'], minor: ['i V V i', 'i iv V i'] },
      drums: null, fx: { space: true },
    }),
    folk: S({
      vol: { drums: 1.2 },
      name: 'Folk', bpm: [84, 104, 132], kit: 'soft',
      inst: { melody: 'flute', chords: 'steelguitar', pad: 'strings', bass: 'upright', arp: null, counter: 'violin' },
      comp: { r: 'x.x.x.x.x.x.x.x.', kind: 'pick' }, bass: 'R-------5-------',
      progs: { major: ['I IV I V', 'I V vi IV', 'I vi IV V'], minor: ['i VII VI VII', 'i III VII i'] },
      drums: {
        light: { a: 'o.x.o.x.o.x.o.x.' },
        full: { a: 'o.x.o.x.o.x.o.x.', k: 'x.......x.......', t: '....x.......x...' },
      },
    }),
    country: S({
      vol: { melody: 1.15, drums: 0.85 },
      name: 'Country', bpm: [92, 116, 144], mood: 'major',
      inst: { melody: 'violin', chords: 'steelguitar', pad: null, bass: 'upright', arp: null, counter: 'steelguitar' },
      comp: { r: '....x.x.....x.x.', kind: 'strum' }, bass: 'R---....5---....',
      progs: { major: ['I IV V I', 'I I IV V', 'I V IV I'], minor: ['i VII VI VII', 'i iv V i'] },
      drums: {
        light: { k: 'x.......x.......', s: '..o.x.o...o.x.o.' },
        full: { k: 'X.......X.......', s: 'ooxoXoxoooxoXoxo' },
      },
    }),
    reggae: S({
      vol: { melody: 1.4, chords: 1.7, bass: 0.9, drums: 0.8 },
      name: 'Reggae', bpm: [68, 78, 92], swing: 0.03, swingUnit: 0.25,
      inst: { melody: 'trumpet', chords: 'organ', pad: null, bass: 'bass', arp: null, counter: 'brass' },
      comp: { r: '..s...s...s...s.', kind: 'block' }, bass: 'R-..R-3-5-..3-R-',
      progs: { major: ['I IV I V', 'I V vi IV', 'I ii I ii'], minor: ['i iv i iv', 'i VII i VII', 'i VI VII i'] },
      drums: {
        light: { k: '........X.......', t: '........x.......', h: 'o.x.o.x.o.x.o.x.' },
        full: { k: 'x.......X.......', s: '........X......o', h: 'o.xoo.x.o.xoo.x.' },
      },
      fx: { delay: true },
    }),
    funk: S({
      vol: { melody: 1.15, drums: 0.8 },
      name: 'Funk', bpm: [92, 106, 122], sevenths: true,
      inst: { melody: 'sax', chords: 'cleanguitar', pad: null, bass: 'bass', arp: null, counter: 'brass' },
      comp: { r: 's..s..ss..s..s..', kind: 'strum' }, bass: 'R..R..8.R..5.78.',
      progs: { major: ['I IV I IV', 'ii V ii V', 'I bVII IV I'], minor: ['i iv i iv', 'i VII i VII', 'i III iv v'] },
      drums: {
        light: { k: 'X..x....x.x.....', s: '....X.......X...', h: 'x.x.x.x.x.x.x.x.' },
        full: { k: 'X.x...x..xx..x..', s: '....X..o.o..X..o', h: 'xoxoxoxoxoxoxox.', o: '..............x.' },
      },
    }),
    disco: S({
      vol: { melody: 1.35, drums: 0.8, bass: 0.75, chords: 0.85 },
      name: 'Disco', bpm: [106, 118, 128], sevenths: true,
      inst: { melody: 'strings', chords: 'cleanguitar', pad: 'strings', bass: 'bass', arp: null, counter: 'brass' },
      comp: { r: 's.ss..s.s.ss..s.', kind: 'strum' }, bass: 'R.8.R.8.R.8.R.8.',
      progs: { major: ['ii V I vi', 'I vi ii V', 'IV iii ii V'], minor: ['i VII VI V', 'i iv VII III'] },
      drums: {
        light: { k: 'X...X...X...X...', h: '..x...x...x...x.' },
        full: { k: 'X...X...X...X...', s: '....X.......X...', o: '..X...X...X...X.', h: 'x.oxx.oxx.oxx.ox' },
      },
    }),
    blues: S({
      vol: { chords: 1.7 },
      name: 'Blues', bpm: [76, 100, 128], swing: 0.16, sevenths: true, harmony: 'blues',
      inst: { melody: 'leadguitar', chords: 'organ', pad: null, bass: 'bass', arp: null, counter: 'brass' },
      comp: { r: 'x.....s...s.....', kind: 'block' }, bass: 'R-R-3-3-5-5-6-5-',
      progs: { major: ['I IV I I', 'IV IV I I', 'V IV I V'], minor: ['I IV I I', 'IV IV I I', 'V IV I V'] },
      drums: {
        light: { r: 'x...x.o.x...x.o.', k: 'X.......x.......', s: '....x.......x...' },
        full: { r: 'x.o.x.o.x.o.x.o.', k: 'X.....x.X.......', s: '....X.......X.o.' },
      },
    }),
  };

  /* ---------- What makes each style itself ----------
     feel   how the style plays your melody, in order: [what, how much]
     form   sections: name | bars (T = theme, 2T..) | what the tune does | parts | intensity | options
            parts: c chords, p backdrop, b bass, d drums, a arpeggio, n middle voice, s second lead
            the middle voice (made from the theme, around middle C) always moves under the tune;
            inner / under / share: the melody rests and the middle voice has the theme in pieces / whole / first half
     bridge chords for the contrasting section
     room   [echo length in seconds, amount]; tone: [low, high] in dB        */
  const CHARACTER = {
    pop: {
      answer: 'pluck', feel: [['plain']], room: [1.6, 0.9], tone: [0, 1], ext: [14], guide: 0.4,
      form: ['Intro|4|inner|c a|1', 'Verse|T|theme|c b d|2', 'Pre-chorus|4|contrast|p b d|2|build', 'Chorus|T|duet|c p b d a n s|4', 'Middle eight|8|inner|p c b|2', 'Last chorus|T|duet|c p b d a n s|4|up', 'Ending|4|tail|c p b|1'],
      bridge: { major: 'IV V iii vi ii IV V V', minor: 'VI VII III i iv VI V V' },
    },
    rock: {
      answer: 'organ', feel: [['drive', 0.7], ['grace', 0.3]], room: [1.1, 0.7], tone: [1, 1], guide: 0.45,
      form: ['Riff|4|riff|c b d|3', 'Verse|T|theme|b d s|2', 'Riff again|2|riff|c b d|4', 'Chorus|T|duet|c b d p|4', 'Solo|8|solo|c b d p|4', 'Breakdown|4|inner|c b d|2|build', 'Last chorus|T|duet|c b d p n|4|opt', 'Big finish|2|hit|c p b d|4'],
      bridge: { major: 'bVII IV I I bVII IV V V', minor: 'VI VII i i VI VII V V' },
    },
    metal: {
      answer: 'choir', dark: true, feel: [['gallop', 0.9]], room: [1, 0.5], tone: [2, 2], guide: 0.5,
      form: ['Riff|4|riff|c b d|4', 'Assault|T|theme|c b d|4', 'Half-time crush|8|inner|c p b d|3|half', 'Riff again|4|riff|c b d|4', 'Shred solo|8|solo|c b d|4', 'Final assault|T|duet|c p b d n|4|opt', 'Last blow|2|hit|c b d p|4'],
      bridge: { major: 'vi bVII I bVII vi IV V V', minor: 'i bII i bII VI VII bII V' },
    },
    jazz: {
      answer: 'piano', feel: [['push', 0.75], ['approach', 0.6]], room: [1.2, 0.8], tone: [0, -1], ext: [14], guide: 0.5,
      form: ['Bass and drums|4|rest|b d|2', 'Head|T|theme|c b d|2', 'Solo|8|solo|c b d|3', 'Piano solo|8|answersolo|b d|2|opt', 'Trading fours|8|trade|c b d|3', 'Head out|T|theme|c b d n|3', 'Tag|4|tail|c b|2'],
      bridge: { major: 'III7 III7 VI7 VI7 II7 II7 V V', minor: 'iv VII III VI iio V i V' },
      progs: { major: ['I VI7 ii V', 'ii V I vi', 'iii VI7 ii V'], minor: ['i VI iio V', 'iio V i i', 'iv VII III VI'] },
    },
    bossa: {
      answer: 'nylon', feel: [['push', 0.55], ['legato']], room: [1.5, 0.9], tone: [-1, -1], ext: [14], guide: 0.5,
      form: ['Guitar alone|4|rest|c|2', 'A section|T|theme|c b d|2', 'B section|8|share|c b d p|2', 'Guitar solo|8|answersolo|c b d|2|opt', 'A section returns|T|theme|c b d p s|3', 'Fade away|4|tail|c b|1'],
      bridge: { major: 'IV iv iii VI7 II7 II7 ii V', minor: 'iv iv i i iio V i V' },
      progs: { major: ['I II7 ii V', 'I iv I V', 'I vi ii V'], minor: ['i iio V i', 'i iv iio V', 'i VI iio V'] },
    },
    latin: {
      answer: 'brass', feel: [['groove', 'x..x..x...x.x...', 0.75], ['short', 0.7]], room: [1.1, 0.7], tone: [1, 2], guide: 0.7,
      form: ['Montuno|4|inner|c d|3', 'Verse|T|theme|c b d|2', 'Call and answer|8|call|c b d|3', 'Mambo|4|riff|c b d|4', 'Piano solo|8|answersolo|c b d|3|opt', 'Everybody|T|duet|c b d s|4', 'Hit|2|hit|c b d|4'],
      bridge: { major: 'I IV V IV I IV V V', minor: 'i iv V iv i iv V V' },
    },
    lofi: {
      answer: 'vibes', feel: [['thin', 0.15], ['late', 0.04]], room: [1.3, 0.8], tone: [2, -5], ext: [14], guide: 0.8,
      form: ['Needle drop|4|rest|c|2', 'Loop|8|loop|c b d|2', 'Fuller loop|8|share|c b d p|3', 'Drums out|4|inner|c p|1', 'Whole tune|T|theme|c b d n|3', 'Loop fades|4|tail|c p|1'],
      bridge: { major: 'IV iv iii VI7 ii V I I', minor: 'iv VII III VI iio V i i' },
      progs: { major: ['IV iv iii VI7', 'ii V iii vi', 'IV III7 vi I'], minor: ['iv v i i', 'VI v i III', 'iv VII III VI'] },
    },
    soul: {
      answer: 'brass', feel: [['turn', 0.75], ['late', 0.03]], room: [1.6, 1], tone: [1, 0], ext: [14], guide: 0.5,
      form: ['Keys|4|rest|c|2', 'Verse|T|theme|c b d|2', 'Call and answer|8|call|c b d p|3', 'Breakdown|4|inner|p b|1', 'Full band|T|duet|c p b d s|4|up', 'Slow down|4|tail|c p b|1'],
      bridge: { major: 'IV iii ii I IV iii ii V', minor: 'iv v VI v iv VII V V' },
      progs: { major: ['I iii IV V', 'IV iii ii I', 'I III7 vi IV'], minor: ['i iv v i', 'VI v iv i', 'i VII VI V'] },
    },
    trap: {
      answer: 'pluck', dark: true, feel: [['groove', 'x.....x...x.....', 0.3], ['echo', 12]], room: [2, 0.9], tone: [4, 0], guide: 0.8,
      form: ['Alone|4|loop|c|1', 'Drop|8|share|c b d|4', 'Verse|T|theme|b d|3', 'No drums|4|inner|p c|1', 'Hook|T|theme|c p b d s|4', 'Out|4|tail|c b|1'],
      bridge: { major: 'vi vi IV IV ii ii III7 III7', minor: 'i i bII bII VI VI V V' },
      progs: { major: ['vi IV vi III7', 'vi vi IV V'], minor: ['i bII i V', 'i i VI V', 'i VI bII V'] },
    },
    house: {
      answer: 'housepiano', feel: [['groove', 'x..x..x...x..x..', 0.95], ['short', 0.5]], room: [1.4, 0.8], tone: [2, 1], ext: [14], guide: 0.8,
      form: ['Kick and hats|4|rest|d|2', 'Bass in|4|rest|b d|3', 'Groove|T|theme|c b d|3', 'Piano break|8|inner|c p|1', 'Rise|4|tease|c p d|2|build', 'Peak|T|theme|c p b d s a|4', 'Kick out|4|tail|c b|1'],
      bridge: { major: 'ii iii IV V ii iii IV V', minor: 'iv v VI v iv v VI VII' },
      progs: { major: ['ii iii vi vi', 'IV V iii vi'], minor: ['iv v i i', 'i v iv v'] },
    },
    edm: {
      answer: 'pluck', feel: [['groove', 'x..x..x.x..x..x.', 0.95], ['refill']], room: [1.8, 0.9], tone: [2, 3], guide: 0.8,
      form: ['Arpeggio|4|rest|a|1', 'Quiet theme|T|legato|p a|1', 'Build|4|tease|c p d a|2|build', 'Drop|T|theme|c p b d a|4', 'Air|8|inner|p b|1', 'Build again|4|tease|c p d|2|build opt', 'Biggest drop|T|duet|c p b d a n|4|opt up', 'Out|4|tail|c p|1'],
      bridge: { major: 'IV V vi vi IV V I I', minor: 'VI VII i i VI VII III III' },
      progs: { major: ['vi IV I V', 'IV V vi iii'], minor: ['i VI III VII', 'VI VII i v'] },
    },
    synthwave: {
      answer: 'bell', dark: true, feel: [['legato'], ['octave', 0.35]], room: [2.4, 1.1], tone: [1, 1], guide: 0.8,
      form: ['Ignition|4|rest|b a|2', 'Night drive|T|theme|b d a p|2', 'Neon|8|contrast|c b d a n|3', 'Coast|8|inner|c p b|1', 'Full speed|T|duet|c p b d a s|4', 'Tail lights|4|tail|c p b|1'],
      bridge: { major: 'IV IV I I V V vi vi', minor: 'VI VI III III VII VII i i' },
      progs: { major: ['vi V IV V', 'I V vi IV'], minor: ['i i VI VII', 'i VII VI VI', 'VI VII i i'] },
    },
    chiptune: {
      answer: 'square', feel: [['echo', 0], ['arpnotes', 0.8]], room: [0.4, 0.12], tone: [0, 2], guide: 0.4,
      form: ['Press start|2|riff|c b|3', 'Level one|T|theme|c b d|3', 'Bonus round|8|inner|c b d|4', 'Boss fight|T|minor|c b d|4', 'Level clear|T|duet|c b d|4|opt up', 'Score|2|hit|c b d|3'],
      bridge: { major: 'IV V iii vi IV V I I', minor: 'VI VII i i VI VII V V' },
    },
    ambient: {
      answer: 'bell', feel: [['legato']], room: [5, 1.8], tone: [1, -3], ext: [14], guide: 0.6,
      form: ['Fade in|4|rest|p|1|drone', 'Drifting|2T|slow|c p b|1', 'Light|8|inner|c p a|1', 'Drifting back|T|slow|c p b a n|1|opt', 'Fade out|4|tail|c p|1'],
      bridge: { major: 'I I IV IV vi vi IV IV', minor: 'i i VI VI III III VI VI' },
      progs: { major: ['I I IV IV', 'I iii IV IV'], minor: ['i i VI VI', 'i VI i VII'] },
    },
    cinematic: {
      answer: 'brass', dark: true, feel: [['legato']], room: [3.6, 1.4], tone: [2, 0], guide: 0.7,
      form: ['Alone|4|hook||1', 'Shadows|T|legato|p b|1', 'March|8|inner|c b d|2', 'Rising|4|tease|c p b d|3|build', 'Battle|T|theme|c p b d s|4', 'Triumph|T|duet|c p b d n|4|up opt', 'After|4|slowtail|p b|1'],
      bridge: { major: 'vi vi IV IV I I V V', minor: 'i i VI VI iv iv V V' },
      progs: { major: ['vi IV I V', 'I bVII IV I'], minor: ['i VI iv V', 'i III VI VII', 'i bII VI V'] },
    },
    classical: {
      answer: 'flute', feel: [['trill', 0.45]], room: [2.4, 1.2], tone: [0, 0], guide: 0.35,
      form: ['Theme|T|theme|c b|2', 'Variation one|T|vary|b p|2', 'Variation for the cello|T|under|c p|2', 'Variation in the other mode|T|minor|c b p|1|opt', 'Variation for two|8|call|c b|2', 'Finale|T|vary|c p b n s|4', 'Close|4|tail|c p b|1'],
      bridge: { major: 'V I V I IV I V V', minor: 'V i V i iv i V V' },
      progs: { major: ['I IV V I', 'I V I V', 'I vi ii V'], minor: ['i iv V i', 'i V i V', 'i iv iio V'] },
    },
    waltz: {
      answer: 'accordion', feel: [['lilt', 0.6], ['trill', 0.25]], room: [2, 1], tone: [0, 0], guide: 0.4,
      form: ['Take your partner|4|rest|c b|2', 'First waltz|T|theme|c b|2', 'Second waltz|8|share|c b p|3', 'Piano turn|8|answersolo|c b|2|opt', 'Grand waltz|T|duet|c b p n|4|up', 'Bow|4|tail|c b p|1'],
      bridge: { major: 'V V I I V V I V', minor: 'V V i i iv i V V' },
    },
    folk: {
      answer: 'accordion', feel: [['grace', 0.6]], room: [1.4, 0.9], tone: [-1, 1], guide: 0.4,
      form: ['Drone|2|rest|p|1|drone', 'Tune, alone|T|theme|p|1|drone', 'Tune, with guitar|T|theme|c b|2|opt', 'Band alone|8|inner|c b d|3', 'Everyone joins|T|duet|c b d p n|4', 'Last line|4|tail|c|1'],
      bridge: { major: 'I bVII I IV I bVII IV V', minor: 'i VII i VII III VII iv VII' },
      progs: { major: ['I I bVII I', 'I IV I V', 'I bVII IV I'], minor: ['i VII i VII', 'i III VII i'] },
    },
    country: {
      answer: 'banjo', feel: [['grace', 0.45], ['double', 0.7]], room: [0.9, 0.6], tone: [0, 2], guide: 0.55,
      form: ['Banjo kick-off|4|answersolo|b|2', 'Verse|T|theme|c b d|2', 'Banjo break|8|answersolo|c b d|3', 'Chorus|T|duet|c b d s|4', 'Solo break|8|solo|c b d|4|opt', 'Shave and a haircut|2|hit|c b d|3'],
      bridge: { major: 'IV IV I I V V I I', minor: 'VII VII III III V V i i' },
      progs: { major: ['I I IV I', 'I IV I V', 'I I V V'], minor: ['i i VII i', 'i VII i V'] },
    },
    reggae: {
      answer: 'organ', feel: [['groove', '..x.x.x...x.x.x.', 0.6], ['late', 0.06]], room: [1.8, 1], tone: [4, -1], guide: 0.9,
      form: ['Drum pickup|2|rest|d|3', 'Riddim|T|theme|c b d|3', 'Call and answer|8|call|c b d|3', 'Dub|8|inner|b d|3', 'Riddim returns|T|theme|c b d s n|3', 'Echo out|4|tail|c b|1'],
      bridge: { major: 'IV V IV V IV V I I', minor: 'iv v iv v VI VII i i' },
      progs: { major: ['I IV I IV', 'I ii I ii', 'I V IV IV'], minor: ['i iv i iv', 'i VII i VII'] },
    },
    funk: {
      answer: 'clav', feel: [['groove', 'x..x..xx..x..x..', 0.9], ['short', 0.45]], room: [0.7, 0.45], tone: [1, 2], ext: [14], guide: 1,
      form: ['Bass alone|2|rest|b|3', 'Groove|4|inner|c b d|3', 'On the one|T|theme|c b d|3', 'Vamp|8|vamp|c b d|4', 'Drum break|2|rest|d|4', 'Horns up|T|duet|c b d s|4', 'Stop|2|hit|c b d|4'],
      bridge: { major: 'IV IV I I IV IV V V', minor: 'iv iv i i iv iv V V' },
      progs: { major: ['I I I IV', 'I IV I IV'], minor: ['i i i iv', 'i iv i iv'] },
    },
    disco: {
      answer: 'violin', feel: [['octave', 0.8], ['drive', 0.35]], room: [1.6, 0.9], tone: [2, 3], ext: [14], guide: 0.6,
      form: ['Four on the floor|4|rest|b d|3', 'First dance|T|theme|c b d p|3', 'Dance break|8|inner|c b d|4', 'Lift|8|contrast|c p b d s|3', 'Floor filler|T|duet|c p b d n s|4|up', 'Lights up|2|hit|c p b d|4'],
      bridge: { major: 'IV iii ii V IV iii ii V', minor: 'iv VII III VI iio V i V' },
      progs: { major: ['ii V iii vi', 'I vi ii V'], minor: ['i iv VII III', 'i VI iv V'] },
    },
    blues: {
      answer: 'organ', feel: [['bend', 0.7], ['late', 0.03]], room: [1.1, 0.7], tone: [1, -1],
      form: ['Turnaround|4|turnaround|c b d|2', 'First chorus|12|aab|c b d|2', 'Second chorus|12|aab|c b d s|3|opt', 'Solo|12|bluessolo|c b d|4', 'Last chorus|12|aab|c b d s n|4', 'Last lick|2|hit|c b d|3'],
      bridge: { major: 'IV IV I I IV IV V V', minor: 'IV IV I I IV IV V V' },
    },
  };
  for (const [id, extra] of Object.entries(CHARACTER)) {
    const s = STYLES[id];
    s.inst = { ...s.inst, answer: extra.answer };
    s.bridge = { major: extra.bridge.major.split(' '), minor: extra.bridge.minor.split(' ') };
    s.form = extra.form.map((line) => {
      const [name, bars, tune, parts, level, opts] = line.split('|');
      return { name, bars, tune, parts: parts.split(' '), level: +level, opts: (opts || '').split(' ') };
    });
    for (const k of ['feel', 'room', 'tone', 'ext', 'guide', 'dark', 'progs']) if (extra[k] !== undefined) s[k] = extra[k];
  }

  /* ---------- Who plays in each style ----------
     Every song has ONE featured instrument, which plays your melody, and ONE percussion instrument.
     Behind them is the style's small regular band, always the same players.
     star    the instruments a song may feature; each new song or arrangement moves on to the next
     band    who plays: chords, pad (backdrop), bass, arp, counter (middle voice), answer (second lead)
     perc    one of these joins the drums, [quiet parts, full parts]:
             j tambourine, v claves, w wood block, u guiro, i/l high and low bongo, e timbale, q triangle,
             n finger snap, d big drum, g conga, b cowbell                                          */
  // How the middle voice moves: long notes, early and springy (push), or step by step (walk).
  const MANNER = { jazz: 'push', bossa: 'push', latin: 'push', lofi: 'push', soul: 'push', funk: 'push', reggae: 'push', house: 'push', classical: 'walk', waltz: 'walk', country: 'walk', blues: 'walk', chiptune: 'walk' };

  const CAST = {
    pop: { star: 'piano marimba whistling kalimba ukulele epiano glockenspiel melodica twelvestring musicbox panflute strings',
      band: { arp: 'steelguitar', answer: 'steelguitar' },
      perc: { j: ['....x.......x...', 'o.x.o.x.o.x.o.x.'], n: ['....x.......x...', '....x.......x...'], q: ['x.......x.......', 'x.o.x.o.x.o.x.o.'] } },
    rock: { vol: { counter: 1.9 }, star: 'leadguitar rockorgan twang harmonica sax twelvestring honkytonk violin',
      band: { counter: 'organ' },
      perc: { j: ['....x.......x...', '..x...x...x...x.'], b: ['x...x...x...x...', 'x...x...x...x...'] } },
    metal: { vol: { counter: 2.3 }, star: 'leadguitar churchorgan violin shamisen choir erhu bouzouki',
      band: { counter: 'choir', answer: 'choir' },
      perc: { d: ['X.......x.......', 'X.....x.X.....xx'] } },
    jazz: { star: 'sax clarinet mutedtrumpet vibes flugelhorn trombone jazzguitar sopranosax trumpet baritonesax piano',
      band: { counter: 'piano', answer: 'piano' },
      perc: { n: ['....x.......x...', '....x.......x...'], q: ['x.......x.......', 'x...x...x...x...'] } },
    bossa: { star: 'flute flugelhorn whistling jazzguitar clarinet melodica vibes sopranosax nylon marimba',
      band: { counter: 'nylon', answer: 'nylon' },
      perc: { q: ['x...o...x...o...', 'x.o.x.o.x.o.x.o.'], j: ['....o.......o...', 'o...x...o...x...'], w: ['x.....x...x.....', 'x..x..x...x..x..'] } },
    latin: { vol: { drums: 0.8 }, star: 'trumpet steeldrum marimba flute trombone nylon sax accordion piccolo',
      band: { counter: 'piano', answer: 'piano' },
      perc: { v: ['x..x..x...x.x...', 'x..x..x...x.x...'], u: ['x...x.x.x...x.x.', 'x...x.x.x...x.x.'], i: ['..x...x...x.x...', '..x...x...x.x...'], l: ['x...x...x.....xx', 'x...x...x.....xx'], e: ['x.x.x...x.x.x...', 'x.x.xx.x.xx.x.xx'] } },
    lofi: { vol: { perc: 1.4 }, star: 'piano kalimba koto mutedtrumpet feltpiano jazzguitar tapeflute vibes musicbox shakuhachi ukulele',
      band: { counter: 'epiano', answer: 'epiano' },
      perc: { n: ['....x.......x...', '....x.......x...'], a: ['o.x.o.x.o.x.o.x.', 'o.x.o.x.o.x.o.x.'], w: ['......x.........', '...x......x.....'] } },
    soul: { star: 'sax rockorgan solovoice mutedtrumpet epiano jazzguitar trombone flugelhorn',
      band: { counter: 'organ', answer: 'epiano' },
      perc: { n: ['....x.......x...', '....x.......x...'], j: ['....x.......x...', 'o.x.o.xoo.x.o.xo'] } },
    trap: { vol: { perc: 1.5 }, star: 'bell sitar kalimba koto panflute whistlesynth harpsichord erhu musicbox oud harp',
      band: { counter: 'pluck', answer: 'pluck' },
      perc: { n: ['........x.......', '........x.......'], w: ['...x......x.....', '...x......x..x..'] } },
    house: { star: 'pluck marimba solovoice vibes housepiano handpan mutedtrumpet steeldrum organ flute',
      band: { counter: 'housepiano', answer: 'housepiano' },
      perc: { g: ['..x..x....x..x..', '..x..x....x..x..'], i: ['......x.......x.', '......x......xx.'], l: ['..x.......x.....', '..x..x....x.....'], j: ['..x...x...x...x.', '..x...x...x...x.'] } },
    edm: { star: 'supersaw buzzlead synthbrass panflute lead bagpipe pluck',
      band: { counter: 'pluck', pad: 'pad', answer: 'pluck' },
      perc: { w: ['..x..x....x..x..', '..x..x....x..x..'], d: ['x...............', 'x.......x.....x.'], b: ['..x...x...x...x.', '..x..x....x..x..'] } },
    synthwave: { star: 'lead synthbrass buzzlead sax theremin supersaw twang glasspad',
      band: { counter: 'pluck', pad: 'pad', answer: 'pluck' },
      perc: { j: ['..o...o...o...o.', '..x...x...x...x.'], b: ['......o.......o.', '......x.......x.'] } },
    chiptune: { star: 'square xylophone triangle toypiano pluck steeldrum musicbox whistlesynth',
      band: {},
      perc: { w: ['x.....x...x.....', 'x..x..x...x.x...'], b: ['x...x...x...x...', 'x...x...x...x...'] } },
    ambient: { vol: { perc: 1.8 }, star: 'piano handpan shakuhachi glasspad duduk harp feltpiano sitar kalimba theremin tapeflute celesta choir',
      band: { counter: 'epiano', arp: 'epiano', answer: 'epiano' },
      perc: { q: ['o...............', 'o...............'] } },
    cinematic: { star: 'strings horn duduk solovoice tubularbells cello oboe erhu englishhorn violin tinwhistle choir',
      band: { counter: 'cello', answer: 'brass' },
      perc: { d: ['X.......x...x...', 'X..x..x.X..xx.xx'], q: ['x.......x.......', 'x...x...x...x...'] } },
    classical: { vol: { perc: 1.5 }, star: 'violin oboe harpsichord clarinet celesta bassoon viola flute lute piano pizzicato horn piccolo cello harp englishhorn',
      band: { arp: 'piano', counter: 'cello', answer: 'piano' },
      perc: { q: ['o...............', 'o.......o.......'] } },
    waltz: { star: 'violin accordion clarinet glockenspiel harmonium tuba flute musicbox dulcimer',
      band: { counter: 'cello', answer: 'piano' },
      perc: { q: ['....o...o...', '....x...x...'], j: ['o...........', 'x...........'] } },
    folk: { vol: { counter: 1.2 }, star: 'flute mandolin tinwhistle bagpipe dulcimer violin bouzouki lute harmonica recorder accordion',
      band: { counter: 'strings', answer: 'steelguitar' },
      perc: { d: ['o.....o.o.......', 'x..o..x.x..o..o.'], j: ['....x.......x...', '....x.......x...'], w: ['o...o...o...o...', 'o.oxo.oxo.oxo.ox'] } },
    country: { star: 'violin harmonica mandolin twang whistling steelguitar banjo dulcimer',
      band: { counter: 'steelguitar', answer: 'banjo' },
      perc: { w: ['x.......x.......', 'x...o...x...o...'], j: ['....x.......x...', '....x.......x...'] } },
    reggae: { star: 'trumpet melodica trombone steeldrum sax organ harmonica',
      band: { counter: 'organ', answer: 'organ' },
      perc: { l: ['x.....x.x.......', 'x.....x.x.......'], i: ['..x.x.....x.x...', '..x.x.....x.x.x.'], j: ['....o.......o...', '....x.......x...'], w: ['......x.......x.', '...x..x....x..x.'] } },
    funk: { vol: { counter: 1.35, melody: 1.4, drums: 0.7, bass: 0.88 }, star: 'sax clav trombone rockorgan baritonesax mutedtrumpet whistlesynth brass',
      band: { answer: 'brass' },
      perc: { b: ['x...x...x...x...', 'x...x...x...x...'], g: ['..x..x....x..x..', '..x..xx...x..xxx'], j: ['o.x.o.x.o.x.o.x.', 'o.x.o.x.o.x.o.x.'] } },
    disco: { vol: { counter: 1.3, drums: 0.68, bass: 0.7, chords: 0.8 }, star: 'strings flute brass glockenspiel trumpet synthbrass violin epiano',
      band: { counter: 'strings', answer: 'strings' },
      perc: { j: ['..x...x...x...x.', 'oxoxoxoxoxoxoxox'], g: ['..x..x....x..x..', '..x..xx...x..xx.'], b: ['x...x...x...x...', 'x...x...x...x...'] } },
    blues: { vol: { perc: 1.6 }, star: 'leadguitar harmonica honkytonk sax rockorgan trombone jazzguitar baritonesax',
      band: { counter: 'organ', answer: 'organ' },
      perc: { n: ['....x.......x...', '....x.......x...'], j: ['....x.......x...', '....x.......x...'] } },
  };
  for (const [id, c] of Object.entries(CAST)) {
    const s = STYLES[id];
    s.stars = c.star.split(' ');
    s.middle = MANNER[id] || 'long';
    s.inst = { ...s.inst, ...c.band };
    s.vol = { ...s.vol, ...c.vol };
    // The two bongos are one instrument.
    s.perc = Object.keys(c.perc).filter((k) => k !== 'l' || !c.perc.i).map((k) => {
      const keys = k === 'i' && c.perc.l ? ['i', 'l'] : [k];
      return { light: Object.fromEntries(keys.map((x) => [x, c.perc[x][0]])), full: Object.fromEntries(keys.map((x) => [x, c.perc[x][1]])) };
    });
  }

  // Word -> style. Longest phrase wins. English plus common German words.
  const WORDS = {
    pop: 'pop|ballad|ballade|chart|radio|singer songwriter|k-pop|kpop',
    rock: 'rock|punk|grunge|indie|alternative|hard rock|surf',
    metal: 'metal|heavy|thrash|djent',
    jazz: 'jazz|swing|bebop|big band|jazzy',
    bossa: 'bossa|bossa nova|samba|lounge|elevator',
    latin: 'latin|salsa|cuban|mambo|cha cha|tango|cumbia|reggaeton|mariachi|lateinamerikanisch',
    lofi: 'lofi|lo-fi|lo fi|chillhop|study beats|study music|chill',
    soul: 'soul|r&b|rnb|r and b|neo soul|motown|gospel',
    trap: 'trap|hip hop|hip-hop|hiphop|rap|drill|boom bap',
    house: 'house|deep house|garage',
    edm: 'edm|dance|techno|trance|rave|electronic|electro|elektronisch|club|dubstep|drum and bass|dnb|eurodance',
    synthwave: 'synthwave|retrowave|80s|eighties|80er|new wave|outrun|synthpop|synth pop',
    chiptune: 'chiptune|chip tune|8-bit|8 bit|8bit|video game|videogame|game|arcade|nintendo|videospiel',
    ambient: 'ambient|meditation|meditative|sleep|spa|drone|atmospheric|new age|entspannung|schlaf',
    cinematic: 'cinematic|film|movie|epic|soundtrack|trailer|score|filmmusik|episch|hollywood|fantasy|adventure',
    classical: 'classical|classic|orchestra|orchestral|symphony|baroque|chamber|mozart|bach|romantic|klassik|klassisch|orchester|neoclassical|lullaby|wiegenlied',
    waltz: 'waltz|walzer|vals|viennese',
    folk: 'folk|acoustic|celtic|irish|medieval|campfire|volksmusik|akustisch|christmas|weihnachten|weihnachtlich|sea shanty',
    country: 'country|bluegrass|western|americana|nashville',
    reggae: 'reggae|ska|dub|jamaican',
    funk: 'funk|funky|groove|groovy',
    disco: 'disco|70s|seventies|nu disco',
    blues: 'blues|bluesy|shuffle|boogie',
  };

  const INSTRUMENTS = {
    piano: ['Piano', 'piano|klavier|grand piano', 'Keys'],
    epiano: ['Electric piano', 'electric piano|rhodes|e-piano|epiano|wurlitzer', 'Keys'],
    violin: ['Violin', 'violin|fiddle|geige|violine', 'Strings'],
    strings: ['String section', 'strings|string section|streicher', 'Strings'],
    cello: ['Cello', 'cello', 'Strings'],
    flute: ['Flute', 'flute|flöte|whistle|recorder', 'Wind and brass'],
    sax: ['Saxophone', 'sax|saxophone|saxofon|saxophon', 'Wind and brass'],
    trumpet: ['Trumpet', 'trumpet|trompete', 'Wind and brass'],
    brass: ['Brass section', 'brass|horns|bläser', 'Wind and brass'],
    nylon: ['Nylon guitar', 'nylon guitar|classical guitar|spanish guitar|ukulele', 'Guitars'],
    steelguitar: ['Acoustic guitar', 'acoustic guitar|guitar|gitarre', 'Guitars'],
    leadguitar: ['Electric guitar', 'electric guitar|e-gitarre|distorted guitar|guitar solo', 'Guitars'],
    organ: ['Organ', 'organ|orgel|hammond', 'Keys'],
    vibes: ['Vibraphone', 'vibraphone|vibes', 'Mallets and bells'],
    bell: ['Bells', 'bell|bells|music box|glockenspiel|glocken|celesta|spieluhr', 'Mallets and bells'],
    harp: ['Harp', 'harp|harfe', 'Strings'],
    banjo: ['Banjo', 'banjo', 'Plucked from around the world'],
    accordion: ['Accordion', 'accordion|akkordeon|bandoneon', 'Keys'],
    clav: ['Clavinet', 'clavinet|clav', 'Keys'],
    choir: ['Choir', 'choir|voices|chor|vocals', 'Voices and synths'],
    lead: ['Synth lead', 'synth|synthesizer|synth lead', 'Voices and synths'],
    supersaw: ['Big synth', 'supersaw|big synth', 'Voices and synths'],
    pluck: ['Synth pluck', 'pluck', 'Voices and synths'],
    square: ['Game console', 'square wave|gameboy|game boy', 'Voices and synths'],
    housepiano: ['Bright piano', 'bright piano', 'Keys'],
    triangle: ['Soft game sound', 'triangle wave', 'Voices and synths'],
    honkytonk: ['Honky-tonk piano', 'honky tonk|honky-tonk|saloon piano', 'Keys'],
    harpsichord: ['Harpsichord', 'harpsichord|cembalo', 'Keys'],
    churchorgan: ['Church organ', 'church organ|pipe organ|kirchenorgel', 'Keys'],
    pizzicato: ['Plucked strings', 'pizzicato|plucked strings', 'Strings'],
    dulcimer: ['Dulcimer', 'dulcimer|hackbrett', 'Plucked from around the world'],
    jazzguitar: ['Jazz guitar', 'jazz guitar|jazzgitarre', 'Guitars'],
    twang: ['Twangy guitar', 'twang|surf guitar', 'Guitars'],
    mandolin: ['Mandolin', 'mandolin|mandoline', 'Plucked from around the world'],
    clarinet: ['Clarinet', 'clarinet|klarinette', 'Wind and brass'],
    oboe: ['Oboe', 'oboe', 'Wind and brass'],
    horn: ['French horn', 'french horn|waldhorn', 'Wind and brass'],
    trombone: ['Trombone', 'trombone|posaune', 'Wind and brass'],
    mutedtrumpet: ['Muted trumpet', 'muted trumpet', 'Wind and brass'],
    panflute: ['Pan flute', 'pan flute|pan pipes|panflöte', 'Wind and brass'],
    harmonica: ['Harmonica', 'harmonica|mundharmonika', 'Wind and brass'],
    bagpipe: ['Bagpipes', 'bagpipes?|dudelsack', 'Wind and brass'],
    marimba: ['Marimba', 'marimba|xylophone|xylophon', 'Mallets and bells'],
    kalimba: ['Kalimba', 'kalimba|thumb piano', 'Mallets and bells'],
    steeldrum: ['Steel drum', 'steel drums?|steel pan', 'Mallets and bells'],
    glasspad: ['Glass synth', 'glass', 'Voices and synths'],
    synthbrass: ['Synth brass', 'synth brass', 'Voices and synths'],
    feltpiano: ['Soft felt piano', 'soft felt piano', 'Keys'],
    toypiano: ['Toy piano', 'toy piano', 'Keys'],
    celesta: ['Celesta', 'celesta', 'Keys'],
    melodica: ['Melodica', 'melodica', 'Keys'],
    harmonium: ['Harmonium', 'harmonium', 'Keys'],
    rockorgan: ['Rock organ', 'rock organ', 'Keys'],
    viola: ['Viola', 'viola', 'Strings'],
    erhu: ['Erhu', 'erhu', 'Strings'],
    ukulele: ['Ukulele', 'ukulele', 'Guitars'],
    twelvestring: ['12-string guitar', 'twelve-string guitar', 'Guitars'],
    sitar: ['Sitar', 'sitar', 'Plucked from around the world'],
    koto: ['Koto', 'koto', 'Plucked from around the world'],
    shamisen: ['Shamisen', 'shamisen', 'Plucked from around the world'],
    oud: ['Oud', 'oud', 'Plucked from around the world'],
    bouzouki: ['Bouzouki', 'bouzouki', 'Plucked from around the world'],
    lute: ['Lute', 'lute', 'Plucked from around the world'],
    xylophone: ['Xylophone', 'xylophone', 'Mallets and bells'],
    glockenspiel: ['Glockenspiel', 'glockenspiel', 'Mallets and bells'],
    musicbox: ['Music box', 'music box', 'Mallets and bells'],
    tubularbells: ['Tubular bells', 'tubular bells', 'Mallets and bells'],
    handpan: ['Handpan', 'handpan', 'Mallets and bells'],
    bassoon: ['Bassoon', 'bassoon', 'Wind and brass'],
    englishhorn: ['English horn', 'english horn', 'Wind and brass'],
    recorder: ['Recorder', 'recorder', 'Wind and brass'],
    tinwhistle: ['Tin whistle', 'tin whistle', 'Wind and brass'],
    piccolo: ['Piccolo', 'piccolo', 'Wind and brass'],
    shakuhachi: ['Shakuhachi', 'shakuhachi', 'Wind and brass'],
    duduk: ['Duduk', 'duduk', 'Wind and brass'],
    sopranosax: ['Soprano sax', 'soprano saxophone', 'Wind and brass'],
    baritonesax: ['Baritone sax', 'baritone saxophone', 'Wind and brass'],
    flugelhorn: ['Flugelhorn', 'flugelhorn', 'Wind and brass'],
    tuba: ['Tuba', 'tuba', 'Wind and brass'],
    solovoice: ['Solo voice', 'solo voice', 'Voices and synths'],
    whistling: ['Whistling', 'whistling', 'Voices and synths'],
    theremin: ['Theremin', 'theremin', 'Voices and synths'],
    tapeflute: ['Tape flute', 'tape flute', 'Voices and synths'],
    whistlesynth: ['Whistle synth', 'whistle synth', 'Voices and synths'],
    buzzlead: ['Buzzy synth', 'buzzy synth', 'Voices and synths'],
  };

  const PARTS = {
    drums: 'drums?|percussion|beats?|schlagzeug|trommeln',
    bass: 'bass',
    chords: 'chords?|akkorde',
    pad: 'pads?',
    arp: 'arps?|arpeggios?',
    counter: 'counter ?melody',
  };

  const MOODS = [
    { re: /\b(sad|melanchol\w*|dark|gloomy|moody|haunting|lonely|nostalgic|bittersweet|rainy|spooky|scary|traurig\w*|düster\w*|dunkel\w*)\b/, mode: 'minor', tempo: 0.94, label: 'leans minor' },
    { re: /\b(happy|joyful|cheerful|bright|sunny|uplifting|playful|fun|fröhlich\w*|glücklich\w*|heiter\w*)\b/, mode: 'major', tempo: 1.05, label: 'leans major' },
    { re: /\b(calm|relax\w*|soft|gentle|peaceful|quiet|dreamy|sleepy|ruhig\w*|sanft\w*|entspannt\w*|verträumt\w*)\b/, tempo: 0.92, energy: -1, label: 'gentle' },
    { re: /\b(energetic|powerful|intense|aggressive|driving|wild|loud|party|energisch\w*|kraftvoll\w*|laut\w*)\b/, tempo: 1.08, energy: 1, label: 'high energy' },
    { re: /\b(very slow|sehr langsam)\b/, tempo: 0.78, label: 'very slow' },
    { re: /\b(slow|slower|langsam\w*)\b/, not: /very slow|sehr langsam/, tempo: 0.86, label: 'slow' },
    { re: /\b(very fast|sehr schnell)\b/, tempo: 1.28, label: 'very fast' },
    { re: /\b(fast|faster|quick|upbeat|uptempo|schnell\w*)\b/, not: /very fast|sehr schnell/, tempo: 1.15, label: 'fast' },
  ];

  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // Word match that also works next to letters like ö and symbols like &.
  const finds = (text, word) => new RegExp('(^|[^a-z0-9äöüß])' + esc(word) + (word.length > 4 ? '(?:e[rsmn]?)?' : '') + '(?![a-z0-9äöüß])').exec(text);

  function bestMatch(text, table) {
    let best = null;
    for (const [id, words] of table) {
      for (const w of words.split('|')) {
        const m = finds(text, w);
        if (m && (!best || w.length > best.len || (w.length === best.len && m.index < best.at))) {
          best = { id, len: w.length, at: m.index, word: w };
        }
      }
    }
    return best;
  }

  const NOTE = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11, h: 11 };

  /** Read a free-text description. Never throws; unknown text falls back to pop. */
  function readRequest(input) {
    let text = ' ' + String(input || '').toLowerCase().replace(/\s+/g, ' ') + ' ';
    const without = [];
    text = text.replace(new RegExp('\\b(?:no|without|ohne|kein|keine)\\s+((?:' + Object.values(PARTS).join('|') + ')(?:\\s*(?:,|and|or|und|oder|&)\\s*(?:no\\s+)?(?:' + Object.values(PARTS).join('|') + '))*)\\b', 'g'), (_, list) => {
      for (const [id, re] of Object.entries(PARTS)) if (new RegExp('\\b(?:' + re + ')\\b').test(list)) without.push(id);
      return ' ';
    });

    const instHit = bestMatch(text, Object.entries(INSTRUMENTS).map(([k, v]) => [k, v[1]]));
    const styleHit = bestMatch(text, Object.entries(WORDS));
    const style = STYLES[styleHit ? styleHit.id : 'pop'];

    const spec = {
      styleId: styleHit ? styleHit.id : 'pop', recognised: !!styleHit, styleName: style.name,
      melodyInst: instHit ? instHit.id : null, without,
      mode: style.mood, tempoScale: 1, energy: 0, bpm: null, key: null, beats: null,
      length: /\b(short|kurz\w*)\b/.test(text) ? 'short' : /\b(long|extended|lang|lange\w*)\b/.test(text) ? 'long' : 'full',
      notes: [],
    };
    for (const m of MOODS) {
      if (!m.re.test(text) || (m.not && m.not.test(text))) continue;
      if (m.mode) spec.mode = m.mode;
      spec.tempoScale *= m.tempo || 1;
      spec.energy += m.energy || 0;
      spec.notes.push(m.label);
    }
    spec.tempoScale = Math.max(0.7, Math.min(1.4, spec.tempoScale));

    const bpm = /(\d{2,3})\s*(?:bpm|beats per minute)/.exec(text);
    if (bpm) spec.bpm = Math.max(40, Math.min(220, +bpm[1]));

    const key = /\bin ([a-h])(?:\s|-)?(sharp|flat|#|♯|♭|b(?=[\s-]))?(?:\s|-)?(major|minor|dur|moll)\b/.exec(text);
    if (key) {
      const acc = !key[2] ? 0 : /sharp|#|♯/.test(key[2]) ? 1 : -1;
      spec.key = { tonic: (NOTE[key[1]] + acc + 12) % 12, mode: /minor|moll/.test(key[3]) ? 'minor' : 'major' };
      spec.mode = spec.key.mode;
    }
    if (/\b3\/4\b|three[- ]four/.test(text)) spec.beats = 3;
    return spec;
  }

  const api = { STYLES, INSTRUMENTS, readRequest };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Styles = api;
})(typeof window !== 'undefined' ? window : globalThis);
