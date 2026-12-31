/* Craft aboard a hangar, and the hangar's take in and deploy cycles (docs/HANGAR-PLAN.md). Pure: no DOM, no three.js. Loaded after world.js.
   A craft aboard leaves world.crafts for world.aboard and stays in world.byId, so whatever walks the craft on the map passes it by.
   Both lists, and a hangar's `stored`, are changed only here. store() and release() do not check range, space or energy: that is the
   hangar cycles' to do (stepHangars). store() passes what works on the craft to the carrier, ends everything the craft was doing, except switching its own parts on and off.
   Draws: 2 (angle, distance) for every shot in flight at a stored craft that would have hit. */
(function (root) {
  'use strict';
  const STS = root.STS = root.STS || {};
  const sim = STS.sim = STS.sim || {};

  const refuse = reason => ({ ok: false, reason });
  /** Put a craft into a list that is kept in c.order (battle order), so that a returning craft takes its old place. */
  function insert(list, c) {
    const i = list.findIndex(o => o.order > c.order);
    list.splice(i < 0 ? list.length : i, 0, c);
  }

  /** What a craft taken aboard stops doing: its tasks, its orders (all but the player's power switching), movement, targets and hangar jobs.
      What it keeps: energy, parts, shield, cooldowns, power switches the player ordered, and its own cargo. */
  function stopAll(world, c) {
    // movement first, so that an ending move order finds the craft at rest and does not order a braking move
    if (c.dest) { c.dest = null; world.events.emit('MoveCancelled', { craftId: c.id, reason: 'stored' }); }
    c.speed = 0; c.vx = 0; c.vy = 0;
    sim.cancelJump(world, c);
    if (c.mind) for (const inst of Object.values(c.mind.tasks).flat()) STS.mind.endTask(world, c, inst, 'cancelled', true);
    for (const a of c.actions.slice()) if (a.type !== 'switchOn' && a.type !== 'switchOff') sim.actions.cancel(world, c.id, a.uid);
    c.weapons.forEach((w, i) => { sim.cancelCharge(world, c, w, 'stored'); sim.clearTarget(world, c.id, i); });
    c.converters.forEach((v, i) => sim.clearConverterTarget(world, c.id, i));
    for (const h of c.hangars) hangarStop(h);
    c.task = null;
  }

  /** Replace one craft id by another in an object that names craft: action params, a task payload, a marker. */
  function rename(o, from, to) {
    for (const k of ['targetId', 'assigneeId', 'allyId']) if (o[k] === from) o[k] = to;
    if (o.assignees && o.assignees.includes(from)) o.assignees = [...new Set(o.assignees.map(id => (id === from ? to : id)))];
  }
  const MARKER_ORDERS = ['placeMarker', 'modifyMarker'];   // they name the craft a marker is about, which may be their own craft
  const tasksOf = c => (c.mind ? Object.values(c.mind.tasks).flat() : []);

  /** The carrier cannot target itself: its tasks, orders, weapons and converters that were on the craft end instead. */
  function drop(world, carrier, craftId) {
    for (const inst of tasksOf(carrier))
      if (inst.payload.targetId === craftId && inst.payload.kind !== 'marker') STS.mind.endTask(world, carrier, inst, 'cancelled', true);
    for (const a of carrier.actions.slice())
      if (a.params.targetId === craftId && !MARKER_ORDERS.includes(a.type)) sim.actions.cancel(world, carrier.id, a.uid);
    carrier.weapons.forEach((w, i) => { if (w.target === craftId) sim.clearTarget(world, carrier.id, i); });
    carrier.converters.forEach((v, i) => { if (v.target === craftId) sim.clearConverterTarget(world, carrier.id, i); });
  }

  /** Everything that works on a craft switches to its carrier and keeps its progress: aim, charge, cooldown, the order's limits and counts,
      energy already given. Team markers, markers placed on the craft and AI tasks follow too. What the carrier itself had on it is
      dropped. An order to feed the craft that has nothing left to do (the converter halted) ends as completed and does not follow. */
  function retarget(world, craftId, carrierId) {
    drop(world, world.byId.get(carrierId), craftId);
    const done = [];
    for (const o of world.crafts) {
      if (o.id === craftId) continue;
      for (const w of o.weapons) if (w.target === craftId) w.target = carrierId;
      for (const v of o.converters) {
        if (v.target !== craftId) continue;
        v.target = carrierId;
        const a = v.state === 'halted' && o.actions.find(x => x.slot === 'converter:' + v.id && x.params.targetId === craftId);
        if (a) done.push([o.id, a.uid]);
      }
      for (const a of o.actions) rename(a.params, craftId, carrierId);
      for (const inst of tasksOf(o)) rename(inst.payload, craftId, carrierId);
    }
    for (const m of world.markers) if (m.targetId === craftId || (m.onCraft && m.assignees.includes(craftId))) rename(m, craftId, carrierId);
    for (const [id, uid] of done) sim.actions.cancel(world, id, uid, 'completed');   // after every name has changed
  }

  /** Take a craft off one hangar's list, with its points. */
  function unlistFrom(h, craftId) {
    h.targets = h.targets.filter(id => id !== craftId);
    delete h.points[craftId];
  }

  /** A craft that was taken aboard leaves every hangar's list, with its points: the first hangar to complete it gets it. */
  function unlist(world, craftId) {
    for (const o of world.crafts.concat(world.aboard)) for (const h of o.hangars) unlistFrom(h, craftId);
  }

  // ---------- what happens to a carrier ----------
  /** A damaged, disabled or destroyed craft cannot use its hangars again (conditions only get worse). */
  const broken = c => c.condition === 'destroyed' || !c.systems.weapons;

  /** Called when a craft is damaged, disabled or destroyed (world.js). Its hangar orders end. Damaged or disabled, it keeps what it
      carries, locked in. Destroyed, it takes everything inside with it, at any depth: those craft are destroyed and removed, and stay
      listed aboard. setCondition calls back here for each of them, which is what reaches the deeper ones. */
  function breakHangars(world, c) {
    for (const h of c.hangars) {
      if (h.mode) finish(world, c, h, 'cancelled');
      if (c.condition !== 'destroyed') continue;
      for (const id of h.stored) {
        const t = world.byId.get(id);
        if (t.removed) continue;
        t.removed = true;                                          // as for a bloom's small zone: nothing of it is left
        sim.setCondition(world, id, 'destroyed', { cause: 'carrierLost' });   // a wreck stays a wreck; its own cargo went when it died
      }
    }
  }

  /** A craft aboard has just been consumed by its reactor (damage.js). The outermost carrier, the one on the map, disintegrates into its
      bloom: it goes with everything inside, at any depth, and the consumed craft's ball of light is where the carrier was. The ball explodes
      when that craft's countdown ends, with that craft's danger zones. Every other countdown inside ends with its craft. */
  function consumeCarrier(world, c) {
    let outer = c;
    while (outer.aboard) outer = world.byId.get(outer.aboard.carrierId);
    c.x = c.prevX = outer.x; c.y = c.prevY = outer.y;
    outer.removed = true;
    sim.setCondition(world, outer.id, 'destroyed', { cause: 'cargoBloom', by: c.id });   // breakHangars takes what is inside
  }

  /** Take a craft on the map into a hangar of a carrier on the map. Returns { ok, reason? }; a refusal changes nothing.
      The craft keeps its state, and what it carries stays with it: that is how carriers nest.
      What works on it switches to the carrier (retarget), it stops what it was doing (stopAll) and shots in flight at it miss.
      A wreck cannot be taken in. */
  function store(world, craftId, carrierId, hangarId) {
    const c = world.byId.get(craftId), carrier = world.byId.get(carrierId);
    if (!c || !carrier) return refuse('unknown craft');
    if (c === carrier) return refuse('it cannot take itself in');
    if (c.aboard) return refuse('it is already aboard');
    if (c.removed || (c.bloom && c.bloom.consumed)) return refuse('nothing of it is left');
    if (c.condition === 'destroyed') return refuse('it is a wreck');
    if (carrier.aboard) return refuse('the carrier is aboard');
    if (broken(carrier)) return refuse('the carrier cannot use its hangar');
    const hangar = carrier.hangars.find(h => h.id === hangarId);
    if (!hangar) return refuse('no such hangar');
    world.crafts.splice(world.crafts.indexOf(c), 1);
    insert(world.aboard, c);
    c.aboard = { carrierId, hangarId };
    hangar.stored.push(craftId);
    unlist(world, craftId);
    world.events.emit('CraftStored', { craftId, carrierId, hangarId });
    retarget(world, craftId, carrierId);
    stopAll(world, c);
    sim.redirectShots(world, c);
    return { ok: true };
  }

  /** Put a craft aboard back on the map, at `at` ({ x, y }; without it, where the carrier is), with the carrier's heading, at rest.
      The carrier must be on the map itself. Returns { ok, reason? }; a refusal changes nothing. */
  function release(world, craftId, at) {
    const c = world.byId.get(craftId);
    if (!c) return refuse('unknown craft');
    if (!c.aboard) return refuse('it is not aboard');
    const { carrierId, hangarId } = c.aboard, carrier = world.byId.get(carrierId);
    if (carrier.aboard) return refuse('the carrier is aboard');
    if (c.removed) return refuse('nothing of it is left');
    if (broken(carrier)) return refuse('it is locked in');
    const { x, y } = at || carrier;
    if (!sim.insideMap(world, x, y)) return refuse('the position is outside the map');
    const hangar = carrier.hangars.find(h => h.id === hangarId);
    hangar.stored.splice(hangar.stored.indexOf(craftId), 1);
    unlistFrom(hangar, craftId);
    world.aboard.splice(world.aboard.indexOf(c), 1);
    insert(world.crafts, c);
    c.aboard = null;
    c.x = x; c.y = y; c.prevX = x; c.prevY = y; c.heading = carrier.heading;
    c.dest = null; c.speed = 0; c.vx = 0; c.vy = 0;
    // a thinking cycle that passed aboard is not made up: the clock moves on in whole cycles to its next tick
    if (c.think) while (c.think.nextTick <= world.tick) c.think.nextTick += sim.cycleTicks(world, c);
    world.events.emit('CraftReleased', { craftId, carrierId, hangarId, x, y });
    return { ok: true };
  }

  // ---------- the take in and deploy cycles ----------
  const EPS = 1e-9;
  const sizeOf = c => c.hullDef.integrity;           // hull points a craft needs: points to move it, and space aboard
  const freeSpace = (world, h) => STS.data.devices[h.type].space - h.stored.reduce((s, id) => s + sizeOf(world.byId.get(id)), 0);
  /** A listed craft no hangar can take any more. */
  const gone = (carrier, t) => !t || t === carrier || !!t.aboard || t.condition === 'destroyed' || t.removed || !!(t.bloom && t.bloom.consumed);
  /** Stop the running cycle; the order stays. */
  const hold = (h, state) => { h.state = state; h.cycleLeft = 0; };

  /** What differs between the two orders.
      listed: whether an entry stays on the list. place: the point that must be in the hangar's range of the carrier (null: nowhere).
      room: whether the craft can be moved there. move: moves it, and takes it off the list. */
  const MODES = {
    takeIn: {
      listed: (world, carrier, h, id) => !gone(carrier, world.byId.get(id)),
      place: (world, h, t) => t,
      room: (world, h, t) => sizeOf(t) <= freeSpace(world, h),
      move: (world, carrier, h, t) => store(world, t.id, carrier.id, h.id)
    },
    deploy: {
      listed: (world, carrier, h, id) => h.stored.includes(id),
      place: (world, h) => (h.at && sim.insideMap(world, h.at.x, h.at.y) ? h.at : null),
      room: () => true,
      move: (world, carrier, h, t) => release(world, t.id, h.at)
    }
  };

  /** Stop for a reason that loses every point; the order stays. */
  const reset = (h, state) => { h.points = {}; hold(h, state); };

  /** Why the hangar cannot serve a listed craft just now: 'gone' (the next tick drops it), 'range', 'room', or null (it can).
      Also asked by the console (combat-view.js). */
  function hangarBlocked(world, carrier, h, id) {
    const spec = STS.data.devices[h.type], mode = MODES[h.mode];
    if (!mode.listed(world, carrier, h, id)) return 'gone';
    const t = world.byId.get(id), p = mode.place(world, h, t);
    if (!p || Math.hypot(p.x - carrier.x, p.y - carrier.y) > spec.range + t.radius + EPS) return 'range';
    return mode.room(world, h, t) ? null : 'room';
  }

  /** One tick of one order. The hangar works, and pays for it, while a listed craft is in range and can be moved.
      The cycle starts when that is so; at its end the points are handed out along the list. */
  function stepOrder(world, carrier, h) {
    const spec = STS.data.devices[h.type], mode = MODES[h.mode];
    h.targets = h.targets.filter(id => {
      if (mode.listed(world, carrier, h, id)) return true;
      delete h.points[id];
      return false;
    });
    if (!h.targets.length) return finish(world, carrier, h, 'completed');
    if (!sim.weaponUsable(carrier, h)) return reset(h, 'off');      // switched off, or being switched: as a weapon
    if (sim.isOffline(world, carrier)) return reset(h, 'noEnergy');
    const ready = [];
    for (const id of h.targets) {
      const why = hangarBlocked(world, carrier, h, id);
      if (why === 'range') delete h.points[id];
      else if (!why) ready.push(world.byId.get(id));
    }
    if (!ready.length) return hold(h, 'waiting');
    const cost = spec.energyRate * world.dt;
    if (carrier.energy < cost - EPS) return reset(h, 'noEnergy');
    carrier.energy = Math.max(0, carrier.energy - cost);
    h.state = 'working';
    if (!(h.cycleLeft > 0)) h.cycleLeft = spec.cycle;
    h.cycleLeft = Math.max(0, Math.round((h.cycleLeft - world.dt) * 1e9) / 1e9);
    if (!h.cycleLeft) handOut(world, carrier, h, ready);
  }

  /** The end of a cycle: the deployment speed goes along the list. Each craft gets what it still needs, the rest passes on. */
  function handOut(world, carrier, h, ready) {
    const mode = MODES[h.mode];
    let left = STS.data.devices[h.type].deploySpeed;
    for (const t of ready) {
      const size = sizeOf(t);
      if (left <= 0) break;
      if (!mode.room(world, h, t)) continue;          // one taken in just before has used the room
      const had = h.points[t.id] || 0, give = Math.min(left, size - had);
      h.points[t.id] = had + give;
      left -= give;
      if (h.points[t.id] >= size - EPS) mode.move(world, carrier, h, t);
    }
    if (!h.targets.length) finish(world, carrier, h, 'completed');
  }

  // ---------- starting and ending an order ----------
  /** Set a hangar to no order: the list, its points and the running cycle go; `stored` stays. */
  const hangarStop = h => Object.assign(h, { mode: null, targets: [], points: {}, at: null, cycleLeft: 0, state: 'idle' });

  /** A new order on a hangar, from nothing. `at` is the deploy position, else null. Asking whether it is allowed is the actions' work. */
  const hangarStart = (h, mode, craftIds, at) => Object.assign(hangarStop(h), { mode, targets: craftIds.slice(), at });

  /** The order is over by itself or through the hangar's state: it stops, and its action (actions.js) goes with it. */
  function finish(world, carrier, h, reason) {
    hangarStop(h);
    const a = carrier.actions.find(x => x.slot === 'hangar:' + h.id);
    if (a) sim.actions.cancel(world, carrier.id, a.uid, reason);
  }

  // ---------- editing the list of a running order ----------
  // Setting and cancelling an order is the actions' work (actions.js: takeIn, deploy). An edit leaves the running cycle alone. Each returns { ok, reason? };
  // a refusal changes nothing.

  /** The hangar with a running order that can be edited: { carrier, h }, or a refusal. */
  function ordered(world, carrierId, hangarId) {
    const carrier = world.byId.get(carrierId);
    if (!carrier) return refuse('unknown craft');
    if (carrier.aboard) return refuse('the carrier is aboard');
    if (broken(carrier)) return refuse('the carrier cannot use its hangar');
    const h = carrier.hangars.find(x => x.id === hangarId);
    if (!h) return refuse('no such hangar');
    return h.mode ? { ok: true, carrier, h } : refuse('the hangar has no order');
  }

  /** Add a craft at the end of the list, with no points. Range and space are not asked about: the cycle does that. */
  function hangarAppend(world, carrierId, hangarId, craftId) {
    const found = ordered(world, carrierId, hangarId);
    if (!found.ok) return found;
    const { carrier, h } = found;
    if (h.targets.includes(craftId)) return refuse('it is already listed');
    if (!MODES[h.mode].listed(world, carrier, h, craftId)) return refuse('the order cannot take this craft');
    h.targets.push(craftId);
    return { ok: true };
  }

  /** Put a listed craft at place `to` (0 is first) of the list. Every entry keeps its points. */
  function hangarMove(world, carrierId, hangarId, craftId, to) {
    const found = ordered(world, carrierId, hangarId);
    if (!found.ok) return found;
    const list = found.h.targets, from = list.indexOf(craftId);
    if (from < 0) return refuse('it is not listed');
    if (!Number.isInteger(to) || to < 0 || to >= list.length) return refuse('no such place in the list');
    list.splice(from, 1);
    list.splice(to, 0, craftId);
    return { ok: true };
  }

  /** Take a craft off the list; its points are lost. Removing the last one ends the order. */
  function hangarRemove(world, carrierId, hangarId, craftId) {
    const found = ordered(world, carrierId, hangarId);
    if (!found.ok) return found;
    const { carrier, h } = found;
    if (!h.targets.includes(craftId)) return refuse('it is not listed');
    unlistFrom(h, craftId);
    if (!h.targets.length) finish(world, carrier, h, 'cancelled');
    return { ok: true };
  }

  /** After the tick: every working hangar, carriers in battle order. It runs on a copy of the list, because store() and release() change
      world.crafts. A carrier taken in earlier in the same tick has lost its order (stopAll). Released craft push apart from the next tick. */
  function stepHangars(world) {
    for (const carrier of world.crafts.slice()) {
      if (broken(carrier)) continue;
      for (const h of carrier.hangars) if (h.mode && !carrier.aboard) stepOrder(world, carrier, h);
    }
  }

  Object.assign(sim, { breakHangars, consumeCarrier, store, release, retarget, hangarAppend, hangarMove, hangarRemove, hangarStart, hangarStop, hangarBlocked, hangarFree: freeSpace });
  sim.postSteps.push(stepHangars);
})(typeof globalThis !== 'undefined' ? globalThis : window);
