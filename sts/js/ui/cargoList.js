/* The cargo section of a hangar's popups (ui/weaponPanel.js, componentGrid.js): the craft aboard, and under a carrier what it
   carries, at any depth, from the cargo tree of STS.sim.combatView.hangars. Pointing at a craft (mouse), focus on it or a tap
   shows its details above the list; a tap or focus keeps them. A click or Enter opens that craft's console; by touch the
   first tap shows the details and the next one opens. Rows are keyed by craft id and updated in place, so hover, focus
   and the scroll position stay through live updates (the tooltip leaves a node it is handed again where it is).

   STS.ui.createCargoList(teamName(team), open(craftId, byKey) | null) -> { el, update(hangar, team) -> did rows come or go, so that the tooltip has to be placed again }
     hangar: one entry of combatView.hangars; team: the carrier's team. One list per popup, as a node has one place only. */
(function () {
  'use strict';
  const { h } = STS.ui;

  const text = (el, value) => { if (el.textContent !== value) el.textContent = value; };
  const arrange = (parent, nodes) => {
    for (const child of [...parent.children]) if (!nodes.includes(child)) child.remove();
    nodes.forEach((node, i) => { if (parent.children[i] !== node) parent.insertBefore(node, parent.children[i] || null); });
  };
  const capital = word => word[0].toUpperCase() + word.slice(1);
  const spaceText = space => 'space ' + space.used + '/' + space.size;

  /** What is wrong with a carried craft, in a few words; '' when it is sound. */
  function flag(x) {
    if (x.condition === 'bloom') return 'Bloom' + (x.consumedIn === null ? '' : ' ' + x.consumedIn + ' s');
    if (x.condition === 'destroyed') return 'Wreck';
    return x.condition === 'damaged' || x.condition === 'disabled' ? capital(x.condition) : '';
  }

  function facts(x, team, teamName) {
    const rows = [['Team', teamName(x.team) + (x.team === team ? ' (own)' : ' (enemy)')],
      ['Condition', x.condition === 'destroyed' ? 'Wreck' : x.condition === 'bloom' ? 'Reactor bloom' + (x.harm ? ', ' + x.harm : '') : capital(x.condition)],
      ['Space taken', String(x.size)]];
    if (x.consumedIn !== null) rows.push(['Consumed in', x.consumedIn + ' s']);
    if (x.explodesIn !== null) rows.push(['Explodes in', x.explodesIn + ' s']);
    if (x.place !== null) rows.push(['Deploy order', '#' + (x.place + 1)]);
    for (const bay of x.hangars) rows.push(['Hangar ' + bay.number, bay.cargo.length + ' craft, ' + spaceText(bay.space)]);
    return rows;
  }

  let made = 0;                                             // for ids that are unique on the page

  STS.ui.createCargoList = function (teamName, open) {
    const prefix = 'cargo-' + ++made + '-';
    const space = h('span', { class: 'cargo-space' }), empty = h('p', { class: 'cargo-empty' }, 'No craft aboard.');
    const hint = h('p', { class: 'cargo-hint' }, 'Point at or tap a craft for details.');
    const info = h('div', { class: 'cargo-info' }, hint), list = h('ul', { class: 'cargo-list' });
    const el = h('div', { class: 'cargo', role: 'group', 'aria-label': 'Cargo' },
      h('div', { class: 'cargo-head' }, h('strong', null, 'Cargo'), space), empty, info, list);
    const rows = new Map(), heads = new Map();              // craft id -> row; hangar id of a carried carrier -> its part of the tree
    let hovered = null, chosen = null, shape = null;

    // every detail lies in the same cell and only one is seen: the box is as high as the highest, so nothing moves on hover
    function show() {
      const id = rows.has(hovered) ? hovered : rows.has(chosen) ? chosen : null;
      hint.classList.toggle('shown', id === null);
      for (const [key, row] of rows) {
        row.detail.classList.toggle('shown', key === id);
        row.button.classList.toggle('current', key === id);
      }
    }
    const idAt = node => { const b = node.closest('.cargo-craft'); return b ? b.dataset.craft : null; };
    const choose = e => { const id = idAt(e.target); if (id !== null) { chosen = id; show(); } };
    list.addEventListener('pointerover', e => { if (e.pointerType === 'mouse') { hovered = idAt(e.target); show(); } });
    list.addEventListener('pointerleave', () => { hovered = null; show(); });
    list.addEventListener('focusin', choose);
    let pointer = 'mouse', before = null;                   // what was chosen when the press began (a tap focuses, and so chooses)
    list.addEventListener('pointerdown', e => { pointer = e.pointerType; before = chosen; });
    list.addEventListener('click', e => {                   // some browsers do not focus a button that is clicked
      const id = idAt(e.target);
      if (id === null) return;
      const byKey = e.detail === 0, first = !byKey && pointer !== 'mouse' && before !== id;
      choose(e);
      if (open && !first) { e.stopPropagation(); open(id, byKey); }
    });

    function makeRow(id) {
      const name = h('span', { class: 'cargo-name' }), mark = h('span', { class: 'cargo-flag' }), size = h('span', { class: 'cargo-size' });
      const detail = h('div', { class: 'cargo-detail', id: prefix + made++ }), title = h('strong'), dl = h('dl');
      detail.append(title, dl);
      if (open) detail.append(h('p', { class: 'cargo-open' }, window.matchMedia('(pointer: coarse)').matches ? 'Tap again to open its console' : 'Click to open its console'));
      const button = h('button', { type: 'button', class: 'cargo-craft', 'data-craft': id, 'data-key': 'cargo:' + id, 'aria-describedby': detail.id }, name, mark, size);
      return { button, name, mark, size, detail, title, dl, inner: h('div'), el: null, shown: '' };
    }

    function update(hangar, team) {
      const seen = new Set(), bays = new Set(), details = [], keys = [];
      function level(cargo) {
        return cargo.map(x => {
          let row = rows.get(x.id);
          if (!row) { rows.set(x.id, row = makeRow(x.id)); row.el = h('li', null, row.button, row.inner); }
          seen.add(x.id); keys.push(x.id); details.push(row.detail);
          const name = x.id + ' \u00b7 ' + x.name, rowFacts = facts(x, team, teamName), now = JSON.stringify([name, flag(x), x.size, rowFacts]);
          if (now !== row.shown) {
            row.shown = now;
            text(row.name, name); text(row.mark, flag(x)); text(row.size, String(x.size)); text(row.title, name);
            row.dl.replaceChildren(...rowFacts.map(([k, v]) => h('div', null, h('dt', null, k), h('dd', null, v))));
          }
          arrange(row.inner, x.hangars.map(bay => {
            let part = heads.get(bay.id);
            if (!part) {
              const head = h('div', { class: 'cargo-bay' }), ul = h('ul');
              heads.set(bay.id, part = { el: h('div', null, head, ul), head, ul });
            }
            bays.add(bay.id); keys.push(bay.id);
            text(part.head, 'Hangar ' + bay.number + ', ' + spaceText(bay.space));
            arrange(part.ul, level(bay.cargo));
            return part.el;
          }));
          return row.el;
        });
      }
      const at = document.activeElement, held = list.contains(at) ? [...list.querySelectorAll('.cargo-craft')].indexOf(at) : -1;
      const top = list.scrollTop;
      text(space, spaceText(hangar.space));
      arrange(list, level(hangar.cargo));
      for (const id of rows.keys()) if (!seen.has(id)) rows.delete(id);
      for (const id of heads.keys()) if (!bays.has(id)) heads.delete(id);
      arrange(info, [hint, ...details]);
      empty.hidden = !!seen.size;
      info.hidden = list.hidden = !seen.size;
      list.scrollTop = top;
      // the focused craft left, or moved in the tree (which drops focus): back to it, else to the one in its place
      if (held >= 0 && document.activeElement !== at) {
        const left = [...list.querySelectorAll('.cargo-craft')], tip = el.closest('.tip');
        const next = left.includes(at) ? at : left[Math.min(held, left.length - 1)] || (tip && tip.querySelector('.tip-close'));
        if (next) next.focus({ preventScroll: true });
      }
      show();
      const now = keys.join();
      const changed = now !== shape;
      shape = now;
      return changed;
    }
    return { el, update };
  };
})();
