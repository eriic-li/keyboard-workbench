# Keyboard Workbench

A keyboard you can break and fix in the browser. Press a key and follow it from the switch, through the wiring and the C firmware, to the USB bytes your computer gets.

**Status:** all five parts work and 78 tests pass. The exported firmware hasn't been built with QMK or put on a real board yet.

## Try it

**[Open it in your browser](https://eriic-li.github.io/keyboard-workbench/)**. It works best on a computer.

Or run your own copy:

```bash
git clone https://github.com/eriic-li/keyboard-workbench.git
open keyboard-workbench/index.html
```

There's nothing to install. Beginner mode points at what to click first. Enthusiast mode shows everything at once.

## Things to do

1. Click a diode in the schematic and take it out. Hold three keys and a fourth one types itself.
2. Swap in a worn-out switch and compare the debounce types on the scope.
3. Edit the C in the Firmware panel. It rebuilds as you type.
4. Pick a broken board from the menu, find the bug and fix it.
5. Export `keyboard.json`, `keymap.c` and a keyboard-layout-editor file.

You can type on your real keyboard too.

## Run the tests

```bash
npm test
```

Needs Node 18 or newer. There are no packages to install.

## What's simplified

- Switch bounce is a model fitted to Cherry's "under 5 ms" spec, not a recording.
- Scan delays are exact, but the time each line of C takes is an estimate.
- The C editor runs a subset of C. The page lists what works.
- QMK's debounce, tap-hold and tap dance are rewritten in JavaScript from its source.
- At 7 keys the page sends `0x01` in every slot, as the USB HID spec says. Real QMK drops the extra key instead. There's a switch for both.
- 8000 Hz is a what-if. The ATmega32U4 tops out at 1000 Hz.

The full list is under "What's simplified" on the page.

## Files

| File | What it does |
| --- | --- |
| `index.html`, `style.css` | The page |
| `js/app.js`, `js/ui-*.js` | Schematic, scope, editor, tour and controls |
| `js/sim.js` | Runs everything together, one matrix scan at a time |
| `js/circuit.js` | Solves the voltages, including real diode behaviour |
| `js/bounce.js`, `js/debounce.js` | Switch bounce and the debounce types |
| `js/cc.js` | Compiles the C you type |
| `js/qmk.js` | Layers, tap-hold, tap dance and USB reports |
| `js/boards.js`, `js/keycodes.js` | Board layouts, pins and keycodes |
| `js/project.js` | Writes the starting firmware for each board |
| `js/challenges.js` | The broken boards |
| `js/exports.js` | QMK and keyboard-layout-editor files |
| `test/` | Tests |

## License

GPL-2.0-or-later, because the key handling follows QMK's source.
