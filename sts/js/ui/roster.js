/* The fleet roster over the left side of the battlefield (docs/COMBAT-UI-PLAN.md step 14): every craft of both fleets with its id,
   hull, condition (and the carrier of a craft aboard) and small energy and shield bars. A click chooses the craft; pointing at a row (mouse over it or keyboard focus)
   rings the craft on the map. Values come from STS.sim.combatView.vitals. Rows are built once and updated in place, so focus and
   the scroll position stay. It starts folded; on small screens it is a drawer (ui/combat.js).

   STS.ui.createRoster({ crafts, teamName(team), hullName(craft), select(id), point(id | null) })
     -> { el, update(world, pickedId), tint(colourOf(team)) } */
(function () {
  'use strict';
  const { h } = STS.ui;

  const CONDITION = { intact: 'Intact', damaged: 'Damaged', disabled: 'Disabled', bloom: 'Bloom', destroyed: 'Destroyed' };
  const text = (el, value) => { if (el.textContent !== value) el.textContent = value; };
  const attr = (el, name, value) => { if (el.getAttribute(name) !== value) el.setAttribute(name, value); };

  function bar(kind) {
    const fill = h('i'), el = h('span', { class: 'fl-bar fl-' + kind, 'aria-hidden': 'true' }, fill);
    return { el, set(fraction) { const w = (100 * fraction).toFixed(1) + '%'; if (fill.style.width !== w) fill.style.width = w; } };
  }

  STS.ui.createRoster = function ({ crafts, teamName, hullName, select, point }) {
    const rows = new Map();                                        // craft id -> its elements
    let hovered = null, focused = null, shown = '';
    const sync = () => point(hovered || focused);

    function makeRow(c) {
      const cond = h('span', { class: 'fl-cond' }), energy = bar('energy'), shield = bar('shield');
      const btn = h('button', { type: 'button', class: 'fl-row', 'data-craft': c.id, 'aria-pressed': 'false', onclick: () => select(c.id) },
        h('span', { class: 'fl-head' }, h('b', null, c.id), h('span', { class: 'fl-hull' }, hullName(c))), cond, energy.el, shield.el);
      btn.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') { hovered = c.id; sync(); } });
      btn.addEventListener('pointerleave', () => { if (hovered === c.id) { hovered = null; sync(); } });
      btn.addEventListener('focus', () => { if (btn.matches(':focus-visible')) { focused = c.id; sync(); } });      // not after a tap
      btn.addEventListener('blur', () => { if (focused === c.id) { focused = null; sync(); } });
      rows.set(c.id, { btn, cond, energy, shield });
      return h('li', null, btn);
    }

    const fleets = [...new Set(crafts.map(c => c.team))].sort((a, b) => a - b).map(team => ({ team,
      el: h('section', { class: 'fl-team' }, h('h2', null, teamName(team)), h('ul', null, crafts.filter(c => c.team === team).map(makeRow))) }));
    const body = h('div', { class: 'fleets-body' }, fleets.map(f => f.el));
    // fleet value of the ships still alive, per side: shown in the header, also while folded
    const worth = new Map(crafts.map(c => [c.id, STS.rules.validateCraft({ hull: c.hull, equipment: c.equipment }).cost]));
    for (const f of fleets) f.score = h('b', { class: 'fl-score', title: teamName(f.team) + ': value of ships alive' });
    const el = h('details', { class: 'fleets' }, h('summary', null, 'Fleets', fleets.map(f => f.score)), body);
    el.addEventListener('toggle', () => { if (!el.open) { hovered = focused = null; sync(); } });

    /** Brings the chosen row into the list's view, without scrolling anything else. */
    function reveal(btn) {
      const box = body.getBoundingClientRect(), r = btn.getBoundingClientRect();
      if (r.top < box.top) body.scrollTop -= box.top - r.top;
      else if (r.bottom > box.bottom) body.scrollTop += r.bottom - box.bottom;
    }

    function update(world, pickedId) {
      for (const f of fleets) {
        const total = String(Math.round(STS.sim.survivors(world).filter(c => c.team === f.team && !c.removed).reduce((sum, c) => sum + (worth.get(c.id) || 0), 0) * 10) / 10);
        text(f.score, total);
        attr(f.score, 'aria-label', teamName(f.team) + ' fleet value ' + total);
      }
      for (const [id, row] of rows) {
        const c = world.byId.get(id), v = STS.sim.combatView.vitals(world, c), condition = v.hull.condition;
        const dead = condition === 'destroyed', e = v.energy, s = v.shield;
        let state = CONDITION[condition];
        if (condition === 'bloom' && v.hull.consumedIn !== null) state += ' ' + v.hull.consumedIn + ' s';
        if (v.hull.harm) state += ', ' + v.hull.harm;
        if (e.offline) state = (condition === 'intact' ? '' : state + ', ') + 'Offline ' + e.offlineSeconds + ' s';
        const carrier = c.aboard && !c.removed ? c.aboard.carrierId : null;
        if (carrier) state = 'Aboard ' + carrier + (state === 'Intact' ? '' : ', ' + state);
        text(row.cond, state);
        row.btn.classList.toggle('is-hurt', condition !== 'intact' || e.offline);
        row.btn.classList.toggle('is-gone', dead);
        row.energy.el.hidden = dead || !(e.max > 0);
        row.energy.el.classList.toggle('is-offline', e.offline);
        row.energy.set(e.fraction);
        row.shield.el.hidden = dead || !s;
        row.shield.el.classList.toggle('is-down', !!s && (s.state === 'off' || s.state === 'offline'));
        row.shield.set(s ? s.fraction : 0);
        attr(row.btn, 'aria-label', [id, hullName(c), state,
          !dead && e.max > 0 ? 'energy ' + Math.round(e.value) + ' of ' + Math.round(e.max) : '',
          !dead && s ? 'shield ' + Math.round(s.value) + ' of ' + Math.round(s.max) : ''].filter(Boolean).join(', '));
        attr(row.btn, 'aria-pressed', String(id === pickedId));
      }
      if (pickedId === shown) return;
      shown = pickedId;                                            // only on a change: the list can be scrolled freely after it
      const row = rows.get(pickedId);
      if (row && el.open) reveal(row.btn);
    }
    const tint = colourOf => { for (const f of fleets) { f.el.style.setProperty('--team', colourOf(f.team)); f.score.style.color = colourOf(f.team); } };
    return { el, update, tint };
  };
})();
