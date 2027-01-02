/* Actions (docs/ed/ACTIONS.md): persistent orders stored on a craft (craft.actions) and run every tick. Pure: no DOM, no random
   numbers. One action per slot; a new one replaces the old, an identical one is kept as it is (rule 1; a hangar order is extended). Holding is the absence of a move action
   (rule 7). Tasks run through actions (mind/tasks.js, the owner is the task's uid); an order without an owner is a manual one (D33).

   A type is { slotKind, params: [names],
     unavailable(world, craft) -> reason | null      the craft cannot take this type at all
     check(world, craft, params, slot) -> reason | null    this order is refused
     assignees(world, craft) -> [{ slot, label, reason }]  optional: one row per component (else one row, the slot kind)
     step(world, craft, action) -> reason | null     the action is over ('completed' | 'cancelled')
     apply(world, craft, action) -> state            drive the device (not while offline); 'completed' ends the action
     release(world, craft, action, reason)           the action left the craft
     start(world, craft, action)                     optional: a new action, before its first tick
     extend(world, craft, action, params)            optional: an order of the same type on the slot adds to the action instead of replacing it
     aboard: true }                                  a craft in a hangar can be given this type (no other) */
(function (root) {
  'use strict';
  const STS = root.STS = root.STS || {}, sim = STS.sim = STS.sim || {};
  const types = new Map();
  const hooks = {};   // manual(world, craft, slot): an order without an owner took the slot (mind/tasks.js, D33)

  const register = (type, spec) => types.set(type, spec);
  const list = craft => craft.actions.slice();
  const no = reason => ({ ok: false, reason });
  const insideMap = (world, p) => Number.isFinite(p.x) && Number.isFinite(p.y) && p.x >= 0 && p.x <= world.width && p.y >= 0 && p.y <= world.height;

  /** The params a type names, copied, so that two equal orders compare equal and the caller's object is not kept. */
  function normalize(spec, params) {
    const out = {};
    for (const k of spec.params) {
      const v = (params || {})[k];
      out[k] = !Array.isArray(v) ? v : k === 'partIds' ? [...new Set(v)].sort() : k === 'targetIds' ? [...new Set(v)] : v.slice();   // parts: a set; craft to carry keep their order, once each
    }
    return out;
  }

  function remove(world, c, a, reason) {
    const i = c.actions.indexOf(a);
    if (i < 0) return false;
    c.actions.splice(i, 1);
    const spec = types.get(a.type);
    if (spec.release) spec.release(world, c, a, reason);
    world.events.emit('ActionEnded', { craftId: c.id, uid: a.uid, actionType: a.type, slot: a.slot, owner: a.owner, reason });
    return true;
  }

  /** One tick of one action: end it, pause it while the craft is offline (rule 4), or drive its device. */
  function advance(world, c, a) {
    const spec = types.get(a.type), end = spec.step && spec.step(world, c, a);
    if (end) return remove(world, c, a, end);
    if (sim.isOffline(world, c)) { a.state = 'paused'; return; }
    const state = spec.apply(world, c, a);
    if (state === 'completed') remove(world, c, a, state); else a.state = state;
  }

  /** Order an action. opts.owner: the uid of the task it belongs to. Returns { ok, action?, reason? }; a refusal changes nothing.
      An action that is over at once (a marker) is returned although it is no longer on the craft. */
  function set(world, craftId, order, opts = {}) {
    const c = world.byId.get(craftId), spec = order && types.get(order.type);
    if (!c) return no('unknown craft');
    if (!spec) return no('unknown action type');
    if (c.condition === 'destroyed') return no('destroyed');
    if (c.aboard && !spec.aboard) return no('it is aboard');
    const named = order.params && world.byId.get(order.params.targetId != null ? order.params.targetId : order.params.assigneeId);
    if (named && named.aboard) return no('target is aboard');
    const slot = order.slot || (spec.slotOf ? spec.slotOf(order.params || {}) : spec.slotKind);
    if (slot !== spec.slotKind && !slot.startsWith(spec.slotKind + ':')) return no('wrong slot');
    const params = normalize(spec, order.params), owner = opts.owner != null ? opts.owner : null;
    const refused = (spec.unavailable && spec.unavailable(world, c)) || (spec.check && spec.check(world, c, params, slot));
    if (refused) return no(refused);
    const old = c.actions.find(a => a.slot === slot);
    const adds = !!old && old.type === order.type && !!spec.extend;
    if (adds) spec.extend(world, c, old, params);
    if (adds || (old && old.type === order.type && JSON.stringify(old.params) === JSON.stringify(params))) {   // rule 1: the device state stays
      old.owner = owner; old.progress = { shots: 0, hits: 0, given: 0 };
      if (owner != null && hooks.ordered) hooks.ordered(world, c, old);
      if (owner == null && hooks.manual) hooks.manual(world, c, slot);
      return { ok: true, action: old };
    }
    if (old) remove(world, c, old, 'replaced');
    listen(world);
    const action = { uid: ++world.actionSeq, type: order.type, slot, params, owner, state: 'pending', progress: { shots: 0, hits: 0, given: 0 } };
    c.actions.push(action);
    if (spec.start) spec.start(world, c, action);
    if (owner != null && hooks.ordered) hooks.ordered(world, c, action);
    world.events.emit('ActionSet', { craftId: c.id, uid: action.uid, actionType: action.type, slot });
    advance(world, c, action);
    if (owner == null && hooks.manual) hooks.manual(world, c, slot);
    return { ok: true, action };
  }

  function cancel(world, craftId, uid, reason = 'cancelled') {
    const c = world.byId.get(craftId), a = c && c.actions.find(x => x.uid === uid);
    return a ? { ok: remove(world, c, a, reason) } : no(c ? 'unknown action' : 'unknown craft');
  }

  /** Holding (rule 7): the move action goes, whoever gave it, and the craft stops. */
  function hold(world, craftId) {
    const c = world.byId.get(craftId), a = c && c.actions.find(x => x.slot === 'move');
    if (a) remove(world, c, a, 'cancelled'); else if (c) sim.halt(world, c);
  }

  /** Where a craft could take this type of action: [{ slot, label, available, reason }] (the command menu). */
  function assignees(world, craft, type) {
    const spec = types.get(type);
    if (!spec) return [];
    const reason = craft.condition === 'destroyed' ? 'destroyed' : craft.aboard && !spec.aboard ? 'it is aboard' : (spec.unavailable && spec.unavailable(world, craft)) || null;
    const rows = spec.assignees ? spec.assignees(world, craft) : [{ slot: spec.slotKind, label: spec.label }];
    return rows.map(r => { const why = reason || r.reason || null; return { slot: r.slot, label: r.label, available: !why, reason: why }; });
  }

  const taskGone = (c, a) => a.owner != null && !(c.mind && Object.values(c.mind.tasks).some(q => q.some(inst => inst.uid === a.owner)));

  /** Per craft, every tick, after power switching and before the tasks (HANDOFF.md, "The simulation"). Removal by rule 3. */
  function stepCraftActions(world, c) {
    for (const a of list(c)) {
      if (!c.actions.includes(a)) continue;
      if (c.condition === 'destroyed' || taskGone(c, a)) remove(world, c, a, 'cancelled');
      else advance(world, c, a);
    }
  }

  // ---------- movement ----------
  const enginesOff = (world, c) => c.systems.engines ? null : 'its engines are off (craft is ' + c.condition + ')';

  register('move', { slotKind: 'move', label: 'Engines', params: ['x', 'y'],
    unavailable: enginesOff,
    check: (world, c, p) => insideMap(world, p) ? null : 'destination is outside the map',
    step(world, c, a) {
      if (!c.systems.engines) return 'cancelled';
      return !c.dest && !c.jump && c.x === a.params.x && c.y === a.params.y ? 'completed' : null;
    },
    apply(world, c, a) {
      if (c.jump) return 'paused';
      const { x, y } = a.params;
      if (c.dest && c.dest.x === x && c.dest.y === y) return 'running';
      return sim.orderMove(world, c.id, x, y).ok ? 'running' : 'waiting';
    },
    release(world, c, a, reason) { if (reason === 'cancelled') sim.halt(world, c); },     // rule 7
  });

  // Keep distance: go to the point of the circle (radius: the ordered distance, centre: the target) that is closest to the craft, and stop.
  // Every rules.keepDistance.interval seconds the point is taken again, under way or stopped, and assigned when it is at least
  // rules.keepDistance.minMove from the current one (the destination, or the craft when stopped). It never completes (rule 3).
  // action.leg is the last move ordered, { side }: 1 closing in, -1 backing off, 0 no early stop (braking already).
  const dist = (p, q) => Math.hypot(p.x - q.x, p.y - q.y);

  /** The point of the circle closest to the craft that lies on the map: { x, y, radius, onCircle }. Craft cannot overlap, so the radius
      is never below the two hulls' radii. When the closest point is off the map, the nearest crossing of the circle and a map edge. */
  function keepPoint(world, c, t, distance) {
    const radius = Math.max(distance, c.radius + t.radius), d = dist(c, t);
    const ux = d > EPS ? (c.x - t.x) / d : Math.cos(c.heading), uy = d > EPS ? (c.y - t.y) / d : Math.sin(c.heading);
    const near = { x: t.x + ux * radius, y: t.y + uy * radius };
    if (insideMap(world, near)) return Object.assign(near, { radius, onCircle: true });
    const edges = [];
    for (const x of [0, world.width]) {
      const h = Math.sqrt(radius * radius - (x - t.x) * (x - t.x));              // NaN when the circle does not reach this edge
      edges.push({ x, y: t.y - h }, { x, y: t.y + h });
    }
    for (const y of [0, world.height]) {
      const w = Math.sqrt(radius * radius - (y - t.y) * (y - t.y));
      edges.push({ x: t.x - w, y }, { x: t.x + w, y });
    }
    const on = edges.filter(p => insideMap(world, p)).sort((p, q) => dist(c, p) - dist(c, q));
    if (on.length) return Object.assign(on[0], { radius, onCircle: true });
    const clampTo = (v, max) => Math.max(0, Math.min(max, v));                   // the whole map is inside the circle
    return { x: clampTo(near.x, world.width), y: clampTo(near.y, world.height), radius, onCircle: false };
  }

  /** Would the craft, braking now, end at or past the ordered distance? (A target that moved can bring that before the destination.) */
  function reached(c, t, radius, side) {
    const stop = c.speed * c.speed / (2 * c.accel);
    const end = { x: c.x + Math.cos(c.heading) * stop, y: c.y + Math.sin(c.heading) * stop };
    return (dist(end, t) - radius) * side <= 0;
  }

  register('keepDistance', { slotKind: 'move', label: 'Engines', params: ['targetId', 'distance'],
    unavailable: enginesOff,
    assignees: () => [{ slot: 'move', label: 'Hull' }],
    check(world, c, p) {
      const t = world.byId.get(p.targetId);
      if (!t) return 'unknown target';
      if (t === c) return 'it cannot target itself';
      if (t.condition === 'destroyed') return 'target is destroyed';
      return above0(p.distance) ? null : 'distance must be above 0';
    },
    step(world, c, a) {
      const t = world.byId.get(a.params.targetId);
      return !c.systems.engines || !t || t.condition === 'destroyed' ? 'cancelled' : null;
    },
    apply(world, c, a) {
      if (c.jump) return 'paused';
      const t = world.byId.get(a.params.targetId), rule = STS.data.rules.keepDistance, first = a.checkedTick == null;
      if (first || world.tick - a.checkedTick >= Math.round(rule.interval / world.dt)) {   // under way or stopped alike
        a.checkedTick = world.tick;
        const p = keepPoint(world, c, t, a.params.distance), now = !first && c.dest || c;   // a new order measures from the craft
        if (dist(now, p) >= rule.minMove && sim.orderMove(world, c.id, p.x, p.y).ok) {
          a.leg = { side: p.onCircle ? Math.sign(dist(c, t) - p.radius) : 0 };
          return 'running';
        }
        if (first) { sim.halt(world, c); a.leg = { side: 0 }; }                  // the replaced order's course is dropped
      }
      if (!c.dest) return 'waiting';
      const radius = Math.max(a.params.distance, c.radius + t.radius);
      if (a.leg && a.leg.side && reached(c, t, radius, a.leg.side)) { a.leg.side = 0; sim.halt(world, c); }
      return 'running';
    },
    release(world, c, a, reason) { if (reason !== 'replaced') sim.halt(world, c); },       // rule 7
  });

  register('jump', { slotKind: 'move', label: 'Engines', params: ['x', 'y'],
    unavailable: () => 'jump is not implemented',                                          // sim/jump.js stays unconnected (D12)
  });

  // ---------- shooting ----------
  // One implementation, five types. A limit is a gate on the weapon (opts, given to assignTarget) or a count that ends the action.
  // Range, hit chance and energy only make it wait; projectiles already fired fly on when it ends.
  const above0 = v => Number.isFinite(v) && v > 0, count = v => Number.isInteger(v) && v >= 1;
  const SHOOT = {
    shoot: {},
    shootAtDistance: { param: 'distance', valid: above0, refusal: 'distance must be above 0', opts: v => ({ range: v }) },
    shootAtHitChance: { param: 'hitChance', valid: v => Number.isFinite(v) && v >= 0 && v <= 100, refusal: 'hit chance must be from 0 to 100',
      opts: v => ({ minChance: v }) },
    shootTimes: { param: 'times', valid: count, refusal: 'times must be a whole number, 1 or more', ends: 'shots' },
    shootUntilHits: { param: 'hits', valid: count, refusal: 'hits must be a whole number, 1 or more', ends: 'hits' },
  };
  const weaponAt = (c, slot) => c.weapons.findIndex(w => 'weapon:' + w.id === slot);
  const weaponsOff = (world, c) => c.systems.weapons ? null : 'its weapons are off (craft is ' + c.condition + ')';
  const weaponRows = (world, c) => c.weapons.map((w, i) => ({ slot: 'weapon:' + w.id, label: STS.rules.weaponDef(w).name + ' ' + (i + 1),
    reason: c.partsOff.includes(w.id) ? 'switched off' : null }));

  function shootType(limit) {
    return { slotKind: 'weapon', label: 'Weapon', params: limit.param ? ['targetId', limit.param] : ['targetId'],
      unavailable: weaponsOff,
      assignees: weaponRows,
      check(world, c, p, slot) {
        const t = world.byId.get(p.targetId);
        if (weaponAt(c, slot) < 0) return 'no such weapon';
        if (!t) return 'unknown target';
        if (t === c) return 'it cannot target itself';
        if (t.condition === 'destroyed') return 'target is destroyed';
        return limit.param && !limit.valid(p[limit.param]) ? limit.refusal : null;
      },
      step(world, c, a) {
        const t = world.byId.get(a.params.targetId);
        return !c.systems.weapons || !t || t.condition === 'destroyed' ? 'cancelled' : null;
      },
      apply(world, c, a) {                                                      // every tick: a choice of the same target keeps the aim
        const i = weaponAt(c, a.slot), w = c.weapons[i], opts = limit.opts && limit.opts(a.params[limit.param]);
        if (c.jump || !sim.assignTarget(world, c.id, i, a.params.targetId, opts).ok || !sim.weaponUsable(c, w)) return 'paused';
        const def = STS.rules.weaponDef(w);
        return sim.holdsFire(c, w, def, sim.shotOdds(world, c, w, world.byId.get(w.target))) ? 'waiting' : 'running';
      },
      release(world, c, a, reason) {
        const i = weaponAt(c, a.slot), w = c.weapons[i];
        if (!w || w.target !== a.params.targetId) return;                        // something else has the weapon now
        if (reason === 'replaced') { w.holdRange = null; w.minChance = null; }   // the next order may keep this aim
        else sim.clearTarget(world, c.id, i);
      },
    };
  }
  for (const type of Object.keys(SHOOT)) register(type, shootType(SHOOT[type]));

  /** A shot fired or a hit arriving counts for the action on that weapon, when it is at the action's target. */
  function tally(world, ev, key) {
    const c = world.byId.get(ev.shooterId), a = c && c.actions.find(x => x.slot === 'weapon:' + ev.weaponId);
    if (!a || a.params.targetId !== ev.targetId) return;
    a.progress[key]++;
    const limit = SHOOT[a.type];
    if (limit.ends === key && a.progress[key] >= a.params[limit.param]) remove(world, c, a, 'completed');
  }

  const listening = new WeakSet();
  function listen(world) {
    if (listening.has(world)) return;
    listening.add(world);
    world.events.on('ShotFired', ev => tally(world, ev, 'shots'));
    world.events.on('ProjectileArrived', ev => { if (ev.hit) tally(world, ev, 'hits'); });
    world.events.on('DestinationReached', ev => {                              // completed in the tick of arrival
      const c = world.byId.get(ev.craftId), a = c && c.actions.find(x => x.slot === 'move');
      if (a && a.params.x === ev.x && a.params.y === ev.y) remove(world, c, a, 'completed');
    });
  }

  // ---------- energy transfer ----------
  // One implementation, two types. The action ends when the target is full, leaves range after having been in it, or has had the amount.
  // Out of range before that, or an empty giver, only makes it wait. converter.js asks how much it may still give and reports what it gave.
  const converterAt = (c, slot) => c.converters.findIndex(v => 'converter:' + v.id === slot);
  const converterRows = (world, c) => c.converters.map((v, i) => ({ slot: 'converter:' + v.id, label: STS.data.devices[v.type].name + ' ' + (i + 1),
    reason: c.partsOff.includes(v.id) ? 'switched off' : null }));
  const inReach = (c, v, t) => Math.hypot(t.x - c.x, t.y - c.y) <= STS.data.devices[v.type].range;
  const EPS = 1e-9;                                                          // math
  const actionOn = (c, v) => c.actions.find(a => a.slot === 'converter:' + v.id);

  function transferType(capped) {
    return { slotKind: 'converter', label: 'Converter', params: capped ? ['targetId', 'amount'] : ['targetId'],
      unavailable: weaponsOff,                                               // a converter is mounted like a weapon
      assignees: converterRows,
      check(world, c, p, slot) {
        const t = world.byId.get(p.targetId);
        if (converterAt(c, slot) < 0) return 'no such converter';
        if (!t) return 'unknown target';
        if (t === c) return 'it cannot target itself';
        if (t.condition === 'destroyed') return 'target is destroyed';
        return capped && !above0(p.amount) ? 'amount must be above 0' : null;
      },
      step(world, c, a) {
        const t = world.byId.get(a.params.targetId), v = c.converters[converterAt(c, a.slot)];
        if (!c.systems.weapons || !t || t.condition === 'destroyed') return 'cancelled';
        if (t.energy >= t.energyMax || (capped && a.progress.given >= a.params.amount - EPS)) return 'completed';
        if (inReach(c, v, t)) a.wasInRange = true;
        else if (a.wasInRange) return 'completed';
        return null;
      },
      apply(world, c, a) {
        const i = converterAt(c, a.slot), v = c.converters[i], id = a.params.targetId;
        if (v.target === id && v.state === 'halted') sim.clearConverterTarget(world, c.id, i);      // left over from an earlier order
        if (!sim.assignAllyTarget(world, c.id, i, id).ok || !sim.weaponUsable(c, v)) return 'paused';
        return c.energy > 0 && inReach(c, v, world.byId.get(id)) ? 'running' : 'waiting';
      },
      release(world, c, a, reason) {                                         // replaced: the next order may keep this aim
        const i = converterAt(c, a.slot);
        if (reason !== 'replaced' && c.converters[i].target === a.params.targetId) sim.clearConverterTarget(world, c.id, i);
      },
    };
  }
  register('transfer', transferType(false));
  register('transferAmount', transferType(true));

  /** How much this converter may give now: nothing to a target its order does not name, at most what is left of an ordered amount. */
  function transferAllowance(c, v) {
    const a = actionOn(c, v);
    if (!a) return Infinity;
    if (a.params.targetId !== v.target) return 0;
    return a.type === 'transferAmount' ? Math.max(0, a.params.amount - a.progress.given) : Infinity;
  }
  function transferred(c, v, amount) {
    const a = actionOn(c, v);
    if (a) a.progress.given += amount;
  }

  // ---------- power ----------
  /** Is the running switch the one this action started? */
  const ownSwitch = (c, a) => !!c.power && !!a.started && c.power.endTick === a.started.endTick && c.power.mode === a.started.mode &&
    c.power.ids.join() === a.started.ids.join();

  function powerType(mode) {
    const off = mode === 'off';
    return { slotKind: 'power', label: 'Power', params: ['partIds'], aboard: true,
      check(world, c, p) {
        const known = new Set(sim.powerParts(c).map(x => x.id));
        return Array.isArray(p.partIds) && p.partIds.length && p.partIds.every(id => known.has(id)) ? null : 'unknown part';
      },
      step(world, c, a) {
        if (sim.isOffline(world, c)) return null;
        const ids = a.params.partIds, switching = c.power && c.power.ids.some(id => ids.includes(id));
        return !switching && ids.every(id => c.partsOff.includes(id) === off) ? 'completed' : null;
      },
      apply(world, c, a) {
        if (c.power) return ownSwitch(c, a) ? 'running' : 'waiting';                        // one switch at a time
        if (!sim.switchParts(world, c.id, a.params.partIds, mode).ok) return 'waiting';
        a.started = { mode, ids: c.power.ids.slice(), endTick: c.power.endTick };
        return 'running';
      },
      release(world, c, a, reason) { if (reason !== 'completed' && ownSwitch(c, a)) c.power = null; },   // an unfinished switch changes nothing
    };
  }
  register('switchOn', powerType('on'));
  register('switchOff', powerType('off'));

  // Switch preset (a hull order): the countdown and the switches after it run on the craft (energy.js). A preset that changes
  // nothing is over at once. It takes the place of a switch order that is running.
  register('switchPreset', { slotKind: 'preset', label: 'Hull', params: ['preset'], aboard: true,
    check: (world, c, p) => (!(p.preset in c.powerPresets) ? 'unknown preset' : c.powerPresets[p.preset] ? null : 'nothing is recorded in that preset'),
    step(world, c, a) { return a.started && !(c.presetRun && c.presetRun.uid === a.uid) ? 'completed' : null; },
    apply(world, c, a) {
      if (a.started) return 'running';
      for (const other of list(c)) if (other.slot === 'power') remove(world, c, other, 'cancelled');
      c.power = null;
      a.started = true;
      return sim.startPreset(world, c, a.params.preset, a.uid) ? 'running' : 'completed';
    },
    release(world, c, a, reason) { if (reason !== 'completed' && c.presetRun && c.presetRun.uid === a.uid) sim.cancelPreset(c); },
  });

  // ---------- hangar ----------
  // The list of craft lives on the hangar (hangar.js: the cycles and the list edits work on it), so the action does not keep targetIds.
  // Ordering the same type again adds to the list; the cycle runs on. For deploy, the newest position is the one for the whole list.
  // Range and space are not asked about: the cycle does that. hangar.js ends the action when the order ends.
  const hangarAt = (c, slot) => c.hangars.find(h => 'hangar:' + h.id === slot);
  const hangarRows = (world, c) => c.hangars.map((h, i) => ({ slot: 'hangar:' + h.id, label: STS.data.devices[h.type].name + ' ' + (i + 1),
    reason: c.partsOff.includes(h.id) ? 'switched off' : null }));
  const hangarUnavailable = (world, c) => !c.hangars.length ? 'it has no hangar'
    : c.systems.weapons ? null : 'its hangar cannot be used (craft is ' + c.condition + ')';

  /** The first refusal among the chosen craft: one bad entry refuses the whole order. */
  function craftRefusal(ids, refusalOf) {
    if (!Array.isArray(ids) || !ids.length) return 'no craft chosen';
    for (const id of ids) { const why = refusalOf(id); if (why) return why; }
    return null;
  }

  function hangarType(label, params, check) {
    const position = a => (a.type === 'deploy' ? { x: a.params.x, y: a.params.y } : null);
    return { slotKind: 'hangar', label, params,
      unavailable: hangarUnavailable,
      assignees: hangarRows,
      check(world, c, p, slot) {
        const h = hangarAt(c, slot);
        return h ? check(world, c, p, h) : 'no such hangar';
      },
      start(world, c, a) {
        sim.hangarStart(hangarAt(c, a.slot), a.type, a.params.targetIds, position(a));
        delete a.params.targetIds;
      },
      extend(world, c, a, p) {
        const h = hangarAt(c, a.slot);
        for (const id of p.targetIds) sim.hangarAppend(world, c.id, h.id, id);     // one already listed stays where it is
        delete p.targetIds;
        Object.assign(a.params, p);
        h.at = position(a);
      },
      step(world, c, a) {
        if (!c.systems.weapons) return 'cancelled';
        return hangarAt(c, a.slot).mode === a.type ? null : 'completed';
      },
      apply(world, c, a) {
        const h = hangarAt(c, a.slot);
        if (!sim.weaponUsable(c, h)) return 'paused';
        return h.state === 'working' ? 'running' : 'waiting';
      },
      release(world, c, a) { sim.hangarStop(hangarAt(c, a.slot)); },               // replaced or cancelled: every point is lost
    };
  }

  /** Why this craft cannot be listed to be taken in, or null (also asked by the command table). */
  function takeInRefusal(world, c, id) {
    const t = world.byId.get(id);
    if (!t) return 'unknown target';
    if (t === c) return 'it cannot take itself in';
    if (t.aboard) return 'target is aboard';
    if (t.removed || (t.bloom && t.bloom.consumed)) return 'nothing of it is left';
    return t.condition === 'destroyed' ? 'it is a wreck' : null;
  }
  register('takeIn', hangarType('Take in', ['targetIds'], (world, c, p) => craftRefusal(p.targetIds, id => takeInRefusal(world, c, id))));
  register('deploy', hangarType('Deploy', ['targetIds', 'x', 'y'], (world, c, p, h) =>
    craftRefusal(p.targetIds, id => (h.stored.includes(id) ? null : 'it is not in this hangar'))
      || (insideMap(world, p) ? null : 'position is outside the map')));

  // ---------- marker ----------
  register('placeMarker', { slotKind: 'marker', label: 'Marker', params: ['markerType', 'x', 'y', 'range', 'value', 'lifetime', 'assignees', 'targetId'],   // the last five: optional
    unavailable: (world, c) => c.mind ? null : 'it cannot place markers',
    check(world, c, p) {
      const def = STS.mind.data().markerTypes[p.markerType];
      if (!def) return 'unknown marker type';
      if (!def.implemented) return 'marker type not implemented';
      if (def.onTarget) {                                                  // Counted dead: on the target craft, no position
        const t = world.byId.get(p.targetId);
        return !t ? 'unknown target' : t.condition === 'destroyed' ? 'target is destroyed' : null;
      }
      if (def.onCraft) return 'this marker is placed on a craft';
      return insideMap(world, p) ? null : 'position is outside the map';
    },
    apply(world, c, a) {
      STS.mind.addMarker(world, c, a.params.markerType, [a.params.x, a.params.y], a.params);
      c.mind.lastMarkAt = world.tick;
      return 'completed';
    },
  });

  // The Team marker goes on a craft of the own side. It has a slot of its own and does not count as the craft's last marking, so that
  // ordering it ends no task and changes nothing about what the craft decides.
  register('placeTeamMarker', { slotKind: 'teamMarker', label: 'Marker', params: ['targetId', 'lifetime'],   // lifetime: optional
    unavailable: (world, c) => c.mind ? null : 'it cannot place markers',
    check(world, c, p) {
      const t = world.byId.get(p.targetId);
      if (!t) return 'unknown target';
      if (t === c) return 'it cannot target itself';
      if (t.condition === 'destroyed') return 'target is destroyed';
      if (t.team !== c.team) return 'it is not an ally';
      return p.lifetime == null || above0(p.lifetime) ? null : 'lifetime must be above 0';
    },
    step: (world, c, a) => world.byId.get(a.params.targetId).condition === 'destroyed' ? 'cancelled' : null,
    apply(world, c, a) {
      const t = world.byId.get(a.params.targetId);
      STS.mind.addMarker(world, c, 'team', [t.x, t.y], a.params);
      return 'completed';
    },
  });

  // Clearing and changing a marker are not decisions: each marker has its own slot, so they run beside everything else,
  // placeMarker included, and a craft can handle as many as it needs.
  const NOT_ASSIGNED = 'not assigned to this marker';
  function markerEdit(params, check, edit) {
    return { slotKind: 'markerEdit', label: 'Marker', params, slotOf: p => 'markerEdit:' + p.markerId,
      unavailable: (world, c) => c.mind ? null : 'it cannot handle markers',
      check: (world, c, p) => STS.mind.editableMarker(world, c, p.markerId) ? check(world, p) : NOT_ASSIGNED,
      step: (world, c, a) => STS.mind.editableMarker(world, c, a.params.markerId) ? null : 'cancelled',
      apply(world, c, a) { edit(world, c, a.params); return 'completed'; },
    };
  }
  register('assignMarker', markerEdit(['markerId', 'assigneeId'], (world, p) => {
    const t = world.byId.get(p.assigneeId), m = world.markers.find(x => x.id === p.markerId);
    if (!t) return 'unknown target';
    if (t.condition === 'destroyed') return 'target is destroyed';
    if (t.team !== m.side) return 'it is not an ally';
    return m.assignees.includes(t.id) ? 'already assigned' : null;
  }, (world, c, p) => STS.mind.assignMarker(world, c, p.markerId, p.assigneeId)));
  register('clearMarker', markerEdit(['markerId'], () => null, (world, c, p) => STS.mind.clearMarker(world, c, p.markerId)));
  const CHANGES = ['x', 'y', 'range', 'value', 'lifetime', 'targetId', 'data'];
  register('modifyMarker', markerEdit(['markerId', ...CHANGES], (world, p) => {
    if (CHANGES.every(k => p[k] == null)) return 'nothing to change';
    if ((p.x != null || p.y != null) && world.markers.find(m => m.id === p.markerId).onCraft) return 'a marker on a craft has no position';
    if ((p.x != null && !(p.x >= 0 && p.x <= world.width)) || (p.y != null && !(p.y >= 0 && p.y <= world.height))) return 'position is outside the map';
    if ((p.range != null && !above0(p.range)) || (p.lifetime != null && !above0(p.lifetime))) return 'range and lifetime must be above 0';
    if (p.value != null && !Number.isFinite(p.value)) return 'value must be a number';
    return p.data != null && (typeof p.data !== 'object' || Array.isArray(p.data)) ? 'data must be an object' : null;
  }, (world, c, p) => STS.mind.modifyMarker(world, c, p.markerId, p)));

  sim.actions = { register, set, cancel, hold, list, assignees, takeInRefusal, transferAllowance, transferred, hooks };
  sim.craftSteps.push(stepCraftActions);
  sim.aboardSteps.push(stepCraftActions);                    // aboard, only power orders exist (hangar.js ends the others)
})(typeof globalThis !== 'undefined' ? globalThis : window);
