/* The command table (docs/ed/ACTIONS.md, D30, D34): actions in the columns. What it shows and what may be chosen
   come from the caller's model (STS.sim.targetMenu, spaceMenu, selfMenu); this only draws it, at the pointer, and keeps it up to date.
   `on` is whatever the caller's model takes: a ship id or a map point. A column or cell with `options` shows them as buttons.
   const menu = STS.ui.createTargetMenu(stage, { model(by, on) -> table | null, choose(by, on, slot, type, value) -> { ok, reason? }, closed() })
   menu.open(by, on, { x, y })   menu.update()   menu.close()
   Escape and a press outside close it; it closes by itself when the model has no table any more (either ship destroyed). */
(function () {
  'use strict';
  const { h } = STS.ui;
  const pct = x => Math.round(x) + '%';

  function infoText(i) {
    const dist = Math.round(i.distance);
    if (i.chance != null) return [pct(i.chance), dist + (i.inRange ? ' in range' : ' out of range')];
    if (i.range != null) return [dist + ' / ' + Math.round(i.range) + (i.inRange ? ' in range' : ' out of range'), 'target energy ' + pct(i.energy)];
    return [String(dist)];
  }

  function createTargetMenu(stage, api) {
    let open = null;                              // { by, on, at, box, table, note, field, shape, cells: Map }

    function onDown(e) { if (open && !open.box.contains(e.target)) close(false); }
    function onKey(e) { if (open && e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(true); } }

    function close(focusBack = true) {
      if (!open) return;
      const inside = open.box.contains(document.activeElement);
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('keydown', onKey, true);
      open.box.remove(); open = null;
      if (inside && focusBack && api.closed) api.closed();
    }

    /** Inside the stage, as near the pointer as it fits. */
    function place() {
      const { box, at } = open, fit = (v, size, room) => Math.max(6, Math.min(v, room - size - 6));
      box.style.left = fit(at.x, box.offsetWidth, stage.clientWidth) + 'px';
      box.style.top = fit(at.y, box.offsetHeight, stage.clientHeight) + 'px';
    }

    function give(slot, type, value) {
      const r = api.choose(open.by, open.on, slot, type, value);
      if (r.ok) close(true); else { open.note.textContent = 'Not ordered: ' + r.reason + '.'; place(); }
    }

    /** The number (Enter or OK confirms) or the option of a column that needs one. */
    function ask(slot, column, cell, label) {
      const options = cell.options || column.options;       // a cell's own choices beat the column's
      if (options) {
        const buttons = options.map(o => h('button', { type: 'button', class: 'btn btn-sm', onclick: () => give(slot, column.type, o.value) }, o.label));
        open.field.replaceChildren(h('span', null, label + ': ' + column.field), ...buttons);
        open.field.hidden = false; open.note.textContent = '';
        place(); buttons[0].focus();
        return;
      }
      const input = h('input', { type: 'number', inputmode: 'decimal', min: '0', step: 'any', 'aria-label': column.field });
      input.value = String(cell.value);
      const ok = () => give(slot, column.type, input.value.trim() === '' ? NaN : Number(input.value));
      input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); ok(); } });
      open.field.replaceChildren(h('span', null, label + ': ' + column.field), input, h('button', { type: 'button', class: 'btn btn-sm', onclick: ok }, 'OK'));
      open.field.hidden = false; open.note.textContent = '';
      place(); input.focus(); input.select();
    }

    function press(slot, type) {
      const m = api.model(open.by, open.on);
      if (!m) { close(true); return; }
      const column = m.columns.find(c => c.type === type), cell = m.cells[slot][type], row = m.rows.find(r => r.slot === slot);
      open.field.hidden = true;
      if (!cell.available) { open.note.textContent = 'Not possible: ' + cell.reason + '.'; place(); return; }
      if (column.field) ask(slot, column, cell, row.label + ', ' + column.label); else give(slot, type, null);
    }

    function build(m) {
      open.cells = new Map();
      const head = h('tr', null, h('th', { scope: 'col' }, m.title || open.by + ' \u2192 ' + open.on), m.columns.map(c => h('th', { scope: 'col' }, c.label)));
      const body = m.rows.map((r, y) => h('tr', null, h('th', { scope: 'row' }, r.label), m.columns.map((c, x) => {
        if (!m.cells[r.slot][c.type]) return h('td');
        const lines = [h('span'), h('span', { class: 'hint' })];
        const btn = h('button', { type: 'button', class: 'tm-cell', onclick: () => press(r.slot, c.type) }, lines);
        btn.dataset.x = x; btn.dataset.y = y;
        open.cells.set(r.slot + ' ' + c.type, { btn, lines, label: r.label + ', ' + c.label });
        return h('td', null, btn);
      })));
      open.table.replaceChildren(h('thead', null, head), h('tbody', null, body));
      if (!m.rows.length) open.note.textContent = m.empty || 'This craft has no weapon and no converter.';
    }

    /** New numbers in the same elements: a button is never replaced while it is being pressed or has the focus. */
    function fill(m) {
      const shape = JSON.stringify([m.rows, m.columns]);
      if (shape !== open.shape) { open.shape = shape; build(m); }
      for (const r of m.rows) for (const c of m.columns) {
        const cell = m.cells[r.slot][c.type], el = open.cells.get(r.slot + ' ' + c.type);
        if (!cell) continue;
        const text = cell.lines || (cell.available ? infoText(cell.info) : [cell.reason]);
        el.lines.forEach((line, i) => { if (line.textContent !== (text[i] || '')) line.textContent = text[i] || ''; });
        el.btn.setAttribute('aria-disabled', String(!cell.available));   // not `disabled`: the reason stays reachable by keyboard
        el.btn.setAttribute('aria-label', el.label + ': ' + text.join(', '));
      }
    }

    /** Arrow keys walk the cells; a column or row without a cell is stepped over. */
    function walk(e) {
      const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key], from = e.target;
      if (!step || !from.classList.contains('tm-cell')) return;
      e.preventDefault();
      const all = [...open.cells.values()].map(c => c.btn), [dx, dy] = step, x = +from.dataset.x, y = +from.dataset.y;
      const ahead = all.filter(b => dx ? +b.dataset.y === y && (b.dataset.x - x) * dx > 0 : +b.dataset.x === x && (b.dataset.y - y) * dy > 0);
      ahead.sort((a, b) => dx ? (a.dataset.x - b.dataset.x) * dx : (a.dataset.y - b.dataset.y) * dy);
      if (!ahead.length && dy) {                     // the Hull row shares no column with the others: up and down still reach it
        ahead.push(...all.filter(b => (b.dataset.y - y) * dy > 0).sort((a, b) => (a.dataset.y - b.dataset.y) * dy || a.dataset.x - b.dataset.x));
      }
      if (ahead[0]) ahead[0].focus();
    }

    return {
      open(by, on, at) {
        close(false);
        const m = api.model(by, on);
        if (!m) return;
        const table = h('table'), note = h('div', { class: 'hint', role: 'status' }), field = h('div', { class: 'tm-field' });
        field.hidden = true;
        const box = h('div', { class: 'target-menu', role: 'dialog', tabindex: '-1', 'aria-label': m.name || 'Orders for ' + by + ' on ' + on },
          field, note, h('div', { class: 'tm-scroll' }, table));
        box.addEventListener('keydown', walk);
        box.addEventListener('contextmenu', e => e.preventDefault());
        open = { by, on, at, box, table, note, field, shape: '', cells: new Map() };
        stage.append(box);
        fill(m); place();
        document.addEventListener('pointerdown', onDown, true);
        document.addEventListener('keydown', onKey, true);
        const first = box.querySelector('.tm-cell[aria-disabled="false"]') || box.querySelector('.tm-cell');
        (first || box).focus({ preventScroll: true });
      },
      update() {
        if (!open) return;
        const m = api.model(open.by, open.on);
        if (!m) { close(true); return; }
        fill(m); place();
      },
      close: () => close(true)
    };
  }

  STS.ui.createTargetMenu = createTargetMenu;
})();
