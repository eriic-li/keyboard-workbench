(function (KW) {
  'use strict';
  const { QK } = KW.keycodes;
  const NOKEY = null;
  // Follows QMK's action_tapping.c, process_tap_dance.c, action.c and report.c for the features below.
  class Core {
    // env: {now(): whole ms, wait(ms), send(report), print(text)}   cfg: {term, permissive, holdOnOther, nkro, nkroBits, spec, eps6, epsN}
    constructor(env, cfg, map) {
      Object.assign(this, { env, cfg, keymaps: map.keymaps, tds: map.tds || [], user: map.user || {}, tdNames: map.tdNames || [] });
      this.layerState = 0; this.mods = 0; this.weak = 0; this.slots = [0, 0, 0, 0, 0, 0]; this.over = []; this.bits = new Array(cfg.nkroBits).fill(0);
      this.nkro = cfg.nkro; this.last = ''; this.cache = new Map(); this.tapKey = NOKEY; this.wait = []; this.td = new Map(); this.activeTd = 0; this.lastTap = 0;
      this.matrix = []; this.source = {}; this.current = null; this.dropped = 0; this.notes = [];
    }
    note(kind, d) { if (this.env.note) this.env.note(kind, d); }
    // layers
    setLayers(s) { s &= 65535; if (this.user.layer_state_set_user) s = this.user.layer_state_set_user(s); if (s !== this.layerState) { this.layerState = s; this.note('layer', this.highest(s)); } return s; }
    layerOn(l) { this.setLayers(this.layerState | 1 << l); }
    layerOff(l) { this.setLayers(this.layerState & ~(1 << l)); }
    layerInvert(l) { this.setLayers(this.layerState ^ 1 << l); }
    layerMove(l) { this.setLayers(l ? 1 << l : 0); }
    layerIs(l) { return l === 0 && !this.layerState || this.layerState >> l & 1 ? 1 : 0; }
    highest(s) { let h = 0; for (let i = 0; i < 16; i++) if (s >> i & 1) h = i; return h; }
    at(l, r, c) { const m = this.keymaps[l]; return m && m[r] && m[r][c] !== undefined ? m[r][c] : 0; }
    layerFor(r, c) { for (let l = 15; l > 0; l--) if (this.layerState >> l & 1 && l < this.keymaps.length && this.at(l, r, c) !== 1) return l; return 0; }
    keycode(rec, update) {
      const { row, col } = rec.event.key, id = row * 32 + col;
      if (rec.event.pressed && update) { const l = this.layerFor(row, col); this.cache.set(id, l); return this.at(l, row, col); }
      return this.at(rec.event.pressed ? this.layerFor(row, col) : this.cache.get(id) || 0, row, col);
    }
    // report
    registerMods(m) { this.mods |= m; this.send(); }
    unregisterMods(m) { this.mods &= ~m; this.send(); }
    registerCode(k) {
      if (!k || k === 1) return;
      if (this.current !== null) this.source[k] = this.current;
      if (k >= 0xe0 && k <= 0xe7) return this.registerMods(1 << k - 0xe0);
      if (this.nkro) { if (k >> 3 < this.bits.length) this.bits[k >> 3] |= 1 << (k & 7); else this.note('nobit', k); }
      else if (!this.slots.includes(k) && !this.over.includes(k)) {
        const i = this.slots.indexOf(0);
        if (i >= 0) this.slots[i] = k; else { this.dropped++; if (this.cfg.spec) this.over.push(k); this.note('drop', k); }
      }
      this.send();
    }
    unregisterCode(k) {
      if (!k || k === 1) return;
      if (k >= 0xe0 && k <= 0xe7) return this.unregisterMods(1 << k - 0xe0);
      if (k >> 3 < this.bits.length) this.bits[k >> 3] &= ~(1 << (k & 7));
      const i = this.slots.indexOf(k);
      if (i >= 0) this.slots[i] = this.over.shift() || 0;
      this.over = this.over.filter(x => x !== k);
      this.send();
    }
    static split(k) { const hi = k >> 8 & 31; return { code: k & 255, mods: hi & 16 ? (hi & 15) << 4 : hi & 15 }; }
    registerCode16(k) { const { code, mods } = Core.split(k); if (mods) { this.weak |= mods; this.send(); } this.registerCode(code); }
    unregisterCode16(k) { const { code, mods } = Core.split(k); this.unregisterCode(code); if (mods) { this.weak &= ~mods; this.send(); } }
    tapCode(k) { this.registerCode16(k); this.unregisterCode16(k); }
    sendString(s) {
      const { info } = KW.keycodes;
      for (const ch of s) {
        const k = Object.values(info).find(i => i.usage < 0x54 && (i.plain === ch || i.shifted === ch));
        if (k) this.tapCode(k.plain === ch ? k.usage : 0x200 | k.usage);
      }
    }
    clearKeyboard() { this.mods = 0; this.weak = 0; this.slots.fill(0); this.over = []; this.bits.fill(0); this.send(); }
    send() {
      const m = this.mods | this.weak;
      const bytes = this.nkro ? [6, m, ...this.bits] : [m, 0, ...(this.over.length ? Array(6).fill(1) : this.slots)];
      const key = this.nkro + ':' + bytes;
      if (key === this.last) return;
      this.last = key;
      const cap = this.nkro ? this.cfg.epsN : this.cfg.eps6;
      this.env.send({ nkro: this.nkro, bytes, sent: Math.min(cap, bytes.length), cap });
    }
    setNkro(on) { if (on === this.nkro) return; this.clearKeyboard(); this.nkro = on; this.last = ''; this.send(); }
    matrixIsOn(r, c) { return this.matrix[r] >> c & 1; }
    // one key event in
    exec(row, col, pressed) {
      const rec = { event: { key: { row, col }, pressed: pressed ? 1 : 0, time: this.env.now() & 65535 }, tap: { count: 0, interrupted: 0 } };
      this.tapping(rec);
    }
    tick() { this.tapping({ event: { key: null, pressed: 0, time: this.env.now() & 65535 }, tap: { count: 0, interrupted: 0 } }); }
    tapping(rec) {
      if (!rec.event.key && !this.tapKey && !this.wait.length) return;
      if (!this.process(rec)) {
        if (this.wait.length >= 7) { this.clearKeyboard(); this.wait = []; this.tapKey = NOKEY; } else this.wait.push(rec);
      }
      while (this.wait.length && this.process(this.wait[0])) this.wait.shift();
    }
    isTap(rec) { const k = this.keycode(rec, false); return k >= 0x2000 && k < 0x5000; }
    termFor(rec) { return this.user.get_tapping_term && this.cfg.termPerKey ? this.user.get_tapping_term(this.keycode(rec, false), rec) : this.cfg.term; }
    within(ev) { return (ev.time - this.tapKey.event.time & 65535) < this.termFor(this.tapKey); }
    typed(ev) { return this.wait.some(w => w.event.key && w.event.key.row === ev.key.row && w.event.key.col === ev.key.col && w.event.pressed !== ev.pressed); }
    scanTap() {
      const t = this.tapKey;
      if (t.tap.count > 0 || !t.event.pressed) return;
      for (const w of this.wait) if (this.same(w, t) && !w.event.pressed && this.within(w.event)) { t.tap.count = 1; w.tap.count = 1; this.run(t); return; }
    }
    same(a, b) { return !!(a.event.key && b.event.key && a.event.key.row === b.event.key.row && a.event.key.col === b.event.key.col); }
    process(rec) {
      const ev = rec.event, real = !!ev.key, clone = r => ({ event: Object.assign({}, r.event), tap: Object.assign({}, r.tap) });
      if (!this.tapKey) {
        if (real) { if (ev.pressed && this.isTap(rec)) { this.tapKey = clone(rec); this.scanTap(); } else this.run(rec); }
        return true;
      }
      const t = this.tapKey, mine = real && this.same(rec, t);
      const restart = () => { this.tapKey = clone(rec); this.scanTap(); return true; };
      const release = () => this.run({ event: Object.assign({}, t.event, { pressed: 0, time: ev.time }), tap: t.tap });
      if (t.event.pressed) {
        if (this.within(ev)) {
          if (!real) return true;
          if (t.tap.count === 0) {
            if (mine && !ev.pressed) { t.tap.count = 1; this.run(t); rec.tap = Object.assign({}, t.tap); return false; }
            if (!ev.pressed && this.typed(ev) && this.cfg.permissive) { this.run(t); this.tapKey = NOKEY; return false; }
            if (!ev.pressed && !this.typed(ev)) {
              const k = this.keycode(rec, false);
              if (k >= 0xe0 && k <= 0xe7 || k >= QK.MO && k < QK.MO + 32 || k >= 0x2000 && k < 0x4000 && rec.tap.count === 0) return false;
              this.run(rec); return true;
            }
            if (ev.pressed) { t.tap.interrupted = 1; if (this.cfg.holdOnOther) { this.run(t); this.tapKey = NOKEY; } }
            return false;
          }
          if (mine && !ev.pressed) { rec.tap = Object.assign({}, t.tap); this.run(rec); this.tapKey = clone(rec); return true; }
          if (ev.pressed && this.isTap(rec)) { if (t.tap.count > 1) release(); return restart(); }
          this.run(rec); return true;
        }
        if (t.tap.count === 0) { this.run(t); this.tapKey = NOKEY; return false; }
        if (!real) return true;
        if (mine && !ev.pressed) { rec.tap = Object.assign({}, t.tap); this.run(rec); this.tapKey = NOKEY; return true; }
        if (ev.pressed && this.isTap(rec)) { if (t.tap.count > 1) release(); return restart(); }
        this.run(rec); return true;
      }
      if (this.within(ev)) {
        if (!real) return true;
        if (ev.pressed) {
          if (mine) {
            if (!t.tap.interrupted && t.tap.count > 0) { rec.tap = Object.assign({}, t.tap); rec.tap.count = Math.min(15, rec.tap.count + 1); this.run(rec); this.tapKey = clone(rec); return true; }
            this.tapKey = clone(rec); return true;
          }
          if (this.isTap(rec)) return restart();
          t.tap.interrupted = 1;
        }
        this.run(rec); return true;
      }
      this.tapKey = NOKEY;
      return false;
    }
    // a settled event
    run(rec) {
      if (!rec.event.key) return;
      const down = !!rec.event.pressed, prevSource = this.current;
      this.current = rec.event.key.row * 32 + rec.event.key.col;
      try {
        let k = this.keycode(rec, true);
        if (this.interruptTd(k, down)) k = this.keycode(rec, true);
        if (this.user.process_record_user && !this.user.process_record_user(k, rec)) return;
        if (k >= QK.TD && k < QK.TD + 256) return void this.tapDance(k, down);
        if (k < 0x100) down ? this.registerCode(k) : this.unregisterCode(k);
        else if (k < 0x2000) down ? this.registerCode16(k) : this.unregisterCode16(k);
        else if (k < 0x5000) {
          const lt = k >= 0x4000, arg = k >> 8 & (lt ? 15 : 31), code = k & 255;
          if (down) this.note('taphold', { tap: rec.tap.count > 0, k });
          if (rec.tap.count > 0) { down ? this.registerCode(code) : this.unregisterCode(code); }
          else if (lt) down ? this.layerOn(arg) : this.layerOff(arg);
          else { const m = Core.split(k & 0x1fff).mods; down ? this.registerMods(m) : this.unregisterMods(m); }
        } else if (k >= QK.TO && k < QK.TO + 32) { if (down) this.layerMove(k & 31); }
        else if (k >= QK.MO && k < QK.MO + 32) down ? this.layerOn(k & 31) : this.layerOff(k & 31);
        else if (k >= QK.TG && k < QK.TG + 32) { if (down) this.layerInvert(k & 31); }
        else if (down && k === QK.NK_ON) this.setNkro(true);
        else if (down && k === QK.NK_OFF) this.setNkro(false);
        else if (down && k === QK.NK_TOGG) this.setNkro(!this.nkro);
      } finally { this.current = prevSource; }
    }
    // tap dance
    tdCall(st, which) {
      const a = this.tds[st.index]; if (!a) return;
      const [x, y] = a.args, two = st.count === 2;
      const prev = this.current; this.current = st.src;
      if (a.kind === 'FN') { if (which === 'finished' && x) x(st, null); }
      else if (a.kind === 'FN_ADVANCED') { const f = a.args[{ tap: 0, finished: 1, reset: 2 }[which]]; if (f) f(st, null); }
      else if (a.kind === 'DOUBLE') {
        if (which === 'tap' && two) { this.registerCode16(y); st.finished = 1; }
        if (which === 'finished') this.registerCode16(x);
        if (which === 'reset') { if (st.count === 1) this.unregisterCode16(x); else if (two) this.unregisterCode16(y); }
      } else {
        if (which === 'tap' && two && a.kind === 'LAYER_MOVE') { this.layerMove(y); st.finished = 1; }
        if (which === 'finished') { if (st.count === 1) this.registerCode16(x); else if (two) this.layerInvert(y); }
        if (which === 'reset' && st.count === 1) this.unregisterCode16(x);
      }
      this.current = prev;
    }
    tapDance(k, down) {
      const index = k & 255; if (index >= this.tds.length) return;
      let st = this.td.get(index);
      if (!st) { if (!down) return; st = { index, count: 0, pressed: 0, finished: 0, interrupted: 0, interrupting_keycode: 0, weak_mods: 0, src: this.current }; this.td.set(index, st); }
      st.pressed = down ? 1 : 0;
      if (down) { this.lastTap = this.env.now(); st.count++; this.tdCall(st, 'tap'); this.activeTd = st.finished ? 0 : k; }
      else if (st.finished) { this.resetTapDance(st); }
    }
    finishTd(st) {
      if (!st.finished) { st.finished = 1; this.note('tapdance', { count: st.count }); this.tdCall(st, 'finished'); }
      this.activeTd = 0;
      if (!st.pressed) this.resetTapDance(st);
    }
    resetTapDance(st) { this.tdCall(st, 'reset'); this.send(); this.td.delete(st.index); if ((this.activeTd & 255) === st.index) this.activeTd = 0; }
    interruptTd(k, down) {
      if (!down || !this.activeTd || k === this.activeTd) return false;
      const st = this.td.get(this.activeTd & 255); if (!st) return false;
      st.interrupted = 1; st.interrupting_keycode = k; this.finishTd(st); return true;
    }
    tdTask() {
      if (!this.activeTd || this.env.now() - this.lastTap <= this.cfg.term) return;
      const st = this.td.get(this.activeTd & 255); if (st && !st.interrupted) this.finishTd(st);
    }
  }

  // The computer's side of the cable. US layout, Num Lock on, no key repeat.
  class Host {
    constructor() { this.keys = new Set(); this.mods = 0; this.caps = false; this.text = ''; this.phantom = false; }
    receive(rep, t) {
      const b = rep.bytes.map((x, i) => i < rep.sent ? x : 0), out = [], { info, MODS, legend } = KW.keycodes;
      const mods = rep.nkro ? b[1] : b[0];
      for (let i = 0; i < 8; i++) if ((mods ^ this.mods) >> i & 1) out.push({ t, usage: 0xe0 + i, down: !!(mods >> i & 1), name: MODS[i] });
      this.mods = mods;
      let keys;
      this.phantom = !rep.nkro && b.slice(2).includes(1);
      if (this.phantom) { out.push({ t, phantom: true, name: 'ErrorRollOver' }); return out; }
      if (rep.nkro) { keys = new Set(); for (let i = 2; i < b.length; i++) for (let j = 0; j < 8; j++) if (b[i] >> j & 1) keys.add((i - 2) * 8 + j); }
      else keys = new Set(b.slice(2).filter(x => x > 3));
      for (const k of this.keys) if (!keys.has(k)) out.push({ t, usage: k, down: false, name: legend(k) });
      for (const k of keys) if (!this.keys.has(k)) {
        const e = { t, usage: k, down: true, name: legend(k) }, inf = info[k];
        const shift = !!(mods & 0x22), cmd = mods & 0xdd;
        if (k === 0x39) this.caps = !this.caps;
        if (inf && inf.plain && !cmd) { const up = /[a-z]/.test(inf.plain) ? shift !== this.caps : shift; e.char = up ? inf.shifted : inf.plain; this.text += e.char; }
        if (k === 0x2a) this.text = this.text.slice(0, -1);
        this.text = this.text.slice(-400);
        out.push(e);
      }
      this.keys = keys;
      return out;
    }
  }
  KW.qmk = { Core, Host };
})(globalThis.KW = globalThis.KW || {});
if (typeof module !== 'undefined') module.exports = globalThis.KW;
