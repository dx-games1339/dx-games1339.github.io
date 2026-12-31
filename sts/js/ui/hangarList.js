/* The order list in a hangar's popups: the craft a running take in or deploy order serves, the first one first, with their
   points and why one waits. In debug mode a manual order's entries can be moved and removed. Rows are keyed by craft id and
   updated in place, and focus stays with the pressed button when its row moves (or goes to the row that took its place).

   STS.ui.createOrderList(edit | null) -> { el, update(hangar) -> did rows come, go or change places }   hidden without a list
     edit(hangarId, craftId, neighbourId | null): move the craft to the neighbour's place, or remove it (null)
   STS.ui.createHangarSections(teamName, edit, open) -> { els, update(hangar, team) -> has the popup to be placed again }
     the order list and the cargo (ui/cargoList.js), as one popup shows them */
(function () {
  'use strict';
  const { h } = STS.ui;

  const text = (el, value) => { if (el.textContent !== value) el.textContent = value; };
  const WAITS = { range: 'out of range', room: 'no room' };
  const OPS = [['up', '\u2191', 'Move earlier'], ['down', '\u2193', 'Move later'], ['remove', '\u00d7', 'Remove']];

  STS.ui.createOrderList = function (edit) {
    const list = h('ol', { class: 'order-list' });
    const el = h('div', { class: 'order', role: 'group', 'aria-label': 'Order list' },
      h('div', { class: 'cargo-head' }, h('strong', null, 'Order list')), list);
    el.hidden = true;
    const rows = new Map();                                 // craft id -> row
    let ids = [], bay = null, shape = '';

    function press(id, op) {
      const at = ids.indexOf(id), other = op === 'remove' ? null : ids[at + (op === 'up' ? -1 : 1)];
      if (other !== undefined) edit(bay, id, other);
    }
    function makeRow(id) {
      const name = h('span'), status = h('span', { class: 'order-status' }), buttons = {};
      if (edit) for (const [op, sign] of OPS) buttons[op] = h('button', { type: 'button', class: 'order-btn', 'data-key': 'order:' + id + ':' + op,
        onclick: e => { e.stopPropagation(); press(id, op); } }, sign);
      const li = h('li', null, h('div', { class: 'order-text' }, name, status), Object.values(buttons));
      return { li, name, status, buttons };
    }

    function update(hangar) {
      const at = document.activeElement, held = list.contains(at) ? ids.findIndex(id => rows.get(id).li.contains(at)) : -1;
      const op = held >= 0 ? OPS.map(o => o[0]).find(o => rows.get(ids[held]).buttons[o] === at) : null;
      const top = list.scrollTop, entries = hangar.list, editable = !!edit && hangar.manual;
      bay = hangar.id; ids = entries.map(x => x.id);
      const nodes = entries.map((x, i) => {
        let row = rows.get(x.id);
        if (!row) rows.set(x.id, row = makeRow(x.id));
        const name = x.id + ' \u00b7 ' + x.name;
        text(row.name, (i + 1) + '. ' + name);
        text(row.status, Math.floor(x.points) + '/' + x.size + (x.reason ? ' \u00b7 ' + WAITS[x.reason] : ''));
        for (const [key, , label] of editable || edit ? OPS : []) {
          const b = row.buttons[key];
          b.hidden = !editable;
          b.setAttribute('aria-label', label + ': ' + name);
          b.setAttribute('aria-disabled', String(key === 'up' ? i === 0 : key === 'down' ? i === entries.length - 1 : false));
        }
        return row.li;
      });
      for (const [id, row] of rows) if (!ids.includes(id)) { row.li.remove(); rows.delete(id); }
      nodes.forEach((node, i) => { if (list.children[i] !== node) list.insertBefore(node, list.children[i] || null); });
      el.hidden = !entries.length;
      list.scrollTop = top;
      if (held >= 0 && (document.activeElement !== at || el.hidden)) {
        const tip = el.closest('.tip');
        let next = null;
        if (at.isConnected && !el.hidden && !at.hidden) next = at;                        // its row only moved
        else if (ids.length && editable) next = rows.get(ids[Math.min(held, ids.length - 1)]).buttons[op || 'remove'];
        next = next || (tip && tip.querySelector('.tip-close'));
        if (next) { next.focus({ preventScroll: true }); if (list.contains(next)) next.scrollIntoView({ block: 'nearest' }); }
      }
      const now = ids.join() + '|' + editable;
      const changed = now !== shape;
      shape = now;
      return changed;
    }
    return { el, update };
  };

  STS.ui.createHangarSections = function (teamName, edit, open) {
    const order = STS.ui.createOrderList(edit), cargo = STS.ui.createCargoList(teamName, open);
    return { els: [order.el, cargo.el], update(hangar, team) {
      const a = order.update(hangar), b = cargo.update(hangar, team);        // both, then place once
      return a || b;
    } };
  };
})();
