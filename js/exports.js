(function (KW) {
  'use strict';
  // Field names follow qmk_firmware/data/schemas/keyboard.jsonschema.
  function infoJson(sim, files, name = 'workbench') {
    const { w, build: b } = sim, m = b.macros, out = {
      manufacturer: 'Handwired', keyboard_name: name, maintainer: 'qmk', url: '',
      processor: 'atmega32u4', bootloader: 'atmel-dfu',
      usb: { vid: '0xFEED', pid: '0x0000', device_version: '1.0.0', polling_interval: b.poll },
      features: { bootmagic: false, nkro: /^yes$/i.test(b.rules.NKRO_ENABLE || ''), tap_dance: /^yes$/i.test(b.rules.TAP_DANCE_ENABLE || '') },
      build: { debounce_type: b.debounce.type },
      debounce: b.debounce.ms
    };
    if (b.cfg.nkro) out.host = { default: { nkro: true } };
    out.tapping = { term: b.cfg.term };
    if (b.cfg.termPerKey) out.tapping.term_per_key = true;
    if (b.cfg.permissive) out.tapping.permissive_hold = true;
    if (b.cfg.holdOnOther) out.tapping.hold_on_other_key_press = true;
    const custom = needsCustom(sim, files);
    const pins = k => w.nets.filter(n => n.kind === k).map(n => n.pin);
    if (custom) {
      out.matrix_pins = { custom_lite: true };
      if (w.rowNets && w.wiring !== 'jduplex') out.diode_direction = b.direction ? 'ROW2COL' : 'COL2ROW';
    } else if (w.wiring === 'direct') {
      const g = Array.from({ length: w.logicalRows }, () => Array(w.logicalCols).fill('NO_PIN'));
      w.keys.forEach(k => { g[k.lr][k.lc] = w.nets[k.colNet].pin; });
      out.matrix_pins = { direct: g };
    } else { out.matrix_pins = { cols: pins('col'), rows: pins('row') }; out.diode_direction = b.direction ? 'ROW2COL' : 'COL2ROW'; }
    if (b.cfg.ghostCheck) out.matrix_pins.ghost = true;
    out.layouts = {
      [w.board.layout]: {
        layout: w.keys.map(k => {
          const o = { matrix: [k.lr, k.lc], x: k.x, y: k.y }; if (k.w !== 1) o.w = k.w;
          return o;
        })
      }
    };
    return out;
  }
  const strip = s => s.replace(/\/\/.*$/gm, '').replace(/\s+/g, '');
  function needsCustom(sim, files) {
    if (sim.w.wiring === 'jduplex') return true;
    return strip(files['matrix.c']) !== strip(KW.project.generate(sim.w)['matrix.c']);
  }
  function infoText(o) {
    return JSON.stringify(o, null, 4)
      .replace(/\{\s*"matrix": \[\s*(\d+),\s*(\d+)\s*\],([^}]*)\}/g, (_, a, b, r) => `{"matrix": [${a}, ${b}],${r.replace(/\s+/g, ' ').trimEnd().replace(/^ ?/, ' ')}}`)
      .replace(/\[\s*((?:"[A-Z_0-9]+",?\s*)+)\]/g, (_, r) => `[${r.trim().replace(/\s+/g, ' ')}]`);
  }
  const KNOWN = ['MATRIX_ROWS', 'MATRIX_COLS', 'DIODE_DIRECTION', 'DEBOUNCE', 'TAPPING_TERM', 'USB_POLLING_INTERVAL_MS', 'NKRO_DEFAULT_ON', 'PERMISSIVE_HOLD', 'HOLD_ON_OTHER_KEY_PRESS', 'TAPPING_TERM_PER_KEY', 'MATRIX_HAS_GHOST'];
  function configH(sim, files, custom) {
    const keep = files['config.h'].split('\n').filter(l => { const m = /^\s*#define\s+(\w+)/.exec(l); return m && !KNOWN.includes(m[1]); });
    if (custom) keep.unshift(`#define MATRIX_ROWS ${sim.build.rows}`, `#define MATRIX_COLS ${sim.build.cols}`);
    return keep.length ? '#pragma once\n\n' + keep.join('\n') + '\n' : null;
  }
  // KLE raw data: rows of keys; {x} is a gap, {w} a width, "\n" splits legends (0 top-left, 1 bottom-left, 3 bottom-right).
  function kle(sim, name = 'workbench') {
    const { w, core } = sim, rows = [];
    const leg = (k, l) => { const c = core.at(l, k.lr, k.lc); return c === 1 || !c ? '' : KW.keycodes.describe(c, core.tdNames); };
    let y = -1, x = 0;
    for (const k of w.keys) {
      if (k.y !== y) { rows.push([]); y = k.y; x = 0; }
      const p = {}; if (k.x > x) p.x = k.x - x; if (k.w !== 1) p.w = k.w;
      const row = rows[rows.length - 1]; if (Object.keys(p).length) row.push(p);
      row.push([leg(k, 0), leg(k, 1), '', leg(k, 2)].join('\n').replace(/\n+$/, ''));
      x = k.x + k.w;
    }
    return [{ name }, ...rows];
  }
  const kleText = o => '[\n' + o.map(r => '  ' + JSON.stringify(r)).join(',\n') + '\n]\n';
  function all(sim, files) {
    const custom = needsCustom(sim, files), out = {
      'keyboard.json': infoText(infoJson(sim, files)) + '\n',
      'keymap.c': files['keymap.c'], 'layout.kle.json': kleText(kle(sim))
    };
    const c = configH(sim, files, custom);
    if (c) out['config.h'] = c;
    if (custom) { out['matrix.c'] = files['matrix.c']; out['rules.mk'] = 'SRC += matrix.c\n'; }
    return out;
  }
  KW.exports = { infoJson, infoText, kle, kleText, all, needsCustom };
})(globalThis.KW = globalThis.KW || {});
if (typeof module !== 'undefined') module.exports = globalThis.KW;
