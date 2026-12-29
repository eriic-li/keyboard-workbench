(function (KW) {
  'use strict';
  const { project } = KW;
  // Each bug is a real edit to the files or the wiring. Nothing here fakes a symptom.
  const swap = (file, from, to) => f => { if (!f[file].includes(from)) throw new Error('challenge text not found: ' + from); f[file] = f[file].split(from).join(to); };
  const LIST = [
    {
      id: 'shift', name: 'Every key types its neighbour', board: 'numpad', wiring: 'matrix',
      story: 'Press 7 and you get 8. The last column is dead.',
      hints: ['Hold 7. Which column does the scan mark?', 'Look in matrix.c, where a bit is set for each column.', 'Column 0 should set bit 0.'],
      apply: swap('matrix.c', 'next[row] |= (1 << col);', 'next[row] |= (1 << (col + 1));'),
      fixed: 'It was an off-by-one shift: 1 << (col + 1) put every key one column over.'
    },
    {
      id: 'direction', name: 'Dead keyboard', board: 'macropad', wiring: 'matrix',
      story: 'No key does anything. The switches are fine.',
      hints: ['Hold a key. The contact closes, but does any current flow?', 'Which way do the diodes point, and which side goes LOW?', 'Look at DIODE_DIRECTION in config.h.'],
      apply: f => { f['config.h'] = project.setDefine(f['config.h'], 'DIODE_DIRECTION', 'ROW2COL'); },
      fixed: 'The code drove the columns LOW, so every diode blocked the current.'
    },
    {
      id: 'chatter', name: 'One press, too many letters', board: 'macropad', wiring: 'matrix', wear: 'worn',
      story: 'Tap A once and you get aaa.',
      hints: ['Tap A and look at the scope. How long does the bouncing last?', 'Eager types report at once, then ignore the key for DEBOUNCE ms.', 'Compare DEBOUNCE in config.h with the bounce time.'],
      apply: f => { f['rules.mk'] = project.setRule(f['rules.mk'], 'DEBOUNCE_TYPE', 'asym_eager_defer_pk'); f['config.h'] = project.setDefine(f['config.h'], 'DEBOUNCE', '1'); },
      fixed: 'The lockout was 1 ms, but this worn switch bounces for much longer.'
    },
    {
      id: 'endpoint', name: 'NKRO kills most keys', board: 'numpad', wiring: 'matrix',
      story: 'The matrix sees every key, but nothing gets typed.',
      hints: ['Press a key and look at the USB report. How many bytes get sent?', 'The endpoint is the size limit for one packet.', 'Look at SHARED_EPSIZE in usb_descriptor.h.'],
      apply: f => { f['rules.mk'] = project.setRule(f['rules.mk'], 'NKRO_ENABLE', 'yes'); f['config.h'] = project.setDefine(f['config.h'], 'NKRO_DEFAULT_ON', 'true'); f['usb_descriptor.h'] = project.setDefine(f['usb_descriptor.h'], 'SHARED_EPSIZE', '8'); },
      fixed: 'The 32-byte NKRO report overflowed an 8-byte endpoint, so the rest was lost.'
    },
    {
      id: 'narrow', name: 'Right half stuck down', board: 'ansi60', wiring: 'matrix',
      story: 'Nobody is touching it, but the right side is held down.',
      hints: ['Which columns stop working? Count them from 0.', 'How many bits fit in a uint8_t? A lost bit reads as 0, and 0 means pressed.', 'Check the type of pins in matrix.c.'],
      apply: swap('matrix.c', 'uint16_t pins = PINB', 'uint8_t  pins = PINB'),
      fixed: 'A uint8_t holds 8 columns. This board has 14, and the cut-off ones read as pressed.'
    },
    {
      id: 'ghost', name: 'A letter nobody pressed', board: 'macropad', wiring: 'matrix',
      story: 'Hold A, B and C. D types itself.',
      hints: ['Hold all three and follow the red path.', 'Current should never flow backwards through a switch.', 'One diode is missing. Click it in the schematic.'],
      apply: () => { }, faults: { keys: { 0: { diode: 'bridged' } }, nets: {} },
      fixed: 'With the diode back, current can no longer sneak backwards through A.'
    }
  ];
  function start(c) {
    const w = KW.boards.wire(c.board, c.wiring), files = project.generate(w);
    c.apply(files);
    return { w, files, faults: JSON.parse(JSON.stringify(c.faults || { keys: {}, nets: {} })), wear: c.wear || 'used' };
  }
  // Runs the user's own files and wiring in a fresh simulation and checks what the computer receives.
  function check(c, files, faults) {
    const w = KW.boards.wire(c.board, c.wiring);
    let sim;
    try { sim = new KW.Sim(w, files, { wear: c.wear || 'used', seed: 41 }); } catch (e) { if (e instanceof KW.cc.CError) return { ok: false, why: `${e.file} doesn't build yet` }; throw e; }
    sim.faults = JSON.parse(JSON.stringify(faults)); sim.changedCircuit();
    sim.run(30000);
    if (c.id === 'endpoint' && !sim.core.nkro) return { ok: false, why: 'That dodges it. Get it working with NKRO on' };
    const name = k => KW.keycodes.describe(sim.core.at(0, k.lr, k.lc), sim.core.tdNames);
    if (sim.w.keys.some(k => sim.bit(sim.cooked, k.id))) return { ok: false, why: 'A key is down with nobody touching it' };
    const bad = [];
    for (const k of w.keys) {
      const want = sim.core.at(0, k.lr, k.lc), term = sim.build.cfg.term, reps = c.id === 'chatter' ? 6 : 1;
      if (want === 0 || want === 1) { bad.push(name(k) || 'a blank key'); continue; }
      for (let r = 0; r < reps; r++) {
        const seen = [], from = sim.events.length ? sim.events[sim.events.length - 1] : null;
        sim.press(k.id); sim.run(60000);
        const held = w.keys.filter(x => sim.bit(sim.cooked, x.id)).map(x => x.id);
        sim.release(k.id); sim.run(40000);
        if (want >= 0x5700) sim.run((term + 40) * 1000);
        const i = from ? sim.events.indexOf(from) : -1;
        for (const e of sim.events.slice(i + 1)) if (e.kind === 'host' && e.d.down) seen.push(e.d.usage);
        const layerOnly = want >= 0x5200 && want < 0x5700, code = want < 0x5000 ? want & 255 : null;
        const good = held.length === 1 && held[0] === k.id && (layerOnly || (code === null ? seen.length === 1 : seen.length === 1 && seen[0] === code));
        if (!good || sim.error) { bad.push(name(k)); break; }
      }
      if (bad.length > 3 || sim.error) break;
    }
    if (sim.error) return { ok: false, why: `${sim.error.file}:${sim.error.line} ${sim.error.message}` };
    if (bad.length) return { ok: false, why: `Still wrong on ${bad.slice(0, 3).join(', ')}` };
    const at = (r, col) => w.keys.find(k => k.row === r && k.col === col);
    for (const trio of [[at(0, 0), at(0, 1), at(1, 0)], [at(0, 1), at(0, 0), at(1, 1)], [at(1, 0), at(1, 1), at(0, 0)], [at(1, 1), at(1, 0), at(0, 1)]]) {
      trio.forEach(k => sim.press(k.id)); sim.run(60000);
      const held = w.keys.filter(x => sim.bit(sim.cooked, x.id)).length;
      trio.forEach(k => sim.release(k.id)); sim.run(60000);
      if (held !== 3) return { ok: false, why: `Holding ${trio.map(name).join(', ')} reads as ${held} keys` };
    }
    return { ok: true, why: c.fixed };
  }
  KW.challenges = { LIST, start, check };
})(globalThis.KW = globalThis.KW || {});
if (typeof module !== 'undefined') module.exports = globalThis.KW;
