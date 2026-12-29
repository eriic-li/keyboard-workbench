(function (KW) {
  'use strict';
  const codes = { KC_NO: 0, KC_TRANSPARENT: 1 };
  const info = {};
  const add = (usage, names, legend, plain, shifted) => {
    names.split(' ').forEach(n => { codes['KC_' + n] = usage; });
    info[usage] = { usage, name: 'KC_' + names.split(' ')[0], short: 'KC_' + names.split(' ').pop(), legend, plain, shifted };
  };
  for (let i = 0; i < 26; i++) {
    const c = String.fromCharCode(65 + i);
    add(4 + i, c, c, c.toLowerCase(), c);
  }
  '1234567890'.split('').forEach((c, i) => add(0x1e + i, c, c, c, '!@#$%^&*()'[i]));
  add(0x28, 'ENTER ENT', 'Enter', '\n', '\n');
  add(0x29, 'ESCAPE ESC', 'Esc');
  add(0x2a, 'BACKSPACE BSPC', 'Bksp');
  add(0x2b, 'TAB', 'Tab', '\t', '\t');
  add(0x2c, 'SPACE SPC', 'Space', ' ', ' ');
  add(0x2d, 'MINUS MINS', '-', '-', '_');
  add(0x2e, 'EQUAL EQL', '=', '=', '+');
  add(0x2f, 'LEFT_BRACKET LBRC', '[', '[', '{');
  add(0x30, 'RIGHT_BRACKET RBRC', ']', ']', '}');
  add(0x31, 'BACKSLASH BSLS', '\\', '\\', '|');
  add(0x33, 'SEMICOLON SCLN', ';', ';', ':');
  add(0x34, 'QUOTE QUOT', "'", "'", '"');
  add(0x35, 'GRAVE GRV', '`', '`', '~');
  add(0x36, 'COMMA COMM', ',', ',', '<');
  add(0x37, 'DOT', '.', '.', '>');
  add(0x38, 'SLASH SLSH', '/', '/', '?');
  add(0x39, 'CAPS_LOCK CAPS', 'Caps');
  for (let i = 1; i <= 12; i++) add(0x39 + i, 'F' + i, 'F' + i);
  add(0x46, 'PRINT_SCREEN PSCR', 'PrtSc');
  add(0x47, 'SCROLL_LOCK SCRL', 'ScrLk');
  add(0x48, 'PAUSE PAUS', 'Pause');
  add(0x49, 'INSERT INS', 'Ins');
  add(0x4a, 'HOME', 'Home');
  add(0x4b, 'PAGE_UP PGUP', 'PgUp');
  add(0x4c, 'DELETE DEL', 'Del');
  add(0x4d, 'END', 'End');
  add(0x4e, 'PAGE_DOWN PGDN', 'PgDn');
  add(0x4f, 'RIGHT RGHT', '→');
  add(0x50, 'LEFT', '←');
  add(0x51, 'DOWN', '↓');
  add(0x52, 'UP', '↑');
  add(0x53, 'NUM_LOCK NUM', 'Num');
  add(0x54, 'KP_SLASH PSLS', '/', '/', '/');
  add(0x55, 'KP_ASTERISK PAST', '*', '*', '*');
  add(0x56, 'KP_MINUS PMNS', '-', '-', '-');
  add(0x57, 'KP_PLUS PPLS', '+', '+', '+');
  add(0x58, 'KP_ENTER PENT', 'Enter', '\n', '\n');
  '1234567890'.split('').forEach((c, i) => add(0x59 + i, 'KP_' + c + ' P' + c, c, c, c));
  add(0x63, 'KP_DOT PDOT', '.', '.', '.');
  add(0x65, 'APPLICATION APP', 'Menu');
  add(0x67, 'KP_EQUAL PEQL', '=', '=', '=');
  for (let i = 13; i <= 24; i++) add(0x68 + i - 13, 'F' + i, 'F' + i);
  const MODS = ['LCtrl', 'LShift', 'LAlt', 'LGUI', 'RCtrl', 'RShift', 'RAlt', 'RGUI'];
  ['LEFT_CTRL LCTL', 'LEFT_SHIFT LSFT', 'LEFT_ALT LALT', 'LEFT_GUI LGUI',
    'RIGHT_CTRL RCTL', 'RIGHT_SHIFT RSFT', 'RIGHT_ALT RALT', 'RIGHT_GUI RGUI']
    .forEach((n, i) => add(0xe0 + i, n, ['Ctrl', 'Shift', 'Alt', 'GUI'][i % 4]));
  codes.XXXXXXX = 0; codes._______ = 1; codes.KC_TRNS = 1;

  const QK = { LSFT: 0x0200, MT: 0x2000, LT: 0x4000, TO: 0x5200, MO: 0x5220, TG: 0x5260, TD: 0x5700, NK_ON: 0x7011, NK_OFF: 0x7012, NK_TOGG: 0x7013, SAFE_RANGE: 0x7e40 };
  codes.NK_ON = QK.NK_ON; codes.NK_OFF = QK.NK_OFF; codes.NK_TOGG = QK.NK_TOGG; codes.SAFE_RANGE = QK.SAFE_RANGE;
  const modBits = { MOD_LCTL: 1, MOD_LSFT: 2, MOD_LALT: 4, MOD_LGUI: 8, MOD_RCTL: 0x11, MOD_RSFT: 0x12, MOD_RALT: 0x14, MOD_RGUI: 0x18 };
  const legend = u => info[u] ? info[u].legend : '0x' + u.toString(16).toUpperCase();
  function describe(k, tds) {
    if (k === 0) return '';
    if (k === 1) return '▽';
    if (k < 0x100) return legend(k);
    if (k < 0x2000) return (k & 0x200 ? 'S+' : 'mod+') + legend(k & 255);
    if (k < 0x4000) return 'MT ' + legend(k & 255);
    if (k < 0x5000) return legend(k & 255) + ' L' + ((k >> 8) & 15);
    if (k >= QK.TO && k < QK.MO) return 'TO ' + (k & 31);
    if (k >= QK.MO && k < QK.MO + 32) return 'MO ' + (k & 31);
    if (k >= QK.TG && k < QK.TG + 32) return 'TG ' + (k & 31);
    if (k >= QK.TD && k < QK.TD + 256) return tds && tds[k & 255] ? tds[k & 255] : 'TD ' + (k & 255);
    return 'custom';
  }
  KW.keycodes = { codes, info, legend, describe, MODS, QK, modBits };
})(globalThis.KW = globalThis.KW || {});
if (typeof module !== 'undefined') module.exports = globalThis.KW;
