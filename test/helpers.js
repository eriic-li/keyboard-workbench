const KW = require('../js/node.js');
exports.KW = KW;
exports.make = (board = 'macropad', wiring = 'matrix', edit, opts) => {
  const w = KW.boards.wire(board, wiring), files = KW.project.generate(w);
  if (edit) edit(files);
  const sim = new KW.Sim(w, files, opts); sim.files = files; sim.run(20000); return sim;
};
exports.on = sim => sim.w.keys.filter(k => sim.bit(sim.cooked, k.id)).map(k => k.id);
exports.tap = (sim, id, ms = 60, after = 60) => { sim.press(id); sim.run(ms * 1000); sim.release(id); sim.run(after * 1000); };
