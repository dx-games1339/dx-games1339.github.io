/* Role constants editor: a dialog built only from STS.fleet.roleView (that is, from STS.mind.schema), so new roles and numbers appear by themselves.
   STS.ui.roleEditor({ title, get: () => config, set(config), fleet?: { list: () => [{ config }], replace(list) }, onClose? }) */
(function () {
  'use strict';
  const { h } = STS.ui;

  STS.ui.roleEditor = function (o) {
    const F = STS.fleet, open = new Set();
    let roleId = o.get().role;
    const msg = h('p', { class: 'roleed-msg', role: 'status' });
    const say = (text, bad) => { msg.textContent = text; msg.className = bad ? 'roleed-msg bad' : 'roleed-msg'; };
    const btn = (label, onclick, attrs) => h('button', Object.assign({ type: 'button', class: 'btn btn-sm', onclick }, attrs), label);
    const list = h('div', { class: 'roleed-list' });
    const role = h('select', { 'aria-label': 'Role to edit', onchange: () => { roleId = role.value; open.clear(); say(''); draw(); } },
      Object.values(STS.mind.data().roles).map(r => h('option', { value: r.id }, r.name)));
    role.value = roleId;
    const search = h('input', { type: 'search', placeholder: 'Search settings', 'aria-label': 'Search settings', oninput: () => filter() });

    /** Hide what does not match the search; while searching, the groups with a match are open. */
    function filter() {
      const q = search.value.trim().toLowerCase();
      for (const d of list.children) {
        let shown = 0;
        for (const item of d.querySelectorAll('.roleed-row')) { item.hidden = !!q && !item.dataset.label.includes(q); if (!item.hidden) shown++; }
        d.hidden = !shown;
        d.open = q ? true : open.has(d.dataset.id);
      }
    }

    function itemNode(item, count) {
      const note = h('span', { class: 'roleed-def' }), reset = btn('Reset', () => commit(item.rows.map(r => [r.key, null])), { 'aria-label': 'Reset ' + item.label });
      const inputs = item.rows.map((r, i) => {
        const input = h('input', { type: 'number', step: 'any', min: String(r.min), max: String(r.max), 'aria-label': item.label + (item.point ? (i ? ' y' : ' x') : ''),
          onchange: () => {
            if (input.value === '') { say(item.label + ': enter a number.', true); refresh(); return; }
            commit([[r.key, Number(input.value)]]);
          } });
        return input;
      });
      const node = h('div', { class: 'roleed-row', 'data-label': item.label.toLowerCase() },
        h('span', { class: 'roleed-name' }, item.label + (item.rows[0].unit ? ' (' + item.rows[0].unit + ')' : '')),
        h('span', { class: 'roleed-in' }, inputs.map((input, i) => item.point ? h('label', null, i ? 'y ' : 'x ', input) : input), reset), note);
      /** Show the stored numbers again and mark what differs from the default. */
      function refresh() {
        const over = (o.get().roleConst || {})[roleId] || {};
        const changed = item.rows.filter(r => r.key in over);
        item.rows.forEach((r, i) => { inputs[i].value = String(r.key in over ? over[r.key] : r.def); });
        node.classList.toggle('changed', !!changed.length);
        reset.hidden = !changed.length;
        note.textContent = changed.length ? 'Default: ' + item.rows.map(r => r.def).join(', ') : '';
      }
      function commit(edits) {
        let config = o.get();
        for (const [key, value] of edits) {
          const r = F.setRoleConst(config, roleId, key, value);
          if (!r.ok) { say('Not changed. ' + item.label + ': ' + r.error.slice(key.length + 2) + '.', true); refresh(); return; }
          config = r.config;
        }
        o.set(config); say(''); refresh(); count();
      }
      refresh();
      return node;
    }

    function draw() {
      list.replaceChildren(...F.roleView(o.get(), roleId).map(g => {
        const summary = h('summary');
        const count = () => {
          const now = F.roleView(o.get(), roleId).find(x => x.id === g.id).changed;
          summary.textContent = g.title + (now ? ' \u00b7 ' + now + ' changed' : '');
        };
        const d = h('details', { 'data-id': g.id, ontoggle: () => { if (!search.value.trim()) open[d.open ? 'add' : 'delete'](g.id); } },
          summary, g.items.map(item => itemNode(item, count)));
        count();
        return d;
      }));
      filter();
    }

    const file = h('input', { type: 'file', accept: 'application/json,.json', hidden: true, onchange: () => {
      const f = file.files[0]; file.value = '';
      if (!f) return;
      if (f.size > 1024 * 1024) return say('The file is too large (limit 1 MB).', true);
      f.text().then(text => {
        const r = F.importRoleConst(o.fleet.list(), text);
        if (!r.ok) return say('Nothing was changed. ' + r.error, true);
        o.fleet.replace(r.crafts); draw(); say('Imported the constants of ' + r.count + ' craft.');
      }, () => say('The file could not be read.', true));
    } });
    const download = () => {
      const url = URL.createObjectURL(new Blob([F.exportRoleConst(o.fleet.list())], { type: 'application/json' }));
      const a = h('a', { href: url, download: 'sts-role-constants.json' }); document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    };
    const applyAll = () => {
      const r = F.applyRoleConst(o.fleet.list(), o.get(), roleId);
      if (!r.count) return say('No craft in this fleet has this role.', true);
      o.fleet.replace(r.crafts); say('Applied to ' + r.count + ' craft with this role.');
    };

    const dialog = h('dialog', { class: 'roleed', 'aria-labelledby': 'roleed-title' },
      h('div', { class: 'roleed-head' },
        h('h2', { id: 'roleed-title' }, o.title), btn('Close', () => dialog.close()),
        h('div', { class: 'roleed-tools' }, role, search), msg),
      list,
      h('div', { class: 'roleed-tools roleed-foot' },
        btn('Reset role', () => { o.set(F.resetRole(o.get(), roleId)); draw(); say('All settings of this role are at their defaults.'); }),
        o.fleet ? [btn('Apply to all craft of this fleet with this role', applyAll), btn('Export fleet JSON', download), btn('Import fleet JSON', () => file.click()), file] : null));
    const leave = () => dialog.close();
    let closed = false;
    dialog.addEventListener('close', () => {
      if (closed) return;
      closed = true; window.removeEventListener('hashchange', leave); dialog.remove();
      if (o.onClose) o.onClose();
    });
    window.addEventListener('hashchange', leave);
    draw();
    document.body.append(dialog);
    dialog.showModal();
  };
})();
