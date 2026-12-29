(function (KW) {
  'use strict';
  const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const RE = /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|("(?:[^"\\\n]|\\.)*")|(^[ \t]*#\s*\w+)|\b(DDR[B-F]|PORT[B-F]|PIN[B-F])\b|\b(if|else|for|while|do|switch|case|default|break|continue|return|static|const|void|bool|enum|struct|typedef|PROGMEM|u?int(?:8|16|32)_t|int|unsigned|matrix_row_t|keyrecord_t|true|false)\b|\b(0x[0-9a-fA-F]+|0b[01]+|\d+)\b/gm;
  const paint = (s, file) => {
    if (file === 'rules.mk') return esc(s).replace(/(#.*)/g, '<span class="c">$1</span>').replace(/^(\w+)/gm, '<span class="k">$1</span>');
    let out = '', i = 0;
    for (const m of s.matchAll(RE)) { out += esc(s.slice(i, m.index)); const c = m[1] ? 'c' : m[2] ? 's' : m[3] ? 'p' : m[4] ? 'reg' : m[5] ? 'k' : 'n'; out += `<span class="${c}">${esc(m[0])}</span>`; i = m.index + m[0].length; }
    return out + esc(s.slice(i));
  };
  class Editor {
    constructor(on) {
      const $ = id => document.getElementById(id);
      Object.assign(this, { src: $('src'), paintEl: $('paint'), gutter: $('gutter'), on, file: null, errLine: 0 });
      this.src.addEventListener('input', () => { this.render(); on(this.src.value); });
      this.src.addEventListener('scroll', () => this.sync());
      let free = false;
      this.src.addEventListener('keydown', e => {
        if (e.key === 'Escape') { free = true; return; }
        if (e.key === 'Tab' && !free && !e.shiftKey) { e.preventDefault(); document.execCommand('insertText', false, '    '); }
        if (e.key !== 'Shift') free = false;
      });
    }
    open(file, text) { this.file = file; if (this.src.value !== text) this.src.value = text; this.render(); this.src.scrollTop = 0; this.sync(); }
    set(text) { if (this.src.value !== text) { const p = this.src.selectionStart; this.src.value = text; this.src.selectionStart = this.src.selectionEnd = p; this.render(); } }
    error(line) { if (line !== this.errLine) { this.errLine = line; this.render(); } }
    render() {
      this.paintEl.innerHTML = paint(this.src.value, this.file) + '\n';
      this.gutter.innerHTML = this.src.value.split('\n').map((_, i) => i + 1 === this.errLine ? `<span class="err">${i + 1}</span>` : i + 1).join('\n'); this.sync();
    }
    sync() { this.paintEl.scrollTop = this.gutter.scrollTop = this.src.scrollTop; this.paintEl.scrollLeft = this.src.scrollLeft; }
    goto(line) { const pos = this.src.value.split('\n').slice(0, line - 1).join('\n').length + (line > 1 ? 1 : 0); this.src.focus(); this.src.selectionStart = this.src.selectionEnd = pos; this.src.scrollTop = Math.max(0, (line - 6) * 19); this.sync(); }
  }
  KW.Editor = Editor;
})(globalThis.KW);
