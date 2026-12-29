const test = require('node:test'), assert = require('node:assert');
const { KW, make, tap } = require('./helpers.js');
// raw timeline: value of one key at each millisecond
function drive(name, bits, ms = 5) {
  const step = name === 'zmk' ? KW.debounce.zmk(1, 1, ms) : KW.debounce.make(name, 1, 1, ms), raw = [0], cooked = [0], out = [];
  bits.forEach((b, t) => { const ch = raw[0] !== b; raw[0] = b; if (step(raw, cooked, ch, t + 100)) out.push([t, cooked[0]]); });
  return out;
}
const T = (...runs) => runs.flatMap(([v, n]) => Array(n).fill(v));
const bouncy = T([0, 10], [1, 1], [0, 1], [1, 1], [0, 1], [1, 30], [0, 1], [1, 1], [0, 30]);

test('sym_defer_g and sym_defer_pk wait 5 quiet ms', () => {
  for (const n of ['sym_defer_g', 'sym_defer_pk', 'sym_defer_pr']) assert.deepStrictEqual(drive(n, bouncy), [[19, 1], [51, 0]], n);
});
test('asym_eager_defer_pk is instant down, deferred up', () => assert.deepStrictEqual(drive('asym_eager_defer_pk', bouncy), [[10, 1], [51, 0]]));
test('sym_eager types are instant both ways', () => {
  for (const n of ['sym_eager_pk', 'sym_eager_pr']) assert.deepStrictEqual(drive(n, bouncy), [[10, 1], [44, 0]], n);
});
test('a 1 ms noise spike fools eager types, not defer types', () => {
  const spike = T([0, 10], [1, 1], [0, 40]);
  assert.strictEqual(drive('sym_defer_pk', spike).length, 0); assert.strictEqual(drive('sym_defer_g', spike).length, 0); assert.strictEqual(drive('zmk', spike).length, 0);
  assert.strictEqual(drive('asym_eager_defer_pk', spike)[0][0], 10);
});
test('global: one chattering key delays another. Per key: it does not', () => {
  const run = n => {
    const step = KW.debounce.make(n, 1, 2, 5), raw = [0], cooked = [0]; let prev = 0, at = null;
    for (let t = 0; t < 40; t++) { raw[0] = (t >= 5 ? 1 : 0) | (t >= 5 && t < 25 && t % 2 ? 2 : 0); step(raw, cooked, raw[0] !== prev, t + 100); prev = raw[0]; if (at === null && cooked[0] & 1) at = t; }
    return at;
  };
  assert.strictEqual(run('sym_defer_pk'), 10); assert.ok(run('sym_defer_g') >= 29);
});
test('DEBOUNCE 0 passes everything', () => assert.ok(drive('sym_defer_pk', bouncy, 0).length > 4));
test('ZMK counter reports a clean press after its threshold', () => { const [[t, v]] = drive('zmk', T([0, 10], [1, 30])); assert.strictEqual(v, 1); assert.ok(t >= 15 && t <= 16); });
test('in the full simulation eager beats defer by about DEBOUNCE ms', () => {
  const lag = type => { const s = make('macropad', 'matrix', f => { f['rules.mk'] = KW.project.setRule(f['rules.mk'], 'DEBOUNCE_TYPE', type); }, { wear: 'fresh' }); tap(s, 0); return (s.latest.host - s.latest.t0) / 1000; };
  const e = lag('asym_eager_defer_pk'), d = lag('sym_defer_pk'); assert.ok(e < 2, 'eager ' + e); assert.ok(d > 4 && d < 9, 'defer ' + d);
});
test('worn switch chatters through a 1 ms eager lockout', () => {
  const s = make('macropad', 'matrix', f => { f['rules.mk'] = KW.project.setRule(f['rules.mk'], 'DEBOUNCE_TYPE', 'asym_eager_defer_pk'); f['config.h'] = KW.project.setDefine(f['config.h'], 'DEBOUNCE', '1'); }, { wear: 'worn' });
  tap(s, 0); assert.match(s.host.text, /^aa+$/);
});
