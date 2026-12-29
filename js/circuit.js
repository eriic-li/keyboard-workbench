(function (KW) {
  'use strict';
  // Every value here comes from the ATmega32U4 datasheet (7766F, sections 29.2 and 30.7)
  // or the common 1N4148 SPICE model, except C_LINE, which is a typical guess for a hand-size board.
  const K = { VCC: 5, R_PULLUP: 35000, R_DRIVE: 25, V_FALL: 1.55, V_RISE: 1.58, VIL_MAX: 0.9, VIH_MIN: 1.9, C_LINE: 100e-12, IS: 2.52e-9, NVT: 1.752 * 0.02585, R_CONTACT: 0.1, G_MIN: 1e-9 };
  const VCRIT = K.NVT * Math.log(K.NVT / (Math.SQRT2 * K.IS));

  function limitJunction(vnew, vold) {
    if (vnew > VCRIT && Math.abs(vnew - vold) > 2 * K.NVT) {
      if (vold > 0) {
        const a = 1 + (vnew - vold) / K.NVT;
        return a > 0 ? vold + K.NVT * Math.log(a) : VCRIT;
      }
      return K.NVT * Math.log(vnew / K.NVT);
    }
    return vnew;
  }

  // pins[i]: {mode:'low'|'high'|'pullup'|'float'}; net i is wired to pin i through pinR[i] ohms.
  // branches: {a, b, r, diode:'ab'|'ba'|null, key}; a or b of -1 is ground.
  function solve(nets, pins, pinR, branches) {
    const nodes = [];
    const netNode = [], pinNode = [];
    for (let i = 0; i < nets; i++) { netNode[i] = nodes.length; nodes.push(0); }
    for (let i = 0; i < nets; i++) {
      if (pinR[i] > 0) { pinNode[i] = nodes.length; nodes.push(0); } else pinNode[i] = netNode[i];
    }
    const n0 = nodes.length;
    const live = branches.map(b => {
      const o = { b, a: b.a < 0 ? -1 : netNode[b.a], c: b.b < 0 ? -1 : netNode[b.b], vd: 0 };
      if (b.diode) { o.mid = nodes.length; nodes.push(0); }
      return o;
    });
    const n = nodes.length;
    let v = new Float64Array(n).fill(K.VCC / 2);
    const G = new Float64Array(n * n), I = new Float64Array(n);
    const g = (a, b, y) => {
      if (a >= 0) G[a * n + a] += y;
      if (b >= 0) G[b * n + b] += y;
      if (a >= 0 && b >= 0) { G[a * n + b] -= y; G[b * n + a] -= y; }
    };
    let converged = false;
    for (let it = 0; it < 200 && !converged; it++) {
      G.fill(0); I.fill(0);
      for (let i = 0; i < n; i++) G[i * n + i] += K.G_MIN;
      for (let i = 0; i < nets; i++) {
        const p = pinNode[i], m = pins[i].mode;
        if (m === 'low') G[p * n + p] += 1 / K.R_DRIVE;
        else if (m === 'high') { G[p * n + p] += 1 / K.R_DRIVE; I[p] += K.VCC / K.R_DRIVE; }
        else if (m === 'pullup') { G[p * n + p] += 1 / K.R_PULLUP; I[p] += K.VCC / K.R_PULLUP; }
        if (pinR[i] > 0) g(pinNode[i], netNode[i], 1 / pinR[i]);
      }
      for (const o of live) {
        const r = Math.max(o.b.r, K.R_CONTACT);
        if (!o.b.diode) { g(o.a, o.c, 1 / r); continue; }
        const an = o.b.diode === 'ab' ? o.mid : o.c === -1 ? -1 : o.c;
        const ca = o.b.diode === 'ab' ? o.c : o.mid;
        g(o.a, o.mid, 1 / r);
        const e = Math.exp(Math.min(o.vd / K.NVT, 80));
        const gd = K.IS / K.NVT * e + 1e-12;
        const ieq = K.IS * (e - 1) - gd * o.vd;
        g(an, ca, gd);
        if (an >= 0) I[an] -= ieq;
        if (ca >= 0) I[ca] += ieq;
      }
      const x = gauss(G, I, n);
      converged = true;
      for (let i = 0; i < n; i++) if (Math.abs(x[i] - v[i]) > 1e-6) converged = false;
      for (const o of live) {
        if (!o.b.diode) continue;
        const an = o.b.diode === 'ab' ? o.mid : o.c, ca = o.b.diode === 'ab' ? o.c : o.mid;
        const vn = (an >= 0 ? x[an] : 0) - (ca >= 0 ? x[ca] : 0);
        const lim = limitJunction(vn, o.vd);
        if (Math.abs(lim - vn) > 1e-6) converged = false;
        o.vd = lim;
      }
      v = x;
    }
    const at = i => i < 0 ? 0 : v[i];
    return {
      converged,
      v: Array.from({ length: nets }, (_, i) => v[pinNode[i]]),
      currents: live.map(o => (at(o.a) - at(o.b.diode ? o.mid : o.c)) / Math.max(o.b.r, K.R_CONTACT))
    };
  }
  function gauss(G, I, n) {
    const A = Float64Array.from(G), b = Float64Array.from(I);
    for (let k = 0; k < n; k++) {
      let p = k;
      for (let i = k + 1; i < n; i++) if (Math.abs(A[i * n + k]) > Math.abs(A[p * n + k])) p = i;
      if (p !== k) {
        for (let j = k; j < n; j++) { const t = A[k * n + j]; A[k * n + j] = A[p * n + j]; A[p * n + j] = t; }
        const t = b[k]; b[k] = b[p]; b[p] = t;
      }
      const d = A[k * n + k];
      for (let i = k + 1; i < n; i++) {
        const f = A[i * n + k] / d;
        if (f === 0) continue;
        for (let j = k; j < n; j++) A[i * n + j] -= f * A[k * n + j];
        b[i] -= f * b[k];
      }
    }
    for (let k = n - 1; k >= 0; k--) {
      let s = b[k];
      for (let j = k + 1; j < n; j++) s -= A[k * n + j] * b[j];
      b[k] = s / A[k * n + k];
    }
    return b;
  }

  // Follow conventional current from a sensed net down to whichever net is driven low.
  function tracePath(from, pins, branches, currents) {
    const prev = new Map([[from, null]]), queue = [from];
    while (queue.length) {
      const net = queue.shift();
      if (net === -1 || (net !== from && pins[net].mode === 'low')) {
        const path = [];
        for (let at = net; prev.get(at); at = prev.get(at).net) path.unshift(prev.get(at));
        return path.map(p => ({ branch: p.branch, from: p.net, to: p.to }));
      }
      branches.forEach((b, i) => {
        const amps = currents[i];
        let to = null;
        if (b.a === net && amps > 2e-6) to = b.b;
        else if (b.b === net && amps < -2e-6) to = b.a;
        if (to !== null && !prev.has(to)) { prev.set(to, { net, branch: b, to }); queue.push(to); }
      });
    }
    return null;
  }
  KW.circuit = { K, solve, tracePath };
})(globalThis.KW = globalThis.KW || {});
if (typeof module !== 'undefined') module.exports = globalThis.KW;
