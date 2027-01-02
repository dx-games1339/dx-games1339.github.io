/* The build grid in the craft console (docs/COMBAT-UI-PLAN.md 3.4): one tile per installed part in an Exterior and an Interior row,
   as wide as the slots it takes, with the free slots as empty outlines. Parts and their state come from STS.sim.combatView.components,
   stats from STS.data.equipment (read when a tooltip opens, so Game Balance edits show). Tiles are built when the craft or its
   equipment changes and updated in place after that, so focus and an open tooltip stay.

   STS.ui.createComponentGrid({ teamName(team), edit | null, open(craftId, byKey) }) -> { el, update(world, craft | undefined) }     hidden without a craft
   Each tile carries data-part (the weapon, converter or shield part id) to link it with its weapon row (step 8).

   STS.ui.createGearEditor({ add(id), remove(index), setGroup?(index, number) }) -> { el, update(hull, equipment, groups?) }
   The same grid for the Constructor, where a press on an installed tile removes the part, plus a plate with one tile per item
   in STS.data.equipment that adds it. With setGroup the editor also lists the weapons by group, each with a dropdown to move it;
   groups is what STS.rules.weaponGroups reads. hull: anything with `slots`. After add or remove the caller calls update again. */
(function () {
  'use strict';
  const { h } = STS.ui;

  const ZONES = [['exterior', 'Exterior'], ['interior', 'Interior']];
  // short codes of the other parts, by the id without its tier; anything new falls back to the start of its name. Weapons: STS.rules.weaponCode
  const CODES = { shield: 'SHD', reactor: 'RCT', battery: 'BAT', energy_converter: 'CNV', hangar: 'HGR', mount_socket: 'MNT', rapidfire_socket: 'RPD', sniper_socket: 'SNP' };
  const WORD = { on: '', off: 'off', switchingOn: 'on', switchingOff: 'off', held: '', lost: 'lost' };

  const num = x => String(Math.round(x * 100) / 100);
  const STRIPES = 10;                                       // weapon group colours in main.css, repeated after that
  /** The data-stripe of a weapon group number: the same colour wherever the group is shown. */
  STS.ui.groupStripe = number => String((number - 1) % STRIPES);
  const stripe = (el, number) => { if (number) el.dataset.stripe = STS.ui.groupStripe(number); else delete el.dataset.stripe; };
  const percent = x => num(x * 100) + '%';
  const with_ = unit => x => num(x) + unit;
  // label and format per stat, in the order shown; a stat that is not listed here is shown under its own name
  const STATS = {
    impact: ['Impact', num], integrity: ['Shield points', num],
    preferredRange: ['Preferred range', with_(' u')], maxRange: ['Maximum range', with_(' u')], range: ['Range', with_(' u')],
    aimTime: ['Aim time', with_(' s')], aimVariation: ['Aim variation', x => '\u00b1' + percent(x)], chargeTime: ['Charge time', with_(' s')], chargeRate: ['Charge energy', with_('/s')], cooldown: ['Cooldown', with_(' s')],
    shotEnergy: ['Energy per shot', num], energyUpkeep: ['Upkeep', with_('/s')], regenEnergy: ['Regen energy', with_('/s')],
    energyMax: ['Capacity added', num], generation: ['Generation', with_('/s')], transferRate: ['Transfer', with_('/s')],
    speedBase: ['Shot speed', x => (x === 0 ? 'Instant' : num(x) + ' u/s')],
    preferredVisibility: ['Preferred visibility', num], visibilityGain: ['Visibility per shot', x => '+' + num(x)],
    powerOnTime: ['Power on time', with_(' s')], powerOffTime: ['Power off time', with_(' s')],
    space: ['Space', num], deploySpeed: ['Speed', with_(' per cycle')], cycle: ['Cycle', with_(' s')], energyRate: ['Energy while working', with_('/s')],
    slots: ['Slots', num], cost: ['Cost', num]
  };
  // not stats: names, placement, and what only the view reads (catalog.js)
  const HIDDEN = ['id', 'type', 'kind', 'zone', 'name', 'look', 'missRays', 'missSpread', 'split', 'gives'];
  const HIGHER_BETTER = ['impact', 'preferredRange', 'maxRange'];          // of the stats a socket can change; for the rest lower is better

  const tierOf = id => (/^c(\d+)_/.exec(id) || [])[1] || '';
  const codeOf = def => CODES[def.id.replace(/^c\d+_/, '')] || def.name.replace(/^C\d+ /, '').slice(0, 3).toUpperCase();
  const spaced = key => key.replace(/([A-Z])/g, ' $1').toLowerCase().replace(/^./, x => x.toUpperCase());

  function statRows(def, base) {
    const keys = Object.keys(STATS).filter(k => k in def).concat(Object.keys(def).filter(k => !(k in STATS) && !HIDDEN.includes(k)));
    return keys.map(k => {
      const [label, format] = STATS[k] || [spaced(k), v => typeof v === 'number' ? num(v) : String(v)];
      const change = base && def[k] !== base[k] ? ((def[k] > base[k]) === HIGHER_BETTER.includes(k) ? 'stat-up' : 'stat-down') : null;
      return h('div', null, h('dt', null, label), h('dd', change ? { class: change } : null, format(def[k])));
    });
  }

  // what every tile and tooltip is made of, so that the battle and the Constructor show a part the same way
  const splitText = def => def.split.exterior + ' exterior and ' + def.split.interior + ' interior';
  const slotText = (def, zoneName) => def.zone === 'split' ? 'Takes ' + splitText(def) + ' slots'
    : zoneName + ' slot' + (def.slots > 1 ? 's' : '') + (def.zone === 'any' ? ' (fits either)' : ' (interior only)');
  /** The socket's name in place of the slot text; its details show on hover or focus. */
  const socketName = key => { const e = STS.data.socketEffects[key];
    return h('span', { class: 'sock-name', tabindex: '0', 'data-sock': key }, e.name, h('span', { class: 'sock-info' }, e.text)); };
  const tipContent = (title, state, slot, def, sections, socket) => {
    const shown = socket && def.type === 'weapon' ? STS.rules.weaponDef({ type: def.id, socket }) : def;
    return [h('b', null, title), h('div', { class: 'tip-state' }, state), h('div', { class: 'tip-slot' }, socket ? socketName(socket) : slot),
      ...(sections || []), h('dl', { class: 'tip-stats' }, statRows(shown, shown !== def && def))];
  };
  /** The half-outline of a weapon in a socket (main.css). */
  const outline = (el, def, socket) => { if (socket && def.type === 'weapon') el.dataset.sock = socket; else delete el.dataset.sock; };
  function face() {
    const code = h('b'), tier = h('small');
    return { code, tier, el: h('span', { class: 'part-code', 'aria-hidden': 'true' }, code, tier),
      show(def) {
        const weapon = def.type === 'weapon' ? STS.rules.weaponCode(def, STS.data.weapons) : '';       // already names the class
        code.textContent = weapon || codeOf(def); tier.textContent = weapon ? '' : tierOf(def.id);
      } };
  }
  /** Asks where a part goes, when there is more than one place for it; with one, picks it at once. */
  STS.ui.choosePlace = function (hull, ids, chosen, id, pick) {
    const options = STS.rules.slotOptions(hull, ids, chosen, id);
    if (options.length < 2) { pick(options[0]); return; }          // none: only for a craft still arranged automatically
    const def = STS.data.equipment[id], rows = STS.rules.slotRows(hull, ids, chosen);
    const close = () => { dialog.close(); dialog.remove(); };
    const dialog = h('dialog', { class: 'place-pick', 'aria-label': 'Choose slots for ' + def.name },
      h('h3', null, 'Install ' + def.name), h('p', { class: 'ctor-label' }, 'Choose which slots it takes.'),
      options.map(p => { const r = rows.find(x => x.key === p), effect = STS.data.socketEffects[p];
        return h('button', { type: 'button', class: 'btn place-option', 'data-sock': effect ? p : null, onclick: () => { close(); pick(p); } },
          h('b', null, r.name), h('small', null, (r.size - r.used) + ' of ' + r.size + ' free'),
          effect && def.type === 'weapon' ? h('small', null, effect.text) : null); }),
      h('button', { type: 'button', class: 'btn-link', onclick: close }, 'Cancel'));
    dialog.addEventListener('cancel', e => { e.preventDefault(); close(); });
    dialog.addEventListener('keydown', e => e.stopPropagation());
    dialog.addEventListener('click', e => { if (e.target === dialog) close(); });
    STS.ui.tooltip.hide();
    document.body.append(dialog);
    dialog.showModal();
  };
  function zoneRows(list = ZONES) {
    return list.map(([zone, name]) => {
      const count = h('span', { class: 'build-count' }), slots = h('div', { class: 'build-slots' });
      const el = h('div', { class: 'build-zone', role: 'group', 'aria-label': name + ' slots' }, h('div', { class: 'build-head' }, h('h3', null, name), count), slots);
      return { zone, name, el, count, slots };
    });
  }
  /** One row: the installed tiles, then the free slots as empty outlines. */
  function fillRow(r, list, used, size) {
    for (let i = used; i < size; i++) list.push(h('span', { class: 'part-free', 'aria-hidden': 'true' }));
    r.count.textContent = used + ' of ' + size + ' used';
    r.slots.replaceChildren(...list);
  }

  function stateText(c, part, offline) {
    if (part.state === 'lost') return 'Lost: the craft is ' + (c.condition === 'destroyed' ? 'destroyed' : c.condition === 'bloom' ? (c.harm ? c.harm + ', ' : '') + 'in reactor bloom' : c.condition);
    if (part.state === 'off') return 'Switched off';
    if (part.state === 'held') return 'Unusable while the power preset is applied, ' + part.switchSeconds + ' s left';
    if (part.state === 'switchingOn') return 'Switching on, ' + part.switchSeconds + ' s left';
    if (part.state === 'switchingOff') return 'Switching off, ' + part.switchSeconds + ' s left';
    return offline ? 'On, but the craft is offline' : 'On';
  }

  STS.ui.createComponentGrid = function ({ teamName, edit, open }) {
    const rows = zoneRows();
    const el = h('div', { class: 'build', role: 'group', 'aria-label': 'Build' }, rows.map(r => r.el));
    el.hidden = true;
    let tiles = [], built = '';

    function tile(index, zoneName, interactive) {
      const code = face(), word = h('span', { class: 'part-state' });
      const button = h('button', { type: 'button', class: 'part' }, code.el, word);
      const t = { index, zoneName, button, code, word, part: null, def: null, group: '', text: '', shown: '', bay: interactive ? STS.ui.createHangarSections(teamName, edit, open) : null };
      t.detach = STS.ui.tooltip.attach(button, () => tipContent(t.def.name + (t.group ? ' \u00b7 ' + t.group : ''), t.text, slotText(t.def, t.zoneName), t.def, t.bay && t.bay.els, t.part.socket), { interactive });
      return t;
    }

    function build(view) {
      tiles.forEach(t => t.detach());
      tiles = [];
      for (const r of rows) {
        const { size, used } = view.slots[r.zone];
        const list = [];
        view.parts.forEach((p, i) => {
          if (p.zone !== r.zone) return;
          const t = tile(i, r.name, STS.data.equipment[p.equipId].kind === 'hangar');
          t.button.style.setProperty('--w', p.width);
          if (p.partId) t.button.dataset.part = p.partId;
          tiles.push(t); list.push(t.button);
        });
        fillRow(r, list, used, size);
      }
    }

    function update(world, c) {
      el.hidden = !c;
      if (!c) return;
      const view = STS.sim.combatView.components(world, c);
      const key = [c.id, view.slots.exterior.size, view.slots.interior.size, ...view.parts.map(p => p.equipId + ':' + p.zone + ':' + p.socket)].join();
      if (key !== built) { built = key; build(view); }
      const groups = new Map(STS.mind.groupsOf(c).flatMap(g => g.devices.map(d => [d.id, g.id])));
      const bays = new Map(STS.sim.combatView.hangars(world, c).map(v => [v.id, v]));
      for (const v of bays.values()) groups.set(v.id, v.group);
      const offline = c.condition !== 'destroyed' && STS.sim.isOffline(world, c);
      for (const t of tiles) {
        const part = view.parts[t.index], def = STS.data.equipment[part.equipId];
        t.part = part; t.def = def; t.group = groups.get(part.partId) || '';
        t.text = stateText(c, part, offline);
        if (t.bay && t.bay.update(bays.get(part.partId), c.team)) STS.ui.tooltip.refresh(t.button);
        const shown = t.group + '|' + t.text;
        if (shown === t.shown) continue;
        t.shown = shown;
        t.code.show(def);
        outline(t.button, def, part.socket);
        stripe(t.button, (def.type === 'weapon' || def.kind === 'hangar') && t.group ? Number(t.group.slice(1)) : 0);
        t.word.textContent = WORD[part.state] + (part.switchSeconds !== null ? ' ' + part.switchSeconds + 's' : '');
        t.button.dataset.state = part.state.startsWith('switching') || part.state === 'held' ? 'switching' : part.state;
        t.button.setAttribute('aria-label', [def.name, t.group, t.zoneName.toLowerCase(), t.text].filter(Boolean).join(', '));
        STS.ui.tooltip.refresh(t.button);
      }
    }
    return { el, update };
  };

  STS.ui.createGearEditor = function (on) {
    const rows = zoneRows();
    let detach = [];
    /** A rebuilt editor loses the keyboard focus; a press made by key (detail 0) gets it back. */
    const press = (e, button, act) => {
      const byKey = e.detail === 0, row = button.parentElement, at = row && Array.from(row.children).indexOf(button);
      act();
      if (!byKey) return;
      if (button.isConnected) button.focus({ preventScroll: true });
      else {
        const next = row.children[at] && row.children[at].matches('button') ? row.children[at] : plate.firstChild;
        next.focus({ preventScroll: true });
      }
    };

    // the plate: built once, only the "does it fit" mark changes
    let slots = null, gear = [], ship = null, chosen;
    const items = Object.keys(STS.data.equipment).map(id => {
      const code = face(), button = h('button', { type: 'button', class: 'part', 'data-add': id }, code.el);
      const item = { id, button, fits: true };
      code.show(STS.data.equipment[id]);
      button.style.setProperty('--w', STS.data.equipment[id].slots);
      button.addEventListener('click', e => { if (!item.fits) return;
        const byKey = e.detail === 0, now = STS.rules.settledPlaces(ship, gear, chosen);
        STS.ui.choosePlace(ship, gear, chosen, id, p => { on.add(id, now.concat(p)); if (byKey) button.focus({ preventScroll: true }); });
      });
      if (STS.data.equipment[id].zone === 'split') button.style.setProperty('--w', 4);       // its wider tile: the plate is not a slot row
      STS.ui.tooltip.attach(button, () => {
        const def = STS.data.equipment[id];
        return tipContent(def.name, item.fits ? 'Press to add' : ship && STS.rules.slotOptions(ship, gear, chosen, id).length ? 'Deselect the preset to add parts' : 'Does not fit the free slots',
          def.zone === 'split' ? slotText(def) : def.zone === 'any' ? 'Takes ' + def.slots + ' exterior or interior' : 'Takes ' + def.slots + ' interior only', def);
      }, { beside: true, action: true });
      return item;
    });
    const plate = h('div', { class: 'build-slots gear-plate', role: 'group', 'aria-label': 'Add equipment' }, items.map(i => i.button));
    const note = h('p', { class: 'ctor-label' }), groupList = h('div', { class: 'wgroups' });
    const groupBox = on.setGroup && h('div', { role: 'group', 'aria-label': 'Weapon groups' },
      h('div', { class: 'build-head' }, h('h3', null, 'Weapon groups')), groupList);
    const zoneBox = h('div', { class: 'gear-zones' }, rows.map(r => r.el));
    const made = Object.fromEntries(rows.map(r => [r.zone, r]));              // rows are reused, so that keyboard focus can return to one
    const el = h('div', { class: 'build gear', role: 'group', 'aria-label': 'Equipment' }, zoneBox,
      h('div', null, h('div', { class: 'build-head' }, h('h3', null, 'Add equipment')), plate), groupBox || note);
    STS.ui.linkParts(el);                                                     // the two tiles of a split item light up together

    /** The weapons under their group, each with the group it can be moved to. */
    function showGroups(numbers) {
      const weapons = gear.map((id, index) => ({ def: STS.data.equipment[id], index, number: numbers[index] })).filter(w => w.number);
      const used = [...new Set(weapons.map(w => w.number))].sort((a, b) => a - b);
      let free = 1;
      while (used.includes(free)) free++;
      const row = w => {
        const code = face(), icon = h('span', { class: 'part' }, code.el);
        code.show(w.def); stripe(icon, w.number);
        const shared = weapons.some(o => o !== w && o.number === w.number);    // alone, a new group would change nothing
        const select = h('select', { 'data-index': String(w.index), 'aria-label': 'Group of ' + w.def.name + ', weapon ' + (weapons.indexOf(w) + 1),
          onchange: () => {
            on.setGroup(w.index, Number(select.value));
            const next = groupList.querySelector('select[data-index="' + w.index + '"]');     // the list was rebuilt
            if (next) next.focus({ preventScroll: true });
          } },
          used.map(n => h('option', { value: String(n) }, 'Group ' + n)),
          shared ? h('option', { value: String(free) }, 'New group (' + free + ')') : '');
        select.value = String(w.number);
        return h('div', { class: 'wgroup-row' }, icon, h('span', { class: 'wgroup-name' }, w.def.name), select);
      };
      groupList.replaceChildren(...used.map(n => h('div', { class: 'wgroup', 'data-stripe': STS.ui.groupStripe(n) },
        h('h4', null, 'Group ' + n), weapons.filter(w => w.number === n).map(row))));
      if (!used.length) groupList.replaceChildren(h('p', { class: 'ctor-label' }, 'Add a weapon to set up groups.'));
    }

    /** power: a power preset being set up (true, false or null per item), or nothing while the loadout is edited. In preset mode a
        press switches a part (on.toggle) and nothing can be added, removed or regrouped. */
    function update(hull, equipment, groups, placement, power) {
      slots = hull.slots; gear = equipment; ship = hull; chosen = placement;
      const place = STS.rules.placeSlots(hull, gear, chosen), numbers = STS.rules.weaponGroups(gear, groups);
      detach.forEach(f => f()); detach = [];
      // a row per kind of slot, a socket's own slots apart from the plain exterior
      const counts = STS.rules.slotRows(hull, gear, chosen), shown = counts.map(c => made[c.key] || (made[c.key] = zoneRows([[c.key, c.name]])[0]));
      zoneBox.replaceChildren(...shown.map(r => r.el));
      for (const r of shown) {
        const list = [], kind = r.zone === 'interior' ? 'interior' : 'exterior', count = counts.find(c => c.key === r.zone);
        gear.forEach((id, index) => {
          const split = place.zones[index] === 'split';                       // a tile in each row; either removes the item
          const at = place.socks[index] || (place.zones[index] === 'interior' ? 'interior' : 'exterior');
          if (split ? r.zone !== 'interior' && r.zone !== (place.socks[index] || 'exterior') : at !== r.zone) return;
          const def = STS.data.equipment[id], code = face();
          const state = power && power[index] !== null ? (power[index] ? 'on' : 'off') : null;
          const button = h('button', { type: 'button', class: 'part' + (power ? '' : ' part-remove'), 'data-equip': id, 'data-part': split ? 'split-' + index : null,
            'aria-label': 'Remove ' + def.name + ', ' + (split ? splitText(def) : r.name),
            onclick: e => { if (!power) press(e, button, () => on.remove(index)); else if (state) press(e, button, () => on.toggle(index)); } }, code.el,
            state ? h('span', { class: 'part-state' }, state) : null);
          if (state) button.dataset.power = state;
          code.show(def);
          outline(button, def, place.socks[index]);
          button.style.setProperty('--w', split ? def.split[kind] : def.slots);
          if (on.setGroup && numbers[index]) { stripe(button, numbers[index]); button.setAttribute('aria-label', 'Remove ' + def.name + ', group ' + numbers[index] + ', ' + r.name); }
          if (power) {
            button.setAttribute('aria-label', def.name + ', ' + r.name + ', ' + (state ? 'powered ' + state : 'always on'));
            if (state) button.setAttribute('aria-pressed', String(state === 'on')); else button.setAttribute('aria-disabled', 'true');
          }
          detach.push(STS.ui.tooltip.attach(button, () => tipContent(def.name, !power ? 'Press to remove' : state ? 'Powered ' + state + ': press to switch' : 'Always on', slotText(def, r.name), def, null, place.socks[index]), { beside: true, action: true }));
          list.push(button);
        });
        fillRow(r, list, count.used, count.size);
      }
      let blocked = false;
      for (const item of items) {
        const def = STS.data.equipment[item.id];
        const room = STS.rules.slotOptions(ship, gear, chosen, item.id).length > 0;
        item.fits = room && !power;
        blocked = blocked || !room;
        item.button.setAttribute('aria-disabled', String(!item.fits));
        item.button.setAttribute('aria-label', 'Add ' + def.name + ', ' + (def.zone === 'split' ? splitText(def) + ' slots' : def.slots + ' slot' + (def.slots > 1 ? 's' : '')) + (item.fits ? '' : ', does not fit'));
        STS.ui.tooltip.refresh(item.button);
      }
      if (on.setGroup) showGroups(numbers);
      for (const select of groupList.querySelectorAll('select')) select.disabled = !!power;
      note.textContent = power ? 'Press a part to switch it. Deselect the preset to edit the loadout.' : 'Press an installed part to remove it.' + (blocked ? ' Faded parts do not fit the free slots.' : '');
    }
    return { el, update };
  };
})();
