<div align="center">

<a href="https://eriic-li.github.io/keyboard-workbench/">
<picture>
  <source media="(prefers-color-scheme: light)" srcset="docs/logo-light.svg">
  <img src="docs/logo-dark.svg" alt="Keyboard Workbench" width="640">
</picture>
</a>

### Pull out one diode and your keyboard types a letter nobody pressed.

[![tests](https://img.shields.io/badge/tests-78-7bd080)](test)
[![boards](https://img.shields.io/badge/boards-4-4fc4dc)](js/boards.js)
[![bugs to fix](https://img.shields.io/badge/bugs_to_fix-6-ff6a55)](js/challenges.js)
[![dependencies](https://img.shields.io/badge/dependencies-0-f0c94a)](package.json)
[![license](https://img.shields.io/badge/license-GPL--2.0+-f083ab)](LICENSE)

**A keyboard you can break and fix in your browser.**<br>
Follow a key press from the metal contact to the USB bytes.

## [▶ Try it now](https://eriic-li.github.io/keyboard-workbench/)

Nothing to install. Best on a computer.

<img src="docs/ghost.gif" alt="Taking out the diode under A, then holding A, B and C. D types itself and a red line shows the current sneaking backwards." width="860">

</div>

## What just happened?

Nobody pressed D. With the diode under A gone, current sneaks backwards through A and the chip thinks D is down too. That's called ghosting, and it's why so many keyboards have a diode on every switch.

## Break it

| Do this | See this |
| --- | --- |
| Take out a diode, hold three keys | A fourth key types itself |
| Swap in a worn-out switch, set debounce to 1 ms | One tap, lots of letters |
| Give a switch a cold solder joint | The key flickers on and off |
| Short two rows together | One key, two letters |
| Hold seven keys in 6KRO | Every slot in the USB report turns to `01` |
| Change `1 << col` in the C code | Keys type the wrong letter, or nothing |

## Then fix it

There are six broken boards, and each one has a real bug in its code or wiring. Find it with the schematic, the scope and the USB report, fix it, and hit **Check my fix**.

## Everything at once

Enthusiast mode puts the schematic, scope, code and USB report on one screen, all running off the same simulation.

<img src="docs/enthusiast.png" alt="Enthusiast mode with the schematic, scope, C editor and USB report">

- **Schematic:** four boards, four ways to wire them, real voltages
- **Scope:** switch bounce next to QMK's debounce types and ZMK's
- **Firmware:** edit the C and it rebuilds as you type, with layers, tap-hold and tap dance
- **USB:** every byte of the 6KRO and NKRO reports, live
- **Export:** `keyboard.json`, `keymap.c` and a keyboard-layout-editor file

## How a key press gets through

```mermaid
flowchart LR
  A[Switch bounces] --> B[Matrix scan] --> C[Debounce] --> D[Layers and keymap] --> E[USB report] --> F[Typed letter]
```

## How real is it?

**Status:** everything on the page works. The exported firmware hasn't been built with QMK or put on a real board yet. If you try it, [tell me what happened](https://github.com/eriic-li/keyboard-workbench/issues).

<details>
<summary>What's simplified</summary>

- Switch bounce is a model fitted to Cherry's "under 5 ms" spec, not a recording.
- Scan delays are exact, but the time each line of C takes is an estimate.
- The C editor runs a subset of C. The page lists what works.
- QMK's debounce, tap-hold and tap dance are rewritten in JavaScript from its source.
- At 7 keys the page sends `0x01` in every slot, as the USB HID spec says. Real QMK drops the extra key instead. There's a switch for both.
- 8000 Hz is a what-if. The ATmega32U4 tops out at 1000 Hz.

The full list is under "What's simplified" on the page.

</details>

## Run your own copy

```bash
git clone https://github.com/eriic-li/keyboard-workbench.git
open keyboard-workbench/index.html
```

Run the tests with `npm test`. That needs Node 18 or newer.

<details>
<summary>Files</summary>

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

</details>

## License

GPL-2.0-or-later, because the key handling follows QMK's source.
