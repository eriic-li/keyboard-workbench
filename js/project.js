(function (KW) {
  'use strict';
  const { BOARDS } = KW.boards;
  const FNUM = '{0, 1, 4, 5, 6, 7}';

  function configH(w) {
    return `#pragma once

#define MATRIX_ROWS ${w.logicalRows}
#define MATRIX_COLS ${w.logicalCols}
${w.wiring === 'direct' ? '' : '#define DIODE_DIRECTION COL2ROW\n'}
#define DEBOUNCE 5                 // ms
#define TAPPING_TERM 200           // ms
#define USB_POLLING_INTERVAL_MS 1  // 1 = 1000 Hz, 8 = 125 Hz
`;
  }
  const rulesMk = () => `CUSTOM_MATRIX = lite
SRC += matrix.c

DEBOUNCE_TYPE = sym_defer_pk
TAP_DANCE_ENABLE = yes
NKRO_ENABLE = no
`;
  const usbH = () => `// From QMK's usb_descriptor.h and report.h. Change these only to see what breaks.

#define KEYBOARD_EPSIZE 8     // boot report: modifiers, reserved, 6 keys
#define SHARED_EPSIZE 32      // NKRO report: ID, modifiers, 30 bytes of bits
#define NKRO_REPORT_BITS 30   // bytes of key bits (30 x 8 = 240 keys)
`;
  function matrixC(w) {
    const rows = w.rowNets, cols = w.colNets;
    const head = '#include "matrix.h"\n#include "wait.h"\n#include <avr/io.h>\n\n';
    if (w.wiring === 'direct') {
      const two = w.pinCount > 8;
      return `${head}// Every switch has its own pin: ${two ? 'PB0-PB7, then PD0-PD7' : `PB0-PB${cols - 1}`}. No diodes, no scanning.

void matrix_init_custom(void) {
    DDRB  = 0x00;  // all inputs
    PORTB = 0xFF;  // pull-ups on${two ? '\n    DDRD  = 0x00;\n    PORTD = 0xFF;' : ''}
}

bool matrix_scan_custom(matrix_row_t current_matrix[]) {
    bool     changed = false;
    uint16_t pins    = ${two ? 'PINB | (PIND << 8)' : 'PINB'};  // 0 = pressed

    for (uint8_t row = 0; row < MATRIX_ROWS; row++) {
        matrix_row_t row_bits = 0;
        for (uint8_t col = 0; col < MATRIX_COLS; col++) {
            if (!(pins & (1 << (row * MATRIX_COLS + col)))) {
                row_bits |= (1 << col);
            }
        }
        if (current_matrix[row] != row_bits) {
            current_matrix[row] = row_bits;
            changed             = true;
        }
    }
    return changed;
}
`;
    }
    const bigR = rows > 8, bigC = cols > 8;
    const pins = `// Rows: PD0-PD${Math.min(rows, 8) - 1}${bigR ? ', PC6, PC7' : ''}   Columns: PB0-PB${Math.min(cols, 8) - 1}${bigC ? ', ' + KW.boards.COL_PINS.slice(8, cols).map(p => 'P' + p).join(', ') : ''}\n`;
    const pair = (kind, big, port, port2, bit2) => {
      const one = (sel) => {
        const op = sel ? [`DDR#  |=  (1 << $);  // output`, `PORT# &= ~(1 << $);  // drive LOW`] : [`DDR#  &= ~(1 << $);  // input`, `PORT# |=  (1 << $);  // pull-up on`];
        const lines = (p, b, pad) => op.map(l => pad + l.replace(/#/g, p).replace(/\$/g, b)).join('\n');
        return big ? `    if (${kind} < 8) {\n${lines(port, kind, '        ')}\n    } else {\n${lines(port2, bit2, '        ')}\n    }` : lines(port, kind, '    ');
      };
      return `static void select_${kind}(uint8_t ${kind}) {\n${one(true)}\n}\n\nstatic void unselect_${kind}(uint8_t ${kind}) {\n${one(false)}\n}\n`;
    };
    const readC = bigC ? 'PINB | ((PINF & 0x03) << 8) | ((PINF & 0xF0) << 6)' : 'PINB';
    const readR = bigR ? 'PIND | ((PINC & 0xC0) << 2)' : 'PIND';
    const ptype = bigC ? 'uint16_t' : 'uint8_t ';
    const jd = w.wiring === 'jduplex';
    const passA = (off) => `    for (uint8_t row = 0; row < ${jd ? 'ROW_PINS' : 'MATRIX_ROWS'}; row++) {
        select_row(row);
        wait_us(30);
        ${ptype} pins = ${readC};  // 0 = pressed
        unselect_row(row);
        wait_us(30);

        for (uint8_t col = 0; col < MATRIX_COLS; col++) {
            if (!(pins & (1 << col))) {
                next[row] |= (1 << col);
            }
        }
    }
`;
    const passB = (off) => `    for (uint8_t col = 0; col < MATRIX_COLS; col++) {
        select_col(col);
        wait_us(30);
        ${bigR ? 'uint16_t' : 'uint8_t '} pins = ${readR};  // 0 = pressed
        unselect_col(col);
        wait_us(30);

        for (uint8_t row = 0; row < ${jd ? 'ROW_PINS' : 'MATRIX_ROWS'}; row++) {
            if (!(pins & (1 << row))) {
                next[row${off}] |= (1 << col);
            }
        }
    }
`;
    const scan = jd
      ? `    // Pass 1: rows LOW, read columns. Finds the first half of the keys.\n${passA()}\n    // Pass 2: columns LOW, read rows. Finds the half with flipped diodes.\n${passB(' + ROW_PINS')}`
      : `#if DIODE_DIRECTION == COL2ROW\n${passA()}#else\n${passB('')}#endif\n`;
    return `${head}${pins}${jd ? '#define ROW_PINS (MATRIX_ROWS / 2)\n' : ''}${bigC ? `static const uint8_t f_pin[] = ${FNUM};\n` : ''}
${pair('row', bigR, 'D', 'C', '(row - 2)')}
${pair('col', bigC, 'B', 'F', 'f_pin[col - 8]')}
void matrix_init_custom(void) {
    for (uint8_t row = 0; row < ${jd ? 'ROW_PINS' : 'MATRIX_ROWS'}; row++) unselect_row(row);
    for (uint8_t col = 0; col < MATRIX_COLS; col++) unselect_col(col);
}

bool matrix_scan_custom(matrix_row_t current_matrix[]) {
    matrix_row_t next[MATRIX_ROWS] = {0};
    bool         changed           = false;

${scan}
    for (uint8_t row = 0; row < MATRIX_ROWS; row++) {
        if (current_matrix[row] != next[row]) {
            current_matrix[row] = next[row];
            changed             = true;
        }
    }
    return changed;
}
`;
  }
  function keymapC(w) {
    const b = w.board;
    const layer = (codes, n) => {
      const width = Math.min(10, Math.max(...codes.map(c => c.length)) + 1);
      let i = 0;
      const lines = b.perLine.map(cnt => codes.slice(i, i += cnt).map((c, j) => c + ',' + ' '.repeat(Math.max(1, width - c.length))).join('').trimEnd());
      return `    [${n}] = ${b.layout}(\n        ${lines.join('\n        ').replace(/,$/, '')}\n    ),`;
    };
    const td = b.td ? `enum { ${b.td[0]} };

tap_dance_action_t tap_dance_actions[] = {
    [${b.td[0]}] = ACTION_TAP_DANCE_DOUBLE(${b.td[1]}, ${b.td[2]}),
};

` : '';
    return `#include QMK_KEYBOARD_H

${td}const uint16_t PROGMEM keymaps[][MATRIX_ROWS][MATRIX_COLS] = {
${b.layers.map(layer).join('\n')}
};

bool process_record_user(uint16_t keycode, keyrecord_t *record) {
    // Runs on every key press and release. Return false to swallow it.
    return true;
}

void matrix_scan_user(void) {
    // Runs after every scan. Try wait_ms(5); and watch the scan rate.
}
`;
  }
  const FILES = ['matrix.c', 'keymap.c', 'config.h', 'rules.mk', 'usb_descriptor.h'];
  function generate(w) { return { 'matrix.c': matrixC(w), 'keymap.c': keymapC(w), 'config.h': configH(w), 'rules.mk': rulesMk(), 'usb_descriptor.h': usbH() }; }

  function parseRules(src) {
    const out = {};
    src.split('\n').forEach((l, i) => {
      const t = l.replace(/#.*/, '').trim(); if (!t) return;
      const m = /^(\w+)\s*(\+?=|:=|\?=)\s*(.*)$/.exec(t);
      if (!m) throw new KW.cc.CError('rules.mk', i + 1, 'Each line should look like NAME = value');
      out[m[1]] = m[2] === '+=' && out[m[1]] ? out[m[1]] + ' ' + m[3] : m[3]; out[m[1] + '@'] = i + 1;
    });
    return out;
  }

  // Turns the five text files into something the simulator can run.
  function compile(files, w) {
    const { cc } = KW, E = (f, l, m) => { throw new cc.CError(f, l, m); };
    const macros = new Map();
    const num = (k, v) => macros.set(k, { params: null, body: [{ t: 'num', v: { val: v, suf: '', hex: false }, line: 1, file: 'config.h' }], file: 'config.h', line: 1 });
    num('COL2ROW', 0); num('ROW2COL', 1); num('MATRIX_ROW_SHIFTER', 1);
    cc.preprocess(files['usb_descriptor.h'], 'usb_descriptor.h', macros);
    cc.preprocess(files['config.h'], 'config.h', macros);
    const line = k => (macros.get(k) || { line: 1 }).line;
    const val = (k, d) => { if (!macros.has(k)) return d; const v = cc.macroValue(macros, k); if (typeof v !== 'number') E(macros.get(k).file, line(k), `${k} needs a number`); return v; };
    const rows = val('MATRIX_ROWS'), cols = val('MATRIX_COLS');
    if (!(rows >= 1 && rows <= 32)) E('config.h', line('MATRIX_ROWS'), 'MATRIX_ROWS must be 1 to 32');
    if (!(cols >= 1 && cols <= 32)) E('config.h', line('MATRIX_COLS'), 'MATRIX_COLS must be 1 to 32');
    const rules = parseRules(files['rules.mk']);
    const type = rules.DEBOUNCE_TYPE || 'sym_defer_g';
    if (!KW.debounce.ALGOS[type]) E('rules.mk', rules['DEBOUNCE_TYPE@'] || 1, `${type} is not a QMK debounce type. Use ${Object.keys(KW.debounce.ALGOS).join(', ')}`);
    const debounce = val('DEBOUNCE', 5), poll = val('USB_POLLING_INTERVAL_MS', 1), term = val('TAPPING_TERM', 200);
    if (debounce < 0 || debounce > 255) E('config.h', line('DEBOUNCE'), 'DEBOUNCE must be 0 to 255');
    if (poll < 1 || poll > 255) E('config.h', line('USB_POLLING_INTERVAL_MS'), 'The polling interval must be 1 to 255 ms');
    const nkroBits = val('NKRO_REPORT_BITS', 30), eps6 = val('KEYBOARD_EPSIZE', 8), epsN = val('SHARED_EPSIZE', 32);
    if (nkroBits < 1 || nkroBits > 32) E('usb_descriptor.h', line('NKRO_REPORT_BITS'), 'NKRO_REPORT_BITS must be 1 to 32');
    for (const [k, v] of [['KEYBOARD_EPSIZE', eps6], ['SHARED_EPSIZE', epsN]]) if (![8, 16, 32, 64].includes(v)) E('usb_descriptor.h', line(k), `${k} must be 8, 16, 32 or 64 on this chip`);
    const yes = k => /^yes$/i.test(rules[k] || '');
    if (!macros.has('TAPPING_TERM')) num('TAPPING_TERM', 200);
    if (!macros.has('DEBOUNCE')) num('DEBOUNCE', 5);
    if (!/^lite$/.test(rules.CUSTOM_MATRIX || '')) E('rules.mk', rules['CUSTOM_MATRIX@'] || 1, 'This page needs CUSTOM_MATRIX = lite, because it runs the matrix.c you see here');

    const layerArgs = [];
    const P = (v, tk) => ({ t: 'p', v, line: tk.line, file: tk.file });
    const zero = tk => ({ t: 'id', v: 'KC_NO', line: tk.line, file: tk.file });
    const natives = {
      [w.board.layout]: (tk, args) => {
        const want = w.board.keys.length;
        if (args.length !== want) E(tk.file, tk.line, `${w.board.layout} needs ${want} keys, got ${args.length}`);
        args.forEach((a, i) => { if (!a.src.length) E(tk.file, tk.line, `Key ${i + 1} is empty`); });
        layerArgs.push(args.map(a => ({ s: a.src[0].s, e: a.src[a.src.length - 1].e })));
        const g = Array.from({ length: w.logicalRows }, () => Array(w.logicalCols).fill(null));
        w.keys.forEach((k, i) => { g[k.lr][k.lc] = args[i].toks; });
        const out = [P('{', tk)];
        g.forEach(r => { out.push(P('{', tk)); r.forEach(c => { out.push(...(c || [zero(tk)]), P(',', tk)); }); out.push(P('}', tk), P(',', tk)); });
        out.push(P('}', tk)); return out;
      }
    };
    const mu = cc.compileUnit(files['matrix.c'], 'matrix.c', new Map(macros), { cols });
    const ku = cc.compileUnit(files['keymap.c'], 'keymap.c', new Map(macros), { cols, natives, tapDance: yes('TAP_DANCE_ENABLE') });
    const def = macros.get('NKRO_DEFAULT_ON');
    const nkroOn = !!def && def.body.length > 0 && cc.macroValue(macros, 'NKRO_DEFAULT_ON') === 1;
    return {
      mu, ku, rows, cols, macros, rules, layerArgs, tdNames: [...ku.enums.keys()],
      debounce: { type, ms: debounce }, poll, direction: val('DIODE_DIRECTION', 0),
      cfg: { term, termPerKey: macros.has('TAPPING_TERM_PER_KEY'), permissive: macros.has('PERMISSIVE_HOLD'), holdOnOther: macros.has('HOLD_ON_OTHER_KEY_PRESS'), nkro: yes('NKRO_ENABLE') && nkroOn, nkroBits, eps6, epsN, ghostCheck: macros.has('MATRIX_HAS_GHOST') }
    };
  }

  // Buttons on the page change settings by editing these files, so the text is always the truth.
  function setDefine(src, name, value) {
    const re = new RegExp(`^([ \\t]*#define[ \\t]+${name})\\b[^\\n/]*?([ \\t]*//.*)?$`, 'm');
    if (value === null) return src.replace(new RegExp(`^[ \\t]*#define[ \\t]+${name}\\b.*\\n?`, 'm'), '');
    return re.test(src) ? src.replace(re, (_, a, c) => `${a}${value === '' ? '' : ' ' + value}${c || ''}`) : src.replace(/\n*$/, `\n#define ${name}${value === '' ? '' : ' ' + value}\n`);
  }
  function setRule(src, name, value) {
    const re = new RegExp(`^${name}\\s*=.*$`, 'm');
    return re.test(src) ? src.replace(re, `${name} = ${value}`) : src.replace(/\n*$/, `\n${name} = ${value}\n`);
  }
  KW.project = { generate, compile, setDefine, setRule, parseRules, FILES };
})(globalThis.KW = globalThis.KW || {});
if (typeof module !== 'undefined') module.exports = globalThis.KW;
