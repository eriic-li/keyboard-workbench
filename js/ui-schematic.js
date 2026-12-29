(function (KW) {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';
  const el = (n, a, p, text) => { const e = document.createElementNS(NS, n); for (const k in a) e.setAttribute(k, a[k]); if (text !== undefined) e.textContent = text; if (p) p.appendChild(e); return e; };
  const pt = a => a.map((p, i) => (i ? 'L' : 'M') + p[0] + ' ' + p[1]).join('');

  class Schematic {
    constructor(root, onPick) { this.root = root; this.onPick = onPick; }
    build(sim) {
      this.sim = sim; const w = sim.w; this.root.textContent = '';
      const direct = w.wiring === 'direct', big = w.keys.length > 20, jd = w.wiring === 'jduplex';
      const cols = direct ? w.board.cols : w.colNets, rows = direct ? w.board.rows : w.rowNets;
      const aspect = Math.max(1, (this.root.clientWidth || 800) / (this.root.clientHeight || 380));
      const L = 104, Tp = direct ? 14 : 62; let ch = jd ? 92 : 84, cw = jd ? 180 : direct ? 158 : 100;
      const H = Tp + rows * ch + 14; const need = big && (this.root.clientHeight || 380) / H < .8 ? 0 : H * aspect;
      if (need > L + cols * cw + 30) cw = Math.min(direct ? 260 : 300, (need - L - 30) / cols);
      const W = Math.max(need, L + cols * cw + 30), off = (W - (L + cols * cw + 30)) / 2;
      const fit = Math.min((this.root.clientWidth || 800) / W, (this.root.clientHeight || 380) / H), scale = big ? Math.max(fit, .8) : fit;
      const svg = this.svg = el('svg', { style: scale > fit ? `width:${W * scale}px;height:${H * scale}px` : '', viewBox: `0 0 ${W} ${H}`, role: 'group', 'aria-label': 'Schematic' }, this.root);
      const g = el('g', { transform: `translate(${off} 0)` }, svg);
      const X = c => L + c * cw + (jd ? cw / 2 : 26), Y = r => Tp + (r + 1) * ch - 14;
      this.wires = []; this.pins = []; this.keyEls = []; this.geo = [];
      const wires = el('g', {}, g); this.flows = el('g', {}, g); const syms = el('g', {}, g); this.marks = el('g', {}, g);
      const hit = (a, label, info) => { const r = el('rect', Object.assign({ class: 'hit', role: 'button', tabindex: 0, 'aria-label': label }, a), syms); r.addEventListener('click', () => this.onPick(info, r)); r.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); this.onPick(info, r); } }); return r; };
      const zig = (x, y, h) => { let d = `M${x} ${y}`; for (let i = 0; i < 6; i++) d += `L${x + (i % 2 ? 4 : -4)} ${y + h * (i + .5) / 6}`; return d + `L${x} ${y + h}`; };
      if (!direct) w.nets.forEach((n, i) => {
        const row = n.kind === 'row', p = el('g', { class: 'pin' }, syms);
        if (row) {
          const y = Y(n.index), x2 = X(w.colNets - 1) + (jd ? cw / 2 - 12 : 54);
          this.wires[i] = el('path', { class: 'wire', d: `M46 ${y}H${x2}` }, wires); this.geo[i] = { pin: [46, y] };
          el('rect', { class: 'pinbox', x: 8, y: y - 9, width: 38, height: 18 }, p); el('text', { class: 'lab', x: 27, y: y + 4, 'text-anchor': 'middle' }, p, 'P' + n.pin);
          el('path', { class: 'pull', d: zig(62, y - 26, 26) }, p); el('text', { class: 'five', x: 62, y: y - 29, 'text-anchor': 'middle' }, p, '5V');
          hit({ x: 48, y: y - 7, width: X(0) - 54, height: 14 }, `Row ${n.index} trace`, { net: i });
        } else {
          const x = X(n.index), y2 = Y(w.rowNets - 1) - ch + 30;
          this.wires[i] = el('path', { class: 'wire', d: `M${x} 22V${y2}` }, wires); this.geo[i] = { pin: [x, 22] };
          el('rect', { class: 'pinbox', x: x - 19, y: 4, width: 38, height: 18 }, p); el('text', { class: 'lab', x, y: 17, 'text-anchor': 'middle' }, p, 'P' + n.pin);
          el('path', { class: 'pull', d: zig(x + 15, 32, 20) + `H${x}` }, p); el('text', { class: 'five', x: x + 22, y: 40 }, p, '5V');
          hit({ x: x - 8, y: 24, width: 16, height: Tp - 20 }, `Column ${n.index} trace`, { net: i });
        }
        this.pins[i] = p;
      });
      w.keys.forEach(k => {
        const e = el('g', { class: 'key' }, syms); let geo;
        if (direct) {
          const x = L - 60 + k.col * cw, y = Tp + k.row * ch + 34, p = el('g', { class: 'pin' }, syms);
          el('rect', { class: 'pinbox', x, y: y - 9, width: 38, height: 18 }, p); el('text', { class: 'lab', x: x + 19, y: y + 4, 'text-anchor': 'middle' }, p, 'P' + w.nets[k.colNet].pin);
          el('path', { class: 'pull', d: zig(x + 50, y - 24, 24) }, p); el('text', { class: 'five', x: x + 57, y: y - 16 }, p, '5V'); this.pins[k.colNet] = p;
          const a = x + 66, b = a + 34;
          this.wires[k.colNet] = el('path', { class: 'wire', d: `M${x + 38} ${y}H${a}` }, wires); this.geo[k.colNet] = { pin: [x + 38, y] };
          el('path', { class: 'wire', d: `M${b} ${y}H${b + 14}V${y + 14}M${b + 5} ${y + 14}h18M${b + 9} ${y + 18}h10M${b + 12} ${y + 22}h4` }, wires);
          geo = { col: [a, y], path: [[a, y], [b, y], [b + 14, y], [b + 14, y + 14]] };
          this.drawSwitch(e, a, y, 1); hit({ x: a - 4, y: y - 16, width: 42, height: 24 }, `Switch`, { key: k.id, part: 'sw' });
          e.lab = el('text', { class: 'lab', x: a + 17, y: y - 18, 'text-anchor': 'middle' }, e);
        } else {
          const x = X(k.ec), ry = Y(k.er), sy = ry - ch + 30, dir = jd && !k.forward ? -1 : 1, a = x + 12 * dir, b = a + 30 * dir;
          el('circle', { class: 'dot', cx: x, cy: sy, r: 2.8 }, wires); el('circle', { class: 'dot', cx: b, cy: ry, r: 2.8 }, wires);
          el('path', { class: 'wire', d: `M${x} ${sy}H${a}M${b} ${sy}V${sy + 14}M${b} ${sy + 34}V${ry}` }, wires);
          geo = { col: [x, sy], row: [b, ry], path: [[x, sy], [b, sy], [b, ry]] };
          this.drawSwitch(e, a, sy, dir);
          e.dio = el('g', { class: 'dio' }, e); e.dioAt = [b, sy + 24];
          hit({ x: Math.min(a, b) - 6, y: sy - 15, width: 36, height: 22 }, 'Switch', { key: k.id, part: 'sw' });
          e.dioHit = hit({ x: b - 13, y: sy + 9, width: 26, height: 30 }, 'Diode', { key: k.id, part: 'diode' });
          e.lab = el('text', { class: 'lab', x: b + 14 * dir, y: sy + 5, 'text-anchor': dir > 0 ? 'start' : 'end' }, e);
        }
        this.keyEls[k.id] = e; e.geo = geo;
      });
      this.refresh();
    }
    // Boards too big to fit scroll to the key you just pressed.
    follow(id) {
      if (this.root.scrollWidth <= this.root.clientWidth && this.root.scrollHeight <= this.root.clientHeight) return;
      const a = this.keyEls[id].getBoundingClientRect(), b = this.root.getBoundingClientRect(), m = 40;
      if (a.left < b.left + m || a.right > b.right - m) this.root.scrollLeft += a.left + a.width / 2 - b.left - b.width / 2;
      if (a.top < b.top + m || a.bottom > b.bottom - 10) this.root.scrollTop += a.top + a.height / 2 - b.top - b.height / 2;
    }
    drawSwitch(e, a, y, dir) {
      el('circle', { class: 'sym', cx: a + 2 * dir, cy: y, r: 2.4 }, e); el('circle', { class: 'sym', cx: a + 28 * dir, cy: y, r: 2.4 }, e);
      e.lever = el('path', { class: 'sym sw', d: '' }, e); e.at = [a, y, dir]; e.setClosed = on => e.lever.setAttribute('d', `M${a + 4 * dir} ${y - (on ? 0 : 2)}L${a + (on ? 26 : 25) * dir} ${y - (on ? 0 : 11)}`); e.setClosed(false);
    }
    refresh() {
      const { sim } = this, w = sim.w; this.marks.textContent = '';
      w.keys.forEach(k => {
        const e = this.keyEls[k.id], f = sim.faults.keys[k.id] || {}; e.classList.toggle('fault', !!f.sw); e.lab.textContent = KW.keycodes.describe(sim.core.at(0, k.lr, k.lc), sim.core.tdNames).replace(/^TD_/, '').replace(/_/g, ' ').slice(0, w.keys.length > 20 ? 5 : 12);
        if (!e.dio) return; e.dio.textContent = ''; e.dio.setAttribute('class', 'dio' + (f.diode ? ' fault' : ''));
        const [x, y] = e.dioAt, down = f.diode === 'reversed' ? !k.forward : k.forward, s = down ? 1 : -1;
        if (f.diode === 'bridged') el('path', { class: 'sym', d: `M${x} ${y - 10}V${y + 10}` }, e.dio);
        else if (f.diode === 'open') el('path', { class: 'sym', d: `M${x - 6} ${y - 6}l12 12M${x + 6} ${y - 6}l-12 12` }, e.dio);
        else { el('path', { class: 'sym fill', d: `M${x - 7} ${y - 6 * s}h14L${x} ${y + 6 * s}Z` }, e.dio); el('path', { class: 'sym', d: `M${x - 7} ${y + 6 * s}h14M${x} ${y - 10}V${y - 6}M${x} ${y + 6}V${y + 10}` }, e.dio); }
      });
      for (const i in sim.faults.nets) {
        const f = sim.faults.nets[i], a = this.geo[i] && this.geo[i].pin; if (!a) continue; const row = w.nets[i].kind === 'row';
        if (f.short) { const j = sim.shortTo(+i); if (j >= 0) { const b = this.geo[j].pin, o = row ? [28, 0] : [0, 30]; el('path', { class: 'short', d: pt([[a[0] + o[0], a[1] + o[1]], [b[0] + o[0], b[1] + o[1]]]) }, this.marks); } }
        if (f.cold) el('circle', { class: 'short', cx: a[0] + (row ? 6 : 0), cy: a[1] + (row ? 0 : 6), r: 5, fill: 'none' }, this.marks);
      }
      this.sig = null;
    }
    // Shows one real scan step: what was driven LOW, what was read, and where the current went.
    show(strobe) {
      const { sim } = this, w = sim.w;
      w.keys.forEach(k => { const e = this.keyEls[k.id], on = sim.contactAt(k.id, sim.t); if (e.on !== on) { e.on = on; e.setClosed(on); e.classList.toggle('closed', on); } });
      const paths = strobe ? sim.paths(strobe) : [];
      const sig = strobe ? strobe.driven + '|' + paths.map(p => p.net + ':' + p.hops.map(h => h.branch.key).join('-')) : '';
      if (sig === this.sig) return paths; this.sig = sig;
      const low = new Set(paths.map(p => p.net));
      this.wires.forEach((e, i) => { const d = strobe && strobe.driven.includes(i); e.classList.toggle('lowside', !!d); e.classList.toggle('sensed', low.has(i)); this.pins[i].classList.toggle('low', !!d); this.pins[i].classList.toggle('read0', low.has(i)); });
      this.flows.textContent = '';
      paths.forEach(p => {
        const pts = [this.geo[p.net].pin]; let end = p.net;
        p.hops.forEach(h => {
          if (h.branch.short) { const row = w.nets[h.from].kind === 'row', o = q => { const g = this.geo[q].pin; return row ? [g[0] + 28, g[1]] : [g[0], g[1] + 30]; }; pts.push(o(h.from), o(h.to)); end = h.to; return; }
          const geo = this.keyEls[h.branch.key].geo.path; pts.push(...(h.from === h.branch.a ? geo : geo.slice().reverse())); end = h.to;
        });
        if (end >= 0) pts.push(this.geo[end].pin);
        el('path', { class: 'flow' + (p.ghost ? ' ghost' : ''), d: pt(pts) }, this.flows);
      });
      return paths;
    }
  }
  KW.Schematic = Schematic;
})(globalThis.KW);
