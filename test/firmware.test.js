const test = require('node:test'), assert = require('node:assert');
const { KW, make, tap } = require('./helpers.js');
const key = (s, t) => s.w.keys.find(k => s.core.describe ? 0 : KW.keycodes.describe(s.core.at(0, k.lr, k.lc), s.core.tdNames) === t).id;

// A core on its own with a hand-driven clock, for exact timing.
function core(maps, cfg = {}, tds = []) {
  let now = 0; const sent = [];
  const c = new KW.qmk.Core({ now: () => now, send: r => sent.push([now, r.bytes.slice()]) }, Object.assign({ term: 200, nkroBits: 30, eps6: 8, epsN: 32, spec: true, nkro: false }, cfg), { keymaps: maps, tds });
  const host = new KW.qmk.Host();
  return { c, sent, at(t, col, down) { while (now < t) { now++; c.tick(); c.tdTask(); } if (col !== undefined) c.exec(0, col, down); }, text() { let n = 0; sent.forEach(([t, b]) => host.receive({ nkro: false, bytes: b, sent: 8 }, t)); sent.length = 0; return host.text; } };
}
const { codes } = KW.keycodes, LT = 0x4000 | 1 << 8 | codes.KC_SPC, TD0 = 0x5700;
const maps = [[[LT, codes.KC_A, 0x5221]], [[1, codes.KC_1, 1]]];

test('layer-tap: released at 199 ms is a tap, held to 200 ms is the layer', () => {
  let k = core(maps); k.at(0, 0, true); k.at(199, 0, false); k.at(300); assert.strictEqual(k.text(), ' ');
  k = core(maps); k.at(0, 0, true); k.at(199); assert.strictEqual(k.c.layerState, 0); k.at(200); assert.strictEqual(k.c.layerState, 2);
  k.at(210, 1, true); k.at(220, 1, false); k.at(230, 0, false); assert.strictEqual(k.text(), '1'); assert.strictEqual(k.c.layerState, 0);
});
test('nested tap inside the term follows the QMK docs table', () => {
  const nested = cfg => { const k = core(maps, cfg); k.at(0, 0, true); k.at(110, 1, true); k.at(120, 1, false); k.at(199, 0, false); k.at(500); return k.text(); };
  assert.strictEqual(nested({}), ' a'); assert.strictEqual(nested({ permissive: true }), '1'); assert.strictEqual(nested({ holdOnOther: true }), '1');
});
test('rolled keys follow the QMK docs table', () => {
  const roll = cfg => { const k = core(maps, cfg); k.at(0, 0, true); k.at(110, 1, true); k.at(130, 0, false); k.at(140, 1, false); k.at(500); return k.text(); };
  assert.strictEqual(roll({}), ' a'); assert.strictEqual(roll({ permissive: true }), ' a'); assert.strictEqual(roll({ holdOnOther: true }), '1');
});
test('a key held past the term settles buffered presses on the layer', () => {
  const k = core(maps); k.at(0, 0, true); k.at(110, 1, true); k.at(205, 0, false); k.at(210, 1, false); k.at(400); assert.strictEqual(k.text(), '1');
});
test('MO(1) switches at once and a key keeps the layer it was pressed on', () => {
  const k = core(maps); k.at(0, 2, true); k.at(1, 1, true); k.at(5, 2, false); k.at(6, 1, false); k.at(10); assert.strictEqual(k.text(), '1'); assert.deepStrictEqual(k.c.slots, [0, 0, 0, 0, 0, 0]);
});
const tdMap = [[[TD0, codes.KC_A]]], pair = [{ kind: 'DOUBLE', args: [codes.KC_1, codes.KC_2] }];
test('tap dance: one tap waits out the term, two taps give the second key at once', () => {
  let k = core(tdMap, {}, pair); k.at(0, 0, true); k.at(30, 0, false); k.at(200); assert.strictEqual(k.text(), ''); k.at(201); assert.strictEqual(k.text(), '1');
  k = core(tdMap, {}, pair); k.at(0, 0, true); k.at(30, 0, false); k.at(150, 0, true); assert.strictEqual(k.text(), '2'); k.at(170, 0, false); k.at(600); assert.strictEqual(k.text(), '2');
});
test('tap dance: a second tap after the term is a new single tap', () => {
  const k = core(tdMap, {}, pair); k.at(0, 0, true); k.at(30, 0, false); k.at(260, 0, true); k.at(280, 0, false); k.at(600); assert.strictEqual(k.text(), '11');
});
test('tap dance: another key cuts it short, in order', () => {
  const k = core(tdMap, {}, pair); k.at(0, 0, true); k.at(30, 0, false); k.at(60, 1, true); assert.strictEqual(k.text(), '1a');
});
test('numpad end to end: MO, LT and tap dance', () => {
  const s = make('numpad');
  const mo = 12, seven = 0, enter = 15, dash = 11;
  s.press(mo); s.run(40000); tap(s, seven); s.release(mo); s.run(40000);
  assert.ok(s.events.some(e => e.kind === 'host' && e.d.usage === codes.KC_HOME));
  s.press(enter); s.run(260000); tap(s, seven); s.release(enter); s.run(40000);
  assert.ok(s.events.some(e => e.kind === 'host' && e.d.usage === codes.KC_F1));
  s.host.text = ''; tap(s, enter); tap(s, dash, 40, 300); tap(s, dash, 40, 60); tap(s, dash, 40, 300);
  assert.strictEqual(s.host.text, '\n-+');
});
test('editing the code changes the output', () => {
  let s = make('macropad', 'matrix', f => { f['keymap.c'] = f['keymap.c'].replace('KC_A', 'LSFT(KC_Z)'); }); tap(s, 0); assert.strictEqual(s.host.text, 'Z');
  s = make('macropad', 'matrix', f => { f['keymap.c'] = f['keymap.c'].replace('    return true;', '    if (keycode == KC_B && record->event.pressed) { SEND_STRING("Hi!"); return false; }\n    return true;'); });
  tap(s, 1); tap(s, 0); assert.strictEqual(s.host.text, 'Hi!a');
});
test('wait_ms in matrix_scan_user slows the scan rate', () => {
  const s = make('macropad', 'matrix', f => { f['keymap.c'] = f['keymap.c'].replace(/(matrix_scan_user\(void\) \{\n)/, '$1    wait_ms(5);\n'); }); s.run(400000);
  assert.ok(s.scanHz() < 200 && s.scanHz() > 150);
});
test('a crash stops the keyboard and names the line', () => {
  const s = make('macropad', 'matrix', f => { f['matrix.c'] = f['matrix.c'].replace('row < MATRIX_ROWS; row++) {\n        if (current', 'row <= MATRIX_ROWS; row++) {\n        if (current'); });
  assert.ok(s.error.runtime); assert.match(s.error.message, /past the end/);
});
test('settings are checked', () => {
  assert.throws(() => make('macropad', 'matrix', f => { f['rules.mk'] = KW.project.setRule(f['rules.mk'], 'DEBOUNCE_TYPE', 'eager_pk'); }), /not a QMK debounce type/);
  assert.throws(() => make('numpad', 'matrix', f => { f['rules.mk'] = KW.project.setRule(f['rules.mk'], 'TAP_DANCE_ENABLE', 'no'); }), /TAP_DANCE_ENABLE/);
  assert.throws(() => make('macropad', 'matrix', f => { f['keymap.c'] = f['keymap.c'].replace('KC_A, ', ''); }), /needs 4 keys, got 3/);
});
