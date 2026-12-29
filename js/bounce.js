(function (KW) {
  'use strict';
  function rng(seed) {
    let s = seed >>> 0;
    return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  // A contact leaf hits at speed v and flies for 2v/a. Each hit keeps `e` of the speed,
  // so each gap is `e` times the one before. first = length of the first gap in microseconds.
  const WEAR = {
    fresh: { name: 'New switch', first: 350, e: 0.45, release: 0.4 },
    used: { name: 'Used switch', first: 1100, e: 0.6, release: 0.5 },
    worn: { name: 'Worn out switch', first: 2600, e: 0.68, release: 0.6 }
  };
  function edges(t0, closing, wear, rand) {
    const out = [[t0, closing]];
    let gap = wear.first * (closing ? 1 : wear.release) * (0.8 + 0.4 * rand()), t = t0;
    while (gap > 40) {
      const dwell = gap * (0.25 + 0.3 * rand());
      if (closing) { out.push([t += dwell, false]); out.push([t += gap, true]); }
      else { out.push([t += gap, true]); out.push([t += dwell, false]); }
      gap *= wear.e * (0.9 + 0.2 * rand());
    }
    return out;
  }
  KW.bounce = { rng, WEAR, edges };
})(globalThis.KW = globalThis.KW || {});
if (typeof module !== 'undefined') module.exports = globalThis.KW;
