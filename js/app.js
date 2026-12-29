(function (KW) {
  'use strict';
  const $ = id => document.getElementById(id), { project, keycodes } = KW, P = project;
  const h = (tag, props, ...kids) => { const e = Object.assign(document.createElement(tag), props); kids.forEach(k => e.append(k)); return e; };
  const hex = (n, w = 2) => n.toString(16).toUpperCase().padStart(w, '0');
  const store = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) { } } };

  const app = {
    mode: 'beginner', file: 'matrix.c', panel: 'scope', speed: 1, sticky: false, paused: false, spec: true, wear: 'used', challenge: null, hints: 0, buildError: null, capEls: [], pending: [], popFor: null,
    diodeGone(id) { const f = this.sim.faults.keys[id]; return !!(f && f.diode === 'bridged'); }
  };
  KW.app = app;

  // ---- project ----
  function openBoard(board, wiring, opts = {}) {
    let w = KW.boards.wire(board, wiring); if (!w.possible) w = KW.boards.wire(board, 'matrix');
    app.files = opts.files || P.generate(w); app.clean = opts.clean || Object.assign({}, app.files); app.wear = opts.wear || app.wear;
    app.sim = new KW.Sim(w, app.files, { wear: app.wear, spec: app.spec, seed: Date.now() & 65535 });
    if (opts.faults) { app.sim.faults = opts.faults; app.sim.changedCircuit(); }
    app.target = app.sim.t; app.probe = 0; app.pending = []; app.buildError = null; app.shownN = null; app.logT = null;
    closePop(); fillWiring(); buildCaps(); app.schematic.build(app.sim); syncControls(); editor.open(app.file, app.files[app.file]); status();
  }
  function rebuild() {
    const s = app.sim; s.spec = app.spec;
    try { s.load(app.files); app.buildError = null; } catch (e) { if (!(e instanceof KW.cc.CError)) throw e; app.buildError = e; }
    if (!app.buildError) { capLegends(); app.schematic.refresh(); app.shownN = null; }
    syncControls(); status();
  }
  function edit(file, text) { app.files[file] = text; if (app.file === file) editor.set(text); rebuild(); }
  let timer = 0;
  const editor = new KW.Editor(text => { app.files[app.file] = text; clearTimeout(timer); timer = setTimeout(rebuild, 250); });
  function openFile(f) { app.file = f; [...$('files').children].forEach(b => { b.classList.toggle('on', b.textContent === f); b.setAttribute('aria-selected', b.textContent === f); }); editor.open(f, app.files[f]); status(); }
  function status() {
    const e = app.buildError || app.sim.error, st = $('status'); st.classList.toggle('bad', !!e); app.statusErr = e;
    editor.error(e && e.file === app.file ? e.line : 0); st.textContent = '';
    if (!e) { st.textContent = 'Running'; return; }
    const link = h('a', { href: '#', textContent: `${e.file} line ${e.line}` }); link.onclick = ev => { ev.preventDefault(); openFile(e.file); editor.goto(e.line); };
    st.append(link, `: ${e.message}. ${app.buildError ? 'Still running the last version that worked.' : 'The keyboard crashed. Fix this to restart it.'}`);
  }

  // ---- keys ----
  function buildCaps() {
    const box = $('caps'), b = app.sim.w.board; box.textContent = ''; app.capEls = [];
    b.keys.forEach((k, i) => {
      const e = h('button', { className: 'cap', type: 'button' }, h('b'), h('i'), h('i')); box.append(e); app.capEls.push(e);
      e.addEventListener('pointerdown', ev => { if (ev.button) return; ev.preventDefault(); e.focus({ preventScroll: true }); if (app.sticky || guide.latch || ev.shiftKey) return toggle(i); try { e.setPointerCapture(ev.pointerId); } catch (x) { } finger(i, true); });
      const up = () => { if (e.dataset.finger) finger(i, false); }; e.addEventListener('pointerup', up); e.addEventListener('pointercancel', up);
      e.addEventListener('keydown', ev => { if ((ev.key === 'Enter' || ev.key === ' ') && !ev.repeat) { ev.preventDefault(); ev.stopPropagation(); app.sticky || guide.latch ? toggle(i) : finger(i, true); } });
      e.addEventListener('keyup', ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); up(); } });
    });
    sizeCaps(); capLegends();
  }
  function sizeCaps() {
    const b = app.sim.w.board, W = Math.max(...b.keys.map(k => k.x + k.w)), H = Math.max(...b.keys.map(k => k.y + 1)), box = $('caps');
    const side = app.mode === 'enthusiast' && b.keys.length < 20; $('hardware').classList.toggle('side', side);
    const maxH = document.querySelector('main').clientHeight * (app.mode === 'beginner' || app.big ? .32 : side ? .38 : .28), u = Math.min(box.clientWidth / W, maxH / H, 78);
    box.style.height = u * H + 'px'; box.classList.toggle('small', u < 50);
    b.keys.forEach((k, i) => Object.assign(app.capEls[i].style, { left: k.x * u + 'px', top: k.y * u + 'px', width: k.w * u - 4 + 'px', height: u - 4 + 'px' }));
  }
  function capLegends() {
    const { core, w } = app.sim, d = (l, k) => { const c = core.at(l, k.lr, k.lc); return c === 1 ? '' : keycodes.describe(c, core.tdNames).replace(/^TD_/, '').replace(/_/g, ' '); };
    app.layerShown = core.layerState;
    w.keys.forEach(k => {
      const [a, b, c] = app.capEls[k.id].children, l = core.layerFor(k.lr, k.lc), t = d(l, k); a.textContent = t; b.textContent = d(1, k).slice(0, 5); c.textContent = d(2, k).slice(0, 4);
      app.capEls[k.id].setAttribute('aria-label', 'Key ' + (t || 'blank')); app.capEls[k.id].title = [0, 1, 2].map(n => d(n, k) && `Layer ${n}: ${d(n, k)}`).filter(Boolean).join('\n'); const room = (parseFloat(app.capEls[k.id].style.width) - 12) / Math.max(1, t.length); a.style.fontSize = Math.max(8, Math.min(13, room * 1.65)) + 'px';
    });
    const hi = core.highest(core.layerState); $('layer').textContent = hi ? 'Layer ' + hi : app.mode === 'enthusiast' ? 'Layer 0' : '';
  }
  function finger(i, down) {
    const e = app.capEls[i], s = app.sim; advance();
    if (down) { e.dataset.finger = 1; app.probe = i; app.schematic.follow(i); app.pending = app.pending.filter(p => p.i !== i); s.release(i); s.press(i); e.dataset.t = s.t; }
    else { delete e.dataset.finger; const min = +e.dataset.t + 45000; if (s.t >= min) s.release(i); else app.pending.push({ i, t: min }); }
  }
  function toggle(i) { const s = app.sim; advance(); if (s.down.has(i)) s.release(i); else { app.probe = i; app.schematic.follow(i); s.press(i); } }
  const typing = e => e.target.closest && e.target.closest('textarea, input, select, dialog, #pop');
  addEventListener('keydown', e => {
    if (e.key === 'Escape') closePop();
    if (e.metaKey || e.ctrlKey || e.altKey || typing(e) || e.key === 'Tab') return;
    if ((e.key === ' ' || e.key === 'Enter') && e.target.closest('button, [role=button], summary')) return;
    const i = app.sim.w.board.phys.indexOf(e.code); if (i < 0) return; e.preventDefault(); if (e.repeat) return;
    if (app.sticky || guide.latch) toggle(i); else finger(i, true);
  });
  addEventListener('keyup', e => { const i = app.sim.w.board.phys.indexOf(e.code); if (i >= 0 && app.capEls[i].dataset.finger) finger(i, false); });
  addEventListener('blur', () => app.capEls.forEach((e, i) => { if (e.dataset.finger) finger(i, false); }));

  // ---- fault menu ----
  const SW = [['ok', 'Works'], ['stuck', 'Stuck closed'], ['cold', 'Cold solder joint'], ['open', 'Never closes']];
  const DI = [['ok', 'Works'], ['reversed', 'Backwards'], ['bridged', 'No diode, just wire'], ['open', 'Dead, blocks everything']];
  function pick(info, target) {
    const pop = $('pop'), s = app.sim; pop.textContent = '';
    const opt = (v, label, on, f) => { const b = h('button', { textContent: label }); b.dataset.v = v; b.setAttribute('aria-pressed', on); b.onclick = () => { f(); app.schematic.refresh(); closePop(); }; pop.append(b); };
    if (info.net !== undefined) {
      const n = s.w.nets[info.net], f = s.faults.nets[info.net] || {}; app.popFor = 'net' + info.net; pop.append(h('h3', { textContent: `${n.name}, pin P${n.pin}` }));
      opt('short', 'Short to the next ' + (n.kind === 'row' ? 'row' : 'column'), !!f.short, () => s.setNetFault(info.net, 'short', !f.short)); opt('cold', 'Cold joint at the pin', !!f.cold, () => s.setNetFault(info.net, 'cold', !f.cold));
    } else {
      const k = s.w.keys[info.key], f = s.faults.keys[k.id] || {}, name = keycodes.describe(s.core.at(0, k.lr, k.lc), s.core.tdNames); app.popFor = info.part + k.id;
      pop.append(h('h3', { textContent: `${info.part === 'sw' ? 'Switch' : 'Diode'} under ${name || 'blank'}` }));
      (info.part === 'sw' ? SW : DI).forEach(([v, l]) => opt(v, l, (f[info.part] || 'ok') === v, () => s.setKeyFault(k.id, info.part, v)));
      if (app.mode === 'enthusiast' && info.part === 'sw' && !app.buildError) {
        const layers = s.build.layerArgs, src = app.files['keymap.c'], msg = h('p');
        layers.slice(0, 3).forEach((args, l) => { const a = args[k.id], i = h('input', { value: src.slice(a.s, a.e) }); i.onchange = () => { const now = s.build.layerArgs[l][k.id], t = app.files['keymap.c'], old = t; edit('keymap.c', t.slice(0, now.s) + i.value + t.slice(now.e)); if (app.buildError) { msg.textContent = app.buildError.message; edit('keymap.c', old); } else msg.textContent = ''; }; pop.append(h('label', {}, 'Layer ' + l, i)); }); pop.append(msg);
      }
    }
    pop.hidden = false; const r = target.getBoundingClientRect(), b = pop.getBoundingClientRect();
    pop.style.left = Math.max(8, Math.min(innerWidth - b.width - 8, r.right + 8)) + 'px'; pop.style.top = Math.max(8, Math.min(innerHeight - b.height - 8, r.top - 10)) + 'px'; app.popFrom = target; pop.querySelector('button').focus({ preventScroll: true });
  }
  function closePop() { if ($('pop').hidden) return; $('pop').hidden = true; app.popFor = null; if (app.popFrom && app.popFrom.isConnected) app.popFrom.focus({ preventScroll: true }); }
  addEventListener('pointerdown', e => { if (!$('pop').hidden && !e.target.closest('#pop') && !e.target.closest('#guide')) closePop(); }, true);

  // ---- controls ----
  const fill = (sel, items) => { sel.textContent = ''; items.forEach(([v, t, dis]) => sel.append(h('option', { value: v, textContent: t, disabled: !!dis }))); };
  function fillWiring() {
    const b = app.sim.w.board.id; fill($('wiring'), Object.entries(KW.boards.WIRINGS).map(([v, t]) => { const w = KW.boards.wire(b, v); return [v, `${t}: ${w.pinCount} pins`, !w.possible]; }));
    $('wiring').value = app.sim.w.wiring; $('board').value = b;
    const w = app.sim.w; $('pins').textContent = `${w.keys.length} keys on ${w.pinCount} of ${KW.boards.GPIO_TOTAL} pins`;
  }
  const seg = (id, v) => [...$(id).children].forEach(b => { const on = b.dataset.v === v || b.dataset.mode === v; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
  function syncControls() {
    const s = app.sim, b = s.build; $('wear').value = app.wear; $('dtype').value = b.debounce.type; $('dms').value = b.debounce.ms; $('dmsOut').textContent = b.debounce.ms + ' ms';
    seg('kro', s.core.nkro ? 'n' : '6'); seg('over', app.spec ? 'spec' : 'qmk'); seg('poll', s.highSpeed ? 'hs' : String(b.poll)); seg('mode', app.mode);
    $('usbNote').textContent = s.highSpeed ? 'What-if: this chip tops out at 1000 Hz. 8000 Hz needs a chip with high-speed USB.' : s.build.cfg.nkro && app.mode === 'enthusiast' ? "32 bytes: report ID, modifiers, then one bit per key. Bit number = the key's HID usage." : '';
  }
  function setMode(m) { app.mode = m; document.body.className = m; if (m === 'beginner') app.big = false; $('big').setAttribute('aria-pressed', !!app.big); document.body.classList.toggle('big', !!app.big); store.set('kw-mode', m); show(app.panel); syncControls(); closePop(); requestAnimationFrame(() => { sizeCaps(); app.schematic.build(app.sim); capLegends(); }); }
  function show(p) { app.panel = p; for (const id of ['scope', 'code', 'usb']) $(id).classList.toggle('shown', id === p); [...document.querySelectorAll('#chain button')].forEach(b => b.classList.toggle('on', app.mode === 'beginner' && b.dataset.panel === p)); app.shownN = null; }

  fill($('board'), Object.values(KW.boards.BOARDS).map(b => [b.id, b.name]));
  fill($('wear'), Object.entries(KW.bounce.WEAR).map(([k, v]) => [k, v.name]));
  fill($('dtype'), Object.keys(KW.debounce.ALGOS).map(k => [k, k]));
  fill($('challenge'), [['', 'Pick one to fix'], ...KW.challenges.LIST.map(c => [c.id, c.name])]);
  P.FILES.forEach(f => { const b = h('button', { textContent: f }); b.setAttribute('role', 'tab'); b.onclick = () => openFile(f); $('files').append(b); });
  $('board').onchange = e => { guide.stop(); quit(false); openBoard(e.target.value, app.sim.w.wiring); };
  $('wiring').onchange = e => { guide.stop(); quit(false); openBoard(app.sim.w.board.id, e.target.value); };
  $('speed').onchange = e => { app.speed = +e.target.value; };
  $('wear').onchange = e => { app.wear = app.sim.wear = e.target.value; };
  $('dtype').onchange = e => edit('rules.mk', P.setRule(app.files['rules.mk'], 'DEBOUNCE_TYPE', e.target.value));
  $('dms').oninput = e => edit('config.h', P.setDefine(app.files['config.h'], 'DEBOUNCE', e.target.value));
  $('kro').onclick = e => { const v = e.target.dataset.v; if (!v) return; app.files['rules.mk'] = P.setRule(app.files['rules.mk'], 'NKRO_ENABLE', v === 'n' ? 'yes' : 'no'); edit('config.h', P.setDefine(app.files['config.h'], 'NKRO_DEFAULT_ON', v === 'n' ? 'true' : null)); editor.set(app.files[app.file]); };
  $('over').onclick = e => { if (e.target.dataset.v) { app.spec = e.target.dataset.v === 'spec'; rebuild(); } };
  $('poll').onclick = e => { const v = e.target.dataset.v; if (!v) return; app.sim.highSpeed = v === 'hs'; app.sim.waits = []; app.sim.nextPoll = app.sim.t; if (v !== 'hs') edit('config.h', P.setDefine(app.files['config.h'], 'USB_POLLING_INTERVAL_MS', v)); else syncControls(); };
  $('mode').onclick = e => { if (e.target.dataset.mode === 'enthusiast') guide.stop(); if (e.target.dataset.mode) setMode(e.target.dataset.mode); };
  $('chain').onclick = e => { const b = e.target.closest('button'); if (b) { show(b.dataset.panel); if (app.mode === 'enthusiast') $(b.dataset.panel).scrollIntoView({ block: 'nearest' }); } };
  $('latch').onclick = () => { app.sticky = !app.sticky; $('latch').setAttribute('aria-pressed', app.sticky); if (!app.sticky) app.sim.releaseAll(); };
  $('letgo').onclick = () => app.sim.releaseAll();
  $('strobe').onclick = () => { app.paused = !app.paused; $('strobe').setAttribute('aria-pressed', app.paused); };
  $('big').onclick = () => { app.big = !app.big; setMode(app.mode); };
  $('heal').onclick = () => { app.sim.faults.keys = {}; app.sim.faults.nets = {}; app.sim.w.keys.forEach(k => app.sim.note(k.id)); app.sim.changedCircuit(); app.schematic.refresh(); };
  $('resetFile').onclick = () => edit(app.file, app.clean[app.file]);
  document.querySelectorAll('[data-close]').forEach(b => { b.onclick = () => b.closest('dialog').close(); });

  // ---- challenges ----
  $('challenge').onchange = e => { const c = KW.challenges.LIST.find(x => x.id === e.target.value); guide.stop(); if (!c) return quit(true); begin(c); };
  function begin(c) {
    const s = KW.challenges.start(c); app.challenge = c; app.hints = 0; openBoard(c.board, c.wiring, { files: s.files, faults: s.faults, wear: s.wear });
    const bar = $('challengeBar'); bar.hidden = false; bar.classList.remove('won'); $('cName').textContent = c.name; $('cStory').textContent = c.story; $('cHint').textContent = ''; $('cHintBtn').hidden = false; $('cCheck').hidden = false; $('cQuit').textContent = 'Leave';
    show(c.id === 'endpoint' ? 'usb' : c.id === 'chatter' ? 'scope' : 'code'); app.file = { shift: 'matrix.c', direction: 'config.h', chatter: 'config.h', endpoint: 'matrix.c', narrow: 'matrix.c', ghost: 'matrix.c' }[c.id]; if (c.id === 'direction') app.file = 'matrix.c'; openFile(app.file); relayout();
  }
  function quit(reset) { if (!app.challenge) return; app.challenge = null; $('challengeBar').hidden = true; $('challenge').value = ''; app.wear = 'used'; if (reset) openBoard(app.sim.w.board.id, app.sim.w.wiring); relayout(); }
  $('cHintBtn').onclick = () => { const l = app.challenge.hints; $('cHint').textContent = l[Math.min(app.hints, l.length - 1)]; app.hints++; $('cHintBtn').hidden = app.hints >= l.length; relayout(); };
  $('cCheck').onclick = () => {
    clearTimeout(timer); rebuild(); $('cHint').textContent = 'Pressing every key…'; $('cCheck').disabled = true;
    setTimeout(() => { const r = KW.challenges.check(app.challenge, app.files, app.sim.faults); $('cCheck').disabled = false; $('cHint').textContent = r.why; if (r.ok) { $('challengeBar').classList.add('won'); $('cName').textContent = 'Fixed'; $('cStory').textContent = ''; $('cHintBtn').hidden = $('cCheck').hidden = true; $('cQuit').textContent = 'Done'; } relayout(); }, 40);
  };
  $('cQuit').onclick = () => quit(true);

  // ---- export and notes ----
  $('showExport').onclick = () => {
    const files = app.buildError ? null : KW.exports.all(app.sim, app.files), tabs = $('xFiles'); tabs.textContent = ''; $('exportBox').showModal();
    if (!files) { $('xNote').textContent = 'Fix the code error first.'; $('xText').textContent = ''; app.xFile = null; return; }
    const NOTE = { 'keyboard.json': 'The hardware half. QMK now calls the main one keyboard.json; info.json uses the same format. Change the name, vendor ID and maintainer before you use it.', 'keymap.c': 'Goes in keymaps/default/.', 'layout.kle.json': 'Paste into the Raw data tab at keyboard-layout-editor.com. Legends: layer 0 top left, layer 1 bottom left, layer 2 bottom right.', 'config.h': "Settings that don't fit in keyboard.json.", 'matrix.c': 'Your own scan code, used because this wiring or your edits need it.', 'rules.mk': 'Tells QMK to compile matrix.c.' };
    const open = f => { app.xFile = f; $('xText').textContent = files[f]; $('xNote').textContent = NOTE[f]; [...tabs.children].forEach(b => b.classList.toggle('on', b.textContent === f)); };
    Object.keys(files).forEach(f => { const b = h('button', { textContent: f }); b.onclick = () => open(f); tabs.append(b); }); open('keyboard.json');
  };
  $('xCopy').onclick = async () => { const t = $('xText').textContent; try { await navigator.clipboard.writeText(t); } catch (e) { const r = document.createRange(); r.selectNodeContents($('xText')); getSelection().removeAllRanges(); getSelection().addRange(r); document.execCommand('copy'); } $('xCopy').textContent = 'Copied'; setTimeout(() => { $('xCopy').textContent = 'Copy'; }, 1200); };
  $('xSave').onclick = () => { if (!app.xFile) return; const a = h('a', { href: URL.createObjectURL(new Blob([$('xText').textContent])), download: app.xFile }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };
  $('notes').innerHTML = `<ul>
<li><b>Circuit.</b> Voltages are solved for real, with 1N4148 diodes, 35 kΩ pull-ups and the ATmega32U4's typical 1.55 V input threshold. The chip only guarantees LOW below 0.9 V. Wire capacitance (100 pF) is a guess. Heat, noise and radio pickup are left out.</li>
<li><b>Bounce.</b> Each bounce is shorter than the last, like a dropped ball. It is set to fit Cherry's "under 5 ms" spec, not measured from a real switch. "Worn out" goes past the spec on purpose.</li>
<li><b>Scope.</b> The Contact trace is what a probe at that switch would show if its row stayed LOW the whole time.</li>
<li><b>Scan rate.</b> Delays are exact. The cost of each line of C is an estimate, not a cycle count.</li>
<li><b>Firmware.</b> Your files run through a small C compiler on this page. Debounce, tap-hold and tap dance follow QMK's source but are rewritten in JavaScript.</li>
<li><b>7th key.</b> The USB HID spec says to send 0x01 in all six slots. Real QMK doesn't: it silently drops the key. You can switch between the two.</li>
<li><b>USB.</b> One report leaves per poll. A report too big for its endpoint gets cut here. A real driver may split it into packets instead.</li>
<li><b>ZMK</b> has no named debounce types. It has one per-key counter with press and release times. That is the "ZMK default" trace.</li>
<li><b>Japanese duplex</b> isn't built into QMK, so its export includes a custom matrix.c.</li>
<li><b>The computer</b> is US layout with Num Lock on and no key repeat.</li></ul>`;
  $('showNotes').onclick = () => $('notesBox').showModal();

  // ---- live display ----
  let strobeAt = 0, strobeI = 0, shownStrobe = null;
  function pickStrobe(now) {
    const s = app.sim, all = [...s.strobes.values()].filter(x => s.scan - x.scan < 4); if (!all.length) return null;
    const busy = all.filter(x => s.paths(x).length), fake = app.mode === 'beginner' ? busy.filter(x => s.paths(x).some(p => p.ghost)) : [], list = fake.length ? fake : busy.length ? busy : all;
    if (app.paused && shownStrobe) return all.find(x => String(x.driven) === String(shownStrobe.driven)) || shownStrobe;
    if (now - strobeAt > (busy.length ? 900 : 450)) { strobeAt = now; strobeI++; } return shownStrobe = list[strobeI % list.length];
  }
  const label = id => keycodes.describe(app.sim.core.at(0, app.sim.w.keys[id].lr, app.sim.w.keys[id].lc), app.sim.core.tdNames) || 'blank';
  function readout(paths, st) {
    const s = app.sim, r = $('readout'), adv = app.mode === 'enthusiast', html = [];
    const g = paths.find(p => p.ghost); const names = p => p.hops.filter(x => x.branch.key !== undefined).map(x => label(x.branch.key)).join(' → ');
    if (adv && st) html.push(st.driven[0] >= 0 ? `${st.driven.map(i => 'P' + s.w.nets[i].pin).join(', ')} LOW` : 'Direct pins');
    if (g) html.push(`<span class="g">${adv ? `P${s.w.nets[g.net].pin} reads ${g.volts.toFixed(2)} V through ${names(g).replace(/</g, '&lt;')}${g.unsure ? ' (over 0.9 V, not guaranteed)' : ''}` : 'Current is sneaking backwards'}</span>`);
    if (adv) paths.filter(p => !p.ghost).slice(0, 3).forEach(p => html.push(`<span class="r">P${s.w.nets[p.net].pin} ${p.volts.toFixed(2)} V</span>`));
    const t = html.join('   '); if (r.dataset.t !== t) { r.dataset.t = t; r.innerHTML = t; }
  }
  const ms = v => v === undefined || v === null || isNaN(v) ? '–' : (v / 1000).toFixed(1) + ' ms';
  function metrics() {
    const s = app.sim, p = s.latestFor(app.probe), m = [], add = (a, b) => m.push(`<span>${a} <b>${b}</b></span>`);
    if (p) { add('Bounce', ms(p.settled)); add('Debounce', ms(p.cooked - p.raw)); }
    if (app.mode === 'enthusiast') {
      add('Scan', s.error ? 'stopped' : Math.round(s.scanHz()).toLocaleString('en-US') + ' Hz'); const j = s.jitter(); add('USB wait', j ? `${ms(j.mean)} avg, ${ms(j.min)} to ${ms(j.max)}` : '–');
    }
    if (p) add('Press to computer', ms(p.host - p.t0)); const t = m.join(''); if ($('metrics').dataset.t !== t) { $('metrics').dataset.t = t; $('metrics').innerHTML = t; }
  }
  function usb() {
    const s = app.sim, r = s.reports[s.reports.length - 1], nk = s.core.nkro, n = s.reportCount + (nk ? 'n' : '6'); if (app.shownN === n) return;
    const good = r && r.nkro === nk, bytes = good ? r.bytes : Array(nk ? 2 + s.build.cfg.nkroBits : 8).fill(0), prev = app.prevBytes && app.prevBytes.length === bytes.length ? app.prevBytes : bytes, cap = good ? r.sent : nk ? s.build.cfg.epsN : s.build.cfg.eps6;
    app.shownN = n; app.prevBytes = bytes; const box = $('bytes'); box.className = 'mono' + (nk ? ' many' : ''); box.style.gridTemplateColumns = `repeat(${nk ? 16 : 8}, minmax(0, 1fr))`; box.textContent = '';
    bytes.forEach((b, i) => {
      const name = nk ? (i === 0 ? 'ID' : i === 1 ? 'Mods' : `${hex((i - 2) * 8)}-${hex((i - 2) * 8 + 7)}`) : ['Modifiers', 'Reserved', 'Key 1', 'Key 2', 'Key 3', 'Key 4', 'Key 5', 'Key 6'][i];
      const e = h('div', { className: 'byte' + (b ? ' set' : '') + (prev[i] !== b ? ' flash' : '') + (!nk && i > 1 && b === 1 ? ' err' : '') + (i >= cap ? ' cut' : ''), title: `${name}: 0b${b.toString(2).padStart(8, '0')}` }, h('b', { textContent: hex(b) }), h('small', { textContent: b.toString(2).padStart(8, '0') }), h('em', { textContent: name })); box.append(e);
    });
    setTimeout(() => box.querySelectorAll('.flash').forEach(e => e.classList.remove('flash')), 260);
    const mods = nk ? bytes[1] : bytes[0], out = keycodes.MODS.flatMap((m, i) => mods >> i & 1 ? [`${m} (modifier bit ${i})`] : []);
    if (nk) bytes.slice(2).forEach((b, i) => { for (let j = 0; j < 8; j++) if (b >> j & 1) out.push(`${keycodes.legend(i * 8 + j)} (0x${hex(i * 8 + j)}: byte ${i + 2}, bit ${j})`); }); else if (bytes[2] === 1) out.push('ErrorRollOver: too many keys, host ignores the key slots'); else bytes.slice(2).forEach(b => { if (b) out.push(`${keycodes.legend(b)} (0x${hex(b)})`); });
    let t = out.length ? (app.mode === 'enthusiast' ? 'Usage page 0x07: ' : '') + out.slice(0, 8).join(', ') + (out.length > 8 ? ` and ${out.length - 8} more` : '') : 'No keys down'; if (cap < bytes.length) t += `. The endpoint holds ${cap} bytes, so ${bytes.length - cap} of ${bytes.length} are lost`; $('human').textContent = t;
  }
  function log() {
    const ev = app.sim.events, end = ev[ev.length - 1]; if (app.logT === end) return; app.logT = end; const ol = $('log'), rows = [];
    for (let i = ev.length - 1; i >= 0 && rows.length < 60; i--) {
      const { t, kind, d } = ev[i]; let s = null, bad = false;
      if (kind === 'host') { if (d.phantom) { s = 'ErrorRollOver report'; bad = true; } else s = `${d.name} ${d.down ? 'down' : 'up'}${d.char ? `  types ${JSON.stringify(d.char)}` : ''}`; }
      else if (app.mode === 'enthusiast') { if (kind === 'layer') s = 'layer ' + d; if (kind === 'taphold') s = `${keycodes.describe(d.k)}: ${d.tap ? 'tap' : 'hold'}`; if (kind === 'tapdance') s = `tap dance: ${d.count} tap${d.count > 1 ? 's' : ''}`; if (kind === 'drop') { s = `no slot left for ${keycodes.legend(d)}`; bad = true; } if (kind === 'nobit') { s = `no NKRO bit for ${keycodes.legend(d)}`; bad = true; } if (kind === 'print') s = 'print: ' + d; }
      if (s) rows.push(h('li', { className: bad ? 'bad' : '' }, h('time', { textContent: (t / 1000).toFixed(1) + ' ms' }), s));
    }
    ol.replaceChildren(...rows);
  }
  function chain() {
    const s = app.sim, held = s.w.keys.filter(k => s.contactAt(k.id, s.t)).length, count = a => a.reduce((n, x) => n + x.toString(2).replace(/0/g, '').length, 0), gh = s.ghosts().length;
    const set = (id, t, live, bad) => { const e = $(id); if (e.textContent !== t) e.textContent = t; e.parentElement.classList.toggle('live', !!live); e.parentElement.classList.toggle('broken', !!bad); };
    const pl = n => n === 1 ? '1 key' : n + ' keys', r = count(s.raw), c = count(s.cooked), k = s.host.keys.size + count([s.host.mods]);
    set('s1', held ? pl(held) + ' down' : 'up', held); set('s2', gh ? `${pl(r)}, ${gh} fake` : `sees ${r}`, r, gh); set('s3', `passes ${c}`, c); set('s4', app.buildError ? 'error in code' : s.error ? 'crashed' : 'layer ' + s.core.highest(s.core.layerState), true, app.buildError || s.error); set('s5', s.host.phantom ? 'overflow' : pl(k), k, s.host.phantom);
    const t = s.host.text.replace(/\n/g, '⏎').replace(/\t/g, '⇥').slice(-60); if ($('typed').textContent !== t) $('typed').textContent = t;
  }
  let lastRun = performance.now();
  // Also runs when a key is hit, so two quick presses keep their real order and gap.
  function advance() {
    const s = app.sim, now = performance.now(), dt = Math.min(50, now - lastRun), stop = now + 24; lastRun = now; app.target += dt * 1000 * app.speed;
    while (s.t < app.target && performance.now() < stop) { s.step(); if (app.pending.length) app.pending = app.pending.filter(p => { if (s.t < p.t) return true; s.release(p.i); return false; }); }
    if (s.t < app.target) app.target = s.t;
  }
  function frame(now) {
    const s = app.sim; advance();
    if ((app.buildError || s.error) !== (app.statusErr || null)) status();
    if (s.core.layerState !== app.layerShown) capLegends(); if (s.core.nkro !== app.nk) { app.nk = s.core.nkro; seg('kro', app.nk ? 'n' : '6'); }
    s.w.keys.forEach(k => { const e = app.capEls[k.id], st = s.keyState(k.id), c = 'cap' + (st.held || st.closed ? ' down' : '') + (st.out ? ' out' : '') + (st.ghost ? ' ghosted' : '') + (st.missed ? ' missed' : ''); if (e.className !== c) e.className = c; });
    const st = pickStrobe(now); readout(app.schematic.show(st), st);
    if (app.mode === 'enthusiast' || app.panel === 'scope') { KW.drawScope($('wave'), s, app.probe, { win: app.mode === 'beginner' ? 25 : +$('win').value, trig: app.mode === 'beginner' ? 'press' : $('trig').value, compare: app.mode === 'enthusiast' && $('compare').checked, adv: app.mode === 'enthusiast' }); metrics(); const t = s.latestFor(app.probe) ? 'Key ' + label(app.probe) : ''; if ($('probe').textContent !== t) $('probe').textContent = t; }
    if (app.mode === 'enthusiast' || app.panel === 'usb') { usb(); log(); }
    chain(); $('heal').hidden = !Object.keys(s.faults.keys).length && !Object.keys(s.faults.nets).length || !!app.challenge; $('letgo').hidden = !s.down.size || !!app.capEls.find(e => e.dataset.finger);
    guide.frame(); requestAnimationFrame(frame);
  }
  function relayout() { requestAnimationFrame(() => { sizeCaps(); capLegends(); app.schematic.build(app.sim); }); }
  let rt = 0; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(relayout, 80); });

  app.schematic = new KW.Schematic($('schematic'), pick);
  const guide = app.guide = new KW.Guide(app);
  app.mode = store.get('kw-mode') === 'enthusiast' ? 'enthusiast' : 'beginner'; document.body.className = app.mode;
  openBoard('macropad', 'matrix'); openFile('matrix.c'); setMode(app.mode);
  if (app.mode === 'beginner' && store.get('kw-tour') !== 'done') guide.start();
  requestAnimationFrame(frame);
})(globalThis.KW);
