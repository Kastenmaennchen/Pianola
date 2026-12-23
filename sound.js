/* All sound is synthesised here: no samples, no downloads.
   The same code plays live and renders the audio file. */
(function (root) {
  const TAU = Math.PI * 2;
  const hz = (p) => 440 * Math.pow(2, (p - 69) / 12);

  let seed = 7;
  const noise = () => { seed = (seed * 16807) % 2147483647; return (seed / 1073741823.5) - 1; };

  /* ---------- Struck and plucked sounds, computed once per pitch ---------- */

  // Sum of decaying partials: [ratio, level, decay per second]
  function partials(rate, secs, f, list, attack = 0.002) {
    const n = Math.floor(rate * secs), out = new Float32Array(n);
    for (const [ratio, amp, dec] of list) {
      const w = (TAU * f * ratio) / rate;
      if (w > Math.PI * 0.9 || amp < 1e-4) continue;
      const k = 2 * Math.cos(w), fall = Math.exp(-dec / rate);
      let a = 0, b = -Math.sin(w), env = amp;
      for (let i = 0; i < n; i++) {
        out[i] += a * env; env *= fall;
        const c = k * a - b; b = a; a = c;
        if (env < 1e-5) break;
      }
    }
    const at = Math.max(1, Math.floor(rate * attack)), rel = Math.floor(rate * 0.05);
    for (let i = 0; i < at; i++) out[i] *= i / at;
    for (let i = 0; i < rel; i++) out[n - 1 - i] *= i / rel;
    return out;
  }

  function piano(rate, f, bright = 1) {
    const list = [], stiff = 0.00035 * Math.pow(f / 261, 0.9);
    const count = Math.min(36, Math.floor(9500 / f));
    for (let n = 1; n <= count; n++) {
      const ratio = n * Math.sqrt(1 + stiff * n * n);
      const amp = Math.abs(Math.sin(Math.PI * n * 0.123)) / Math.pow(n, 1.25 / bright) + (n === 1 ? 0.25 : 0);
      const dec = (0.45 + 0.13 * n) * Math.pow(f / 261, 0.55);
      list.push([ratio * 0.99985, amp * 0.62, dec * 3.2], [ratio * 1.0002, amp * 0.38, dec * 0.75]);
    }
    const out = partials(rate, f < 200 ? 5 : f < 700 ? 3.6 : 2, f, list, 0.0015);
    let lp = 0;
    for (let i = 0; i < rate * 0.03; i++) { lp += (noise() - lp) * 0.12; out[i] += lp * 0.9 * Math.exp(-i / (rate * 0.006)); }
    return out;
  }

  function epiano(rate, f) {
    const n = Math.floor(rate * 3.2), out = new Float32Array(n), w = (TAU * f) / rate;
    for (let i = 0; i < n; i++) {
      const t = i / rate;
      const body = Math.sin(w * i + 1.1 * Math.exp(-t * 3) * Math.sin(w * i));
      const tine = f < 900 ? Math.sin(w * 14 * i) * Math.exp(-t * 22) * 0.14 : 0;
      out[i] = (body * Math.exp(-t * (0.9 + f / 900)) + tine) * Math.min(1, i / 60) * Math.min(1, (n - i) / 2000);
    }
    return out;
  }

  // Plucked string (Karplus-Strong), tuned with a fractional delay.
  function pluck(rate, f, { bright = 0.5, sustain = 0.996, pick = 0.18, secs = 3 }) {
    const n = Math.floor(rate * secs), out = new Float32Array(n);
    const damp = 0.5 * (1 - bright) + 0.02;
    const period = rate / f - damp, len = Math.floor(period), frac = period - len;
    const line = new Float32Array(len + 2);
    let lp = 0;
    for (let i = 0; i < len; i++) { lp += (noise() - lp) * (0.25 + 0.7 * bright); line[i] = lp; }
    const comb = Math.max(1, Math.floor(len * pick)), src = line.slice();
    for (let i = 0; i < len; i++) line[i] = src[i] - 0.8 * src[(i - comb + len) % len];
    const loss = Math.pow(sustain, Math.pow(220 / f, 0.6));
    let pos = 0, y1 = 0; const size = len + 2, buf = new Float32Array(size);
    for (let i = 0; i < n; i++) {
      const a = buf[(pos + size - len) % size], b = buf[(pos + size - len - 1) % size];
      const d = a + (b - a) * frac;
      const y = (d * (1 - damp) + y1 * damp) * loss; y1 = d;
      const v = i < len ? line[i] : y;
      buf[pos] = v; pos = (pos + 1) % size; out[i] = v;
    }
    const rel = Math.floor(rate * 0.05);
    for (let i = 0; i < rel; i++) out[n - 1 - i] *= i / rel;
    return out;
  }

  /** Two sounds on top of each other, a hair apart in pitch: double strings, worn pianos. */
  const pair = (make, r, f, apart, level = 0.8) => { const a = make(r, f), b = make(r, f * apart); for (let i = 0; i < a.length && i < b.length; i++) a[i] += b[i] * level; return a; };
  /** A knock at the start: mallets, picks and slaps. */
  function knock(out, rate, level, tone, fall) { let lp = 0; for (let i = 0; i < rate * fall * 6 && i < out.length; i++) { lp += (noise() - lp) * tone; out[i] += lp * level * Math.exp(-i / (rate * fall)); } return out; }

  /** The rattle of a flat bridge, as on a sitar: loud parts gain overtones. */
  function buzz(out, amount) { let peak = 1e-6, y = 0, x1 = 0; for (const x of out) peak = Math.max(peak, Math.abs(x)); for (let i = 0; i < out.length; i++) { const x = out[i] / peak, z = Math.tanh(x * amount) + 0.35 * Math.abs(Math.tanh(x * amount * 1.5)); y = 0.995 * (y + z - x1); x1 = z; out[i] = y; } return out; }

  const STRUCK = {
    xylophone: (r, f) => knock(partials(r, 0.9, f, [[1, 1, 7], [3, 0.4, 13], [6.1, 0.14, 28]], 0.001), r, 0.5, 0.35, 0.003),
    glockenspiel: (r, f) => partials(r, 2.6, f, [[1, 1, 1.7], [2.76, 0.32, 4.5], [5.4, 0.2, 10], [8.9, 0.06, 20]], 0.001),
    celesta: (r, f) => knock(partials(r, 2, f, [[1, 1, 2.4], [2, 0.08, 4], [4, 0.24, 7], [8.1, 0.05, 16]], 0.003), r, 0.2, 0.1, 0.004),
    musicbox: (r, f) => knock(partials(r, 2.4, f, [[1, 1, 2.2], [1.003, 0.4, 1.9], [3, 0.12, 6], [6.3, 0.3, 9], [11.2, 0.1, 18]], 0.001), r, 0.25, 0.5, 0.002),
    tubularbells: (r, f) => partials(r, 3.6, f, [[0.5, 0.22, 0.9], [1, 0.9, 1], [2, 0.6, 1.4], [3.02, 0.42, 2.2], [4.08, 0.26, 3.4], [5.4, 0.18, 5.5]], 0.002),
    toypiano: (r, f) => knock(partials(r, 1.2, f, [[1, 1, 4.5], [2.94, 0.42, 7], [5.3, 0.25, 13], [7.9, 0.1, 22]], 0.001), r, 0.8, 0.25, 0.004),
    handpan: (r, f) => knock(partials(r, 2.6, f, [[1, 1, 1.7], [1.004, 0.25, 1.5], [2, 0.55, 2.2], [3, 0.34, 3], [4.9, 0.05, 9]], 0.006), r, 0.3, 0.06, 0.006),
    sitar: (r, f) => buzz(pair((a, b) => pluck(a, b, { bright: 0.93, sustain: 0.9975, pick: 0.05, secs: 3 }), r, f, 2.002, 0.22), 3.5),
    koto: (r, f) => pluck(r, f, { bright: 0.8, sustain: 0.9942, pick: 0.045, secs: 2.4 }),
    shamisen: (r, f) => buzz(knock(pluck(r, f, { bright: 0.88, sustain: 0.984, pick: 0.09, secs: 1.3 }), r, 0.8, 0.3, 0.004), 1.6),
    ukulele: (r, f) => pluck(r, f, { bright: 0.5, sustain: 0.9875, pick: 0.27, secs: 1.5 }),
    twelvestring: (r, f) => pair((a, b) => pluck(a, b, { bright: 0.84, sustain: 0.9962, pick: 0.13, secs: 3 }), r, f, 2.003, 0.55),
    lute: (r, f) => pair((a, b) => pluck(a, b, { bright: 0.55, sustain: 0.9905, pick: 0.2, secs: 1.8 }), r, f, 1.002, 0.7),
    bouzouki: (r, f) => pair((a, b) => pluck(a, b, { bright: 0.9, sustain: 0.9945, pick: 0.09, secs: 2.2 }), r, f, 0.9965),
    oud: (r, f) => knock(pluck(r, f, { bright: 0.33, sustain: 0.988, pick: 0.2, secs: 1.6 }), r, 0.4, 0.15, 0.004),
    feltpiano: (r, f) => { const out = piano(r, f, 0.72), c = Math.min(0.6, (TAU * (500 + f * 2)) / r); let lp = 0; for (let i = 0; i < out.length; i++) { lp += (out[i] - lp) * c; out[i] = lp; } return knock(out, r, 0.12, 0.05, 0.012); },
    marimba: (r, f) => knock(partials(r, 1.6, f, [[1, 1, 3.6], [3.93, 0.28, 11], [9.6, 0.09, 30]], 0.002), r, 0.5, 0.1, 0.004),
    kalimba: (r, f) => knock(partials(r, 2, f, [[1, 1, 2.4], [2, 0.1, 4], [5.42, 0.22, 12], [8.9, 0.07, 22]], 0.001), r, 0.35, 0.3, 0.003),
    steeldrum: (r, f) => partials(r, 2, f, [[1, 0.9, 3], [1.004, 0.35, 2.4], [2, 0.7, 3.6], [3.01, 0.3, 5.5], [4.02, 0.16, 8], [6.1, 0.07, 14]], 0.005),
    harpsichord: (r, f) => pair((a, b) => pluck(a, b, { bright: 0.96, sustain: 0.9955, pick: 0.07, secs: 2.4 }), r, f, 2, 0.3),
    pizzicato: (r, f) => knock(pluck(r, f, { bright: 0.28, sustain: 0.972, pick: 0.3, secs: 0.9 }), r, 0.25, 0.08, 0.005),
    mandolin: (r, f) => pair((a, b) => pluck(a, b, { bright: 0.86, sustain: 0.991, pick: 0.12, secs: 1.8 }), r, f, 1.0035),
    dulcimer: (r, f) => knock(pair((a, b) => pluck(a, b, { bright: 0.72, sustain: 0.9972, pick: 0.11, secs: 3 }), r, f, 0.9975), r, 0.3, 0.4, 0.002),
    jazzguitar: (r, f) => pluck(r, f, { bright: 0.2, sustain: 0.9962, pick: 0.32, secs: 2.4 }),
    twang: (r, f) => pluck(r, f, { bright: 0.93, sustain: 0.9968, pick: 0.07, secs: 2.6 }),
    honkytonk: (r, f) => pair((a, b) => piano(a, b, 1.25), r, f, 1.007, 0.9),
    slapbass: (r, f) => knock(pluck(r, f, { bright: 0.88, sustain: 0.9945, pick: 0.06, secs: 1.8 }), r, 0.7, 0.5, 0.003),
    piano: (r, f) => piano(r, f),
    housepiano: (r, f) => piano(r, f, 1.5),
    epiano,
    vibes: (r, f) => partials(r, 3, f, [[1, 1, 1.3], [3.98, 0.25, 4], [9.9, 0.08, 14]], 0.003),
    bell: (r, f) => partials(r, 3.5, f, [[1, 0.9, 1.4], [2, 0.35, 2], [2.76, 0.35, 2.8], [5.4, 0.22, 5], [8.93, 0.1, 9]]),
    harp: (r, f) => pluck(r, f, { bright: 0.35, sustain: 0.996, pick: 0.4, secs: 3 }),
    nylon: (r, f) => pluck(r, f, { bright: 0.42, sustain: 0.994, pick: 0.28, secs: 2.6 }),
    steelguitar: (r, f) => pluck(r, f, { bright: 0.8, sustain: 0.9965, pick: 0.15, secs: 3 }),
    cleanguitar: (r, f) => pluck(r, f, { bright: 0.75, sustain: 0.994, pick: 0.1, secs: 2 }),
    powerguitar: (r, f) => pluck(r, f, { bright: 0.7, sustain: 0.9985, pick: 0.12, secs: 3.5 }),
    leadguitar: (r, f) => pluck(r, f, { bright: 0.65, sustain: 0.9992, pick: 0.2, secs: 4 }),
    banjo: (r, f) => pluck(r, f, { bright: 0.97, sustain: 0.985, pick: 0.06, secs: 1.4 }),
    clav: (r, f) => pluck(r, f, { bright: 0.92, sustain: 0.99, pick: 0.08, secs: 1.2 }),
    bass: (r, f) => pluck(r, f, { bright: 0.45, sustain: 0.996, pick: 0.2, secs: 2.5 }),
    upright: (r, f) => pluck(r, f, { bright: 0.15, sustain: 0.99, pick: 0.35, secs: 1.8 }),
    staccato: (r, f) => {
      const n = Math.floor(r * 0.5), out = new Float32Array(n);
      for (const det of [0.996, 1, 1.0045]) { let ph = Math.abs(noise()); for (let i = 0; i < n; i++) { ph += (f * det) / r; ph -= Math.floor(ph); out[i] += ph * 2 - 1; } }
      let lp = 0, l2 = 0;
      for (let i = 0; i < n; i++) { const t = i / r; const c = Math.min(0.7, ((900 + 4200 * Math.exp(-t * 9)) * TAU) / r); lp += (out[i] - lp) * c; l2 += (lp - l2) * c; out[i] = l2 * Math.min(1, t / 0.012) * Math.exp(-t * 7) * Math.min(1, (n - i) / 400); }
      return out;
    },
  };

  /* ---------- Drums ---------- */

  const KITS = {
    acoustic: { kick: [52, 150, 0.045, 7, 0.35], snare: [185, 0.5, 9, 17], tone: 1 },
    soft: { kick: [58, 110, 0.03, 10, 0.1], snare: [200, 0.35, 12, 22], tone: 0.7 },
    brush: { kick: [60, 100, 0.03, 11, 0.08], snare: [210, 0.12, 14, 13], tone: 0.6 },
    lofi: { kick: [54, 130, 0.04, 8, 0.2], snare: [175, 0.55, 11, 18], tone: 0.5 },
    electro: { kick: [48, 220, 0.03, 6.5, 0.5], snare: [195, 0.45, 12, 14], tone: 1.1 },
    808: { kick: [46, 170, 0.045, 5, 0.3], snare: [190, 0.55, 15, 15], tone: 1.2 },
    epic: { kick: [44, 120, 0.06, 4.5, 0.2], snare: [160, 0.6, 7, 10], tone: 0.8 },
    chip: { kick: [60, 400, 0.03, 12, 0], snare: [220, 0.1, 20, 14], tone: 1.3, chip: true },
  };

  function drum(rate, name, kitName) {
    const kit = KITS[kitName] || KITS.acoustic;
    const make = (secs, fn) => {
      const n = Math.floor(rate * secs), out = new Float32Array(n);
      for (let i = 0; i < n; i++) out[i] = fn(i / rate, i) * Math.min(1, (n - i) / 300);
      return out;
    };
    // Simple high-pass / low-pass noise makers with their own state.
    const hiss = (c) => { let lp = 0; return () => { const x = kit.chip ? Math.sign(noise()) * 0.7 : noise(); lp += (x - lp) * c; return x - lp; }; };
    const soft = (c) => { let a = 0, b = 0; return () => { a += (noise() - a) * c; b += (a - b) * c; return b; }; };
    const sweep = (lo, hi, fall) => { let ph = 0; return (t) => { ph += (lo + (hi - lo) * Math.exp(-t / fall)) / rate; return Math.sin(TAU * ph); }; };
    const metal = (base) => { const fs = [1, 1.342, 1.2312, 1.6532, 1.9523, 2.1523].map((r) => r * base); const h = hiss(0.7); return (t) => { let s = 0; for (const f of fs) s += Math.sin(TAU * f * t) > 0 ? 1 : -1; return h() * 0.6 + s * 0.09; }; };
    let hp = 0, hy = 0;
    const bright = (x, c = 0.55) => { hy = c * (hy + x - hp); hp = x; return hy; };

    switch (name) {
      case 'kick': { const [lo, hi, fall, dec, click] = kit.kick; const s = sweep(lo, hi, fall), h = hiss(0.3); return make(0.7, (t) => Math.tanh(s(t) * 1.6) * Math.exp(-t * dec) * Math.min(1, t * 900) + h() * click * Math.exp(-t * 220)); }
      case 'snare': { const [f, body, d1, d2] = kit.snare; const s = sweep(f, f * 1.7, 0.012), h = hiss(0.35 * kit.tone); return make(0.45, (t) => s(t) * body * Math.exp(-t * d1 * 2) + h() * 0.75 * Math.exp(-t * d2) * Math.min(1, t * (kitName === 'brush' ? 60 : 2000))); }
      case 'clap': { const h = hiss(0.25), b = soft(0.45); return make(0.35, (t) => { const e = t < 0.03 ? Math.exp(-(t % 0.01) * 260) : Math.exp(-(t - 0.03) * 17); return (h() * 0.35 + b() * 1.6) * e; }); }
      case 'hat': { const m = metal(420 * kit.tone); return make(0.09, (t) => bright(m(t)) * Math.exp(-t * 62) * 0.9); }
      case 'pedal': { const m = metal(380 * kit.tone); return make(0.1, (t) => bright(m(t)) * Math.exp(-t * 48) * 0.7 * Math.min(1, t * 400)); }
      case 'open': { const m = metal(410 * kit.tone); return make(0.5, (t) => bright(m(t)) * Math.exp(-t * 9) * 0.8); }
      case 'ride': { const m = metal(530); return make(1.4, (t) => bright(m(t)) * (0.25 * Math.exp(-t * 3) + 0.3 * Math.exp(-t * 40)) + Math.sin(TAU * 3170 * t) * 0.05 * Math.exp(-t * 9)); }
      case 'bell': return make(0.25, (t) => (Math.sign(Math.sin(TAU * 562 * t)) + Math.sign(Math.sin(TAU * 845 * t))) * 0.22 * Math.exp(-t * 17));
      case 'crash': { const m = metal(480), h = hiss(0.5); return make(2.2, (t) => bright(m(t) + h() * 0.6, 0.7) * 0.6 * Math.exp(-t * 2.1)); }
      case 'rim': return make(0.08, (t) => (Math.sin(TAU * 1720 * t) + Math.sin(TAU * 480 * t) * 0.7) * 0.5 * Math.exp(-t * 80));
      case 'shaker': { const h = hiss(0.65); return make(0.12, (t) => h() * 0.7 * Math.min(1, t * 45) * Math.exp(-t * 38)); }
      case 'conga': { const s = sweep(205, 260, 0.02); return make(0.4, (t) => s(t) * 0.8 * Math.exp(-t * 12)); }
      case 'boom': { const s = sweep(52, 95, 0.09), b = soft(0.08); return make(1.8, (t) => Math.tanh(s(t) * 1.4) * Math.exp(-t * 2.6) + b() * 1.6 * Math.exp(-t * 16)); }
      case 'tambourine': { const h = hiss(0.8); return make(0.22, (t) => h() * (0.9 * Math.exp(-t * 34) + 0.25 * Math.exp(-t * 14)) * Math.min(1, t * 500) + (Math.sin(TAU * 7900 * t) + Math.sin(TAU * 9350 * t)) * 0.12 * Math.exp(-t * 20)); }
      case 'claves': return make(0.12, (t) => Math.sin(TAU * 2480 * t) * Math.exp(-t * 48));
      case 'wood': return make(0.12, (t) => (Math.sin(TAU * 890 * t) + 0.4 * Math.sin(TAU * 1710 * t)) * 0.7 * Math.exp(-t * 52));
      case 'guiro': { const h = hiss(0.4); return make(0.2, (t) => h() * (((t * 95) % 1) < 0.4 ? 1 : 0.12) * Math.min(1, t * 30) * Math.exp(-t * 7) * 0.8); }
      case 'bongohi': { const s = sweep(395, 470, 0.012), h = hiss(0.3); return make(0.25, (t) => s(t) * 0.9 * Math.exp(-t * 21) + h() * 0.25 * Math.exp(-t * 190)); }
      case 'bongolo': { const s = sweep(285, 345, 0.014), h = hiss(0.3); return make(0.3, (t) => s(t) * 0.9 * Math.exp(-t * 16) + h() * 0.2 * Math.exp(-t * 190)); }
      case 'timbale': { const s = sweep(330, 372, 0.02), h = hiss(0.4); return make(0.4, (t) => (s(t) * 0.7 + Math.sin(TAU * 735 * t) * 0.25) * Math.exp(-t * 12) + h() * 0.3 * Math.exp(-t * 60)); }
      case 'ting': return make(1.4, (t) => (Math.sin(TAU * 4180 * t) + 0.6 * Math.sin(TAU * 6730 * t) + 0.4 * Math.sin(TAU * 9120 * t)) * 0.4 * Math.exp(-t * 3.6) * Math.min(1, t * 900));
      case 'snap': { const b = soft(0.6), h = hiss(0.35); return make(0.16, (t) => (b() * 1.2 + h() * 0.7 + Math.sin(TAU * 1950 * t) * 0.35) * (t < 0.012 ? 0.35 : 1) * Math.exp(-Math.max(0, t - 0.012) * 55)); }
      case 'taiko': { const s = sweep(68, 118, 0.05), b = soft(0.14); return make(1.1, (t) => Math.tanh(s(t) * 1.5) * Math.exp(-t * 4.6) + b() * 1.4 * Math.exp(-t * 45)); }
      case 'tom1': { const s = sweep(130, 190, 0.05); return make(0.5, (t) => s(t) * 0.85 * Math.exp(-t * 8)); }
      default: { const s = sweep(88, 135, 0.06); return make(0.6, (t) => s(t) * 0.9 * Math.exp(-t * 6.5)); }
    }
  }

  /* ---------- Sample store ---------- */

  const store = new Map();
  function toBuffer(ctx, data, level) {
    let peak = 0, e = 0;
    const head = Math.min(data.length, Math.floor(ctx.sampleRate * 0.4));
    for (let i = 0; i < data.length; i++) peak = Math.max(peak, Math.abs(data[i]));
    for (let i = 0; i < head; i++) e += data[i] * data[i];
    const rms = Math.sqrt(e / head) || 1;
    const g = level ? Math.min(level / rms, 1.6 / peak) : 0.9 / (peak || 1);
    const b = ctx.createBuffer(1, data.length, ctx.sampleRate), ch = b.getChannelData(0);
    for (let i = 0; i < data.length; i++) ch[i] = data[i] * g;
    return b;
  }
  function sample(ctx, inst, p) {
    const root = Math.round(p / 3) * 3, id = inst + root + '@' + ctx.sampleRate;
    if (!store.has(id)) store.set(id, toBuffer(ctx, STRUCK[inst](ctx.sampleRate, hz(root)), 0.22));
    return [store.get(id), Math.pow(2, (p - root) / 12)];
  }
  function drumSample(ctx, name, kit) {
    const id = 'drum' + kit + name + '@' + ctx.sampleRate;
    if (!store.has(id)) store.set(id, toBuffer(ctx, drum(ctx.sampleRate, name, kit)));
    return store.get(id);
  }
  function hall(ctx, secs, dark) {
    const id = 'hall' + secs + '@' + ctx.sampleRate;
    if (!store.has(id)) {
      const n = Math.floor(ctx.sampleRate * secs), b = ctx.createBuffer(2, n, ctx.sampleRate);
      for (let c = 0; c < 2; c++) {
        const d = b.getChannelData(c); let lp = 0;
        for (let i = 0; i < n; i++) { const x = i / n; lp += (noise() - lp) * (dark * (1 - x) + 0.05); d[i] = lp * Math.pow(1 - x, 2.6) * (i < ctx.sampleRate * 0.012 ? i / (ctx.sampleRate * 0.012) : 1); }
      }
      store.set(id, b);
    }
    return store.get(id);
  }
  function hissBuffer(ctx) {
    const id = 'hiss@' + ctx.sampleRate;
    if (!store.has(id)) { const n = ctx.sampleRate * 2, b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = noise(); store.set(id, b); }
    return store.get(id);
  }
  function crackle(ctx) {
    const id = 'crackle@' + ctx.sampleRate;
    if (!store.has(id)) {
      const n = ctx.sampleRate * 6, b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0);
      let lp = 0, pop = 0;
      for (let i = 0; i < n; i++) { lp += (noise() - lp) * 0.2; if (noise() > 0.9997) pop = noise(); pop *= 0.86; d[i] = lp * 0.05 + pop * 0.5; }
      store.set(id, b);
    }
    return store.get(id);
  }

  /* ---------- Held sounds, built from oscillators ---------- */

  // Overtones of real instruments, first harmonic first. HELD can name these instead of a plain waveform.
  const TONES = {
    clarinet: [1, 0.04, 0.72, 0.06, 0.46, 0.1, 0.24, 0.1, 0.12, 0.05, 0.05],
    oboe: [0.5, 0.62, 1, 0.92, 0.6, 0.36, 0.3, 0.2, 0.13, 0.09, 0.06],
    horn: [1, 0.78, 0.44, 0.24, 0.12, 0.07, 0.04, 0.02],
    trombone: [0.8, 1, 0.86, 0.66, 0.48, 0.36, 0.24, 0.17, 0.11, 0.07, 0.05],
    muted: [0.3, 0.42, 0.75, 1, 0.95, 0.85, 0.62, 0.5, 0.36, 0.25, 0.16, 0.1],
    reed: [1, 0.62, 0.84, 0.46, 0.6, 0.34, 0.36, 0.22, 0.2, 0.13, 0.1, 0.07],
    bassoon: [0.45, 0.85, 1, 0.75, 0.5, 0.3, 0.2, 0.13, 0.08, 0.05],
    english: [0.7, 0.9, 1, 0.65, 0.42, 0.24, 0.17, 0.1, 0.06],
    duduk: [1, 0.5, 0.75, 0.4, 0.3, 0.14, 0.1, 0.05],
    soprano: [1, 0.75, 0.6, 0.5, 0.3, 0.22, 0.14, 0.1, 0.06],
    baritone: [0.6, 0.9, 1, 0.8, 0.75, 0.55, 0.45, 0.34, 0.25, 0.17, 0.12, 0.08],
    flugel: [1, 0.72, 0.42, 0.26, 0.15, 0.08, 0.05],
    tuba: [1, 0.85, 0.5, 0.28, 0.14, 0.07],
    voice: [0.75, 0.85, 1, 0.65, 0.3, 0.2, 0.26, 0.2, 0.1, 0.05],
    erhu: [0.8, 0.6, 1, 0.8, 0.45, 0.5, 0.35, 0.24, 0.2, 0.12, 0.08],
    recorder: [1, 0.12, 0.28, 0.05, 0.08, 0.02],
    pipes: [0.7, 0.8, 1, 0.8, 0.75, 0.6, 0.5, 0.42, 0.3, 0.22, 0.16, 0.12],
  };
  const waves = new WeakMap();
  function tone(ctx, name) {
    if (!waves.has(ctx)) waves.set(ctx, {});
    const mine = waves.get(ctx);
    if (!mine[name]) { const h = TONES[name]; mine[name] = ctx.createPeriodicWave(new Float32Array(h.length + 1), Float32Array.from([0, ...h])); }
    return mine[name];
  }

  // waves: [type, detune in cents, level, octave shift]; cut: filter [start, peak, settle] in Hz
  const HELD = {
    violin: { waves: [['sawtooth', -3, 0.5, 0], ['sawtooth', 4, 0.4, 0]], cut: [900, 3400, 2900], a: 0.07, r: 0.14, s: 0.95, vib: [5.6, 13, 0.25], g: 0.3 },
    strings: { waves: [['sawtooth', -9, 0.4, 0], ['sawtooth', 8, 0.4, 0], ['sawtooth', 1, 0.3, 0]], cut: [700, 2600, 2300], a: 0.13, r: 0.35, s: 0.95, vib: [5, 6, 0.3], g: 0.27 },
    cello: { waves: [['sawtooth', -4, 0.5, 0], ['sawtooth', 5, 0.4, 0]], cut: [500, 1500, 1200], a: 0.07, r: 0.2, s: 0.95, vib: [5, 8, 0.3], g: 0.5 },
    brass: { waves: [['sawtooth', -6, 0.5, 0], ['sawtooth', 6, 0.5, 0]], cut: [400, 2600, 1700], a: 0.05, r: 0.13, s: 0.85, vib: [5, 4, 0.4], g: 0.31 },
    trumpet: { waves: [['sawtooth', 0, 0.8, 0], ['square', 2, 0.15, 0]], cut: [600, 3600, 2600], a: 0.028, r: 0.1, s: 0.85, vib: [5.4, 9, 0.3], g: 0.27 },
    sax: { waves: [['sawtooth', 0, 0.6, 0], ['square', -3, 0.35, 0]], cut: [500, 2300, 1700], q: 2.2, a: 0.035, r: 0.1, s: 0.85, vib: [5.2, 13, 0.25], breath: 0.05, g: 0.3 },
    flute: { waves: [['sine', 0, 0.9, 0], ['triangle', 0, 0.35, 0], ['sine', 2, 0.14, 1]], cut: [3000, 5000, 4200], a: 0.05, r: 0.12, s: 0.92, vib: [5.1, 10, 0.25], breath: 0.09, g: 0.44 },
    organ: { waves: [['sine', 0, 0.6, 0], ['sine', 0, 0.4, 1], ['sine', 2, 0.25, 1.585], ['sine', 0, 0.2, 2]], cut: [5000, 5000, 5000], a: 0.008, r: 0.05, s: 1, vib: [6.4, 5, 0], g: 0.35 },
    choir: { waves: [['sawtooth', -11, 0.4, 0], ['sawtooth', 9, 0.4, 0], ['triangle', 0, 0.4, 0]], cut: [600, 1100, 1000], q: 1.6, a: 0.22, r: 0.5, s: 0.95, vib: [4.8, 11, 0.2], g: 0.45 },
    pad: { waves: [['sawtooth', -10, 0.4, 0], ['sawtooth', 10, 0.4, 0], ['triangle', 0, 0.4, -1]], cut: [500, 1500, 1200], a: 0.18, r: 0.5, s: 0.9, g: 0.34 },
    lead: { waves: [['sawtooth', -5, 0.5, 0], ['square', 5, 0.3, 0], ['sawtooth', 0, 0.2, -1]], cut: [900, 4200, 2600], q: 2, a: 0.012, r: 0.16, s: 0.8, vib: [5.4, 9, 0.3], g: 0.26 },
    supersaw: { waves: [['sawtooth', -18, 0.3, 0], ['sawtooth', -7, 0.32, 0], ['sawtooth', 6, 0.32, 0], ['sawtooth', 17, 0.3, 0]], cut: [2500, 7000, 5200], a: 0.008, r: 0.18, s: 0.85, g: 0.24 },
    accordion: { waves: [['sawtooth', -7, 0.35, 0], ['square', 7, 0.3, 0], ['sawtooth', 0, 0.15, 1]], cut: [1600, 3000, 2600], a: 0.04, r: 0.08, s: 0.95, vib: [6, 4, 0.1], g: 0.3 },
    pluck: { waves: [['sawtooth', -5, 0.5, 0], ['square', 6, 0.35, 0]], cut: [4200, 4200, 500], fall: 0.09, q: 2, a: 0.004, r: 0.2, s: 0.18, dec: 0.16, g: 0.4 },
    square: { waves: [['square', 0, 0.6, 0]], cut: [9000, 9000, 9000], a: 0.003, r: 0.03, s: 0.7, dec: 0.1, vib: [6, 8, 0.25], g: 0.24 },
    chiparp: { waves: [['square', 0, 0.5, 0]], cut: [7000, 7000, 7000], a: 0.003, r: 0.03, s: 0.4, dec: 0.06, g: 0.24 },
    triangle: { waves: [['triangle', 0, 1, 0]], cut: [3000, 3000, 3000], a: 0.003, r: 0.03, s: 0.9, g: 0.5 },
    bassoon: { waves: [['bassoon', 0, 0.9, 0]], cut: [700, 2200, 1800], a: 0.04, r: 0.09, s: 0.92, vib: [4.8, 5, 0.4], g: 0.38 },
    englishhorn: { waves: [['english', 0, 0.9, 0]], cut: [900, 3000, 2600], a: 0.05, r: 0.11, s: 0.93, vib: [5.2, 9, 0.3], breath: 0.02, g: 0.36 },
    duduk: { waves: [['duduk', -2, 0.8, 0]], cut: [500, 1700, 1400], a: 0.08, r: 0.18, s: 0.95, vib: [4.9, 17, 0.35], breath: 0.05, scoop: [60, 0.1], g: 0.42 },
    recorder: { waves: [['recorder', 0, 0.9, 0]], cut: [3500, 5500, 5000], a: 0.022, r: 0.06, s: 0.97, vib: [4.6, 4, 0.5], breath: 0.05, g: 0.42 },
    tinwhistle: { waves: [['sine', 0, 0.8, 0], ['sine', 1, 0.3, 1], ['triangle', 0, 0.2, 0]], cut: [5000, 7000, 6500], a: 0.015, r: 0.06, s: 0.95, vib: [5.8, 12, 0.3], breath: 0.07, g: 0.36 },
    piccolo: { waves: [['sine', 0, 0.9, 0], ['sine', 1, 0.2, 1]], cut: [6000, 8000, 7500], a: 0.025, r: 0.07, s: 0.93, vib: [6, 9, 0.2], breath: 0.04, g: 0.36 },
    shakuhachi: { waves: [['sine', 0, 0.9, 0], ['triangle', 0, 0.3, 0]], cut: [2000, 3600, 2900], a: 0.06, r: 0.2, s: 0.88, vib: [4.4, 22, 0.35], breath: 0.3, scoop: [90, 0.12], g: 0.42 },
    whistling: { waves: [['sine', 0, 1, 0]], cut: [6000, 6000, 6000], a: 0.035, r: 0.07, s: 0.95, vib: [5.6, 20, 0.2], breath: 0.06, scoop: [45, 0.06], g: 0.4 },
    tapeflute: { waves: [['triangle', -7, 0.6, 0], ['sine', 6, 0.6, 0]], cut: [1500, 2700, 2100], a: 0.05, r: 0.25, s: 0.85, vib: [3.1, 11, 0.05], breath: 0.1, g: 0.42 },
    sopranosax: { waves: [['soprano', 0, 0.9, 0]], cut: [900, 3800, 3000], q: 1.6, a: 0.03, r: 0.1, s: 0.9, vib: [5.4, 15, 0.25], breath: 0.03, scoop: [35, 0.05], g: 0.36 },
    baritonesax: { waves: [['baritone', 0, 0.9, 0]], cut: [500, 2600, 1900], q: 1.8, a: 0.035, r: 0.09, s: 0.85, vib: [4.8, 8, 0.35], breath: 0.03, g: 0.36 },
    flugelhorn: { waves: [['flugel', 0, 0.9, 0]], cut: [500, 2000, 1600], a: 0.04, r: 0.13, s: 0.9, vib: [5, 8, 0.35], breath: 0.02, g: 0.42 },
    tuba: { waves: [['tuba', 0, 0.9, 0]], cut: [400, 1500, 1100], a: 0.045, r: 0.1, s: 0.86, g: 0.44 },
    viola: { waves: [['sawtooth', -3, 0.5, 0], ['sawtooth', 3, 0.4, 0]], cut: [700, 2200, 1900], a: 0.08, r: 0.16, s: 0.95, vib: [5.2, 11, 0.25], g: 0.42 },
    erhu: { waves: [['erhu', 0, 0.9, 0]], cut: [900, 3200, 2700], q: 1.8, a: 0.06, r: 0.12, s: 0.95, vib: [6, 24, 0.2], scoop: [110, 0.09], g: 0.34 },
    solovoice: { waves: [['voice', -3, 0.6, 0], ['voice', 4, 0.35, 0]], cut: [700, 2400, 2000], a: 0.09, r: 0.2, s: 0.95, vib: [5.3, 21, 0.3], breath: 0.03, scoop: [40, 0.09], g: 0.38 },
    melodica: { waves: [['reed', 0, 0.8, 0], ['square', 3, 0.12, 0]], cut: [1700, 3300, 3000], a: 0.02, r: 0.05, s: 0.95, vib: [5, 3, 0.5], breath: 0.02, g: 0.34 },
    harmonium: { waves: [['reed', -4, 0.45, 0], ['reed', 4, 0.4, 0], ['reed', 0, 0.22, -1]], cut: [1300, 2300, 2100], a: 0.07, r: 0.15, s: 0.97, g: 0.34 },
    rockorgan: { waves: [['sine', 0, 0.5, -1], ['sine', 1, 0.6, 0], ['sine', -1, 0.45, 0.585], ['sine', 0, 0.35, 1], ['square', 0, 0.12, 0], ['sine', 0, 0.2, 2]], cut: [4500, 5200, 4500], a: 0.005, r: 0.04, s: 0.95, vib: [6.8, 11, 0.05], g: 0.3 },
    theremin: { waves: [['sine', 0, 0.9, 0], ['triangle', 0, 0.3, 0], ['sine', 0, 0.12, 1]], cut: [2500, 3500, 3200], a: 0.09, r: 0.2, s: 0.97, vib: [5.8, 34, 0.12], scoop: [160, 0.13], g: 0.4 },
    whistlesynth: { waves: [['sine', 0, 0.7, 0], ['sawtooth', 0, 0.16, 0]], cut: [3500, 4500, 4000], a: 0.012, r: 0.1, s: 0.95, vib: [5.6, 13, 0.25], scoop: [200, 0.05], g: 0.36 },
    buzzlead: { waves: [['sawtooth', 0, 0.6, 0], ['sawtooth', 5, 0.3, 1], ['square', -6, 0.3, -1]], cut: [700, 6000, 2400], fall: 0.2, q: 6, a: 0.006, r: 0.12, s: 0.75, dec: 0.25, g: 0.22 },
    clarinet: { waves: [['clarinet', 0, 0.9, 0]], cut: [900, 3200, 2700], a: 0.04, r: 0.09, s: 0.92, vib: [4.8, 4, 0.4], breath: 0.03, g: 0.4 },
    oboe: { waves: [['oboe', 0, 0.9, 0]], cut: [1500, 4600, 4000], a: 0.035, r: 0.09, s: 0.92, vib: [5.5, 10, 0.25], breath: 0.02, g: 0.36 },
    horn: { waves: [['horn', -4, 0.55, 0], ['horn', 4, 0.5, 0]], cut: [400, 1700, 1300], a: 0.075, r: 0.22, s: 0.92, vib: [4.6, 4, 0.5], g: 0.42 },
    trombone: { waves: [['trombone', 0, 0.9, 0]], cut: [400, 2500, 1700], a: 0.05, r: 0.12, s: 0.88, vib: [5, 7, 0.4], g: 0.38 },
    mutedtrumpet: { waves: [['muted', 0, 0.9, 0]], cut: [1800, 5200, 4300], q: 1.6, a: 0.025, r: 0.08, s: 0.85, vib: [5.6, 11, 0.25], g: 0.34 },
    harmonica: { waves: [['reed', -5, 0.5, 0], ['reed', 6, 0.45, 0]], cut: [1500, 3600, 3000], a: 0.035, r: 0.08, s: 0.92, vib: [5.8, 14, 0.2], breath: 0.03, g: 0.36 },
    panflute: { waves: [['sine', 0, 1, 0], ['triangle', 0, 0.2, 0]], cut: [2500, 4000, 3000], a: 0.03, r: 0.16, s: 0.82, dec: 0.12, vib: [4.6, 9, 0.35], breath: 0.2, g: 0.44 },
    churchorgan: { waves: [['sine', 0, 0.45, -1], ['sine', 3, 0.6, 0], ['sine', -2, 0.45, 1], ['sine', 1, 0.2, 1.585], ['sine', -3, 0.28, 2], ['sine', 2, 0.12, 3]], cut: [7000, 7000, 7000], a: 0.05, r: 0.4, s: 1, g: 0.34 },
    glasspad: { waves: [['sine', -6, 0.6, 0], ['sine', 7, 0.5, 0], ['sine', 4, 0.22, 1], ['triangle', -5, 0.1, 2]], cut: [5000, 6000, 5000], a: 0.3, r: 0.9, s: 0.9, vib: [3.6, 6, 0.2], g: 0.4 },
    synthbrass: { waves: [['sawtooth', -8, 0.45, 0], ['sawtooth', 8, 0.45, 0], ['square', 0, 0.2, -1]], cut: [500, 4600, 2000], fall: 0.18, q: 1.4, a: 0.03, r: 0.16, s: 0.8, g: 0.28 },
    bagpipe: { waves: [['pipes', 0, 0.7, 0], ['pipes', 7, 0.35, 0]], cut: [4000, 4600, 4400], a: 0.015, r: 0.04, s: 1, g: 0.32 },
    acidbass: { waves: [['sawtooth', 0, 0.8, 0], ['sine', 0, 0.35, 0]], cut: [2600, 2600, 320], fall: 0.12, q: 9, a: 0.004, r: 0.05, s: 0.7, dec: 0.18, g: 0.36 },
    synthbass: { waves: [['sawtooth', -4, 0.5, 0], ['square', 4, 0.35, 0], ['sine', 0, 0.5, 0]], cut: [1700, 1700, 380], fall: 0.1, q: 3, a: 0.004, r: 0.06, s: 0.75, dec: 0.2, g: 0.42 },
    sub: { waves: [['sine', 0, 1, 0], ['triangle', 0, 0.22, 0]], cut: [700, 700, 500], a: 0.006, r: 0.12, s: 0.7, dec: 0.6, drop: true, g: 0.62 },
  };

  // Extra gain so different instruments sit at a similar loudness; tuned by measurement.
  const TRIM = {
    violin: 1.6, strings: 1.8, brass: 1.5, trumpet: 1.35, sax: 1.25, flute: 0.55, organ: 0.75, pad: 1.4, lead: 1.7, supersaw: 1.9, accordion: 1.5,
    shakuhachi: 0.52, whistling: 0.6, tinwhistle: 0.65, recorder: 0.58, theremin: 0.52, piccolo: 0.7, tapeflute: 0.75, rockorgan: 0.7, whistlesynth: 0.78, baritonesax: 1.35, erhu: 1.3, melodica: 1.3, solovoice: 1.4,
    harmonium: 1.75, buzzlead: 1.75, bassoon: 1.2, englishhorn: 1.15, viola: 1.2, sopranosax: 1.05, tuba: 0.85, flugelhorn: 0.85,
    oboe: 1.3, mutedtrumpet: 1.65, harmonica: 1.6, panflute: 0.6, churchorgan: 0.68, glasspad: 0.8, synthbrass: 1.7, bagpipe: 1.6, clarinet: 0.85, trombone: 1.15, acidbass: 0.8,
    pluck: 2, square: 1.4, chiparp: 2.4, triangle: 0.75, synthbass: 0.75, sub: 0.6,
  };

  /** Start one note. Returns a function that releases it (used when playing live). */
  function note(ctx, out, inst, t, d, p, v) {
    const vca = ctx.createGain();
    const trim = TRIM[inst] || 1;
    vca.connect(out);
    if (STRUCK[inst]) {
      const [buf, ratio] = sample(ctx, inst, p);
      const src = ctx.createBufferSource(); src.buffer = buf; src.playbackRate.value = ratio;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass';
      lp.frequency.value = Math.min(ctx.sampleRate * 0.45, 700 + hz(p) * 1.5 + 9000 * v * v); lp.Q.value = 0.3;
      src.connect(lp).connect(vca);
      const peak = Math.pow(v, 1.4) * trim;
      vca.gain.setValueAtTime(peak, t);
      src.start(t);
      const rings = { vibes: 0.5, bell: 1.2, harp: 1, piano: 0.12, epiano: 0.12, steelguitar: 0.2, nylon: 0.2, staccato: 0.5, glockenspiel: 0.7, celesta: 0.4, musicbox: 0.6, tubularbells: 1.2, toypiano: 0.15, handpan: 0.6, sitar: 0.35, koto: 0.3, twelvestring: 0.2, lute: 0.12, bouzouki: 0.12, feltpiano: 0.15, ukulele: 0.1, marimba: 0.3, kalimba: 0.4, steeldrum: 0.35, pizzicato: 0.3, mandolin: 0.12, dulcimer: 0.6, jazzguitar: 0.1, twang: 0.15, honkytonk: 0.12 }[inst] || 0.05;
      const release = (at) => { vca.gain.cancelScheduledValues(at); vca.gain.setValueAtTime(peak, at); vca.gain.setTargetAtTime(0, at, rings); src.stop(at + rings * 6 + 0.05); };
      src.onended = () => vca.disconnect();
      if (d !== null) release(t + d);
      return release;
    }
    const h = HELD[inst] || HELD.pad, f = hz(p), a = Math.max(0.003, h.a * (1.25 - v * 0.5));
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = h.q || 0.6;
    const open = (0.55 + v * 0.65), track = Math.pow(2, (p - 60) / 24), top = ctx.sampleRate * 0.45;
    const [c0, c1, c2] = h.cut.map((c) => Math.min(top, c * open * track));
    lp.frequency.setValueAtTime(c0, t);
    if (c1 !== c0) lp.frequency.linearRampToValueAtTime(c1, t + a * 1.3);
    lp.frequency.setTargetAtTime(c2, t + a * 1.3, h.fall || 0.25);
    lp.connect(vca);
    const oscs = h.waves.map(([type, cents, level, oct]) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      if (TONES[type]) o.setPeriodicWave(tone(ctx, type)); else o.type = type;
      o.detune.value = cents;
      // Some players slide up into each note.
      if (h.scoop) { o.detune.setValueAtTime(cents - h.scoop[0], t); o.detune.linearRampToValueAtTime(cents, t + h.scoop[1]); } g.gain.value = level;
      const target = f * Math.pow(2, oct);
      if (h.drop) { o.frequency.setValueAtTime(target * 1.9, t); o.frequency.exponentialRampToValueAtTime(target, t + 0.05); } else o.frequency.value = target;
      o.connect(g).connect(lp); o.start(t);
      return o;
    });
    if (h.vib && (d === null || d > 0.3)) {
      const l = ctx.createOscillator(), g = ctx.createGain();
      l.frequency.value = h.vib[0];
      g.gain.setValueAtTime(0, t); g.gain.setValueAtTime(0, t + h.vib[2]); g.gain.linearRampToValueAtTime(h.vib[1], t + h.vib[2] + 0.3);
      l.connect(g); oscs.forEach((o) => g.connect(o.detune)); l.start(t); oscs.push(l);
    }
    if (h.breath) {
      const n = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), g = ctx.createGain();
      n.buffer = hissBuffer(ctx); n.loop = true; bp.type = 'bandpass'; bp.frequency.value = Math.min(top, f * 2.5); bp.Q.value = 1.2; g.gain.value = h.breath;
      n.connect(bp).connect(g).connect(vca); n.start(t, (p % 7) / 7); oscs.push(n);
    }
    const peak = Math.pow(v, 1.3) * h.g * trim;
    vca.gain.setValueAtTime(0, t);
    vca.gain.linearRampToValueAtTime(peak, t + a);
    vca.gain.setTargetAtTime(peak * h.s, t + a, h.dec || 0.2);
    const release = (at) => {
      // Shape the release from wherever the envelope is.
      const when = Math.max(at, t + a);
      vca.gain.setTargetAtTime(0, when, h.r / 3);
      oscs.forEach((o) => o.stop(when + h.r * 2 + 0.05));
    };
    oscs[0].onended = () => vca.disconnect();
    if (d !== null) release(t + d);
    return release;
  }

  /* ---------- Mixing desk ---------- */

  //          level  pan   reverb delay
  const DESK = {
    melody: [0.95, 0, 0.22, 0.2], harmony: [0.66, 0.22, 0.25, 0.1], answer: [0.7, -0.24, 0.24, 0.15], counter: [0.62, -0.26, 0.28, 0.05],
    chords: [0.3, -0.16, 0.16, 0], pad: [0.3, 0.12, 0.35, 0], arp: [0.34, 0.34, 0.22, 0.25],
    bass: [0.7, 0, 0.02, 0], drums: [0.56, 0, 0.07, 0], perc: [0.44, 0, 0.12, 0],
  };
  const DRUMMIX = { kick: 0.95, snare: 0.62, clap: 0.55, hat: 0.26, pedal: 0.24, open: 0.27, ride: 0.4, bell: 0.3, crash: 0.36, rim: 0.4, shaker: 0.24, conga: 0.5, boom: 1, tom1: 0.6, tom2: 0.65,
    tambourine: 0.46, claves: 0.34, wood: 0.5, guiro: 0.32, bongohi: 0.5, bongolo: 0.55, timbale: 0.42, ting: 0.22, snap: 0.85, taiko: 0.42 };
  const DRUMPAN = { hat: 0.22, open: 0.22, pedal: 0.22, ride: -0.3, crash: -0.25, shaker: 0.35, conga: -0.3, rim: -0.12, bell: 0.3, tom1: 0.15, tom2: -0.2,
    tambourine: 0.38, claves: -0.35, wood: 0.4, guiro: -0.42, bongohi: 0.28, bongolo: 0.12, timbale: -0.22, ting: 0.45, snap: -0.1 };

  function shaper(ctx, drive) {
    const w = ctx.createWaveShaper(), n = 2048, c = new Float32Array(n);
    for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; c[i] = Math.tanh(x * drive); }
    w.curve = c; w.oversample = '2x';
    return w;
  }

  /** Build the desk for one song. levels: {track: 0..1.5}, muted: Set */
  function desk(ctx, song, levels = {}, muted = new Set()) {
    const out = ctx.createGain();
    const glue = ctx.createDynamicsCompressor();
    glue.threshold.value = -16; glue.ratio.value = 2.5; glue.attack.value = 0.02; glue.release.value = 0.2; glue.knee.value = 10;
    const limit = ctx.createDynamicsCompressor();
    limit.threshold.value = -4; limit.ratio.value = 20; limit.attack.value = 0.002; limit.release.value = 0.09; limit.knee.value = 0;
    const master = ctx.createGain(); master.gain.value = 0.62;
    const fx = song.fx || {};
    let into = master;
    // Each style has its own tonal colour and its own room.
    const [low, high] = song.tone || [0, 0], [secs, amount] = song.room || [fx.space ? 3.6 : 1.9, fx.space ? 1.5 : 1];
    const bassEq = ctx.createBiquadFilter(), topEq = ctx.createBiquadFilter();
    bassEq.type = 'lowshelf'; bassEq.frequency.value = 140; bassEq.gain.value = low;
    topEq.type = 'highshelf'; topEq.frequency.value = 3800; topEq.gain.value = high;
    bassEq.connect(topEq).connect(master); into = bassEq;
    if (fx.warm) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 5200; f.connect(bassEq); into = f; }
    master.connect(glue).connect(limit).connect(out).connect(ctx.destination);

    const verb = ctx.createConvolver(); verb.buffer = hall(ctx, secs, fx.space ? 0.4 : 0.5);
    const wet = ctx.createGain(); wet.gain.value = amount; verb.connect(wet).connect(into);
    const echo = ctx.createDelay(2); echo.delayTime.value = Math.min(1.9, (60 / song.bpm) * 0.75);
    const again = ctx.createGain(), dim = ctx.createBiquadFilter(), echoOut = ctx.createGain();
    again.gain.value = 0.34; dim.type = 'lowpass'; dim.frequency.value = 2600; echoOut.gain.value = fx.delay ? 0.9 : 0;
    echo.connect(dim).connect(again).connect(echo); dim.connect(echoOut).connect(into);
    const pump = ctx.createGain(); pump.connect(into);

    const inputs = {}, faders = {};
    for (const [name, [level, pan, rev, del]] of Object.entries(DESK)) {
      const input = ctx.createGain(), fader = ctx.createGain(), p = ctx.createStereoPanner();
      let tail = input;
      const inst = song.inst[name];
      if (inst === 'powerguitar' || inst === 'leadguitar') {
        const pre = ctx.createGain(), sh = shaper(ctx, inst === 'powerguitar' ? 5 : 4), hp = ctx.createBiquadFilter(), cab = ctx.createBiquadFilter(), post = ctx.createGain();
        pre.gain.value = 0.9; hp.type = 'highpass'; hp.frequency.value = 90; cab.type = 'lowpass'; cab.frequency.value = inst === 'powerguitar' ? 3600 : 4200; cab.Q.value = 0.9; post.gain.value = inst === 'powerguitar' ? 0.34 : 0.42;
        input.connect(pre).connect(hp).connect(sh).connect(cab).connect(post); tail = post;
      } else if (name === 'chords' || name === 'pad') {
        // Keep the low end clear for the bass.
        const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 130; input.connect(hp); tail = hp;
      }
      tail.connect(fader); fader.connect(p);
      const base = level * ((song.vol && song.vol[name]) || 1);
      fader.gain.value = muted.has(name) ? 0 : base * (levels[name] ?? 1);
      p.pan.value = pan;
      p.connect(fx.pump && !['drums', 'perc', 'melody'].includes(name) ? pump : into);
      const s = ctx.createGain(); s.gain.value = rev; p.connect(s).connect(verb);
      if (del) { const e = ctx.createGain(); e.gain.value = del; p.connect(e).connect(echo); }
      inputs[name] = input;
      faders[name] = { gain: fader.gain, base };
    }
    const pans = { drums: {}, perc: {} };
    for (const part of ['drums', 'perc']) for (const [d, x] of Object.entries(DRUMPAN)) { const p = ctx.createStereoPanner(); p.pan.value = x; p.connect(inputs[part]); pans[part][d] = p; }

    return {
      out, inputs,
      setLevel(name, level, mute) { faders[name].gain.setTargetAtTime(mute ? 0 : faders[name].base * level, ctx.currentTime, 0.02); },
      crackle(t, until) {
        if (!fx.crackle) return;
        const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = crackle(ctx); s.loop = true; g.gain.value = 0.16; s.connect(g).connect(into); s.start(t); if (until) s.stop(until);
      },
      play(track, n, t, d) {
        if (n.drum) {
          const s = ctx.createBufferSource(), g = ctx.createGain();
          s.buffer = drumSample(ctx, n.drum, song.kit); g.gain.value = Math.pow(n.v, 1.3) * DRUMMIX[n.drum];
          s.connect(g).connect(pans[track][n.drum] || inputs[track]); s.start(t);
          if (fx.pump && n.drum === 'kick') { pump.gain.setValueAtTime(0.35, t); pump.gain.linearRampToValueAtTime(1, t + Math.min(0.3, 24 / song.bpm)); }
        } else note(ctx, inputs[track], song.inst[track], t, d, n.p, n.v);
      },
      close(fade = 0.04) {
        const t = ctx.currentTime;
        out.gain.setValueAtTime(1, t); out.gain.linearRampToValueAtTime(0, t + fade);
        setTimeout(() => out.disconnect(), fade * 1000 + 60);
      },
    };
  }

  /** Every note in the song as one list in time order. */
  function events(song) {
    const all = [];
    for (const [track, list] of Object.entries(song.tracks)) for (const n of list) all.push({ track, n, t: n.t });
    return all.sort((a, b) => a.t - b.t);
  }

  /** Compute the needed samples ahead of time, giving the page room to breathe. */
  async function prepare(ctx, song, onStep) {
    const jobs = new Set();
    for (const { track, n } of events(song)) {
      if (n.drum) jobs.add('d:' + n.drum);
      else if (STRUCK[song.inst[track]]) jobs.add('n:' + song.inst[track] + ':' + Math.round(n.p / 3) * 3);
    }
    let last = performance.now(), i = 0;
    for (const j of jobs) {
      const [k, a, b] = j.split(':');
      if (k === 'd') drumSample(ctx, a, song.kit); else sample(ctx, a, +b);
      i++;
      if (performance.now() - last > 30) { if (onStep) onStep(i / jobs.size); await new Promise((r) => setTimeout(r)); last = performance.now(); }
    }
  }

  async function render(song, levels, muted, rate = 44100) {
    const spb = 60 / song.bpm, secs = song.length * spb + 4;
    const ctx = new OfflineAudioContext(2, Math.ceil(secs * rate), rate);
    await prepare(ctx, song);
    const d = desk(ctx, song, levels, muted);
    d.crackle(0, song.length * spb + 1);
    // Leave out silent parts, and add notes shortly before they sound: a whole song at once is several times slower.
    const list = events(song).filter((e) => !muted || !muted.has(e.track)), step = 2;
    let i = 0;
    const add = (until) => { for (; i < list.length && 0.05 + list[i].t * spb < until; i++) d.play(list[i].track, list[i].n, 0.05 + list[i].t * spb, list[i].n.d * spb); };
    add(step + 0.5);
    for (let t = step; t < secs - 0.1; t += step) ctx.suspend(t).then(() => { add(t + step + 0.5); ctx.resume(); });
    return ctx.startRendering();
  }

  function toWav(buffer) {
    const n = buffer.length, view = new DataView(new ArrayBuffer(44 + n * 4));
    const str = (o, s) => { for (let i = 0; i < s.length; i++) view.setUint8(o + i, s.charCodeAt(i)); };
    str(0, 'RIFF'); view.setUint32(4, 36 + n * 4, true); str(8, 'WAVEfmt '); view.setUint32(16, 16, true);
    view.setUint16(20, 1, true); view.setUint16(22, 2, true); view.setUint32(24, buffer.sampleRate, true); view.setUint32(28, buffer.sampleRate * 4, true);
    view.setUint16(32, 4, true); view.setUint16(34, 16, true); str(36, 'data'); view.setUint32(40, n * 4, true);
    const l = buffer.getChannelData(0), r = buffer.getChannelData(1);
    let peak = 0; for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(l[i]), Math.abs(r[i]));
    const g = peak ? 0.97 / peak : 1;
    for (let i = 0; i < n; i++) { view.setInt16(44 + i * 4, l[i] * g * 32767, true); view.setInt16(46 + i * 4, r[i] * g * 32767, true); }
    return view.buffer;
  }

  root.Sound = { note, desk, events, prepare, render, toWav, STRUCK, HELD, TRIM, DESK, drumSample };
})(window);
