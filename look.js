/* Helpers shared by the designs. */
window.LookKit = {
  /** Draw something expensive once and reuse it until its key changes. */
  cached() {
    let key = '', canvas = null;
    return (k, W, H, dpr, draw) => {
      if (k !== key || !canvas) {
        key = k; canvas = document.createElement('canvas'); canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
        const g = canvas.getContext('2d'); g.scale(dpr, dpr); draw(g);
      }
      return canvas;
    };
  },
  songId: (() => { const ids = new WeakMap(); let n = 0; return (s) => { if (!ids.has(s)) ids.set(s, ++n); return ids.get(s); }; })(),
  range(song, tracks = Object.keys(song.tracks)) {
    let lo = 127, hi = 0;
    for (const t of tracks) if (t !== 'drums' && t !== 'perc') for (const n of song.tracks[t]) { lo = Math.min(lo, n.p); hi = Math.max(hi, n.p); }
    return lo > hi ? [48, 72] : [lo, hi];
  },
  bar(g, x, y, w, h, r = h / 2) { g.beginPath(); g.roundRect(x, y, Math.max(w, 1.5), h, Math.min(r, h / 2, Math.max(w, 1.5) / 2)); g.fill(); },
  /** Notes flowing left from a fixed line while you record. */
  recording(g, W, H, m, note, line) {
    const ppb = Math.max(24, W / 26), head = W * 0.82, s = m.rec.bpm / 60, ns = m.rec.notes;
    if (ns.length) {
      const ps = ns.map((n) => n.p), lo = Math.min(...ps) - 7, hi = Math.max(...ps) + 7, step = Math.min(18, (H - 40) / (hi - lo)), h = Math.max(6, step * 0.85);
      g.fillStyle = note;
      for (const n of ns) { const d = (n.d || (performance.now() - n.on) / 1000) * s; this.bar(g, head + (n.t * s - m.pos) * ppb, H / 2 - (n.p - (lo + hi) / 2) * step - h / 2, d * ppb, h); }
    }
    g.fillStyle = line; g.fillRect(head, 16, 3, H - 32);
  },
};
