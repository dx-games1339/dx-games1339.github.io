/* Constructor > Projectiles: the shot in four views on the left, a panel of three tabs on the right. Each view has its own dropdown:
   a distance, the view over the target's shoulder, or a free camera flown as in the battle. Projectile tab: pick a projectile, then make
   a new one, duplicate, rename, delete or reset it, edit its fixed properties (generated from STS.projectileFormat.PROPERTIES) and the
   effects of its phases (constructorPhases.js). Changes are kept until the page is reloaded. Import reads a projectile file or a Scaling
   Arena export, and asks before it overwrites a changed one (A14). Above the tabs, from all of them: Fire, and Export JSON, which writes
   the new and changed projectiles to one file. Changing a setting never fires.
   Effect tab: a placeholder. Fire tab: auto-fire, pause, the outcome, the K scaling of the preview, and the stats the shot is fired with: custom ones (the default,
   kept until reload, for the preview only) or those of a weapon of the game.
   STS.ui.projectileTab(body) -> unmount */
(function () {
  'use strict';
  const { h } = STS.ui;
  const MIN_EVERY = 0.2, MAX_EVERY = 60, MAX_CHARGE = 60;
  const SPEEDS = [['1', 'Normal'], ['0.5', 'Half'], ['0.25', 'Quarter'], ['0.1', 'Tenth']];
  const CUSTOM = 'custom', customStats = {};                      // projectile id -> stats; until reload
  const chosen = { projectile: null, weapon: CUSTOM, outcome: 'through', shoulder: 800, auto: false, every: 2, speed: '1', shield: true, bloom: false, properties: false,
    k: { effects: { k: 0, max: 0 }, particles: { k: 0, max: 0 } },           // the Fire tab's K values for the preview; 0 = not set
    tab: 'projectile', columns: ['250', '800', '2000', 'shoulder'].map(view => ({ view, distance: 800 })) };   // survives leaving the tab, until reload
  const CUSTOM_TYPE = 'preview_custom';
  const TABS = [['projectile', 'Projectile'], ['effect', 'Effect'], ['fire', 'Fire']];
  const num = (key, label, unit, min, max, step) => ({ key, label, unit, min, max, step });
  const STAT_ROWS = [num('speedBase', 'Logical speed (decides when the shot hits, 0 = at once; what is seen flies at the projectile\u2019s own speed)', 'u/s', 0, 3000, 5),
    num('maxRange', 'Range (a free shot fades out after it)', 'u', 10, 6000, 10), num('chargeTime', 'Charge time', 's', 0, 60, 0.1)];
  const WEAPON_NOTE = 'Custom stats are for the preview only and are kept until the page is reloaded. A weapon of the game shows its own; changing one copies them to Custom stats.';

  const K_ROWS = [['effects', 'Effects', 'halos, cores, ribbons and flashes', 'max'], ['particles', 'Particles', 'particles and smoke', 'maxP']].flatMap(([group, name, what, limit]) => [
    { group, field: 'k', limit, ...num('k-' + group, 'K (' + name.toLowerCase() + ')', '', 0, 30, 0.1), note: 'The fixed effect scale of ' + what + ' at every camera distance; K_max then has no effect. 0 = it grows with the distance, or follows the projectile\u2019s K override.' },
    { group, field: 'max', limit, ...num('kmax-' + group, 'K_max (' + name.toLowerCase() + ')', '', 0, 30, 0.1), note: 'The largest effect scale of ' + what + ' as the camera moves away. 0 = the projectile\u2019s K max, or the game\u2019s limit.' }]);

  const K_NOTE = 'K is how much effects are enlarged so that they stay readable from far away. Values set here are for the preview only, apply to every projectile and are kept until the page is reloaded.';

  const readStats = () => customStats;
  const writeStats = (id, stats) => { if (stats) customStats[id] = stats; else delete customStats[id]; };
  const pick = w => Object.fromEntries(STAT_ROWS.map(r => [r.key, w[r.key]]));

  STS.ui.projectileTab = body => {
    const { tip, info, row } = STS.ui.projectileRows;
    let list = STS.projectiles.list();
    const weapons = Object.values(STS.data.weapons);
    if (!list.some(p => p.id === chosen.projectile)) chosen.projectile = list[0] && list[0].id;
    if (chosen.weapon !== CUSTOM && !STS.data.weapons[chosen.weapon]) chosen.weapon = CUSTOM;

    const status = h('p', { class: 'proj-status', role: 'status' });
    const select = (key, items, onPick) => {
      const el = h('select', { id: 'proj-' + key, onchange: () => { chosen[key] = el.value; if (onPick) onPick(); } },
        items.map(([value, text]) => h('option', { value }, text)));
      el.value = chosen[key];
      return el;
    };
    const line = (text, el) => h('div', { class: 'proj-row' }, h('label', { for: el.id }, text), el);
    const wide = el => { el.classList.add('proj-wide'); return el; };
    const weaponSelect = wide(select('weapon', weapons.map(w => [w.id, w.name]).concat([[CUSTOM, 'Custom stats']]), () => showStats()));
    // ---- the projectile itself: which one, and what can be done with it
    const P = STS.projectiles, FORMAT = STS.projectileFormat;
    const entry = () => list.find(p => p.id === chosen.projectile);
    const saved = h('p', { class: 'proj-status', role: 'status' });
    const problems = P.problems();
    const say = text => { saved.textContent = text; };
    const projectileSelect = h('select', { id: 'proj-projectile', onchange: () => { chosen.projectile = projectileSelect.value; say(''); showProjectile(); } });
    function showList() {
      list = P.list();
      if (!entry()) chosen.projectile = list[0] && list[0].id;
      projectileSelect.replaceChildren(...list.map(p => h('option', { value: p.id }, p.standard && p.stored ? p.name + ' (changed)' : p.name)));
      projectileSelect.value = chosen.projectile;
    }
    /** A save or removal: say how it went and bring the list and the Reset button up to date. */
    function report(r, text) {
      say(r.ok ? text : r.errors.join(' '));
      showList(); showActions();
      return r.ok;
    }
    const isBeam = () => P.get(chosen.projectile).coreType === 'beam';
    /** The stats the next shot is fired with. Custom ones start the same for every projectile, with a charge as long as its pre-launch. */
    function statsNow() {
      if (chosen.weapon !== CUSTOM) return STS.data.weapons[chosen.weapon];
      // miss rays as the game weapon drawn with this projectile casts them, else as any weapon that casts them
      const casts = Object.values(STS.data.weapons).filter(w => w.missRays), like = casts.find(w => w.look === chosen.projectile) || casts[0] || {};
      const beam = isBeam();
      return Object.assign({ speedBase: beam ? 0 : 500, maxRange: 1000, chargeTime: P.get(chosen.projectile).preLead, missRays: like.missRays, missSpread: like.missSpread }, readStats()[chosen.projectile], beam ? { speedBase: 0 } : null);
    }
    const statRows = STAT_ROWS.map(r => row(r, 'proj-w-' + r.key, () => statsNow()[r.key], value => {
      if (value === statsNow()[r.key]) return;
      const stats = Object.assign(pick(statsNow()), { [r.key]: value }), copied = chosen.weapon !== CUSTOM;
      writeStats(chosen.projectile, stats);
      weaponSelect.value = chosen.weapon = CUSTOM;
      if (copied) status.textContent = 'Copied to Custom stats. The weapon is not changed.';
      showStats();
    }));
    const showStats = () => statRows.forEach(c => c.show());
    /** What a K field shows: the value set here, else the one in force without it. */
    function kNow(r) {
      const set = chosen.k[r.group][r.field], p = P.get(chosen.projectile);
      if (set > 0) return set;
      if (r.field === 'k') return p.kOverride;
      const max = STS.data.view.kappa[r.limit];
      return p.kMax > 0 ? Math.min(p.kMax, max) : max;
    }
    const kRows = K_ROWS.map(r => Object.assign({ key: r.key }, row(r, 'proj-' + r.key, () => kNow(r), value => {
      if (value === kNow(r)) return;
      chosen.k[r.group][r.field] = value;
      if (stage) stage.setK(chosen.k);
      showK();
    })));
    const showK = () => kRows.forEach(c => c.show());
    function change(key, value) {
      const p = P.get(chosen.projectile);
      p[key] = value;
      const ok = keep(p);
      if (key === 'coreType') showType();
      return ok;
    }
    /** Keep a changed projectile. It is seen with the next Fire; nothing is fired here. */
    function keep(p) {
      const ok = report(P.save(p), 'Changed until the page is reloaded.');
      showK();
      return ok;
    }
    function add(name, sourceId) {
      const stats = sourceId && readStats()[sourceId], r = P.add(name, sourceId);
      if (r.ok) { chosen.projectile = r.id; if (stats) writeStats(r.id, stats); }
      report(r, 'Added as a new projectile, until the page is reloaded.');
      if (r.ok) showProjectile();
    }
    const button = (text, onclick, cls) => h('button', { type: 'button', class: 'btn btn-sm ' + (cls || ''), onclick }, text);
    const remove = button('Delete', () => {
      const p = entry(), users = weapons.filter(w => w.look === p.id).map(w => w.name);
      const warning = users.length ? ' ' + users.join(', ') + ' will be drawn as Small Cannon.' : '';
      if (!window.confirm('Delete ' + p.name + '? This cannot be undone.' + warning)) return;
      if (report(P.remove(p.id), p.name + ' was deleted.')) { writeStats(p.id, null); showProjectile(); projectileSelect.focus(); }
    }, 'btn-danger');
    const reset = button('Reset to standard', () => {
      if (reset.getAttribute('aria-disabled') === 'true') return;
      const p = entry();
      if (!window.confirm('Reset ' + p.name + ' to the standard one? Your changes to it are lost.')) return;
      if (report(P.remove(p.id), p.name + ' is the standard one again.')) showProjectile();
    });
    const actions = h('div', { class: 'proj-actions' },
      button('New', () => add('New projectile')), button('Duplicate', () => add(entry().name + ' copy', chosen.projectile)), remove, reset);
    const about = info('keeping and export', () => [h('p', null, note), nothing ? h('p', null, 'Nothing to export: only new and changed projectiles are exported.') : null].filter(Boolean));
    let note = '', nothing = false;
    // ---- the file: every new and changed projectile out, a file of projectiles in
    const exportButton = button('Export JSON', () => {
      const out = P.exportAll();
      if (!out.count) return say('Nothing to export: only new and changed projectiles are exported.');
      const url = URL.createObjectURL(new Blob([JSON.stringify(out.doc, null, 2) + '\n'], { type: 'application/json' }));
      const a = h('a', { href: url, download: 'projectiles.json' }); document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      say('Exported ' + count(out.count) + ' to projectiles.json.' + (out.skipped.length ? ' Not included, as they cannot be read: ' + out.skipped.join(', ') + '.' : ''));
    });
    const count = n => n + (n === 1 ? ' projectile' : ' projectiles');
    const some = (list, most) => list.slice(0, most).join(', ') + (list.length > most ? ' and ' + (list.length - most) + ' more' : '');
    function importText(text) {
      const plan = P.readImport(text);
      if (plan.error) return say(plan.error + ' Nothing was imported.');
      if (plan.replace.length && !window.confirm('Importing overwrites ' + count(plan.replace.length) + ' changed here: ' +
        some(plan.replace.map(p => p.name), 10) + '. Overwrite? Cancel imports nothing.')) return say('Import cancelled. Nothing was changed.');
      const r = P.applyImport(plan);
      if (!r.ok) return say(r.errors.join(' ') + ' Nothing was imported.');
      const incoming = plan.add.concat(plan.replace);
      const lines = [incoming.length ? 'Imported ' + count(incoming.length) + ': ' + some(incoming.map(p => p.name), 10) + '.' : 'Nothing was imported.'];
      if (plan.same.length) lines.push('Already the same here: ' + some(plan.same, 10) + '.');
      for (const b of plan.bad) lines.push('Not imported, ' + b.name + ': ' + some(b.errors, 2) + '.');
      showList();
      if (incoming.length) { chosen.projectile = incoming[0].id; projectileSelect.value = chosen.projectile; }
      showProjectile();
      say(lines.join('\n'));
    }
    const fileInput = h('input', { type: 'file', accept: 'application/json,.json', hidden: true, onchange: () => {
      const file = fileInput.files[0];
      fileInput.value = '';                                        // so that the same file can be chosen again
      if (file) file.text().then(importText, () => say('The file could not be read. Nothing was imported.'));
    } });
    const fileActions = h('div', { class: 'proj-actions' }, button('Import', () => fileInput.click()), fileInput);
    function showActions() {
      const p = entry(), changed = p.stored || p.skipped;
      remove.hidden = p.standard; reset.hidden = !p.standard;
      reset.setAttribute('aria-disabled', String(!changed));
      nothing = !P.exportAll().count;
      exportButton.setAttribute('aria-disabled', String(nothing));
      note = !p.standard ? 'Changes are kept until the page is reloaded.'
        : 'A standard projectile keeps its name and cannot be deleted. ' + (changed ? 'Your changes are kept until the page is reloaded.' : 'Nothing is changed, so there is nothing to reset.');
    }
    const nameInput = h('input', { type: 'text', id: 'proj-name', maxlength: '60', onchange: () => {
      const name = nameInput.value.trim();
      if (name) change('name', name);
      nameInput.value = entry().name;
    } });
    // ---- the fixed properties: one line per row of the format
    const controls = FORMAT.PROPERTIES.filter(r => r.key !== 'preLead').map(r => Object.assign({ key: r.key }, row(r, 'proj-p-' + r.key, () => P.get(chosen.projectile)[r.key], value => change(r.key, value))));
    const group = (title, has) => [h('h3', null, title), controls.filter(c => has(c.key)).map(c => c.el)];
    const isCore = key => key.startsWith('core') && key !== 'coreType';
    const isLaser = key => key.startsWith('laser');
    const isFlight = key => ['speed', 'speedMin', 'speedMax', 'kOverride', 'kMax'].includes(key);
    const isPass = key => key.startsWith('pass');
    const isOther = key => key !== 'coreType' && !isCore(key) && !isLaser(key) && !isFlight(key) && !isPass(key);
    const propertyRows = h('div', { class: 'proj-rows' });
    /** Only what does something for the chosen core type is listed. A beam has no flying core and no flight speed; its core colour stays. */
    function showType() {
      const beam = isBeam();
      propertyRows.replaceChildren(...[
        controls.find(c => c.key === 'coreType').el,
        beam ? group('Laser beam', key => key === 'core' || isLaser(key)) : group('Core', isCore),
        group(beam ? 'Scaling' : 'Scaling and speed limits', key => isFlight(key) && !(beam && key.startsWith('speed'))),
        group('Fly-past after a miss or pass-through', isPass), group('Other', isOther)].flat(Infinity));
      statRows[STAT_ROWS.findIndex(r => r.key === 'speedBase')].el.hidden = beam;
      showStats();
    }
    const properties = h('details', { class: 'proj-section', ontoggle: () => { chosen.properties = properties.open; } },
      h('summary', null, h('span', { class: 'proj-name' }, 'Properties')), propertyRows);
    properties.open = chosen.properties;
    const phases = STS.ui.phaseEditor({ get: () => P.get(chosen.projectile), save: keep });
    /** Everything that belongs to the chosen projectile, after another one is picked or it is reset. */
    function showProjectile() {
      const p = entry();
      nameInput.value = p.name; nameInput.disabled = p.standard;
      controls.forEach(c => c.show());
      phases.show(true);
      showType();
      showK();
      showActions();
    }
    let stage = null;
    const views = () => STS.view.projectileViews(chosen.columns, chosen.shoulder);
    const shoulderSelect = wide(select('shoulder', STS.view.projectileDistances.map(d => [String(d), d + ' u']), () => {
      chosen.shoulder = Number(chosen.shoulder);
      if (stage) stage.setShoulder(chosen.shoulder);
      titles();
    }));
    const CHOICES = STS.view.projectileDistances.map(d => [String(d), d + ' u']).concat([['shoulder', 'Over the target\u2019s shoulder'], ['free', 'Free']]);
    const FLY_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'ShiftLeft', 'ShiftRight', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);
    const C = STS.data.view.camera;
    const choosers = [], distances = [];
    const columns = chosen.columns.map((column, i) => {
      const fingers = new Map();                                   // pointer id -> where it was
      const free = () => column.view === 'free';
      const zoom = (mul, dolly) => { if (stage) stage.zoom(i, mul, dolly); };
      const spread = () => { const [a, b] = [...fingers.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
      const end = e => { fingers.delete(e.pointerId); };
      const el = h('div', { class: 'proj-view', tabindex: '0', role: 'group',
        onpointerdown: e => {
          if (e.button > 2 || (!free() && e.button !== 0) || e.target.closest('button, select')) return;
          fingers.set(e.pointerId, { x: e.clientX, y: e.clientY }); el.setPointerCapture(e.pointerId); el.focus({ preventScroll: true });
        },
        onpointermove: e => {
          const from = fingers.get(e.pointerId);
          if (!from || !stage) return;
          const before = fingers.size === 2 && free() ? spread() : 0, dx = e.clientX - from.x, dy = e.clientY - from.y;
          from.x = e.clientX; from.y = e.clientY;
          if (before) { const after = spread(); if (after > 0) zoom(before / after); }
          else if (free()) stage.look(i, dx, dy);
          else stage.rotate(i, -dx * 0.008, dy * 0.006);
        },
        onpointerup: end, onpointercancel: end,
        oncontextmenu: e => { if (free()) e.preventDefault(); },
        onkeydown: e => {
          if (e.target !== el || !stage || e.ctrlKey || e.metaKey || e.altKey) return;
          if (free()) {
            if (FLY_KEYS.has(e.code)) { e.preventDefault(); stage.hold(i, e.code, true); }
            else if (e.key === '+' || e.key === '=') zoom(1 / C.keyZoom);
            else if (e.key === '-' || e.key === '_') zoom(C.keyZoom);
            return;
          }
          const step = { ArrowLeft: [-0.1, 0], ArrowRight: [0.1, 0], ArrowUp: [0, 0.1], ArrowDown: [0, -0.1] }[e.key];
          if (step) { e.preventDefault(); stage.rotate(i, ...step); }
        },
        onkeyup: e => { if (stage) stage.hold(i, e.code, false); },
        onfocusout: () => { if (stage) stage.release(i); }
      });
      el.addEventListener('wheel', e => {
        if (!free()) return;
        e.preventDefault();
        const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
        zoom(Math.exp(e.deltaY * unit * C.wheelSensitivity), -e.deltaY * unit * 0.2);
      }, { passive: false });
      const chooser = h('select', { id: 'proj-view-' + i, 'aria-label': 'View ' + (i + 1), onchange: () => {
        const now = views()[i];                                    // a free camera starts from what the column shows now
        column.view = chooser.value; column.distance = now.distance;
        if (stage) stage.setColumn(i, column);
        titles();
      } }, CHOICES.map(([value, text]) => h('option', { value }, text)));
      chooser.value = column.view;
      const distance = h('span');
      choosers.push(chooser); distances.push(distance);
      el.append(h('div', { class: 'proj-pick' }, chooser, distance), h('button', { type: 'button', class: 'btn btn-sm proj-reset', onclick: () => { if (stage) stage.reset(i); } }, 'Reset'));
      return el;
    });
    function titles() {
      views().forEach((v, i) => {
        const text = v.shoulder || v.free ? v.title + ', ' + v.distance + ' u' : v.title;
        distances[i].textContent = v.shoulder || v.free ? v.distance + ' u' : '';
        columns[i].setAttribute('aria-label', text + ' view. ' + (v.free ? 'Drag to look around; W A S D, Q and E fly, Shift is faster; wheel or pinch moves.' : 'Drag or use the arrow keys to turn it.'));
        choosers[i].title = v.free ? 'Drag to look around. W A S D, Q and E fly, Shift is faster. Wheel or pinch moves.' : '';
        columns[i].lastChild.setAttribute('aria-label', 'Reset view ' + (i + 1) + ', ' + text);
      });
    }
    titles();
    const box = h('div', { class: 'proj-stage' }, h('div', { class: 'proj-views' }, columns));

    let paused = false;                                            // not remembered: a returning tab always runs
    const shoot = () => {
      const own = chosen.weapon === CUSTOM;
      return stage.fire({ weaponType: own ? CUSTOM_TYPE : chosen.weapon, weapon: own ? statsNow() : undefined, projectile: chosen.projectile, outcome: chosen.outcome, shield: chosen.shield, charge: statsNow().chargeTime });
    };
    const check = (key, text, onPick) => {
      const box = h('input', { type: 'checkbox', id: 'proj-' + key, onchange: () => { chosen[key] = box.checked; onPick(); } });
      box.checked = chosen[key];
      return { box, row: h('label', { class: 'proj-check', for: box.id }, box, h('span', null, text)) };
    };
    const shield = check('shield', 'Target shield', () => { if (stage) stage.setShield(chosen.shield); });
    const bloom = check('bloom', 'Bloom', () => { if (stage) stage.setBloom(chosen.bloom); });
    /** A shield hit needs the shield, so the box is ticked and locked for that outcome; the person's own choice comes back after it. */
    function syncShield() {
      const forced = chosen.outcome === 'shield';
      shield.box.disabled = forced; shield.box.checked = forced || chosen.shield;
      if (stage) stage.setShield(shield.box.checked);
    }
    const pause = h('button', { type: 'button', class: 'btn btn-sm', onclick: () => {
      if (!stage) return;
      paused = !paused; stage.setPlayback({ paused });
      pause.textContent = paused ? 'Resume' : 'Pause';
      status.textContent = paused ? 'Paused.' : 'Running.';
    } }, 'Pause');
    const fire = h('button', { type: 'button', class: 'btn btn-sm btn-primary', id: 'proj-shot', onclick: () => {
      if (!stage) return;
      if (paused) pause.click();                                   // Fire always launches
      const shots = shoot();
      const time = statsNow().chargeTime, charge = time > 0 ? ' after a ' + time + ' s charge' : '';
      status.textContent = 'Fired: ' + STS.view.projectileOutcomes.find(o => o[0] === chosen.outcome)[1].toLowerCase() + ', ' + [...new Map(shots.map(s => [s.distance, s.flight.toFixed(2) + ' s at ' + s.distance + ' u'])).values()].join(', ') + charge + '.';
    } }, 'Fire');
    function autoFire() {
      if (!stage) return;
      stage.setAutoFire(chosen.auto ? chosen.every : 0, shoot);
      status.textContent = chosen.auto ? 'Auto-fire: one shot every ' + chosen.every + ' s.' : 'Auto-fire is off.';
    }
    const autoBox = h('input', { type: 'checkbox', id: 'proj-auto', onchange: () => { chosen.auto = autoBox.checked; autoFire(); } });
    autoBox.checked = chosen.auto;
    const every = h('input', { type: 'number', id: 'proj-every', min: MIN_EVERY, max: MAX_EVERY, step: '0.1', value: chosen.every, onchange: () => {
      const n = parseFloat(every.value);
      if (Number.isFinite(n)) chosen.every = Math.max(MIN_EVERY, Math.min(MAX_EVERY, n));
      every.value = chosen.every;                                  // what is shown is what is used
      if (chosen.auto) autoFire();
    } });
    showList(); showProjectile();
    say(problems.join(' '));
    // ---- asteroid fields of the preview (kept until reload)
    const B = STS.blueprint;
    chosen.fields = chosen.fields || STS.view.defaultPreviewFields();
    const fieldBoxes = chosen.fields.map((o, i) => {
      const name = 'Asteroid Field ' + (i + 1), el = h('details', { class: 'proj-section', open: i === 0 });
      const change = apply => { apply(); draw(); if (stage) stage.setFields(chosen.fields); };
      const num = (key, text, value, lo, hi, set) => {
        const input = h('input', { type: 'number', class: 'proj-num', id: 'proj-f' + i + '-' + key, min: lo, max: hi, step: 'any', value,
          onchange: () => { const n = parseFloat(input.value); if (Number.isFinite(n)) change(() => set(Math.max(lo, Math.min(hi, n)))); else draw(); } });
        return line(text, input);
      };
      const set = (key, text, [lo, hi], ok) => num(key, text, o[key], lo, hi, v => { if (!ok || ok(v)) o[key] = v; else status.textContent = text + ': not possible with the other values.'; });
      const tick = (key, text) => {
        const box = h('input', { type: 'checkbox', id: 'proj-f' + i + '-' + key, onchange: () => change(() => { o[key] = box.checked; }) });
        box.checked = o[key];
        return h('label', { class: 'proj-check', for: box.id }, box, h('span', null, text));
      };
      function draw() {
        const units = o.shape === 'square' ? o.size * o.size : Math.PI * o.size * o.size / 4, total = o.small + o.medium + o.large + o.extra;
        const shape = h('select', { id: 'proj-f' + i + '-shape', onchange: () => change(() => { o.shape = shape.value; }) },
          [['round', 'Round'], ['square', 'Square']].map(([v, t]) => h('option', { value: v }, t)));
        shape.value = o.shape;
        const ratios = [['Small', 'small'], ['Medium', 'medium'], ['Large', 'large'], ['Extra', 'extra']].map(([text, k]) => {
          const share = Math.round(o[k] / total * 1000) / 10, commit = v => change(() => Object.assign(o, B.rebalance(o, k, v)));
          const n = h('input', { type: 'number', min: 0, max: 100, step: 'any', value: share, 'aria-label': name + ': ' + text + ' share %', onchange: () => { if (n.value === '') draw(); else commit(Number(n.value)); } });
          const bar = h('input', { type: 'range', min: 0, max: 100, step: 1, 'aria-label': name + ': ' + text + ' share bar', onchange: () => commit(Number(bar.value)) });
          bar.value = share;
          return h('div', { class: 'ctor-ratio' }, h('span', null, text), bar, n, h('span', null, '%'));
        });
        el.replaceChildren(h('summary', null, h('span', { class: 'proj-name' }, name)), h('div', { class: 'proj-rows' },
          tick('enabled', 'Enabled'),
          set('fromTarget', 'Distance from target', [-20000, 20000]),
          line('Field shape', shape),
          set('size', 'Size', B.MAP_LIMITS.size),
          num('count', 'Asteroids', o.count, 0, 2000, v => { o.count = Math.round(v); }),
          num('density', 'Rocks per 1000²', Math.round(o.count / units * 1e8) / 100, 0, Math.floor(2000 / units * 1e6), v => { o.count = Math.min(2000, Math.round(v * units / 1e6)); }),
          set('level', 'Density plane (height)', B.MAP_LIMITS.level),
          tick('returns', 'Asteroids return after ships push them'),
          set('iceShare', 'Ice share (0 = all rock, 1 = all ice)', B.FIELD_LIMITS.iceShare),
          set('h0', 'Lowest height', B.FIELD_LIMITS.h0, v => v <= o.h1),
          set('h1', 'Highest height', B.FIELD_LIMITS.h1, v => v >= o.h0),
          set('highPct', 'Extra-high spawn chance %', B.FIELD_LIMITS.highPct),
          set('bigHigh', 'Large / Extra high spawn chance %', B.FIELD_LIMITS.bigHigh),
          h('span', null, 'Size ratio'), ratios,
          h('button', { type: 'button', class: 'btn btn-sm', onclick: () => { if (stage) stage.resetRocks(); } }, 'Reset asteroids (all fields)')));
      }
      draw();
      return el;
    });
    const panels = {
      projectile: [
        line('Projectile', wide(projectileSelect)), actions, line('Name', wide(nameInput)),
        h('div', { class: 'proj-actions' }, fileActions, about), properties, phases.el],
      effect: ['Reactor bloom', 'Destroy explosion'].map(name => h('div', { class: 'proj-section proj-later' }, h('span', { class: 'proj-name' }, name), h('span', null, 'Not available yet'))),
      fire: [
        h('div', { class: 'proj-actions' }, pause, h('label', { class: 'proj-check', for: 'proj-auto' }, autoBox, h('span', null, 'Auto-fire'))),
        line('Auto-fire interval (s)', every),
        line('Outcome', wide(select('outcome', STS.view.projectileOutcomes, syncShield))),
        line('Playback speed', wide(select('speed', SPEEDS, () => { if (stage) stage.setPlayback({ speed: Number(chosen.speed) }); }))),
        line('Shoulder view distance', shoulderSelect),
        h('div', { class: 'proj-actions' }, shield.row, bloom.row),
        h('h2', null, 'K scaling', info('K scaling', K_NOTE)),
        kRows.map(c => c.el),
        h('h2', null, 'Weapon stats', info('weapon stats', WEAPON_NOTE)),
        line('Fire as', weaponSelect), statRows.map(c => c.el),
        h('h2', null, 'Asteroid fields'), fieldBoxes]
    };
    every.classList.add('proj-num');
    const bar = h('div', { class: 'proj-bar' }, h('div', { class: 'proj-actions' }, fire, exportButton), status, saved);
    const tabs = TABS.map(([key, text]) => h('button', { type: 'button', role: 'tab', id: 'proj-tabbtn-' + key, 'aria-controls': 'proj-tabpanel-' + key, onclick: () => showTab(key),
      onkeydown: e => {
        const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
        if (!step) return;
        e.preventDefault();
        const next = (TABS.findIndex(t => t[0] === key) + step + TABS.length) % TABS.length;
        showTab(TABS[next][0]); tabs[next].focus();
      } }, text));
    const pages = TABS.map(([key]) => h('div', { class: 'proj-page', role: 'tabpanel', id: 'proj-tabpanel-' + key, 'aria-labelledby': 'proj-tabbtn-' + key }, panels[key].flat(Infinity)));
    function showTab(key) {
      chosen.tab = key;
      STS.ui.tooltip.hide();
      TABS.forEach(([k], i) => {
        tabs[i].setAttribute('aria-selected', String(k === key)); tabs[i].tabIndex = k === key ? 0 : -1;
        pages[i].hidden = k !== key;
      });
    }
    showTab(chosen.tab);
    body.append(h('div', { class: 'proj-tab' }, box,
      h('aside', { class: 'proj-panel', 'aria-label': 'Preview settings' }, bar, h('div', { class: 'proj-tabs', role: 'tablist', 'aria-label': 'Settings' }, tabs), pages)));
    try {
      stage = STS.view.createProjectileStage(box, { shoulder: chosen.shoulder, columns: chosen.columns, fields: chosen.fields });
      stage.setPlayback({ speed: Number(chosen.speed) });
      stage.setBloom(chosen.bloom);
      stage.setK(chosen.k);
      if (!stage.bloomAvailable) { bloom.box.disabled = true; bloom.box.checked = false; bloom.row.lastChild.textContent = 'Bloom (not available)'; }
      syncShield();
      if (chosen.auto) autoFire();
    } catch (e) {
      for (const el of [fire, pause, autoBox]) el.setAttribute('aria-disabled', 'true');
      autoBox.disabled = every.disabled = shield.box.disabled = bloom.box.disabled = true;
      status.textContent = 'The preview needs the 3D view, which is not available: ' + e.message;
    }
    return () => { STS.ui.tooltip.hide(); if (stage) stage.dispose(); stage = null; };
  };
})();
