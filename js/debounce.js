(function (KW) {
  'use strict';
  // Each step(raw, cooked, changed, now) follows the QMK file of the same name in quantum/debounce.
  // raw and cooked are arrays of row bitmasks, now is a whole-millisecond timer.
  const each = (rows, cols, f) => { for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) f(r, c, r * cols + c, Math.pow(2, c)); };
  const has = (row, bit) => Math.floor(row / bit) % 2 === 1;
  const put = (arr, r, bit, on) => { if (has(arr[r], bit) !== on) { arr[r] += on ? bit : -bit; return true; } return false; };

  const none = () => (raw, cooked) => { let ch = false; raw.forEach((v, i) => { if (cooked[i] !== v) { cooked[i] = v; ch = true; } }); return ch; };

  function sym_defer_g(rows, cols, ms) {
    let on = false, t = 0;
    return (raw, cooked, changed, now) => {
      let ch = false;
      if (changed) { on = true; t = now; }
      else if (on && now - t >= ms) { raw.forEach((v, i) => { if (cooked[i] !== v) { cooked[i] = v; ch = true; } }); on = false; }
      return ch;
    };
  }
  function sym_defer_pr(rows, cols, ms) {
    const left = new Array(rows).fill(0); let last = 0; const prev = new Array(rows).fill(0);
    return (raw, cooked, changed, now) => {
      let ch = false; const el = now - last; last = now;
      for (let r = 0; r < rows; r++) {
        if (raw[r] !== prev[r]) { left[r] = ms; prev[r] = raw[r]; }
        else if (left[r] > 0) { left[r] -= el; if (left[r] <= 0) { left[r] = 0; if (cooked[r] !== raw[r]) { cooked[r] = raw[r]; ch = true; } } }
      }
      return ch;
    };
  }
  function counters(rows, cols, ms, expire, start) {
    const time = new Array(rows * cols).fill(0), down = new Array(rows * cols).fill(false);
    let need = false, again = false, last = 0;
    return (raw, cooked, changed, now) => {
      let ch = false, updated = false;
      if (need) {
        const el = now - last; last = now; updated = true;
        if (el > 0) {
          need = false; again = false;
          each(rows, cols, (r, c, i, bit) => {
            if (!time[i]) return;
            if (time[i] <= el) { time[i] = 0; const x = expire(raw, cooked, r, bit, down[i]); if (x === 'again') again = true; else if (x) ch = true; }
            else { time[i] -= el; need = true; }
          });
        }
      }
      if (changed || again) {
        if (!updated) last = now;
        again = false;
        each(rows, cols, (r, c, i, bit) => {
          const differs = has(raw[r], bit) !== has(cooked[r], bit);
          const x = start(raw, cooked, r, bit, differs, time[i], down[i]);
          if (x.clear) time[i] = 0;
          if (x.begin) { time[i] = ms; down[i] = has(raw[r], bit); need = true; if (x.now) { put(cooked, r, bit, down[i]); ch = true; } }
        });
      }
      return ch;
    };
  }
  const settle = (raw, cooked, r, bit) => put(cooked, r, bit, has(raw[r], bit));
  const sym_defer_pk = (rows, cols, ms) => counters(rows, cols, ms, settle, (raw, cooked, r, bit, differs, t) => differs ? { begin: !t } : { clear: true });
  const sym_eager_pk = (rows, cols, ms) => counters(rows, cols, ms, () => 'again', (raw, cooked, r, bit, differs, t) => ({ begin: differs && !t, now: true }));
  const asym_eager_defer_pk = (rows, cols, ms) => counters(rows, cols, ms,
    (raw, cooked, r, bit, down) => down ? 'again' : settle(raw, cooked, r, bit),
    (raw, cooked, r, bit, differs, t, down) => differs ? { begin: !t, now: has(raw[r], bit) } : { clear: t > 0 && !down });
  function sym_eager_pr(rows, cols, ms) {
    const lock = new Array(rows).fill(0); let last = 0;
    return (raw, cooked, changed, now) => {
      let ch = false; const el = now - last; last = now;
      for (let r = 0; r < rows; r++) {
        if (lock[r] > 0) lock[r] = Math.max(0, lock[r] - el);
        if (!lock[r] && raw[r] !== cooked[r]) { cooked[r] = raw[r]; lock[r] = ms; ch = true; }
      }
      return ch;
    };
  }
  // ZMK app/module/lib/zmk_debounce: a counter that climbs while the input disagrees and falls while it agrees.
  function zmk(rows, cols, ms, pressMs = ms) {
    const n = new Array(rows * cols).fill(0); let last = null;
    return (raw, cooked, changed, now) => {
      if (last === null) last = now;
      const el = now - last; last = now; let ch = false;
      each(rows, cols, (r, c, i, bit) => {
        const on = has(cooked[r], bit);
        if (has(raw[r], bit) === on) { n[i] = Math.max(0, n[i] - el); return; }
        if (n[i] < (on ? ms : pressMs)) { n[i] += el; return; }
        put(cooked, r, bit, !on); n[i] = 0; ch = true;
      });
      return ch;
    };
  }
  const ALGOS = { sym_defer_g, sym_defer_pr, sym_defer_pk, sym_eager_pr, sym_eager_pk, asym_eager_defer_pk };
  const make = (name, rows, cols, ms) => ms <= 0 ? none() : ALGOS[name](rows, cols, ms);
  KW.debounce = { ALGOS, make, zmk, has };
})(globalThis.KW = globalThis.KW || {});
if (typeof module !== 'undefined') module.exports = globalThis.KW;
