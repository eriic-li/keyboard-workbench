(function (KW) {
  'use strict';
  const C = { c1: '#f0c94a', c2: '#4fc4dc', c3: '#f083ab', c4: '#7bd080', grid: '#24292d', dim: '#949ba2', text: '#d8dbdd', bad: '#ff6a55' };
  const { K } = KW.circuit;
  const valueAt = (tr, t) => { let v = false; for (const e of tr) { if (e[0] > t) break; v = e[1]; } return v; };
  KW.drawScope = function (cv, sim, key, o) {
    const dpr = window.devicePixelRatio || 1, W = cv.clientWidth, H = cv.clientHeight; if (!W || !H) return;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    const L = 108, R = 12, B = 18, win = o.win * 1000, tr = sim.traces[key];
    let t0 = null;
    const last = down => { const a = tr.contact; let edge = null; for (let i = a.length - 1; i > 0; i--) { if (a[i][1] === down && (i < 2 || a[i][0] - a[i - 1][0] > 15000 || (a[i - 1][0] === 0))) { edge = a[i][0]; break; } } return edge; };
    if (o.trig === 'roll') t0 = sim.t - win; else { const p = o.trig === 'press' ? sim.latestFor(key) && sim.latestFor(key).t0 : last(false); if (p !== null && p !== undefined) t0 = p - win * .08; }
    const X = t => L + (t - t0) / win * (W - L - R);
    g.font = '11px "SF Mono", Menlo, monospace'; g.textBaseline = 'middle';
    g.strokeStyle = C.grid; g.lineWidth = 1; g.beginPath();
    for (let i = 0; i <= 10; i++) { const x = Math.round(L + i * (W - L - R) / 10) + .5; g.moveTo(x, 0); g.lineTo(x, H - B); } g.stroke();
    const lanes = [['Contact', C.c1, 'a', 2.3], ['Pin reads', C.c2, tr.raw, 1], ['Debounced', C.c3, tr.cooked, 1], ['Computer', C.c4, tr.usb, 1]];
    if (o.compare) for (const n of ['sym_defer_g', 'sym_defer_pk', 'asym_eager_defer_pk', 'zmk']) lanes.splice(-1, 0, [{ sym_defer_g: 'sym_defer_g', sym_defer_pk: 'sym_defer_pk', asym_eager_defer_pk: 'asym_eager…', zmk: 'ZMK default' }[n], '#b98aa0', tr.alt[n] || [[0, false]], .85]);
    const total = lanes.reduce((s, l) => s + l[3], 0), u = (H - B) / total; let y = 0;
    if (t0 === null) { g.fillStyle = C.dim; g.font = '14px "Helvetica Neue", Arial, sans-serif'; g.textAlign = 'center'; g.fillText('Press a key', L + (W - L - R) / 2, (H - B) / 2); g.textAlign = 'left'; g.font = '11px "SF Mono", Menlo, monospace'; }
    const end = t0 === null ? 0 : Math.min(sim.t, t0 + win), press = sim.latestFor(key);
    for (const [name, col, data, h] of lanes) {
      const top = y + u * h * .2, bot = y + u * h * .86; y += u * h;
      g.fillStyle = col; g.fillText(name, 10, (top + bot) / 2);
      if (data === 'a') {
        const V = v => bot - v / 5.3 * (bot - top);
        g.fillStyle = C.dim; g.fillText('5 V', L - 30, V(5)); g.fillText('0 V', L - 30, V(0));
        g.strokeStyle = '#5b636a'; g.setLineDash([4, 4]); g.beginPath(); g.moveTo(L, V(K.V_FALL)); g.lineTo(W - R, V(K.V_FALL)); g.stroke(); g.setLineDash([]);
        if (o.adv) { g.fillText('1.55 V', L - 48, V(K.V_FALL)); }
        if (t0 === null) continue;
        const f = sim.faults.keys[key] || {}, tau = K.R_PULLUP * K.C_LINE * 1e6, low = sim.w.wiring === 'direct' || f.diode === 'bridged' ? .02 : .49;
        g.strokeStyle = col; g.lineWidth = 1.7; g.beginPath();
        const n = Math.ceil(W - L - R), raw = tr.contact; let i = 0; while (i < raw.length - 1 && raw[i + 1][0] <= t0) i++;
        const closedV = t => { if (f.sw !== 'cold') return low; const r = sim.cold(key + 1, t); return low + (5 - low) * r / (r + K.R_PULLUP); };
        let first = true; const line = (t, v) => { if (first) g.moveTo(X(t), V(v)); else g.lineTo(X(t), V(v)); first = false; };
        for (let s = i; s < raw.length && raw[s][0] <= end; s++) {
          const a = Math.max(raw[s][0], t0), b = Math.min(s + 1 < raw.length ? raw[s + 1][0] : end, end);
          if (b < a) continue;
          if (raw[s][1]) { const m = f.sw === 'cold' ? Math.max(2, Math.ceil((b - a) / 400)) : 1; for (let q = 0; q <= m; q++) line(a + (b - a) * q / m, closedV(a + (b - a) * q / m)); }
          else { const from = s && raw[s][0] >= t0 ? closedV(a) : 5; line(a, from); for (const m of [.5, 1, 2, 4, 9]) if (a + tau * m < b) line(a + tau * m, 5 + (from - 5) * Math.exp(-m)); line(b, 5 + (from - 5) * Math.exp(-(b - a) / tau)); }
        }
        g.stroke();
      } else {
        g.strokeStyle = '#2f353a'; g.lineWidth = 1; g.beginPath(); g.moveTo(L, bot + .5); g.lineTo(W - R, bot + .5); g.stroke();
        if (t0 === null) continue;
        let v = valueAt(data, t0); g.strokeStyle = col; g.lineWidth = 1.8; g.beginPath(); g.moveTo(L, v ? top : bot); let rise = null;
        for (const e of data) if (e[0] > t0 && e[0] <= end) { const x = X(e[0]); g.lineTo(x, v ? top : bot); v = e[1]; g.lineTo(x, v ? top : bot); if (v && rise === null) rise = e[0]; }
        g.lineTo(X(end), v ? top : bot); g.stroke();
        if (o.trig === 'press' && rise !== null && press) { g.fillStyle = C.text; const s = '+' + ((rise - press.t0) / 1000).toFixed(1) + ' ms', x = X(rise) + 6; g.fillStyle = '#101214'; g.fillRect(x - 2, (top + bot) / 2 - 7, g.measureText(s).width + 4, 14); g.fillStyle = C.text; g.fillText(s, x, (top + bot) / 2); }
      }
    }
    g.fillStyle = C.dim; g.fillText(`${o.win / 10} ms per square`, L, H - 8);
  };
})(globalThis.KW);
