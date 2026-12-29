(function (KW) {
  'use strict';
  class CError extends Error {
    constructor(file, line, msg, runtime) { super(msg); this.file = file; this.line = line; this.runtime = !!runtime; }
  }
  const PUNCT = ['...', '<<=', '>>=', '->', '++', '--', '<<', '>>', '<=', '>=', '==', '!=', '&&', '||', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '##'];

  function lex(src, file) {
    const out = [];
    let i = 0, line = 1, bol = true;
    const push = (t, v, s, e) => { out.push({ t, v, line, file, s, e, bol }); bol = false; };
    while (i < src.length) {
      const c = src[i];
      if (c === '\n') { line++; i++; bol = true; continue; }
      if (c === '\\' && src[i + 1] === '\n') { line++; i += 2; continue; }
      if (/\s/.test(c)) { i++; continue; }
      if (c === '/' && src[i + 1] === '/') { while (i < src.length && src[i] !== '\n') i++; continue; }
      if (c === '/' && src[i + 1] === '*') {
        const end = src.indexOf('*/', i + 2);
        if (end < 0) throw new CError(file, line, 'This /* comment never closes');
        line += src.slice(i, end).split('\n').length - 1; i = end + 2; continue;
      }
      let m;
      if (/[A-Za-z_]/.test(c)) { m = /^\w+/.exec(src.slice(i, i + 200)); push('id', m[0], i, i + m[0].length); i += m[0].length; continue; }
      if (/[0-9]/.test(c)) {
        m = /^(0[xX][0-9a-fA-F]+|0[bB][01]+|\d+)([uUlL]*)/.exec(src.slice(i, i + 80));
        const full = m[0];
        if (src[i + full.length] === '.' || /[eE]/.test(src[i + full.length] || '') && !/^0x/i.test(full)) throw new CError(file, line, 'Decimal numbers (floats) are not supported here');
        if (/\w/.test(src[i + full.length] || '')) throw new CError(file, line, `"${full}${src[i + full.length]}" is not a number`);
        const text = m[1];
        const val = /^0b/i.test(text) ? parseInt(text.slice(2), 2) : /^0[0-7]+$/.test(text) ? parseInt(text, 8) : Number(text);
        if (val > 0xffffffff) throw new CError(file, line, 'That number does not fit in 32 bits');
        push('num', { val, hex: /^0/.test(text) && text.length > 1, suf: m[2].toLowerCase() }, i, i + full.length); i += full.length; continue;
      }
      if (c === '"' || c === "'") {
        let j = i + 1, s = '';
        while (j < src.length && src[j] !== c) {
          if (src[j] === '\n') throw new CError(file, line, `This ${c} never closes`);
          if (src[j] === '\\') { j++; s += ({ n: '\n', t: '\t', r: '\r', 0: '\0' })[src[j]] ?? src[j]; } else s += src[j];
          j++;
        }
        if (j >= src.length) throw new CError(file, line, `This ${c} never closes`);
        if (c === '"') push('str', s, i, j + 1); else push('num', { val: s.charCodeAt(0), hex: false, suf: '' }, i, j + 1);
        i = j + 1; continue;
      }
      const p = PUNCT.find(x => src.startsWith(x, i)) || c;
      if (!/[-+*/%=<>!&|^~?:;,.(){}[\]#]/.test(p[0])) throw new CError(file, line, `Unexpected character "${c}"`);
      push('p', p, i, i + p.length); i += p.length;
    }
    return out;
  }

  // ---- preprocessor ----
  function preprocess(src, file, macros, natives) {
    const toks = lex(src, file), out = [];
    const conds = [];
    const live = () => conds.every(c => c.on);
    let i = 0, pending = [];
    const flush = () => { if (pending.length) { out.push(...expand(pending, macros, natives, new Set())); pending = []; } };
    while (i < toks.length) {
      const tk = toks[i];
      if (!(tk.v === '#' && tk.t === 'p' && tk.bol)) { if (live()) pending.push(tk); i++; continue; }
      let j = i + 1;
      while (j < toks.length && !toks[j].bol) j++;
      const d = toks.slice(i + 1, j); i = j;
      const name = d[0] && d[0].v, rest = d.slice(1);
      if (name === 'ifdef' || name === 'ifndef') {
        const def = macros.has(rest[0] && rest[0].v);
        const on = name === 'ifdef' ? def : !def;
        conds.push({ on, taken: on }); flush(); continue;
      }
      if (name === 'if') { flush(); const on = live() && evalIf(rest, macros, natives, tk); conds.push({ on, taken: on }); continue; }
      if (name === 'elif' || name === 'else') {
        const c = conds[conds.length - 1];
        if (!c) throw new CError(file, tk.line, `#${name} without #if`);
        flush();
        if (c.taken) c.on = false;
        else { conds.pop(); const on = name === 'else' || (live() && evalIf(rest, macros, natives, tk)); conds.push({ on, taken: on }); }
        continue;
      }
      if (name === 'endif') { flush(); if (!conds.pop()) throw new CError(file, tk.line, '#endif without #if'); continue; }
      if (!live()) continue;
      flush();
      if (name === 'define') {
        const id = rest[0];
        if (!id || id.t !== 'id') throw new CError(file, tk.line, '#define needs a name');
        let params = null, body = rest.slice(1);
        if (body[0] && body[0].v === '(' && body[0].s === id.e) {
          const close = body.findIndex(x => x.v === ')');
          if (close < 0) throw new CError(file, tk.line, '#define is missing a ")"');
          params = body.slice(1, close).filter(x => x.v !== ',').map(x => x.v);
          body = body.slice(close + 1);
        }
        macros.set(id.v, { params, body, file, line: tk.line });
      } else if (name === 'undef') macros.delete(rest[0] && rest[0].v);
      else if (name === 'error') throw new CError(file, tk.line, '#error ' + rest.map(x => x.v).join(' '));
      else if (name === 'include' || name === 'pragma') { /* the page supplies these */ }
      else throw new CError(file, tk.line, `#${name} is not supported here`);
    }
    if (conds.length) throw new CError(file, toks.length ? toks[toks.length - 1].line : 1, 'An #if is missing its #endif');
    flush();
    return out;
  }
  function splitArgs(toks, i, name) {
    const args = [[]];
    let depth = 0, j = i;
    for (; j < toks.length; j++) {
      const v = toks[j].t === 'p' ? toks[j].v : null;
      if (v === '(' || v === '{' || v === '[') depth++;
      if (v === ')' || v === '}' || v === ']') { depth--; if (depth === 0) break; }
      if (depth === 1 && v === '(' && j === i) continue;
      if (v === ',' && depth === 1) { args.push([]); continue; }
      args[args.length - 1].push(toks[j]);
    }
    if (j >= toks.length) throw new CError(toks[i].file, toks[i].line, `${name}( is missing its closing ")"`);
    if (args.length === 1 && !args[0].length) args.pop();
    return { args, end: j };
  }
  function expand(toks, macros, natives, hide) {
    const out = [];
    for (let i = 0; i < toks.length; i++) {
      const tk = toks[i];
      if (tk.t !== 'id' || hide.has(tk.v)) { out.push(tk); continue; }
      const nat = natives && natives[tk.v];
      if (nat && toks[i + 1] && toks[i + 1].v === '(') {
        const { args, end } = splitArgs(toks, i + 1, tk.v);
        out.push(...nat(tk, args.map(a => ({ src: a, toks: expand(a, macros, natives, hide) }))));
        i = end; continue;
      }
      const m = macros.get(tk.v);
      if (!m) { out.push(tk); continue; }
      let body = m.body;
      if (m.params) {
        if (!toks[i + 1] || toks[i + 1].v !== '(') { out.push(tk); continue; }
        const { args, end } = splitArgs(toks, i + 1, tk.v);
        if (args.length !== m.params.length) throw new CError(tk.file, tk.line, `${tk.v} takes ${m.params.length} value(s), got ${args.length}`);
        const ex = args.map(a => expand(a, macros, natives, hide));
        body = body.flatMap(b => { const k = b.t === 'id' ? m.params.indexOf(b.v) : -1; return k >= 0 ? ex[k] : [b]; });
        i = end;
      }
      const h2 = new Set(hide); h2.add(tk.v);
      out.push(...expand(body.map(b => Object.assign({}, b, { line: tk.line, file: tk.file })), macros, natives, h2));
    }
    return out;
  }
  function evalIf(toks, macros, natives, at) {
    const t = [];
    for (let i = 0; i < toks.length; i++) {
      if (toks[i].v === 'defined') {
        const paren = toks[i + 1] && toks[i + 1].v === '(';
        const n = toks[i + (paren ? 2 : 1)];
        t.push({ t: 'num', v: { val: macros.has(n && n.v) ? 1 : 0, suf: '' }, line: at.line, file: at.file });
        i += paren ? 3 : 1;
      } else t.push(toks[i]);
    }
    const ex = expand(t, macros, natives, new Set()).map(x => x.t === 'id' ? { t: 'num', v: { val: 0, suf: '' }, line: at.line, file: at.file } : x);
    if (!ex.length) throw new CError(at.file, at.line, '#if needs a condition');
    const p = new Parser(ex.concat([{ t: 'p', v: ';', line: at.line, file: at.file }]), {});
    return constEval(p.expr(), () => undefined) !== 0;
  }

  // ---- types ----
  const I = (size, signed, name) => ({ k: 'int', size, signed, name });
  const TY = {
    u8: I(1, false, 'uint8_t'), i8: I(1, true, 'int8_t'), u16: I(2, false, 'uint16_t'), i16: I(2, true, 'int'),
    u32: I(4, false, 'uint32_t'), i32: I(4, true, 'int32_t'), bool: { k: 'int', size: 1, signed: false, bool: true, name: 'bool' },
    void: { k: 'void', name: 'void' }, str: { k: 'str', name: 'string' }, opaque: { k: 'opaque', name: 'tap_dance_action_t' }
  };
  const struct = (name, f) => ({ k: 'struct', name, fields: f });
  const KEYPOS = struct('keypos_t', { row: TY.u8, col: TY.u8 });
  const RECORD = struct('keyrecord_t', {
    event: struct('keyevent_t', { key: KEYPOS, pressed: TY.bool, time: TY.u16 }),
    tap: struct('tap_t', { count: TY.u8, interrupted: TY.bool })
  });
  const TDSTATE = struct('tap_dance_state_t', { count: TY.u8, pressed: TY.bool, finished: TY.bool, interrupted: TY.bool, interrupting_keycode: TY.u16, weak_mods: TY.u8 });
  const BASE_TYPES = {
    uint8_t: TY.u8, int8_t: TY.i8, uint16_t: TY.u16, int16_t: TY.i16, uint32_t: TY.u32, int32_t: TY.i32, bool: TY.bool, _Bool: TY.bool,
    char: TY.i8, size_t: TY.u16, void: TY.void, layer_state_t: TY.u16, pin_t: TY.u8, keyrecord_t: RECORD, keypos_t: KEYPOS, tap_dance_state_t: TDSTATE, tap_dance_action_t: TY.opaque
  };
  const typeName = t => t.k === 'ptr' ? typeName(t.to) + ' *' : t.k === 'arr' ? typeName(t.of) + '[]' : t.name || t.k;
  const SKIP = new Set(['static', 'const', 'volatile', 'extern', 'inline', 'register', 'PROGMEM', '__flash']);
  const NOPE = { float: 1, double: 1, union: 1, goto: 1, uint64_t: 1, int64_t: 1, asm: 1, __asm__: 1 };

  // ---- parser ----
  const BIN = { '*': 10, '/': 10, '%': 10, '+': 9, '-': 9, '<<': 8, '>>': 8, '<': 7, '>': 7, '<=': 7, '>=': 7, '==': 6, '!=': 6, '&': 5, '^': 4, '|': 3, '&&': 2, '||': 1 };
  const ASSIGN = new Set(['=', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<=', '>>=']);
  class Parser {
    constructor(toks, types) { this.toks = toks; this.i = 0; this.types = Object.assign(Object.create(null), types); this.enums = new Map(); }
    get tk() { return this.toks[this.i] || { t: 'eof', v: 'end of file', line: this.toks.length ? this.toks[this.toks.length - 1].line : 1, file: this.toks.length ? this.toks[0].file : '' }; }
    fail(msg, tk = this.tk) { throw new CError(tk.file, tk.line, msg); }
    is(v) { return this.tk.t === 'p' && this.tk.v === v; }
    kw(v) { return this.tk.t === 'id' && this.tk.v === v; }
    take(v) { if (this.is(v)) { this.i++; return true; } return false; }
    need(v) {
      if (this.take(v)) return;
      const prev = this.toks[this.i - 1] || this.tk;
      this.fail(`Expected "${v}" ${this.tk.t === 'eof' ? 'before the file ended' : `before "${this.tk.t === 'num' ? this.tk.v.val : this.tk.v}"`}`, v === ';' ? prev : this.tk);
    }
    ident() { if (this.tk.t !== 'id') this.fail(`Expected a name, found "${this.tk.t === 'num' ? this.tk.v.val : this.tk.v}"`); return this.toks[this.i++].v; }
    startsType() {
      const v = this.tk;
      if (v.t !== 'id') return false;
      return SKIP.has(v.v) || v.v in this.types || ['unsigned', 'signed', 'int', 'short', 'long', 'enum', 'struct', '__attribute__', 'typedef'].includes(v.v);
    }
    attr() { while (this.kw('__attribute__')) { this.i++; const { end } = splitArgs(this.toks, this.i, '__attribute__'); this.i = end + 1; } }
    spec() {
      let isStatic = false, sign = null, base = null, longs = 0, plain = false;
      const at = this.tk;
      for (;;) {
        this.attr();
        const v = this.tk.t === 'id' ? this.tk.v : null;
        if (v === null) break;
        if (NOPE[v]) this.fail(`"${v}" is not supported here`);
        if (SKIP.has(v)) { if (v === 'static') isStatic = true; this.i++; continue; }
        if (v === 'unsigned' || v === 'signed') { sign = v; this.i++; plain = true; continue; }
        if (v === 'int') { this.i++; plain = true; continue; }
        if (v === 'long') { longs++; this.i++; plain = true; continue; }
        if (v === 'short') { this.i++; plain = true; continue; }
        if (base || plain && v !== 'char') break;
        if (v === 'enum') { this.i++; base = this.enumBody(); continue; }
        if (v === 'struct') { this.i++; base = this.structBody(); continue; }
        if (v in this.types) { base = this.types[v]; this.i++; continue; }
        break;
      }
      if (!base) {
        if (!plain) this.fail(`Expected a type, found "${this.tk.t === 'num' ? this.tk.v.val : this.tk.v}"`, at);
        if (longs > 1) this.fail('64-bit numbers are not supported here', at);
        base = longs ? (sign === 'unsigned' ? TY.u32 : TY.i32) : (sign === 'unsigned' ? TY.u16 : TY.i16);
      } else if (sign && base === TY.i8 && sign === 'unsigned') base = TY.u8;
      return { type: base, isStatic };
    }
    enumBody() {
      if (this.tk.t === 'id') this.i++;
      if (this.take('{')) {
        let n = 0;
        while (!this.is('}')) {
          const at = this.tk, name = this.ident();
          if (this.take('=')) n = constEval(this.cond(), x => this.enums.get(x));
          if (n === undefined) this.fail(`Can't work out the value of ${name}`, at);
          this.enums.set(name, n++);
          if (!this.take(',')) break;
        }
        this.need('}');
      }
      return TY.u8;
    }
    structBody() {
      const name = this.tk.t === 'id' ? this.ident() : null;
      if (this.take('{')) {
        const fields = {};
        while (!this.is('}')) {
          const { type } = this.spec();
          do { const d = this.declarator(type); if (this.is(':')) { this.i++; this.cond(); } fields[d.name] = d.type; } while (this.take(','));
          this.need(';');
        }
        this.need('}');
        const s = struct(name || 'struct', fields);
        if (name) this.types['struct ' + name] = s;
        return s;
      }
      const s = this.types['struct ' + name];
      if (!s) this.fail(`struct ${name} is not defined`);
      return s;
    }
    declarator(type) {
      while (this.take('*')) { while (this.kw('const') || this.kw('volatile')) this.i++; type = { k: 'ptr', to: type }; }
      this.attr();
      while (this.kw('PROGMEM')) this.i++;
      if (this.is('(')) this.fail('Function pointers are not supported here');
      const at = this.tk, name = this.ident(), dims = [];
      while (this.take('[')) { dims.push(this.is(']') ? null : this.expr()); this.need(']'); }
      while (this.kw('PROGMEM')) this.i++;
      for (let k = dims.length - 1; k >= 0; k--) {
        let n = null;
        if (dims[k]) { n = constEval(dims[k], x => this.enums.get(x)); if (n === undefined) this.fail('Array sizes must be fixed numbers', at); if (n < 1 || n > 4096) this.fail(`Array size ${n} is out of range`, at); }
        type = { k: 'arr', of: type, n };
      }
      return { name, type, at };
    }
    unit() {
      const items = [];
      while (this.tk.t !== 'eof') {
        if (this.take(';')) continue;
        if (this.kw('typedef')) { this.i++; const { type } = this.spec(); const d = this.declarator(type); this.types[d.name] = d.type; this.need(';'); continue; }
        if (this.kw('_Static_assert') || this.kw('STATIC_ASSERT')) this.fail('STATIC_ASSERT is not supported here');
        if (!this.startsType()) this.fail(this.tk.t === 'id' ? `"${this.tk.v}" is not a type or function this page knows` : `Unexpected "${this.tk.t === 'num' ? this.tk.v.val : this.tk.v}" outside a function`);
        const s = this.spec();
        if (this.take(';')) continue;
        const d = this.declarator(s.type);
        if (this.is('(')) {
          this.i++;
          const params = [];
          if (this.kw('void') && this.toks[this.i + 1] && this.toks[this.i + 1].v === ')') this.i++;
          while (!this.is(')')) {
            const ps = this.spec(); const p = this.declarator(ps.type);
            if (p.type.k === 'arr') p.type = { k: 'ptr', to: p.type.of };
            params.push(p); if (!this.take(',')) break;
          }
          this.need(')'); this.attr();
          if (this.take(';')) { items.push({ k: 'proto', name: d.name, ret: d.type, params }); continue; }
          items.push({ k: 'func', name: d.name, ret: d.type, params, at: d.at, body: this.block() });
          continue;
        }
        items.push(this.declRest(s, d));
      }
      return items;
    }
    declRest(s, first) {
      const vars = [];
      let d = first;
      for (;;) {
        const v = { name: d.name, type: d.type, at: d.at, init: null, isStatic: s.isStatic };
        if (this.take('=')) v.init = this.is('{') ? this.initList() : this.assign();
        vars.push(v);
        if (!this.take(',')) break;
        d = this.declarator(s.type);
      }
      this.need(';');
      return { k: 'decl', vars, line: first.at.line };
    }
    initList() {
      const at = this.tk; this.need('{');
      const items = [];
      while (!this.is('}')) {
        let idx = null, field = null;
        if (this.take('[')) { idx = this.expr(); this.need(']'); this.need('='); }
        else if (this.take('.')) { field = this.ident(); this.need('='); }
        items.push({ idx, field, val: this.is('{') ? this.initList() : this.assign(), line: this.tk.line });
        if (!this.take(',')) break;
      }
      this.need('}');
      return { k: 'list', items, at };
    }
    block() {
      const at = this.tk; this.need('{');
      const body = [];
      while (!this.is('}')) { if (this.tk.t === 'eof') this.fail('A { is missing its closing }', at); body.push(this.stmt()); }
      this.need('}');
      return { k: 'block', body, line: at.line };
    }
    stmt() {
      const at = this.tk, line = at.line;
      if (this.is('{')) return this.block();
      if (this.take(';')) return { k: 'empty', line };
      if (at.t === 'id') {
        if (NOPE[at.v]) this.fail(`"${at.v}" is not supported here`);
        const paren = () => { this.need('('); const e = this.expr(); this.need(')'); return e; };
        switch (at.v) {
          case 'if': { this.i++; const c = paren(), a = this.stmt(); let b = null; if (this.kw('else')) { this.i++; b = this.stmt(); } return { k: 'if', c, a, b, line }; }
          case 'while': { this.i++; const c = paren(); return { k: 'while', c, body: this.stmt(), line }; }
          case 'do': { this.i++; const body = this.stmt(); if (!this.kw('while')) this.fail('do { } needs a while (...)'); this.i++; const c = paren(); this.need(';'); return { k: 'do', c, body, line }; }
          case 'for': {
            this.i++; this.need('(');
            let init = null, c = null, step = null;
            if (!this.take(';')) { if (this.startsType()) { const s = this.spec(); init = this.declRest(s, this.declarator(s.type)); } else { init = { k: 'expr', e: this.expr(), line }; this.need(';'); } }
            if (!this.is(';')) c = this.expr(); this.need(';');
            if (!this.is(')')) step = this.expr(); this.need(')');
            return { k: 'for', init, c, step, body: this.stmt(), line };
          }
          case 'switch': {
            this.i++; const e = paren(); this.need('{');
            const parts = [];
            while (!this.is('}')) {
              if (this.tk.t === 'eof') this.fail('switch is missing its closing }', at);
              if (this.kw('case')) { this.i++; const l = this.tk.line, a = this.cond(); let b = null; if (this.take('...')) b = this.cond(); this.need(':'); parts.push({ k: 'case', a, b, line: l }); }
              else if (this.kw('default')) { this.i++; this.need(':'); parts.push({ k: 'default' }); }
              else parts.push(this.stmt());
            }
            this.need('}');
            return { k: 'switch', e, parts, line };
          }
          case 'break': case 'continue': this.i++; this.need(';'); return { k: at.v, line };
          case 'return': { this.i++; const e = this.is(';') ? null : this.expr(); this.need(';'); return { k: 'return', e, line, at }; }
        }
        if (this.startsType()) { const s = this.spec(); if (this.take(';')) return { k: 'empty', line }; return this.declRest(s, this.declarator(s.type)); }
      }
      const e = this.expr(); this.need(';');
      return { k: 'expr', e, line };
    }
    expr() { let e = this.assign(); while (this.is(',')) { const at = this.tk; this.i++; e = { k: 'comma', a: e, b: this.assign(), at }; } return e; }
    assign() {
      const l = this.cond();
      if (this.tk.t === 'p' && ASSIGN.has(this.tk.v)) { const at = this.tk; this.i++; return { k: 'assign', op: at.v, l, r: this.assign(), at }; }
      return l;
    }
    cond() {
      const c = this.bin(1);
      if (this.is('?')) { const at = this.tk; this.i++; const a = this.expr(); this.need(':'); return { k: 'cond', c, a, b: this.cond(), at }; }
      return c;
    }
    bin(min) {
      let l = this.unary();
      while (this.tk.t === 'p' && BIN[this.tk.v] >= min) { const at = this.tk; this.i++; l = { k: 'bin', op: at.v, l, r: this.bin(BIN[at.v] + 1), at }; }
      return l;
    }
    unary() {
      const at = this.tk;
      if (at.t === 'p') {
        if (['!', '~', '-', '+', '*', '&'].includes(at.v)) { this.i++; return { k: 'un', op: at.v, e: this.unary(), at }; }
        if (at.v === '++' || at.v === '--') { this.i++; return { k: 'pre', op: at.v, e: this.unary(), at }; }
        if (at.v === '(') {
          this.i++;
          if (this.startsType()) {
            let { type } = this.spec(); while (this.take('*')) type = { k: 'ptr', to: type };
            this.need(')'); return { k: 'cast', type, e: this.unary(), at };
          }
          this.i--;
        }
      }
      if (at.t === 'id' && at.v === 'sizeof') {
        this.i++;
        if (this.is('(')) { this.i++; if (this.startsType()) { const { type } = this.spec(); this.need(')'); return { k: 'sizeof', type, at }; } this.i--; }
        return { k: 'sizeof', e: this.unary(), at };
      }
      return this.postfix();
    }
    postfix() {
      const at = this.tk;
      let e;
      if (at.t === 'num') { this.i++; e = { k: 'num', v: at.v, at }; }
      else if (at.t === 'str') { this.i++; let v = at.v; while (this.tk.t === 'str') v += this.toks[this.i++].v; e = { k: 'str', v, at }; }
      else if (at.t === 'id') { this.i++; e = { k: 'id', v: at.v, at }; }
      else if (this.take('(')) { e = this.expr(); this.need(')'); }
      else this.fail(at.t === 'eof' ? 'The code stops in the middle of something' : `Unexpected "${at.v}"`);
      for (;;) {
        const a = this.tk;
        if (this.take('[')) { e = { k: 'idx', a: e, i: this.expr(), at: a }; this.need(']'); }
        else if (this.take('(')) { const args = []; while (!this.is(')')) { args.push(this.assign()); if (!this.take(',')) break; } this.need(')'); e = { k: 'call', f: e, args, at: e.at }; }
        else if (this.take('.')) e = { k: 'mem', e, f: this.ident(), arrow: false, at: a };
        else if (this.take('->')) e = { k: 'mem', e, f: this.ident(), arrow: true, at: a };
        else if (this.is('++') || this.is('--')) { this.i++; e = { k: 'post', op: a.v, e, at: a }; }
        else return e;
      }
    }
  }
  const KEYFN = {
    MO: l => KW.keycodes.QK.MO | l & 31, TO: l => KW.keycodes.QK.TO | l & 31, TG: l => KW.keycodes.QK.TG | l & 31,
    LT: (l, k) => KW.keycodes.QK.LT | (l & 15) << 8 | k & 255, MT: (m, k) => KW.keycodes.QK.MT | (m & 31) << 8 | k & 255,
    TD: n => KW.keycodes.QK.TD | n & 255, LSFT: k => 0x200 | k, S: k => 0x200 | k, LCTL: k => 0x100 | k, LALT: k => 0x400 | k, LGUI: k => 0x800 | k,
    LCTL_T: k => 0x2100 | k & 255, LSFT_T: k => 0x2200 | k & 255, LALT_T: k => 0x2400 | k & 255, LGUI_T: k => 0x2800 | k & 255,
    RCTL_T: k => 0x3100 | k & 255, RSFT_T: k => 0x3200 | k & 255, RALT_T: k => 0x3400 | k & 255, RGUI_T: k => 0x3800 | k & 255,
    SFT_T: k => 0x2200 | k & 255, CTL_T: k => 0x2100 | k & 255, ALT_T: k => 0x2400 | k & 255, GUI_T: k => 0x2800 | k & 255
  };
  function constEval(e, look) {
    const r = x => constEval(x, look);
    switch (e.k) {
      case 'num': return e.v.val;
      case 'id': { const v = look(e.v); return v !== undefined ? v : KW.keycodes && KW.keycodes.codes[e.v]; }
      case 'call': { const f = e.f.k === 'id' && KEYFN[e.f.v]; const a = e.args.map(r); return f && a.every(x => x !== undefined) ? f(...a) : undefined; }
      case 'cast': return r(e.e);
      case 'cond': { const c = r(e.c); return c === undefined ? undefined : r(c ? e.a : e.b); }
      case 'un': { const v = r(e.e); return v === undefined ? v : { '!': v ? 0 : 1, '~': ~v, '-': -v, '+': v }[e.op]; }
      case 'bin': {
        const a = r(e.l), b = r(e.r);
        if (a === undefined || b === undefined) return undefined;
        if ((e.op === '/' || e.op === '%') && b === 0) throw new CError(e.at.file, e.at.line, 'Divide by zero');
        return { '+': () => a + b, '-': () => a - b, '*': () => a * b, '/': () => Math.trunc(a / b), '%': () => a % b, '<<': () => b > 31 ? 0 : a << b, '>>': () => a >> b, '<': () => +(a < b), '>': () => +(a > b), '<=': () => +(a <= b), '>=': () => +(a >= b), '==': () => +(a === b), '!=': () => +(a !== b), '&': () => a & b, '|': () => a | b, '^': () => a ^ b, '&&': () => +(a && b ? 1 : 0), '||': () => +(a || b ? 1 : 0) }[e.op]();
      }
    }
    return undefined;
  }

  // ---- code generator: C in, JavaScript out ----
  const REG = /^(DDR|PORT|PIN)([BCDEF])$/;
  const N = TY.void, U8 = TY.u8, U16 = TY.u16, BO = TY.bool;
  const BUILTINS = {
    wait_us: [N, 'R.delay($0)', U16], _delay_us: [N, 'R.delay($0)', U16], wait_ms: [N, 'R.delay($0*1000)', U16], _delay_ms: [N, 'R.delay($0*1000)', U16],
    timer_read: [U16, 'R.ms(65535)'], timer_read_fast: [U16, 'R.ms(65535)'], timer_read32: [TY.u32, 'R.ms(4294967295)'],
    timer_elapsed: [U16, '((R.ms(65535)-$0)&65535)', U16], timer_elapsed_fast: [U16, '((R.ms(65535)-$0)&65535)', U16], timer_elapsed32: [TY.u32, '((R.ms(4294967295)-$0)>>>0)', TY.u32],
    layer_on: [N, 'Q.layerOn($0)', U8], layer_off: [N, 'Q.layerOff($0)', U8], layer_move: [N, 'Q.layerMove($0)', U8], layer_invert: [N, 'Q.layerInvert($0)', U8], layer_clear: [N, 'Q.layerMove(0)'],
    layer_state_is: [BO, 'Q.layerIs($0)', U8], IS_LAYER_ON: [BO, 'Q.layerIs($0)', U8], get_highest_layer: [U8, 'Q.highest($0)', U16],
    register_code: [N, 'Q.registerCode($0)', U8], unregister_code: [N, 'Q.unregisterCode($0)', U8], tap_code: [N, 'Q.tapCode($0)', U8],
    register_code16: [N, 'Q.registerCode16($0)', U16], unregister_code16: [N, 'Q.unregisterCode16($0)', U16], tap_code16: [N, 'Q.tapCode($0)', U16],
    register_mods: [N, 'Q.registerMods($0)', U8], unregister_mods: [N, 'Q.unregisterMods($0)', U8], get_mods: [U8, 'Q.mods'], clear_keyboard: [N, 'Q.clearKeyboard()'],
    reset_tap_dance: [N, 'Q.resetTapDance($0)', { k: 'ptr', to: TDSTATE }], matrix_is_on: [BO, 'Q.matrixIsOn($0,$1)', U8, U8],
    cli: [N, '0'], sei: [N, '0']
  };
  const rangeFits = (f, t) => !t.bool && (f.bool ? true : f.size < t.size && (!f.signed || t.signed) || f.size === t.size && f.signed === t.signed);
  function wrap(js, t) {
    if (t.bool) return `((${js})?1:0)`;
    if (t.size === 1) return t.signed ? `((${js})<<24>>24)` : `((${js})&255)`;
    if (t.size === 2) return t.signed ? `((${js})<<16>>16)` : `((${js})&65535)`;
    return t.signed ? `((${js})|0)` : `((${js})>>>0)`;
  }
  const promote = t => t.size < 2 ? TY.i16 : t;
  function common(a, b) {
    a = promote(a); b = promote(b);
    if (a.size !== b.size) return a.size > b.size ? a : b;
    return a.signed && b.signed ? a : a.signed ? b : a;
  }

  class Gen {
    constructor(parser, file, opts) {
      this.p = parser; this.file = file; this.opts = opts; this.uid = 0; this.cost = 0;
      this.scopes = [new Map()]; this.funcs = new Map(); this.head = []; this.fn = null; this.loops = 0; this.sw = 0;
    }
    fail(msg, at) { throw new CError(at.file || this.file, at.line, msg); }
    find(n) { for (let i = this.scopes.length - 1; i >= 0; i--) if (this.scopes[i].has(n)) return this.scopes[i].get(n); return null; }
    look(n) { return this.find(n) ? undefined : this.p.enums.get(n); }
    declare(name, type, at) {
      const s = this.scopes[this.scopes.length - 1];
      if (s.has(name)) this.fail(`"${name}" is already declared here`, at);
      const o = { js: `v${this.uid++}_${name}`, type }; s.set(name, o); return o;
    }
    unit(items) {
      for (const it of items) if (it.k === 'func' || it.k === 'proto') {
        const old = this.funcs.get(it.name);
        if (it.k === 'func' && old && old.defined) this.fail(`"${it.name}" is defined twice`, it.at);
        this.funcs.set(it.name, { js: 'f_' + it.name, ret: it.ret, params: it.params.map(p => p.type), defined: it.k === 'func' || old && old.defined });
      }
      const body = [];
      for (const it of items) {
        if (it.k === 'decl') body.push(this.decl(it, true));
        if (it.k === 'func') body.push(this.func(it));
      }
      const ex = [...this.funcs].filter(([, f]) => f.defined).map(([n, f]) => `${JSON.stringify(n)}:${f.js}`);
      const vars = [...this.scopes[0]].map(([n, v]) => `${JSON.stringify(n)}:()=>${v.js}`);
      return `"use strict";${this.head.join('')}${body.join('')}return {fn:{${ex}},vars:{${vars}}};`;
    }
    func(it) {
      this.fn = it; this.scopes.push(new Map());
      const ps = it.params.map(p => this.declare(p.name, p.type, p.at).js);
      const b = it.body.body.map(s => this.stmt(s)).join('');
      this.scopes.pop(); this.fn = null;
      return `function f_${it.name}(${ps}){if(++R.depth>64)$err(${it.at.line},"Functions call each other forever");try{${b}${it.ret.k === 'void' ? '' : 'return 0;'}}finally{R.depth--;}}\n`;
    }
    zero(t) {
      if (t.k === 'arr') return `Array.from({length:${t.n}},()=>${this.zero(t.of)})`;
      if (t.k === 'struct') return `{${Object.entries(t.fields).map(([f, ft]) => `${f}:${this.zero(ft)}`)}}`;
      return t.k === 'int' ? '0' : 'null';
    }
    init(t, e, at) {
      if (e.k !== 'list') {
        if (t.k === 'arr') this.fail('An array needs { } around its values', e.at || at);
        return this.conv(this.ex(e), t, e.at || at);
      }
      if (t.k === 'arr') {
        const slots = []; let n = 0;
        for (const it of e.items) {
          if (it.idx) { n = constEval(it.idx, x => this.look(x)); if (n === undefined) this.fail('The number in [ ] must be fixed', e.at); }
          if (t.n !== null && n >= t.n) this.fail(`Too many values: this array holds ${t.n}`, it.val.at || e.at);
          if (n > 4095) this.fail('That index is too big', e.at);
          slots[n++] = this.init(t.of, it.val, it.val.at || e.at);
        }
        if (t.n === null) t.n = slots.length;
        const all = Array.from({ length: t.n }, (_, i) => slots[i] || this.zero(t.of));
        return `[${all}]`;
      }
      if (t.k === 'struct') {
        const names = Object.keys(t.fields), got = {}; let n = 0;
        for (const it of e.items) { const f = it.field || names[n]; if (!(f in t.fields)) this.fail(`${t.name} has no "${f}"`, e.at); got[f] = this.init(t.fields[f], it.val, e.at); n = names.indexOf(f) + 1; }
        return `{${names.map(f => `${f}:${got[f] || this.zero(t.fields[f])}`)}}`;
      }
      if (e.items.length === 1) return this.init(t, e.items[0].val, at);
      this.fail('Too many values here', e.at);
    }
    decl(it, global) {
      let out = '';
      for (const v of it.vars) {
        if (v.type.k === 'void') this.fail(`"${v.name}" can't be void`, v.at);
        const before = this.cost;
        const init = v.init ? this.init(v.type, v.init, v.at) : null;
        if (v.type.k === 'arr' && v.type.n === null) this.fail(`"${v.name}" needs a size or some values`, v.at);
        const o = this.declare(v.name, v.type, v.at);
        const line = `let ${o.js}=${init || this.zero(v.type)};`;
        if (!global && v.isStatic) { this.head.push(line); this.cost = before; } else out += global ? line : `R.c+=${this.cost - before + 1};${line}`;
      }
      return out;
    }
    timed(f) { const c = this.cost; const js = f(); return [js, this.cost - c]; }
    truth(e) { const x = this.ex(e); if (x.type.k === 'void') this.fail('This gives no value to test', e.at || { line: 0 }); return x.js; }
    stmt(s) {
      switch (s.k) {
        case 'empty': return ';';
        case 'block': { this.scopes.push(new Map()); const b = s.body.map(x => this.stmt(x)).join(''); this.scopes.pop(); return `{${b}}`; }
        case 'decl': return this.decl(s, false);
        case 'expr': { const [js, c] = this.timed(() => this.ex(s.e).js); return `R.c+=${c};${js};`; }
        case 'if': { const [c, n] = this.timed(() => this.truth(s.c)); return `R.c+=${n + 2};if(${c}){${this.stmt(s.a)}}${s.b ? `else{${this.stmt(s.b)}}` : ''}`; }
        case 'while': case 'do': case 'for': {
          this.scopes.push(new Map());
          const init = s.init ? this.stmt(s.init) : '';
          const [c, cn] = this.timed(() => s.c ? this.truth(s.c) : '1');
          const [st, sn] = this.timed(() => s.step ? this.ex(s.step).js : '');
          this.loops++; const body = this.stmt(s.body); this.loops--;
          this.scopes.pop();
          const tick = `R.c+=${cn + sn + 3};if(++R.n>R.max||R.c>R.lim)$err(${s.line},"This loop never finishes");`;
          if (s.k === 'do') return `do{${tick}${body}}while(${c});`;
          return `{${init}for(;${c};${st}){${tick}${body}}}`;
        }
        case 'switch': {
          const e = this.ex(s.e), v = `s${this.uid++}`; this.int(e, s.e.at);
          this.sw++; this.scopes.push(new Map());
          let started = false;
          const parts = s.parts.map(p => {
            if (p.k === 'case') { started = true; const a = this.ex(p.a), b = p.b && this.ex(p.b); return b ? `case ${v}>=${a.js}&&${v}<=${b.js}:` : `case ${v}===${a.js}:`; }
            if (p.k === 'default') { started = true; return 'default:'; }
            if (!started) this.fail('Code inside switch must come after a case', p);
            return this.stmt(p);
          }).join('');
          this.scopes.pop(); this.sw--;
          return `R.c+=6;{const ${v}=${e.js};switch(true){${parts}}}`;
        }
        case 'break': if (!this.loops && !this.sw) this.fail('break only works inside a loop or switch', s); return 'break;';
        case 'continue': if (!this.loops) this.fail('continue only works inside a loop', s); return 'continue;';
        case 'return': {
          const r = this.fn.ret;
          if (!s.e) { if (r.k !== 'void') this.fail(`${this.fn.name} must return a ${typeName(r)}`, s); return 'return;'; }
          if (r.k === 'void') this.fail(`${this.fn.name} is void, so it can't return a value`, s);
          const [js, c] = this.timed(() => this.conv(this.ex(s.e), r, s.at)); return `R.c+=${c + 4};return ${js};`;
        }
      }
      throw new Error('stmt ' + s.k);
    }
    int(x, at) { if (x.type.k !== 'int') this.fail(`Expected a number here, but this is a ${typeName(x.type)}`, at); return x; }
    conv(x, t, at) {
      if (t.k === 'int') {
        if (t.bool && (x.type.k === 'ptr')) return `(${x.js}?1:0)`;
        this.int(x, at); return rangeFits(x.type, t) ? x.js : wrap(x.js, t);
      }
      if (t.k === 'ptr') {
        if (x.isNull) return 'null';
        if (x.type.k === 'arr') return `{a:${x.js},o:0}`;
        if (x.type.k === 'ptr') return x.js;
        this.fail(`Expected a ${typeName(t)} here`, at);
      }
      if (t.k === x.type.k) return x.js;
      this.fail(`Can't put a ${typeName(x.type)} into a ${typeName(t)}`, at);
    }
    lv(e) {
      if (e.k === 'id') {
        const m = REG.exec(e.v);
        if (m && !this.find(e.v)) return { type: U8, get: `R.rd("${m[1]}","${m[2]}")`, set: v => `R.wr("${m[1]}","${m[2]}",${v})` };
        if (e.v === 'layer_state') return { type: U16, get: 'Q.layerState', set: v => `Q.setLayers(${v})` };
        const v = this.find(e.v);
        if (!v) return null;
        return { type: v.type, get: v.js, set: x => `(${v.js}=${x})` };
      }
      if (e.k === 'idx') {
        const a = this.ex(e.a), i = this.int(this.ex(e.i), e.at), L = e.at.line; this.cost += 3;
        const nm = JSON.stringify(e.a.k === 'id' ? e.a.v : 'array');
        if (a.type.k === 'arr') return { type: a.type.of, get: `$g(${a.js},${i.js},${L},${nm})`, set: v => `$s(${a.js},${i.js},${v},${L},${nm})`, rmw: f => `$m(${a.js},${i.js},${f},${L},${nm},0)`, post: f => `$m(${a.js},${i.js},${f},${L},${nm},1)`, ptr: `{a:${a.js},o:${i.js}}` };
        if (a.type.k === 'ptr' && a.type.to.k !== 'struct' && a.type.to.k !== 'void') return { type: a.type.to, get: `$pg(${a.js},${i.js},${L},${nm})`, set: v => `$ps(${a.js},${i.js},${v},${L},${nm})`, rmw: f => `$pm(${a.js},${i.js},${f},${L},${nm},0)`, post: f => `$pm(${a.js},${i.js},${f},${L},${nm},1)`, ptr: `$pa(${a.js},${i.js})` };
        this.fail(`You can't use [ ] on a ${typeName(a.type)}`, e.at);
      }
      if (e.k === 'mem') {
        const o = this.ex(e.e), t = o.type.k === 'ptr' ? o.type.to : o.type; this.cost += 2;
        if (t.k !== 'struct') this.fail(`"${e.f}" needs a struct on its left, not a ${typeName(o.type)}`, e.at);
        if (e.arrow !== (o.type.k === 'ptr')) this.fail(e.arrow ? 'Use . here instead of ->' : 'Use -> here instead of .', e.at);
        if (!(e.f in t.fields)) this.fail(`${t.name} has no "${e.f}"`, e.at);
        return { type: t.fields[e.f], get: `${o.js}.${e.f}`, set: v => `(${o.js}.${e.f}=${v})` };
      }
      if (e.k === 'un' && e.op === '*') {
        const p = this.ex(e.e), L = e.at.line;
        if (p.type.k === 'arr') return this.lv({ k: 'idx', a: e.e, i: { k: 'num', v: { val: 0, suf: '' }, at: e.at }, at: e.at });
        if (p.type.k !== 'ptr') this.fail('* needs a pointer', e.at);
        if (p.type.to.k === 'struct') return { type: p.type.to, get: p.js, set: () => this.fail('Copying whole structs is not supported here', e.at) };
        return { type: p.type.to, get: `$pg(${p.js},0,${L},"pointer")`, set: v => `$ps(${p.js},0,${v},${L},"pointer")`, rmw: f => `$pm(${p.js},0,${f},${L},"pointer",0)`, post: f => `$pm(${p.js},0,${f},${L},"pointer",1)` };
      }
      return null;
    }
    arith(op, a, b, at) {
      this.int(a, at); this.int(b, at);
      if (op === '<<' || op === '>>') {
        const t = promote(a.type), bits = t.size * 8; this.cost += /^\d+$/.test(b.js) ? 2 : 8;
        if (op === '<<') return { js: wrap(`$shl(${a.js},${b.js},${bits})`, t), type: t };
        return { js: t.signed ? `(${a.js}>>Math.min(${b.js},31))` : `$shr(${a.js},${b.js})`, type: t };
      }
      const t = common(a.type, b.type), x = this.conv(a, t, at), y = this.conv(b, t, at);
      this.cost += (op === '/' || op === '%') ? 200 : t.size;
      if (op === '*') return { js: wrap(`Math.imul(${x},${y})`, t), type: t };
      if (op === '/' || op === '%') return { js: wrap(`$div(${x},${y},${op === '%' ? 1 : 0},${at.line})`, t), type: t };
      if (op === '&' || op === '|' || op === '^') return { js: t.size === 4 && !t.signed ? `((${x}${op}${y})>>>0)` : `(${x}${op}${y})`, type: t };
      if (op === '+' || op === '-') return { js: wrap(`${x}${op}${y}`, t), type: t };
      return { js: `(${x}${op === '==' ? '===' : op === '!=' ? '!==' : op}${y}?1:0)`, type: TY.i16 };
    }
    ex(e) {
      switch (e.k) {
        case 'num': {
          const { val, hex, suf } = e.v;
          let t = val <= 32767 ? TY.i16 : val <= 65535 && hex ? TY.u16 : val <= 0x7fffffff ? TY.i32 : TY.u32;
          if (suf.includes('u')) t = t.size === 2 ? TY.u16 : TY.u32;
          if (suf.includes('l')) t = t.signed ? TY.i32 : TY.u32;
          return { js: String(val), type: t };
        }
        case 'str': return { js: JSON.stringify(e.v), type: TY.str };
        case 'id': {
          const l = this.lv(e);
          if (l) { this.cost += l.type.size || 1; return { js: l.get, type: l.type }; }
          if (this.p.enums.has(e.v)) return { js: String(this.p.enums.get(e.v)), type: TY.i16 };
          if (e.v === 'true' || e.v === 'false') return { js: e.v === 'true' ? '1' : '0', type: BO };
          if (e.v === 'NULL') return { js: 'null', type: { k: 'ptr', to: TY.void }, isNull: true };
          const kc = KW.keycodes.codes[e.v];
          if (kc !== undefined) return { js: String(kc), type: U16 };
          if (KW.keycodes.modBits[e.v] !== undefined) return { js: String(KW.keycodes.modBits[e.v]), type: U8 };
          if (this.funcs.has(e.v)) return { js: this.funcs.get(e.v).js, type: { k: 'fn', name: 'function' } };
          const bit = /^P([BCDEF])([0-7])$/.exec(e.v);
          if (bit) return { js: bit[2], type: TY.i16 };
          this.fail(/^KC_/.test(e.v) ? `${e.v} is not a keycode this page knows` : /^[A-Z]+\d?[A-Z]*$/.test(e.v) && !e.v.includes('_') ? `"${e.v}" is not defined. Only the DDRx, PORTx and PINx registers exist here` : `"${e.v}" is not defined`, e.at);
          break;
        }
        case 'idx': case 'mem': { const l = this.lv(e); return { js: l.get, type: l.type }; }
        case 'comma': { const a = this.ex(e.a), b = this.ex(e.b); return { js: `(${a.js},${b.js})`, type: b.type }; }
        case 'cond': {
          const c = this.truth(e.c), a = this.ex(e.a), b = this.ex(e.b);
          if (a.type.k !== 'int' || b.type.k !== 'int') { if (a.type.k !== b.type.k) this.fail('Both sides of ? : must be the same kind of value', e.at); return { js: `(${c}?${a.js}:${b.js})`, type: a.type }; }
          const t = common(a.type, b.type); return { js: `(${c}?${this.conv(a, t, e.at)}:${this.conv(b, t, e.at)})`, type: t };
        }
        case 'cast': { const x = this.ex(e.e); if (e.type.k === 'void') return { js: x.js, type: TY.void }; return { js: this.conv(x, e.type, e.at), type: e.type }; }
        case 'sizeof': {
          const sz = t => t.k === 'arr' ? t.n * sz(t.of) : t.k === 'struct' ? Object.values(t.fields).reduce((s, f) => s + sz(f), 0) : t.size || 2;
          return { js: String(sz(e.type || this.ex(e.e).type)), type: U16 };
        }
        case 'un': return this.unary(e);
        case 'pre': case 'post': {
          const l = this.lv(e.e); if (!l) this.fail(`${e.op} needs a variable`, e.at);
          this.int({ type: l.type }, e.at); this.cost += 1 + l.type.size;
          const op = e.op[0], next = v => wrap(`${v}${op}1`, l.type);
          if (l.rmw) return { js: (e.k === 'post' ? l.post : l.rmw)(`$=>${next('$')}`), type: l.type };
          const set = l.set(next(l.get));
          return { js: e.k === 'post' ? `$post(${l.get},${set})` : set, type: l.type };
        }
        case 'assign': {
          const l = this.lv(e.l); if (!l && e.l.k === 'id') this.ex(e.l); if (!l) this.fail('The left side of = must be a variable', e.at);
          if (l.type.k === 'arr') this.fail("You can't assign a whole array. Use memcpy", e.at);
          if (l.type.k === 'struct') this.fail('Copying whole structs is not supported here', e.at);
          this.cost += 1 + (l.type.size || 2);
          const r = this.ex(e.r);
          if (e.op === '=') return { js: l.set(this.conv(r, l.type, e.at)), type: l.type };
          const op = e.op.slice(0, -1);
          if (l.rmw) return { js: l.rmw(`$=>${this.conv(this.arith(op, { js: '$', type: l.type }, r, e.at), l.type, e.at)}`), type: l.type };
          return { js: l.set(this.conv(this.arith(op, { js: l.get, type: l.type }, r, e.at), l.type, e.at)), type: l.type };
        }
        case 'bin': {
          if (e.op === '&&' || e.op === '||') { this.cost += 2; return { js: `(${this.truth(e.l)}${e.op}${this.truth(e.r)}?1:0)`, type: TY.i16 }; }
          const a = this.ex(e.l), b = this.ex(e.r);
          if (a.type.k === 'ptr' || a.type.k === 'arr' || b.type.k === 'ptr') {
            if (e.op === '==' || e.op === '!=') { if (b.isNull || a.isNull) return { js: `(${a.js}${e.op}${b.js}?1:0)`, type: TY.i16 }; this.fail('Comparing pointers is only supported against NULL', e.at); }
            if (e.op === '+' && b.type.k === 'int' && (a.type.k === 'arr' || a.type.to.k === 'int')) return { js: `$pa(${this.conv(a, { k: 'ptr' }, e.at)},${b.js})`, type: { k: 'ptr', to: a.type.k === 'arr' ? a.type.of : a.type.to } };
            this.fail('That pointer math is not supported here', e.at);
          }
          return this.arith(e.op, a, b, e.at);
        }
        case 'call': return this.call(e);
      }
      throw new Error('expr ' + e.k);
    }
    unary(e) {
      if (e.op === '*') { const l = this.lv(e); return { js: l.get, type: l.type }; }
      if (e.op === '&') {
        const l = this.lv(e.e);
        if (l && l.type.k === 'struct') return { js: l.get, type: { k: 'ptr', to: l.type } };
        if (l && l.ptr) return { js: l.ptr, type: { k: 'ptr', to: l.type } };
        this.fail('& only works on array elements and structs here', e.at);
      }
      const x = this.ex(e.e);
      if (e.op === '!') { this.cost += 1; return { js: `(${x.js}?0:1)`, type: TY.i16 }; }
      this.int(x, e.at); const t = promote(x.type); this.cost += t.size;
      if (e.op === '~') return { js: wrap(`~${x.js}`, t), type: t };
      return { js: e.op === '-' ? wrap(`-${x.js}`, t) : x.js, type: t };
    }
    call(e) {
      if (e.f.k !== 'id') this.fail('Only plain function calls are supported here', e.at);
      const n = e.f.v; this.cost += 8;
      const count = (want) => { if (e.args.length !== want) this.fail(`${n} takes ${want} value(s), got ${e.args.length}`, e.at); };
      const user = this.funcs.get(n);
      if (user) {
        if (!user.defined) this.fail(`${n} is declared but never written`, e.at);
        count(user.params.length);
        return { js: `${user.js}(${e.args.map((a, i) => this.conv(this.ex(a), user.params[i], a.at || e.at))})`, type: user.ret };
      }
      if (KEYFN[n]) {
        count(KEYFN[n].length);
        if (n === 'TD' && !this.opts.tapDance) this.fail('TD() needs TAP_DANCE_ENABLE = yes in rules.mk', e.at);
        const v = constEval(e, x => this.look(x));
        if (v === undefined) { e.args.forEach(a => this.ex(a)); this.fail(`The values in ${n}( ) must be fixed`, e.at); }
        return { js: String(v), type: U16 };
      }
      const b = BUILTINS[n];
      if (b) {
        count(b.length - 2);
        const args = e.args.map((a, i) => this.conv(this.ex(a), b[i + 2], a.at || e.at));
        return { js: b[1].replace(/\$(\d)/g, (_, i) => args[i]), type: b[0] };
      }
      if (n === '_BV') { count(1); return this.arith('<<', { js: '1', type: TY.i16 }, this.ex(e.args[0]), e.at); }
      if (/^ACTION_TAP_DANCE_/.test(n)) {
        const kinds = { ACTION_TAP_DANCE_DOUBLE: 2, ACTION_TAP_DANCE_LAYER_MOVE: 2, ACTION_TAP_DANCE_LAYER_TOGGLE: 2, ACTION_TAP_DANCE_FN: 1, ACTION_TAP_DANCE_FN_ADVANCED: 3 };
        if (!(n in kinds)) this.fail(`${n} is not supported here`, e.at);
        count(kinds[n]);
        const isFn = /_FN/.test(n);
        const a = e.args.map(x => { const v = this.ex(x); if (isFn ? !(v.type.k === 'fn' || v.isNull) : v.type.k !== 'int') this.fail(isFn ? `${n} needs function names` : `${n} needs keycodes`, e.at); return v.js; });
        return { js: `{kind:"${n.slice(17)}",args:[${a}]}`, type: TY.opaque };
      }
      if (n === 'SEND_STRING') { count(1); const s = this.ex(e.args[0]); if (s.type.k !== 'str') this.fail('SEND_STRING needs text in quotes', e.at); return { js: `Q.sendString(${s.js})`, type: N }; }
      if (n === 'uprintf' || n === 'dprintf' || n === 'xprintf' || n === 'uprint' || n === 'print') {
        const a = e.args.map(x => this.ex(x)); if (!a.length || a[0].type.k !== 'str') this.fail(`${n} needs text in quotes first`, e.at);
        return { js: `R.print(${a.map(x => x.js)})`, type: N };
      }
      if (n === 'pgm_read_byte' || n === 'pgm_read_word') { count(1); const l = this.lv({ k: 'un', op: '*', e: e.args[0], at: e.at }); return { js: l.get, type: n === 'pgm_read_word' ? U16 : U8 }; }
      if (n === 'memset' || n === 'memcpy' || n === 'memcmp') {
        count(3);
        const pa = x => { const v = this.ex(x); if (v.type.k === 'arr' && v.type.of.k !== 'int' || v.type.k !== 'arr' && !(v.type.k === 'ptr' && v.type.to.k === 'int')) this.fail(`${n} here only works on flat arrays of numbers`, e.at); return [this.conv(v, { k: 'ptr' }, e.at), (v.type.of || v.type.to).size]; };
        const [a, sz] = pa(e.args[0]), len = this.int(this.ex(e.args[2]), e.at).js; this.cost += 40;
        if (n === 'memset') { const v = constEval(e.args[1], x => this.look(x)); if (v !== 0) this.fail('memset here can only fill with 0', e.at); return { js: `$mset(${a},${len}/${sz},${e.at.line})`, type: N }; }
        const [b2, sz2] = pa(e.args[1]); if (sz !== sz2) this.fail(`${n} needs two arrays of the same type here`, e.at);
        return { js: `$m${n.slice(3)}(${a},${b2},${len}/${sz},${e.at.line})`, type: n === 'memcmp' ? TY.i16 : N };
      }
      this.fail(`"${n}" is not a function this page can run`, e.at);
    }
  }
  const HELPERS = `
const $err=(l,m)=>{throw new $E($file,l,m,true)};
const $ck=(a,i,l,n)=>{if(i<0||i>=a.length)$err(l,n+"["+i+"] is past the end. Its last slot is ["+(a.length-1)+"]")};
const $g=(a,i,l,n)=>{const v=a[i];if(v===undefined)$ck(a,i,l,n);return v};
const $s=(a,i,v,l,n)=>{$ck(a,i,l,n);return a[i]=v};
const $m=(a,i,f,l,n,p)=>{$ck(a,i,l,n);const o=a[i];a[i]=f(o);return p?o:a[i]};
const $np=(p,l)=>{if(!p)$err(l,"This pointer is NULL")};
const $pg=(p,i,l,n)=>{$np(p,l);return $g(p.a,p.o+i,l,n)};
const $ps=(p,i,v,l,n)=>{$np(p,l);return $s(p.a,p.o+i,v,l,n)};
const $pm=(p,i,f,l,n,q)=>{$np(p,l);return $m(p.a,p.o+i,f,l,n,q)};
const $pa=(p,i)=>({a:p.a,o:p.o+i});
const $post=(o,_)=>o;
const $shl=(a,b,w)=>b>=w||b<0?0:a<<b;
const $shr=(a,b)=>b>31?0:a>>>b;
const $div=(a,b,m,l)=>{if(b===0)$err(l,"Divide by zero");return m?a%b:Math.trunc(a/b)};
const $mset=(p,n,l)=>{for(let i=0;i<n;i++)$ps(p,i,0,l,"array")};
const $mcpy=(p,q,n,l)=>{for(let i=0;i<n;i++)$ps(p,i,$pg(q,i,l,"array"),l,"array")};
const $mcmp=(p,q,n,l)=>{for(let i=0;i<n;i++){const d=$pg(p,i,l,"array")-$pg(q,i,l,"array");if(d)return d<0?-1:1}return 0};
`;
  function compileUnit(src, file, macros, opts = {}) {
    const toks = preprocess(src, file, macros, opts.natives);
    const cols = opts.cols || 8;
    const types = Object.assign({}, BASE_TYPES, { matrix_row_t: cols <= 8 ? TY.u8 : cols <= 16 ? TY.u16 : TY.u32 });
    const p = new Parser(toks, types);
    const items = p.unit();
    const js = new Gen(p, file, opts).unit(items);
    const make = new Function('R', 'Q', '$E', '$file', HELPERS + js.replace('"use strict";', ''));
    return { js, enums: p.enums, load: (R, Q) => make(R, Q, CError, file) };
  }
  function macroValue(macros, name) {
    const m = macros.get(name);
    if (!m) return undefined;
    if (!m.body.length) return true;
    const ex = expand(m.body, macros, null, new Set([name]));
    try { return constEval(new Parser(ex.concat([{ t: 'p', v: ';', line: m.line, file: m.file }]), {}).expr(), x => ({ true: 1, false: 0 })[x]); } catch (e) { return undefined; }
  }
  KW.cc = { CError, preprocess, compileUnit, macroValue, lex };
})(globalThis.KW = globalThis.KW || {});
if (typeof module !== 'undefined') module.exports = globalThis.KW;
