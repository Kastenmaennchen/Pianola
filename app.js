/* The page: keyboard input, recording, playback, the paper roll. */
(function () {
  const $ = (id) => document.getElementById(id);
  const { STYLES, INSTRUMENTS, readRequest } = window.Styles;
  const { compose, toMidi, keyName, TITLES } = window.Composer;
  const Sound = window.Sound;
  const COLOURS = { melody: '#c92f3c', harmony: '#dd7d78', answer: '#a8641a', counter: '#8a4a96', chords: '#2f6db0', pad: '#8fb3cf', arp: '#2c8f86', bass: '#b4731a', drums: '#4a5b54' };
  const NAMES = {
    ...Object.fromEntries(Object.entries(INSTRUMENTS).map(([id, [name]]) => [id, name])),
    powerguitar: 'Distorted guitar', cleanguitar: 'Clean guitar', housepiano: 'Bright piano', staccato: 'Short strings', chiparp: 'Game console',
    pad: 'Soft synth', bass: 'Bass guitar', upright: 'Double bass', synthbass: 'Synth bass', sub: 'Deep bass', triangle: 'Soft game sound', slapbass: 'Slap bass', acidbass: 'Acid bass',
  };
  // A design may replace how the song is drawn and react to the chosen style.
  const Look = window.Look || {};
  Object.assign(COLOURS, Look.colours);
  const clock = (beats, bpm) => { const s = Math.max(0, Math.floor((beats * 60) / bpm)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  const calmMotion = matchMedia('(prefers-reduced-motion: reduce)');

  const state = {
    mode: 'idle',            // idle | count | record
    style: 'pop', spec: readRequest('pop'), take: null, song: null, seed: 1,
    bpm: null, key: null, inst: null, // choices made by hand; null = automatic
    levels: {}, muted: new Set(),
  };

  /* ---------- Remember the last melody between visits ---------- */
  const save = () => { try { localStorage.setItem('pianola', JSON.stringify({ v: 2, style: state.style, take: state.take, seed: state.seed, bpm: state.bpm, key: state.key, inst: state.inst, click: $('click').checked, monitor: $('monitor').checked, port: chosen })); } catch { /* private window */ } };
  const load = () => { try { return JSON.parse(localStorage.getItem('pianola')) || {}; } catch { return {}; } };

  /* ---------- Audio ---------- */
  let ctx = null;
  function audio() {
    if (!ctx) ctx = new AudioContext({ latencyHint: 'interactive' });
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }
  addEventListener('pointerdown', audio, { capture: true });
  addEventListener('keydown', audio, { capture: true });

  const player = { desk: null, list: [], at: 0, start: 0, spb: 0.5, timer: 0, pos: 0, playing: false, token: 0 };
  const position = () => (player.playing ? Math.max(player.from, (ctx.currentTime - player.start) / player.spb) : player.pos);

  async function play(from = 0) {
    stop();
    const song = state.song;
    if (!song) return;
    audio();
    const token = ++player.token;
    $('play').disabled = true;
    if (player.ready !== song) { say('Preparing the instruments'); await Sound.prepare(ctx, song); player.ready = song; }
    await ctx.resume();
    if (token !== player.token || state.song !== song) return;
    say('');
    player.desk = Sound.desk(ctx, song, state.levels, state.muted);
    player.list = Sound.events(song);
    player.spb = 60 / song.bpm; player.from = from;
    player.start = ctx.currentTime + 0.12 - from * player.spb;
    player.playing = true; player.at = 0;
    player.desk.crackle(ctx.currentTime);
    // Pick up notes that are already sounding at this point.
    while (player.at < player.list.length && player.list[player.at].t < from - 1e-6) {
      const { track, n } = player.list[player.at++];
      const left = n.t + n.d - from;
      if (!n.drum && left > 0.2) player.desk.play(track, n, player.start + from * player.spb, left * player.spb);
    }
    player.timer = setInterval(pump, 40);
    pump(); refresh(); draw();
  }
  function pump() {
    // Browsers slow timers down in background tabs, so look further ahead there.
    const until = ctx.currentTime + (document.hidden ? 1.8 : 0.3);
    while (player.at < player.list.length) {
      const { track, n } = player.list[player.at];
      const t = player.start + n.t * player.spb;
      if (t > until) break;
      if (t > ctx.currentTime - 0.05) player.desk.play(track, n, Math.max(t, ctx.currentTime), n.d * player.spb);
      player.at++;
    }
    if (position() > state.song.length + 2) { stop(); player.pos = 0; refresh(); draw(); }
  }
  function stop() {
    player.token++;
    if (!player.playing) return;
    player.pos = position() >= state.song.length ? 0 : position();
    player.playing = false;
    clearInterval(player.timer);
    player.desk.close(); player.desk = null;
    lightSong([]);
    refresh(); draw();
  }

  /* ---------- Your own playing ---------- */
  const live = { desk: null, inst: null, held: new Map(), waiting: new Map(), pedal: false };
  const melodyInst = () => state.inst || (state.song && state.song.styleId === state.spec.styleId && state.song.inst.melody) || state.spec.melodyInst || STYLES[state.spec.styleId].inst.melody;

  function hear(p, v) {
    if (!$('monitor').checked || !ctx || ctx.state !== 'running') return;
    const inst = melodyInst();
    if (live.inst !== inst) {
      if (live.desk) live.desk.close(0.3);
      live.desk = Sound.desk(ctx, { bpm: 100, fx: {}, inst: { melody: inst }, kit: 'acoustic' });
      live.inst = inst;
    }
    hush(p, true);
    live.held.set(p, Sound.note(ctx, live.desk.inputs.melody, inst, ctx.currentTime, null, p, Math.max(0.2, v / 127)));
  }
  function hush(p, now) {
    const off = live.held.get(p);
    if (off) { live.held.delete(p); if (live.pedal && !now) { release(live.waiting, p); live.waiting.set(p, off); } else off(ctx.currentTime); }
    if (now) release(live.waiting, p);
  }
  const release = (map, p) => { const f = map.get(p); if (f) { f(ctx.currentTime); map.delete(p); } };
  function pedal(on) { live.pedal = on; if (!on) for (const p of [...live.waiting.keys()]) release(live.waiting, p); }

  const down = new Map(); // key -> note being recorded
  function noteOn(p, v, when = performance.now()) {
    hear(p, v);
    keyEl(p)?.classList.add('down');
    if (state.mode === 'record' || (state.mode === 'count' && when > rec.zero - 60000 / rec.bpm)) {
      if (!rec.click && !rec.notes.length) rec.zero = when;
      const n = { p, v, t: (when - rec.zero) / 1000, d: 0, on: when };
      rec.notes.push(n); down.set(p, n); rec.last = when;
      if (rec.notes.length === 1) { say(''); draw(); }
    }
  }
  function noteOff(p, when = performance.now()) {
    hush(p);
    keyEl(p)?.classList.remove('down');
    const n = down.get(p);
    if (n) { n.d = Math.max(0.03, (when - n.on) / 1000); down.delete(p); rec.last = when; }
  }

  /* ---------- MIDI keyboard ---------- */
  let midi = null;
  let chosen = load().port || null;
  function midiStatus(st, text, button) { $('midi').dataset.state = st; $('midiText').textContent = text; $('connect').hidden = !button; $('port').hidden = st !== 'on'; }
  // One keyboard often shows up as several ports. Lower is better.
  const rank = (name) => (/mackie|hui|editor|\bdaw\b|control|remote|transport/i.test(name) ? 3 : /garageband|logic|iac|network|virtu|bus \d/i.test(name) ? 2 : /\bdin\b|ext|port [2-9]/i.test(name) ? 1 : 0);
  function listInputs() {
    const inputs = [...midi.inputs.values()].filter((i) => i.state === 'connected').sort((a, b) => rank(a.name || '') - rank(b.name || ''));
    const use = inputs.find((i) => i.name === chosen) || inputs[0];
    for (const i of inputs) i.onmidimessage = i === use ? onMidi : null;
    for (const p of [...down.keys(), ...live.held.keys()]) noteOff(p);
    $('port').textContent = '';
    for (const i of inputs) $('port').add(new Option(i.name || 'MIDI keyboard', i.name, false, i === use));
    if (use) midiStatus('on', 'Listening to');
    else midiStatus('off', 'No MIDI keyboard found. Plug it in and switch it on.');
  }
  async function connect() {
    if (midi) return true;
    if (!navigator.requestMIDIAccess) { midiStatus('off', 'This browser can’t use MIDI keyboards. Open Pianola in Chrome.'); return false; }
    try {
      midiStatus('idle', 'Allow MIDI when Chrome asks');
      midi = await navigator.requestMIDIAccess();
      midi.onstatechange = listInputs;
      listInputs();
      return true;
    } catch {
      midiStatus('off', 'MIDI is blocked for this page. Allow it in Chrome’s site settings, then try again.', true);
      return false;
    }
  }
  function onMidi(e) {
    const [s, a, b] = e.data, kind = s & 0xf0;
    if (kind === 0x90 && b > 0) noteOn(a, b, e.timeStamp || undefined);
    else if (kind === 0x80 || kind === 0x90) noteOff(a, e.timeStamp || undefined);
    else if (kind === 0xb0 && a === 64) pedal(b >= 64);
    else if (kind === 0xb0 && (a === 123 || a === 120)) for (const p of [...down.keys(), ...live.held.keys()]) noteOff(p);
  }

  /* ---------- Recording ---------- */
  const rec = { notes: [], zero: 0, last: 0, click: false, bpm: 100, beats: 4, timers: [], id: 0 };

  async function record() {
    if (state.mode !== 'idle') return finish();
    stop();
    const id = ++rec.id;
    audio();
    if (!midi && navigator.requestMIDIAccess) await connect();
    await ctx.resume();
    if (id !== rec.id) return;
    const style = STYLES[state.spec.styleId];
    Object.assign(rec, { notes: [], click: $('click').checked, bpm: +$('tempo').value, beats: state.spec.beats || style.beats, last: performance.now(), began: performance.now() });
    down.clear();
    // Get the melody instrument ready so the first note is not late.
    const inst = melodyInst();
    if ($('monitor').checked && Sound.STRUCK[inst]) for (let p = 36; p <= 96; p += 3) Sound.note(ctx, new GainNode(ctx, { gain: 0 }), inst, ctx.currentTime, 0.01, p, 0.1);

    if (rec.click) {
      const spb = 60 / rec.bpm, t0 = ctx.currentTime + 0.25;
      const zeroAudio = t0 + rec.beats * spb;
      rec.zero = performance.now() + (zeroAudio - ctx.currentTime + (ctx.outputLatency || 0)) * 1000;
      state.mode = 'count';
      let k = 0;
      const tick = () => { while (t0 + k * spb < ctx.currentTime + 0.4) { click(t0 + k * spb, k % rec.beats === 0); k++; } };
      tick(); rec.timers.push(setInterval(tick, 60));
      for (let i = 0; i < rec.beats; i++) rec.timers.push(setTimeout(() => say(String(i + 1), 'Start after this bar'), 250 + i * spb * 1000));
      rec.timers.push(setTimeout(() => { state.mode = 'record'; if (!rec.notes.length) say('Play now'); draw(); }, rec.zero - performance.now()));
    } else {
      state.mode = 'record';
      say('Play your melody now', 'Recording starts with your first note and finishes by itself when you stop.');
    }
    rec.timers.push(setInterval(() => {
      if (state.mode !== 'record' || down.size) return;
      const quiet = performance.now() - rec.last;
      if (rec.notes.length && quiet > (rec.click ? Math.max(3200, (rec.beats * 1.5 * 60000) / rec.bpm) : 3200)) finish();
      else if (!rec.notes.length && performance.now() - rec.began > 45000) finish();
    }, 100));
    refresh(); draw();
  }
  function click(t, strong) {
    const o = new OscillatorNode(ctx, { frequency: strong ? 1760 : 1175 }), g = new GainNode(ctx, { gain: 0 });
    g.gain.setValueAtTime(strong ? 0.3 : 0.18, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
    o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + 0.07);
  }
  function finish() {
    if (state.mode === 'idle') return;
    rec.id++;
    rec.timers.splice(0).forEach((t) => { clearInterval(t); clearTimeout(t); });
    for (const n of down.values()) n.d = Math.max(0.05, (performance.now() - n.on) / 1000);
    down.clear();
    state.mode = 'idle';
    const notes = rec.notes.filter((n) => n.d > 0.02).map(({ p, v, t, d }) => ({ p, v, t, d }));
    if (!notes.length) {
      refresh();
      if (state.song) say(''); else say('No notes arrived', $('midi').dataset.state === 'on' ? 'Press Record melody and play a few notes. If nothing happens, choose another keyboard port at the top right.' : 'Connect a MIDI keyboard, or play the keys below with the mouse or the letters A to L.');
      return draw();
    }
    if (notes.length < 3) {
      refresh();
      say('That was too short for a melody', 'Press Record melody and play at least three notes, better two to eight bars.');
      return draw();
    }
    state.take = { notes, click: rec.click ? { bpm: rec.bpm, beats: rec.beats, styleId: state.spec.styleId } : null };
    state.key = null; state.seed = 1;
    if (!rec.click) state.bpm = null;
    makeSong(true);
  }

  /* ---------- Making the song ---------- */
  function makeSong(start) {
    if (!state.take) return refresh();
    const was = player.playing;
    stop();
    state.song = compose(state.take, state.spec, { seed: state.seed, bpm: state.bpm, key: state.key, melodyInst: state.inst });
    player.pos = 0;
    say('');
    save(); buildSections(); buildMixer(); refresh(); draw();
    if (start || was) play(0);
  }

  /** Pick a style: the song keeps your melody and gets a new arrangement. */
  function chooseStyle(id) {
    if (id === state.style) return;
    state.style = id; state.spec = readRequest(id);
    state.bpm = state.key = state.inst = null;
    showStyle(); makeSong(false); save(); refresh();
  }
  function showStyle() {
    $('styleName').textContent = STYLES[state.style].name;
    listInstruments();
    document.documentElement.dataset.style = state.style;
    if (Look.onStyle) Look.onStyle(state.style);
    for (const b of $('styles').children) b.setAttribute('aria-pressed', String(b.dataset.id === state.style));
  }

  /* ---------- Page furniture ---------- */
  function say(title, small, button) {
    const n = $('note'); n.textContent = '';
    if (title) n.append(title);
    if (small) { const s = document.createElement('small'); s.textContent = small; n.append(s); }
    if (button) { const b = document.createElement('button'); b.type = 'button'; b.textContent = button[0]; b.onclick = button[1]; n.append(b); }
  }
  function welcome() {
    say('Play a melody and it becomes the theme of a whole song', 'Pick a record below, press Record melody, then play a few bars on your keyboard.', ['Try it with a sample melody', () => {
      const b = 0.56; let t = 0;
      const ode = [[64, 1], [64, 1], [65, 1], [67, 1], [67, 1], [65, 1], [64, 1], [62, 1], [60, 1], [60, 1], [62, 1], [64, 1], [64, 1.5], [62, 0.5], [62, 2], [64, 1], [64, 1], [65, 1], [67, 1], [67, 1], [65, 1], [64, 1], [62, 1], [60, 1], [60, 1], [62, 1], [64, 1], [62, 1.5], [60, 0.5], [60, 2]];
      state.take = { notes: ode.map(([p, d], i) => { const n = { p, v: 78 + (i % 4 === 0 ? 16 : 0), t: t * b, d: d * b * 0.92 }; t += d; return n; }), click: null };
      makeSong(true);
    }]);
  }

  function refresh() {
    const rec_ = state.mode !== 'idle', song = state.song;
    $('record').textContent = rec_ ? 'Finish recording' : state.take ? 'Record new melody' : 'Record melody';
    $('record').classList.toggle('live', rec_);
    $('play').textContent = player.playing ? 'Stop' : 'Play song';
    for (const id of ['play', 'again', 'saveAudio', 'saveMidi']) $(id).disabled = !song || rec_ || (id === 'saveAudio' && saving);
    const def = STYLES[state.spec.styleId].bpm[1] * state.spec.tempoScale;
    const bpm = state.bpm || (song && song.bpm) || state.spec.bpm || Math.round(def);
    $('tempo').value = bpm; $('tempoOut').textContent = Math.round(bpm) + ' bpm';
    // Automatic: every song features one instrument, and the menu says which.
    $('inst').options[0].textContent = !state.inst && song && song.styleId === state.style ? 'Auto: ' + NAMES[song.inst.melody] : 'Auto';
    $('inst').value = state.inst || '';
    $('key').disabled = !song;
    $('key').options[0].textContent = song ? (state.key ? 'As played' : 'As played: ' + song.keyName) : 'As played';
    $('key').value = state.key ? state.key.tonic + state.key.mode : '';
    $('sections').hidden = $('mixer').hidden = !song || rec_;
  }

  for (const [id, s] of Object.entries(STYLES)) {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = s.name; b.dataset.id = id;
    if (Look.styleButton) Look.styleButton(b, id);
    b.onclick = () => chooseStyle(id);
    $('styles').append(b);
  }
  // Instruments that suit the chosen style come first, then all of them by family.
  function listInstruments() {
    const box = $('inst'), style = STYLES[state.style], fits = style.stars;
    const group = (label, ids) => { const g = document.createElement('optgroup'); g.label = label; for (const id of ids) g.append(new Option(INSTRUMENTS[id][0], id)); box.append(g); };
    box.textContent = '';
    box.add(new Option('Auto', ''));
    group('Suits ' + style.name, fits.filter((id) => INSTRUMENTS[id]));
    const families = [...new Set(Object.values(INSTRUMENTS).map((x) => x[2]))];
    for (const f of families) { const ids = Object.keys(INSTRUMENTS).filter((id) => INSTRUMENTS[id][2] === f && !fits.includes(id)); if (ids.length) group(f, ids); }
  }
  $('key').add(new Option('As played', ''));
  for (const mode of ['major', 'minor']) for (let t = 0; t < 12; t++) $('key').add(new Option(keyName({ tonic: t, mode }), t + mode));

  function buildSections() {
    const box = $('sections'); box.textContent = '';
    for (const s of state.song.sections) {
      const b = document.createElement('button');
      b.type = 'button'; b.title = 'Play from ' + s.name.toLowerCase();
      const label = document.createElement('b'), time = document.createElement('time');
      label.textContent = s.name; time.textContent = clock(s.bar * state.song.beats, state.song.bpm); b.append(label, time);
      b.style.flexGrow = s.bars; b.onclick = () => play(s.bar * state.song.beats);
      box.append(b);
    }
  }
  const PERC = { tambourine: 'Tambourine', claves: 'Claves', wood: 'Wood block', guiro: 'Guiro', bongohi: 'Bongos', bongolo: 'Bongos', timbale: 'Timbales', ting: 'Triangle', snap: 'Finger snaps', taiko: 'Big drum', conga: 'Congas', bell: 'Cowbell', shaker: 'Shaker' };
  const percussion = () => [...new Set(state.song.tracks.perc.map((n) => PERC[n.drum]))].filter(Boolean).join(', ');
  function buildMixer() {
    const box = $('mixer'); box.textContent = '';
    for (const [track, list] of Object.entries(state.song.tracks)) {
      if (!list.length) continue;
      const div = document.createElement('div'); div.className = 'part'; div.dataset.track = track; div.style.setProperty('--c', COLOURS[track]);
      const b = document.createElement('button'), i = document.createElement('i'), t = document.createElement('span'), r = document.createElement('input');
      b.type = 'button'; const what = document.createElement('small');
      what.textContent = track === 'drums' ? 'Drum kit' : track === 'perc' ? percussion() : NAMES[state.song.inst[track]] || ''; t.textContent = TITLES[track]; b.append(i, t, what);
      const show = () => { b.setAttribute('aria-pressed', String(state.muted.has(track))); b.title = state.muted.has(track) ? 'Turn on' : 'Mute'; b.title += what.textContent ? ' (' + what.textContent + ')' : ''; b.setAttribute('aria-label', 'Mute ' + TITLES[track]); };
      const apply = () => { if (player.desk) player.desk.setLevel(track, state.levels[track] ?? 1, state.muted.has(track)); draw(); };
      b.onclick = () => { if (!state.muted.delete(track)) state.muted.add(track); show(); apply(); };
      Object.assign(r, { type: 'range', min: 0, max: 1.6, step: 0.02, value: state.levels[track] ?? 1 });
      r.setAttribute('aria-label', TITLES[track] + ' volume');
      r.oninput = () => { state.levels[track] = +r.value; apply(); };
      show(); div.append(b, r); box.append(div);
    }
  }

  function download(name, data, type) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], { type })); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }
  const fileName = (ext) => ['pianola', state.song.styleName, state.song.keyName].join(' ').replace(/♯/g, ' sharp').replace(/♭/g, ' flat').replace(/[^\w]+/g, '-').toLowerCase() + '.' + ext;
  let saving = false;
  $('saveMidi').onclick = () => download(fileName('mid'), toMidi(state.song), 'audio/midi');
  $('saveAudio').onclick = async () => {
    saving = true; $('saveAudio').textContent = 'Saving audio'; refresh();
    const name = fileName('wav');
    try { download(name, Sound.toWav(await Sound.render(state.song, { ...state.levels }, new Set(state.muted))), 'audio/wav'); $('saveAudio').textContent = 'Save audio'; }
    catch (e) { console.error(e); $('saveAudio').textContent = 'Audio not saved, try again'; }
    saving = false; refresh();
  };

  $('record').onclick = record;
  $('play').onclick = () => { if (player.playing) stop(); else play(player.pos); };
  $('again').onclick = () => { state.seed++; makeSong(true); };
  $('connect').onclick = connect;
  $('port').onchange = () => { chosen = $('port').value; listInputs(); save(); };
  $('inst').onchange = () => { state.inst = $('inst').value || null; makeSong(false); };
  $('key').onchange = () => { const m = /^(\d+)(\w+)$/.exec($('key').value); state.key = m ? { tonic: +m[1], mode: m[2] } : null; makeSong(false); };
  $('tempo').oninput = () => { $('tempoOut').textContent = $('tempo').value + ' bpm'; };
  $('tempo').onchange = () => {
    state.bpm = +$('tempo').value;
    if (!state.song) return;
    // Same arrangement, new speed: carry on from the same place.
    const was = player.playing, at = position(); stop();
    save();
    state.song = { ...state.song, bpm: state.bpm }; player.ready = state.song; player.pos = at;
    if (was) play(at);
  };
  $('click').onchange = $('monitor').onchange = save;

  /* ---------- Keys on screen and letters on the computer ---------- */
  const LOW = 28, HIGH = 103, WHITE = [0, 2, 4, 5, 7, 9, 11];
  const keyMap = new Map(), keyEl = (p) => keyMap.get(p);
  {
    const whites = []; for (let p = LOW; p <= HIGH; p++) if (WHITE.includes(p % 12)) whites.push(p);
    const w = 100 / whites.length;
    for (let p = LOW; p <= HIGH; p++) {
      const el = document.createElement('div'), white = WHITE.includes(p % 12), before = whites.filter((q) => q < p).length;
      el.className = white ? 'w' : 'b'; el.dataset.p = p;
      el.style.left = (white ? before * w : before * w - w * 0.3) + '%'; el.style.width = (white ? w : w * 0.6) + '%';
      keyMap.set(p, el); $('keys').append(el);
    }
    let held = null;
    const at = (e) => { const el = document.elementFromPoint(e.clientX, e.clientY); return el && el.dataset.p ? +el.dataset.p : null; };
    $('keys').addEventListener('pointerdown', (e) => { e.preventDefault(); held = at(e); $('keys').setPointerCapture(e.pointerId); if (held !== null) noteOn(held, 90); });
    $('keys').addEventListener('pointermove', (e) => { if (held === null) return; const p = at(e); if (p !== null && p !== held) { noteOff(held); held = p; noteOn(p, 90); } });
    for (const ev of ['pointerup', 'pointercancel']) $('keys').addEventListener(ev, () => { if (held !== null) noteOff(held); held = null; });
  }
  const LETTERS = { KeyA: 60, KeyW: 61, KeyS: 62, KeyE: 63, KeyD: 64, KeyF: 65, KeyT: 66, KeyG: 67, KeyY: 68, KeyH: 69, KeyU: 70, KeyJ: 71, KeyK: 72, KeyO: 73, KeyL: 74 };
  addEventListener('keydown', (e) => {
    if (e.target.tagName === 'SELECT' || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
    if (LETTERS[e.code]) { noteOn(LETTERS[e.code], 88, e.timeStamp); e.preventDefault(); }
    else if (e.code === 'Space' && e.target.tagName !== 'BUTTON' && e.target.type !== 'checkbox') { e.preventDefault(); if (state.mode !== 'idle') finish(); else if (state.song) $('play').click(); }
  });
  addEventListener('keyup', (e) => { if (LETTERS[e.code] && keyEl(LETTERS[e.code]).classList.contains('down')) noteOff(LETTERS[e.code], e.timeStamp); });
  let lit = [];
  function lightSong(list) { for (const p of lit) if (!list.includes(p)) keyEl(p)?.classList.remove('song'); for (const p of list) keyEl(p)?.classList.add('song'); lit = list; }

  /* ---------- The paper roll ---------- */
  const canvas = $('roll'), g = canvas.getContext('2d');
  let queued = false;
  const draw = () => { if (!queued) { queued = true; requestAnimationFrame(paint); } };
  const slot = (x, y, w, h) => { g.beginPath(); g.roundRect(x, y, Math.max(h, w), h, h / 2); g.fill(); };
  const slab = (px, weight = 700) => `${weight} ${px}px Superclarendon, Rockwell, Georgia, serif`;

  /** Light the keys and the section that is playing. */
  function follow(song, pos, beats) {
    const lights = [];
    if (player.playing) for (const k of ['melody', 'harmony', 'answer']) if (!state.muted.has(k)) for (const n of song.tracks[k]) { if (n.t > pos) break; if (n.t + n.d > pos) lights.push(n.p); }
    lightSong(lights);
    const now = song.sections.findIndex((s) => pos < (s.bar + s.bars) * beats), at = now < 0 ? song.sections.length - 1 : now;
    [...$('sections').children].forEach((b, i) => {
      b.setAttribute('aria-current', String(i === at));
      const s = song.sections[i]; b.style.setProperty('--done', i === at ? clampTo((pos / beats - s.bar) / s.bars) : i < at ? 1 : 0);
    });
  }
  const clampTo = (x) => Math.max(0, Math.min(1, x)).toFixed(3);

  function paint() {
    queued = false;
    const dpr = devicePixelRatio || 1, W = canvas.clientWidth, H = canvas.clientHeight;
    if (!W || !H) return;
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) { canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    if (!Look.paint) { g.fillStyle = '#e3ead5'; g.fillRect(0, 0, W, H); }

    const recording = state.mode !== 'idle', song = state.song;
    const beats = recording ? rec.beats : song ? song.beats : 4;
    if ($('clock')) $('clock').textContent = recording ? 'Recording' : song ? clock(Math.min(position(), song.length), song.bpm) + ' / ' + clock(song.length, song.bpm) : '';
    if (Look.paint) {
      const at = recording ? (rec.click || rec.notes.length ? ((performance.now() - rec.zero) / 60000) * rec.bpm : 0) : position();
      Look.paint(g, W, H, { song, pos: at, playing: player.playing, recording, rec, beats, muted: state.muted, colours: COLOURS, dpr, styleId: state.spec.styleId, still: calmMotion.matches });
      if (song && !recording) follow(song, at, beats);
      if (player.playing || recording) draw();
      return;
    }
    const ppb = Math.max(20, W / (beats * (W < 700 ? 4 : 8)));
    let head = Math.round(W * 0.2), pos;
    if (recording) { head = Math.round(W * 0.8); pos = rec.click || rec.notes.length ? ((performance.now() - rec.zero) / 60000) * rec.bpm : 0; } else pos = position();
    if (calmMotion.matches && !recording) { const page = (W * 0.8) / ppb, start = Math.floor(pos / page) * page; head += (pos - start) * ppb; }
    const x = (t) => head + (t - pos) * ppb;
    const edge = 20, top = edge + 44, drumH = song && !recording && song.tracks.drums.length ? Math.min(58, H * 0.17) : 0, bottom = H - edge - 8 - drumH;

    // Sprocket holes travel with the paper.
    g.fillStyle = '#17463b';
    const gap = ppb * (ppb > 45 ? 0.5 : 1), shift = ((x(0) % gap) + gap) % gap;
    for (let sx = shift - gap; sx < W + gap; sx += gap) for (const sy of [10, H - 10]) { g.beginPath(); g.arc(sx, sy, 3.6, 0, 7); g.fill(); }

    if (recording) {
      if (rec.notes.length) {
        const ps = rec.notes.map((n) => n.p), lo = Math.min(...ps, 58) - 3, hi = Math.max(...ps, 74) + 3, nh = Math.min(16, (H - 2 * edge - 16) / (hi - lo));
        const y = (p) => H / 2 - (p - (lo + hi) / 2) * nh;
        g.fillStyle = COLOURS.melody;
        for (const n of rec.notes) { const d = n.d || (performance.now() - n.on) / 1000, s = rec.bpm / 60; slot(x(n.t * s), y(n.p) - nh * 0.4, d * s * ppb, nh * 0.8); }
      }
      g.fillStyle = '#c92f3c'; g.fillRect(head, edge, 3, H - 2 * edge);
      return draw();
    }
    if (!song) return;

    const from = pos - head / ppb - 1, to = pos + (W - head) / ppb + 1;
    for (let b = Math.max(0, Math.floor(from / beats)); b <= Math.min(song.bars, to / beats); b++) { g.fillStyle = 'rgba(20,48,42,.13)'; g.fillRect(x(b * beats), top - 6, 1, H - top - edge + 2); }
    g.textBaseline = 'alphabetic';
    for (const s of song.sections) {
      const sx = x(s.bar * beats), ex = x((s.bar + s.bars) * beats);
      if (ex < 0 || sx > W) continue;
      g.fillStyle = '#14302a'; g.fillRect(sx, edge + 4, 2, H - 2 * edge - 8);
      g.font = slab(14); const w = g.measureText(s.name).width;
      g.fillText(s.name, Math.min(Math.max(sx + 9, 12), ex - w - 9), edge + 18);
    }
    g.font = '600 13px "Avenir Next", Avenir, system-ui, sans-serif'; g.fillStyle = '#3e5b52';
    let prev = '';
    for (const c of song.chords) { if (c.t > from && c.t < to && (c.label !== prev || c.t % beats < 0.01)) g.fillText(c.label, x(c.t) + 9, edge + 36); prev = c.label; }

    if (!song.range) {
      let lo = 127, hi = 0; for (const [k, l] of Object.entries(song.tracks)) if (k !== 'drums') for (const n of l) { lo = Math.min(lo, n.p); hi = Math.max(hi, n.p); }
      song.range = [lo, hi];
    }
    const [lo, hi] = song.range, nh = (bottom - top) / (hi - lo + 1), h = Math.max(2.5, Math.min(11, nh * 0.86));
    const y = (p) => top + (hi - p + 0.5) * nh - h / 2;
    const lights = [];
    for (const track of ['pad', 'chords', 'arp', 'bass', 'counter', 'answer', 'harmony', 'melody']) {
      if (state.muted.has(track)) continue;
      const big = track === 'melody' ? 1.35 : 1, hh = h * big;
      for (const n of song.tracks[track]) {
        if (n.t > to) break;
        if (n.t + n.d < from) continue;
        const on = player.playing && n.t <= pos && n.t + n.d > pos;
        if (on && (track === 'melody' || track === 'harmony')) lights.push(n.p);
        g.globalAlpha = track === 'pad' ? 0.6 : 1;
        g.fillStyle = on && track !== 'pad' ? '#14302a' : COLOURS[track];
        slot(x(n.t), y(n.p) - (hh - h) / 2, Math.min(n.d, song.length - n.t) * ppb - 2, hh);
      }
    }
    g.globalAlpha = 1;
    if (drumH && !state.muted.has('drums')) {
      const rows = { crash: 0, ride: 0, bell: 0, hat: 1, open: 1, shaker: 1, pedal: 1, clap: 2, snare: 2, rim: 2, tom1: 2, tom2: 3, conga: 2, kick: 3, boom: 3 };
      g.fillStyle = COLOURS.drums;
      for (const n of song.tracks.drums) { if (n.t > to) break; if (n.t < from) continue; g.beginPath(); g.arc(x(n.t) + 2, bottom + 12 + (rows[n.drum] + 0.5) * ((drumH - 10) / 4), 1.3 + n.v * 2.6, 0, 7); g.fill(); }
    }
    // The brass bar that reads the paper.
    g.fillStyle = '#b98a1f'; g.fillRect(head - 1, top - 4, 4, H - edge - top + 4);
    if (player.playing) {
      lightSong(lights);
      const now = song.sections.findIndex((s) => pos < (s.bar + s.bars) * beats);
      [...$('sections').children].forEach((b, i) => b.setAttribute('aria-current', String(i === (now < 0 ? song.sections.length - 1 : now))));
      draw();
    }
  }
  new ResizeObserver(draw).observe(canvas);
  if (Look.seek) canvas.addEventListener('click', (e) => { if (!state.song || state.mode !== 'idle') return; const t = Look.seek(e.offsetX, e.offsetY, canvas.clientWidth, canvas.clientHeight, state.song); if (t !== null) play(Math.max(0, Math.min(state.song.length - 1, t))); });

  /* ---------- Start ---------- */
  const saved = load();
  // Older versions saved a typed description instead of a style.
  state.style = STYLES[saved.style] ? saved.style : readRequest(saved.text).styleId; state.spec = readRequest(state.style);
  $('click').checked = !!saved.click;
  if (saved.monitor === false) $('monitor').checked = false;
  showStyle();
  if (saved.take && saved.take.notes && saved.take.notes.length) { Object.assign(state, { take: saved.take, seed: saved.seed || 1, bpm: saved.bpm || null, key: saved.key || null, inst: (saved.v >= 2 && saved.inst) || null }); makeSong(false); } else { welcome(); refresh(); }
  if (navigator.requestMIDIAccess && navigator.permissions) {
    navigator.permissions.query({ name: 'midi' }).then((p) => (p.state === 'granted' ? connect() : midiStatus('idle', 'Keyboard not connected yet', true)), () => midiStatus('idle', 'Keyboard not connected yet', true));
  } else connect();

  window.Pianola = { draw, state, player, rec, play, stop, makeSong };
})();
