/* Game balance screen (#/balance): download the balance the game is running now, upload a file to switch to it, or go back to the built-in values.
   The rules of the file and the way it is applied are in js/data/balance.js (a switch stores the file and reloads the page). Reached from the main menu only. */
(function () {
  'use strict';
  const { h } = STS.ui;
  const MAX_BYTES = 2 * 1024 * 1024;
  const fileName = name => 'sts-balance-' + (String(name).replace(/[^\p{L}\p{N} ._-]/gu, '').trim().slice(0, 40) || 'custom') + '.json';

  function save(obj, name) {                                          // a JSON file through a temporary link
    const url = URL.createObjectURL(new Blob([JSON.stringify(obj, null, 2) + '\n'], { type: 'application/json' }));
    const a = h('a', { href: url, download: fileName(name) }); document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  const LABELS = { look: 'Projectile', speed: 'Speed (units/s)', speedBase: 'Projectile speed (decides the hit time; 0 = instant)', modelScale: 'Size (cuboid scale)', cuboids: 'Number of cuboids', explosionScaling: 'Explosion scaling', chargeTime: 'Charge time (s)', chargeRate: 'Charge energy (per s)' };
  Object.assign(LABELS, { deploySpeed: 'Deployment speed (points per cycle)', space: 'Space (hull points)', cycle: 'Cycle (s)', energyRate: 'Energy per second working' });
  Object.assign(LABELS, { missRays: 'Miss rays (0 = off)', missSpread: 'Miss spread cone (half-angle, °)' });
  const BOUNDS = { missRays: 64, missSpread: 30, chargeRate: 100 };   // slider tops (reference editor), by key
  const words = k => { if (LABELS[k]) return LABELS[k]; const t = String(k).replace(/_/g, ' ').replace(/([a-z0-9])([A-Z])/g, '$1 $2'); return t.charAt(0).toUpperCase() + t.slice(1); };
  const LOCKED = /^(id|type|zone|kind|key|effect)$/;                     // the file rules refuse to change these (data/balance.js)
  const WHOLE = /^(missRays|slots|exterior|interior|cost|N|cells|pieces|puffs|pool|sprites|maxFleet|maxStepsPerFrame|zoneRays|maxDecals|maxHoles)$|[cC]ount$|Cells$|Pieces$/;

  /* The categories of the item list. Each item is [name, object holding it, key, built-in object holding it, card summary]. */
  function categories(draft, defs) {
    const pick = (path, name, summary) => {
      const at = root => path.split('.').reduce((o, k) => o[k], root.sections);
      const o = at(draft), d = at(defs);
      return Object.keys(o).map(k => [name ? name(k, o[k]) : words(k), o, k, d, summary(o[k])]);
    };
    const count = v => (v !== null && typeof v === 'object' ? Object.values(v).reduce((n, x) => n + count(x), 0) : 1);
    const settings = v => count(v) + ' settings';
    const named = (k, v) => v.name;
    const general = (group) => {                                      // rules: groups are items, loose numbers share one item
      const o = draft.sections.combat.rules, d = defs.sections.combat.rules;
      const loose = Object.keys(o).filter(k => typeof o[k] !== 'object');
      const items = Object.keys(o).filter(k => !loose.includes(k)).map(k => [words(k), o, k, d, settings(o[k])]);
      return [['General', o, loose, d, loose.map(k => words(k) + ' ' + o[k]).join(', ')], ...items, ...group];
    };
    return {
      'Hulls': pick('combat.hulls', named, v => `Cost ${v.cost}, integrity ${v.integrity}, speed ${v.speed}, turn time ${v.turnTime} s, slots ${v.slots.exterior} ext / ${v.slots.interior} int, visibility ${v.visibility}, size ×${v.modelScale}, ${v.cuboids} cuboids, explosion ×${v.explosionScaling}`),
      'Weapons': pick('combat.weapons', named, v => `Cost ${v.cost}, impact ${v.impact}, cooldown ${v.cooldown} s${v.chargeTime > 0 ? `, charge ${v.chargeTime} s` : ''}, range ${v.maxRange}, shot speed ${v.speedBase || 'instant'}`),
      'Shields': pick('combat.shields', named, v => `Cost ${v.cost}, integrity ${v.integrity}, slots ${v.slots}`),
      'Engineering components': [...pick('combat.modules', named, v => `Cost ${v.cost}, slots ${v.slots}, capacity ${v.energyMax}, generation ${v.generation}/s`),
        ...pick('combat.sockets', named, v => `Cost ${v.cost}, slots ${v.slots}, gives ${v.gives.slots} exterior, upkeep ${v.energyUpkeep}/s`)],
      'Civilian devices': pick('combat.devices', named, v => v.kind === 'hangar'
        ? `Cost ${v.cost}, slots ${v.split.exterior} ext + ${v.split.interior} int, range ${v.range}, speed ${v.deploySpeed}, space ${v.space}, cycle ${v.cycle} s, energy ${v.energyRate}/s working`
        : `Cost ${v.cost}, slots ${v.slots}, transfer ${v.transferRate}/s, range ${v.range}`),
      'Effects': [...pick('effects.view', k => (k === 'destruction' ? 'Explosions' : k === 'bloom' ? 'Reactor bloom' : k === 'kappa' ? 'Effect distance scaling' : words(k)), settings)],
      'Game rules': general(pick('projectiles.rules', () => 'Projectile flight', settings))
    };
  }

  function buildEditor(B, draft, onChange) {
    const cats = categories(draft, B.defaults), initial = JSON.stringify(draft.sections);
    const grid = h('div', { class: 'bal-grid' });
    const details = h('aside', { class: 'bal-details', 'aria-label': 'Item details' }, h('p', null, 'Select an item to edit its values.'));
    let selected = null;                                              // the draft value being edited, as "category/name"
    let figures = null;                                               // { draw, detach } of the shown weapon
    const changed = () => { B.sumSplits(draft.sections.combat.devices); onChange(JSON.stringify(draft.sections) !== initial); };

    function control(obj, key, def, label) {
      const v = obj[key], set = x => { obj[key] = x; changed(); };
      const row = (...c) => h('div', { class: 'bal-field' }, h('span', null, words(label)), ...c);
      if (v !== null && typeof v === 'object') return h('fieldset', null, h('legend', null, words(label)), Object.keys(v).map(k => control(v, k, def[k], Array.isArray(v) ? '#' + (+k + 1) : k)));
      if (LOCKED.test(key)) return row(h('output', { title: 'Used to look the item up, so it cannot change' }, String(v) + ' (fixed)'));
      if (key === 'slots' && obj.split) return row(h('output', { title: 'The sum of the split below' }, 'sum of the split'));
      const aria = words(label);
      if (key === 'look') {
        const looks = STS.projectiles.list();
        const c = h('select', { 'aria-label': aria, onchange: () => set(c.value) }, looks.map(p => h('option', { value: p.id }, p.name)),
          looks.some(p => p.id === v) ? null : h('option', { value: v }, v + ' (missing: drawn as Small Cannon)')); c.value = v; return row(c);
      }
      if (typeof v === 'boolean') { const c = h('input', { type: 'checkbox', 'aria-label': aria, onchange: () => set(c.checked) }); c.checked = v; return row(c); }
      const isColor = /color|colou?r[AB]$|^(core|halo|tint|b2|heat|flash|haloLo|haloHi|glow|holeGlow)$/i;
      if (typeof v === 'string') {
        const color = /^#[0-9a-f]{6}$/i.test(v);
        const c = h('input', { type: color ? 'color' : 'text', 'aria-label': aria, oninput: () => set(c.value) }); c.value = v; return row(c);
      }
      if (isColor.test(label) && Number.isInteger(def) && def > 0xffff) {      // a colour stored as a number
        const c = h('input', { type: 'color', 'aria-label': aria, oninput: () => set(parseInt(c.value.slice(1), 16)) }); c.value = '#' + v.toString(16).padStart(6, '0'); return row(c);
      }
      const whole = Number.isInteger(def) && (WHOLE.test(label) || key === 'missRays');
      const size = Math.abs(def), top = key === 'chargeTime' && 'chargeRate' in obj ? 60 : key === 'speedBase' && def === 0 ? 1000 : BOUNDS[key];   // a weapon's, not the bloom's
      const max = top ? top : size === 0 ? (whole ? 10 : 1) : size < 1 ? 1 : Math.ceil(size * 2), min = def < 0 ? -max : 0;   // slider bounds follow the built-in value
      const fixed = STS.balance.RANGES[key];                                   // craft shape settings have set ends
      const range = h('input', { type: 'range', min: fixed ? fixed[0] : min, max: fixed ? fixed[1] : max, step: key === 'modelScale' || key === 'explosionScaling' ? 0.05 : whole || fixed ? 1 : (max - min) / 1000, 'aria-label': aria });
      const num = h('input', { type: 'number', step: 'any', 'aria-label': aria + ', exact value' });
      range.value = v; num.value = v;
      range.addEventListener('input', () => { const x = Number(Number(range.value).toPrecision(6)); num.value = x; set(x); });
      num.addEventListener('input', () => { if (num.value === '' || !isFinite(+num.value)) return; range.value = num.value; set(+num.value); });
      return row(range, num);
    }

    const FIGURES = [['ipE', 'Impact per Energy (charge and shot)'], ['ipSe', 'Impact per second at preferred range'], ['ipSl', 'Impact per slot'], ['ipC', 'ipSe per cost'], ['score', 'ipE × ipSe × ipSl × ipC']];
    /** The derived figures of a weapon: read only, worked out again on every edit. */
    function weaponStrip(weapon) {
      const cells = FIGURES.map(([key, tip]) => {
        const name = h('button', { type: 'button', class: 'bal-figure-name', 'aria-label': key + ': ' + tip }, key), value = h('output');
        return { key, value, detach: STS.ui.tooltip.attach(name, tip), el: h('div', null, name, value) };
      });
      const draw = () => {
        const f = STS.rules.weaponFigures(weapon);
        for (const c of cells) c.value.textContent = f[c.key] === null ? '–' : String(Number(f[c.key].toFixed(c.key === 'ipC' ? 3 : 2)));
      };
      draw();
      return { el: h('div', { class: 'bal-figures' }, cells.map(c => c.el)), draw, detach: () => cells.forEach(c => c.detach()) };
    }

    function show(cat, item, card) {
      const [name, obj, key, def] = item;
      selected = cat + '/' + name;
      for (const c of grid.children) c.setAttribute('aria-pressed', String(c === card));
      if (figures) figures.detach();
      figures = cat === 'Weapons' ? weaponStrip(obj[key]) : null;
      const title = h('h2', null, name);
      details.replaceChildren(figures ? h('div', { class: 'bal-sticky' }, title, figures.el) : title, ...(Array.isArray(key) ? key.map(k => control(obj, k, def[k], k))
        : Object.keys(obj[key]).map(k => control(obj[key], k, def[key][k], Array.isArray(obj[key]) ? '#' + (+k + 1) : k))));
      details.scrollTop = 0;
    }
    function fill(cat) {
      grid.replaceChildren(...categories(draft, B.defaults)[cat].map(item => {
        const card = h('button', { type: 'button', class: 'bal-card', 'aria-pressed': String(selected === cat + '/' + item[0]), onclick: () => show(cat, item, card) },
          h('strong', null, item[0]), h('small', null, item[4]));
        return card;
      }));
    }
    const choose = h('select', { onchange: () => fill(choose.value) }, Object.keys(cats).map(c => h('option', { value: c }, c)));
    fill(choose.value || 'Hulls');
    details.addEventListener('input', () => { if (figures) figures.draw(); });
    details.addEventListener('change', () => fill(choose.value));      // card summaries follow the edits
    return { list: h('div', { class: 'bal-items' }, h('label', null, 'Category ', choose), grid), details };
  }

  STS.registerScreen('balance', {
    title: 'Game balance',
    className: 'balance',
    mount(el) {
      const B = STS.balance, act = B.active;
      const status = h('p', { class: 'lead' }, act ? 'Running a custom balance: ' + act.name + ' (' + act.changed + ' values differ from the built-in ones).' : 'Running the built-in balance.');
      const warn = B.loadError ? h('p', { class: 'bal-error', role: 'alert' }, 'The stored balance could not be used and was removed (' + B.loadError + '). The built-in balance is running.') : null;
      const live = h('div', { class: 'bal-result', 'aria-live': 'polite' });

      const draft = B.exportFile(STS.data, act ? act.name : 'My balance');     // edits are made here until applied
      const edits = h('p', { role: 'status' });
      const apply = h('button', { type: 'button', class: 'btn btn-primary', disabled: true, onclick: () => {
        draft.name = nameIn.value || 'Custom balance';
        if (!B.store(draft)) { edits.textContent = 'This browser blocks local storage, so the edits cannot be applied. Download the file to keep them.'; return; }
        location.reload();
      } }, 'Apply edits (reloads the game)');
      const nameIn = h('input', { type: 'text', maxlength: '60', value: act ? act.name : 'My balance', 'aria-label': 'Name of the balance file' });
      const dl = h('button', { type: 'button', class: 'btn btn-primary', onclick: () => save(Object.assign(draft, { name: nameIn.value || 'Custom balance' }), nameIn.value) }, 'Download current balance', h('small', null, 'Combat stats, effect scaling, projectiles'));
      const dlDef = h('button', { type: 'button', class: 'btn', onclick: () => save(B.defaults, 'default') }, 'Download built-in balance', h('small', null, 'A template to edit'));

      let pending = null;
      const use = h('button', { type: 'button', class: 'btn btn-primary', hidden: true, onclick: () => {
        if (!B.store(pending)) { live.replaceChildren(h('p', { class: 'bal-error', role: 'alert' }, 'This browser does not let the game keep the file (local storage is blocked), so the balance cannot be switched.')); return; }
        location.hash = '#/menu'; location.reload();                  // the new balance is read when the scripts load
      } }, 'Use this balance (reloads the game)');
      const input = h('input', { type: 'file', accept: 'application/json,.json', 'aria-label': 'Balance file to upload', onchange: () => {
        pending = null; use.hidden = true; live.replaceChildren();
        const f = input.files && input.files[0]; if (!f) return;
        if (f.size > MAX_BYTES) { live.append(h('p', { class: 'bal-error', role: 'alert' }, 'The file is too large (limit 2 MB).')); return; }
        const rd = new FileReader();
        rd.onerror = () => live.append(h('p', { class: 'bal-error', role: 'alert' }, 'The file could not be read.'));
        rd.onload = () => {
          let file; try { file = JSON.parse(String(rd.result)); } catch (e) { live.append(h('p', { class: 'bal-error', role: 'alert' }, 'The file is not valid JSON: ' + e.message)); return; }
          const v = B.validate(file);
          if (!v.ok) { live.append(h('p', { class: 'bal-error', role: 'alert' }, 'This balance cannot be used (' + v.errors.length + (v.errors.length >= 25 ? '+' : '') + ' problems). Nothing was changed.'), h('ul', null, v.errors.map(m => h('li', null, m)))); return; }
          pending = file; use.hidden = false;
          const parts = Object.entries(v.bySection).map(([k, n]) => k + ': ' + n).join(', ');
          live.append(h('p', null, 'Valid balance "' + v.name + '": ' + v.changed + ' values differ from the built-in ones' + (parts ? ' (' + parts + ')' : '') + '.'));
        };
        rd.readAsText(f);
      } });

      const reset = h('button', { type: 'button', class: 'btn', disabled: !act, onclick: () => { B.clearStored(); location.hash = '#/menu'; location.reload(); } }, 'Back to the built-in balance', h('small', null, 'Reloads the game'));

      const editor = buildEditor(B, draft, changed => {
        const v = B.validate(draft);
        apply.disabled = !changed || !v.ok;
        edits.className = v.ok ? 'bal-edits' : 'bal-error';
        edits.textContent = !v.ok ? 'Cannot apply: ' + v.errors.slice(0, 3).join('; ') : changed ? 'You have edits that are not applied yet.' : '';
      });
      el.append(h('header', { class: 'bal-head' },
        h('div', { class: 'bal-row' }, h('h1', null, 'Game balance'), status, h('a', { class: 'btn btn-link', href: '#/menu' }, 'Back to menu')), warn,
        h('p', null, 'Pick an item below to edit it, or download the balance file, edit its numbers and upload it. Values missing from a file keep their built-in value.'),
        h('div', { class: 'bal-row' }, h('label', null, 'File name ', nameIn), dl, dlDef, h('label', null, 'Upload a balance ', input), use, reset, apply, edits),
        live), editor.list, editor.details);
      return 'Game balance';
    }
  });
})();
