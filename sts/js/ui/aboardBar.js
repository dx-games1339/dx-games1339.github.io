/* The strip of the craft console for a craft in a hangar (ui/combat.js): the path from the carrier on the map down to the
   chosen craft, each carrier a button that opens its console, and Power (debug mode), the orders a craft aboard can be given.

   STS.ui.createAboardBar({ open(craftId, byKey), power(button) }) -> { el, up(), update(world, craft | undefined, canPower) }
     hidden for a craft on the map. up(): the button of the carrier right around the craft, or null. */
(function () {
  'use strict';
  const { h } = STS.ui;

  STS.ui.createAboardBar = function ({ open, power }) {
    const path = h('ol', { class: 'aboard-path' });
    const button = h('button', { type: 'button', class: 'btn btn-sm aboard-power', 'aria-haspopup': 'dialog', onclick: () => power(button) }, 'Power');
    const el = h('nav', { class: 'aboard-bar', 'aria-label': 'Where this craft is carried' }, h('span', { class: 'aboard-word' }, 'Aboard'), path, button);
    el.hidden = true;
    let shown = '';

    function update(world, c, canPower) {
      el.hidden = !(c && c.aboard);
      if (el.hidden) { shown = ''; path.replaceChildren(); return; }
      button.hidden = !canPower;
      const ids = STS.sim.combatView.carriers(world, c).concat(c.id), now = ids.join();
      if (now === shown) return;                            // the buttons stay, and with them the focus
      shown = now;
      path.replaceChildren(...ids.map((id, i) => h('li', null, i === ids.length - 1 ? h('span', { 'aria-current': 'page' }, id)
        : h('button', { type: 'button', class: 'btn btn-sm', 'aria-label': 'Back to ' + id, onclick: e => { e.stopPropagation(); open(id, e.detail === 0); } }, id))));
      path.scrollLeft = path.scrollWidth;                   // a deep path: the near end is the one in view
    }
    const up = () => [...path.querySelectorAll('button')].pop() || null;
    return { el, up, update };
  };
})();
