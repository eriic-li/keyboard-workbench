const test = require('node:test'), assert = require('node:assert');
const { KW } = require('./helpers.js');
const { LIST, start, check } = KW.challenges, P = KW.project;
const fixes = {
  shift: f => { f['matrix.c'] = f['matrix.c'].replace('(col + 1)', 'col'); },
  direction: f => { f['config.h'] = f['config.h'].replace('ROW2COL', 'COL2ROW'); },
  chatter: f => { f['config.h'] = P.setDefine(f['config.h'], 'DEBOUNCE', '10'); },
  endpoint: f => { f['usb_descriptor.h'] = P.setDefine(f['usb_descriptor.h'], 'SHARED_EPSIZE', '32'); },
  narrow: f => { f['matrix.c'] = f['matrix.c'].replace('uint8_t  pins', 'uint16_t pins'); },
  ghost: (f, x) => { x.keys = {}; }
};
for (const c of LIST) test(`${c.id}: broken at first, solved by the real fix`, () => {
  const s = start(c); assert.strictEqual(check(c, s.files, s.faults).ok, false);
  fixes[c.id](s.files, s.faults); const r = check(c, s.files, s.faults); assert.ok(r.ok, r.why);
});
test('an unrelated edit does not solve it', () => { const c = LIST[0], s = start(c); s.files['config.h'] += '#define FOO 1\n'; assert.strictEqual(check(c, s.files, s.faults).ok, false); });
test('the dead keyboard can also be fixed by flipping every diode', () => {
  const c = LIST.find(x => x.id === 'direction'), s = start(c); assert.ok(check(c, s.files, { keys: { 0: { diode: 'reversed' }, 1: { diode: 'reversed' }, 2: { diode: 'reversed' }, 3: { diode: 'reversed' } }, nets: {} }).ok);
});

test('turning NKRO off does not count as fixing the endpoint', () => {
  const c = KW.challenges.LIST.find(x => x.id === 'endpoint'), s = KW.challenges.start(c);
  s.files['rules.mk'] = KW.project.setRule(s.files['rules.mk'], 'NKRO_ENABLE', 'no');
  assert.equal(KW.challenges.check(c, s.files, s.faults).ok, false);
});
