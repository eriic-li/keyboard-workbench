(function (KW) {
  'use strict';
  // One pointer at a time. Each step waits for the thing it asks for.
  KW.Guide = class {
    constructor(app) {
      this.app = app; this.box = document.getElementById('guide'); this.text = document.getElementById('gText'); this.next = document.getElementById('gNext'); this.i = -1;
      this.next.onclick = () => this.go(this.i + 1); document.getElementById('gSkip').onclick = () => this.stop();
      const cap = i => () => app.capEls[i], dio = () => app.schematic.keyEls[0].dioHit, S = () => app.sim, held = i => () => S().down.has(i);
      this.steps = [
        { at: cap(0), say: 'Press this key', done: () => S().host.text.length > 0 },
        { at: () => document.getElementById('wave'), say: () => { const n = S().latest ? S().latest.bounces : 0; return `The metal bounced ${n} time${n === 1 ? '' : 's'}. Pink is the cleaned-up press.`; }, next: 'Next' },
        { at: dio, say: 'Now break something. Click this diode', done: () => app.popFor === 'diode0' || app.diodeGone(0) },
        { at: () => document.querySelector('#pop [data-v=bridged]') || dio(), say: 'Take it out', done: () => app.diodeGone(0) },
        { at: cap(0), say: 'Hold down A', latch: true, done: held(0) },
        { at: cap(1), say: 'and B', latch: true, done: held(1) },
        { at: cap(2), say: 'and C', latch: true, done: held(2) },
        { at: cap(3), say: 'D typed itself. Follow the red line', next: 'Next' },
        { at: dio, say: 'Put the diode back', done: () => !app.diodeGone(0) },
        { at: () => document.getElementById('challenge'), say: 'Fixed. Now try a broken board', next: 'Done', enter: () => S().releaseAll() }
      ];
    }
    start() { this.go(0); }
    stop() { this.i = -1; this.box.hidden = true; try { localStorage.setItem('kw-tour', 'done'); } catch (e) { } }
    get step() { return this.steps[this.i]; }
    get latch() { this.catchUp(); return !!(this.step && this.step.latch); }
    catchUp() { while (this.step && this.step.done && this.step.done()) this.go(this.i + 1); }
    go(i) { if (i >= this.steps.length) return this.stop(); this.i = i; if (this.step.enter) this.step.enter(); this.box.hidden = false; this.next.hidden = !this.step.next; if (this.step.next) this.next.textContent = this.step.next; this.said = null; }
    frame() {
      this.catchUp(); if (this.i < 0) return; const s = this.step;
      const t = typeof s.say === 'function' ? s.say() : s.say; if (t !== this.said) { this.said = t; this.text.textContent = t; }
      const e = s.at(); if (!e) return; const r = e.getBoundingClientRect(), b = this.box.getBoundingClientRect();
      if (e.closest('#pop')) { this.box.className = 'right'; this.box.style.left = Math.min(innerWidth - b.width - 8, r.right + 20) + 'px'; this.box.style.top = r.top + r.height / 2 - b.height / 2 + 'px'; return; }
      const inside = e.id === 'wave', above = inside || r.top > b.height + 20, cx = r.left + r.width / 2;
      const left = Math.max(8, Math.min(innerWidth - b.width - 8, cx - b.width / 2)), top = inside ? r.top - b.height - 8 : above ? r.top - b.height - 12 : r.bottom + 12;
      this.box.className = above ? 'above' : 'below'; this.box.style.left = left + 'px'; this.box.style.top = Math.max(4, top) + 'px'; this.box.style.setProperty('--ax', Math.max(14, Math.min(b.width - 14, cx - left)) + 'px');
    }
  };
})(globalThis.KW);
