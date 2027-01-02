/* The weapon groups in the craft console: one small card per weapon, Energy Converter and hangar, from left to right in G order. Weapons of one
   group (DECISIONS D4) sit side by side with the same group number and colour. A card's head is the group and its order; under it the device's name, what it
   is doing (a phase word, the countdown, the hit chance and a bar) and, in debug mode, Cancel for a manual order. Its stats and who
   gave the order are in a tooltip (ui/tooltip.js), and a hangar's order list
   and cargo (ui/hangarList.js). Orders come from STS.sim.combatView.orderGroups, the state from .weaponRows (hangars: .hangars), stats
   from STS.data (read when the tooltip opens, so Game Balance edits show). Cards are keyed by the device id and never rebuilt.
   tick() is for every frame: it moves the bars and countdowns between simulation ticks by clock.alpha() (simulated seconds, so they
   stand still on pause) and writes to the page only what has changed.

   Pointing at a card (mouse over it, keyboard focus on it, or a tap, which stays until the next tap elsewhere) calls
   highlight({ from, to, anchor }) with the craft, what the group is after and the card (the map draws a line from its corner), and
   highlight(null) when nothing is pointed at. Panning or zooming the map keeps a tapped one.

   STS.ui.createWeaponPanel({ debug, cancel(actionUid), highlight, teamName(team), edit | null, open(craftId, byKey) }) -> { el, update(world, craft | undefined, alpha),
                                        tick(world, craft | undefined, alpha), clear(), dispose() }   hidden without a craft
   STS.ui.linkParts(container)      hovering or focusing an element with data-part marks every element with the same one (.linked) */
(function () {
  'use strict';
  const { h } = STS.ui;

  const num = x => String(Math.round(x * 100) / 100);
  const text = (el, value) => { if (el.textContent !== value) el.textContent = value; if (el.hidden === !!value) el.hidden = !value; };
  /** Puts `nodes` in this order as the children of `parent`, moving as few as possible. */
  function arrange(parent, nodes) {
    nodes.forEach((node, i) => { if (parent.children[i] !== node) parent.insertBefore(node, parent.children[i] || null); });
  }

  const HEADLINE = {
    shoot: () => 'Fire when able',
    shootAtDistance: n => 'Fire at distance \u2264 ' + num(n),
    shootAtHitChance: n => 'Fire at hit chance \u2265 ' + num(n) + '%',
    shootTimes: n => 'Fire ' + num(n) + (n === 1 ? ' time' : ' times'),
    shootUntilHits: n => 'Fire until ' + num(n) + (n === 1 ? ' hit' : ' hits'),
    transfer: () => 'Transfer energy',
    transferAmount: n => 'Transfer ' + num(n) + ' energy'
  };

  const PHASE = { working: 'Working', aboard: 'Aboard', aiming: 'Aiming', charging: 'Charging', cooling: 'Cooling', transferring: 'Transferring', ready: 'Ready', idle: 'Idle',
    offline: 'Offline', jumping: 'Jumping', switching: 'Switching', off: 'Off' };
  const HOLD = { range: 'out of range', orderRange: 'beyond order distance', chance: 'hit chance low', energy: 'no energy', lowEnergy: 'low energy', full: 'target full', room: 'no room' };
  /** A lost device is named after what took it away: the craft's condition. */
  const phaseWord = (c, a) => a.phase === 'hold' ? 'Hold: ' + HOLD[a.reason]
    : a.phase === 'lost' ? c.condition[0].toUpperCase() + c.condition.slice(1) : PHASE[a.phase];

  /** Shows one weaponRows entry in its row, `ahead` seconds (less than a tick) after the tick it was read at. */
  function paint(row, c, a, ahead) {
    let { fraction, seconds } = a;
    if (seconds !== null) {
      const left = Math.max(0, seconds - ahead), share = seconds > 0 ? left / seconds : 0;    // of the time that was left
      if (a.phase === 'aiming' || a.phase === 'charging' || a.phase === 'working') fraction = 1 - (1 - fraction) * share;
      else if (a.phase === 'cooling') fraction *= share;
      seconds = left;
    }
    if (row.state.dataset.phase !== a.phase) row.state.dataset.phase = a.phase;
    text(row.phase, phaseWord(c, a));
    text(row.secs, seconds === null ? '' : (Math.ceil(seconds * 10 - 1e-6) / 10).toFixed(1) + ' s');
    text(row.chance, a.note !== undefined ? a.note : a.chance === null ? '' : 'hit ' + Math.round(a.chance) + '%');
    const width = (100 * fraction).toFixed(2) + '%';
    if (width !== row.width) row.fill.style.width = row.width = width;
    // the aim that runs beside a cooldown, under it
    if (row.aim.hidden !== !a.aim) row.aim.hidden = !a.aim;
    if (a.aim) {
      const left = Math.max(0, a.aim.seconds - ahead), share = a.aim.seconds > 0 ? left / a.aim.seconds : 0;
      text(row.aimSecs, (Math.ceil(left * 10 - 1e-6) / 10).toFixed(1) + ' s');
      row.aimFill.style.width = (100 * (1 - (1 - a.aim.fraction) * share)).toFixed(2) + '%';
    }
  }

  const defOf = (kind, type) => (kind === 'weapon' ? STS.data.weapons : STS.data.devices)[type];
  const statsOf = (kind, d) => (kind === 'weapon'
    ? [['Impact', num(d.impact)], ['Range pref. / max', num(d.preferredRange) + ' / ' + num(d.maxRange)], ['Aim', num(d.aimTime) + ' s'],
      ...(d.chargeTime > 0 ? [['Charge', num(d.chargeTime) + ' s'], ['Charge energy', num(d.chargeRate) + '/s']] : []),
      ['Cooldown', num(d.cooldown) + ' s'], ['Energy per shot', num(d.shotEnergy)]]
    : [['Transfer', num(d.transferRate) + '/s'], ['Range', num(d.range)], ['Aim', num(d.aimTime) + ' s']]);

  const MODE = { takeIn: 'Take in', deploy: 'Deploy' };
  const hangarStats = d => [['Space', num(d.space)], ['Speed', num(d.deploySpeed) + ' per cycle'], ['Cycle', num(d.cycle) + ' s'], ['Range', num(d.range)],
    ['Energy while working', num(d.energyRate) + '/s']];
  const hangarsOf = (world, c) => STS.sim.combatView.hangars(world, c);
  /** A hangar card's state for paint(): the space in use stands where a weapon has its hit chance. */
  const hangarState = v => Object.assign({ chance: null, note: 'space ' + num(v.space.used) + '/' + num(v.space.size) }, v);

  /** The order stops the device short of its maximum range, or asks for more than it has: the distance it really fires at. */
  const capped = (group, m) => group.type === 'shootAtDistance' && group.limit > m.effectiveDistance;

  STS.ui.createWeaponPanel = function ({ debug, cancel, highlight, teamName, edit, open }) {
    const none = h('p', { class: 'dock-hint' }, 'No weapons, converters or hangars.');
    const list = h('div', { class: 'wg-list' });
    const el = h('div', { class: 'weapons', role: 'group', 'aria-label': 'Weapons' }, none, list);
    el.hidden = true;
    const cards = new Map();                                // device id -> card
    let shownFor = '';

    const targets = new WeakMap();                          // card element -> the craft id it is after, or null
    let hovered = null, tapped = null, pointer = 'mouse', sent = null, lit = null;
    const zoneOf = node => node && el.contains(node) ? node.closest('.wg') : null;
    function point() {
      const focus = document.activeElement, keyed = el.contains(focus) && focus.matches(':focus-visible') ? zoneOf(focus) : null;
      if (hovered && !hovered.isConnected) hovered = null;
      if (tapped && !tapped.isConnected) tapped = null;
      const zone = hovered || keyed || tapped, to = zone && targets.get(zone);
      if (zone !== lit) { if (lit) lit.classList.remove('aimed'); lit = zone; if (lit) lit.classList.add('aimed'); }
      const next = to ? { from: shownFor, to, anchor: zone } : null;
      if (next === sent || (next && sent && next.from === sent.from && next.to === sent.to && next.anchor === sent.anchor)) return;
      sent = next;
      highlight(next);
    }
    function clear() { hovered = tapped = null; point(); }
    el.addEventListener('pointerover', e => { if (e.pointerType === 'mouse') { hovered = zoneOf(e.target); point(); } });
    el.addEventListener('pointerleave', () => { hovered = null; point(); });
    el.addEventListener('focusin', point);
    el.addEventListener('focusout', point);
    el.addEventListener('click', e => {
      if (pointer === 'mouse' || e.detail === 0 || e.target.closest('button')) return;      // detail 0: a key press
      const zone = zoneOf(e.target);
      tapped = zone === tapped ? null : zone;
      point();
    });
    const press = e => {
      pointer = e.pointerType;
      if (!tapped || el.contains(e.target) || e.target.closest('.bf-canvas')) return;     // the map is there to be looked around
      tapped = null; point();
    };
    document.addEventListener('pointerdown', press, true);

    function drop() {
      for (const card of cards.values()) card.detach();
      cards.clear(); list.replaceChildren(); clear();
    }

    function makeCard(id, interactive) {
      const group = h('b', { class: 'wg-group' }), target = h('span'), order = h('div', { class: 'wg-order' }), name = h('div', { class: 'wg-name' });
      const phase = h('span', { class: 'wg-phase' }), secs = h('span', { class: 'wg-secs' }), chance = h('span', { class: 'wg-chance' }), fill = h('i');
      const aimSecs = h('span', { class: 'wg-secs' }), aimFill = h('i');
      const aim = h('div', { class: 'wg-aim' }, h('div', { class: 'wg-readout' }, h('span', { class: 'wg-phase' }, PHASE.aiming), aimSecs),
        h('div', { class: 'wg-bar', 'aria-hidden': 'true' }, aimFill));
      aim.hidden = true;
      const state = h('div', { class: 'wg-state' }, h('div', { class: 'wg-readout' }, phase, secs, chance),
        h('div', { class: 'wg-bar', 'aria-hidden': 'true' }, fill), aim);                         // the words say what the bars show
      const node = h('section', { class: 'wg', 'data-part': id, tabindex: '0' }, h('h3', { class: 'wg-head' }, group, target), order, name, state);
      const card = { el: node, group, target, order, name, state, phase, secs, chance, fill, aim, aimSecs, aimFill, width: '', btn: null, uid: null, tip: null,
        bay: interactive ? STS.ui.createHangarSections(teamName, edit, open) : null };
      card.detach = STS.ui.tooltip.attach(node, () => [
        h('b', null, card.tip.title),
        card.tip.source ? h('div', { class: 'tip-state' }, card.tip.source) : '',
        ...(card.bay ? card.bay.els : []),
        h('dl', { class: 'tip-stats' }, (card.tip.kind === 'hangar' ? hangarStats(card.tip.def()) : statsOf(card.tip.kind, card.tip.def())).map(([k, v]) => h('div', null, h('dt', null, k), h('dd', null, v))))
      ], { beside: true, passThrough: !interactive, interactive });   // beside the card (above it runs the line to the target), so over its neighbour
      if (debug) {
        card.btn = h('button', { type: 'button', class: 'btn btn-sm', onclick: e => {
          e.stopPropagation();                                // not a click on the card
          const all = [...list.querySelectorAll('button:not([hidden])')], at = all.indexOf(card.btn);
          cancel(card.uid);
          // the pressed button is gone: go to the one that took its place
          const left = [...list.querySelectorAll('button:not([hidden])')];
          if (card.btn.hidden && left.length) left[Math.min(at, left.length - 1)].focus({ preventScroll: true });
          else if (card.btn.hidden) { el.tabIndex = -1; el.focus({ preventScroll: true }); }
        } }, 'Cancel');
        node.append(card.btn);
      }
      return card;
    }

    function tick(world, c, alpha) {
      if (!c || c.id !== shownFor) return;                     // update() builds the cards
      for (const a of STS.sim.combatView.weaponRows(world, c)) {
        const card = cards.get(a.id);
        if (card) { paint(card, c, a, alpha * world.dt); targets.set(card.el, a.target); }
      }
      for (const v of hangarsOf(world, c)) {
        const card = cards.get(v.id);
        // the line goes to the craft that is taken in first; a deploy order is after a place, not a craft
        if (card) { paint(card, c, hangarState(v), alpha * world.dt); targets.set(card.el, v.mode === 'takeIn' && v.list.length ? v.list[0].id : null); }
      }
      point();                                                 // a target can change while it is pointed at
    }

    function update(world, c, alpha) {
      el.hidden = !c;
      if (!c) { shownFor = ''; drop(); return; }
      if (c.id !== shownFor) { drop(); shownFor = c.id; }
      const types = new Map(STS.mind.groupsOf(c).flatMap(g => g.devices.map(d => [d.id, d.type])));
      // one entry per device with the order it is under, in G order
      const devices = STS.sim.combatView.orderGroups(world, c).flatMap(o => o.members.map(m => ({ o, m })))
        .sort((a, b) => Number(a.m.group.slice(1)) - Number(b.m.group.slice(1)));
      const bays = hangarsOf(world, c);
      none.hidden = !!devices.length || !!bays.length;

      const ids = new Set(devices.map(d => d.m.id).concat(bays.map(v => v.id)));
      for (const [id, card] of cards) if (!ids.has(id)) { card.detach(); card.el.remove(); cards.delete(id); }
      const nodes = devices.map(({ o, m }) => {
        let card = cards.get(m.id);
        if (!card) cards.set(m.id, card = makeCard(m.id));
        const gun = c.weapons.find(w => w.id === m.id), def = () => gun ? STS.rules.weaponDef(gun) : defOf(m.kind, types.get(m.id)), name = def().name;
        card.el.dataset.stripe = STS.ui.groupStripe(Number(m.group.slice(1)));
        text(card.group, m.group);
        text(card.target, o.target === null ? '' : '\u2192 ' + o.target);
        const done = m.progress === null ? '' : ' (' + Math.floor(m.progress) + '/' + num(o.limit) + ')';
        const short = capped(o, m) ? ' (fires \u2264 ' + num(m.effectiveDistance) + ')' : '';
        text(card.order, (o.type ? (HEADLINE[o.type] || (() => o.type))(o.limit) : 'No order') + done + short);
        text(card.name, name);
        const by = m.task ? [m.task] : m.manual ? ['manual'] : [];
        card.tip = { title: m.group + ' \u00b7 ' + name, source: by.length ? 'Ordered by: ' + by.join(', ') : '', kind: m.kind, def };
        card.el.setAttribute('aria-label', [m.group, name, card.target.textContent, card.order.textContent].filter(Boolean).join(' '));
        if (card.btn) {
          card.uid = m.uid;
          card.btn.hidden = !m.manual;
          card.btn.setAttribute('aria-label', 'Cancel the order of ' + m.group + ' ' + name);
        }
        return card.el;
      });
      // hangars come last: their G numbers follow the weapons and converters
      nodes.push(...bays.map(v => {
        let card = cards.get(v.id);
        if (!card) cards.set(v.id, card = makeCard(v.id, true));
        const def = () => STS.data.devices[v.type], name = def().name + ' ' + v.number;
        card.el.dataset.stripe = STS.ui.groupStripe(Number(v.group.slice(1)));
        text(card.group, v.group);
        const first = v.mode === 'takeIn' && v.list.length ? '\u2192 ' + v.list[0].id + (v.list.length > 1 ? ' +' + (v.list.length - 1) : '')
          : v.mode === 'deploy' ? '\u2192 (' + Math.round(v.at.x) + ', ' + Math.round(v.at.y) + ')' : '';
        text(card.target, first);
        text(card.order, v.mode ? MODE[v.mode] + ' ' + v.list.length + ' craft' : 'No order');
        text(card.name, name);
        const by = v.task || (v.manual ? 'manual' : '');
        card.tip = { title: v.group + ' \u00b7 ' + name, source: by ? 'Ordered by: ' + by : '', kind: 'hangar', def };
        card.el.setAttribute('aria-label', [v.group, name, card.target.textContent, card.order.textContent].filter(Boolean).join(' '));
        if (card.bay.update(v, c.team)) STS.ui.tooltip.refresh(card.el);
        if (card.btn) {
          card.uid = v.uid;
          card.btn.hidden = !v.manual;
          card.btn.setAttribute('aria-label', 'Cancel the order of ' + v.group + ' ' + name);
        }
        return card.el;
      }));
      arrange(list, nodes);
      tick(world, c, alpha);                                    // a new card is never shown empty
    }
    return { el, update, tick, clear, dispose: () => { drop(); document.removeEventListener('pointerdown', press, true); } };
  };

  STS.ui.linkParts = function (container) {
    let marked = [];
    function mark(from) {
      const at = from && from.closest ? from.closest('[data-part]') : null;
      const next = at && container.contains(at) ? [...container.querySelectorAll('[data-part="' + CSS.escape(at.dataset.part) + '"]')] : [];
      marked.forEach(x => x.classList.remove('linked'));
      next.forEach(x => x.classList.add('linked'));
      marked = next;
    }
    container.addEventListener('pointerover', e => mark(e.target));
    container.addEventListener('pointerleave', () => mark(null));
    container.addEventListener('focusin', e => mark(e.target));
    container.addEventListener('focusout', e => mark(e.relatedTarget));
  };
})();
