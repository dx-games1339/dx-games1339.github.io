/* Constructor, Scenario tab: one editor with two sets of settings, Scenario (ships) and Map. STS.ui.scenarioTab(body, state, open, ship) -> unmount.
   STS.ui.openMap(state, mapDoc) puts a map file into it. Ctrl/Cmd+C copies the selected ship, Ctrl/Cmd+V pastes a duplicate. Map units as in data/maps.js: origin bottom-left, x right, y up; level = height above the map plane. */
(function () {
  'use strict';
  const { h } = STS.ui;
  const COLORS = { rock: '#8b8174', ice: '#a8d8f0', glow: '#ff7a2a' };      // placed objects
  const LABELS = { x: 'X', y: 'Y', w: 'Width', h: 'Depth', size: 'Size', count: 'Asteroids', density: 'Rocks per 1000²', level: 'Height (− lower)', delay: 'Activates after (s)', toX: 'Destination X', toY: 'Destination Y', speed: 'Speed (units/s)', accumulate: 'Accumulation (s)', charge: 'Charge (s)', blast: 'Blast (s)', radius: 'Force wave radius', force: 'Push force', duration: 'Wave duration (s)', dense: 'Density plane height', intensity: 'Gas density (0.1–1)' };
  const NAMES = { field: 'Asteroid field', gas: 'Gas cloud', object: 'Object', flyby: 'Flying asteroid field', explosion: 'Reactor Bloom', wave: 'Force wave' };

  /** A scenario is edited as its map plus `ships`. */
  const flat = d => d.map ? Object.assign({}, d.map, { type: 'scenario', name: d.name, mapName: d.map.name, ships: d.ships }) : d;
  /** The edited scenario `d` on another map: the ships stay, inside the new borders. */
  const onMap = (d, map) => Object.assign({}, d, { width: map.width, height: map.height, sides: map.sides, zones: map.zones, items: map.items, mapName: map.name,
    ships: d.ships.map(s => Object.assign({}, s, { x: Math.min(s.x, map.width), y: Math.min(s.y, map.height) })) });
  const scenarioOn = map => ({ map, ships: [], name: 'New scenario' });
  let copied = null;                        // the ship taken with Ctrl+C, as JSON; kept while the page is open

  STS.ui.openMap = (state, map) => {
    if (state.doc) {
      const d = flat(state.doc);
      state.history = (state.history || []).concat(JSON.stringify(d));
      state.doc = onMap(d, JSON.parse(JSON.stringify(map)));
    } else { state.doc = scenarioOn(map); state.history = []; }
    state.pane = 'map';
  };
  /** A game map (data/maps.js) as a Constructor map. */
  function fromGameMap(m) {
    const B = STS.blueprint;
    return B.make('map', m.name, { width: m.width, height: m.height, zones: STS.mapdef.deploymentZones(m).map(z => ({ x: z.x + z.w / 2, y: z.y + z.h / 2, w: z.w, h: z.h })),
      items: m.areas.map(a => a.type === 'gas' ? { kind: 'gas', x: a.x, y: a.y, level: 0, size: a.r * 2, intensity: a.intensity || 1 }
        : Object.assign({ kind: 'field', shape: a.shape || 'round', x: a.x, y: a.y, level: 0, size: a.r * 2, count: a.count }, B.fieldDefaults())) });
  }

  /** Scenario tab: pick a map first, then place ships on it. */
  STS.ui.scenarioTab = (body, state, open, ship) => {
    const B = STS.blueprint;
    let inner = null;
    const start = () => { body.replaceChildren(); inner = editor(body, state, open, { repick, ship }); };
    const repick = () => { if (!window.confirm('Change the map? Ships that were not downloaded are lost.')) return; inner(); inner = null; state.doc = null; state.history = []; pick(); };
    const edit = doc => { state.doc = doc; state.history = []; state.pane = 'scenario'; start(); };
    const use = (map, pane) => { state.doc = scenarioOn(map); state.history = []; state.pane = pane || 'scenario'; start(); };
    function pick() {
      const msg = h('p', { class: 'ctor-msg bad', role: 'alert' });
      const file = h('input', { type: 'file', accept: 'application/json,.json', hidden: true, onchange: () => {
        const f = file.files[0]; file.value = '';
        if (!f) return;
        if (f.size > 1024 * 1024) { msg.textContent = 'The file is too large (limit 1 MB).'; return; }
        f.text().then(text => {
          const r = B.parse(text);
          if (!r.ok) msg.textContent = r.error; else if (r.doc.type === 'map') use(r.doc); else if (r.doc.type === 'scenario') edit(r.doc); else open(r.doc);
        }, () => { msg.textContent = 'The file could not be read.'; });
      } });
      const button = (label, onclick, cls) => h('button', { type: 'button', class: 'btn btn-sm ' + (cls || ''), onclick }, label);
      const maps = STS.data.maps.list;
      body.replaceChildren(h('div', { class: 'ctor-panel ctor-pick' }, h('p', null, 'Load a map to start a scenario.'),
        button('Load map or scenario JSON', () => file.click(), 'btn-primary'), file, msg,
        button('Start with a blank map', () => use(B.newMap(), 'map')),
        button('Edit copy of demo', () => {
          const r = STS.demo.copyScenario();
          if (r.ok) edit(r.doc); else msg.textContent = r.error;
        }),
        h('p', { class: 'ctor-label' }, 'Or pick a default map'), maps.map(m => button(m.name, () => use(fromGameMap(m))))));
    }
    if (state.doc) start(); else pick();
    return () => { if (inner) inner(); };
  };

  function editor(body, state, open, scene) {      // scene: { repick, ship }
    const B = STS.blueprint;
    let doc = flat(state.doc), history = state.history || [], pane = state.pane || 'scenario', mode = 'move';
    const first = { scenario: null, map: 'z0' }, last = Object.assign({}, first);   // the selection each set of settings was left with
    let sel = first[pane];
    const timed = o => !!(o && B.EFFECTS[o.kind]);
    const span = (o, max) => timed(o) ? [-max, 2 * max] : [0, max];     // effects may sit outside the map
    const hullName = t => t.loadout ? t.loadout.name : STS.data.hulls[t.hull].name;
    const locked = () => !!sel && (sel[0] === 's') !== (pane === 'scenario');      // only what the shown settings are about can be moved
    const get = id => id && (id[0] === 's' ? doc.ships : id[0] === 'z' ? doc.zones : doc.items)[Number(id.slice(1))];
    const area = o => (o.shape === 'round' ? Math.PI / 4 : 1) * o.size * o.size;
    const say = (text, bad) => { msg.textContent = text; msg.className = bad ? 'ctor-msg bad' : 'ctor-msg'; };
    const keep = before => { history.push(before); if (history.length > 100) history.shift(); };
    const change = fn => {
      const before = JSON.stringify(doc); say(''); fn();
      for (const o of doc.zones.concat(doc.items.filter(t => !timed(t)), doc.ships || [])) { o.x = Math.min(o.x, doc.width); o.y = Math.min(o.y, doc.height); }
      if (before !== JSON.stringify(doc)) keep(before); refresh();
    };
    const btn = (label, onclick, cls) => h('button', { type: 'button', class: 'btn btn-sm ' + (cls || ''), onclick }, label);
    const number = (label, value, lo, hi, set) => {
      const input = h('input', { type: 'number', step: 'any', value, onchange: () => {
        const v = input.valueAsNumber;
        if (!(v >= lo && v <= hi)) { refresh(); return say(label + ' must be from ' + lo + ' to ' + Math.round(hi) + '.', true); }
        change(() => set(v));
      } });
      return h('label', null, label, input);
    };
    const choice = (label, value, options, set) => {
      const s = h('select', { onchange: () => change(() => set(s.value)) }, options.map(([v, t]) => h('option', { value: v }, t)));
      s.value = value;
      return h('label', null, label, s);
    };

    const msg = h('p', { class: 'ctor-msg', role: 'status' }), top = h('div', { class: 'ctor-panel' }), props = h('div', { class: 'ctor-panel' });
    const add = (kind, extra) => () => {
      if (doc.items.length >= 200) return say('A map can have at most 200 items.', true);
      change(() => { sel = 'i' + (doc.items.push(Object.assign({ kind, x: doc.width / 2, y: doc.height / 2, level: 0 }, extra)) - 1); });
    };
    const file = h('input', { type: 'file', accept: 'application/json,.json', hidden: true, onchange: () => {
      const f = file.files[0]; file.value = '';
      if (!f) return;
      if (f.size > 1024 * 1024) return say('The file is too large (limit 1 MB).', true);
      f.text().then(text => {
        const r = B.parse(text);
        if (!r.ok) return say(r.error + ' Your current work was not changed.', true);
        if (r.doc.type !== 'scenario' && r.doc.type !== 'map') { const no = open(r.doc); if (no) say(no + ' Your current work was not changed.', true); return; }
        change(() => {
          pane = r.doc.type; mode = 'move'; sel = first[pane];
          doc = pane === 'map' ? onMap(doc, r.doc) : flat(r.doc);
        });
        view.frame(); say('Loaded ' + f.name + '.' + (pane === 'map' && doc.ships.length ? ' The ships were kept.' : ''));
      }, () => say('The file could not be read.', true));
    } });
    const download = () => {
      const map = pane === 'map', out = map ? B.make('map', doc.mapName, doc) : fileDoc();
      const url = URL.createObjectURL(new Blob([JSON.stringify(out, null, 2) + '\n'], { type: 'application/json' }));
      const a = h('a', { href: url, download: (out.name.replace(/[^\p{L}\p{N} _-]/gu, '').trim() || (map ? 'map' : 'scenario')) + '.json' }); document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    };
    const fileDoc = () => ({ format: doc.format || 'sts-construct', version: doc.version || 2, type: 'scenario', name: doc.name, map: B.make('map', doc.mapName, doc), ships: doc.ships, ...B.rolesFor('scenario', doc) });
    /** Fight the scenario as it stands; the work stays on this tab. */
    const fight = () => {
      const r = STS.scenario.toBattle(fileDoc());
      if (!r.ok) return say(r.error, true);
      STS.resetSession(); STS.state.battle = r.battle; STS.navigate('/combat');
    };
    const undo = btn('Undo', () => { doc = JSON.parse(history.pop()); sel = first[pane]; say(''); refresh(); });
    const stage = h('div', { class: 'ctor-stage' });
    const list = h('select', { class: 'ctor-list', size: '8', onchange: () => { sel = list.value; refresh(); } });
    const addShip = (hull, custom, preset) => () => {
      const made = custom || preset;
      if (doc.ships.length >= 100) return say('A scenario can have at most 100 ships.', true);
      change(() => {                                                // into the team's deployment zone, side by side
        const team = Number(side.value), z = doc.zones[team], n = doc.ships.filter(s => s.team === team).length;
        sel = 's' + (doc.ships.push({ hull, team, ...(custom ? { loadout: custom } : {}), equipment: made ? made.equipment.slice() : B.DEFAULT_GEAR.slice(), config: made ? STS.fleet.copyConfig(made.config) : STS.fleet.defaultConfig(), ...(made && made.placement ? { placement: made.placement.slice() } : {}), ...(made && made.weaponGroups ? { weaponGroups: made.weaponGroups.slice() } : {}), ...(made && made.powerPresets ? { powerPresets: made.powerPresets.map(p => p && p.slice()) } : {}), x: z.x, y: Math.max(0, Math.min(doc.height, z.y + (n % 2 ? 1 : -1) * Math.ceil(n / 2) * 120)), heading: team ? 180 : 0 }) - 1);
      });
    };
    const shipFile = h('input', { type: 'file', accept: 'application/json,.json', hidden: true, onchange: () => {
      const f = shipFile.files[0]; shipFile.value = '';
      if (!f) return;
      if (f.size > 1024 * 1024) return say('The file is too large (limit 1 MB).', true);
      f.text().then(text => {
        const r = B.parse(text);
        if (!r.ok || r.doc.type !== 'loadout') return say(r.ok ? 'This is not a ship loadout file.' : r.error, true);
        say(''); addShip('custom', r.doc)();
      }, () => say('The file could not be read.', true));
    } });
    const side = h('select', null, h('option', { value: '0' }, 'Side A'), h('option', { value: '1' }, 'Side B'));
    /** One tile per pre-equipped craft (STS.presets); pointing at it shows what it carries and costs. */
    const presetTile = p => {
      const D = STS.data, tile = h('button', { type: 'button', class: 'btn preset', 'aria-label': 'Add ' + p.name, onclick: addShip(p.hull, null, p) },
        h('b', { 'aria-hidden': 'true' }, D.hulls[p.hull].name.slice(0, 3)), h('span', null, p.name));
      STS.ui.tooltip.attach(tile, () => {
        const f = STS.ui.shipFigures(p.hull, p.equipment, p.placement), row = ([label, value]) => h('div', null, h('dt', null, label), h('dd', null, value));
        return [h('b', null, p.name), h('div', { class: 'tip-state' }, D.hulls[p.hull].name),
          h('dl', { class: 'tip-stats' }, [['Hull', f.hull], ['Shield', f.shield], ['Energy capacity', f.capacity], ['Energy generation', f.generation], ['Upkeep still', f.still], ['Upkeep moving', f.moving]].map(row)), h('div', { class: 'tip-slot' }, 'Equipment and cost'),
          h('dl', { class: 'tip-stats' }, [['Hull', D.hulls[p.hull].cost], ...p.equipment.map(id => [D.equipment[id].name, D.equipment[id].cost]), ['Total', f.cost]].map(row))];
      }, { beside: true, action: true });
      return tile;
    };
    const presets = h('div', { role: 'group', 'aria-label': 'Pre-equipped craft' }, h('p', { class: 'ctor-label' }, 'Pre-equipped craft'),
      STS.presets.length ? h('div', { class: 'ctor-add' }, STS.presets.map(presetTile)) : h('p', { class: 'ctor-label preset-none' }, 'No pre-equipped ships yet.'));
    // the controls of each set of settings; the switch shows one of the two
    const shipAdders = h('div', { class: 'ctor-group' }, h('p', { class: 'ctor-label' }, 'Add a ship'), presets, h('label', null, 'Side', side),
      h('div', { class: 'ctor-add' }, Object.entries(STS.data.hulls).map(([id, q]) => btn(q.name, addShip(id)))),
      h('div', { class: 'ctor-row' }, btn('Load ship JSON', () => shipFile.click()), shipFile, btn('From Ship loadout tab', () => {
        const d = scene.ship(), r = d && B.parse(JSON.stringify(d));
        if (!r || !r.ok) return say('Set up a ship on the Ship loadout tab first.', true);
        say(''); addShip('custom', r.doc)();
      })));
    const mapAdders = h('div', { class: 'ctor-group' },
      h('p', { class: 'ctor-label' }, 'Add to the map'),
      h('div', { class: 'ctor-add' }, btn('Round field', add('field', Object.assign({ shape: 'round', size: 800, count: 120 }, B.fieldDefaults()))), btn('Square field', add('field', Object.assign({ shape: 'square', size: 800, count: 150 }, B.fieldDefaults()))),
        btn('Gas cloud', add('gas', { size: 700, intensity: 0.7 })), btn('Object', add('object', { look: 'rock', size: 150 }))),
      h('p', { class: 'ctor-label' }, 'Timed effect'),
      h('div', { class: 'ctor-add' },
        btn('Flying object', () => add('flyby', Object.assign(B.fieldDefaults(), { shape: 'round', size: 700, count: 90, delay: 0, x: -600, y: doc.height / 2, toX: doc.width / 2, toY: doc.height / 2, speed: 150, through: false }))()),
        btn('Explosion', add('explosion', { delay: 0, size: 300, accumulate: 11, charge: 4, blast: 3, radius: 1500, force: 250 })),
        btn('Force wave', add('wave', { delay: 0, radius: 1500, duration: 3, force: 250 }))));
    const show = next => {
      if (next === pane) return;
      last[pane] = sel; pane = next; mode = 'move'; sel = get(last[pane]) ? last[pane] : first[pane]; say(''); refresh();
    };
    const tabs = [['scenario', 'Scenario settings'], ['map', 'Map settings']].map(([id, label]) => ({ id, el: btn(label, () => show(id)) }));
    const switcher = h('div', { class: 'ctor-switch', role: 'group', 'aria-label': 'Settings shown' }, tabs.map(t => t.el));
    const downloadBtn = btn('', download, 'btn-primary'), loadBtn = btn('', () => file.click());
    const playRow = h('div', { class: 'ctor-group' }, btn('Play scenario', fight, 'btn-primary'), h('p', { class: 'ctor-label' }, 'In the battle, placed objects are left out, and explosions and force waves do no damage.'));
    const newMap = btn('New map', () => { change(() => { doc = onMap(doc, B.newMap()); sel = first.map; }); view.frame(); });
    const changeMap = btn('Change map', scene.repick);
    const listLabel = h('span'), listBox = h('label', null, listLabel, list);
    const gearEditor = STS.ui.createGearEditor({
      add: (id, placement) => change(() => {
        const o = get(sel); o.equipment.push(id); o.placement = placement;
        if (o.powerPresets) o.powerPresets = STS.rules.presetsAfterAdd(o.powerPresets, o.equipment);
        if (o.weaponGroups) o.weaponGroups = STS.rules.weaponGroups(o.equipment, o.weaponGroups.concat(0));
      }),
      remove: i => change(() => { const o = get(sel), hull = o.loadout || STS.data.hulls[o.hull], keep = STS.rules.keptAfterRemoval(hull, o.equipment, i, o.placement), now = STS.rules.settledPlaces(hull, o.equipment, o.placement);
        o.placement = keep.map(k => now[k]);
        o.equipment = keep.map(k => o.equipment[k]); if (o.powerPresets) o.powerPresets = STS.rules.presetsAfterKeep(o.powerPresets, keep); if (o.weaponGroups) o.weaponGroups = keep.map(k => o.weaponGroups[k]); }),
      setGroup: (i, number) => change(() => {
        const o = get(sel), groups = STS.rules.weaponGroups(o.equipment, o.weaponGroups);
        groups[i] = number; o.weaponGroups = groups;
      })
    });
    body.append(stage, h('div', { class: 'ctor-panel ctor-side' }, switcher, top,
      h('div', { class: 'ctor-row' }, downloadBtn, loadBtn, file), msg, playRow,
      h('div', { class: 'ctor-row' }, newMap, changeMap, undo),
      shipAdders, mapAdders, listBox, props));

    // ---- copy and paste of a ship ----
    const toast = h('div', { class: 'ctor-toast', role: 'status' });
    document.body.append(toast);
    let toastTimer = 0;
    const popup = text => {
      toast.textContent = text; toast.classList.add('shown');
      clearTimeout(toastTimer); toastTimer = setTimeout(() => { toast.classList.remove('shown'); toast.textContent = ''; }, 2500);
    };
    const shipName = i => hullName(doc.ships[i]) + ' ' + (i + 1) + ' (side ' + 'AB'[doc.ships[i].team] + ')';
    const command = /Mac|iPhone|iPad/.test(navigator.platform) ? 'Cmd' : 'Ctrl';
    const copyShip = () => {
      copied = JSON.stringify(get(sel));
      popup('Copied ' + shipName(Number(sel.slice(1))) + '. Press ' + command + '+V to paste.');
    };
    const pasteShip = () => {
      if (doc.ships.length >= 100) { popup('Not pasted: a scenario can have at most 100 ships.'); return; }
      const ship = JSON.parse(copied);
      // beside the original: the first spot below it, then above it, that no ship is on
      const x = Math.min(ship.x, doc.width), from = Math.min(ship.y, doc.height), free = y => y >= 0 && y <= doc.height && !doc.ships.some(s => Math.hypot(s.x - x, s.y - y) < 100);
      let y = from;
      for (let n = 1; n <= 200 && !free(y); n++) y = from + (n % 2 ? -1 : 1) * Math.ceil(n / 2) * 120;
      ship.x = x; ship.y = free(y) ? y : from;
      if (pane !== 'scenario') { last[pane] = sel; pane = 'scenario'; }
      mode = 'move';
      change(() => { sel = 's' + (doc.ships.push(ship) - 1); });
      popup('Pasted ' + shipName(doc.ships.length - 1) + '.');
    };
    const keys = e => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.repeat) return;
      // the letter typed; on a layout without Latin letters, the key's place
      const key = /^[a-z]$/i.test(e.key) ? e.key.toLowerCase() : e.code === 'KeyC' ? 'c' : e.code === 'KeyV' ? 'v' : '';
      if (key !== 'c' && key !== 'v') return;
      // text fields, dialogs and selected text keep the browser's own copy and paste
      const t = e.target;
      if (document.querySelector('dialog[open]') || t.isContentEditable || t.matches('textarea, input:not([type=checkbox], [type=radio], [type=range], [type=button], [type=file])')) return;
      if (key === 'c') {
        if (!sel || sel[0] !== 's' || String(window.getSelection())) return;
        copyShip();
      } else {
        if (!copied) return;
        pasteShip();
      }
      e.preventDefault();
    };
    window.addEventListener('keydown', keys);
    /** Equipment and role of a scenario ship: what it will fight with when the scenario is played. */
    function shipSetup(o) {
      const D = STS.data, gear = o.equipment, hull = o.loadout || D.hulls[o.hull];
      const e = STS.rules.energyStats(hull, gear, o.placement);
      gearEditor.update(hull, gear, o.weaponGroups, o.placement);
      return [choice('Role', o.config.role, STS.fleet.readyRoles().map(r => [r.id, r.name]), v => { o.config = Object.assign({}, o.config, { role: v }); }),
        ...Object.entries(D.decisions.craftValues).map(([key, v]) => h('label', null, v.label + ' (' + v.min + ' to ' + v.max + ')', h('input', { type: 'number', min: String(v.min), max: String(v.max),
          step: String(v.step), value: String(STS.fleet.valueOf(o.config, key)), onchange: e => {
            const config = Object.assign({}, o.config, { [key]: e.target.value === '' ? NaN : Number(e.target.value) });
            if (STS.fleet.validateConfig(config).errors[key]) e.target.value = String(STS.fleet.valueOf(o.config, key));
            else change(() => { o.config = config; });
          } }))),
        btn('Role constants', () => STS.ui.roleEditor({
          title: 'Role constants: ' + hullName(o) + ', side ' + 'AB'[o.team],
          get: () => o.config,
          set: config => change(() => { o.config = config; }),
          fleet: { list: () => doc.ships.filter(s => s.team === o.team),       // a side is a fleet
            replace: ships => change(() => { let n = 0; doc.ships.forEach((s, i) => { if (s.team === o.team) doc.ships[i] = ships[n++]; }); o = doc.ships[Number(sel.slice(1))]; }) }
        })),
        h('p', { class: 'ctor-label' }, STS.fleet.energyLine(e)),
        ...STS.fleet.roleWarnings(o).map(t => h('p', { class: 'ctor-label' }, 'This ship ' + t + '.')),
        gearEditor.el];
    }

    function refresh() {
      const mapPane = pane === 'map';
      for (const t of tabs) t.el.setAttribute('aria-pressed', String(t.id === pane));
      shipAdders.hidden = playRow.hidden = changeMap.hidden = mapPane;
      mapAdders.hidden = newMap.hidden = !mapPane;
      downloadBtn.textContent = mapPane ? 'Download map JSON' : 'Download scenario JSON';
      loadBtn.textContent = mapPane ? 'Load map JSON' : 'Load scenario JSON';
      listLabel.textContent = mapPane ? 'Objects and effects on the map' : 'Ships';
      const name = h('input', { type: 'text', maxlength: '60', value: mapPane ? doc.mapName : doc.name,
        onchange: () => change(() => { doc[mapPane ? 'mapName' : 'name'] = name.value.slice(0, 60); }) });
      if (mapPane) top.replaceChildren(h('label', null, 'Map name', name),
        h('div', { class: 'ctor-add' }, number('Width', doc.width, 500, 20000, v => { doc.width = v; }), number('Height', doc.height, 500, 20000, v => { doc.height = v; }),
          h('label', null, 'Sides', h('select', { disabled: true }, h('option', null, '2')))));
      else top.replaceChildren(h('label', null, 'Scenario name', name), h('p', { class: 'ctor-label' }, 'Map: ' + doc.mapName));
      const o = get(sel), zone = !!sel && sel[0] === 'z';
      const group = (label, key, rows, name) => rows.length ? h('optgroup', { label }, rows.map(([t, i]) => h('option', { value: key + i }, name(t, i)))) : '';
      const entries = doc.items.map((t, i) => [t, i]), itemName = (t, i) => NAMES[t.kind] + ' ' + (i + 1), scroll = list.scrollTop;
      list.replaceChildren(...(mapPane
        ? [group('Objects', 'i', entries.filter(e => !timed(e[0])), itemName), group('Timed effects', 'i', entries.filter(e => timed(e[0])), itemName),
          group('Deployment zones', 'z', doc.zones.map((t, i) => [t, i]), t => 'Deployment zone ' + t.side)]
        : [group('Ships', 's', doc.ships.map((t, i) => [t, i]), (t, i) => shipName(i))]));
      list.value = sel || ''; list.scrollTop = scroll;
      play.hidden = !timed(o);
      undo.disabled = !history.length;
      if (!o) { props.replaceChildren(h('p', { class: 'ctor-label' }, mapPane ? 'Select something on the map to edit it.' : 'Add a ship, or select one to edit it.')); return view.draw(doc, sel); }
      const reset = o.kind === 'field' || o.kind === 'flyby' ? btn('Reset asteroids', () => view.reset()) : '';
      if (locked()) {                                                  // picked in the 3D view: it belongs to the other settings
        const other = mapPane ? 'scenario' : 'map';
        props.replaceChildren(h('p', { class: 'ctor-label' }, mapPane ? 'This is a ship.' : 'This is part of the map.'),
          btn(mapPane ? 'Edit in Scenario settings' : 'Edit in Map settings', () => { const id = sel; show(other); sel = id; refresh(); }), reset);
        return view.draw(doc, sel);
      }
      if (!mapPane) {
        props.replaceChildren(
          choice('Side', String(o.team), [['0', 'Side A'], ['1', 'Side B']], v => { o.team = Number(v); }),
          h('div', { class: 'ctor-fields' }, number('X', o.x, 0, doc.width, v => { o.x = v; }), number('Y', o.y, 0, doc.height, v => { o.y = v; }), number('Heading °', o.heading, -360, 360, v => { o.heading = v; })),
          ...shipSetup(o),
          btn('Delete ship', () => change(() => { doc.ships.splice(Number(sel.slice(1)), 1); sel = null; }), 'btn-danger'));
        return view.draw(doc, sel);
      }
      const limits = timed(o) ? Object.assign({}, B.MAP_LIMITS, B.EFFECT_LIMITS) : B.MAP_LIMITS;
      const fields = Object.keys(o).filter(k => limits[k]).map(k => {
        const [lo, hi] = limits[k], across = k === 'x' || k === 'toX' ? doc.width : k === 'y' || k === 'toY' ? doc.height : 0;
        return number(LABELS[k === 'level' && o.kind === 'field' ? 'dense' : k], o[k], across ? span(o, across)[0] : lo, across ? span(o, across)[1] : hi, v => { o[k] = k === 'count' ? Math.round(v) : v; });
      });
      // density and quantity are two views of one number: rocks per 1000 x 1000 units
      if (o.kind === 'field') fields.push(number('Rocks per 1000²', Math.round(o.count / area(o) * 1e8) / 100, 0, Math.floor(2000 / area(o) * 1e6), v => { o.count = Math.min(2000, Math.round(v * area(o) / 1e6)); }));
      const setting = (label, k, check) => number(label, o[k], ...B.FIELD_LIMITS[k], v => { if (!check || check(v)) o[k] = v; else say(label + ': not possible with the other values.', true); });
      const returns = h('input', { type: 'checkbox', onchange: () => change(() => { o.returns = returns.checked; }) });
      returns.checked = o.returns !== false;
      // size ratio: four shares of 100 %, each with a number and a draggable bar; changing one rebalances the rest
      const SIZES = [['Small', 'small'], ['Medium', 'medium'], ['Large', 'large'], ['Extra', 'extra']], rows = {};
      const total = SIZES.reduce((n, [, k]) => n + (o[k] || 0), 0), share = k => Math.round((o[k] || 0) / total * 1000) / 10;
      const preview = next => { for (const [, k] of SIZES) rows[k].forEach(i => { i.value = next[k]; }); };
      const ratios = !('small' in o) ? [] : SIZES.map(([t, k]) => {
        const balanced = v => B.rebalance(o, k, v), commit = v => change(() => Object.assign(o, balanced(v)));
        const num = h('input', { type: 'number', min: '0', max: '100', step: 'any', 'aria-label': t + ' share %', value: share(k), onchange: () => { if (num.value === '') refresh(); else commit(Number(num.value)); } });
        const bar = h('input', { type: 'range', min: '0', max: '100', step: '1', 'aria-label': t + ' share bar', oninput: () => preview(balanced(Number(bar.value))), onchange: () => commit(Number(bar.value)) });
        bar.value = share(k); rows[k] = [num, bar];
        return h('div', { class: 'ctor-ratio' }, h('span', null, t), bar, num, h('span', null, '%'));
      });
      const through = h('input', { type: 'checkbox', onchange: () => change(() => { o.through = through.checked; }) });
      through.checked = !!o.through;
      const settings = o.kind !== 'field' && o.kind !== 'flyby' ? '' : h('div', null,
        h('label', { class: 'ctor-check' }, returns, 'Asteroids return after ships push them'),
        h('div', { class: 'ctor-fields' }, setting('Ice share (0 = all rock, 1 = all ice)', 'iceShare'),
          setting('Lowest height', 'h0', v => v <= o.h1), setting('Highest height', 'h1', v => v >= o.h0),
          setting('Extra-high spawn chance %', 'highPct'), setting('Large / Extra high spawn chance %', 'bigHigh')),
        h('p', { class: 'ctor-label' }, 'Size ratio'),
        ratios,
        h('p', { class: 'ctor-label' }, 'Asteroids are densest at the density plane (the field’s height), limited to the lowest–highest range. Extra-high asteroids spawn 25–100 units up, whatever that range is.'));
      const modes = ['Move', 'Size'].map(label => {
        const b = btn(label, () => { mode = label.toLowerCase(); refresh(); });
        b.setAttribute('aria-pressed', String(mode === label.toLowerCase()));
        return b;
      });
      props.replaceChildren(h('div', { class: 'ctor-row' }, modes, reset),
        o.kind === 'flyby' ? h('label', { class: 'ctor-check' }, through, 'Fly past and leave the map') : '', h('div', { class: 'ctor-fields' }, fields),
        o.kind === 'field' ? choice('Field shape', o.shape, [['round', 'Round'], ['square', 'Square']], v => { o.shape = v; }) : '', settings,
        o.kind === 'object' ? choice('Asteroid type', o.look, B.LOOKS.map(v => [v, 'Asteroid (' + v[0].toUpperCase() + v.slice(1) + ')']), v => { o.look = v; }) : '',
        zone ? '' : btn('Delete', () => change(() => { doc.items.splice(Number(sel.slice(1)), 1); sel = 'z0'; }), 'btn-danger'));
      view.draw(doc, sel);
    }
    const within = (v, lo, hi) => Math.round(Math.max(lo, Math.min(hi, v)));

    const view = mapView(stage, {
      select: id => { sel = id; refresh(); },
      mode: () => mode,
      locked,
      selected: () => sel,
      item: () => get(sel),
      // `from` is the item as it was when the drag began; d = distance dragged along x, y (map) and up
      move: (from, d) => { const o = get(sel); o.x = within(from.x + (d.x || 0), ...span(o, doc.width)); o.y = within(from.y + (d.y || 0), ...span(o, doc.height)); if ('level' in o) o.level = within(from.level + (d.level || 0), -2000, 2000); refresh(); },
      resize: (from, axis, dir, delta) => {                         // the face opposite the arrow stays where it is
        const o = get(sel), key = o.size !== undefined ? 'size' : axis === 'x' ? 'w' : 'h';
        o[key] = within(from[key] + delta, ...B.MAP_LIMITS[key]);
        if (axis !== 'level') o[axis] = within(from[axis] + dir * (o[key] - from[key]) / 2, ...span(o, axis === 'x' ? doc.width : doc.height));
        refresh();
      },
      doc: () => doc,
      finish: before => { if (before !== JSON.stringify(doc)) keep(before); refresh(); }
    });
    const play = btn('Play effect now', () => view.play(), 'btn-primary ctor-play');
    stage.append(play);
    refresh(); view.frame();
    return () => {
      window.removeEventListener('keydown', keys); clearTimeout(toastTimer); toast.remove(); STS.ui.tooltip.hide();
      state.doc = doc; state.history = history; state.pane = pane; view.dispose();
    };
  }

  /** 3D map: drag an item to move it over the plane, drag empty space to turn, scroll to zoom. */
  function mapView(stage, api) {
    const none = { draw() {}, frame() {}, play() {}, reset() {}, dispose() {} };
    let renderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: true, logarithmicDepthBuffer: true }); }
    catch (e) { stage.append(h('p', { class: 'bf-error', role: 'alert' }, 'The 3D view is not available. Use the fields to edit the map.')); return none; }
    const T = THREE, scene = new T.Scene(), cam = new T.PerspectiveCamera(45, 1, 1, 200000), items = new T.Group(), arrows = new T.Group(), ray = new T.Raycaster();
    const sun = new T.DirectionalLight(0xffffff, 0.8); sun.position.set(1, 2, 1);
    scene.add(new T.AmbientLight(0xffffff, 0.55), sun, items, arrows);
    const grip = new T.CylinderGeometry(0.12, 0.12, 1, 8);
    const box = new T.BoxGeometry(1, 1, 1), disc = new T.CylinderGeometry(0.5, 0.5, 1, 40), ball = new T.SphereGeometry(0.5, 16, 12);
    // asteroid fields are built by the game's generator (no ships or hit effects here); rebuilt only when a field changes
    const rocks = new T.Group(), soft = new T.Texture(), ast = STS.view.createAsteroids({ T, group: rocks, soft, hover: STS.data.view.hover, ships: new Map(), fx: null });
    let built = '';
    scene.add(rocks);
    const fx = STS.view.createTimedFx({ T, scene, soft, main: ast, mainGroup: rocks, items, render: () => render() });
    // a placed object: the preset block asteroid of the Ships / Objects tab, merged into one mesh of size 1
    const objectGeo = (() => {
      const pos = [], nor = [], idx = [];
      for (const b of STS.blueprint.asteroid('rock').blocks) {
        const g = new T.BoxGeometry(b.w, b.h, b.l); g.translate(b.x, b.y, b.z); g.scale(0.25, 0.25, 0.25);
        const base = pos.length / 3; pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array);
        for (const i of g.index.array) idx.push(i + base); g.dispose();
      }
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3)); g.setIndex(idx);
      return g;
    })();
    const hulls = {};                                             // one merged mesh per hull, from the game's ship model (+Z forward)
    const hullGeo = t => { const id = t.loadout ? JSON.stringify([t.loadout.cls, t.loadout.blocks]) : t.hull; return hulls[id] || (hulls[id] = (() => {
      const spec = t.loadout ? STS.shipModel.fromBlocks(t.loadout.blocks, t.loadout.cls) : STS.shipModel.shipSpec(t.hull), pos = [], nor = [], idx = [];
      for (const b of spec.boxes.concat([spec.thr])) {
        const g = new T.BoxGeometry(b.h.x * 2, b.h.y * 2, b.h.z * 2); g.translate(b.c.x, b.c.y, b.c.z);
        const base = pos.length / 3; pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array);
        for (const i of g.index.array) idx.push(i + base); g.dispose();
      }
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3)); g.setIndex(idx);
      return g;
    })()); };
    let yaw = 0, pitch = 1.1, dist = 6000, drag = null, W = 1, H = 1;
    const render = () => { cam.position.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(dist); cam.lookAt(0, 0, 0); renderer.render(scene, cam); };
    const clear = () => { items.traverse(o => { if (o.material) o.material.dispose(); if (o.userData.own) o.geometry.dispose(); }); items.clear(); arrows.traverse(o => { if (o.material) o.material.dispose(); }); arrows.clear(); };
    const mesh = (geo, color, opacity) => new T.Mesh(geo, new T.MeshLambertMaterial({ color, transparent: opacity < 1, opacity, depthWrite: opacity === 1 }));
    const line = points => { const l = new T.Line(new T.BufferGeometry().setFromPoints(points.map(p => new T.Vector3(...p))), new T.LineBasicMaterial({ color: 0x8c97a8 })); l.userData.own = true; return l; };
    function draw(doc, sel) {
      clear(); W = doc.width; H = doc.height;
      items.add(line([[-W / 2, 0, -H / 2], [W / 2, 0, -H / 2], [W / 2, 0, H / 2], [-W / 2, 0, H / 2], [-W / 2, 0, -H / 2]]));
      const place = (o, id, geo, color, opacity, sx, sy, sz) => {   // `m` is what a press picks; it lights up when selected
        const m = mesh(geo, id === sel ? 0xffa63d : color, opacity), x = o.x - W / 2, z = H / 2 - o.y, y = o.level || 0;
        m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.userData.id = id; items.add(m);
        if (y) items.add(line([[x, 0, z], [x, y, z]]));
        return m;
      };
      doc.zones.forEach((z, i) => place(z, 'z' + i, box, STS.data.teamColors[i], 0.2, z.w, 4, z.h));
      doc.items.forEach((o, i) => {
        const id = 'i' + i, s = o.size;
        if (o.kind === 'object') { const m = place(o, id, objectGeo, COLORS[o.look], o.look === 'ice' ? 0.8 : 1, s, s, s); m.userData.rock = true; if (o.look === 'glow') m.material.emissive.set(0x8a3300); return; }
        if (o.kind === 'gas') {
          place(o, id, ball, 0x4fa89a, 0.15 + 0.3 * o.intensity, s, s * 0.3, s);
          for (let k = 0; k < 5; k++) { const p = mesh(ball, 0x7fd6c8, 0.12 * o.intensity); p.position.set(o.x - W / 2 + Math.cos(k * 2.4) * s * 0.25, o.level, H / 2 - o.y + Math.sin(k * 2.4) * s * 0.25); p.scale.set(s * 0.55, s * 0.22, s * 0.55); items.add(p); }
          return;
        }
        if (o.kind === 'explosion' || o.kind === 'wave') {
          const boom = o.kind === 'explosion';
          place(o, id, ball, boom ? 0x4f8dff : 0xd7e6ff, 0.45, boom ? s : 150, boom ? s : 150, boom ? s : 150);
          items.add(line(Array.from({ length: 65 }, (_, k) => [o.x - W / 2 + Math.cos(k / 32 * Math.PI) * o.radius, o.level, H / 2 - o.y + Math.sin(k / 32 * Math.PI) * o.radius])));
          return;
        }
        if (o.kind === 'flyby') {                                   // the disc is the logical area; the line is its path
          const m = place(o, id, disc, 0xd9a35b, 0.2, s, 4, s), far = o.through ? 4 : 1;
          m.userData.flyby = i;
          items.add(line([[o.x - W / 2, o.level, H / 2 - o.y], [o.x - W / 2 + (o.toX - o.x) * far, o.level, H / 2 - o.y - (o.toY - o.y) * far]]));
          return;
        }
        place(o, id, o.shape === 'round' ? disc : box, 0xc2b59b, 0.14, s, 4, s);
      });
      (doc.ships || []).forEach((t, i) => {
        const id = 's' + i, color = STS.data.teamColors[t.team], hull = mesh(hullGeo(t), color, 1);
        place(t, id, disc, color, 0.25, 90, 2, 90);                 // a marker that is easy to press at any zoom
        hull.position.set(t.x - W / 2, 0, H / 2 - t.y); hull.rotation.y = t.heading * Math.PI / 180 + Math.PI / 2; hull.userData.id = id; items.add(hull);
      });
      const areas = doc.items.map((o, i) => o.kind === 'field' ? STS.mapdef.fieldArea(o, i) : null).filter(Boolean), key = JSON.stringify(areas);
      if (key !== built) { built = key; ast.build(areas); }
      rocks.position.set(-W / 2, 0, H / 2);
      fx.sync(doc);
      // arrows on the selected item: they point towards the middle of the map, where there is room
      const o = api.item(), len = dist * 0.09;
      if (!o || api.locked()) return render();
      const zone = o.w !== undefined, sizing = api.mode() === 'size';
      const tall = o.kind === 'object' ? o.size : o.kind === 'gas' ? o.size * 0.3 : 4;
      const half = { x: (zone ? o.w : o.size || 150) / 2, y: (zone ? o.h : o.size || 150) / 2, level: tall / 2 };
      for (const axis of ['x', 'level', 'y']) {
        if (axis === 'level' && (!('level' in o) || (sizing && o.kind !== 'object'))) continue;
        if (sizing && !zone && o.size === undefined) continue;
        const dir = axis === 'x' ? (o.x > W / 2 ? -1 : 1) : axis === 'y' ? (o.y > H / 2 ? -1 : 1) : 1;
        const v = new T.Vector3(axis === 'x' ? dir : 0, axis === 'level' ? 1 : 0, axis === 'y' ? -dir : 0);
        const from = new T.Vector3(o.x - W / 2, o.level || 0, H / 2 - o.y).addScaledVector(v, half[axis]);
        const color = axis === 'x' ? 0xff5c50 : axis === 'y' ? 0x4f8dff : 0x5fd66f;
        const arrow = new T.ArrowHelper(v, from, len, color, len * 0.35, len * 0.22);
        const hit = new T.Mesh(grip, new T.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
        hit.scale.set(len, len, len); hit.position.y = len / 2; hit.userData = { axis, dir, from, v };
        arrow.traverse(n => { if (n.material) { n.material.depthTest = false; n.material.transparent = true; n.renderOrder = 2; } });
        arrow.add(hit); arrows.add(arrow);
      }
      render();
    }
    /** Distance along the line (origin o, unit direction a) of its point nearest the mouse ray; null when looking straight along it. */
    const along = (o, a) => {
      const d = ray.ray.direction, w = o.clone().sub(ray.ray.origin), k = a.dot(d), den = 1 - k * k;
      return den < 0.02 ? null : (k * d.dot(w) - a.dot(w)) / den;
    };
    const el = renderer.domElement;
    const aim = e => { const r = el.getBoundingClientRect(); ray.setFromCamera({ x: (e.clientX - r.left) / r.width * 2 - 1, y: 1 - (e.clientY - r.top) / r.height * 2 }, cam); };
    const planeAt = (point, up) => new T.Plane().setFromNormalAndCoplanarPoint(up ? new T.Vector3(Math.sin(yaw), 0, Math.cos(yaw)) : new T.Vector3(0, 1, 0), point);
    const start = () => Object.assign({}, api.item());
    el.addEventListener('pointerdown', e => {
      if (e.button !== 0 || drag) return;
      el.setPointerCapture(e.pointerId); scene.updateMatrixWorld(); aim(e);
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, far: 0, before: JSON.stringify(api.doc()) };
      const handle = ray.intersectObjects(arrows.children, true).find(o => o.object.userData.axis);
      if (handle) { const u = handle.object.userData; Object.assign(drag, u, { kind: api.mode() === 'size' ? 'size' : 'slide', t0: along(u.from, u.v), start: start() }); return; }
      const under = ray.intersectObjects(items.children, false).filter(o => o.object.userData.id), mine = o => o.object.userData.id === api.selected(), item = o => o.object.userData.id[0] !== 'z';
      const hit = under.find(o => item(o) && mine(o)) || under.find(item) || under.find(mine) || under[0];   // items before the zones under them
      if (!hit) { drag.kind = 'turn'; return; }
      api.select(hit.object.userData.id);
      if (api.mode() === 'move' && !api.locked()) Object.assign(drag, { kind: 'move', point: hit.point.clone(), start: start() });
    });
    el.addEventListener('pointermove', e => {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      drag.x = e.clientX; drag.y = e.clientY; drag.far += Math.abs(dx) + Math.abs(dy);
      if (drag.kind === 'turn') { yaw -= dx * 0.01; pitch = Math.max(0.05, Math.min(1.55, pitch + dy * 0.01)); return render(); }
      if (!drag.kind || drag.far < 5) return;
      aim(e);
      if (drag.kind === 'move') {
        const up = e.shiftKey && drag.start.level !== undefined;       // Shift: up and down, as on the Ships tab
        if (!drag.plane || drag.up !== up) Object.assign(drag, { up, plane: planeAt(drag.point, up), origin: start(), anchor: null });
        const p = ray.ray.intersectPlane(drag.plane, new T.Vector3());
        if (!p) return;
        if (!drag.anchor) { drag.anchor = p; return; }
        api.move(drag.origin, up ? { level: p.y - drag.anchor.y } : { x: p.x - drag.anchor.x, y: drag.anchor.z - p.z });
        return;
      }
      const t = along(drag.from, drag.v);
      if (t === null || drag.t0 === null) return;
      if (drag.kind === 'size') api.resize(drag.start, drag.axis, drag.dir, t - drag.t0);
      else api.move(drag.start, { [drag.axis]: (t - drag.t0) * (drag.axis === 'level' ? 1 : drag.dir) });
    });
    const up = e => { if (!drag || e.pointerId !== drag.id) return; const d = drag; drag = null; if (d.kind !== 'turn') api.finish(d.before); else if (d.far < 5 && e.type === 'pointerup') api.select(null); };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    el.addEventListener('wheel', e => { e.preventDefault(); dist = Math.max(200, Math.min(80000, dist * (e.deltaY > 0 ? 1.1 : 0.9))); draw(api.doc(), api.selected()); }, { passive: false });
    stage.append(el, h('p', { class: 'ctor-hint' }, 'Move: drag an item (Shift for up and down) or an arrow. Size: drag an arrow. Drag empty space to turn. The outline is the zero level.'));
    const watch = new ResizeObserver(() => { const w = stage.clientWidth, ht = stage.clientHeight; if (w && ht) { renderer.setSize(w, ht, false); cam.aspect = w / ht; cam.updateProjectionMatrix(); render(); } });
    watch.observe(stage);
    return { draw, reset() { fx.reset(api.doc(), Number(api.selected().slice(1))); }, play() { fx.play(api.doc(), Number(api.selected().slice(1))); }, frame() { dist = Math.max(W, H) * 1.25; draw(api.doc(), api.selected()); }, dispose() { watch.disconnect(); fx.dispose(); clear(); ast.dispose(); soft.dispose(); [box, disc, objectGeo, ball, grip, ...Object.values(hulls)].forEach(g => g.dispose()); renderer.dispose(); renderer.forceContextLoss(); } };
  }
})();
