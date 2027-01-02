/* Constructor, Ship loadout: the Equip and Create sub tabs. Create is the loadout builder (constructorLoadout.js); Equip fits
   out an existing hull. STS.ui.loadoutTab(body, store, open) -> unmount.  STS.ui.shipFigures(hullId, equipment) -> stats and cost. */
(function () {
  'use strict';
  const { h } = STS.ui;
  const num = x => String(Math.round(x * 100) / 100);

  STS.ui.shipFigures = (hullId, equipment, placement) => {
    const D = STS.data, hull = D.hulls[hullId], parts = equipment.map(id => D.equipment[id]);
    const e = STS.rules.energyStats(hull, equipment, placement), shield = STS.rules.stackShields(parts.filter(p => p.type === 'shield')).max;
    return {
      hull: num(hull.integrity), shield: num(shield), capacity: num(e.energyMax), generation: num(e.generation) + '/s',
      still: num(e.upkeepStill) + '/s', moving: num(e.upkeepMoving) + '/s', working: e.workingUse ? '+' + num(e.workingUse) + '/s' : null, cost: parts.reduce((sum, p) => sum + p.cost, hull.cost)
    };
  };

  function equipView(body, state) {
    const D = STS.data;
    const eq = state.equip || (state.equip = { name: '', hull: Object.keys(D.hulls)[0], equipment: [], groups: [], config: STS.fleet.defaultConfig() });
    const count = D.rules.energy.presetCount;
    if (!eq.presets) eq.presets = Array(count).fill(null);
    if (eq.preset === undefined) eq.preset = null;                 // the selected preset; null: the loadout is being edited
    const msg = h('p', { class: 'ctor-msg', role: 'status' });
    const set = patch => { Object.assign(eq, patch); refresh(); };
    const setConfig = patch => set({ config: Object.assign({}, eq.config, patch) });
    /** Parts that do not fit the new hull are taken off, and said so. */
    const pickHull = id => {
      const kept = [], keep = [], groups = [], placement = [], now = STS.rules.settledPlaces(D.hulls[eq.hull], eq.equipment, eq.placement);
      eq.equipment.forEach((part, i) => {
        if (STS.rules.equipmentFits(D.hulls[id].slots, kept.concat(part), placement.concat(now[i]))) { kept.push(part); keep.push(i); placement.push(now[i]); groups.push(eq.groups[i] || 0); }
      });
      const gone = eq.equipment.length - kept.length;
      msg.textContent = gone ? gone + ' part(s) did not fit and were removed.' : '';
      set({ hull: id, equipment: kept, presets: STS.rules.presetsAfterKeep(eq.presets, keep), placement, groups: STS.rules.weaponGroups(kept, groups) });
    };
    const hull = h('select', { class: 'equip-hull', onchange: () => pickHull(hull.value) }, Object.entries(D.hulls).map(([id, q]) => h('option', { value: id }, q.name)));
    const name = h('input', { type: 'text', class: 'equip-name', maxlength: '60', onchange: () => set({ name: name.value.trim() }) });
    const exportJson = () => {
      let doc;
      try { doc = STS.blueprint.make('preset', name.value.trim() || D.hulls[eq.hull].name, { hull: eq.hull, equipment: eq.equipment, placement: eq.placement, weaponGroups: eq.groups, powerPresets: eq.presets, config: eq.config }); }
      catch (e) { msg.textContent = e.message; return; }
      const url = URL.createObjectURL(new Blob([JSON.stringify(doc, null, 2) + '\n'], { type: 'application/json' }));
      const a = h('a', { href: url, download: (doc.name.replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'ship') + '.json' });
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    };
    const stats = h('dl', { class: 'equip-stats' });
    const role = h('select', { onchange: () => setConfig({ role: role.value }) });
    const values = Object.entries(D.decisions.craftValues).map(([key, v]) => {
      const slider = v.min === 0 && v.max === 3;                    // the behaviour settings; the rest are typed
      const shown = h('output');
      const input = h('input', { type: slider ? 'range' : 'number', 'data-value': key, min: String(v.min), max: String(v.max), step: String(v.step),
        title: v.min + ' to ' + v.max,
        oninput: () => { if (slider) shown.textContent = input.value; },
        onchange: () => {
          const next = Object.assign({}, eq.config, { [key]: input.value === '' ? NaN : Number(input.value) });
          if (STS.fleet.validateConfig(next).errors[key]) refresh(); else set({ config: next });
        } });
      const node = h('label', { class: slider ? 'equip-slider' : 'equip-number' }, h('span', null, v.label), input, slider ? shown : '');
      return { key, slider, input, shown, node };
    });
    const warnings = h('div');
    const gear = STS.ui.createGearEditor({
      add: (id, placement) => { const equipment = eq.equipment.concat(id); set({ equipment, placement, presets: STS.rules.presetsAfterAdd(eq.presets, equipment), groups: STS.rules.weaponGroups(equipment, eq.groups.concat(0)) }); },
      remove: i => { const keep = STS.rules.keptAfterRemoval(eq.hull, eq.equipment, i, eq.placement), now = STS.rules.settledPlaces(eq.hull, eq.equipment, eq.placement); set({ presets: STS.rules.presetsAfterKeep(eq.presets, keep), placement: keep.map(k => now[k]), equipment: keep.map(k => eq.equipment[k]), groups: keep.map(k => eq.groups[k]) }); },
      toggle: i => {                                                // the first press records an empty preset
        const presets = eq.presets.slice(), next = (presets[eq.preset] || STS.rules.blankPreset(eq.equipment)).slice();
        next[i] = !next[i]; presets[eq.preset] = next; set({ presets });
      },
      setGroup: (i, number) => { const groups = STS.rules.weaponGroups(eq.equipment, eq.groups); groups[i] = number; set({ groups }); }
    });
    const presetButtons = Array.from({ length: count }, (_, k) => h('button', { type: 'button', class: 'btn btn-sm',
      onclick: () => set({ preset: eq.preset === k ? null : k }) }));
    body.classList.add('equip');
    body.append(
      h('div', { class: 'ctor-panel equip-presets', role: 'group', 'aria-label': 'Power presets' }, h('h2', null, 'Power presets'), presetButtons),
      h('div', { class: 'ctor-panel equip-plate' }, h('h2', null, 'Slots and equipment'), warnings, gear.el),
      h('div', { class: 'ctor-panel' }, h('label', null, 'Ship name', name), h('label', null, 'Hull', hull),
        h('button', { type: 'button', class: 'btn btn-sm btn-primary', onclick: exportJson }, 'Export JSON'), msg, stats),
      h('div', { class: 'ctor-panel equip-behaviour' }, values.filter(v => v.slider).map(v => v.node),
        h('label', null, 'Role', role),
        h('button', { type: 'button', class: 'btn btn-sm', onclick: () => STS.ui.roleEditor({ title: 'Role constants: ' + (eq.name || D.hulls[eq.hull].name),
          get: () => eq.config, set: config => set({ config }) }) }, 'Role constants'),
        values.filter(v => !v.slider).map(v => v.node)));

    const row = (label, value) => [h('dt', null, label), h('dd', null, value)];
    function refresh() {
      hull.value = eq.hull; name.value = eq.name; name.placeholder = D.hulls[eq.hull].name;
      const f = STS.ui.shipFigures(eq.hull, eq.equipment, eq.placement);
      stats.replaceChildren(...[row('Hull', f.hull), row('Shield', f.shield), h('dt', { class: 'equip-group' }, 'Energy'),
        h('div', { class: 'equip-sub' }, row('Capacity', f.capacity), row('Generation', f.generation),
          h('dt', { class: 'equip-group' }, 'Upkeep'), h('div', { class: 'equip-sub' }, row('Still', f.still), row('Moving', f.moving), f.working ? row('Hangars working', f.working) : [])),
        row('Total cost', String(f.cost))].flat());
      role.replaceChildren(...STS.fleet.readyRoles().map(r => h('option', { value: r.id }, r.name)));
      role.value = eq.config.role;
      for (const v of values) { v.input.value = STS.fleet.valueOf(eq.config, v.key); v.shown.textContent = v.input.value; }
      warnings.replaceChildren(...STS.fleet.roleWarnings(eq).map(t => h('p', { class: 'ctor-label' }, 'This ship ' + t + '.')));
      presetButtons.forEach((b, k) => {
        b.textContent = 'Power Preset ' + (k + 1) + (k === 0 || eq.presets[k] ? '' : ' (empty)');
        b.setAttribute('aria-pressed', String(eq.preset === k));
      });
      hull.disabled = eq.preset !== null;
      gear.update(D.hulls[eq.hull], eq.equipment, eq.groups, eq.placement,
        eq.preset === null ? null : eq.presets[eq.preset] || STS.rules.blankPreset(eq.equipment));
    }
    refresh();
    return () => { STS.ui.tooltip.hide(); body.classList.remove('equip'); };
  }

  STS.ui.loadoutTab = (body, store, open) => {
    const state = store.loadout;
    const view = h('div', { class: 'ctor-body ctor-sub' });
    let unmount = null;
    const show = id => {
      if (unmount) unmount();
      state.tab = id; view.replaceChildren();
      for (const t of tabs) t.el.setAttribute('aria-pressed', String(t.id === id));
      unmount = id === 'create' ? STS.ui.loadoutBuilder(view, store, open) : equipView(view, state);
    };
    const tabs = [['equip', 'Equip'], ['create', 'Create']].map(([id, label]) => ({ id, el: h('button', { type: 'button', class: 'btn btn-sm', onclick: () => show(id) }, label) }));
    body.append(h('div', { class: 'ctor-row ctor-subtabs', role: 'group', 'aria-label': 'Ship loadout views' }, tabs.map(t => t.el)), view);
    show(state.tab || 'equip');
    return () => unmount();
  };
})();
