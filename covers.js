/* Record sleeves: colour themes, cover art and the strip of notes. */
(function () {
  //            ground     ink        first      second
  const INKS = {
    pop: ['#f7588c', '#23040f', '#ffe45c', '#fff3f6'], rock: ['#c92d1a', '#fff4ea', '#1c0f0c', '#f6b23c'], metal: ['#1d1f24', '#e8e9ec', '#8d939e', '#c4372b'],
    jazz: ['#1f4fa3', '#f3efe2', '#f0a030', '#0f2550'], bossa: ['#f2b632', '#17332b', '#1d7a5f', '#fff6dc'], latin: ['#ee6338', '#2a0710', '#ffc93c', '#8c1546'],
    lofi: ['#5a4b7c', '#f6e9d8', '#e8a48c', '#352b52'], soul: ['#7a2e1d', '#ffe9c9', '#f09a36', '#d9542b'], trap: ['#2b1648', '#efe6ff', '#9b5cf0', '#e04f8f'],
    house: ['#ffd52e', '#141414', '#2456e6', '#ff6a3d'], edm: ['#1238d6', '#ffffff', '#23d5c8', '#ff4fa0'], synthwave: ['#3a1360', '#ffe7f6', '#ff5fa2', '#ffb347'],
    chiptune: ['#a8c64a', '#12301a', '#3d7a3a', '#e6f2b0'], ambient: ['#bcd9e6', '#17394a', '#7fb3c8', '#f4fafc'], cinematic: ['#12303f', '#f2e6cf', '#e08a3c', '#2f6275'],
    classical: ['#dfd9ee', '#2a2350', '#b3303f', '#8f86bd'], waltz: ['#e6a7b8', '#3c1230', '#a8325c', '#fff0f3'], folk: ['#4a682c', '#fbf7e3', '#e2c04a', '#22381a'],
    country: ['#cf9350', '#2a1608', '#7c2f1c', '#f7e3b8'], reggae: ['#0f6f3c', '#fff6cf', '#f5c52b', '#d3342c'], funk: ['#f08c1d', '#2c0d33', '#7a2a9a', '#ffe27a'],
    disco: ['#c9c4d8', '#221a3d', '#7b4fd6', '#f6579b'], blues: ['#17315f', '#dfe9fb', '#4f8fe0', '#f2c14e'],
  };
  /* Colour themes. `page` is ground, ink and two accents. With `mix`, every cover is repainted
     from those five colours; without it the covers keep their own. Add a theme by adding a line. */
  const THEMES = {
    records: { name: 'Every record its own' },
    gallery: { name: 'Gallery', page: ['#edeff2', '#16181d', '#d8432b', '#5b6474'] },
    night: { name: 'Night', page: ['#161c33', '#e8ecf9', '#ffb454', '#8fa3e8'] },
    riviera: { name: 'Riviera', page: ['#0b6472', '#fff4dc', '#ffd060', '#ff9a70'], mix: ['#0b6472', '#fff4dc', '#ffd060', '#ff8458', '#08303c'] },
    berry: { name: 'Berry', page: ['#5e1239', '#ffe8ee', '#ff8fab', '#ffbf6e'], mix: ['#5e1239', '#ffd9e3', '#ff7f9f', '#ffb45c', '#2a0518'] },
    forest: { name: 'Forest', page: ['#d5e3c8', '#16301d', '#1f6f43', '#a34d12'], mix: ['#d5e3c8', '#16301d', '#2b7a4b', '#e3a62f', '#f6f8ea'] },
    candy: { name: 'Candy', page: ['#ffcfe0', '#3a1053', '#c4246a', '#6a45d8'], mix: ['#ffcfe0', '#3a1053', '#ff5c93', '#7b5cf0', '#ffe76e'] },
  };
  const light = (h) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const contrast = (a, b) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  let theme = 'records';
  try { const saved = localStorage.getItem('pianola-theme'); if (THEMES[saved]) theme = saved; } catch { /* private window */ }
  /** Page colours. The melody gets whichever accent stands out more, or the ink if neither does. */
  function pagePalette(sid) {
    const [g, ink, ...two] = THEMES[theme].page || INKS[sid];
    if (contrast(g, two[0]) < 2.4) two.reverse();
    return [g, ink, contrast(g, two[0]) < 2.4 ? ink : two[0], two[1]];
  }
  /** Cover colours: [ground, ink, first, second]. The ink is always the most readable one. */
  function coverPalette(sid) {
    const { mix } = THEMES[theme];
    if (!mix) return INKS[sid];
    const readable = (g) => mix.filter((c) => c !== g).sort((a, b) => contrast(b, g) - contrast(a, g));
    const grounds = mix.filter((g) => contrast(g, readable(g)[0]) >= 4.5), at = Object.keys(INKS).indexOf(sid);
    const g = grounds[at % grounds.length], [ink, ...rest] = readable(g), turn = Math.floor(at / grounds.length) % 2;
    return [g, ink, rest[turn], rest[1 - turn]];
  }
  const disc = (g, x, y, r, c) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
  const poly = (g, c, ...p) => { g.fillStyle = c; g.beginPath(); p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fill(); };
  // Each cover is drawn on a 100 x 100 square; the title sits in the top 44.
  const ART = {
    pop(g, b, i, x, y) { disc(g, 30, 76, 21, x); disc(g, 66, 70, 17, y); disc(g, 88, 86, 11, i); },
    rock(g, b, i, x, y) { poly(g, x, [0, 100], [0, 72], [38, 58], [30, 74], [70, 50], [58, 76], [100, 54], [100, 100]); poly(g, y, [0, 100], [46, 78], [40, 88], [100, 72], [100, 82], [30, 100]); },
    metal(g, b, i, x, y) { for (let k = 0; k < 9; k++) poly(g, k % 2 ? x : i, [k * 11.6 - 2, 100], [k * 11.6 + 4, 47 + Math.abs(4 - k) * 7], [k * 11.6 + 10, 100]); poly(g, y, [44, 100], [50, 66], [56, 100]); },
    jazz(g, b, i, x, y) { [[0, 50, 16, 30, x], [18, 58, 10, 42, i], [30, 50, 22, 18, y], [30, 70, 10, 30, x], [42, 70, 26, 12, i], [54, 50, 8, 18, x], [70, 56, 14, 44, x], [42, 84, 26, 16, y], [86, 50, 14, 24, i], [86, 76, 14, 24, y]].forEach(([a, c, w, h, f]) => { g.fillStyle = f; g.fillRect(a, c, w, h); }); },
    bossa(g, b, i, x, y) { for (let r = 0; r < 6; r++) { g.beginPath(); g.lineWidth = 5; g.strokeStyle = r % 2 ? i : x; for (let a = -2; a <= 102; a += 2) g.lineTo(a, 54 + r * 9 + Math.sin(a / 7.6) * 5); g.stroke(); } },
    latin(g, b, i, x, y) { for (const [cx, cy, c] of [[24, 74, x], [74, 78, y]]) for (let k = 0; k < 8; k++) { g.save(); g.translate(cx, cy); g.rotate(k * Math.PI / 4); g.fillStyle = c; g.beginPath(); g.ellipse(0, -13, 5, 11, 0, 0, 7); g.fill(); g.restore(); } disc(g, 24, 74, 5, i); disc(g, 74, 78, 5, i); },
    lofi(g, b, i, x, y) { g.fillStyle = y; g.fillRect(16, 48, 68, 46); disc(g, 60, 72, 14, x); g.fillStyle = b; for (let k = 0; k < 9; k++) g.fillRect(16, 50.5 + k * 5, 68, 1.9); g.fillRect(49, 48, 2.4, 46); g.strokeStyle = i; g.lineWidth = 1.6; g.strokeRect(16, 48, 68, 46); },
    soul(g, b, i, x, y) { [44, 34, 24, 14].forEach((r, k) => disc(g, 50, 100, r, [y, x, i, b][k])); },
    trap(g, b, i, x, y) { [18, 30, 9, 38, 22, 12, 33, 16, 26].forEach((h, k) => { g.fillStyle = [x, y, i][k % 3]; g.beginPath(); g.roundRect(4 + k * 10.4, 48, 7, h, [0, 0, 4, 4]); g.fill(); }); },
    house(g, b, i, x, y) { for (let r = 0; r < 3; r++) for (let c = 0; c < 6; c++) disc(g, 10 + c * 16, 57 + r * 16, (c + r) % 4 === 0 ? 7 : 3.4, (c + r) % 4 === 0 ? (r % 2 ? y : x) : i); },
    edm(g, b, i, x, y) { for (let k = 0; k < 17; k++) { const h = 8 + 34 * Math.abs(Math.sin(k * 0.55)); g.fillStyle = k % 5 === 2 ? y : k % 2 ? x : i; g.fillRect(3 + k * 5.6, 73 - h / 2, 3, h); } },
    synthwave(g, b, i, x, y) { g.save(); g.beginPath(); g.arc(50, 78, 26, 0, 7); g.clip(); g.fillStyle = y; g.fillRect(0, 50, 100, 50); g.fillStyle = b; for (let k = 0; k < 5; k++) g.fillRect(0, 72 + k * 5, 100, 1 + k * 0.7); g.restore(); g.fillStyle = x; g.fillRect(0, 92, 100, 8); },
    chiptune(g, b, i, x, y) { ['..1....1..', '...1..1...', '..111111..', '.11.11.11.', '1111111111', '1.111111.1', '1.1....1.1', '...11.11..'].forEach((r, a) => [...r].forEach((c, k) => { if (c === '1') { g.fillStyle = a < 4 ? i : x; g.fillRect(22 + k * 5.6, 50 + a * 5.6, 5.7, 5.7); } })); },
    ambient(g, b, i, x, y) { [46, 36, 27, 18, 9].forEach((r, k) => { g.globalAlpha = 0.35 + k * 0.12; disc(g, 62, 86, r, k % 2 ? x : y); }); g.globalAlpha = 1; },
    cinematic(g, b, i, x, y) { disc(g, 66, 74, 20, x); poly(g, y, [0, 84], [26, 66], [44, 82], [62, 72], [100, 90], [100, 100], [0, 100]); g.fillStyle = i; g.fillRect(27, 60, 1.4, 7); disc(g, 27.7, 58.8, 1.4, i); },
    classical(g, b, i, x, y) { g.lineWidth = 1.1; g.strokeStyle = i; for (let k = 0; k < 5; k++) { g.beginPath(); for (let a = 0; a <= 100; a += 2) g.lineTo(a, 60 + k * 7 + Math.sin(a / 17) * 6); g.stroke(); } [[18, 74, x], [40, 70, y], [60, 67, x], [82, 80, x]].forEach(([a, c, f]) => disc(g, a, c, 5, f)); },
    waltz(g, b, i, x, y) { for (let k = 0; k < 12; k++) { g.save(); g.translate(56, 76); g.rotate(k * 0.52); poly(g, [x, y, i][k % 3], [2, 0], [9 + k * 1.9, -4 - k * 0.5], [9 + k * 1.9, 4 + k * 0.5]); g.restore(); } },
    folk(g, b, i, x, y) { g.strokeStyle = x; g.lineWidth = 1.6; g.beginPath(); g.moveTo(8, 97); g.quadraticCurveTo(50, 84, 92, 54); g.stroke(); for (let k = 0; k < 8; k++) for (const s of [-1, 1]) { const t = k / 8 + 0.06, px = 8 + 84 * t, py = 97 - 26 * t - 17 * t * t; g.save(); g.translate(px, py); g.rotate(-0.5 + s * 0.95); g.fillStyle = s > 0 ? x : i; g.beginPath(); g.ellipse(7, 0, 7, 2.6, 0, 0, 7); g.fill(); g.restore(); } },
    country(g, b, i, x, y) { disc(g, 72, 64, 12, y); poly(g, x, [0, 78], [30, 66], [64, 80], [100, 70], [100, 100], [0, 100]); g.fillStyle = i; for (let k = 0; k < 8; k++) g.fillRect(4 + k * 13, 80, 2.6, 18); g.fillRect(0, 84, 100, 2); g.fillRect(0, 91, 100, 2); },
    reggae(g, b, i, x, y) { [x, y, i].forEach((c, k) => { g.fillStyle = c; g.fillRect(0, 56 + k * 13, 100, 9); }); disc(g, 74, 74, 15, b); disc(g, 74, 74, 10, x); },
    funk(g, b, i, x, y) { [x, y, i, x, y].forEach((c, r) => { g.beginPath(); g.lineWidth = 6.4; g.strokeStyle = c; for (let a = -4; a <= 104; a += 2) g.lineTo(a, 56 + r * 7 + Math.sin(a / 13) * 10 + a * 0.06); g.stroke(); }); },
    disco(g, b, i, x, y) { for (let r = -4; r <= 4; r++) for (let c = -4; c <= 4; c++) { const px = Math.sin(c * 0.36) * Math.cos(r * 0.34) * 25, py = Math.sin(r * 0.34) * 25; g.fillStyle = [x, i, y, '#ffffff', x][(r * 3 + c * 2 + 40) % 5]; g.fillRect(50 + px - 2.2, 74 + py - 2.1, 4.6 * Math.cos(c * 0.33), 4.4 * Math.cos(r * 0.3)); } },
    blues(g, b, i, x, y) { for (let k = 0; k < 12; k++) { g.beginPath(); g.lineWidth = 3.4; g.strokeStyle = k === 7 ? y : k % 3 ? x : i; g.moveTo(5 + k * 8.2, 100); g.bezierCurveTo(5 + k * 8.2, 76, k * 8.2 - 5, 72, 9 + k * 8.2, 48); g.stroke(); } },
  };
  function cover(canvas, id, size) {
    const d = devicePixelRatio || 1, g = canvas.getContext('2d'), [b, i, x, y] = coverPalette(id);
    canvas.width = canvas.height = Math.round(size * d); g.scale((size * d) / 100, (size * d) / 100);
    g.fillStyle = b; g.fillRect(0, 0, 100, 100); g.save(); g.beginPath(); g.rect(0, 0, 100, 100); g.clip();
    if (size < 120) { g.translate(-12, -32); g.scale(1.24, 1.24); } // small covers show the picture only
    ART[id](g, b, i, x, y); g.restore();
  }
  let id = 'pop';
  const cache = LookKit.cached();
  const redraw = () => { const c = document.getElementById('cover'); if (c.clientWidth) cover(c, id, c.clientWidth); };
  addEventListener('resize', redraw);
  function paintPage() {
    const [b, i, x, y] = pagePalette(id), r = document.documentElement.style;
    for (const [k, v] of Object.entries({ bg: b, ink: i, one: x, two: y, sleeve: coverPalette(id)[1] })) r.setProperty('--' + k, v);
    redraw(); requestAnimationFrame(redraw);
  }
  function setTheme(next) {
    theme = next;
    try { localStorage.setItem('pianola-theme', next); } catch { /* private window */ }
    paintPage();
    document.querySelectorAll('#styles button').forEach((b) => cover(b.querySelector('canvas'), b.dataset.id, b.querySelector('canvas').clientWidth || 84));
    document.querySelectorAll('#themes button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.theme === theme));
    window.Pianola?.draw();
  }
  document.addEventListener('DOMContentLoaded', () => {
    const box = document.getElementById('themes'), menu = box.closest('details');
    for (const [key, t] of Object.entries(THEMES)) {
      const b = document.createElement('button'), strip = document.createElement('i');
      b.type = 'button'; b.dataset.theme = key; b.setAttribute('aria-pressed', key === theme);
      const colours = t.mix || t.page || [INKS.pop[0], INKS.jazz[0], INKS.bossa[0], INKS.reggae[0], INKS.trap[0]];
      strip.style.background = `linear-gradient(90deg, ${colours.map((c, i) => `${c} ${(i * 100) / colours.length}% ${((i + 1) * 100) / colours.length}%`).join(', ')})`;
      b.append(strip, t.name); b.onclick = () => setTheme(key); box.append(b);
    }
    document.addEventListener('click', (e) => { if (!menu.contains(e.target)) menu.open = false; });
    menu.addEventListener('keydown', (e) => { if (e.key === 'Escape') { menu.open = false; menu.querySelector('summary').focus(); } });
  });
  window.Look = {
    INKS, THEMES, pagePalette, coverPalette, setTheme,
    onStyle(next) {
      id = next; paintPage();
      document.querySelector(`#styles [data-id="${id}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      window.Pianola?.draw();
    },
    styleButton(b, sid) { const c = document.createElement('canvas'); b.prepend(c); cover(c, sid, 84); },
    seek: (x, y, W, H, song) => (x / W) * song.length,
    paint(g, W, H, m) {
      const [b, i, x, y] = pagePalette(m.styleId);
      if (m.recording) return LookKit.recording(g, W, H, m, i, x);
      if (!m.song) return;
      const s = m.song, k = [LookKit.songId(s), W, H, m.styleId, theme, [...m.muted]].join();
      const img = cache(k, W, H, m.dpr, (c) => {
        const [lo, hi] = LookKit.range(s), dh = s.tracks.drums.length || s.tracks.perc.length ? 12 : 0, step = (H - 12 - dh) / (hi - lo + 1), X = W / s.length;
        // Thin lines where a new part of the song begins.
        c.fillStyle = i; c.globalAlpha = 0.25; for (const q of s.sections.slice(1)) c.fillRect(q.bar * s.beats * X, 0, 1, H);
        const thick = (h) => Math.max(h, Math.min(h * 2.4, step * h * 0.2)); // notes grow with the space
        for (const [t, col, a, h] of [['pad', i, 0.2, 2], ['chords', i, 0.38, 2], ['arp', i, 0.4, 2], ['bass', i, 0.7, 3], ['counter', i, 0.4, 2], ['answer', y, 1, 4], ['harmony', x, 0.8, 3], ['melody', x, 1, 5]]) {
          if (m.muted.has(t)) continue;
          c.fillStyle = col; c.globalAlpha = a;
          for (const n of s.tracks[t]) {
            // The middle voice is bright and thick while it carries your theme, and quiet underneath the melody.
            const size = n.main ? thick(4.5) : thick(h);
            if (t === 'counter') c.globalAlpha = n.main ? 1 : 0.55;
            LookKit.bar(c, n.t * X, 6 + (hi - n.p + 0.5) * step - size / 2, Math.min(n.d, s.length - n.t) * X - 0.5, size, 2);
          }
        }
        c.fillStyle = i; c.globalAlpha = 0.6;
        c.globalAlpha = 0.35; if (!m.muted.has('perc')) for (const n of s.tracks.perc) c.fillRect(n.t * X, H - 1 - 5 * n.v, 1, 5 * n.v);
        c.globalAlpha = 0.6; if (!m.muted.has('drums')) for (const n of s.tracks.drums) if (/kick|snare|boom|clap/.test(n.drum)) c.fillRect(n.t * X, H - 1 - 10 * n.v, 1.4, 10 * n.v);
      });
      g.drawImage(img, 0, 0, W, H);
      g.fillStyle = i; g.fillRect((m.pos / s.length) * W - 1, 0, 3, H);
    },
  };
})();
