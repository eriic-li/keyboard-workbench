const test = require('node:test'), assert = require('node:assert');
const { KW, make, on } = require('./helpers.js');

test('three keys with good diodes never make a fourth', () => {
  const s = make(); [0, 1, 2].forEach(k => s.press(k)); s.run(60000);
  assert.deepStrictEqual(on(s), [0, 1, 2]);
});
for (const [name, ids] of [['no diodes at all', [0, 1, 2, 3]], ['only the diode current must cross backwards', [0]]]) {
  test(`ghost appears with ${name}`, () => {
    const s = make(); ids.forEach(k => s.setKeyFault(k, 'diode', 'bridged'));
    [0, 1, 2].forEach(k => s.press(k)); s.run(60000);
    assert.deepStrictEqual(s.ghosts(), [3]);
    assert.ok(s.host.text.includes('d'));
    const p = [...s.strobes.values()].flatMap(x => s.paths(x)).find(x => x.ghost);
    assert.strictEqual(p.hops.length, 3);
    s.setKeyFault(0, 'diode', 'ok'); ids.forEach(k => s.setKeyFault(k, 'diode', 'ok')); s.run(60000);
    assert.deepStrictEqual(s.ghosts(), []);
  });
}
test('a missing diode away from the backward leg is harmless for that trio', () => {
  const s = make(); s.setKeyFault(1, 'diode', 'bridged'); [0, 1, 2].forEach(k => s.press(k)); s.run(60000);
  assert.deepStrictEqual(on(s), [0, 1, 2]);
});
test('masking: the real key makes no new event once its ghost is already down', () => {
  const s = make(); s.setKeyFault(0, 'diode', 'bridged'); [0, 1, 2].forEach(k => s.press(k)); s.run(60000);
  const before = s.host.text; s.press(3); s.run(60000);
  assert.strictEqual(s.host.text, before); assert.strictEqual(s.latest.masked, true);
});
test('MATRIX_HAS_GHOST blocks the ghost row', () => {
  const s = make('macropad', 'matrix', f => { f['config.h'] += '#define MATRIX_HAS_GHOST\n'; });
  [0, 1, 2, 3].forEach(k => s.setKeyFault(k, 'diode', 'bridged')); [0, 1, 2].forEach(k => s.press(k)); s.run(60000);
  assert.ok(!s.host.text.includes('d'));
});
test('a reversed diode kills one key; reversed diodes plus ROW2COL work', () => {
  const s = make(); s.setKeyFault(0, 'diode', 'reversed'); s.press(0); s.press(3); s.run(60000);
  assert.deepStrictEqual(on(s), [3]);
  const r = make('macropad', 'matrix', f => { f['config.h'] = f['config.h'].replace('COL2ROW', 'ROW2COL'); });
  r.press(0); r.run(60000); assert.deepStrictEqual(on(r), []);
  [0, 1, 2, 3].forEach(k => r.setKeyFault(k, 'diode', 'reversed')); r.run(60000);
  assert.deepStrictEqual(on(r), [0]);
});
test('shorted columns read together', () => {
  const s = make('numpad'); s.setNetFault(4, 'short', true); s.press(0); s.run(60000);
  assert.deepStrictEqual(on(s), [0, 1]);
});
test('stuck switch reads down with nobody touching it', () => {
  const s = make(); s.setKeyFault(2, 'sw', 'stuck'); s.run(60000); assert.deepStrictEqual(on(s), [2]);
});
test('cold joint makes a held key drop out and come back', () => {
  const s = make(); s.setKeyFault(0, 'sw', 'cold'); s.press(0); s.run(400000);
  assert.ok(s.traces[0].raw.filter(e => e[1]).length > 5);
});
for (const b of Object.keys(KW.boards.BOARDS)) for (const wr of Object.keys(KW.boards.WIRINGS)) {
  const w = KW.boards.wire(b, wr);
  if (!w.possible) { test(`${b} ${wr} needs more pins than the chip has`, () => assert.ok(w.pinCount > KW.boards.GPIO_TOTAL)); continue; }
  test(`${b} ${wr}: every key lands on its own bit`, () => {
    const s = make(b, wr);
    for (const k of w.keys) { s.press(k.id); s.run(15000); assert.deepStrictEqual(on(s), [k.id]); s.release(k.id); s.run(15000); }
  });
}
test('60 keys need 17, 16 and 11 pins', () => {
  assert.deepStrictEqual(['matrix', 'duplex', 'jduplex'].map(x => KW.boards.wire('ortho60', x).pinCount), [17, 16, 11]);
});
test('Kirchhoff: current in equals current out of a pressed key', () => {
  const { solve, K } = KW.circuit;
  const s = solve(2, [{ mode: 'low' }, { mode: 'pullup' }], [0, 0], [{ a: 1, b: 0, r: 0.1, diode: 'ab' }]);
  const up = (K.VCC - s.v[1]) / K.R_PULLUP;
  assert.ok(s.converged); assert.ok(Math.abs(up - s.currents[0]) < 1e-7); assert.ok(s.v[1] > 0.4 && s.v[1] < 0.6);
});
test('a line needs a moment to rise after its row lets go', () => {
  const s = make(); s.press(0); s.run(30000);
  const col = () => s.readReg('PIN', 'B') & 1;
  s.writeReg('PORT', 'D', 2); s.writeReg('DDR', 'D', 1); assert.strictEqual(col(), 0);
  s.writeReg('DDR', 'D', 0); s.writeReg('PORT', 'D', 3); assert.strictEqual(col(), 0, 'still low right away');
  s.R.delay(30); assert.strictEqual(col(), 1, 'high after 30 us');
});
