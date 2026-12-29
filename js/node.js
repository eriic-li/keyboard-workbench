for (const f of ['keycodes', 'boards', 'circuit', 'bounce', 'debounce', 'cc', 'qmk', 'project', 'sim', 'challenges', 'exports']) { try { require('./' + f + '.js'); } catch (e) { if (e.code !== 'MODULE_NOT_FOUND') throw e; } }
module.exports = globalThis.KW;
