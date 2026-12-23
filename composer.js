/* Turns a recorded melody plus a style into a complete song.
   Pure functions, no browser needed. Times inside a song are in beats. */
(function (root) {
  const { STYLES } = typeof module !== 'undefined' && module.exports ? require('./styles.js') : root.Styles;

  const mod = (a, n) => ((a % n) + n) % n;
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const sum = (a) => a.reduce((x, y) => x + y, 0);
  const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : 0; };
  const EPS = 1e-6;

  function rng(seed) {
    let a = (seed * 2654435761) >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ---------- Reading the melody ---------- */

  /** Raw notes {p, v, t, d} in seconds -> a single top line. */
  function extractMelody(raw) {
    const notes = raw.filter((n) => n.d > 0.02).sort((a, b) => a.t - b.t || b.p - a.p);
    const groups = [];
    for (const n of notes) {
      const g = groups[groups.length - 1];
      if (g && n.t - g.t < 0.045) { if (n.p > g.p) { g.p = n.p; g.v = n.v; g.d = n.d; } } else groups.push({ ...n });
    }
    // Drop accompaniment: notes well below something that is still sounding.
    return groups.filter((n) => !groups.some((m) => m !== n && m.t < n.t && m.p - n.p >= 5
      && Math.min(m.t + m.d, n.t + n.d) - n.t > 0.6 * n.d && m.t + m.d - n.t > 0.12));
  }

  // [position in beat, value it is written as, penalty]
  const GRID = {
    straight: [[0, 0, 0], [0.5, 0.5, 0.05], [0.25, 0.25, 0.14], [0.75, 0.75, 0.14]],
    swung: [[0, 0, 0], [2 / 3, 0.5, 0.04], [0.5, 0.5, 0.06], [1 / 3, 0.25, 0.18]],
  };
  function snap(x, grid) {
    const whole = Math.floor(x);
    let best = null;
    for (const [pos, val, pen] of grid) {
      for (const w of [whole, whole + 1]) {
        const err = Math.abs(x - (w + pos));
        const cost = err * 2.2 + pen;
        if (!best || cost < best.cost) best = { played: w + pos, q: w + val, cost, err, pen };
      }
    }
    return best;
  }

  // How unusual each note length is, in beats. Plain rhythms win when the timing allows several.
  const LENGTHS = [[0.25, 0.55], [0.5, 0.1], [0.75, 0.9], [1, 0], [1.25, 2.4], [1.5, 0.35], [1.75, 2.2], [2, 0.15], [2.5, 1.3], [3, 0.35], [3.5, 1.3], [4, 0.35], [4.5, 1.8], [5, 0.9], [6, 0.7], [7, 1.2], [8, 0.8]];
  const SWUNG = { 0: 0, 0.25: 0.34, 0.5: 0.655, 0.75: 0.84 };

  /** Best reading of the played timing at about this beat length. Several readings are kept alive
      while the player speeds up and slows down, so one uneven note cannot derail the rest. */
  function read(notes, beat, start, swung) {
    const at = (q) => { const w = Math.floor(q + EPS); return swung ? w + SWUNG[Math.round((q - w) * 4) / 4] : q; };
    const place = (q) => { const f = mod(q, 1); return f < EPS ? 0 : Math.abs(f - 0.5) < EPS ? 0.3 : 0.75; };
    let beam = [{ q: start, b: beat, late: 0, cost: start ? 0.5 : 0, prev: null }];
    for (let i = 1; i < notes.length; i++) {
      const ioi = notes[i].t - notes[i - 1].t, next = new Map();
      for (const s of beam) {
        const x = (ioi + s.late * 0.55) / s.b;
        const add = (len, odd) => {
          const q = s.q + len, span = at(q) - at(s.q), err = ioi + s.late * 0.55 - span * s.b;
          const sd = 0.02 + 0.055 * span * s.b;
          const cost = s.cost + (err * err) / (2 * sd * sd) + odd + place(q);
          const had = next.get(q);
          if (had && had.cost <= cost) return;
          const b = span >= 0.45 ? clamp(s.b * (1 + clamp(err / (span * s.b), -0.15, 0.15) * 0.3), beat * 0.8, beat * 1.25) : s.b;
          next.set(q, { q, b, late: clamp(err, -0.06, 0.06), cost, prev: s });
        };
        if (x > 8.6) add(Math.round(x), 1);
        else if (x < 0.2) add(0.25, 0.55); // almost together: the shortest step there is
        else for (const [len, odd] of LENGTHS) if (len > x * 0.55 - 0.12 && len < x * 1.6 + 0.12) add(len, odd);
      }
      beam = [...next.values()].sort((a, b) => a.cost - b.cost).slice(0, 10);
    }
    const qs = [];
    for (let s = beam[0]; s; s = s.prev) qs.unshift(s.q);
    return { qs, cost: beam[0].cost / Math.max(1, notes.length - 1) };
  }

  /** Tempo and rhythm together. */
  function readRhythm(notes, style, scale) {
    const def = style.bpm[1] * scale;
    if (notes.length < 3) return { bpm: def, qs: notes.map((n) => Math.round((n.t - notes[0].t) * def / 60 * 2) / 2) };
    let best = null;
    const attempt = (bpm, swung) => {
      for (const start of [0, 0.5]) {
        const r = read(notes, 60 / bpm, start, swung), cost = r.cost + 0.55 * Math.log2(bpm / def) ** 2 + (swung ? (style.swing > 0.1 ? 0 : 0.12) : style.swing > 0.1 ? 0.04 : 0);
        if (!best || cost < best.cost) best = { cost, bpm, qs: r.qs, swung };
      }
    };
    for (let k = -9; k <= 9; k++) for (const sw of [false, true]) attempt(def * 2 ** (k * 0.08), sw);
    const { bpm, swung } = best;
    for (const f of [0.96, 0.98, 1.02, 1.04]) attempt(bpm * f, swung);
    // The average tempo that was really played.
    const { qs } = best, beatsPlayed = qs[qs.length - 1] - qs[0];
    return { qs, bpm: beatsPlayed > 1 ? (60 * beatsPlayed) / (notes[notes.length - 1].t - notes[0].t) : best.bpm };
  }

  /** How well a tune sits in bars of `m` beats when it starts on beat k. 1 = no better than chance. */
  function barFit(qs, mel, m, k) {
    let score = 0, total = 0;
    qs.forEach((q, i) => {
      const w = Math.min(3, i + 1 < qs.length ? qs[i + 1] - q : 2) * (0.5 + mel[i].v / 127), pos = mod(q + k, m);
      total += w;
      if (pos < EPS) score += w; else if (m === 4 && Math.abs(pos - 2) < EPS) score += w * 0.4;
    });
    // Divide by what random notes would score; starting on beat one is the likeliest.
    return score / total / (m === 4 ? 0.35 : 1 / 3) + (k === 0 ? 0.6 : 0);
  }
  const bestStart = (qs, mel, m) => { let b = null; for (let k = 0; k < m; k++) { const f = barFit(qs, mel, m, k); if (!b || f > b.f) b = { k, f }; } return b; };

  /** How much of the rhythm comes back after `m` beats. */
  function comesBack(qs, m) {
    const last = qs[qs.length - 1];
    let best = 0;
    for (const shift of [m, 2 * m]) {
      let same = 0, all = 0;
      qs.forEach((q, i) => {
        if (i + 1 >= qs.length || q + shift > last + EPS) return;
        const j = qs.findIndex((r) => Math.abs(r - q - shift) < EPS), d = qs[i + 1] - q;
        all += 1; if (j >= 0) same += j + 1 < qs.length && Math.abs(qs[j + 1] - qs[j] - d) < EPS ? 1 : 0.35;
      });
      if (all >= 3) best = Math.max(best, same / all);
    }
    return best;
  }

  /** Re-bar a tune: four beats become three (a waltz) or three become four. */
  function rebar(notes, from, to) {
    if (from === to) return notes;
    const w = (t) => { const b = Math.floor(t / from + EPS), p = t - b * from; return b * to + (p <= 2 ? p : 2 + (p - 2) * ((to - 2) / (from - 2))); };
    return mono(notes.map((n) => { const a = Math.round(w(n.t) * 4) / 4; return { ...n, t: a, d: Math.max(0.25, Math.round((w(n.t + n.d) - a) * 4) / 4) }; }));
  }

  /** Seconds -> beats. Returns {notes, bpm, bars, beats}; t may be negative for a pickup. */
  function quantise(take, style, scale, beats) {
    const mel = extractMelody(take.notes);
    if (!mel.length) return null;
    const grid = style.swing > 0.1 ? GRID.swung : GRID.straight;
    let bpm, qs, offset = 0;
    if (take.click) {
      bpm = take.click.bpm;
      const b = 60 / bpm;
      const xs = mel.map((n) => n.t / b);
      const late = median(xs.map((x) => { const s = snap(x, grid); return x - s.played; }));
      qs = xs.map((x) => snap(x - clamp(late, -0.12, 0.12), grid).q);
      // Move whole bars so the first note falls in bar one, or just before it as a pickup.
      const click = take.click.beats || beats;
      beats = click;
      const into = mod(qs[0], click);
      const firstBar = Math.floor(qs[0] / click) + (into >= click - 1 && qs.some((q) => q > qs[0] + (click - into) - EPS) ? 1 : 0);
      offset = -firstBar * click;
    } else {
      ({ bpm, qs } = readRhythm(mel, style, scale));
      // Three or four beats to the bar, and which beat did the player start on?
      // Long, loud notes want to land on bar lines.
      const three = bestStart(qs, mel, 3), four = bestStart(qs, mel, 4);
      beats = three.f * (0.6 + comesBack(qs, 3)) > four.f * (0.6 + comesBack(qs, 4)) * (beats === 3 ? 0.98 : 1.18) ? 3 : 4;
      const best = beats === 3 ? three : four;
      offset = best.k === 0 ? 0 : best.k - beats;
    }

    const beat = 60 / bpm;
    const out = [];
    mel.forEach((n, i) => {
      let t = qs[i] + offset;
      const last = out[out.length - 1];
      if (last && t <= last.t + EPS) t = last.t + 0.25;
      out.push({ t, p: n.p, v: n.v, d: Math.max(0.25, Math.round((n.d / beat) * 4) / 4) });
    });
    out.forEach((n, i) => {
      const gap = i + 1 < out.length ? out[i + 1].t - n.t : Math.max(n.d, 1);
      n.d = Math.min(n.d, gap);
      if (gap - n.d <= 0.5) n.d = gap; // close small gaps so the line sings
    });
    // Gentle dynamics around a healthy level.
    const mean = sum(out.map((n) => n.v)) / out.length;
    out.forEach((n) => { n.v = clamp(0.76 + ((n.v - mean) / 127) * 0.7, 0.45, 1); });

    const last = out[out.length - 1];
    const bars = Math.max(1, Math.floor(last.t / beats + EPS) + 1);
    return { notes: out, bpm, bars, beats };
  }

  /* ---------- Key ---------- */

  const PROFILE = {
    major: [0.748, 0.06, 0.488, 0.082, 0.67, 0.46, 0.096, 0.715, 0.104, 0.366, 0.057, 0.4],
    minor: [0.712, 0.084, 0.474, 0.618, 0.049, 0.46, 0.105, 0.747, 0.404, 0.067, 0.133, 0.33],
  };
  const SCALE = { major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10] };

  function correlate(a, b) {
    const ma = sum(a) / 12, mb = sum(b) / 12;
    let n = 0, da = 0, db = 0;
    for (let i = 0; i < 12; i++) { n += (a[i] - ma) * (b[i] - mb); da += (a[i] - ma) ** 2; db += (b[i] - mb) ** 2; }
    return da && db ? n / Math.sqrt(da * db) : 0;
  }

  function detectKey(notes, preferMode, beats = 4) {
    const hist = new Array(12).fill(0);
    notes.forEach((n) => { hist[mod(n.p, 12)] += Math.min(n.d, 2) + 0.25; });
    const first = mod(notes[0].p, 12), last = mod(notes[notes.length - 1].p, 12);
    const strong = notes.filter((n, i) => !i || mod(n.t, beats) < EPS);
    let best = null;
    for (const mode of ['major', 'minor']) {
      for (let tonic = 0; tonic < 12; tonic++) {
        let s = correlate(hist, PROFILE[mode].map((_, i) => PROFILE[mode][mod(i - tonic, 12)]));
        const total = sum(hist), home = SCALE[mode].map((x) => hist[mod(x + tonic, 12)]);
        s -= 1.3 * (1 - sum(home) / total); // notes outside the scale count against it
        // Notes on the first beat of a bar tend to spell out the home chord.
        const triad = (mode === 'major' ? [0, 4, 7] : [0, 3, 7]).map((x) => mod(x + tonic, 12));
        s += 0.3 * sum(strong.map((n) => (triad.includes(mod(n.p, 12)) ? 1 : 0))) / Math.max(1, strong.length);
        if (last === tonic) s += 0.07;
        if (last === mod(tonic + 7, 12) || last === mod(tonic + 2, 12)) s += 0.04; // open ending
        if (first === tonic) s += 0.03;
        if (mode === 'major') s += 0.06; // the more common reading when it is close
        if (first === mod(tonic + 7, 12)) s += 0.03;
        if (preferMode === mode) s += 0.1;
        if (!best || s > best.score) best = { tonic, mode, score: s };
      }
    }
    return { tonic: best.tonic, mode: best.mode };
  }

  const inScale = (notes, key) => {
    const set = new Set(SCALE[key.mode].map((s) => mod(s + key.tonic, 12)));
    return sum(notes.map((n) => (set.has(mod(n.p, 12)) ? n.d : 0))) / sum(notes.map((n) => n.d));
  };

  /** Fit the melody to a key the user asked for. Only moves notes when it has to. */
  function moveToKey(notes, from, to) {
    if (from.tonic === to.tonic && from.mode === to.mode) return notes;
    if (inScale(notes, to) >= inScale(notes, from) - 0.02) return notes; // relative key: same notes, new home
    let shift = mod(to.tonic - from.tonic, 12);
    if (shift > 6) shift -= 12;
    return notes.map((n) => {
      let p = n.p + shift;
      const deg = SCALE[from.mode].indexOf(mod(n.p - from.tonic, 12));
      if (from.mode !== to.mode && deg >= 0) p += SCALE[to.mode][deg] - SCALE[from.mode][deg];
      return { ...n, p };
    });
  }

  /* ---------- Chords ---------- */

  const QUAL = {
    maj: [0, 4, 7], min: [0, 3, 7], dim: [0, 3, 6],
    maj7: [0, 4, 7, 11], min7: [0, 3, 7, 10], 7: [0, 4, 7, 10], m7b5: [0, 3, 6, 10],
  };
  const SUFFIX = { maj: '', min: 'm', dim: 'dim', maj7: 'maj7', min7: 'm7', 7: '7', m7b5: 'm7b5' };
  // name: [root, triad, seventh chord, how readily it is used]
  const CHORDS = {
    major: { I: [0, 'maj', 'maj7', 0.3], ii: [2, 'min', 'min7', 0.08], iii: [4, 'min', 'min7', -0.12], IV: [5, 'maj', 'maj7', 0.2], V: [7, 'maj', '7', 0.18], vi: [9, 'min', 'min7', 0.18], bVII: [10, 'maj', 'maj', -0.6], iv: [5, 'min', 'min7', -0.6], II7: [2, 'maj', '7', -0.7], III7: [4, 'maj', '7', -0.7], VI7: [9, 'maj', '7', -0.7] },
    minor: { i: [0, 'min', 'min7', 0.3], iio: [2, 'dim', 'm7b5', -0.35], III: [3, 'maj', 'maj7', 0.08], iv: [5, 'min', 'min7', 0.15], v: [7, 'min', 'min7', -0.12], V: [7, 'maj', '7', 0], VI: [8, 'maj', 'maj7', 0.18], VII: [10, 'maj', '7', 0.12], bII: [1, 'maj', 'maj7', -0.7] },
    blues: { I: [0, '7', '7', 0.3], IV: [5, '7', '7', 0.1], V: [7, '7', '7', 0] },
  };

  // Whether a ninth can be added without leaving the key.
  const withNine = (c, key) => ({ ...c, nine: !/dim|b5/.test(c.q) && SCALE[key.mode].includes(mod(c.root + 2 - key.tonic, 12)) });

  function fit(notes, from, to, ch, blues) {
    let score = 0, weight = 0;
    for (const n of notes) {
      const a = Math.max(n.t, from), b = Math.min(n.t + n.d, to);
      if (b - a <= EPS) continue;
      const pos = n.t - from;
      const w = Math.min(b - a, 2) * (n.t < from ? 0.8 : pos < EPS ? 1.5 : Math.abs(pos - Math.round(pos)) < EPS ? 1.15 : 0.75);
      const iv = mod(n.p - ch.root, 12);
      let s;
      if (ch.iv.includes(iv)) s = iv === 0 ? 1 : iv === 7 ? 0.9 : 1.05;
      else if (blues && [3, 6, 10].includes(iv)) s = 0.5;
      else if (iv === 2 || iv === 9) s = 0.1;
      else if (iv === 5) s = ch.iv[1] === 3 ? 0.05 : -0.6;
      else if (iv === 1 || iv === 11) s = -1.4;
      else s = -0.6;
      score += s * w; weight += w;
    }
    return weight ? (score / weight) * 3.6 * Math.min(1, 0.55 + weight / 4) : 0;
  }

  /** Best chord sequence under a melody (Viterbi search). */
  function harmonise(notes, bars, key, style, beats, rand, ends) {
    const table = CHORDS[style.harmony === 'blues' ? 'blues' : key.mode];
    const names = Object.keys(table);
    const cands = names.map((name) => {
      const [r, tri, sev, prior] = table[name];
      const q = style.sevenths ? sev : tri;
      return { name, root: mod(r + key.tonic, 12), q, iv: QUAL[q], prior: prior + (rand() - 0.5) * 0.3 };
    });
    const progs = style.progs[key.mode].map((p) => p.split(' '));
    const guide = progs[Math.floor(rand() * progs.length)];
    // Chords may also change halfway through a bar, but only where the melody asks for it.
    const calm = beats === 4 && style.chordsPerBar === 1, per = beats === 3 ? 1 : 2;
    const len = beats / per, N = bars * per;

    const follows = (a, b) => {
      let s = a === b ? -0.3 : 0;
      for (const p of progs) for (let i = 0; i < p.length; i++) if (p[i] === a && p[(i + 1) % p.length] === b) { s += 0.3; i = 99; }
      if (/^V$/.test(a) && /^(I|i)$/.test(b)) s += 0.3;
      if (/^(ii|iio)$/.test(a) && b === 'V') s += 0.25;
      return s;
    };

    let row = [], back = [];
    for (let i = 0; i < N; i++) {
      const next = [], bk = [];
      cands.forEach((c, j) => {
        let e = fit(notes, i * len, (i + 1) * len, c, style.harmony === 'blues') + c.prior;
        const g = calm ? Math.floor(i / 2) : i, inside = calm && i % 2 === 1;
        if (guide[g % guide.length] === c.name) e += style.guide * (calm ? 0.6 : 1);
        if (i === 0 && /^(I|i)$/.test(c.name)) e += 0.35;
        if (i === N - 1) e += /^(I|i)$/.test(c.name) ? (ends === 'home' ? 1.6 : 0.2) : c.name === 'V' ? (ends === 'home' ? -0.4 : 0.5) : -0.2;
        if (i === N - 2 && ends === 'home' && /^(V|IV|iv|VII)$/.test(c.name)) e += 0.3;
        if (!i) { next[j] = e; bk[j] = -1; return; }
        let b = -1, bs = -Infinity;
        cands.forEach((p, k) => { const s = row[k] + (inside ? (p === c ? 0.4 : -1.1) : follows(p.name, c.name)); if (s > bs) { bs = s; b = k; } });
        next[j] = bs + e; bk[j] = b;
      });
      row = next; back.push(bk);
    }
    let j = row.indexOf(Math.max(...row));
    const path = [];
    for (let i = N - 1; i >= 0; i--) { path.unshift(j); j = back[i][j]; }
    const out = [];
    path.forEach((k, i) => {
      if (calm && i % 2 && path[i - 1] === k) { out[out.length - 1].d += len; return; }
      out.push(withNine({ t: i * len, d: len, name: cands[k].name, root: cands[k].root, q: cands[k].q, iv: cands[k].iv }, key));
    });
    return out;
  }

  /** Chords for a passage with no melody yet, from named steps. */
  function fromNames(names, bars, key, style, beats) {
    const table = CHORDS[style.harmony === 'blues' ? 'blues' : key.mode];
    const out = [];
    for (let i = 0; i < bars; i++) {
      const n = names[i % names.length];
      const [r, tri, sev] = table[n] || Object.values(table)[0];
      const q = style.sevenths ? sev : tri;
      out.push(withNine({ t: i * beats, d: beats, name: n, root: mod(r + key.tonic, 12), q, iv: QUAL[q] }, key));
    }
    return out;
  }

  const shiftAll = (list, dt) => list.map((n) => ({ ...n, t: n.t + dt }));
  const cut = (list, from, to) => list.filter((n) => n.t >= from - EPS && n.t < to - EPS)
    .map((n) => ({ ...n, t: n.t - from, d: Math.min(n.d, to - n.t) }));
  const chordAt = (chords, t) => { let c = chords[0]; for (const x of chords) if (x.t <= t + EPS) c = x; return c; };

  /* ---------- Melodic writing ---------- */

  const toStep = (p, key) => {
    const rel = p - key.tonic, oct = Math.floor(rel / 12), pc = mod(rel, 12);
    let b = 0; SCALE[key.mode].forEach((s, i) => { if (Math.abs(s - pc) < Math.abs(SCALE[key.mode][b] - pc)) b = i; });
    return oct * 7 + b;
  };
  const fromStep = (s, key) => key.tonic + Math.floor(s / 7) * 12 + SCALE[key.mode][mod(s, 7)];
  const nearTone = (p, chord, bias = 0) => {
    let best = p, bd = 99;
    for (let q = p - 7; q <= p + 7; q++) {
      if (!chord.iv.includes(mod(q - chord.root, 12))) continue;
      const d = Math.abs(q - p) - (Math.sign(q - p) === Math.sign(bias) ? 0.5 : 0);
      if (d < bd) { bd = d; best = q; }
    }
    return best;
  };

  /** Stretch what was played to a full phrase of 8 or 16 bars. */
  function buildTheme(notes, playedBars, key, beats) {
    const cycle = [1, 2, 4, 8, 16].find((n) => n >= playedBars) || 16;
    const bars = Math.max(8, cycle);
    const kept = notes.filter((n) => n.t < cycle * beats - EPS);
    let out = [];
    for (let r = 0; r < bars / cycle; r++) out = out.concat(shiftAll(kept, r * cycle * beats));

    // Played bars that leave a hole at the end of the phrase get an echo of the opening.
    if (cycle === 8 && playedBars <= 6) {
      const at = playedBars * beats, echo = cut(kept, 0, (8 - playedBars) * beats).map((n) => ({ ...n, v: n.v * 0.8 }));
      out = out.concat(shiftAll(echo, at));
    }
    out.sort((a, b) => a.t - b.t);

    // Close the last repetition on the home note, if the player did not.
    if (bars > cycle || (cycle === 8 && playedBars <= 6)) {
      const last = out[out.length - 1];
      if (mod(last.p - key.tonic, 12) !== 0) {
        const up = mod(key.tonic - last.p, 12);
        last.p += up <= 6 ? up : up - 12;
      }
    }
    return { notes: mono(out), bars };
  }

  /** One note at a time: earlier notes give way to later ones. */
  function mono(list) {
    const s = [...list].sort((a, b) => a.t - b.t || b.v - a.v);
    const out = [];
    for (const n of s) {
      const last = out[out.length - 1];
      if (last && n.t - last.t < 0.06) continue;
      if (last && last.t + last.d > n.t) last.d = n.t - last.t;
      out.push({ ...n });
    }
    return out;
  }

  /** A new section that keeps the rhythm and shape of the player's opening idea. */
  function contrast(theme, chords, bars, key, beats, rand) {
    let cell = cut(theme.notes, 0, 2 * beats);
    for (let b = 2; cell.length < 3 && b < theme.bars; b += 2) cell = cut(theme.notes, b * beats, (b + 2) * beats);
    if (!cell.length) cell = [{ t: 0, d: beats, p: theme.notes[0].p, v: 0.75 }];
    const centre = median(theme.notes.map((n) => n.p));
    const lift = [4, 6, 3, 1];
    const base = toStep(cell[0].p, key);
    const out = [];
    for (let u = 0; u < bars / 2; u++) {
      const at = u * 2 * beats;
      const start = nearTone(centre + lift[u % 4] + Math.round(rand() * 2 - 1), chordAt(chords, at + cell[0].t));
      const s0 = toStep(start, key);
      const flip = u % 2 === 1 && rand() < 0.6 ? -1 : 1;
      const ending = u === bars / 2 - 1;
      cell.forEach((n, i) => {
        if (ending && n.t >= beats) return;
        let p = fromStep(s0 + flip * (toStep(n.p, key) - base), key);
        const ch = chordAt(chords, at + n.t);
        if (n.d >= 1 || Math.abs(n.t - Math.round(n.t)) < EPS || i === cell.length - 1) p = nearTone(p, ch, base - toStep(n.p, key));
        while (p > centre + 14) p -= 12;
        while (p < centre - 10) p += 12;
        out.push({ t: at + n.t, d: n.d, p, v: n.v });
      });
      if (ending) {
        const ch = chordAt(chords, at + beats);
        out.push({ t: at + beats, d: beats, p: nearTone(centre + 2, ch), v: 0.8 });
      }
    }
    return mono(out);
  }

  /** An improvised-sounding line that quotes the theme every fourth bar. */
  function solo(theme, chords, bars, key, beats, style, rand) {
    const centre = median(theme.notes.map((n) => n.p)) + 3;
    const scale = style.harmony === 'blues' ? [0, 3, 5, 6, 7, 10] : SCALE[key.mode];
    const pool = [];
    for (let p = centre - 12; p <= centre + 14; p++) if (scale.includes(mod(p - key.tonic, 12))) pool.push(p);
    const near = (p) => pool.reduce((b, q, i) => (Math.abs(q - p) < Math.abs(pool[b] - p) ? i : b), 0);
    let at = near(centre), dir = 1;
    const out = [];
    for (let bar = 0; bar < bars; bar++) {
      if (bar % 4 === 0) { out.push(...shiftAll(cut(theme.notes, bar * beats, (bar + 1) * beats), bar * beats)); continue; }
      for (let b = 0; b < beats; b++) {
        const t = bar * beats + b;
        if (bar % 4 === 3 && b >= beats - 2) { if (b === beats - 2) out.push({ t, d: 1.5, p: nearTone(pool[at], chordAt(chords, t)), v: 0.8 }); continue; }
        const r = rand();
        if (r < 0.14) continue;
        const cells = r < 0.6 ? [0, 0.5] : r < 0.76 ? [0, 0.25, 0.5, 0.75] : r < 0.9 ? [0] : [0.5];
        const step = cells.length === 4 ? 0.25 : cells.length === 2 ? 0.5 : 1 - cells[0];
        cells.forEach((c, i) => {
          if (rand() < 0.18) dir = -dir;
          at += dir * (rand() < 0.2 ? 2 : 1);
          if (at < 0) { at = 1; dir = 1; }
          if (at >= pool.length) { at = pool.length - 2; dir = -1; }
          let p = pool[at];
          if (i === 0) { p = nearTone(p, chordAt(chords, t + c), dir); at = near(p); }
          out.push({ t: t + c, d: step * 0.95, p, v: 0.62 + rand() * 0.25 + (i === 0 ? 0.08 : 0) });
        });
      }
    }
    return mono(out);
  }

  /** A second voice below the melody, always on a chord note. */
  function harmonyVoice(notes, chords) {
    return notes.filter((n) => n.d >= 0.45).map((n) => {
      const ch = chordAt(chords, Math.max(0, n.t));
      let p = null;
      for (let q = n.p - 3; q >= n.p - 9; q--) if (ch.iv.includes(mod(q - ch.root, 12))) { p = q; break; }
      return p === null ? null : { ...n, p, v: n.v * 0.62 };
    }).filter(Boolean);
  }

  /** Slow inner line through the thirds and sevenths of the chords. */
  /* The middle voice: a moving line around middle C, made from the theme. */

  /** Bring a line into the middle range by whole octaves. */
  function toMiddle(line, centre) {
    if (!line.length) return line;
    const mid = [...line].map((n) => n.p).sort((a, b) => a - b)[line.length >> 1], shift = Math.round((centre - mid) / 12) * 12;
    return line.map((n) => ({ ...n, p: n.p + shift }));
  }
  /** The next chord note close by, preferring thirds and sevenths over repeating a note. */
  function guideTone(c, prev, centre) {
    const tones = c.iv.length > 3 ? [c.iv[1], c.iv[3], c.iv[2]] : [c.iv[1], c.iv[2], c.iv[0]];
    let best = null;
    for (let p = centre - 8; p <= centre + 8; p++) {
      const i = tones.indexOf(mod(p - c.root, 12));
      if (i < 0) continue;
      const d = Math.abs(p - prev) + (p === prev ? 3 : 0) + Math.abs(p - centre) * 0.25 + i * 0.7;
      if (!best || d < best.d) best = { p, d };
    }
    return best ? best.p : prev;
  }
  /** Under the melody: long notes while it moves, a scrap of the theme where it rests or holds a note. */
  function middleUnder(line, cell, chords, len, beats, centre, level, manner, key) {
    const out = [], m = mono(line), head = cell.filter((n) => n.t < beats - EPS).slice(0, 4);
    const starts = m.map((n) => n.t);
    let prev = centre;
    for (let t = 0; t < len - EPS; t += beats) {
      const next = starts.find((x) => x > t + EPS && x >= t + beats / 2 - EPS) ?? len;
      const busy = starts.filter((x) => x >= t + beats / 2 - EPS && x < t + beats - EPS).length;
      const c1 = chordAt(chords, t), half = beats === 3 ? 2 : beats / 2, c2 = chordAt(chords, t + half);
      const a = guideTone(c1, prev, centre), push = manner === 'push' && beats === 4;
      out.push({ t, d: push ? 1 : manner === 'walk' ? 1 : half, p: a, v: 0.56 }); prev = a;
      if (level > 1 && !busy && head.length > 1 && next - t > beats / 2 && beats === 4) {
        // The melody is resting: answer with the rhythm and shape of the theme's opening.
        const squeeze = Math.max(...head.map((n) => n.t)) >= half ? 0.5 : 1;
        head.forEach((n, i) => {
          const at = t + half + n.t * squeeze; if (at >= t + beats - 0.2) return;
          const p = nearTone(clamp(a + n.p - head[0].p, centre - 9, centre + 8), c2, i ? n.p - head[i - 1].p : 0);
          out.push({ t: at, d: Math.max(0.25, Math.min(n.d * squeeze, t + beats - at)), p, v: 0.66 }); prev = p;
        });
      } else {
        const b = guideTone(c2, prev, centre), at = t + half - (push ? 0.5 : 0);
        // Walking styles fill the way with steps of the scale; pushing styles arrive early.
        const step = (from, to) => { const s = toStep(from, key), e = toStep(to, key); return fromStep(s + (Math.sign(e - s) || (from > centre ? -1 : 1)), key); };
        if (manner === 'walk' && level > 1) for (let q = 1; q < half - EPS; q++) out.push({ t: t + q, d: 1, p: step(a, b), v: 0.46 });
        out.push({ t: at, d: push ? 1.5 : manner === 'walk' && level > 1 ? 1 : beats - half, p: b, v: 0.54 });
        if (manner === 'walk' && level > 1 && beats - half > 1 + EPS) out.push({ t: t + half + 1, d: beats - half - 1, p: step(b, guideTone(chordAt(chords, t + beats), b, centre)), v: 0.46 });
        if (push && level > 2) out.push({ t: t + 3.5, d: 0.5, p: guideTone(chordAt(chords, Math.min(len - 0.01, t + beats)), b, centre), v: 0.5 });
        prev = b;
      }
    }
    return out;
  }
  /** On its own: one bar of the theme, a held note, then the bones of the next two bars. */
  function middleAlone(theme, chords, len, beats, centre) {
    const out = [], two = beats * 2;
    for (let u = 0; u * two < len - EPS; u++) {
      const at = u * two, bit = toMiddle(cut(theme, at, at + two), centre);
      if (u % 2 === 0) {
        const say = bit.filter((n) => n.t < beats - EPS).map((n) => ({ ...n, d: Math.min(n.d, beats - n.t) }));
        out.push(...shiftAll(say, at));
        const from = say.length ? say[say.length - 1].p : centre, half = beats === 3 ? 2 : beats / 2;
        const a = guideTone(chordAt(chords, at + beats), from, centre);
        out.push({ t: at + beats, d: half, p: a, v: 0.68 }, { t: at + beats + half, d: beats - half, p: guideTone(chordAt(chords, at + beats + half), a, centre), v: 0.62 });
      } else {
        const bones = bit.filter((n) => onBeat(n.t) && (beats === 3 || mod(n.t, 2) < EPS || n.d >= 1));
        bones.forEach((n, i) => out.push({ ...n, t: n.t + at, d: (i + 1 < bones.length ? bones[i + 1].t : two) - n.t, v: 0.7 }));
        if (!bones.length) out.push({ t: at, d: two, p: guideTone(chordAt(chords, at), centre, centre), v: 0.64 });
      }
    }
    return out.map((n) => ({ ...n, v: Math.max(0.6, n.v) }));
  }

  /* ---------- Accompaniment ---------- */

  function voicing(chord, prev, centre, kind, ext) {
    let iv = chord.iv;
    if (kind === 'power') { let r = 36 + chord.root; if (r > 45) r -= 12; return chord.iv.includes(7) ? [r, r + 7, r + 12] : [r, r + 12]; }
    if (kind === 'rootless' && iv.length > 3) iv = chord.nine ? iv.slice(1).concat(14) : iv.slice(1).concat(12);
    else if (ext && chord.nine) iv = iv.length > 3 ? iv.slice(1).concat(14) : iv.concat(14);
    const pcs = iv.map((i) => mod(i + chord.root, 12)).filter((x, i, a) => a.indexOf(x) === i);
    let best = null;
    for (let low = centre - 11; low <= centre + 3; low++) {
      if (!pcs.includes(mod(low, 12))) continue;
      const v = [low];
      for (let p = low + 1; v.length < pcs.length; p++) if (pcs.includes(mod(p, 12))) v.push(p);
      const mid = sum(v) / v.length;
      const cost = Math.abs(mid - centre) * 0.5 + (prev ? Math.abs(mid - sum(prev) / prev.length) : 0)
        + v.slice(1).filter((p, i) => p - v[i] === 1).length * 1.5;
      if (!best || cost < best.cost) best = { v, cost };
    }
    return best.v;
  }

  /** Steps at which a pattern sounds, with the time until the next one. */
  function hits(pattern, steps) {
    const out = [];
    const p = pattern.slice(0, steps);
    for (let i = 0; i < p.length; i++) {
      if (p[i] === '.' || p[i] === '-') continue;
      let j = i + 1;
      while (j < p.length && (p[j] === '-' || (p[i] === 'x' && p[j] === '.'))) j++;
      out.push({ ch: p[i], t: i / 4, d: p[i] === 's' ? 0.22 : (j - i) / 4 });
    }
    return out;
  }

  /** Moments the tune leans on: long notes, above all those between the beats. */
  function accentsOf(line) {
    const m = [...line].sort((a, b) => a.t - b.t);
    return m.filter((n, i) => n.t >= -EPS && (i + 1 < m.length ? m[i + 1].t - n.t : n.d) >= 0.75).map((n) => Math.round(n.t * 4) / 4);
  }
  /** Move the nearest hit of a pattern onto each accent, or add one, so band and tune land together. */
  function lean(list, accents, bar, beats, free) {
    const out = list.map((h) => ({ ...h })), fixed = new Set();
    for (const a of accents) {
      const t = a - bar * beats;
      if (t < -EPS || t >= beats - EPS) continue;
      const hit = out.find((h) => Math.abs(h.t - t) < EPS);
      if (hit) { fixed.add(hit); continue; }
      const near = out.filter((h) => !fixed.has(h) && h.t > EPS && Math.abs(h.t - t) <= 0.5 + EPS).sort((x, y) => Math.abs(x.t - t) - Math.abs(y.t - t))[0];
      if (near) { near.t = t; fixed.add(near); } else if (free) { const h = { ch: 'x', ...(out[0] && { ch: out[0].ch }), t, d: 1 }; out.push(h); fixed.add(h); }
    }
    out.sort((x, y) => x.t - y.t);
    out.forEach((h, i) => { h.d = Math.min(h.ch === 's' ? 0.22 : Math.max(h.d, 0.25), (i + 1 < out.length ? out[i + 1].t : beats) - h.t); });
    return out.filter((h) => h.d > EPS);
  }

  function playChords(style, chords, bars, beats, centre, level, rand, accents = []) {
    const { r, kind } = style.comp;
    const pats = Array.isArray(r) ? r : [r];
    const out = [];
    let prev = null, first = Math.floor(rand() * pats.length);
    const cache = new Map();
    const voice = (c) => { if (!cache.has(c)) { prev = voicing(c, prev, centre, kind, style.ext); cache.set(c, prev); } return cache.get(c); };
    for (let bar = 0; bar < bars; bar++) {
      let list = hits(pats[(first + bar) % pats.length], beats * 4);
      if (level <= 1 && kind !== 'pick' && kind !== 'alberti' && kind !== 'arp' && kind !== 'ostinato') {
        list = chords.filter((c) => c.t >= bar * beats - EPS && c.t < (bar + 1) * beats - EPS).map((c) => ({ ch: 'x', t: c.t - bar * beats, d: c.d }));
      }
      if (['block', 'rootless', 'strum', 'power', undefined].includes(kind)) list = lean(list, accents, bar, beats, level > 1);
      list.forEach((h, i) => {
        const t = bar * beats + h.t;
        // A chord pushed onto the last eighth belongs to the next chord.
        const c = chordAt(chords, h.t >= beats - 0.5 && kind === 'rootless' ? t + 0.5 : t);
        let v = voice(c);
        const nextChange = chords.find((x) => x.t > t + EPS);
        const d = Math.min(h.d, nextChange && kind !== 'rootless' ? nextChange.t - t : h.d);
        const accent = (h.t === 0 ? 0.08 : 0) + (rand() - 0.5) * 0.08;
        const vel = (h.ch === 's' ? 0.6 : 0.64) + accent;
        const add = (p, dt = 0, dv = 0, dd = d) => out.push({ t: t + dt, d: Math.max(0.1, dd - dt), p, v: vel + dv });
        if (kind === 'pick' || kind === 'alberti' || kind === 'arp') {
          const n = v.length;
          const order = kind === 'pick' ? [0, n - 1, 1, n - 1, 0, n - 1, 1, Math.max(1, n - 2)] : kind === 'alberti' ? [0, n - 1, 1, n - 1] : [...v.keys()];
          const p = v[order[i % order.length]];
          add(p, 0, i % 4 === 0 ? 0.06 : -0.06, kind === 'arp' ? 0.22 : 1);
          if (kind === 'pick' && i % 4 === 0) add(v[0] - 12, 0, 0, 2);
        } else if (kind === 'ostinato') {
          const strong = i % 3 === 0;
          (strong ? v : [v[0], v[v.length - 1]]).forEach((p) => add(p, 0, strong ? 0.1 : -0.1, 0.24));
        } else if (kind === 'octaves') {
          const p = v[[0, 1, 2, 1][i % 4] % v.length]; add(p); add(p + 12, 0, -0.05);
        } else if (kind === 'strum') {
          const up = Math.round(h.t * 4) % 4 === 2;
          const full = [v[0] - 12 + 0, ...v, v[0] + 12].filter((p) => p >= 40);
          (up ? full.slice(-3).reverse() : full).forEach((p, k) => add(p, k * 0.018, up ? -0.1 : 0));
        } else v.forEach((p) => add(p));
      });
    }
    return out;
  }

  function playBass(style, chords, bars, beats, level, rand, accents = []) {
    const out = [];
    const low = (pc) => { let p = 24 + pc; if (p < 28) p += 12; return p; }; // E1 to D#2
    if (style.bass === 'walk' && level > 1) {
      let prev = null;
      for (let b = 0; b < bars * beats; b++) {
        const c = chordAt(chords, b), n = chordAt(chords, b + 1);
        const starts = Math.abs(c.t - b) < EPS;
        const target = b + 1 < bars * beats ? low(n.root) : low(c.root);
        let p;
        if (starts) p = low(c.root) + (prev && prev - low(c.root) > 7 ? 12 : 0);
        else if (n !== c) p = target + (rand() < 0.5 ? 1 : -1) + (prev && prev - target > 7 ? 12 : 0);
        else { const opts = c.iv.map((i) => low(c.root) + i).filter((q) => q !== prev); p = opts[Math.floor(rand() * opts.length)]; }
        out.push({ t: b, d: 0.92, p, v: 0.72 + rand() * 0.12 });
        if (rand() < 0.08) out.push({ t: b + 0.5, d: 0.3, p, v: 0.45 });
        prev = p;
      }
      return out;
    }
    const pat = style.bass === 'walk' || level <= 1 ? 'R---------------' : style.bass;
    for (let bar = 0; bar < bars; bar++) {
      const extra = chords.filter((c) => c.t > bar * beats + EPS && c.t < (bar + 1) * beats - EPS);
      const list = pat[0] === 'R' && !pat.slice(1, beats * 4).replace(/-/g, '') && extra.length
        ? [{ ch: 'R', t: 0, d: extra[0].t - bar * beats }, ...extra.map((c) => ({ ch: 'R', t: c.t - bar * beats, d: c.d }))]
        : lean(hits(pat, beats * 4), accents, bar, beats, false);
      // Never miss a chord that changes inside the bar.
      for (const c of extra) if (!list.some((h) => Math.abs(h.t - (c.t - bar * beats)) < 0.26)) { const t = c.t - bar * beats, before = list.filter((h) => h.t < t).pop(); if (before) before.d = Math.min(before.d, t - before.t); const after = list.find((h) => h.t > t); list.push({ ch: 'R', t, d: Math.min(1, (after ? after.t : beats) - t) }); list.sort((x, y) => x.t - y.t); }
      for (const h of list) {
        const t = bar * beats + h.t, c = chordAt(chords, t), r = low(c.root);
        const third = c.iv[1], fifth = c.iv[2], sev = c.iv[3] || 10;
        const next = low(chordAt(chords, (bar + 1) * beats).root);
        const p = { R: r, x: r, 5: r + fifth > 43 ? r + fifth - 12 : r + fifth, 3: r + third, 6: r + 9, 7: r + sev, 8: r + 12, a: next + (next > r ? -2 : 2) }[h.ch];
        if (h.ch === 'a') {
          // Step into the next bar from a note that belongs to the current chord or a semitone away.
          out.push({ t, d: h.d * 0.9, p: next === r ? r + fifth - 12 : next + (next > r ? -1 : 1), v: 0.66 });
        } else out.push({ t, d: h.d * 0.95, p: Math.max(23, p), v: 0.72 + (h.t === 0 ? 0.1 : 0) + (rand() - 0.5) * 0.06 });
      }
    }
    return out;
  }

  function playArp(arp, chords, bars, beats, centre, rand) {
    const out = [];
    const total = bars * beats;
    let i = 0;
    for (let t = 0; t < total - EPS; t += arp.rate, i++) {
      if (arp.sparse && rand() < 0.35) continue;
      const c = chordAt(chords, t);
      const base = voicing(c, null, centre, 'block');
      const tones = []; for (let o = 0; o < arp.oct; o++) base.forEach((p) => tones.push(p + 12 * o));
      const up = tones.length, cycle = up * 2 - 2, k = i % cycle;
      out.push({ t, d: arp.rate * (arp.sparse ? 2 : 0.9), p: tones[k < up ? k : cycle - k], v: 0.5 + (i % 4 === 0 ? 0.12 : 0) });
    }
    return out;
  }

  const DRUM = { k: 'kick', s: 'snare', h: 'hat', o: 'open', c: 'clap', r: 'ride', p: 'pedal', t: 'rim', a: 'shaker', g: 'conga', b: 'bell', m: 'boom',
    j: 'tambourine', v: 'claves', w: 'wood', u: 'guiro', i: 'bongohi', l: 'bongolo', e: 'timbale', q: 'ting', n: 'snap', d: 'taiko' };
  const LOUD = { X: 0.95, x: 0.72, o: 0.38 };

  function playDrums(style, bars, beats, level, rand, opts) {
    const out = [];
    const pat = level >= 3 ? style.drums.full : style.drums.light;
    const steps = beats * 4;
    for (let bar = 0; bar < bars; bar++) {
      const lastBar = bar === bars - 1;
      const fill = lastBar && opts.fill && steps === 16;
      for (const [key, line] of Object.entries(pat)) {
        for (let i = 0; i < steps; i++) {
          const v = LOUD[line[i]];
          if (!v || (fill && i >= 12 && key !== 'k') || (opts.noKick && key === 'k')) continue;
          const t = bar * beats + i / 4;
          if (style.rolls && key === 'h' && level >= 3 && (i === 6 || i === 14) && rand() < 0.45) {
            const n = rand() < 0.5 ? 3 : 4;
            for (let r = 0; r < n; r++) out.push({ t: t + (r * 0.5) / n, d: 0.1, drum: 'hat', v: v * (0.6 + (0.4 * r) / n) });
            continue;
          }
          out.push({ t, d: 0.2, drum: DRUM[key], v: v * (0.94 + rand() * 0.12) });
        }
      }
      if (fill) {
        const kind = Math.floor(rand() * 3);
        for (let i = 0; i < 4; i++) {
          const soft = style.kit === 'brush' || style.kit === 'soft';
          if (kind === 2 && i === 1) continue;
          const drum = soft || kind === 1 ? 'snare' : i < 2 ? 'snare' : i === 2 ? 'tom1' : 'tom2';
          out.push({ t: bar * beats + 3 + i / 4, d: 0.2, drum, v: (soft ? 0.35 : 0.6) + i * 0.1 });
        }
      }
      if (opts.build && bar >= bars - 2) {
        const dens = lastBar ? 0.25 : 0.5;
        for (let t = 0; t < beats - EPS; t += dens) out.push({ t: bar * beats + t, d: 0.1, drum: 'snare', v: 0.25 + ((bar - bars + 2) * beats + t) / (beats * 2) * 0.6 });
      }
    }
    // A kick under the tune's accents, unless the style lives from an even pulse.
    if (level >= 2 && !opts.even && pat.k) for (const a of opts.accents || []) {
      if (a >= bars * beats - EPS || (opts.fill && a >= bars * beats - 1) || out.some((h) => Math.abs(h.t - a) < 0.2 && /kick|snare|clap|boom/.test(h.drum))) continue;
      out.push({ t: a, d: 0.2, drum: 'kick', v: 0.55 });
    }
    if (opts.crash) out.push({ t: 0, d: 2, drum: 'crash', v: level >= 4 ? 0.8 : 0.55 });
    return out;
  }

  /* ---------- How a style plays the tune ---------- */

  const onBeat = (t) => Math.abs(t - Math.round(t)) < EPS;

  /** Slide notes onto a style's rhythm; no note moves more than half a beat or gets lost. */
  function groove(line, pattern, beats) {
    if (beats !== 4) return line;
    const slots = [...pattern].map((c, i) => (c === 'x' ? i / 4 : -1)).filter((x) => x >= 0), used = new Set();
    return line.map((n) => {
      const bar = Math.floor(n.t / 4 + EPS);
      let best = null;
      for (const b of [bar, bar + 1]) for (const s of slots) {
        const at = b * 4 + s, d = Math.abs(at - n.t);
        if (d <= 0.5 + EPS && !used.has(at) && (!best || d < best.d)) best = { at, d };
      }
      const t = best ? best.at : n.t;
      used.add(t);
      return { ...n, t };
    });
  }

  const FEEL = {
    plain: (l) => l,
    // Land early, the way jazz and bossa players lean into the beat.
    push: (l, p, c) => l.map((n, i) => (n.d >= 1 && onBeat(n.t / 2) && c.rand() < p && (!i || n.t - l[i - 1].t >= 1) ? { ...n, t: n.t - 0.5, d: n.d + 0.5 } : n)),
    approach: (l, p, c) => l.flatMap((n, i) => (i && n.t - l[i - 1].t >= 1 && n.p !== l[i - 1].p && c.rand() < p ? [{ t: n.t - 0.5, d: 0.5, p: n.p + (c.rand() < 0.6 ? -1 : 1), v: n.v * 0.72 }, n] : [n])),
    // Strike long notes again and again.
    drive: (l, p, c) => l.flatMap((n) => (n.d >= 1 && c.rand() < p ? Array.from({ length: Math.round(n.d * 2) }, (_, i) => ({ ...n, t: n.t + i / 2, d: 0.45, v: n.v * (i ? 0.82 : 1) })) : [n])),
    gallop: (l, p, c) => l.flatMap((n) => (n.d >= 1 && c.rand() < p ? Array.from({ length: Math.floor(n.d) }, (_, b) => [[0, 0.45, 1], [0.5, 0.22, 0.75], [0.75, 0.22, 0.8]].map(([t, d, v]) => ({ ...n, t: n.t + b + t, d, v: n.v * v }))).flat() : [n])),
    // Quick notes from just below.
    grace: (l, p, c) => l.flatMap((n) => (n.d >= 0.5 && c.rand() < p ? [{ t: n.t - 0.1, d: 0.1, p: fromStep(toStep(n.p, c.key) + (c.rand() < 0.7 ? -1 : 1), c.key), v: n.v * 0.7 }, n] : [n])),
    bend: (l, p, c) => l.flatMap((n) => (n.d >= 0.5 && c.rand() < p ? [{ t: n.t, d: 0.16, p: n.p - 1, v: n.v * 0.85 }, { ...n, t: n.t + 0.16, d: n.d - 0.16 }] : [n])),
    turn: (l, p, c) => l.flatMap((n) => {
      if (n.d < 1 || c.rand() > p) return [n];
      const s = toStep(n.p, c.key), end = n.t + n.d;
      return [{ ...n, d: n.d - 0.75 }, ...[1, 0, -1].map((k, i) => ({ t: end - 0.75 + i / 4, d: 0.25, p: fromStep(s + k, c.key), v: n.v * 0.8 }))];
    }),
    trill: (l, p, c) => l.flatMap((n) => {
      if (n.d < 1 || c.rand() > p) return [n];
      const up = fromStep(toStep(n.p, c.key) + 1, c.key);
      return [{ ...n, d: 0.125 }, { ...n, t: n.t + 0.125, d: 0.125, p: up, v: n.v * 0.8 }, { ...n, t: n.t + 0.25, d: n.d - 0.25 }];
    }),
    groove: (l, pattern, c, amount) => { const g = groove(l, pattern, c.beats); c.pattern = pattern; return l.map((n, i) => (c.rand() < amount * c.bend ? g[i] : n)); },
    // Fill the holes of the last groove with softer repeats.
    refill: (l, _, c) => { const m = mono(l), slots = [...c.pattern].map((x, i) => (x === 'x' ? i / 4 : -1)).filter((x) => x >= 0); return m.flatMap((n) => [n, ...slots.flatMap((s) => { const b = Math.floor(n.t / 4); return [b * 4 + s, (b + 1) * 4 + s]; }).filter((t) => t > n.t + 0.2 && t < n.t + n.d - 0.2).map((t) => ({ ...n, t, d: 0.4, v: n.v * 0.8 }))]); },
    short: (l, f) => mono(l).map((n) => ({ ...n, d: Math.max(0.2, n.d * f) })),
    legato: (l) => { const m = mono(l); return m.map((n, i) => ({ ...n, d: i + 1 < m.length ? Math.min(4, m[i + 1].t - n.t) : n.d })); },
    octave: (l, p, c) => l.flatMap((n) => (n.d >= 1 && c.rand() < p ? Array.from({ length: Math.round(n.d * 2) }, (_, i) => ({ ...n, t: n.t + i / 2, d: 0.42, p: n.p + (i % 2) * 12, v: n.v * (i % 2 ? 0.75 : 1) })) : [n])),
    echo: (l, up) => l.flatMap((n) => (n.d >= 1 ? [{ ...n, d: 0.45 }, { ...n, t: n.t + 0.5, d: 0.25, p: n.p + up, v: n.v * 0.55 }, { ...n, t: n.t + 0.75, d: 0.25, p: n.p + up, v: n.v * 0.35 }] : [n])),
    // Old game consoles faked chords by racing through their notes.
    arpnotes: (l, p, c) => mono(l).flatMap((n) => {
      if (n.d < 0.9 || c.rand() > p) return [n];
      const ch = chordAt(c.chords, Math.max(0, n.t)), tones = [0, 1, 2].map((i) => (i ? nearTone(n.p + 3 * i + i, ch, 1) : n.p));
      return Array.from({ length: Math.round(n.d * 4) }, (_, i) => ({ ...n, t: n.t + i / 4, d: 0.22, p: tones[i % 3], v: n.v * (i % 3 ? 0.7 : 1) }));
    }),
    thin: (l, p, c) => l.filter((n, i) => !i || (onBeat(n.t / 2) && c.rand() > p * 0.3) || c.rand() > p),
    late: (l, by) => l.map((n) => ({ ...n, t: n.t + by })),
    lilt: (l, p) => l.map((n) => (mod(n.t, 3) === 1 ? { ...n, t: n.t - 0.16 * p, d: n.d + 0.16 * p } : mod(n.t, 3) === 0 ? { ...n, v: Math.min(1, n.v * 1.12) } : n)),
    double: (l) => l,
  };

  function phrase(line, style, c, strength) {
    let out = line.map((n) => ({ ...n }));
    c.bend = strength < 1 ? 0 : 0.75; // how far a style may pull the tune onto its own rhythm
    for (const [name, x, y] of style.feel) {
      const chance = ['push', 'approach', 'drive', 'gallop', 'grace', 'bend', 'turn', 'trill', 'octave', 'arpnotes', 'thin'].includes(name);
      out = FEEL[name](out, chance ? x * strength : x, c, y).sort((a, b) => a.t - b.t);
    }
    return mono(out);
  }

  /** Classical variation: long notes dissolve into running ones around the tune. */
  function vary(line, key, step) {
    return line.flatMap((n) => {
      if (n.d < step * 2 - EPS) return [n];
      const s = toStep(n.p, key), shape = [0, 1, 0, -1, 0, 2, 1, -1];
      return Array.from({ length: Math.round(n.d / step) }, (_, i) => ({ t: n.t + i * step, d: step, p: i % 8 ? fromStep(s + shape[i % 8], key) : n.p, v: n.v * (i ? 0.72 : 1) }));
    });
  }

  const RIFFS = { rock: 'x.x..x.xx.x.....', metal: 'xxx.xx.xxx.x.xx.', latin: 'x..xx.x...x.xx..', chiptune: 'x.x.xx.x.x.xx.x.' };
  /** Two bars of riff on the home note, answered by a few others from the scale. */
  function riff(styleId, bars, key, beats, rand) {
    const pat = RIFFS[styleId] || 'x..x..x.x.x.....', off = key.mode === 'minor' ? [3, 5, 7, 10] : [2, 4, 7, 9];
    const slots = [...pat.slice(0, beats * 4)].map((c, i) => (c === 'x' ? i : -1)).filter((i) => i >= 0);
    const one = slots.map((i, k) => ({ t: i / 4, d: ((slots[k + 1] ?? beats * 4) - i) / 4, up: k && (i % 4 || rand() < 0.3) && rand() < 0.62 ? off[Math.floor(rand() * off.length)] : 0 }));
    const two = one.map((n, k) => (k >= one.length - 3 ? { ...n, up: off[Math.floor(rand() * off.length)] } : n));
    return Array.from({ length: bars }, (_, b) => (b % 2 ? two : one).map((n) => ({ ...n, t: n.t + b * beats }))).flat();
  }

  /** Short replies by the second lead where the tune takes a breath. */
  function replies(line, chords, end, rand) {
    const out = [], m = mono(line);
    m.forEach((n, i) => {
      const next = i + 1 < m.length ? m[i + 1].t : end, room = next - n.t;
      if (room < 1.75 || rand() < 0.15) return;
      const count = room >= 3 ? 5 : 3, step = room >= 3 ? 0.5 : 0.25, dir = rand() < 0.5 ? 1 : -1;
      let p = n.p + (dir > 0 ? -5 : 7), t = next - count * step - (room >= 3 ? 0 : 0.25);
      for (let k = 0; k < count; k++) { p = nearTone(p + dir * 2, chordAt(chords, t), dir); out.push({ t, d: step * 0.9, p, v: 0.55 + k * 0.04 }); t += step; }
    });
    return out;
  }

  /** Bend a phrase to new chords: only strong notes that would clash move. */
  const settle = (line, chords, blues) => line.map((n) => {
    const c = chordAt(chords, Math.max(0, n.t)), iv = mod(n.p - c.root, 12);
    const clash = !c.iv.includes(iv) && (blues ? [1, 5, 8, 11] : c.iv[1] === 4 ? [1, 5, 6, 8, 11] : [1, 6, 8, 11]).includes(iv);
    return clash && (n.d >= 0.75 || (n.d >= 0.5 && onBeat(n.t))) ? { ...n, p: nearTone(n.p, c) } : n;
  });

  const FLAT_KEYS = { major: [5, 10, 3, 8, 1], minor: [2, 7, 0, 5, 10, 3] };
  const SHARPS = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
  const FLATS = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'];
  const spell = (pc, key) => (FLAT_KEYS[key.mode].includes(key.tonic) ? FLATS : SHARPS)[mod(pc, 12)];
  const keyName = (k) => spell(k.tonic, k) + ' ' + k.mode;

  // Comfortable centre for each melody instrument.
  // Keep the melody in front: soft-spoken leads get more level, and styles balanced for loud electric guitar lift every other lead.
  const SOFT = { koto: 1.35, ukulele: 1.3, lute: 1.3, bouzouki: 1.25, oud: 1.15, shamisen: 1.15, twelvestring: 1.2, sitar: 1.15, twang: 0.78, brass: 1.3, mandolin: 1.45, trombone: 1.2, kalimba: 1.2, dulcimer: 1.25, banjo: 1.25, harpsichord: 1.2, pizzicato: 1.3, jazzguitar: 1.15, nylon: 1.2, clarinet: 1.1 };
  // Struck and plucked leads cut through a band without drums by themselves.
  const STRIKES = /piano|harpsi|celesta|harp$|lute|pizz|dulcimer|bell|glock|music|kalimba|handpan|sitar/;
  function leadVol(style, src, inst) {
    const calm = !style.drums && STRIKES.test(inst) ? 0.65 : 1;
    const loud = src.inst.melody === 'leadguitar' && inst !== 'leadguitar' ? 1.75 : inst === 'leadguitar' && src.inst.melody !== 'leadguitar' ? 0.65 : 1;
    return { ...style.vol, melody: (style.vol.melody || 1) * (inst === src.inst.melody ? 1 : SOFT[inst] || 1) * loud * calm };
  }
  const HOME = { xylophone: 79, glockenspiel: 84, celesta: 79, musicbox: 81, tubularbells: 67, toypiano: 77, handpan: 65, sitar: 64, koto: 69, shamisen: 66, ukulele: 71, twelvestring: 66, lute: 65, bouzouki: 67, oud: 60, feltpiano: 69,
    bassoon: 55, englishhorn: 67, recorder: 77, tinwhistle: 79, piccolo: 86, shakuhachi: 70, duduk: 66, sopranosax: 73, baritonesax: 55, flugelhorn: 66, tuba: 50, viola: 67, erhu: 71, solovoice: 69, melodica: 72, harmonium: 66,
    rockorgan: 67, theremin: 74, whistling: 81, tapeflute: 71, whistlesynth: 81, buzzlead: 69,
    clarinet: 67, oboe: 74, horn: 60, trombone: 57, mutedtrumpet: 70, harmonica: 72, panflute: 76, churchorgan: 67, glasspad: 72, synthbrass: 65, bagpipe: 71, marimba: 69, kalimba: 74, steeldrum: 72, harpsichord: 70, pizzicato: 70, mandolin: 74, dulcimer: 71, jazzguitar: 64, twang: 62, honkytonk: 72,
    sax: 65, trumpet: 69, cello: 55, brass: 63, leadguitar: 67, nylon: 67, steelguitar: 67, strings: 71, choir: 67, organ: 69, banjo: 67, accordion: 69, clav: 64, flute: 77, violin: 75, bell: 79, harp: 71 };

  const MIDDLE = 63; // where the middle voice lives: around middle C
  // Leads stay in or near the middle range; only the smallest bells and the piccolo sit a little higher.
  for (const id of Object.keys(HOME)) HOME[id] = Math.min(HOME[id], ['glockenspiel', 'piccolo', 'musicbox'].includes(id) ? 76 : 71);

  const PART = { c: 'chords', p: 'pad', b: 'bass', d: 'drums', a: 'arp', n: 'counter', s: 'answer' };
  const HALFTIME = { light: { k: 'X.........x.....', s: '........X.......', r: 'x...x...x...x...' } };
  HALFTIME.full = HALFTIME.light;

  /** Pick the sections for the requested length. */
  function plan(style, spec, themeBars) {
    let form = style.form.filter((s) => !s.opts.includes('opt') || (spec.length !== 'short' && (themeBars < 16 || spec.length === 'long')));
    if (spec.length === 'long') {
      const at = form.length - 2, cycle = style.harmony === 'blues';
      form = [...form.slice(0, at),
        cycle ? { name: 'Another solo', bars: '12', tune: 'bluessolo', parts: ['c', 'b', 'd'], level: 3, opts: [] } : { name: 'Long solo', bars: '16', tune: 'solo', parts: style.drums ? ['c', 'b', 'd', 'n'] : ['c', 'b', 'p'], level: 3, opts: [] },
        ...form.slice(at)];
    }
    const size = (b) => (b === 'T' ? themeBars : b === '2T' ? Math.min(16, themeBars * 2) : +b);
    return form.map((s) => ({ ...s, bars: size(s.bars) }));
  }

  /**
   * take: { notes: [{p, v (0-127), t, d (seconds)}], click: null | {bpm, beats} }
   * spec: from Styles.readRequest
   * options: { seed, bpm, key, melodyInst }
   */
  function compose(take, spec, options = {}) {
    const src = STYLES[spec.styleId], seed = options.seed || 1;
    const beats = spec.beats || src.beats;
    const style = { ...src, beats, inst: { ...src.inst } };
    const rand = rng(seed);
    const heard = quantise(take, style, spec.tempoScale, beats);
    if (!heard) return null;
    const played = rebar(heard.notes, heard.beats, beats);

    // The style sets the tempo; how fast you played moves it a little. A metronome fixes it.
    const wanted = style.bpm[1] * spec.tempoScale;
    const auto = take.click && take.click.styleId === spec.styleId ? take.click.bpm : take.click ? wanted : clamp(heard.bpm, wanted * 0.93, wanted * 1.07);
    const bpm = Math.round(options.bpm || spec.bpm || auto);

    const found = detectKey(played, spec.mode, beats);
    // Dark styles and sad words read a major tune in its relative minor: same notes, darker chords.
    // Happy words do the opposite for a minor tune.
    const wantsMinor = (style.dark && spec.mode !== 'major') || spec.notes.includes('leans minor');
    const darker = wantsMinor && found.mode === 'major' ? { tonic: mod(found.tonic + 9, 12), mode: 'minor' }
      : spec.notes.includes('leans major') && !wantsMinor && found.mode === 'minor' ? { tonic: mod(found.tonic + 3, 12), mode: 'major' } : found;
    const key = options.key || spec.key || darker;
    let notes = moveToKey(played, found, key);

    // One featured instrument per song. Which one depends on the melody you played; "New arrangement" moves on to the next.
    const pick = take.notes.reduce((h, n) => (h * 31 + n.p) % 9973, 7) + seed - 1;
    const melodyInst = options.melodyInst || spec.melodyInst || style.stars[pick % style.stars.length];
    // And one percussion instrument.
    const shaker = style.perc[pick % style.perc.length];
    const home = HOME[melodyInst] || 68, centre = median(notes.map((n) => n.p));
    if (Math.abs(home - centre) > 7) notes = notes.map((n) => ({ ...n, p: n.p + Math.round((home - centre) / 12) * 12 }));

    const theme = buildTheme(notes, heard.bars, key, beats);
    const themeChords = harmonise(theme.notes, theme.bars, key, style, beats, rand, 'open');
    const homeChords = harmonise(theme.notes, theme.bars, key, style, beats, rng(seed), 'home');
    const blue = style.harmony === 'blues', small = key.mode === 'minor' && !blue;
    const one = small ? 'i' : 'I', four = small ? 'iv' : 'IV';
    const melCentre = median(theme.notes.map((n) => n.p));
    // Backing chords sit below the tune.
    const compCentre = clamp(melCentre - 8, 56, 63);
    const span = (n) => n * beats;
    const repeat = (list, len, total) => Array.from({ length: Math.ceil(total / len) }, (_, i) => shiftAll(list, i * len)).flat().filter((n) => n.t < total - EPS);
    const names = (list, bars, k = key) => fromNames(list, bars, k, style, beats);

    // The first two bars as a loop, with chords of its own.
    const cell = cut(theme.notes, 0, span(2)).length >= 2 ? cut(theme.notes, 0, span(2)) : cut(theme.notes, 0, span(4));
    const loopLine = (bars) => repeat(cell, span(2), span(bars));
    const loopChords = harmonise(loopLine(4), 4, key, style, beats, rand, 'open');

    const form = plan(style, spec, theme.bars);
    const tracks = { melody: [], harmony: [], answer: [], counter: [], chords: [], pad: [], arp: [], bass: [], drums: [], perc: [] };
    const sections = [], allChords = [];
    let bar = 0, lift = 0, told = 0;
    form.forEach((sec, si) => {
      const { name, bars, tune, opts } = sec, len = span(bars), at = span(bar), last = si === form.length - 1;
      const level = clamp(sec.level + (sec.level > 1 ? spec.energy : 0), 1, 4);
      const has = (p) => sec.parts.includes(p) && !spec.without.includes(PART[p]);
      const swell = 0.8 + level * 0.05;
      if (opts.includes('up')) lift += 2;

      let k = key, chords = themeChords, line = [], answer = [], middle = null, quiet = null, raw = false;
      const c = { rand, beats, key: k, chords };
      switch (tune) {
        case 'theme': line = theme.notes; break;
        case 'duet': line = theme.notes; chords = homeChords; break;
        // The melody instrument rests in these three; the middle voice keeps the theme going.
        case 'inner': {
          const all = cut(repeat(theme.notes, span(theme.bars), len), 0, len);
          chords = cut(repeat(themeChords, span(theme.bars), len), 0, len);
          middle = settle(middleAlone(all, chords, len, beats, MIDDLE), chords, blue); break;
        }
        case 'under': middle = toMiddle(theme.notes, MIDDLE); break;
        case 'share': {
          const all = cut(repeat(theme.notes, span(theme.bars), len), 0, len), half = Math.ceil(bars / 2) * beats;
          chords = cut(repeat(themeChords, span(theme.bars), len), 0, len);
          middle = toMiddle(all.filter((n) => n.t < half - EPS), MIDDLE); line = all.filter((n) => n.t >= half - EPS); break;
        }
        case 'legato': line = FEEL.legato(theme.notes); raw = true; break;
        case 'hook': line = repeat(cell, span(2), len).map((n) => ({ ...n, v: n.v * 0.85 })); chords = harmonise(line, bars, key, style, beats, rand, 'open'); break;
        case 'loop': line = loopLine(bars); chords = repeat(loopChords, span(4), len); break;
        case 'slow': case 'slowtail': {
          const half = tune === 'slow' ? len / 2 : span(1);
          const wide = (l) => l.map((n) => ({ ...n, t: n.t * 2, d: n.d * 2 }));
          line = FEEL.legato(wide(cut(theme.notes, 0, half)));
          chords = wide(cut(themeChords, 0, half));
          raw = true;
          break;
        }
        case 'contrast': chords = names(blue ? ['IV', 'IV', 'I', 'I', 'IV', 'IV', 'V', 'V'] : style.bridge[key.mode], bars); line = contrast(theme, chords, bars, key, beats, rand); break;
        case 'solo': chords = repeat(themeChords, span(theme.bars), len); line = solo(theme, chords, bars, key, beats, style, rand); raw = true; break;
        case 'answersolo': chords = repeat(themeChords, span(theme.bars), len); answer = solo(theme, chords, bars, key, beats, style, rand); break;
        case 'trade': chords = repeat(themeChords, span(theme.bars), len); line = cut(solo(theme, chords, bars, key, beats, style, rand), 0, len / 2); quiet = len / 2; raw = true; break;
        case 'call': {
          chords = repeat(themeChords, span(theme.bars), len);
          const other = contrast(theme, chords, bars, key, beats, rand), mine = (n) => mod(n.t, span(4)) < span(2) - EPS;
          line = cut(repeat(theme.notes, span(theme.bars), len), 0, len).filter(mine); answer = other.filter((n) => !mine(n)).map((n) => ({ ...n, v: n.v * 0.95 }));
          break;
        }
        case 'vamp': {
          chords = names([...Array(bars - 1).fill(one), 'V'], bars);
          const mine = (n) => mod(n.t, span(4)) < span(2) - EPS;
          line = settle(loopLine(bars), chords).filter(mine); answer = solo(theme, chords, bars, key, beats, style, rand).filter((n) => !mine(n));
          break;
        }
        case 'vary': line = vary(theme.notes, key, bpm > 104 ? 0.5 : 0.25); chords = homeChords; raw = true; break;
        case 'minor': {
          k = { tonic: key.tonic, mode: small ? 'major' : 'minor' };
          line = theme.notes.map((n) => { const deg = SCALE[key.mode].indexOf(mod(n.p - key.tonic, 12)); return deg < 0 ? n : { ...n, p: n.p + SCALE[k.mode][deg] - SCALE[key.mode][deg] }; });
          chords = harmonise(line, theme.bars, k, style, beats, rand, 'open');
          break;
        }
        case 'aab': case 'bluessolo': {
          // Twelve bars: say it, say it again, answer it.
          chords = names(['I', 'IV', 'I', 'I', 'IV', 'IV', 'I', 'I', 'V', 'IV', 'I', last || si === form.length - 2 ? 'I' : 'V'], 12);
          if (tune === 'bluessolo') line = solo(theme, chords, 12, key, beats, style, rand);
          else {
            const say = cut(theme.notes, 0, span(3)), reply = theme.bars >= 8 ? cut(theme.notes, span(4), span(7)) : say;
            line = settle([...say, ...shiftAll(say, span(4)), ...shiftAll(reply, span(8))], chords, true);
            answer = [3, 7, 11].flatMap((b) => cut(solo(theme, chords, 12, key, beats, style, rand), span(b), span(b + 1)).map((n) => ({ ...n, t: n.t + span(b), v: n.v * 0.8 })));
          }
          break;
        }
        case 'turnaround': chords = names(['I', 'IV', 'I', 'V'], bars); answer = solo(theme, chords, bars, key, beats, style, rand); break;
        case 'riff': chords = names([one], bars); break;
        case 'tease': {
          chords = cut(repeat(themeChords, span(theme.bars), len), 0, len);
          const bit = cut(theme.notes, 0, beats);
          line = Array.from({ length: bars - 1 }, (_, i) => bit.map((n) => ({ ...n, t: n.t + i * beats, v: n.v * (0.55 + i * 0.1) }))).flat();
          chords = harmonise(line, bars, key, style, beats, rand, 'open');
          break;
        }
        case 'hit': chords = names(['V', one], bars); line = settle(cut(theme.notes, 0, beats), chords, blue); break;
        case 'tail': chords = [...cut(homeChords, 0, span(2)), ...shiftAll(names([four, one], 2), span(2))]; line = cut(theme.notes, 0, span(2)).map((n) => ({ ...n, v: n.v * 0.85 })); break;
        default: chords = opts.includes('drone') ? names([one], bars) : style.fx.crackle || style.guide > 0.65 ? repeat(loopChords, span(4), len) : cut(repeat(themeChords, span(theme.bars), len), 0, len);
      }
      if (tune === 'slowtail') chords = [...cut(chords, 0, span(2)), ...shiftAll(names([four, one], 2), span(2))];
      Object.assign(c, { key: k, chords });

      // The first time the tune appears it stays close to what was played.
      if (line.length && !raw) { line = phrase(line, style, c, told ? 1 : 0.6); }
      if (['theme', 'duet', 'legato', 'loop', 'aab'].includes(tune)) told++;

      if (tune === 'tail' || tune === 'slowtail' || tune === 'hit') {
        line = line.filter((n) => n.t < (tune === 'hit' ? beats : span(2)) - EPS);
        const end = chords[chords.length - 1], from = line.length ? line[line.length - 1].p : melCentre;
        let p = from;
        if (tune !== 'hit') { p = nearTone(from, chords[chords.length - 2]); line.push({ t: span(2), d: beats, p, v: 0.62 }); }
        const up = mod(end.root - p, 12);
        line.push({ t: len - beats, d: beats, p: p + (up <= 6 ? up : up - 12), v: tune === 'hit' ? 0.9 : 0.66 });
      }
      if (has('s') && !answer.length) answer = replies(line, chords, len, rand);

      const put = (track, list, gain = 1) => list.forEach((n) => {
        if (quiet !== null && !['drums', 'perc', 'melody'].includes(track) && n.t >= quiet) return;
        tracks[track].push({ ...n, t: n.t + at, v: clamp(n.v * gain, 0.05, 1), ...(n.p === undefined ? {} : { p: n.p + lift }) });
      });
      put('melody', line, swell);
      put('answer', answer.map((n) => ({ ...n, p: n.p + Math.round((Math.min(HOME[style.inst.answer] || 66, 67) - melCentre) / 12) * 12 })), swell);
      if (tune === 'duet' || (told > 1 && line.length && style.feel.some((f) => f[0] === 'double'))) put('harmony', harmonyVoice(line, chords), swell);

      const accents = accentsOf(middle ? [...middle, ...line] : line.length ? line : answer);
      const calm = last ? 1 : level, st = opts.includes('half') ? { ...style, drums: HALFTIME } : style;
      if (tune === 'riff') {
        const r = riff(spec.styleId, bars, key, beats, rand), root = 24 + key.tonic + (key.tonic < 4 ? 12 : 0);
        if (style.comp.kind === 'power') put('chords', r.flatMap((n) => [0, 7, 12].map((i) => ({ t: n.t, d: n.d * 0.9, p: root + 12 + n.up + i, v: 0.72 }))), swell);
        else { put('answer', r.flatMap((n) => [{ t: n.t, d: n.d * 0.6, p: root + 36 + n.up, v: 0.75 }]), swell); if (has('c')) put('chords', playChords(style, chords, bars, beats, compCentre, level, rand), swell); }
        if (has('b')) put('bass', r.map((n) => ({ t: n.t, d: n.d * 0.9, p: root + n.up, v: 0.8 })), swell);
      } else {
        if (has('c')) put('chords', playChords(style, chords, bars, beats, compCentre, calm, rand, accents), swell);
        if (has('b')) put('bass', playBass(style, chords, bars, beats, calm, rand, accents), swell);
      }
      if (has('p')) {
        let pv = null;
        const low = 48 + mod(k.tonic, 12) - (mod(k.tonic, 12) > 7 ? 12 : 0);
        const sound = style.inst.pad || style.inst.counter;
        if (opts.includes('drone')) put('pad', [0, 7, 12].map((i) => ({ t: 0, d: len, p: low + i, v: 0.6 })), swell);
        else if (sound) chords.forEach((ch) => { pv = voicing(ch, pv, compCentre + 2, 'block', style.ext); put('pad', pv.map((p) => ({ t: ch.t, d: ch.d, p, v: 0.55 })), swell); });
      }
      // The middle voice: in front when the melody rests, otherwise moving underneath it.
      if (style.inst.counter && !spec.without.includes('counter')) {
        const own = middle ? middle.map((n) => ({ ...n, v: clamp(n.v * 1.12, 0.6, 0.95), main: true })) : [];
        const from = middle ? (tune === 'share' ? Math.ceil(bars / 2) * beats : len) : 0;
        const under = from < len - EPS && !last && !['hit', 'riff', 'rest', 'tease', 'answersolo', 'turnaround'].includes(tune) && (has('n') || has('c') || has('p')) && line.length
          ? middleUnder(line, cell, chords, len, beats, clamp(melCentre - 5, 58, 64), level, style.middle, k).filter((n) => n.t >= from - EPS) : [];
        put('counter', [...own, ...under], swell);
      }
      if (has('a') && style.inst.arp) put('arp', playArp(style.arp || { rate: 0.5, oct: 1 }, chords, bars, beats, clamp(melCentre - 5, 57, 70), rand), swell);
      const drums = !spec.without.includes('drums') && style.drums;
      if (has('d') && drums) {
        const build = opts.includes('build');
        const beat = playDrums(st, bars, beats, quiet === null ? level : 4, rand, { accents, even: ['house', 'edm', 'disco'].includes(spec.styleId), fill: !build && !last, build, crash: level >= 3 && si > 0 && style.kit !== 'brush' });
        put('drums', tune === 'hit' ? beat.filter((n) => n.t < beats - EPS) : beat);
      }
      if (!spec.without.includes('drums') && !last && tune !== 'hit' && (drums ? has('d') && level > 1 : si > 0 && has('c'))) {
        put('perc', playDrums({ ...style, drums: shaker, rolls: false }, bars, beats, level, rand, {}));
      }
      if (last && drums && (has('d') || tune !== 'hit') && sec.parts.length > 1) {
        const boom = style.kit === 'epic' ? 'boom' : 'crash';
        if (style.kit !== 'lofi') tracks.drums.push({ t: at + len - beats, d: 2, drum: boom, v: tune === 'hit' ? 0.8 : 0.4 });
        tracks.drums.push({ t: at + len - beats, d: 2, drum: 'kick', v: 0.6 });
      }
      chords.forEach((ch) => allChords.push({ t: ch.t + at, d: ch.d, iv: ch.iv, root: mod(ch.root + lift, 12), label: spell(ch.root + lift, k) + SUFFIX[ch.q] }));
      sections.push({ name, bar, bars, level });
      bar += bars;
    });

    tracks.melody = mono(tracks.melody);
    tracks.harmony = mono(tracks.harmony);
    tracks.answer = mono(tracks.answer);
    tracks.counter = mono(tracks.counter);

    // A backing note a semitone from a held melody note moves to a neighbouring chord note, or stays silent.
    const lead = [...tracks.melody, ...tracks.answer, ...tracks.counter.filter((n) => n.main)].filter((n) => n.d >= 0.4).sort((a, b) => a.t - b.t);
    const rubs = (n, p) => { for (const m of lead) { if (m.t >= n.t + n.d) break; if (Math.min(m.t + m.d, n.t + n.d) - Math.max(m.t, n.t) > 0.2 && [1, 11].includes(mod(m.p - p, 12))) return true; } return false; };
    for (const part of ['chords', 'pad', 'arp', 'counter', 'harmony']) {
      tracks[part] = tracks[part].filter((n) => {
        if (!rubs(n, n.p)) return true;
        const c = chordAt(allChords, n.t + 0.01), tones = c.iv.slice(0, 3);
        for (const d of [1, -1, 2, -2, 3, -3, 4, -4]) if (tones.includes(mod(n.p + d - c.root, 12)) && !rubs(n, n.p + d)) {
          if (part !== 'arp' && tracks[part].some((o) => o !== n && Math.abs(o.t - n.t) < 0.05 && o.p === n.p + d)) return false;
          n.p += d; return true;
        }
        return false;
      });
    }

    // Swing and small human timing differences.
    const sw = style.swing, unit = style.swingUnit;
    const swing = (t) => {
      if (!sw) return t;
      const span = unit * 2, k = Math.floor(t / span + EPS), f = (t - k * span) / span, m = 0.5 + sw / (unit === 0.5 ? 1 : 0.5);
      return (k + (f < 0.5 ? (f / 0.5) * m : m + ((f - 0.5) / 0.5) * (1 - m))) * span;
    };
    const end = bar * beats;
    for (const [name, list] of Object.entries(tracks)) {
      const loose = 0.012 * style.human * (name === 'drums' || name === 'perc' ? 0.4 : name === 'bass' ? 0.5 : 1);
      for (const n of list) {
        const a = swing(n.t), b = swing(n.t + n.d);
        n.t = Math.max(0, a + (rand() - 0.5) * loose);
        n.d = Math.max(0.05, b - a);
        if (n.p !== undefined) n.p = clamp(Math.round(n.p), 21, 108);
      }
      list.sort((x, y) => x.t - y.t);
    }
    for (const n of [...tracks.chords, ...tracks.pad, ...tracks.bass, ...tracks.melody, ...tracks.harmony, ...tracks.answer]) if (n.t >= end - beats - 0.1) n.d = beats + 1; // let the last chord ring

    const inst = { ...style.inst, melody: melodyInst, harmony: melodyInst };
    return {
      bpm, beats, key, keyName: keyName(key), foundKey: found, styleId: spec.styleId, styleName: style.name,
      kit: style.kit, fx: style.fx, vol: leadVol(style, src, melodyInst), room: style.room, tone: style.tone, inst, tracks, sections, chords: allChords, bars: bar, length: end,
      played: { bars: heard.bars, bpm: heard.bpm, beats: heard.beats, notes: heard.notes },
      seconds: ((end + 2) * 60) / bpm,
    };
  }

  /* ---------- MIDI file ---------- */

  const GM = {
    xylophone: 13, glockenspiel: 9, celesta: 8, musicbox: 10, tubularbells: 14, toypiano: 10, handpan: 114, sitar: 104, koto: 107, shamisen: 106, ukulele: 24, twelvestring: 25, lute: 24, bouzouki: 25, oud: 24, feltpiano: 0,
    bassoon: 70, englishhorn: 69, recorder: 74, tinwhistle: 78, piccolo: 72, shakuhachi: 77, duduk: 111, sopranosax: 64, baritonesax: 67, flugelhorn: 56, tuba: 58, viola: 41, erhu: 110, solovoice: 53, melodica: 22, harmonium: 20,
    rockorgan: 18, theremin: 80, whistling: 78, tapeflute: 73, whistlesynth: 80, buzzlead: 81,
    marimba: 12, kalimba: 108, steeldrum: 114, harpsichord: 6, pizzicato: 45, mandolin: 25, dulcimer: 15, jazzguitar: 26, twang: 27, honkytonk: 3, slapbass: 36, clarinet: 71, oboe: 68, horn: 60,
    trombone: 57, mutedtrumpet: 59, harmonica: 22, panflute: 75, churchorgan: 19, glasspad: 92, synthbrass: 62, bagpipe: 109, acidbass: 38,
    piano: 0, epiano: 4, housepiano: 1, violin: 40, strings: 48, staccato: 45, cello: 42, flute: 73, sax: 65, trumpet: 56, brass: 61, nylon: 24, steelguitar: 25,
    cleanguitar: 27, leadguitar: 29, powerguitar: 30, organ: 16, vibes: 11, bell: 14, harp: 46, choir: 52, lead: 81, supersaw: 90, pluck: 84, square: 80, chiparp: 80,
    triangle: 80, banjo: 105, accordion: 21, clav: 7, pad: 89, bass: 33, upright: 32, synthbass: 38, sub: 39,
  };
  const GMDRUM = { tambourine: 54, claves: 75, wood: 76, guiro: 73, bongohi: 60, bongolo: 61, timbale: 65, ting: 81, snap: 37, taiko: 43, kick: 36, snare: 38, hat: 42, open: 46, clap: 39, ride: 51, pedal: 44, rim: 37, shaker: 70, conga: 63, bell: 56, boom: 41, crash: 49, tom1: 48, tom2: 45 };
  const TITLES = { melody: 'Melody', harmony: 'Harmony', answer: 'Second lead', counter: 'Middle voice', chords: 'Chords', pad: 'Backdrop', arp: 'Arpeggio', bass: 'Bass', drums: 'Drums', perc: 'Percussion' };

  function toMidi(song) {
    const PPQ = 480;
    const vlq = (n) => { const b = [n & 127]; while ((n >>= 7)) b.unshift((n & 127) | 128); return b; };
    const text = (type, s) => { const b = [...new TextEncoder().encode(s)]; return [0xff, type, ...vlq(b.length), ...b]; };
    const chunk = (id, body) => [...[...id].map((c) => c.charCodeAt(0)), (body.length >>> 24) & 255, (body.length >>> 16) & 255, (body.length >>> 8) & 255, body.length & 255, ...body];
    const track = (events) => {
      events.sort((a, b) => a.t - b.t || a.o - b.o);
      let now = 0; const out = [];
      for (const e of events) { for (const x of vlq(e.t - now)) out.push(x); for (const x of e.b) out.push(x); now = e.t; }
      out.push(0, 0xff, 0x2f, 0);
      return chunk('MTrk', out);
    };
    const us = Math.round(60000000 / song.bpm);
    const SIG = { major: [0, -5, 2, -3, 4, -1, 6, 1, -4, 3, -2, 5], minor: [-3, 4, -1, -6, 1, -4, 3, -2, 5, 0, -5, 2] };
    const parts = [track([
      { t: 0, o: 0, b: text(3, 'Pianola: ' + song.styleName) },
      { t: 0, o: 1, b: [0xff, 0x51, 3, (us >> 16) & 255, (us >> 8) & 255, us & 255] },
      { t: 0, o: 2, b: [0xff, 0x58, 4, song.beats, 2, 24, 8] },
      { t: 0, o: 3, b: [0xff, 0x59, 2, SIG[song.key.mode][song.key.tonic] & 255, song.key.mode === 'minor' ? 1 : 0] },
      ...song.sections.map((s) => ({ t: s.bar * song.beats * PPQ, o: 4, b: text(6, s.name) })),
    ])];
    let ch = 0;
    for (const [name, list] of Object.entries(song.tracks)) {
      if (!list.length) continue;
      const c = name === 'drums' || name === 'perc' ? 9 : ch++;
      const ev = [{ t: 0, o: 0, b: text(3, TITLES[name]) }];
      if (c !== 9) ev.push({ t: 0, o: 1, b: [0xc0 | c, GM[song.inst[name]] || 0] });
      // Same key struck again before release: end the first one in time.
      const until = new Map();
      for (const n of [...list].sort((a, b) => b.t - a.t)) {
        const p = n.drum ? GMDRUM[n.drum] : n.p;
        const a = Math.round(n.t * PPQ);
        const b = Math.max(a + 10, Math.min(Math.round((n.t + n.d) * PPQ), until.has(p) ? until.get(p) - 1 : Infinity));
        until.set(p, a);
        ev.push({ t: a, o: 3, b: [0x90 | c, p, clamp(Math.round(n.v * 115), 1, 127)] }, { t: b, o: 2, b: [0x80 | c, p, 0] });
      }
      parts.push(track(ev));
    }
    return new Uint8Array([...chunk('MThd', [0, 1, 0, parts.length, PPQ >> 8, PPQ & 255]), ...parts.flat()]);
  }

  const api = { compose, toMidi, quantise, extractMelody, detectKey, keyName, spell, TITLES, SCALE };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Composer = api;
})(typeof window !== 'undefined' ? window : globalThis);
