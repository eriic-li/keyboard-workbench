const test = require('node:test'), assert = require('node:assert');
const { KW } = require('./helpers.js');
const run = (src, fn = 'f', ...a) => { const R = { c: 0, n: 0, max: 1e5, lim: 1e9, depth: 0 }; return KW.cc.compileUnit(src, 't.c', new Map(), {}).load(R, {}).fn[fn](...a); };
const expr = e => run(`int32_t f(void) { return ${e}; }`);
test('16-bit int, like avr-gcc', () => {
  assert.strictEqual(expr('1 << 15'), -32768); assert.strictEqual(expr('1 << 16'), 0); assert.strictEqual(expr('1L << 16'), 65536);
  assert.strictEqual(expr('300 * 300'), 24464); assert.strictEqual(expr('(uint8_t)300'), 44); assert.strictEqual(expr('~(uint8_t)0 & 0xFF'), 255);
  assert.strictEqual(expr('-1 < 1u'), 0); assert.strictEqual(expr('-7 / 2'), -3); assert.strictEqual(expr('-7 % 3'), -1); assert.strictEqual(expr('(int8_t)200'), -56);
});
test('precedence, ternary and short circuit', () => { assert.strictEqual(expr('1 + 2 * 3 == 7 && 4 & 6'), 1); assert.strictEqual(expr('0 ? 1 : 2 ? 3 : 4'), 3); assert.strictEqual(expr('0 && 1 / 0'), 0); });
test('loops, switch ranges, statics, structs, pointers', () => {
  assert.strictEqual(run('int f(void) { int s = 0; for (uint8_t i = 0; i < 10; i++) { if (i == 3) continue; if (i == 7) break; s += i; } return s; }'), 18);
  assert.strictEqual(run('int f(void) { switch (5) { case 1 ... 4: return 1; case 5: case 6: return 2; default: return 3; } }'), 2);
  assert.strictEqual(run('int g(void) { static int n = 5; return ++n; } int f(void) { g(); return g(); }'), 7);
  assert.strictEqual(run('typedef struct { uint8_t a; int b; } t; int f(void) { t x = { .b = 9 }; t *p = &x; p->a = 300; return x.a + x.b; }'), 53);
  assert.strictEqual(run('void g(uint8_t *p) { p[1] |= 4; *p = 2; } int f(void) { uint8_t a[3] = {0}; g(a); return a[0] * 10 + a[1]; }'), 24);
});
test('preprocessor', () => {
  assert.strictEqual(run('#define SQ(x) ((x) * (x))\n#define N 4\n#if N > 3 && defined(SQ)\nint f(void) { return SQ(N + 1); }\n#else\nint f(void) { return 0; }\n#endif'), 25);
  assert.strictEqual(run('#ifdef NOPE\nint f(void) { return 1; }\n#elif 0\n@\n#else\nint f(void) { return 2; }\n#endif'.replace('@', '')), 2);
});
test('errors name the line', () => {
  const err = (src, line, re) => assert.throws(() => run(src), e => { assert.strictEqual(e.line, line); assert.match(e.message, re); return true; });
  err('int f(void) {\n  return 1\n}', 2, /Expected ";"/); err('int f(void) {\n  return nope;\n}', 2, /not defined/); err('int f(void) {\n  while (1) {}\n  return 0;\n}', 2, /never finishes/);
  err('int f(void) {\n  float x;\n  return 0;\n}', 2, /not supported/); err('int f(void) { return f(); }', 1, /call each other forever/); err('int f(void) {\n\n  MCUCR = 1; return 0; }', 3, /registers/);
});
