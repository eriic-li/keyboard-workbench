(function (KW) {
  'use strict';
  const COL_PINS = ['B0', 'B1', 'B2', 'B3', 'B4', 'B5', 'B6', 'B7', 'F0', 'F1', 'F4', 'F5', 'F6', 'F7'];
  const ROW_PINS = ['D0', 'D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7', 'C6', 'C7'];
  const DIRECT_PINS = COL_PINS.slice(0, 8).concat(ROW_PINS.slice(0, 8));
  const GPIO_TOTAL = 26;

  const grid = (r, c) => {
    const keys = [];
    for (let y = 0; y < r; y++) for (let x = 0; x < c; x++) keys.push({ row: y, col: x, x, y, w: 1 });
    return keys;
  };
  const ansiRows = [
    [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 2],
    [1.5, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1.5],
    [1.75, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 2.25],
    [2.25, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 2.75],
    [1.25, 1.25, 1.25, 6.25, 1.25, 1.25, 1.25, 1.25]
  ];
  const ansiCols = [null, null, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 13], [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 13], [0, 1, 2, 5, 10, 11, 12, 13]];
  const ansi = () => {
    const keys = [];
    ansiRows.forEach((ws, y) => {
      let x = 0;
      ws.forEach((w, i) => { keys.push({ row: y, col: ansiCols[y] ? ansiCols[y][i] : i, x, y, w }); x += w; });
    });
    return keys;
  };
  const words = s => s.trim().split(/\s+/);
  const kc = s => words(s).map(t => /^(_{7}|X{7}|(MO|LT|TD|TO)\()/.test(t) ? t.replace(/,/g, ', ') : 'KC_' + t);
  const T = '_______';
  const pad = (list, n) => list.concat(Array(Math.max(0, n - list.length)).fill(T));

  const BOARDS = {
    macropad: {
      id: 'macropad', name: '2×2 macropad', rows: 2, cols: 2, keys: grid(2, 2), layout: 'LAYOUT_ortho_2x2', perLine: [2, 2],
      layers: [kc('A B C D'), kc('1 2 3 4'), kc('F1 F2 F3 F4')], td: null,
      phys: ['KeyA', 'KeyB', 'KeyC', 'KeyD']
    },
    numpad: {
      id: 'numpad', name: '4×4 numpad', rows: 4, cols: 4, keys: grid(4, 4), layout: 'LAYOUT_ortho_4x4', perLine: [4, 4, 4, 4],
      layers: [
        kc('P7 P8 P9 PSLS P4 P5 P6 PAST P1 P2 P3 TD(TD_MINUS_PLUS) MO(1) P0 PDOT LT(2,KC_PENT)'),
        kc('HOME UP PGUP NUM LEFT _______ RGHT _______ END DOWN PGDN _______ _______ INS DEL _______'),
        kc('F1 F2 F3 F4 F5 F6 F7 F8 F9 F10 F11 F12 _______ F13 F14 _______')
      ],
      td: ['TD_MINUS_PLUS', 'KC_PMNS', 'KC_PPLS'],
      phys: ['Numpad7', 'Numpad8', 'Numpad9', 'NumpadDivide', 'Numpad4', 'Numpad5', 'Numpad6', 'NumpadMultiply', 'Numpad1', 'Numpad2', 'Numpad3', 'NumpadSubtract', '', 'Numpad0', 'NumpadDecimal', 'NumpadEnter']
    },
    ansi60: {
      id: 'ansi60', name: '60% staggered', rows: 5, cols: 14, keys: ansi(), layout: 'LAYOUT_60_ansi', perLine: [14, 14, 13, 12, 8],
      layers: [
        kc('GRV 1 2 3 4 5 6 7 8 9 0 MINS EQL BSPC TAB Q W E R T Y U I O P LBRC RBRC BSLS TD(TD_ESC_CAPS) A S D F G H J K L SCLN QUOT ENT LSFT Z X C V B N M COMM DOT SLSH RSFT LCTL LGUI LALT LT(1,KC_SPC) RALT MO(1) MO(2) RCTL'),
        pad(kc('ESC F1 F2 F3 F4 F5 F6 F7 F8 F9 F10 F11 F12 DEL _______ _______ UP _______ _______ _______ _______ _______ INS _______ PSCR _______ _______ _______ _______ LEFT DOWN RGHT _______ _______ LEFT DOWN UP RGHT HOME PGUP _______ _______ _______ _______ _______ _______ _______ _______ _______ END PGDN'), 61),
        pad(kc('_______ F13 F14 F15 F16 F17 F18 F19 F20 F21 F22 F23 F24 _______ _______ _______ _______ _______ _______ _______ P7 P8 P9 PMNS PPLS _______ _______ _______ _______ _______ _______ _______ _______ _______ P4 P5 P6 PAST PSLS _______ _______ _______ _______ _______ _______ _______ _______ P1 P2 P3 PDOT PEQL _______'), 61)
      ],
      td: ['TD_ESC_CAPS', 'KC_ESC', 'KC_CAPS'],
      phys: words('Backquote Digit1 Digit2 Digit3 Digit4 Digit5 Digit6 Digit7 Digit8 Digit9 Digit0 Minus Equal Backspace Tab KeyQ KeyW KeyE KeyR KeyT KeyY KeyU KeyI KeyO KeyP BracketLeft BracketRight Backslash CapsLock KeyA KeyS KeyD KeyF KeyG KeyH KeyJ KeyK KeyL Semicolon Quote Enter ShiftLeft KeyZ KeyX KeyC KeyV KeyB KeyN KeyM Comma Period Slash ShiftRight ControlLeft MetaLeft AltLeft Space AltRight - - ControlRight')
    },
    ortho60: {
      id: 'ortho60', name: '60% ortholinear', rows: 5, cols: 12, keys: grid(5, 12), layout: 'LAYOUT_ortho_5x12', perLine: [12, 12, 12, 12, 12],
      layers: [
        kc('GRV 1 2 3 4 5 6 7 8 9 0 BSPC TAB Q W E R T Y U I O P DEL TD(TD_ESC_CAPS) A S D F G H J K L SCLN QUOT LSFT Z X C V B N M COMM DOT SLSH ENT LCTL LGUI LALT MINS MO(1) SPC LT(1,KC_SPC) MO(2) LEFT DOWN UP RGHT'),
        pad(kc('F1 F2 F3 F4 F5 F6 F7 F8 F9 F10 F11 F12 _______ _______ UP _______ _______ _______ _______ _______ INS LBRC RBRC BSLS _______ LEFT DOWN RGHT _______ _______ LEFT DOWN UP RGHT HOME PGUP _______ _______ _______ _______ _______ _______ _______ EQL MINS _______ END PGDN'), 60),
        pad(kc('F13 F14 F15 F16 F17 F18 F19 F20 F21 F22 F23 F24 _______ _______ _______ _______ _______ _______ P7 P8 P9 PMNS PPLS _______ _______ _______ _______ _______ _______ _______ P4 P5 P6 PAST PSLS _______ _______ _______ _______ _______ _______ _______ P1 P2 P3 PDOT PENT _______'), 60)
      ],
      td: ['TD_ESC_CAPS', 'KC_ESC', 'KC_CAPS'],
      phys: words('Backquote Digit1 Digit2 Digit3 Digit4 Digit5 Digit6 Digit7 Digit8 Digit9 Digit0 Backspace Tab KeyQ KeyW KeyE KeyR KeyT KeyY KeyU KeyI KeyO KeyP Delete CapsLock KeyA KeyS KeyD KeyF KeyG KeyH KeyJ KeyK KeyL Semicolon Quote ShiftLeft KeyZ KeyX KeyC KeyV KeyB KeyN KeyM Comma Period Slash Enter ControlLeft MetaLeft AltLeft Minus - Space - - ArrowLeft ArrowDown ArrowUp ArrowRight')
    }
  };
  const WIRINGS = {
    matrix: 'Standard matrix',
    duplex: 'Duplex (folded)',
    jduplex: 'Japanese duplex',
    direct: 'Direct pins'
  };

  function wire(boardId, wiring) {
    const b = BOARDS[boardId];
    const half = Math.ceil(b.cols / 2);
    const w = { board: b, wiring, keys: [], rowNets: 0, colNets: 0, logicalRows: 0, logicalCols: 0 };
    if (wiring === 'matrix') Object.assign(w, { rowNets: b.rows, colNets: b.cols, logicalRows: b.rows, logicalCols: b.cols });
    if (wiring === 'duplex') Object.assign(w, { rowNets: b.rows * 2, colNets: half, logicalRows: b.rows * 2, logicalCols: half });
    if (wiring === 'jduplex') Object.assign(w, { rowNets: b.rows, colNets: half, logicalRows: b.rows * 2, logicalCols: half });
    if (wiring === 'direct') Object.assign(w, { rowNets: 0, colNets: b.keys.length, logicalRows: b.rows, logicalCols: b.cols });
    w.pinCount = wiring === 'direct' ? b.keys.length : w.rowNets + w.colNets;
    w.possible = wiring !== 'direct' || b.keys.length <= DIRECT_PINS.length;
    b.keys.forEach((k, i) => {
      const second = k.col >= half;
      const o = Object.assign({ id: i }, k, { forward: true });
      if (wiring === 'matrix') Object.assign(o, { er: k.row, ec: k.col, lr: k.row, lc: k.col });
      if (wiring === 'duplex') Object.assign(o, { er: k.row * 2 + (second ? 1 : 0), ec: second ? k.col - half : k.col });
      if (wiring === 'jduplex') Object.assign(o, { er: k.row, ec: second ? k.col - half : k.col, lr: k.row + (second ? b.rows : 0), forward: !second });
      if (wiring === 'direct') Object.assign(o, { er: -1, ec: i, lr: k.row, lc: k.col });
      if (wiring === 'duplex') o.lr = o.er;
      if (o.lc === undefined) o.lc = o.ec;
      w.keys.push(o);
    });
    w.nets = [];
    for (let i = 0; i < w.rowNets; i++) w.nets.push({ kind: 'row', index: i, pin: ROW_PINS[i], name: 'Row ' + i });
    for (let i = 0; i < w.colNets; i++) w.nets.push({ kind: 'col', index: i, pin: wiring === 'direct' ? DIRECT_PINS[i] : COL_PINS[i], name: (wiring === 'direct' ? 'Pin ' : 'Col ') + i });
    w.keys.forEach(k => { k.rowNet = wiring === 'direct' ? -1 : k.er; k.colNet = w.rowNets + k.ec; });
    w.byLogical = new Map(w.keys.map(k => [k.lr + ',' + k.lc, k]));
    return w;
  }
  KW.boards = { BOARDS, WIRINGS, COL_PINS, ROW_PINS, DIRECT_PINS, GPIO_TOTAL, wire };
})(globalThis.KW = globalThis.KW || {});
if (typeof module !== 'undefined') module.exports = globalThis.KW;
