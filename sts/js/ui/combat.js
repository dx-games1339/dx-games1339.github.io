/* Combat screen: builds the simulation world from STS.state.battle, runs it from the animation frame through the clock,
   and draws it with the battlefield renderer. The view only reads the world and listens to its events; it never decides an outcome.
   Weapons aim, fire and launch projectiles; hits count: shields wear down, a hit past the shield lands on the hull or the
   reactor (8.10.8): a reactor hit starts a Reactor Bloom, a hull hit leaves the craft Damaged, Disabled or Destroyed. Until the real effects
   a craft's condition is shown plainly: hull and ring colour, and a label such as "p1-c1  S72  BLOOM 9" (shield integrity,
   condition). The world is created with { autonomy: true } and each craft has a thinking clock; what they decide comes from sim/mind. A craft in a jump is labelled "JUMP" (preparation seconds, then FLIGHT) and
   gets a violet ring. The projectiles, shields and hull hits are real three.js effects (js/view/effects.js), fed with every simulation event through
   bf.fx.event(ev); it also adds the destruction effects (blasts, wreckage, the Reactor Bloom ball with its blue reactor ray, holes and smoke, disintegration, lens distortion): ConditionChanged and CraftExploded go to the same bf.fx.event, and the old 2D cues are gone.
   Observer HUD (follow camera, craft inspector, combat log, end overlay).
   Settings (#/settings): the frame rate cap and the map grid are applied by the renderer; in debug mode the inspector has a Role
   dropdown for the chosen craft and lists its tasks and actions with Cancel buttons. A right click or long press on another ship opens its command table.
   The chosen craft's last decision is on the map; its points and candidates open popups, the Mind block ranks them, and a factor
   line explains itself (ui/explain.js). A countdown to the next decision and a history; a chosen past decision is shown in place of the
   latest until "Back to live". */
(function () {
  'use strict';
  const { h } = STS.ui;
  let bf = null, stop = null;                     // the live renderer and a cleanup function, both released in unmount
  let seedFor = null, seedValue = 0;              // one seed per battle, so Restart (and coming back to this screen) replays the same run

  /** Plain label of a craft: its id, the integrity of its shield, and its condition (the Reactor Bloom countdown in whole seconds). */
  const offlineLeft = (world, c) => c.condition !== 'destroyed' && STS.sim.isOffline(world, c) ? Math.ceil((c.offlineUntil - world.tick) * world.dt - 1e-9) : 0;
  function labelOf(world, c) {
    let t = c.id;
    if (c.shield) t += '  S' + Math.round(c.shield.integrity);
    if (c.condition === 'damaged') t += '  DAMAGED';
    else if (c.condition === 'disabled') t += '  DISABLED';
    else if (c.condition === 'bloom') t += '  BLOOM ' + Math.max(0, Math.ceil((c.bloom.consumeTick - world.tick) * world.dt - 1e-9)) + (c.harm ? '  ' + c.harm.toUpperCase() : '');          // seconds until the reactor consumes the craft
    else if (c.condition === 'destroyed') t += c.bloom && c.bloom.consumed && !c.bloom.exploded ? '  CONSUMED, BALL ' + Math.max(0, Math.ceil((c.bloom.explodesTick - world.tick) * world.dt - 1e-9)) : '  DESTROYED';
    if (c.jump) t += c.jump.phase === 'prep' ? '  JUMP ' + Math.max(0, Math.ceil((c.jump.flightTick - world.tick) * world.dt - 1e-9)) : '  JUMP >>';
    if (c.condition !== 'destroyed' && c.energyMax > 0) t += '  E' + Math.round(100 * c.energy / c.energyMax);
    if (offlineLeft(world, c)) t += '  OFFLINE ' + offlineLeft(world, c);
    return t;
  }
  /** A catalog hull is shown by its id, a ship from a loadout file by its name. */
  const hullName = c => c.hull === 'custom' ? c.hullDef.name : c.hull;
  const fmtTime = t => { const s = Math.floor(t); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };
  const scaleLabel = s => s + '×';

  STS.registerScreen('combat', {
    title: 'Combat',
    className: 'battle combat',
    mount(el) {
      const b = STS.state.battle;
      if (!b) { STS.navigate('/deploy'); return; }                 // nothing deployed yet
      if (seedFor !== b) { seedFor = b; seedValue = (Date.now() ^ Math.floor(performance.now() * 1000)) >>> 0; }
      const SIM = STS.sim, rules = STS.data.rules.sim, map = b.map || STS.data.maps.byId[b.mapId];
      let world = SIM.createWorld(b, seedValue, { autonomy: true });
      const clock = SIM.createClock();

      // Engine trail colours, drawn once per battle from its seed, apart from the simulation's own stream; Restart keeps them.
      const trailsFor = () => { const paint = STS.mapdef.rng((seedValue ^ 0x7a11) >>> 0); return new Map(world.crafts.map(c => {
        const M = STS.view.fxMath, palette = M.teamPalette(STS.data.teamColors[c.team % STS.data.teamColors.length]);
        return [c.id, palette[M.trailShade((c.mind && c.mind.role) || (c.config && c.config.role), paint())]];
      })); };
      let trailColours = trailsFor();

      // ---------- controls ----------
      const live = h('p', { class: 'sr-only', role: 'status', 'aria-live': 'polite' });
      const announce = msg => { live.textContent = ''; setTimeout(() => { live.textContent = msg; }, 30); };
      // Camera readout (top right of the header): where the camera is and where it looks; a press copies it as JSON.
      let camPose = null, camShown = '';
      const camText = h('span', null, '');
      const camBtn = h('button', { type: 'button', class: 'cam-read', title: 'Camera position and heading. Click to copy.', onclick: copyCamera }, camText);
      camBtn.hidden = true;
      function showCamera() {
        const p = bf.cameraPose(), n = (v, d) => { const s = v.toFixed(d); return Number(s) === 0 ? (0).toFixed(d) : s; };          // never "-0.0"
        const pose = { x: Number(n(p.x, 1)), y: Number(n(p.y, 1)), height: Number(n(p.height, 1)), yaw: Number(n(p.yaw, 1)), tilt: Number(n(p.tilt, 1)), roll: p.roll, fov: p.fov, view: bf.view };
        const text = 'X ' + n(p.x, 1) + ' Y ' + n(p.y, 1) + ' H ' + n(p.height, 1) + ' \u00b7 Yaw ' + n(p.yaw, 1) + '\u00b0 Tilt ' + n(p.tilt, 1) + '\u00b0 Roll ' + n(p.roll, 0) + '\u00b0 \u00b7 FOV ' + p.fov + '\u00b0';
        camPose = pose;
        if (text === camShown) return;                              // touch the page only when something moved
        camShown = text; camText.textContent = text; camBtn.hidden = false;
      }
      function copyCamera() {
        if (!camPose) return;
        const json = JSON.stringify(camPose);
        const byHand = () => { window.prompt('Camera position (copy this line):', json); };
        if (!navigator.clipboard) { byHand(); return; }
        navigator.clipboard.writeText(json).then(() => {
          camBtn.classList.add('copied'); setTimeout(() => camBtn.classList.remove('copied'), 900);
          announce('Camera position copied.');
        }, byHand);
      }
      const clockOut = h('span', { class: 'sim-clock', role: 'timer', 'aria-label': 'Simulated time' }, '00:00');
      const pauseBtn = h('button', { type: 'button', class: 'btn btn-sm', onclick: () => { clock.setPaused(!clock.paused); syncControls(); announce(clock.paused ? 'Paused.' : 'Running.'); } }, 'Pause');
      const scaleBtns = rules.timeScales.map(s => h('button', {
        type: 'button', class: 'btn btn-sm', 'aria-label': 'Time scale ' + s + ' times', 'aria-pressed': 'false',
        onclick: () => { clock.setScale(s); syncControls(); announce('Time scale ' + scaleLabel(s) + '.'); }
      }, scaleLabel(s)));
      const restartBtn = h('button', { type: 'button', class: 'btn btn-sm', onclick: () => restart() }, 'Restart');
      const seedInput = h('input', { type: 'number', min: '0', max: '4294967295', step: '1', inputmode: 'numeric', id: 'battle-seed', onchange: changeSeed });
      seedInput.value = seedValue;
      const seedBox = h('div', { class: 'bf-seed', title: 'Changing the seed restarts the battle' }, h('label', { for: 'battle-seed' }, 'Seed'), seedInput);
      const views = [['top', 'Whole map'], ['angled', 'Whole map, angled'], ['tactical', 'Tactical'], ['engage', 'Engagement'], ['free', 'Free flight']];
      const viewSel = h('select', { 'aria-label': 'Camera view', onchange: e => { if (bf) bf.setView(e.target.value); announce(views.find(v => v[0] === e.target.value)[1] + ' view.'); } },
        views.map(v => h('option', { value: v[0] }, v[1])));
      // "UI effects" panel: a row for each effect with a checkbox for each group of craft: All, Selected, Favourite. A tick takes effect at once.
      // the 2D overlays (ui/overlays.js), drawn after every 3D frame; overlays and evaluation are for this visit only
      const applied = { overlays: 'selected', evaluation: 'selected' };     // All would ring every craft with its evaluation radius
      let spaceHeld = false;                                   // Tactical info while Space is held; the saved setting is not touched
      const tacticalOn = () => spaceHeld ? 'all' : STS.settings.get('tacticalInfo');
      const sceneOptions = () => ({ tacticalInfo: tacticalOn(), dangerZones: STS.settings.get('dangerZones'), hardpoints: STS.settings.get('hardpoints') });
      // Tactical info has its own ray, which takes the place of the identification ray (their setting is kept)
      const idRaysNote = h('span', { class: 'hint', id: 'obs-idrays-note' }, 'Replaced by Tactical info.');
      const fxRows = {};
      const syncIdRays = () => { const all = STS.effectHas(STS.settings.get('tacticalInfo'), 'all'); fxRows.idRays.disable(all); idRaysNote.hidden = !all; };
      const fxRow = (key, id, label) => {
        const visit = key in applied;
        fxRows[key] = STS.ui.effectRow({ id, label, value: visit ? applied[key] : STS.settings.get(key), describedby: key === 'idRays' ? idRaysNote.id : null,
          onchange: v => {
            if (visit) applied[key] = v;
            else { STS.settings.set(key, v); if (bf) bf.setOptions(sceneOptions()); }
            if (key === 'tacticalInfo') syncIdRays();
          } });
        return fxRows[key].el;
      };
      const fxPanel = h('div', { class: 'ui-fx-panel', id: 'ui-fx-panel', role: 'group', 'aria-label': 'UI effects', hidden: true },
        h('span', { class: 'hint' }, 'Tick which craft show each effect. Mark a favourite with the star in the craft console.'),
        STS.ui.effectHead(),
        fxRow('halos', 'obs-halos', 'Ship outlines'), fxRow('idRays', 'obs-idrays', 'Identification rays'), idRaysNote, fxRow('tacticalInfo', 'obs-tactical', 'Tactical info'),
        fxRow('markers', 'obs-markers', 'Markers'), fxRow('targetArrows', 'obs-arrows', 'Targeting arrows'), fxRow('shipRings', 'obs-rings', 'Ship circles'),
        fxRow('statusText', 'obs-status', 'Status text'), fxRow('dangerZones', 'obs-danger', 'Danger zones'), fxRow('hardpoints', 'obs-hardpoints', 'Hardpoints'),
        fxRow('overlays', 'obs-overlays', 'Overlays'), fxRow('evaluation', 'obs-evaluation', 'Evaluation'),
        h('button', { type: 'button', class: 'btn', onclick: () => { showFxPanel(false); fxBtn.focus(); } }, 'Close'));
      const fxBtn = h('button', { type: 'button', class: 'btn', 'aria-controls': 'ui-fx-panel', 'aria-expanded': 'false', onclick: () => showFxPanel(fxPanel.hidden) }, 'UI effects');
      function showFxPanel(open) {
        if (open) {
          for (const key in fxRows) fxRows[key].set(key in applied ? applied[key] : STS.settings.get(key));
          syncIdRays();
        }
        fxPanel.hidden = !open; fxBtn.setAttribute('aria-expanded', String(open));
      }
      let overlays = null, explain = null;                  // explain: popups, ranked lists and "why" (ui/explain.js)
      function syncControls() {
        pauseBtn.textContent = clock.paused ? 'Resume' : 'Pause';
        scaleBtns.forEach((btn, i) => btn.setAttribute('aria-pressed', rules.timeScales[i] === clock.scale ? 'true' : 'false'));
      }

      const stage = h('div', { class: 'bf' });

      // debug mode: the command table of the chosen craft on a right-clicked (long-pressed) place. `on` says which:
      // another ship's id (orders against it), the craft's own id (its power), or a map point { x, y } (move, jump, marker)
      const menuModel = (by, on) => typeof on !== 'string' ? STS.sim.spaceMenu(world, by, on, debug)
        : on === by ? STS.sim.selfMenu(world, by, debug) : STS.sim.targetMenu(world, by, on, debug);
      const menu = STS.ui.createTargetMenu(stage, {
        model: menuModel,
        choose(by, on, slot, type, value) {
          const r = typeof on !== 'string' ? STS.sim.chooseSpace(world, by, on, type, value, debug, slot)
            : on === by ? STS.sim.chooseSelf(world, by, slot, type, debug, value) : STS.sim.chooseTarget(world, by, on, slot, type, value, debug);
          if (r.ok) { lastInfo = 0; inspect(); announce(by + ': order given' + (typeof on === 'string' && on !== by ? ' against ' + on : '') + '.'); }
          return r;
        },
        closed: () => {
          const back = menuFrom && menuFrom.isConnected && menuFrom.offsetParent ? menuFrom : bf && bf.canvas;
          if (back) back.focus({ preventScroll: true });
        }
      });
      let menuFrom = null;                                        // the button the table was opened from, if not the map
      /** Debug: the power table of a craft aboard, which cannot be clicked on the map; opened beside its button. */
      function openPower(button) {
        const b = button.getBoundingClientRect(), s = stage.getBoundingClientRect();
        explain.release(); menuFrom = button;
        menu.open(picked, picked, { x: b.left - s.left, y: b.top - s.top });
      }

      // ---------- observer HUD ----------
      let picked = '', followOn = false, endAt = null, ended = false, lastInfo = 0;
      const nameOf = team => { const p = b.players.find(x => x.team === team); return p ? p.name : 'Team ' + team; };
      const craftSel = h('select', { 'aria-label': 'Inspect craft', onchange: e => pick(e.target.value) },
        h('option', { value: '' }, 'Choose a craft'), world.crafts.map(c => h('option', { value: c.id }, c.id + ' ' + hullName(c) + ', ' + nameOf(c.team))));
      const followBtn = h('button', { type: 'button', class: 'btn btn-sm', 'aria-pressed': 'false', onclick: () => setFollow(!followOn) }, 'Follow');
      const info = h('div', { class: 'obs-info' }, 'Click a craft or choose one.');
      // debug mode: the Role dropdown of the chosen craft; what it shows comes from STS.mind.roleMenu
      const debug = STS.settings.get('debug');
      const roleSel = h('select', { id: 'obs-role', onchange: e => orderRole(e.target.value) });
      const roleNote = h('div', { class: 'hint', id: 'obs-role-note' });
      const roleBox = h('div', { class: 'obs-role' }, h('label', { for: 'obs-role' }, 'Role'), roleSel, roleNote);
      roleSel.setAttribute('aria-describedby', 'obs-role-note');
      roleBox.hidden = true;
      let roleShown = '';
      // debug mode: tasks and actions of the chosen craft. Their own container: `info` is rebuilt every time, and a button
      // must not be replaced while it is being pressed, so a row stays in the page as long as what it shows exists.
      const taskList = h('ul');
      const taskNone = h('div', { class: 'hint' }, 'None.');
      const taskBox = h('div', { class: 'obs-tasks', role: 'group', 'aria-label': 'Tasks and actions' }, h('div', null, 'Tasks and actions'), taskNone, taskList);
      taskBox.hidden = true;
      // the Mind block of a craft that thinks. The decision is rebuilt only for a new one (traceSeq); role, queues and markers when their text changes.
      const mindState = h('div'), mindCard = h('div'), mindGoals = h('div'), mindTasks = h('div'), mindObjects = h('div'), mindQueue = h('div'), mindMarkers = h('div'), fullList = h('ul', { class: 'obs-full' });
      const section = (title, ...body) => h('section', { class: 'sec' }, h('h3', null, title), ...body);
      const catKey = h('div', { class: 'catkey', 'aria-label': 'Colour key' }, Object.entries(STS.mind.data().categories).map(([id, name]) => h('span', { class: 'cat-' + id }, h('i'), name)));
      // the countdown, the last decisions, and a chosen past one (`past`), which the panels and the map then show
      const HISTORY = 10;
      // Small screens: one sheet (the inspector with the console's three views as tabs); held sideways it stands at the right side.
      const phone = window.matchMedia('(max-width: 700px), (max-height: 520px)');
      const sideways = window.matchMedia('(max-height: 520px) and (orientation: landscape) and (min-width: 560px)');
      let past = null;
      const nextText = h('div'), nextBar = h('progress', { max: '1', 'aria-hidden': 'true' });
      const nextBox = h('div', { class: 'obs-next' }, nextText, nextBar);
      const pastMarks = [0, 1].map(i => {                           // one in the Mind block, one on the map
        const text = h('span'), back = h('button', { type: 'button', class: 'btn btn-sm', onclick: () => backToLive() }, 'Back to live');
        const box = h('div', { class: 'obs-past' + (i ? ' obs-past-map' : '') }, text, back);
        box.hidden = true;
        return { box, text };
      });
      const histList = h('ul', { 'aria-label': 'Decisions and ended tasks, newest first' });
      const histBox = h('div', { class: 'obs-hist' }, histList, h('div', { class: 'ex-dim' }, 'Hover a decision to see why it won; click it to keep that open and load its trace.'));
      const histRows = new Map();                                   // stored trace or ended task -> its row, so a pressed button stays
      const decTitle = h('h3', null, 'Latest decision');
      const mindBox = h('details', { class: 'obs-mind' }, h('summary', null, 'Mind'), mindState, catKey,
        section('Thinking', nextBox),
        h('section', { class: 'sec' }, decTitle, pastMarks[0].box, mindCard, histBox),
        section('Goals', mindGoals),
        section('Task queue', mindQueue, debug ? taskBox : null),
        section('Tasks of the winning goal', mindTasks),
        section('Evaluated objects', mindObjects),
        section('Markers in reach', mindMarkers),
        section('History', fullList));
      mindBox.open = true;
      mindBox.hidden = true;
      const openRows = new Set();                                   // which factor lists are open, kept from one decision to the next
      let mindShown = null, stateShown = '', moreShown = '', fullShown = '';
      let othersOpen = false;                                       // the "not chosen" list, kept from one decision to the next
      const num2 = v => v.toFixed(2);
      const tone = v => v > 0 ? 'ex-pos' : v < 0 ? 'ex-neg' : '';
      const cat = id => id ? ' cat cat-' + id : '';
      const title = id => id ? STS.mind.categoryName(id) : null;
      const square = id => h('i', { class: 'catsq' + cat(id), title: title(id), 'aria-hidden': 'true' });
      const tag = (kind, text) => h('span', { class: 'tag ' + kind }, text);
      const dim = text => h('div', { class: 'ex-dim' }, text);
      const critList = (rows) => h('ul', { class: 'crit-list' }, rows.map(r => h('li', null, h('b', { class: tone(r.sign) || 'ex-dim' }, r.sign > 0 ? '+' : r.sign < 0 ? '\u2212' : '0'),
        h('span', null, r.label, r.note ? h('span', { class: 'ex-dim' }, ' (' + r.note + ')') : null), h('span', { class: 'ex-dim' }, r.now))));
      /** A goal: a header that expands on a click and, on hover or focus, shows what could change its score. */
      function goalCard(g, trace) {
        const M = STS.mind, key = 'g|' + g.id, open = openRows.has(key), def = M.data().goals[g.id] || {};
        const entry = trace.goals.find(x => x.id === g.id), category = M.goalCategory(g.id);
        const head = h('button', { type: 'button', class: 'goal-head', 'data-k': key, 'aria-expanded': String(open),
          onclick: () => { if (openRows.has(key)) openRows.delete(key); else openRows.add(key); mindShown = null; lastInfo = 0; inspect(); } },
        h('span', null, (open ? '\u25be ' : '\u25b8 ') + g.name), g.eligible ? tag('ok', 'eligible') : tag('', 'not eligible'), g.winner ? tag('win', '\u2605 winner') : h('span'),
        h('span', { class: tone(g.total) }, num2(g.total)));
        const pop = h('div', { class: 'crit', role: 'tooltip' }, h('div', null, g.name + ' \u00b7 what could change its score'), critList(M.criteria(def.factors, entry.lines)));
        const body = !open ? [] : [dim('Candidate actions'), h('ul', { class: 'goal-actions' }, (def.tasks || []).map(id => {
          const task = M.data().tasks[id] || {};
          return h('li', { class: cat(M.taskCategory(id)), tabindex: '0' }, h('span', { class: 'actname' }, task.name || id),
            h('div', { class: 'crit', role: 'tooltip' }, dim('Should I do this?'), critList(M.criteria(task.factors, (trace.tasks.find(t => t.id === id) || {}).lines)),
              task.action && task.action.pointFactors ? [dim('Which point?'), critList(M.criteria(task.action.pointFactors))] : null,
              task.action && task.action.candidateFactors ? [dim('Which target?'), critList(M.criteria(task.action.candidateFactors))] : null));
        })), dim('Goal score factors'), explain.factorList(g.lines, g.total, key, true, false),
        entry.clusters ? [dim('Evaluated ship clusters (' + entry.clusters.length + ')'), h('ul', { class: 'ex-lines' }, entry.clusters.slice().sort((a, b) => b.value - a.value).map(c =>
          h('li', null, h('div', { class: 'ex-line' }, h('span', null, 'Cluster around ' + c.id, h('span', { class: 'ex-dim' }, (c.id === c.chosenId ? ' [\u2605 chosen]' : ''))), h('span', { class: tone(c.value) }, num2(c.value))))))] : null];
        return h('div', { class: 'card goal' + cat(category) + (g.winner ? ' win' : ''), title: title(category) }, h('div', { class: 'goal-top' }, head, pop), body.flat(Infinity));
      }
      function taskCard(t, trace) {
        const category = STS.mind.taskCategory(t.id), best = STS.mind.bestItem(trace, t.key.split('|')[1] ? t.key.replace('|', ':') : t.id);
        const list = explain.factorList(t.lines, t.score, t.key, false);
        if (best) list.insertBefore(h('li', { class: 'ex-bestline' }, h('div', { class: 'ex-line ex-dim' }, h('span', null, best.text), h('span', null, num2(best.value)))), list.lastChild);
        return h('div', { class: 'card' + cat(category), title: title(category) },
          h('h4', null, t.name, tag(t.status === 'placed' ? 'ok' : t.status === 'placeable' ? '' : 'bad', t.status), h('span', { class: 'push ' + tone(t.score) }, num2(t.score))),
          t.reason ? dim(t.reason) : null, list);
      }
      /** The chosen action in three short lines (goal, task and weapon, target); the tasks not chosen are folded away. */
      function decisionCard(c, trace) {
        const d = STS.mind.decisionLine(trace);
        const line = (label, ...value) => h('div', { class: 'dec-line' }, h('span', { class: 'ex-dim' }, label), h('span', null, ...value));
        const scoreOf = x => h('span', { class: 'ex-dim' }, ' ' + num2(x.score));
        let others = null;
        if (d.others.length) {
          others = h('details', { class: 'dec-others', ontoggle: e => { othersOpen = e.target.open; } }, h('summary', { 'data-k': 'others' }, 'not chosen (' + d.others.length + ')'),
            h('ul', null, d.others.map(x => h('li', null, x))));
          others.open = othersOpen;
        }
        return h('div', { class: 'obs-card' + cat(d.taskCategory), title: title(d.taskCategory) },
          line('Goal', square(d.goalCategory), d.goal ? [d.goal.name, scoreOf(d.goal)] : 'none is eligible'),
          line('Task', d.task ? [d.task.name, d.task.groupId ? ' \u00b7 ' + STS.mind.groupLabel(c, d.task.groupId) : '', scoreOf(d.task)] : 'nothing placed'),
          line(d.what.label, d.what.text || 'none'),
          h('div', { class: 'ex-dim' }, 'Tick ' + trace.tick + ', ' + trace.time.toFixed(1) + ' s, craft at ' + trace.pos.map(x => Math.round(x)).join(', ')),
          others);
      }
      function syncMind(c) {
        mindBox.hidden = !(c && c.mind);
        if (mindBox.hidden) return;
        const M = STS.mind, r = M.describeRole(c);
        const state = ['Role: ' + r.role + (r.pending ? ' (next: ' + r.pending + ')' : ''), 'Recharging: ' + (r.recharging ? 'yes' : 'no'), r.changed].filter(Boolean);
        if (state.join('|') !== stateShown) { stateShown = state.join('|'); mindState.replaceChildren(...state.map(x => h('div', null, x))); }
        syncNext(c);
        syncHistory(c);
        const trace = past || c.mind.traces[c.mind.traces.length - 1];
        if (!mindShown || mindShown.id !== c.id || mindShown.trace !== trace || mindShown.past !== !!past) {
          mindShown = { id: c.id, trace, past: !!past };
          const v = M.describeTrace(trace);
          const active = document.activeElement;
          const focus = mindBox.contains(active) && active.dataset.k;
          decTitle.textContent = past ? 'Decision (historical)' : 'Latest decision';
          mindCard.replaceChildren(trace ? decisionCard(c, trace) : dim('No decision yet.'));
          mindGoals.replaceChildren(...v.goals.map(g => goalCard(g, trace)), dim('Click a goal to show its contribution lines.'));
          mindTasks.replaceChildren(...(v.tasks.length ? v.tasks.map(t => taskCard(t, trace)) : [dim('No task was evaluated.')]));
          explain.lists(mindObjects, trace, { historical: !!past });
          if (focus) {
            const el = [...mindBox.querySelectorAll('[data-k]')].find(x => x.dataset.k === focus);
            if (el) el.focus({ preventScroll: true });
          }
        }
        const queues = M.queueCards(world, c), marks = M.markerRows(world, c);
        const more = JSON.stringify([queues, marks]);
        if (more === moreShown) return;
        moreShown = more;
        const row = (cls, ...cells) => h('tr', { class: cls }, cells.map(x => h('td', null, x)));
        mindQueue.replaceChildren(...queues.map(q => h('div', { class: 'card' + cat(q.category), title: title(q.category) },
          h('h4', null, q.label, h('span', { class: 'ex-dim' }, '(' + q.live.length + ' queued)')),
          h('table', { class: 'qtable' }, h('tbody', null, q.live.length ? q.live.map(t => row('', '#' + t.n, [h('b', null, t.action), t.cancel ? dim('cancel when: ' + t.cancel) : null], h('span', { class: 'q-state' }, t.state), t.left)) : row('ex-dim', 'empty'),
            q.ended.map(e => row('ex-dim', '', e.action, e.reason, e.time)))))));
        mindMarkers.replaceChildren(marks.length ? h('table', { class: 'qtable' }, h('tbody', null, marks.map(m => row('', [h('b', null, m.name), dim(m.meta)], m.where, m.left))))
          : dim('No team marker reaches into the radius.'));
      }
      function syncNext(c) {
        const next = STS.mind.nextThink(c, world);
        const last = c.mind.traces[c.mind.traces.length - 1], fresh = !next.reason && last && world.time - last.time < 1;
        const text = next.reason ? 'No next decision: ' + next.reason + '.' : fresh ? 'thinking (decision just made, tick ' + last.tick + ')' : 'waiting, next think in ' + next.seconds.toFixed(1) + ' s';
        if (nextText.textContent !== text) nextText.textContent = text;
        nextBar.hidden = !!next.reason;
        if (!next.reason) nextBar.value = next.fraction;
      }
      /** The last decisions, the task endings between them, and the chosen one even when it is older. */
      function syncHistory(c) {
        const all = STS.mind.historyRows(c, world), decisions = all.filter(r => r.kind === 'decision'), latest = c.mind.traces[c.mind.traces.length - 1];
        const wanted = new Map(decisions.filter((r, i) => i < HISTORY || (past && r.trace === past)).map(r => [r.trace, r]));
        for (const [key, row] of histRows) if (!wanted.has(key)) { row.li.remove(); histRows.delete(key); }
        let at = histList.firstChild;
        for (const [key, r] of wanted) {
          let row = histRows.get(key);
          if (!row) {
            const d = STS.mind.decisionLine(r.trace), badge = h('span', { class: 'tag' }, 'latest');
            const btn = h('button', { type: 'button', class: 'ex-line', onclick: () => choosePast(r.trace, btn) },
              square(d.goalCategory), h('span', { class: 'ex-dim' }, r.time.toFixed(1) + ' s'), h('span', { class: 'row-text' }, d.text), badge);
            btn.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') explain.showDecision(btn, r.trace); });
            btn.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') explain.hideDecision(); });
            btn.addEventListener('focus', () => { if (btn.matches(':focus-visible')) explain.showDecision(btn, r.trace); });   // not after a tap
            btn.addEventListener('blur', () => explain.hideDecision());
            row = { li: h('li', { class: cat(d.taskCategory) }, btn), btn, badge };
            histRows.set(key, row);
          }
          row.badge.hidden = r.trace !== latest;
          row.btn.setAttribute('aria-pressed', String(past ? r.trace === past : r.trace === latest));
          if (row.li === at) at = at.nextSibling; else histList.insertBefore(row.li, at);
        }
        histBox.hidden = !decisions.length;
        // History: the last 20 decisions and 20 task endings, merged
        const shown = all.filter(r => r.kind !== 'decision' || decisions.indexOf(r) < 20).slice(0, 40);
        const stamp = c.id + shown.map(r => r.kind + r.tick + r.text).join() + (past ? past.tick : '');
        if (stamp === fullShown) return;
        fullShown = stamp;
        fullList.replaceChildren(...shown.map(r => {
          const time = h('span', { class: 'ex-dim' }, r.time.toFixed(1) + ' s');
          if (r.kind !== 'decision') return h('li', null, h('div', { class: 'ex-line ex-dim' }, time, h('span', { class: 'row-text', title: r.text }, r.text)));
          const d = STS.mind.decisionLine(r.trace);
          const btn = h('button', { type: 'button', class: 'ex-line', onclick: () => choosePast(r.trace, btn) }, time, h('span', { class: 'row-text' }, d.text));
          btn.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') explain.showDecision(btn, r.trace); });
          btn.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') explain.hideDecision(); });
          return h('li', { class: cat(d.taskCategory) + (r.trace === past ? ' cur' : '') }, btn);
        }));
      }
      /** Show a stored decision; the latest one is the live view. Looking only: nothing of the world is written. */
      function showPast(trace) {
        past = trace;
        explain.release(); explain.hideDecision(true);              // an open popup belongs to what was shown before
        for (const m of pastMarks) { m.box.hidden = !past; m.text.textContent = past ? 'HISTORICAL decision, tick ' + past.tick : ''; }
        lastInfo = 0;
      }
      /** A click freezes the popup of a decision and loads it; a second click on the same one releases it. */
      function choosePast(trace, btn) {
        const again = explain.pinnedDecision() === trace;
        const c = world.byId.get(picked), latest = c.mind.traces[c.mind.traces.length - 1];
        showPast(trace === latest ? null : STS.mind.heldTrace(c, trace));
        inspect();
        if (again) explain.hideDecision(true);
        else if (!phone.matches) explain.showDecision(btn, trace, true);     // on a phone the popup would cover the panel
        announce(past ? 'Historical decision of ' + picked + ', tick ' + past.tick + '.' : 'Live view.');
      }
      function backToLive() {
        showPast(null); inspect(); announce('Live view.');
        const first = histList.querySelector('button');             // the pressed button is gone
        ((tab === 'decision' && mindBox.open && hud.open && first) || bf.canvas).focus({ preventScroll: true });
      }
      /** A chosen decision the craft no longer stores is released. */
      function checkPast() {
        if (past && !STS.mind.heldTrace(world.byId.get(picked), past)) { showPast(null); announce('The chosen decision is no longer stored. Live view.'); }
      }
      const taskRows = new Map();                                   // craft id + row key -> its elements
      function syncTasks() {
        const c = world.byId.get(picked), rows = STS.sim.describeActions(world, c, debug);
        taskBox.hidden = !rows;
        const wanted = new Map((rows || []).map(r => [picked + ' ' + r.key + ' ' + r.cancel, r]));
        for (const [key, row] of taskRows) if (!wanted.has(key)) { row.li.remove(); taskRows.delete(key); }
        let at = taskList.firstChild;
        for (const [key, r] of wanted) {
          let row = taskRows.get(key);
          if (!row) {
            const head = h('div'), sub = h('div', { class: 'hint' }), text = h('div', null, head, sub);
            const btn = r.cancel ? h('button', { type: 'button', class: 'btn btn-sm', onclick: () => cancelRow(r.kind, r.uid) }, 'Cancel') : null;
            row = { li: h('li', { class: r.kind === 'action' && r.owner != null ? 'obs-owned' : null }, text, btn), head, sub, btn };
            taskRows.set(key, row);
          }
          const head = r.type + ' \u00b7 ' + r.assignee + (r.target ? ' \u2192 ' + r.target : ''), sub = [r.kind, r.state, r.progress].filter(Boolean).join(', ');
          if (row.head.textContent !== head) row.head.textContent = head;
          if (row.sub.textContent !== sub) row.sub.textContent = sub;
          if (row.btn) row.btn.setAttribute('aria-label', 'Cancel ' + r.kind + ': ' + head);
          if (row.li === at) at = at.nextSibling; else taskList.insertBefore(row.li, at);
        }
        taskNone.hidden = !!(rows && rows.length);
      }
      function cancelRow(kind, uid) {
        const r = STS.sim.cancelListed(world, picked, kind, uid);
        lastInfo = 0; inspect();
        announce(r.ok ? picked + ': ' + kind + ' cancelled.' : 'Not cancelled: ' + r.reason + '.');
        if (!taskBox.contains(document.activeElement)) (taskList.querySelector('button') || craftSel).focus();   // the pressed button is gone
      }
      /** The Cancel button of a manual order in the craft console. */
      function cancelOrder(uid) {
        const r = STS.sim.cancelListed(world, picked, 'action', uid);
        lastInfo = 0; inspect();
        announce(r.ok ? picked + ': order cancelled.' : 'Not cancelled: ' + r.reason + '.');
      }
      /** Debug: a hangar's list, from its popup. `other`: the entry whose place the craft takes; null removes it. */
      function editList(hangarId, craftId, other) {
        const bay = world.byId.get(picked).hangars.find(x => x.id === hangarId);
        const r = other === null ? STS.sim.hangarRemove(world, picked, hangarId, craftId)
          : STS.sim.hangarMove(world, picked, hangarId, craftId, bay.targets.indexOf(other));
        lastInfo = 0; inspect();
        announce(r.ok ? picked + ': ' + craftId + (other === null ? ' removed from the list.' : ' moved in the list.') : 'Not changed: ' + r.reason + '.');
      }
      function syncRole() {
        const menu = STS.mind.roleMenu(world, world.byId.get(picked), debug);
        roleBox.hidden = !menu;
        if (!menu) return;
        const key = JSON.stringify(menu);
        if (key === roleShown) return;                              // do not touch an open dropdown without a reason
        roleShown = key;
        roleSel.replaceChildren(...menu.options.map(o => h('option', { value: o.id }, o.name)));
        roleSel.value = menu.value;
        roleSel.disabled = menu.disabled;
        roleNote.replaceChildren(...[menu.note, ...menu.warnings.map(w => 'This craft ' + w + '.')].filter(Boolean).map(text => h('div', null, text)));
      }
      function orderRole(roleId) {
        const r = STS.mind.changeRole(world, picked, roleId);
        roleShown = ''; syncRole();                                 // also puts the old value back after a refusal
        announce(r.ok ? picked + ': role ' + STS.fleet.roleName(roleId) + ' chosen. ' + roleNote.textContent : 'Role not changed: ' + r.reason + '.');
      }
      const log = h('ol', { class: 'obs-log', tabindex: '0', 'aria-label': 'Combat log, newest first' });
      // a marker chosen by its label; the chosen craft stays chosen, so its markers stay on the map
      let markerId = '';
      const markerBox = h('div', { class: 'obs-info', role: 'group', 'aria-label': 'Chosen marker', tabindex: '-1' });
      markerBox.hidden = true;
      // The panel: what is chosen stays above two tabs, Decision (the craft) and Log (the whole battle). Each keeps its own scroll position.
      const PHONE_TABS = ['vitals', 'weapons', 'build'];            // on a small screen only: the console's views move into them
      const hints = PHONE_TABS.map(() => h('p', { class: 'dock-hint' }, 'Choose a craft.'));
      const TABS = [...PHONE_TABS.map((id, i) => [id, id[0].toUpperCase() + id.slice(1), [hints[i]]]),
        ['decision', 'Decision', [debug ? roleBox : null, info, mindBox]], ['log', 'Log', [log]]];
      let tab = 'decision';
      const tabs = TABS.map(([id, name, content]) => ({ id, top: 0,
        btn: h('button', { type: 'button', role: 'tab', class: 'obs-tab', id: 'obs-tab-' + id, 'aria-controls': 'obs-panel-' + id, onclick: () => showTab(id), onkeydown: tabKey }, name),
        panel: h('div', { class: 'obs-panel', role: 'tabpanel', id: 'obs-panel-' + id, 'aria-labelledby': 'obs-tab-' + id }, content) }));
      function markTabs() {
        for (const t of tabs) {
          t.btn.setAttribute('aria-selected', String(t.id === tab)); t.btn.tabIndex = t.id === tab ? 0 : -1;
          t.panel.hidden = t.id !== tab;
        }
      }
      function showTab(id) {
        if (id === tab) return;
        const from = tabs.find(t => t.id === tab), to = tabs.find(t => t.id === id);
        from.top = scroller(from).scrollTop;
        weaponView.clear(); STS.ui.tooltip.hide();                  // both belong to what was on the tab
        tab = id; markTabs();
        scroller(to).scrollTop = to.top;
      }
      function tabKey(e) {
        const shown = tabs.filter(t => !t.btn.hidden);
        const at = shown.findIndex(t => t.btn === e.currentTarget), last = shown.length - 1;
        const to = { ArrowRight: at === last ? 0 : at + 1, ArrowLeft: at === 0 ? last : at - 1, Home: 0, End: last }[e.key];
        if (to === undefined) return;
        e.preventDefault(); showTab(shown[to].id); shown[to].btn.focus();
      }
      markTabs();
      /** What scrolls: each tab of the sheet by itself, on a large screen the whole column. */
      const scroller = t => phone.matches ? t.panel : hud;
      const sumText = h('span', { class: 'obs-sum' }, 'Inspector and log');
      const hud = h('details', { class: 'obs', ontoggle: () => { if (!hud.open && phone.matches) { weaponView.clear(); STS.ui.tooltip.hide(); } } },
        h('summary', null, sumText), h('div', { class: 'obs-body' }, craftSel, followBtn, markerBox,
        h('div', { class: 'obs-tabs', role: 'tablist', 'aria-label': 'Panel' }, tabs.map(t => t.btn)), tabs.map(t => t.panel)));
      // The craft console over the bottom of the map: open only while a craft is chosen and Display is checked. It lies on the map, which keeps its size,
      // so the camera's zoom never changes with it.
      const dockTitle = h('h2', null, 'Craft console');
      const vitalsView = STS.ui.createCraftConsole();
      STS.favourites.clear();                                       // ids belong to one battle
      // the star of a small screen, where there is no console line: it heads the Vitals tab
      const phoneStar = STS.ui.createFavouriteStar({ text: 'Favourite' });
      const summaryView = STS.ui.createCraftSummary({ chosen: () => markerId,
        choose: id => { chooseMarker(id); lastInfo = 0; markerBox.focus(); } });
      const buildView = STS.ui.createComponentGrid({ teamName: nameOf, edit: debug ? editList : null, open: openCarried });
      const weaponView = STS.ui.createWeaponPanel({ debug, cancel: cancelOrder, teamName: nameOf, edit: debug ? editList : null, open: openCarried,
        highlight: pair => { if (overlays) overlays.highlight(pair); } });
      const dockBody = h('div', { class: 'dock-body', id: 'dock-body' }, vitalsView.el, weaponView.el, buildView.el);
      const aboardView = STS.ui.createAboardBar({ open: openCarried, power: openPower });
      STS.ui.linkParts(dockBody);                           // a weapon's tile and its row light up together
      const dockShow = h('input', { type: 'checkbox', checked: true, 'aria-controls': 'dock-body', onchange: () => { syncDock(); lastInfo = 0; inspect(); } });
      const dock = h('section', { class: 'dock', 'aria-label': 'Craft console' }, h('div', { class: 'dock-head' }, dockTitle, h('label', { class: 'chk' }, dockShow, 'Display')), summaryView.el, dockBody);
      function openDock(open) {
        dockBody.hidden = !open; dock.classList.toggle('collapsed', !open);
        if (!open) weaponView.clear();
      }
      function syncDock() {
        dockTitle.textContent = picked ? 'Craft console \u00b7 ' + picked : 'Craft console';
        openDock(dockShow.checked && !!picked);
        sumText.textContent = phone.matches && picked ? 'Craft ' + picked : 'Inspector and log';
        for (const hint of hints) hint.hidden = !!picked;
      }
      syncDock();
      // the fleet roster over the left side of the map; a row chooses its craft the same way the dropdown does
      const rosterView = STS.ui.createRoster({ crafts: world.crafts, teamName: nameOf, hullName,
        select: id => { pick(id); if (phone.matches) closeDrawer(); },
        point: id => { if (overlays) overlays.point(id && anchorOf(id)); } });      // a craft aboard is where its carrier is
      /** On a small screen the roster is a drawer over the map: choosing a craft or Escape shuts it. */
      function closeDrawer() { rosterView.el.open = false; rosterView.el.querySelector('summary').focus({ preventScroll: true }); }
      rosterView.el.addEventListener('keydown', e => { if (e.key === 'Escape' && phone.matches && rosterView.el.open) { e.preventDefault(); e.stopPropagation(); closeDrawer(); } });
      rosterView.update(world, picked);
      const main = h('div', { class: 'combat-main' });
      /** Pixels of the map's bottom and right side that the console or the sheet lies over. */
      const coveredBottom = () => !phone.matches ? dock.offsetHeight : sideways.matches ? 0 : hud.offsetHeight;
      const coveredRight = () => phone.matches && sideways.matches ? hud.offsetWidth : 0;
      const measure = () => main.style.setProperty('--dock-h', coveredBottom() + 'px');
      if (typeof ResizeObserver !== 'undefined') { const sizes = new ResizeObserver(measure); sizes.observe(dock); sizes.observe(hud); }
      const over = h('div', { class: 'obs-end', role: 'dialog', 'aria-labelledby': 'obs-end-title' });
      over.hidden = true;
      function setFollow(on) {
        followOn = !!(on && picked && bf);
        followBtn.setAttribute('aria-pressed', String(followOn));
        if (bf) { bf.follow(followOn ? anchorOf(picked) : null); viewSel.value = bf.view; }
      }
      function chooseMarker(id) {
        markerId = id; if (overlays) overlays.chooseMarker(id);
        if (id) hud.open = true;
        showMarker();
      }
      function showMarker() {
        const m = markerId && world.markers.find(x => x.id === markerId && world.tick < x.deadlineTick);
        if (markerId && !m) { markerId = ''; if (overlays) overlays.chooseMarker(''); }
        markerBox.hidden = !m;
        if (!m) return;
        const rows = ['Marker ' + m.id + ' \u00b7 ' + STS.mind.markerName(m) + ' \u00b7 ' + nameOf(m.side),
          'Placed by ' + m.craftId + ' at ' + fmtTime(m.placedTick * world.dt) + ', ' + Math.ceil((m.deadlineTick - world.tick) * world.dt) + ' s left'];
        if (m.onCraft) rows.push('Assignees: ' + m.assignees.join(', '));    // no position, no area
        else {
          const inside = world.alive().filter(c => c.team === m.side && Math.hypot(c.x - m.pos[0], c.y - m.pos[1]) <= m.range).map(c => c.id);
          rows.push('Position ' + Math.round(m.pos[0]) + ', ' + Math.round(m.pos[1]) + ' \u00b7 range ' + Math.round(m.range) + ' u \u00b7 value ' + m.value,
            'Assignees: ' + (m.assignees.join(', ') || 'none'), 'Own craft inside: ' + (inside.join(', ') || 'none'));
          if (m.targetId != null) rows.push('Target: ' + m.targetId);
        }
        markerBox.replaceChildren(...rows.map(r => h('div', null, r)));
      }
      // ---------- craft aboard ----------
      // A craft in a hangar is not on the map: the map marks and follows the carrier around it, the console shows the craft itself.
      let marked = '', marking = false;
      const anchorOf = id => { const c = world.byId.get(id); return c && c.aboard ? STS.sim.combatView.carriers(world, c)[0] : id || ''; };
      function mark(id) { marked = id; marking = true; bf.select(id || null); marking = false; }
      /** The player chose a craft, on the map or aboard. */
      function pick(id) { if (bf) mark(anchorOf(id)); choose(id); }
      /** From a hangar's cargo or the path bar: what was pressed is gone afterwards, so focus goes one level up. */
      function openCarried(id, byKey) {
        pick(id);
        const next = aboardView.up() || (byKey ? craftSel : bf && bf.canvas);
        if (next) next.focus({ preventScroll: true });
        announce('Console of ' + id + (world.byId.get(id).aboard ? ', aboard ' + world.byId.get(id).aboard.carrierId : '') + '.');
      }
      function syncAboard(c) {
        aboardView.update(world, c, debug && !!c && !!c.aboard && !!STS.sim.selfMenu(world, c.id, debug));
        for (const option of craftSel.options) {
          const t = option.value && world.byId.get(option.value);
          if (!t) continue;
          const label = t.id + ' ' + hullName(t) + ', ' + nameOf(t.team) + (t.aboard && !t.removed ? ', aboard ' + t.aboard.carrierId : '');
          if (option.textContent !== label) option.textContent = label;
        }
        if (bf && picked && anchorOf(picked) !== marked) { mark(anchorOf(picked)); if (followOn) setFollow(true); }    // taken in or released meanwhile
      }
      function choose(id) {
        chooseMarker('');
        if ((id || '') !== picked) showPast(null);
        picked = id || ''; craftSel.value = picked;
        syncDock();
        if (followOn) setFollow(true);
        lastInfo = 0; inspect();
      }
      function inspect() {
        const t = performance.now(); if (t - lastInfo < 200) return; lastInfo = t;
        if (followOn && bf.stats().following !== marked) { followOn = false; followBtn.setAttribute('aria-pressed', 'false'); }
        const c = world.byId.get(picked);
        syncAboard(c);
        syncRole();
        syncTasks();
        menu.update();
        showMarker();
        syncMind(c);
        rosterView.update(world, picked);
        summaryView.update(world, c);
        phoneStar.update(c);
        vitalsView.update(world, c);
        weaponView.update(world, c, clock.alpha());
        buildView.update(world, c);
        if (!c) { info.textContent = 'Click a craft or choose one.'; return; }
        const on = Object.keys(c.systems).filter(k => c.systems[k] && (k !== 'shield' || c.shield));
        const rows = [c.id + ' \u00b7 ' + hullName(c) + ' \u00b7 ' + nameOf(c.team), 'Systems on: ' + (on.join(', ') || 'none')];
        info.replaceChildren(...rows.map(r => h('div', null, r)));
      }
      function logEvent(ev) {
        const line = SIM.logLine(ev); if (!line) return;
        log.prepend(h('li', null, fmtTime(ev.time) + ' ' + line));
        while (log.childElementCount > 100) log.lastChild.remove();
      }
      function checkEnd() {
        if (ended) return;
        const r = SIM.outcome(world);
        if (!r) { endAt = null; return; }
        if (endAt === null) endAt = world.time + 3;                 // let the last effects play
        if (world.time < endAt || bf.fx.waiting()) return;
        ended = true;
        menu.close(); explain.release();
        const title = r.winner === null ? 'Draw' : nameOf(r.winner) + ' wins';
        const why = r.reason === 'stalemate' ? 'No surviving craft can fire.' : r.winner === null ? 'No craft survived.' : 'No enemy craft survived.';
        const watch = h('button', { type: 'button', class: 'btn', onclick: () => { over.hidden = true; pauseBtn.focus(); } }, 'Keep watching');
        over.replaceChildren(h('h2', { id: 'obs-end-title' }, title), h('p', null, why + ' Battle time ' + fmtTime(endAt - 3) + '.'),
          h('ul', null, b.players.map(p => h('li', null, p.name + ': ' + SIM.survivors(world).filter(c => c.team === p.team).length + ' of ' + world.crafts.concat(world.aboard).filter(c => c.team === p.team).length + ' craft left'))),
          h('a', { class: 'btn btn-primary', href: '#/menu' }, 'Back to menu'), h('button', { type: 'button', class: 'btn', onclick: restart }, 'Restart'), watch);
        over.hidden = false; watch.focus(); announce(title + '. ' + why);
      }
      function resetHud() { menu.close(); weaponView.clear(); if (explain) { showPast(null); explain.reset(); } mindShown = null; stateShown = moreShown = fullShown = ''; openRows.clear(); othersOpen = false; ended = false; endAt = null; over.hidden = true; log.replaceChildren(); setFollow(false); lastInfo = 0; }
      main.append(stage, rosterView.el, dock);
      const body = h('div', { class: 'combat-body' }, main, hud);     // the dock lies over the map's bottom, the panel is a column beside them
      /** Puts the console's views where this screen size has them. Runs at the start and when the screen is turned or resized across a limit. */
      function layout() {
        const small = phone.matches, views = [vitalsView.el, weaponView.el, buildView.el];
        weaponView.clear(); STS.ui.tooltip.hide();
        el.classList.toggle('is-phone', small);
        el.classList.toggle('is-side', small && sideways.matches);
        if (small) views.forEach((view, i) => tabs[i].panel.append(view)); else dockBody.append(...views);
        if (small) tabs[0].panel.prepend(phoneStar.el); else phoneStar.el.remove();
        if (small) followBtn.after(aboardView.el); else dock.insertBefore(aboardView.el, dockBody);
        dock.hidden = small;
        for (const t of tabs) if (PHONE_TABS.includes(t.id)) t.btn.hidden = !small;
        tab = small ? 'vitals' : PHONE_TABS.includes(tab) ? 'decision' : tab; markTabs();
        hud.open = !small;                                            // on a small screen it opens when asked for
        rosterView.el.open = false;                                   // the fleet list starts folded on every screen
        syncDock(); measure();
      }
      const onScreen = () => { layout(); lastInfo = 0; inspect(); };
      phone.addEventListener('change', onScreen); sideways.addEventListener('change', onScreen);
      const unwatch = () => { phone.removeEventListener('change', onScreen); sideways.removeEventListener('change', onScreen); };
      el.append(
        h('div', { class: 'bf-bar' },
          h('h1', null, 'Combat'),
          clockOut,
          h('div', { class: 'sim-controls' },
            pauseBtn,
            h('div', { class: 'sim-scales', role: 'group', 'aria-label': 'Time scale' }, scaleBtns),
            restartBtn, viewSel,
            h('div', { class: 'ui-fx' }, fxBtn, fxPanel)),
          b.demo ? null : h('a', { class: 'btn btn-link', href: b.back ? b.back.href : '#/deploy' }, b.back ? b.back.label : 'Back to deployment'),
          h('a', { class: 'btn btn-link', href: '#/menu' }, 'Back to menu'),
          camBtn, seedBox),
        body, live);
      stage.append(pastMarks[1].box, over);
      layout();
      syncControls();
      explain = STS.ui.createExplain(stage, () => {
        const c = world.byId.get(picked), trace = past || (c && c.mind ? c.mind.traces[c.mind.traces.length - 1] || null : null);
        return { world, craftId: picked, trace, historical: !!past, on: !!(trace && STS.effectShown(applied.evaluation, picked, anchorOf(picked)) && !c.aboard && (past || c.condition !== 'destroyed')) };
      });
      stop = () => { unwatch(); STS.ui.tooltip.hide(); weaponView.dispose(); menu.close(); explain.dispose(); world = null; };

      if (!(STS.view.webglAvailable() && window.THREE)) {
        stage.append(h('p', { class: 'bf-error', role: 'alert' }, 'The battle cannot be drawn here (three.js or WebGL is missing).'));
        [pauseBtn, restartBtn, seedInput, ...scaleBtns].forEach(x => x.setAttribute('aria-disabled', 'true'));
        return 'Combat';
      }

      // ---------- drawing ----------
      const drawn = new Map();                      // id -> "x,y,heading" last sent to the renderer, so a paused world costs nothing
      let lastNow = null, shownSecond = -1;
      const labels = new Map();                  // id -> label last sent to the renderer (a label is redrawn only when its text changes)
      const specs = new Map();                   // models of ships from loadout files, built once
      // Randomized hull seed (Settings): a seed per craft, drawn from the battle's seed apart from the simulation's stream, so Restart keeps the hulls.
      const randomHulls = STS.settings.get('randomHullSeed');
      const hullSeedsFor = () => { const roll = STS.mapdef.rng((seedValue ^ 0x5eed) >>> 0); return new Map(world.crafts.map(c => [c.id, Math.floor(roll() * 4294967296)])); };
      let hullSeeds = hullSeedsFor();
      const specOf = c => {
        if (c.hull !== 'custom' && !randomHulls) return undefined;                     // the standard model of the hull
        if (!specs.has(c.id)) specs.set(c.id, c.hull === 'custom' ? STS.shipModel.fromBlocks(c.hullDef.model.blocks, c.hullDef.model.cls) : STS.shipModel.seededSpec(c.hull, hullSeeds.get(c.id)));
        return specs.get(c.id);
      };
      const shipData = c => { const label = labelOf(world, c); labels.set(c.id, label); return { id: c.id, hull: c.hull, spec: specOf(c), team: c.team, trailColor: trailColours.get(c.id), x: c.x, y: c.y, heading: c.heading, speed: c.speed, state: c.jump ? 'jump' : c.condition, engines: c.systems.engines, removed: c.removed, aboard: false, shield: STS.sim.combatView.shieldLook(world, c), dangerZone: c.hullDef.dangerZone, label }; };
      function sync(full) {
        const a = clock.alpha();
        for (const c of world.aboard) {                      // in a hangar: not on the map until it is released
          // consumed by its reactor, it is where its carrier was: the effects draw it there as the ball
          const ball = !!(c.bloom && c.bloom.consumed), key = ball ? 'ball' : 'aboard';
          if (drawn.get(c.id) === key) continue;
          drawn.set(c.id, key);
          const at = ball ? { x: c.x, y: c.y, heading: world.byId.get(SIM.combatView.carriers(world, c)[0]).heading, speed: 0, engines: false } : null;
          bf.updateShip(c.id, Object.assign({ removed: true, aboard: true, shield: null }, at));
        }
        for (const c of world.crafts) {
          const x = c.prevX + (c.x - c.prevX) * a, y = c.prevY + (c.y - c.prevY) * a, label = labelOf(world, c), key = x + ',' + y + ',' + c.heading + ',' + c.condition + ',' + c.harm + ',' + c.removed + ',' + (c.jump ? c.jump.phase : '') + ',' + (c.shield ? (c.systems.shield ? 1 : 0) + ':' + Math.round(c.shield.integrity * 4) : '') + ',' + label;
          const held = !full && bf.fx.holding(c.id);       // hit logically, but the shot has not been seen arriving
          if (!full && !held && drawn.get(c.id) === key) continue;
          drawn.set(c.id, held ? '' : key);
          if (held) { bf.updateShip(c.id, { x, y, heading: c.heading, speed: c.speed, removed: c.removed, aboard: false }); continue; }
          const patch = { x, y, heading: c.heading, speed: c.speed, state: c.jump ? 'jump' : c.condition, engines: c.systems.engines, removed: c.removed, aboard: false, shield: STS.sim.combatView.shieldLook(world, c) };
          if (labels.get(c.id) !== label) { labels.set(c.id, label); patch.label = label; }
          bf.updateShip(c.id, patch);
        }
      }
      const CONDITION_TEXT = { damaged: 'is damaged: engines and weapons are off, the shield still works', disabled: 'is disabled: all systems are off, the shield too', bloom: 'has a reactor bloom: it is consumed in ' + STS.data.rules.reactorBloom.active + ' seconds and the explosion follows ' + (STS.data.rules.reactorBloom.fuse - STS.data.rules.reactorBloom.active) + ' seconds later', destroyed: 'is destroyed' };
      function handleEvents() {
        const said = [];
        for (const ev of world.events.drain()) {
          logEvent(ev);
          bf.fx.event(ev);                                        // the effects play it when their clock reaches its time
          if (ev.type === 'ShotFired') lastPair = { shooter: ev.shooterId, target: ev.targetId };
          else if (ev.type === 'CraftExploded') {
            const bloom = ev.kind === 'bloom';
            if (bloom) bf.removeRocks(ev.x, ev.y, ev.smallRadius, ev.time);
            const what = [];
            if (ev.removed.length) what.push('removed: ' + ev.removed.join(', '));
            if (ev.damaged.length) what.push('damaged: ' + ev.damaged.join(', '));
            if (ev.affected.length) what.push('easier to see and slower to aim: ' + ev.affected.join(', '));
            if (bloom || what.length) said.push((bloom ? 'Reactor explosion at ' : 'Explosion at ') + ev.craftId + (what.length ? '; ' + what.join('; ') : '') + '.');
          }
          else if (ev.type === 'ConditionChanged') {
            // a removal and blast damage are told by the explosion message; a craft the reactor consumes is told here (the explosion of its ball comes later)
            if (ev.cause === 'consumed') said.push(ev.craftId + ' is consumed by its reactor and eliminated; its ball of light explodes in ' + (STS.data.rules.reactorBloom.fuse - STS.data.rules.reactorBloom.active) + ' seconds.');
            else if (!(ev.to === 'destroyed' && world.byId.get(ev.craftId).removed)) said.push(ev.craftId + ' ' + CONDITION_TEXT[ev.to] + '.');
          }
          else if (ev.type === 'JumpStarted') { said.push(ev.craftId + ' starts a jump: it stops and cannot aim or fire for ' + Math.round(ev.prepTime) + ' seconds, and every shot at it misses.'); }
          else if (ev.type === 'JumpEnded') { if (!ev.cancelled) { said.push(ev.craftId + ' has landed from its jump.'); } }
        }
        if (said.length) announce(said.slice(0, 4).join(' ') + (said.length > 4 ? ' And ' + (said.length - 4) + ' more events.' : ''));
      }
      function frame() {
        const now = performance.now(), dt = lastNow === null ? 0 : (now - lastNow) / 1000;
        lastNow = now;
        const n = clock.advance(dt);
        for (let i = 0; i < n; i++) SIM.step(world);
        handleEvents();
        checkPast();
        const sec = Math.floor(world.time);
        if (sec !== shownSecond) { shownSecond = sec; clockOut.textContent = fmtTime(world.time); }
        sync(false);
        inspect();
        weaponView.tick(world, world.byId.get(picked), clock.alpha());      // bars move every frame, not only when inspect() runs
        checkEnd();
      }
      /** A new seed starts the battle again: everything drawn from the seed (the run, trail colours, random hulls) follows it. */
      function changeSeed() {
        const v = Number(seedInput.value);
        if (seedInput.value.trim() === '' || !Number.isInteger(v) || v < 0 || v > 0xffffffff) { seedInput.value = seedValue; announce('The seed must be a whole number from 0 to 4294967295.'); return; }
        if (v === seedValue) return;
        seedValue = v;
        restart(true);
        announce('Restarted from the beginning with seed ' + v + '.');
      }
      function restart(reseeded) {
        world = SIM.createWorld(b, seedValue, { autonomy: true });       // same seed, same start
        if (reseeded === true) { trailColours = trailsFor(); hullSeeds = hullSeedsFor(); specs.clear(); }
        clock.reset(); drawn.clear(); labels.clear(); shownSecond = -1;
        lastPair = null;
        bf.restoreRocks(); bf.fx.reset();
        bf.setShips(world.crafts.map(shipData));
        world.events.drain();
        resetHud(); chooseMarker('');
        clockOut.textContent = fmtTime(0);
        announce('Restarted from the beginning with the same seed.');
      }

      let lastPair = null;                           // the latest shooter/target pair, framed by the engagement view
      const gfx = STS.ui.graphicsNotice(stage, 'The graphics were interrupted by the browser. The battle is paused and continues when they return; if it does not, reload the page.');
      bf = STS.view.createBattlefield(stage, {
        getPair: () => lastPair && !world.byId.get(lastPair.shooter).aboard && !world.byId.get(lastPair.target).aboard ? lastPair : null,
        onSelect: s => { if (marking) return; marked = s ? s.id : ''; choose(marked); },   // a click on empty space (or Escape) deselects
        onContext: at => {
          const on = at.id || at.ground;
          if (on && picked && !world.byId.get(picked).aboard) { explain.release(); menuFrom = null; menu.open(picked, on, at); }      // aboard: the Power button
        },
        onClick(at, touch) {
          if (explain.click(at, touch)) return true;
          const id = !bf.pick(at.x, at.y, touch ? 26 : 18, true) && overlays.markerAt(at.x, at.y, touch);    // a craft wins over a label, a label over a wreck
          chooseMarker(id || '');
          return !!id;
        },
        onFrame() { frame(); bf.setFxTime(world.time - world.dt * (1 - clock.alpha())); },
        onDrawn() { if (world) showCamera();
          if (explain && world) { overlays.pointMarker(summaryView.pointed()); overlays.draw(world, picked && !world.byId.get(picked).aboard ? picked : '', { selected: anchorOf(picked),
            overlays: applied.overlays, evaluation: applied.evaluation, markers: STS.settings.get('markers'), arrows: STS.settings.get('targetArrows'),
            arrowOpacity: STS.settings.get('targetArrows') === 'off' ? 0 : STS.settings.get('targetArrowOpacity'), status: STS.settings.get('statusText'),
            tactical: tacticalOn(), marks: explain.marks(), past });
          explain.update(); } },
        onContextLost: gfx.lost, onContextRestored() { gfx.restored(); announce('The graphics are back. The battle continues.'); },
        onQuality(q) { announce('Graphics quality lowered to ' + q.name.toLowerCase() + ' to keep the battle smooth.'); },
        onFatal(e) {
          stage.append(h('p', { class: 'bf-error', role: 'alert' }, 'The battle stopped because of an error (' + STS.guard.describe(e) + '). Go back to the menu or reload the page.'));
          [pauseBtn, restartBtn, seedInput, ...scaleBtns].forEach(x => x.setAttribute('aria-disabled', 'true'));
        }
      });
      overlays = STS.ui.createOverlays(stage, bf, { covered: coveredBottom, coveredRight,
        beside: () => ({ width: rosterView.el.offsetWidth, height: rosterView.el.offsetHeight }) });
      rosterView.tint(bf.teamColor);
      explain.attach(bf, overlays);
      bf.canvas.setAttribute('aria-label', 'Battlefield with the running battle');
      bf.setOptions(Object.assign({ showZones: STS.settings.get('mapGrid'), selectedLabelsOnly: true }, sceneOptions()));     // grid off: no field at all, craft on black
      bf.setMap(map);
      if (b.camera) bf.setCamera(b.camera);                       // the demo starts from its own view, not the whole-map fit
      viewSel.value = bf.view;
      bf.setShips(world.crafts.map(shipData));
      bf.warmUp();                                                // every shader is compiled now, not in the middle of the battle
      world.events.drain();
      const unhold = holdSpace(), release = keepControls();
      stop = () => { unwatch(); unhold(); release(); STS.ui.tooltip.hide(); weaponView.dispose(); menu.close(); explain.dispose(); overlays.dispose(); world = null; };

      /** The battle view keeps the controls: after a click on a control the focus goes back to it, and W A S D (with Q E) move the
          camera wherever the focus is, except while text is typed. Returns the function that removes the listeners. */
      function keepControls() {
        const CAMERA = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE']);
        const typing = el => !!el.matches && el.matches('textarea, [contenteditable="true"], input:not([type=button]):not([type=checkbox]):not([type=radio]):not([type=range])');
        const back = () => bf.canvas.focus({ preventScroll: true });
        let pointer = false;                                     // a list chosen with the keyboard keeps the focus
        const listeners = {
          pointerdown: () => { pointer = true; },
          keydown: e => {
            if (!CAMERA.has(e.code)) pointer = false;
            if (!CAMERA.has(e.code) || e.ctrlKey || e.metaKey || e.altKey || e.target === bf.canvas || typing(e.target)) return;
            e.preventDefault();                                  // a list must not jump to the letter
            bf.holdKey(e.code, true);
          },
          keyup: e => { if (CAMERA.has(e.code)) bf.holdKey(e.code, false); },
          blur: e => { if (e.target === window) CAMERA.forEach(code => bf.holdKey(code, false)); },
          // mouse and touch only (detail 0 is a key press: a keyboard user keeps the place). Explanations, menus and a pinned
          // tooltip need their focus: the tooltip closes when its trigger loses it.
          click: e => {
            const el = e.target.closest && e.target.closest('button, summary, label, input, [tabindex]');
            if (!e.detail || !el || el === bf.canvas || typing(el) || e.target.closest('select') || el.closest('.target-menu, .ex-ask, [role="dialog"]')) return;   // a list being opened keeps the focus until a choice is made (change, below)
            setTimeout(() => { if (bf && !STS.ui.tooltip.pinnedOn(el) && !typing(document.activeElement) && !document.activeElement.closest('.target-menu, [role="dialog"]')) back(); });
          },
          change: e => { if (pointer && e.target.matches('select')) back(); }
        };
        for (const [type, fn] of Object.entries(listeners)) window.addEventListener(type, fn, type !== 'click');
        return () => { for (const [type, fn] of Object.entries(listeners)) window.removeEventListener(type, fn, type !== 'click'); };
      }

      /** Keyboards only (not touch devices): Tactical info while Space is down. Space is left to a text field, and to a control
          reached with Tab, so that keyboard users can still press it. Returns the function that removes the listeners. */
      function holdSpace() {
        if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) return () => {};
        let tabbing = false;
        const set = on => { if (spaceHeld !== on) { spaceHeld = on; bf.setOptions({ tacticalInfo: tacticalOn() }); } };
        const typing = el => el.matches('textarea, [contenteditable="true"], input:not([type=checkbox]):not([type=radio]):not([type=range])');
        const listeners = {
          pointerdown: () => { tabbing = false; },
          keydown: e => {
            if (e.key === 'Tab') { tabbing = true; return; }
            if (e.code !== 'Space' || e.ctrlKey || e.metaKey || e.altKey) return;
            const el = e.target;
            if (el.matches && (typing(el) || (tabbing && el.matches('button, a, input, select, summary')))) return;
            e.preventDefault();                                  // no page scroll, no press of the last clicked button
            set(true);
          },
          keyup: e => { if (e.code === 'Space' && spaceHeld) { e.preventDefault(); set(false); } },
          blur: e => { if (e.target === window) set(false); }  // the release would not arrive
        };
        for (const [type, fn] of Object.entries(listeners)) window.addEventListener(type, fn, true);
        return () => { for (const [type, fn] of Object.entries(listeners)) window.removeEventListener(type, fn, true); };
      }
      return 'Combat';
    },
    unmount() { STS.favourites.clear(); if (stop) { stop(); stop = null; } if (bf) { bf.dispose(); bf = null; } }
  });
})();
