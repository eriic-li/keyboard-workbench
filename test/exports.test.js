const test = require('node:test'), assert = require('node:assert');
const { KW, make } = require('./helpers.js');
// Allowed names copied from qmk_firmware/data/schemas/keyboard.jsonschema (checked December 2026).
const TOP = ['manufacturer', 'keyboard_name', 'maintainer', 'url', 'processor', 'bootloader', 'usb', 'features', 'build', 'debounce', 'host', 'tapping', 'matrix_pins', 'diode_direction', 'layouts'];
const PINS = ['custom', 'custom_lite', 'ghost', 'input_pressed_state', 'io_delay', 'masked', 'direct', 'cols', 'rows'];
for (const [b, wr] of [['macropad', 'matrix'], ['numpad', 'direct'], ['ansi60', 'matrix'], ['ansi60', 'jduplex'], ['ortho60', 'duplex']]) {
  test(`${b} ${wr}: keyboard.json, KLE and keymap agree`, () => {
    const s = make(b, wr), out = KW.exports.all(s, s.files), j = JSON.parse(out['keyboard.json']);
    Object.keys(j).forEach(k => assert.ok(TOP.includes(k), k)); Object.keys(j.matrix_pins).forEach(k => assert.ok(PINS.includes(k), k));
    const [name] = Object.keys(j.layouts), lay = j.layouts[name].layout;
    assert.match(name, /^LAYOUT_[0-9a-z_]*$/); assert.ok(out['keymap.c'].includes(name + '(')); assert.strictEqual(lay.length, s.w.keys.length);
    assert.strictEqual(new Set(lay.map(k => k.matrix.join())).size, lay.length);
    lay.forEach(k => assert.ok(k.matrix[0] < s.build.rows && k.matrix[1] < s.build.cols));
    if (j.matrix_pins.rows) { assert.strictEqual(j.matrix_pins.rows.length, s.build.rows); j.matrix_pins.rows.concat(j.matrix_pins.cols).forEach(p => assert.match(p, /^[A-K]\d{1,2}$/)); }
    if (wr === 'jduplex') { assert.ok(j.matrix_pins.custom_lite); assert.ok(out['matrix.c']); assert.match(out['config.h'], /MATRIX_ROWS 10/); }
    const kle = JSON.parse(out['layout.kle.json']); let n = 0;
    kle.slice(1).forEach((row, y) => { let x = 0, w = 1; row.forEach(c => { if (typeof c === 'object') { x += c.x || 0; w = c.w || 1; } else { assert.strictEqual(lay[n].x, x); assert.strictEqual(lay[n].y, y); assert.strictEqual(lay[n].w || 1, w); x += w; w = 1; n++; } }); });
    assert.strictEqual(n, lay.length);
  });
}
test('settings carry over, and an edited matrix.c is exported', () => {
  const s = make('macropad', 'matrix', f => { f['config.h'] = KW.project.setDefine(f['config.h'], 'DEBOUNCE', '8') + '#define PERMISSIVE_HOLD\n'; f['matrix.c'] = f['matrix.c'].replace('wait_us(30)', 'wait_us(20)'); });
  const o = KW.exports.all(s, s.files), j = JSON.parse(o['keyboard.json']);
  assert.strictEqual(j.debounce, 8); assert.strictEqual(j.tapping.permissive_hold, true); assert.ok(j.matrix_pins.custom_lite && o['matrix.c']);
});
