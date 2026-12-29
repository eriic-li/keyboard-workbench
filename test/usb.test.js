const test = require('node:test'), assert = require('node:assert');
const { KW, make, tap } = require('./helpers.js');
const nk = f => { f['rules.mk'] = KW.project.setRule(f['rules.mk'], 'NKRO_ENABLE', 'yes'); f['config.h'] = KW.project.setDefine(f['config.h'], 'NKRO_DEFAULT_ON', 'true'); };
const last = s => s.reports[s.reports.length - 1];
const id = (s, l) => s.w.keys.find(k => KW.keycodes.describe(s.core.at(0, k.lr, k.lc)) === l).id;

test('boot report: modifier byte, reserved byte, six keys', () => {
  const s = make('ansi60'); s.press(id(s, 'Shift')); s.run(30000); s.press(id(s, 'A')); s.run(30000);
  assert.deepStrictEqual(last(s).bytes, [0x02, 0, 0x04, 0, 0, 0, 0, 0]); assert.strictEqual(s.host.text, 'A');
});
test('seventh key: every key slot is 0x01, modifiers stay, and it recovers', () => {
  const s = make('ansi60'); s.press(id(s, 'Shift')); 'QWERTY'.split('').forEach(c => { s.press(id(s, c)); s.run(20000); });
  const six = last(s).bytes; assert.ok(!six.includes(1)); s.press(id(s, 'U')); s.run(30000);
  assert.deepStrictEqual(last(s).bytes, [2, 0, 1, 1, 1, 1, 1, 1]); assert.ok(s.host.phantom); assert.strictEqual(s.host.text, 'QWERTY');
  s.release(id(s, 'Q')); s.run(30000); assert.ok(!last(s).bytes.includes(1)); assert.strictEqual(s.host.text, 'QWERTYU');
});
test('QMK behaviour: the seventh key is dropped and no 0x01 is sent', () => {
  const s = make('ansi60', 'matrix', null, { spec: false }); 'QWERTYU'.split('').forEach(c => { s.press(id(s, c)); s.run(20000); });
  assert.ok(!last(s).bytes.includes(1)); assert.strictEqual(s.host.text, 'qwerty');
});
test('NKRO report: ID 6, modifiers, 30 bitmap bytes, bit = usage', () => {
  const s = make('ansi60', 'matrix', nk); 'QWERTYUIOP'.split('').forEach(c => { s.press(id(s, c)); s.run(20000); });
  const b = last(s).bytes; assert.strictEqual(b.length, 32); assert.strictEqual(b[0], 6); assert.ok(b[2 + (0x14 >> 3)] >> (0x14 & 7) & 1);
  assert.strictEqual(b.slice(2).reduce((n, x) => n + x.toString(2).replace(/0/g, '').length, 0), 10); assert.strictEqual(s.host.text, 'qwertyuiop');
});
test('8-byte endpoint cuts NKRO to usages below 0x30', () => {
  const s = make('ansi60', 'matrix', f => { nk(f); f['usb_descriptor.h'] = f['usb_descriptor.h'].replace('SHARED_EPSIZE 32', 'SHARED_EPSIZE 8'); });
  tap(s, id(s, 'A')); tap(s, id(s, ',')); assert.strictEqual(s.host.text, 'a');
});
test('polling: waits stay inside one interval', () => {
  for (const [ms, max] of [[8, 8000], [1, 1000]]) {
    const s = make('macropad', 'matrix', f => { f['config.h'] = KW.project.setDefine(f['config.h'], 'USB_POLLING_INTERVAL_MS', String(ms)); });
    for (let i = 0; i < 12; i++) { tap(s, 0, 43.7, 51.3); } const j = s.jitter(); assert.ok(j.max <= max && j.min >= 0); if (ms === 8) assert.ok(j.max > 2000);
  }
  const s = make(); s.highSpeed = true; for (let i = 0; i < 6; i++) tap(s, 0); assert.ok(s.jitter().max <= 1000);
});
