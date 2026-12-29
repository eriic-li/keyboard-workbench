(function (KW) {
  'use strict';
  const { K, solve, tracePath } = KW.circuit;
  const MHZ = 16, LOOP_US = 40, KEEP = 4e6;
  const COLD = [0.5, 8, 120, 3e3, 4e4, 4e5, 5e6];
  const last = (a, n) => { if (a.length > n) a.splice(0, a.length - n); };

  class Sim {
    constructor(w, files, opts = {}) {
      this.w = w; this.t = 0; this.wear = opts.wear || 'used'; this.spec = opts.spec !== false; this.highSpeed = false;
      this.rand = KW.bounce.rng(opts.seed || 7); this.seed = opts.seed || 7;
      this.faults = { keys: {}, nets: {} };
      this.down = new Set(); this.sched = new Map(); this.events = []; this.presses = []; this.latest = null;
      this.traces = w.keys.map(() => ({ contact: [[0, false]], raw: [[0, false]], cooked: [[0, false]], usb: [[0, false]], alt: {} }));
      this.host = new KW.qmk.Host(); this.reports = []; this.reportCount = 0; this.waits = []; this.queue = []; this.nextPoll = 0; this.loopUs = []; this.console = [];
      this.sigUntil = 0; this.netAt = {}; w.nets.forEach((n, i) => { this.netAt[n.pin] = i; });
      this.portNets = {}; w.nets.forEach((n, i) => { (this.portNets[n.pin[0]] = this.portNets[n.pin[0]] || []).push([i, +n.pin[1]]); });
      this.error = null; this.build = null;
      if (files) this.load(files);
    }
    // ---- code ----
    load(files) {
      const b = KW.project.compile(files, this.w);
      const env = this.makeRuntime();
      const core = new KW.qmk.Core({
        now: () => Math.floor(this.now() / 1000), send: r => this.queueReport(r), note: (k, d) => this.log(k, d)
      }, Object.assign({ spec: this.spec }, b.cfg), { keymaps: [], tds: [], user: {} });
      const M = b.mu.load(env, core), U = b.ku.load(env, core);
      if (!M.fn.matrix_scan_custom) throw new KW.cc.CError('matrix.c', 1, 'matrix.c needs a function called matrix_scan_custom');
      if (!U.vars.keymaps) throw new KW.cc.CError('keymap.c', 1, 'keymap.c needs a keymaps array');
      const maps = U.vars.keymaps();
      if (!Array.isArray(maps) || !Array.isArray(maps[0]) || !Array.isArray(maps[0][0])) throw new KW.cc.CError('keymap.c', 1, 'keymaps must be [][MATRIX_ROWS][MATRIX_COLS]');
      core.keymaps = maps; core.tds = U.vars.tap_dance_actions ? U.vars.tap_dance_actions() : []; core.user = U.fn; core.tdNames = b.tdNames;
      this.build = b; this.core = core; this.M = M; this.U = U; this.R = env; this.error = null;
      this.reg = { DDR: {}, PORT: {} }; for (const p of 'BCDEF') { this.reg.DDR[p] = 0; this.reg.PORT[p] = 0; }
      this.volts = this.w.nets.map(() => 0); this.level = this.w.nets.map(() => 1); this.vt = this.t; this.sol = null; this.cache = new Map(); this.strobes = new Map(); this.scan = 0;
      this.raw = Array(b.rows).fill(0); this.cooked = Array(b.rows).fill(0); this.prev = Array(b.rows).fill(0);
      this.db = KW.debounce.make(b.debounce.type, b.rows, b.cols, b.debounce.ms);
      const ms = b.debounce.ms || 5;
      this.alts = {};
      for (const n of ['sym_defer_g', 'sym_defer_pk', 'asym_eager_defer_pk']) this.alts[n] = { step: KW.debounce.make(n, b.rows, b.cols, ms), cooked: Array(b.rows).fill(0) };
      this.alts.zmk = { step: KW.debounce.zmk(b.rows, b.cols, ms), cooked: Array(b.rows).fill(0) };
      this.queue = []; this.usbSrc = {}; if (this.host.keys.size || this.host.mods) this.deliver(this.host.receive({ nkro: false, bytes: [0, 0, 0, 0, 0, 0, 0, 0], sent: 8 }, this.t));
      this.loopUs = [];
      this.guard(() => { if (M.fn.matrix_init_custom) M.fn.matrix_init_custom(); if (U.fn.matrix_init_user) U.fn.matrix_init_user(); if (U.fn.keyboard_post_init_user) U.fn.keyboard_post_init_user(); });
      this.t = this.now(); env.c = 0;
      return b;
    }
    makeRuntime() {
      const sim = this;
      return {
        c: 0, n: 0, max: 2e6, lim: MHZ * 1e6, depth: 0,
        delay(us) { this.c += us * MHZ; if (this.c > this.lim) throw new KW.cc.CError('matrix.c', 1, 'One pass took over a second. Check for a delay that is too long', true); },
        ms(mask) { const m = Math.floor(sim.now() / 1000); return mask === 65535 ? m & 65535 : m >>> 0; },
        rd: (kind, port) => sim.readReg(kind, port),
        wr: (kind, port, v) => sim.writeReg(kind, port, v),
        print(fmt, ...a) { let i = 0; const s = String(fmt).replace(/%0?\d*l?([duxXbcs%])/g, (_, k) => { if (k === '%') return '%'; const v = a[i++]; return k === 'x' ? v.toString(16) : k === 'X' ? v.toString(16).toUpperCase() : k === 'b' ? v.toString(2) : k === 'c' ? String.fromCharCode(v) : String(v); }); sim.log('print', s.trimEnd()); }
      };
    }
    guard(f) {
      this.R.n = 0;
      try { f(); } catch (e) { if (!(e instanceof KW.cc.CError)) throw e; this.error = e; }
    }
    now() { return this.t + (this.R ? this.R.c / MHZ : 0); }
    log(kind, d) { this.events.push({ t: this.now(), kind, d }); last(this.events, 200); }
    // ---- pins ----
    mode(i) {
      const [p, b] = this.w.nets[i].pin, out = this.reg.DDR[p] >> +b & 1, hi = this.reg.PORT[p] >> +b & 1;
      return out ? (hi ? 'high' : 'low') : hi ? 'pullup' : 'float';
    }
    writeReg(kind, port, v) {
      this.settle();
      if (kind === 'PIN') this.reg.PORT[port] ^= v; else this.reg[kind][port] = v;
      this.sol = null;
    }
    readReg(kind, port) {
      if (kind !== 'PIN') return this.reg[kind][port];
      this.settle();
      let out = 255;
      for (const [i, bit] of this.portNets[port] || []) {
        const v = this.volts[i];
        if (v <= K.V_FALL) this.level[i] = 0; else if (v >= K.V_RISE) this.level[i] = 1;
        if (!this.level[i]) out &= ~(1 << bit);
      }
      const s = this.sol;
      if (s && s.driven.length) { s.seen = s.seen || new Set(); (this.portNets[port] || []).forEach(([i]) => s.seen.add(i)); s.scan = this.scan; this.strobes.set(s.driven.join(), s); }
      return out;
    }
    settle() {
      const now = this.now(), sig = this.contactSig(now);
      if (!this.sol || sig !== this.sig) { if (this.sol) this.relax(now); this.sig = sig; this.sol = this.solution(sig, now); if (this.vt === undefined) this.vt = now; }
      this.relax(now);
    }
    relax(now) {
      const dt = Math.max(0, now - this.vt); this.vt = now;
      const tau = K.R_PULLUP * K.C_LINE * 1e6;
      this.sol.v.forEach((target, i) => { const v = this.volts[i]; this.volts[i] = target > v && this.sol.pins[i].mode !== 'high' ? target + (v - target) * Math.exp(-dt / tau) : target; });
    }
    contactAt(id, t) {
      const f = this.faults.keys[id];
      if (f && f.sw === 'stuck') return true;
      if (f && f.sw === 'open') return false;
      const s = this.sched.get(id);
      if (!s) return false;
      let on = false;
      for (let i = s.length - 1; i >= 0; i--) if (s[i][0] <= t) { on = s[i][1]; break; }
      return on;
    }
    cold(seed, t) {
      const b = Math.floor(t / 1700); let h = Math.imul(b ^ seed * 7919, 2654435761) >>> 0; h ^= h >>> 15; h = Math.imul(h, 2246822519) >>> 0; h ^= h >>> 13;
      return COLD[(h >>> 0) % COLD.length];
    }
    contactSig(t) {
      if (t < this.sigUntil && t >= this.sigFrom) return this.sigNow;
      let next = t + 1e6, cold = Object.values(this.faults.nets).some(f => f.cold);
      for (const [id, s] of this.sched) { for (const e of s) if (e[0] > t) { next = Math.min(next, e[0]); break; } if (this.isCold(id)) cold = true; }
      if (cold) next = Math.min(next, (Math.floor(t / 1700) + 1) * 1700);
      this.sigFrom = t; this.sigUntil = next; this.sigNow = this.buildSig(t);
      return this.sigNow;
    }
    buildSig(t) {
      let s = '';
      for (const id of this.sched.keys()) if (this.contactAt(id, t)) s += id + (this.isCold(id) ? '@' + this.cold(id + 1, t) : '') + ',';
      for (const id in this.faults.keys) if (this.faults.keys[id].sw === 'stuck' && !this.sched.has(+id)) s += id + ',';
      for (const i in this.faults.nets) if (this.faults.nets[i].cold) s += 'n' + i + '@' + this.cold(900 + +i, t) + ',';
      return s;
    }
    isCold(id) { const f = this.faults.keys[id]; return f && f.sw === 'cold'; }
    branches(t) {
      const out = [], w = this.w;
      for (const k of w.keys) {
        if (!this.contactAt(k.id, t)) continue;
        const f = this.faults.keys[k.id] || {}, r = f.sw === 'cold' ? this.cold(k.id + 1, t) : K.R_CONTACT;
        if (w.wiring === 'direct') { out.push({ a: k.colNet, b: -1, r, diode: null, key: k.id }); continue; }
        if (f.diode === 'open') continue;
        const fwd = f.diode === 'reversed' ? !k.forward : k.forward;
        out.push({ a: k.colNet, b: k.rowNet, r, diode: f.diode === 'bridged' ? null : fwd ? 'ab' : 'ba', key: k.id });
      }
      for (const i in this.faults.nets) if (this.faults.nets[i].short) { const j = this.shortTo(+i); if (j >= 0) out.push({ a: +i, b: j, r: 1, diode: null, short: true }); }
      return out;
    }
    shortTo(i) { const n = this.w.nets, k = n[i].kind; return n[i + 1] && n[i + 1].kind === k ? i + 1 : n[i - 1] && n[i - 1].kind === k ? i - 1 : -1; }
    solution(sig, t) {
      const pins = this.w.nets.map((_, i) => ({ mode: this.mode(i) }));
      const key = pins.map(p => p.mode[0] + p.mode[1]).join('') + '|' + sig;
      let s = this.cache.get(key);
      if (!s) {
        const br = this.branches(t);
        const pinR = this.w.nets.map((_, i) => this.faults.nets[i] && this.faults.nets[i].cold ? this.cold(900 + i, t) : 0);
        s = Object.assign(solve(pins.length, pins, pinR, br), { pins, branches: br, driven: pins.flatMap((p, i) => p.mode === 'low' ? [i] : []) });
        if (this.w.wiring === 'direct') s.driven = [-1];
        if (this.cache.size > 3000) this.cache.clear();
        this.cache.set(key, s);
      }
      return s;
    }
    changedCircuit() { this.sigUntil = 0; this.cache.clear(); this.sol = null; this.strobes.clear(); this.log('fault'); }
    setKeyFault(id, what, value) { const f = this.faults.keys[id] = this.faults.keys[id] || {}; if (value === 'ok') delete f[what]; else f[what] = value; if (!Object.keys(f).length) delete this.faults.keys[id]; if (what === 'sw') this.note(id); this.changedCircuit(); }
    setNetFault(i, what, on) { const f = this.faults.nets[i] = this.faults.nets[i] || {}; if (on) f[what] = true; else delete f[what]; if (!Object.keys(f).length) delete this.faults.nets[i]; this.changedCircuit(); }
    note(id) { const tr = this.traces[id].contact, v = this.contactAt(id, this.t); if (tr[tr.length - 1][1] !== v) tr.push([this.t, v]); }
    // ---- fingers ----
    press(id) { if (!this.down.has(id)) { this.down.add(id); this.move(id, true); } }
    release(id) { if (this.down.has(id)) { this.down.delete(id); this.move(id, false); } }
    releaseAll() { [...this.down].forEach(id => this.release(id)); }
    move(id, closing) {
      const e = KW.bounce.edges(this.t, closing, KW.bounce.WEAR[this.wear], this.rand);
      const old = (this.sched.get(id) || []).filter(x => x[0] <= this.t);
      this.sched.set(id, old.slice(-1).concat(e)); this.sigUntil = 0;
      const tr = this.traces[id].contact; while (tr.length && tr[tr.length - 1][0] > this.t) tr.pop();
      const f = this.faults.keys[id]; if (!f || (f.sw !== 'stuck' && f.sw !== 'open')) tr.push(...e);
      if (closing) {
        const p = { key: id, t0: this.t, bounces: (e.length - 1) / 2, settled: e[e.length - 1][0] - this.t, masked: this.bit(this.raw, id) };
        this.presses.push(p); last(this.presses, 60); this.latest = p;
      }
    }
    bit(rows, id) { const k = this.w.keys[id]; return k.lr < rows.length && KW.debounce.has(rows[k.lr], Math.pow(2, k.lc)); }
    // ---- main loop, one pass ----
    step() {
      const start = this.t, R = this.R, b = this.build;
      R.c = 0;
      if (this.error) { this.t += 1000; this.poll(); this.prune(); return; }
      this.guard(() => {
        this.scan++;
        const before = this.raw.slice();
        const changed = !!this.M.fn.matrix_scan_custom({ a: this.raw, o: 0 });
        const t1 = this.now(), ms = Math.floor(t1 / 1000);
        if (changed) this.diff(before, this.raw, 'raw', t1);
        const cb = this.cooked.slice();
        if (this.db(this.raw, this.cooked, changed, ms)) this.diff(cb, this.cooked, 'cooked', t1);
        for (const n in this.alts) { const a = this.alts[n], ab = a.cooked.slice(); if (a.step(this.raw, a.cooked, changed, ms)) this.diff(ab, a.cooked, n, t1); }
        this.core.matrix = this.cooked;
        if (this.U.fn.matrix_scan_user) this.U.fn.matrix_scan_user();
        let any = false;
        for (let r = 0; r < b.rows; r++) {
          const cur = this.cooked[r], ch = (cur ^ this.prev[r]) >>> 0;
          if (!ch) continue;
          any = true;
          if (b.cfg.ghostCheck && this.ghostRow(r, cur)) continue;
          for (let c = 0; c < b.cols; c++) if (ch >>> c & 1) this.core.exec(r, c, !!(cur >>> c & 1));
          this.prev[r] = cur;
        }
        if (!any) this.core.tick();
        this.core.tdTask();
      });
      this.t = this.now() + LOOP_US; R.c = 0;
      this.loopUs.push(this.t - start); last(this.loopUs, 60);
      this.poll(); this.prune();
    }
    ghostRow(r, v) {
      const real = (i, x) => { let o = 0; for (let c = 0; c < this.build.cols; c++) if (x >>> c & 1 && this.core.at(0, i, c)) o |= 1 << c; return o; };
      const multi = x => (x & x - 1) !== 0, d = real(r, v);
      return multi(d) && this.cooked.some((x, i) => i !== r && multi(real(i, x) & d));
    }
    diff(a, b, which, t) {
      for (let r = 0; r < a.length; r++) {
        const x = (a[r] ^ b[r]) >>> 0; if (!x) continue;
        for (let c = 0; c < 32; c++) if (x >>> c & 1) {
          const k = this.w.byLogical.get(r + ',' + c); if (!k) continue;
          const on = !!(b[r] >>> c & 1), tr = this.traces[k.id];
          if (which === 'raw' || which === 'cooked') {
            tr[which].push([t, on]);
            if (on) { const p = this.latestFor(k.id); if (p && p[which] === undefined) p[which] = t; }
          } else { (tr.alt[which] = tr.alt[which] || [[0, false]]).push([t, on]); if (on) { const p = this.latestFor(k.id); if (p) { p.alt = p.alt || {}; if (p.alt[which] === undefined) p.alt[which] = t; } } }
        }
      }
    }
    latestFor(id) { for (let i = this.presses.length - 1; i >= 0; i--) if (this.presses[i].key === id) return this.presses[i]; return null; }
    // ---- USB ----
    interval() { return this.highSpeed ? 125 : this.build.poll * 1000; }
    queueReport(r) {
      r.t = this.now(); r.src = Object.assign({}, this.core.source); r.key = this.core.current; this.queue.push(r);
      const id = this.logicalId(r.key); if (id !== null) { const p = this.latestFor(id); if (p && p.report === undefined && p.cooked !== undefined) { p.report = r.t; r.press = p; } }
    }
    logicalId(n) { if (n === null || n === undefined) return null; const k = this.w.byLogical.get((n >> 5) + ',' + (n & 31)); return k ? k.id : null; }
    poll() {
      const step = this.interval();
      if (this.nextPoll < this.t - step * 200) this.nextPoll = Math.ceil(this.t / step) * step - step;
      while (this.nextPoll <= this.t) {
        const at = this.nextPoll;
        if (this.queue.length && this.queue[0].t <= at) {
          const r = this.queue.shift(); r.at = at; r.wait = at - r.t; this.waits.push(r.wait); last(this.waits, 40);
          if (r.press) r.press.host = at;
          r.n = ++this.reportCount; this.reports.push(r); last(this.reports, 60);
          this.deliver(this.host.receive(r, at), r);
        }
        this.nextPoll += step;
      }
    }
    deliver(evs, r) {
      for (const e of evs) {
        const src = r && r.src ? this.logicalId(r.src[e.usage]) : null;
        if (e.down && src !== null) this.usbSrc[e.usage] = src;
        const id = e.down ? src : this.usbSrc[e.usage];
        if (id !== null && id !== undefined) this.traces[id].usb.push([e.t, e.down]);
        this.events.push({ t: e.t, kind: 'host', d: e, key: id }); last(this.events, 200);
      }
    }
    prune() {
      if (this.scan % 500) return;
      const cut = this.t - KEEP;
      this.traces.forEach((tr, id) => {
        const p = this.latestFor(id), from = p ? Math.min(cut, p.t0 - 1e6) : cut;
        for (const a of [tr.contact, tr.raw, tr.cooked, tr.usb, ...Object.values(tr.alt)]) { let n = 0; while (n < a.length - 2 && a[n + 1][0] < from) n++; if (n) a.splice(0, n); last(a, 4000); }
      });
      for (const [id, s] of this.sched) if (!this.down.has(id) && s[s.length - 1][0] < cut) this.sched.delete(id);
    }
    run(us) { const end = this.t + us; let n = 0; while (this.t < end && n++ < 20000) this.step(); }
    // ---- what the page shows ----
    keyState(id) {
      const closed = this.contactAt(id, this.t), raw = this.bit(this.raw, id), out = this.bit(this.cooked, id);
      return { held: this.down.has(id), closed, raw, out, ghost: raw && !closed && !this.recent(id), missed: closed && !raw && this.t - this.lastEdge(id) > 8000 };
    }
    lastEdge(id) { const s = this.sched.get(id); if (!s) return -1e9; let t = -1e9; for (const e of s) if (e[0] <= this.t) t = e[0]; return t; }
    recent(id) { return this.t - this.lastEdge(id) < 20000; }
    ghosts() { return this.w.keys.filter(k => this.keyState(k.id).ghost).map(k => k.id); }
    // Current paths for one strobe: which switches the sensed current really went through.
    paths(s) {
      const out = [];
      s.v.forEach((v, i) => {
        if (s.pins[i].mode !== 'pullup' || v > K.V_FALL || !(s.seen && s.seen.has(i))) return;
        const p = tracePath(i, s.pins, s.branches, s.currents); if (!p) return;
        const keys = p.filter(x => x.branch.key !== undefined);
        out.push({ net: i, volts: v, hops: p, ghost: keys.length > 1 || p.some(x => x.branch.short), unsure: v > K.VIL_MAX });
      });
      return out;
    }
    scanHz() { if (!this.loopUs.length || this.error) return 0; return 1e6 / (this.loopUs.reduce((a, b) => a + b, 0) / this.loopUs.length); }
    jitter() { if (!this.waits.length) return null; const m = this.waits.reduce((a, b) => a + b, 0) / this.waits.length; return { min: Math.min(...this.waits), max: Math.max(...this.waits), mean: m }; }
  }
  KW.Sim = Sim; KW.simConst = { LOOP_US, MHZ };
})(globalThis.KW = globalThis.KW || {});
if (typeof module !== 'undefined') module.exports = globalThis.KW;
