/* Constructor, Ship loadout tab: a hull's numbers and model, its equipment and role. Every change goes through blueprint.make, so the work is always a loadable file. */
(function () {
  'use strict';
  const { h } = STS.ui;
  STS.ui.loadoutBuilder = function (body, store, open) {
    const B = STS.blueprint, D = STS.data, saved = store.loadout;
    let doc = saved.doc || B.fromHull('firefly'), history = saved.history || [], closePreview = null;
    const msg = h('p', { class: 'ctor-msg', role: 'status' });
    const say = (text, bad) => { msg.textContent = text; msg.className = bad ? 'ctor-msg bad' : 'ctor-msg'; };
    const btn = (label, onclick, cls) => h('button', { type: 'button', class: 'btn btn-sm ' + (cls || ''), onclick }, label);
    /** Apply a patch if the result is a valid loadout; otherwise say why and keep the current one. */
    const change = patch => {
      try {
        const next = B.make('loadout', patch.name === undefined ? doc.name : patch.name, Object.assign({}, doc, patch));
        history.push(doc); if (history.length > 100) history.shift();
        doc = next; say('');
      } catch (e) { say(e.message, true); }
      refresh();
    };
    const picker = (accept) => {
      const input = h('input', { type: 'file', accept: 'application/json,.json', hidden: true, onchange: () => {
        const f = input.files[0]; input.value = '';
        if (!f) return;
        if (f.size > 1024 * 1024) return say('The file is too large (limit 1 MB).', true);
        f.text().then(text => { const r = B.parse(text); if (r.ok) accept(r.doc); else say(r.error + ' Your current work was not changed.', true); },
          () => say('The file could not be read.', true));
      } });
      return input;
    };
    const file = picker(d => { if (d.type !== 'loadout') { const no = open(d); if (no) say(no + ' Your current work was not changed.', true); return; } change(d); });
    const shipFile = picker(d => { if (d.type !== 'ship') return say('This is not a ship file.', true); change({ blocks: d.blocks }); });
    const download = () => {
      const url = URL.createObjectURL(new Blob([JSON.stringify(doc, null, 2) + '\n'], { type: 'application/json' }));
      const a = h('a', { href: url, download: (doc.name.replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'loadout') + '.json' });
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    };

    const nameIn = h('input', { type: 'text', maxlength: '60', onchange: () => change({ name: nameIn.value }) });
    const undo = btn('Undo', () => { doc = history.pop(); say(''); refresh(); });
    const start = h('select', { 'aria-label': 'Start from', onchange: () => { const id = start.value; start.value = ''; change(B.fromHull(id)); } },
      h('option', { value: '', disabled: true, selected: true }, 'Start from…'), Object.entries(D.hulls).map(([id, q]) => h('option', { value: id }, 'Copy of ' + q.name)));
    const role = h('select', { onchange: () => change({ config: Object.assign({}, doc.config, { role: role.value }) }) });
    const values = Object.entries(D.decisions.craftValues).map(([key, v]) => {
      const input = h('input', { type: 'number', min: String(v.min), max: String(v.max), step: String(v.step), onchange: () =>
        change({ config: Object.assign({}, doc.config, { [key]: input.value === '' ? NaN : Number(input.value) }) }) });
      return { key, input, node: h('label', null, v.label + ' (' + v.min + ' to ' + v.max + ')', input) };
    });
    const size = h('select', { onchange: () => change({ cls: Number(size.value) }) }, D.view.classes.names.map((n, i) => h('option', { value: String(i) }, n)));
    const gear = STS.ui.createGearEditor({ add: (id, placement) => change({ equipment: doc.equipment.concat(id), placement }),
      remove: i => { const keep = STS.rules.keptAfterRemoval(doc, doc.equipment, i, doc.placement), now = STS.rules.settledPlaces(doc, doc.equipment, doc.placement);
        change({ equipment: keep.map(k => doc.equipment[k]), placement: keep.map(k => now[k]) }); } });
    const fields = Object.entries(B.STATS).map(([key, [lo, hi, label]]) => {
      const slot = key === 'exterior' || key === 'interior';
      const input = h('input', { type: 'number', min: String(lo), max: String(hi), step: 'any', onchange: () => {
        const v = input.value === '' ? NaN : Number(input.value);
        change(slot ? { slots: Object.assign({}, doc.slots, { [key]: v }) } : { [key]: v });
      } });
      return { get: () => slot ? doc.slots[key] : doc[key], input, node: h('label', null, label, input) };
    });
    const summary = h('div', { class: 'ctor-summary' });

    body.append(h('div', { class: 'ctor-panel' },
      h('label', null, 'Loadout name', nameIn),
      h('div', { class: 'ctor-row' }, btn('Download JSON', download, 'btn-primary'), btn('Load JSON', () => file.click()), file),
      msg,
      h('div', { class: 'ctor-row' }, start, undo),
      h('label', null, 'Role', role),
      values.map(v => v.node),
      btn('Role constants', () => STS.ui.roleEditor({ title: 'Role constants: ' + doc.name, get: () => doc.config, set: config => change({ config }) })),
      summary, gear.el,
      h('p', { class: 'ctor-label' }, 'Model'),
      h('div', { class: 'ctor-row' }, btn('From Hull geometry tab', () => {
        if (!store.ship.doc) return say('Set up a ship on the Hull geometry tab first.', true);
        change({ blocks: store.ship.doc.blocks });
      }), btn('Load ship JSON', () => shipFile.click()), shipFile, btn('Preview', () => { closePreview = STS.ui.shipPreview(doc); })),
      h('label', null, 'Size class', size)),
      h('div', { class: 'ctor-panel' }, h('p', { class: 'ctor-label' }, 'Hull numbers'), fields.map(f => f.node)));

    function refresh() {
      role.replaceChildren(...STS.fleet.readyRoles().map(r => h('option', { value: r.id }, r.name)));      // a loaded file may add roles
      nameIn.value = doc.name; role.value = doc.config.role; for (const v of values) v.input.value = STS.fleet.valueOf(doc.config, v.key); size.value = String(doc.cls); undo.disabled = !history.length;
      for (const f of fields) f.input.value = f.get();
      const e = STS.rules.energyStats(doc, doc.equipment, doc.placement);
      const total = doc.equipment.reduce((sum, id) => sum + D.equipment[id].cost, doc.cost);
      summary.replaceChildren(
        h('p', null, 'Total cost ' + total + '.'),
        h('p', null, STS.fleet.energyLine(e)));
      gear.update(doc, doc.equipment, undefined, doc.placement);
    }
    refresh();
    return () => { Object.assign(store.loadout, { doc, history }); if (closePreview) closePreview(); };
  };
})();
