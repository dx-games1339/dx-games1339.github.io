/* The craft console in the dock under the battlefield (docs/COMBAT-UI-PLAN.md 3.2): for now the vitals of the chosen craft.
   Values come from STS.sim.combatView.vitals and are only formatted here. The elements are built once and updated in place,
   so nothing that has focus or an open tooltip is replaced.

   STS.ui.createCraftConsole() -> { el, update(world, craft | undefined) }     hidden without a craft */
(function () {
  'use strict';
  const { h } = STS.ui;

  const STEPS = [['intact', 'Intact'], ['damaged', 'Damaged'], ['disabled', 'Disabled'], ['bloom', 'Bloom'], ['destroyed', 'Destroyed']];
  const SHIELD = { off: 'off', offline: 'offline', full: 'full', regenerating: 'regenerating' };
  const SPEED = { offline: 'Offline', enginesOff: 'Engines off', jump: 'Jump', turning: 'Turning' };

  const whole = x => String(Math.round(x));
  const rate = x => { const v = Math.round(x * 100) / 100; return (v > 0 ? '+' : v < 0 ? '\u2212' : '') + Math.abs(v) + '/s'; };

  const text = (el, value) => { if (el.textContent !== value) el.textContent = value; };

  /** One stat: a name and its value, a bar (the text beside it says the same, so screen readers skip it) and a line under it. */
  function stat(kind, name) {
    const value = h('span', { class: 'vital-value' }), fill = h('i'), note = h('div', { class: 'vital-note' });
    const bar = h('div', { class: 'vital-bar', 'aria-hidden': 'true' }, fill);
    const el = h('div', { class: 'vital vital-' + kind }, h('div', { class: 'vital-head' }, h('h3', null, name), value), bar, note);
    let width = '';
    return {
      el, bar,
      set(valueText, fraction, noteText) {
        text(value, valueText); text(note, noteText);
        const w = (100 * fraction).toFixed(1) + '%';
        if (w !== width) fill.style.width = width = w;
      }
    };
  }

  // the craft stats behind the information mark, all in craft.mind.settings; a name not given here is the craft value's own label
  const STATS = [['evaluationRadius', 'Evaluation range', ' u'], ['intelligence', 'Intelligence'], ['preferredRange', 'Preferred range', ' u'],
    ['aggression'], ['caution'], ['opportunism'], ['focus'], ['responsiveness'], ['authority'], ['minFireEnergy', 'Minimum energy to fire', '%']];

  /** The star that marks a craft as a favourite (STS.favourites). text: a word beside it. -> { el, update(craft | undefined) } */
  STS.ui.createFavouriteStar = function ({ text: word = '' } = {}) {
    let id = '';
    const icon = h('span', { 'aria-hidden': 'true' });
    const el = h('button', { type: 'button', class: 'craft-fav' + (word ? ' craft-fav-wide' : ''), 'aria-label': 'Favourite',
      onclick: () => { if (id) { STS.favourites.toggle(id); show(); } } }, icon, word ? h('span', null, word) : null);
    function show() {
      const on = STS.favourites.has(id);
      text(icon, on ? '\u2605' : '\u2606');
      el.setAttribute('aria-pressed', String(on));
      el.title = on ? 'Remove from favourites' : 'Mark as favourite';
    }
    el.hidden = true;
    return { el, update(c) { id = c ? c.id : ''; el.hidden = !c; if (c) show(); } };
  };

  /* The line under the console's title: the hull, the role in brackets, an information mark and the favourite star. Its popup holds the craft's stats,
     the hits it has taken, its role labels and the markers it is assigned to; a marker is pointed at (it lights up on the map) or pressed (opens its info).
     Part of the dock, so only large screens have it.
     STS.ui.createCraftSummary({ choose(markerId), chosen() }) -> { el, update(world, craft | undefined), pointed() }   hidden without a craft */
  STS.ui.createCraftSummary = function (opts) {
    const name = h('span'), mark = h('button', { type: 'button', class: 'craft-info', 'aria-label': 'Craft stats' }, 'i');
    const star = STS.ui.createFavouriteStar();
    const el = h('div', { class: 'craft-summary' }, name, mark, star.el);
    el.hidden = true;
    let craft = null, world = null, shown = '', pointed = null;
    const rows = () => STATS.map(([key, label, unit]) => [label || STS.data.decisions.craftValues[key].label,
      String(Math.round(craft.mind.settings[key] * 100) / 100) + (unit || '')]);
    const hits = () => craft.status.hits.slice().reverse().map(x => {
      const by = world.byId.get(x.shooterId);
      return (by ? (by.hullDef || STS.data.hulls[by.hull]).name + ' ' + x.shooterId : x.shooterId) + ', ' + STS.data.weapons[x.weaponType].name +
        ': ' + x.count + (x.count === 1 ? ' hit' : ' hits') + ', last: ' + x.result + ' at ' + Math.round(x.time) + ' s';
    });
    const markers = () => world.markers.filter(m => world.tick < m.deadlineTick && m.assignees.includes(craft.id));
    // kept and filled in place, so that a redraw does not take a button from under the pointer or the keyboard
    const stats = h('dl', { class: 'tip-stats' }), tags = h('ul', { class: 'tip-tags' }), list = h('ul', { class: 'tip-markers' }),
      taken = h('ul', { class: 'tip-tags' }), effects = h('ul', { class: 'tip-tags' });
    const box = h('div', { class: 'tip-craft' }, h('b', null, 'Craft stats'), stats, h('h4', null, 'Markers'), list, h('h4', null, 'Hits taken'), taken, h('h4', null, 'Role labels'), tags, h('h4', null, 'Status'), effects);
    const items = new Map();                                        // marker id -> { li, button }
    const none = h('li', { class: 'tip-none' }, 'None');
    /** The effects on the craft now: [text]. */
    const status = () => craft.presetRun && craft.presetRun.parts[0].endTick === null
      ? ['Applying power preset: Preset ' + (craft.presetRun.preset + 1) + ', ' + Math.max(0, Math.ceil((craft.presetRun.endTick - world.tick) * world.dt - 1e-9)) + ' s'] : [];
    function item(id) {
      let it = items.get(id);
      if (it) return it;
      const button = h('button', { type: 'button', 'data-key': id,
        onpointerenter: () => { pointed = button; }, onpointerleave: () => { if (pointed === button) pointed = null; },
        onfocus: () => { pointed = button; }, onblur: () => { if (pointed === button) pointed = null; },
        onclick: () => { pointed = null; STS.ui.tooltip.hide(); opts.choose(id); } });
      button.dataset.marker = id;
      items.set(id, it = { li: h('li', null, button), button });
      return it;
    }
    function fill() {
      stats.replaceChildren(...rows().map(([k, v]) => h('div', null, h('dt', null, k), h('dd', null, v))));
      const got = hits();
      taken.replaceChildren(...(got.length ? got.map(t => h('li', null, t)) : [h('li', { class: 'tip-none' }, 'None')]));
      const own = STS.mind.tagsOf(craft);
      tags.replaceChildren(...(own.length ? own.map(t => h('li', null, t)) : [h('li', { class: 'tip-none' }, 'None')]));
      const now = status();
      effects.replaceChildren(...(now.length ? now.map(t => h('li', null, t)) : [h('li', { class: 'tip-none' }, 'None')]));
      const nodes = markers().map(m => {
        const it = item(m.id);
        text(it.button, STS.mind.markerName(m));
        it.button.setAttribute('aria-pressed', String(opts.chosen() === m.id));
        return it.li;
      });
      const next = nodes.length ? nodes : [none];
      for (const node of [...list.children]) if (!next.includes(node)) node.remove();
      next.forEach((node, i) => { if (list.children[i] !== node) list.insertBefore(node, list.children[i] || null); });
      return box;
    }
    STS.ui.tooltip.attach(mark, fill, { interactive: true });

    function update(w, c) {
      world = w; craft = c && c.mind ? c : null;
      el.hidden = !craft;
      star.update(craft);
      if (!craft) return;
      const hull = (craft.hullDef || STS.data.hulls[craft.hull]).name;
      text(name, hull + ' (' + STS.fleet.roleName(craft.mind.role) + ')');
      const now = JSON.stringify([craft.id, rows(), STS.mind.tagsOf(craft), markers().map(m => m.id), opts.chosen(), hits(), status()]);
      if (now !== shown) { shown = now; STS.ui.tooltip.refresh(mark); }     // an open tooltip follows the chosen craft
    }
    /** The marker whose button is under the pointer or has the focus, while it is still to be seen. */
    const pointedId = () => pointed && pointed.isConnected && !pointed.closest('[hidden]') ? pointed.dataset.marker : '';
    return { el, update, pointed: pointedId };
  };

  STS.ui.createCraftConsole = function () {
    const energy = stat('energy', 'Energy'), shield = stat('shield', 'Shield'), speed = stat('speed', 'Speed');
    const offline = h('div', { class: 'vital-alert' });
    energy.el.firstChild.insertBefore(offline, energy.el.firstChild.lastChild);   // between the name and the value: no extra line
    const steps = STEPS.map(([id, name]) => ({ id, name, li: h('li', null, name) }));
    const integrity = h('span', { class: 'vital-value' }), countdown = h('div', { class: 'vital-alert' });
    const hull = h('div', { class: 'vital vital-hull' }, h('div', { class: 'vital-head' }, h('h3', null, 'Hull'), integrity),
      h('ol', { class: 'vital-ladder', 'aria-label': 'Hull condition' }, steps.map(s => s.li)), countdown);
    const el = h('div', { class: 'vitals', role: 'group', 'aria-label': 'Vitals' }, energy.el, shield.el, speed.el, hull);
    el.hidden = true;

    function update(world, c) {
      el.hidden = !c;
      if (!c) return;
      const v = STS.sim.combatView.vitals(world, c), e = v.energy, s = v.shield, dead = v.hull.condition === 'destroyed';

      // the rate counts upkeep only: shots are paid one at a time
      energy.set(whole(e.value) + ' / ' + whole(e.max), e.fraction, dead ? '' : 'Change: ' + rate(e.net));
      energy.el.classList.toggle('is-offline', e.offline);
      offline.hidden = !e.offline;
      text(offline, e.offline ? 'Offline for ' + e.offlineSeconds + ' s' : '');

      shield.bar.hidden = !s;
      if (!s) shield.set('None', 0, '');
      else shield.set(whole(s.value) + ' / ' + whole(s.max), s.fraction,
        s.state === 'waiting' ? 'Regen in ' + s.regenIn + ' s' : SHIELD[s.state][0].toUpperCase() + SHIELD[s.state].slice(1));
      shield.el.classList.toggle('is-down', !!s && (s.state === 'off' || s.state === 'offline'));

      speed.set(v.speed.value.toFixed(1) + ' / ' + v.speed.max.toFixed(1) + ' u/s', v.speed.max > 0 ? Math.min(1, v.speed.value / v.speed.max) : 0,
        SPEED[v.speed.note] || '');

      text(integrity, 'Integrity ' + v.hull.integrity);
      const { consumedIn, explodesIn } = v.hull;
      for (const step of steps) {
        const now = step.id === v.hull.condition;
        if (now) step.li.setAttribute('aria-current', 'true'); else step.li.removeAttribute('aria-current');
        text(step.li, step.name + (now && step.id === 'bloom' && consumedIn !== null ? ' ' + consumedIn + ' s' : '') + (now && v.hull.harm ? ', ' + v.hull.harm : ''));
      }
      const ball = dead && explodesIn !== null;                    // consumed by its reactor, the explosion still to come
      countdown.hidden = !ball;
      text(countdown, ball ? 'Explosion in ' + explodesIn + ' s' : '');
    }
    return { el, update };
  };
})();
