/* Task queues per component: placement, starting, cancel rules.
   Only the first task of a queue runs. Deadlines and cancel rules are checked for every queued task, offline craft included.
   A head task the craft cannot carry out at the moment stays queued, not started, and is tried again every tick (D29).
   A started task only orders actions, owned by its uid (docs/ed/ACTIONS.md); sim/actions.js drives the devices.
   It ends when its actions do (rule 6); a task without an action (holding) ends by its cancel rules and deadline only. */
(function (root) {
  'use strict';
  const STS = root.STS = root.STS || {}, mind = STS.mind, sim = STS.sim;
  const groupOf = (craft, component) => mind.groupsOf(craft).find(g => 'weaponGroup:' + g.id === component);
  const listening = new WeakSet();

  /** An action for this task. false = the order was refused. */
  const order = (world, craft, inst, type, params, slot) =>
    sim.actions.set(world, craft.id, { type, slot, params }, { owner: inst.uid }).ok;

  /** How a payload kind is applied when its task reaches the head of its queue. false = it cannot be carried out. */
  const starters = {
    move: (world, craft, inst) => order(world, craft, inst, 'move', { x: inst.payload.point[0], y: inst.payload.point[1] }),
    keepDistance: (world, craft, inst) => order(world, craft, inst, 'keepDistance', { targetId: inst.payload.targetId, distance: inst.payload.distance }),
    hold: (world, craft) => { sim.actions.hold(world, craft.id); return true; },
    power: (world, craft, inst) => order(world, craft, inst, inst.payload.mode === 'on' ? 'switchOn' : 'switchOff', { partIds: inst.payload.componentIds }),
    marker: (world, craft, inst) => {                                        // carried out at once
      const p = inst.payload;
      return order(world, craft, inst, 'placeMarker', Object.assign({}, p, p.point && { x: p.point[0], y: p.point[1] }));   // no point: a marker on a craft
    },
  };

  /** The craft's own state keeps it from carrying out this task for now. Anything else that stops a start cancels the task. */
  function blocked(world, craft, inst) {
    const kind = inst.payload.kind, offline = sim.isOffline(world, craft);
    if (kind === 'move' || kind === 'keepDistance') return offline || !!craft.jump || !craft.systems.engines;
    if (kind === 'attack') return offline || !!craft.jump || !craft.systems.weapons;
    if (kind === 'hold') return craft.systems.engines && (offline || !!craft.jump);   // without engines it already holds
    return offline;                                                                  // power, marker
  }

  const starting = new WeakSet();                                            // tasks whose starter is still running

  function startHead(world, craft, component) {
    const inst = (craft.mind.tasks[component] || [])[0];
    if (!inst || inst.started || blocked(world, craft, inst)) return;
    inst.started = true;
    const planner = mind.registries.planners[inst.action];
    const start = (planner && planner.start) || starters[inst.payload.kind];
    starting.add(inst);
    const ok = !start || start(world, craft, inst);
    starting.delete(inst);
    if (ok) settle(world, craft, inst); else endTask(world, craft, inst, 'cancelled');
  }

  /** Rule 6: an action of the task ended. Cancelled by the world ends it at once, completed once it owns no other. */
  function settle(world, craft, inst) {
    if (!inst.actionEnd || (inst.actionEnd === 'completed' && craft.actions.some(a => a.owner === inst.uid))) return;
    endTask(world, craft, inst, inst.actionEnd);
  }

  /** The task leaves its queue; its actions stay until release(). false = it had left already. */
  function dequeue(world, craft, inst, reason) {
    const list = craft.mind.tasks[inst.component], i = list.indexOf(inst);
    if (i < 0) return false;
    list.splice(i, 1);
    const ended = craft.mind.ended;                                            // kept for the history, as many as traces
    ended.push({ tick: world.tick, taskId: inst.taskId, component: inst.component, orders: inst.orders, payload: inst.payload, reason });
    if (ended.length > mind.data().traceLimit) ended.shift();
    world.events.emit('TaskEnded', { craftId: craft.id, taskId: inst.taskId, uid: inst.uid, component: inst.component, reason });
    const planner = mind.registries.planners[inst.action];                     // what reaching the goal brings (role-supply.js)
    if (reason === 'completed' && planner && planner.done) planner.done(world, craft, inst);
    return true;
  }

  /** Remove the actions the task still owns. Unless it completed, a move halts the craft and an unfinished switch is dropped. */
  function release(world, craft, inst, reason) {
    for (const a of sim.actions.list(craft)) if (a.owner === inst.uid)
      sim.actions.cancel(world, craft.id, a.uid, reason === 'completed' ? 'completed' : 'cancelled');
  }

  /** reason: deadline | completed | cancelled | replaced. `quiet` leaves the next task waiting. The next task orders its actions
      before the old ones are released, so that an identical order is kept, aim and all (rule 1). */
  function endTask(world, craft, inst, reason, quiet) {
    if (!dequeue(world, craft, inst, reason)) return;
    if (!quiet) startHead(world, craft, inst.component);
    release(world, craft, inst, reason);
  }

  /** The component whose tasks use an action slot. */
  function componentOf(craft, slot) {
    const [kind, id] = slot.split(':');
    if (kind === 'move') return 'hull';
    const g = id != null && mind.groupsOf(craft).find(x => x.kind === kind && x.devices.some(d => d.id === id));
    return g ? 'weaponGroup:' + g.id : kind;
  }
  /** D33: a manual order ends every task of its component, head and queued, without starting the next. */
  sim.actions.hooks.manual = (world, craft, slot) => {
    if (!craft.mind) return;
    for (const inst of (craft.mind.tasks[componentOf(craft, slot)] || []).slice()) endTask(world, craft, inst, 'replaced', true);
  };

  /** What a task ordered, one entry per slot; kept after the actions are gone, for the task queue. */
  sim.actions.hooks.ordered = (world, craft, a) => {
    const inst = craft.mind && Object.values(craft.mind.tasks).flat().find(x => x.uid === a.owner);
    if (inst) (inst.orders = inst.orders || {})[a.slot] = { type: a.type, params: a.params };
  };

  /** Hits count for the running attack task of the group that fired; a task's actions ending end it. */
  function listen(world) {
    if (listening.has(world)) return;
    listening.add(world);
    world.events.on('ProjectileArrived', ev => {
      const c = world.byId.get(ev.shooterId);
      if (!ev.hit || !c || !c.mind) return;
      const g = mind.groupsOf(c).find(x => x.kind === 'weapon' && x.devices.some(d => d.id === ev.weaponId));
      const inst = g && (c.mind.tasks['weaponGroup:' + g.id] || [])[0];
      if (inst && inst.payload.targetId === ev.targetId) inst.hits++;
    });
    world.events.on('ActionEnded', ev => {
      const c = ev.owner != null && ev.reason !== 'replaced' && world.byId.get(ev.craftId);
      const inst = c && c.mind && Object.values(c.mind.tasks).flat().find(x => x.uid === ev.owner);
      if (!inst) return;
      if (inst.actionEnd !== 'cancelled') inst.actionEnd = ev.reason;
      if (!starting.has(inst)) settle(world, c, inst);
    });
  }

  function placeTask(world, craft, def, component, payload) {
    listen(world);
    const list = craft.mind.tasks[component] = craft.mind.tasks[component] || [];
    // A new order on a living target also takes the place of this craft's orders on a counted-dead one that it is shooting (D90)
    const dead = id => mind.countedDead(world, craft.team, id);
    const leaves = payload.kind === 'attack' && !!list.length && dead(list[0].payload.targetId) && !dead(payload.targetId);
    const ended = def.replaces ? list.slice() : leaves ? list.filter(o => dead(o.payload.targetId)) : [];
    for (const old of ended) dequeue(world, craft, old, 'replaced');
    const sec = def.deadline === 'default' ? craft.mind.settings.defaultTaskDeadline : def.deadline;
    const inst = { uid: ++craft.mind.uid, role: craft.mind.role, radius: craft.mind.settings.evaluationRadius, taskId: def.id, component, payload, action: def.action && def.action.type, cancelWhen: (def.cancelWhen || []).map(c => Object.assign({}, c)),
      placedTick: world.tick, deadlineTick: world.tick + Math.round(sec / world.dt), hits: 0, started: false,
      groupId: component.startsWith('weaponGroup:') ? component.split(':')[1] : null };
    list.push(inst);
    world.events.emit('TaskPlaced', { craftId: craft.id, taskId: inst.taskId, uid: inst.uid, component });
    const planner = mind.registries.planners[inst.action];
    if (planner && planner.placed) planner.placed(world, craft, inst);     // at the decision itself, also if the task has to wait
    startHead(world, craft, component);
    for (const old of ended) release(world, craft, old, 'replaced');       // after the new orders (rule 1)
    return { inst, ended };
  }

  function upkeep(world, craft) {
    if (!craft.mind) return;
    for (const component of Object.keys(craft.mind.tasks)) for (const inst of craft.mind.tasks[component].slice()) {
      if (world.tick >= inst.deadlineTick) { endTask(world, craft, inst, 'deadline'); continue; }
      const hit = inst.cancelWhen.find(c => mind.lookup('cancels', c.id).test(inst, craft, world, c));
      if (hit) endTask(world, craft, inst, mind.lookup('cancels', hit.id).reason);
    }
    for (const component of Object.keys(craft.mind.tasks)) startHead(world, craft, component);   // a task that was blocked
  }
  sim.craftSteps.push(upkeep);

  const energy = craft => craft.energyMax > 0 ? craft.energy / craft.energyMax : 0;
  const target = (world, inst) => { const t = world.byId.get(inst.payload.targetId); return t && t.condition !== 'destroyed' ? t : null; };
  mind.registerCancels({
    hitsByGroup: { reason: 'completed', test: (inst, craft, world, args) => inst.hits >= args.n },
    targetGone: { reason: 'cancelled', test: (inst, craft, world) => {
      const t = target(world, inst); return !t || (t.team === craft.team && !mind.suppliable(t)); } },
    targetOutsideRadius: { reason: 'cancelled', test: (inst, craft, world) => {
      const t = target(world, inst); return !!t && Math.hypot(t.x - craft.x, t.y - craft.y) > inst.radius; } },
    recharged: { reason: 'completed', test: (inst, craft) => energy(craft) >= mind.numAs(craft, inst.role, 'c:energyResume') },
    chargedTo98: { reason: 'completed', test: (inst, craft) => energy(craft) >= mind.numAs(craft, inst.role, 'c:chargeUpFull') },
    chargeLost: { reason: 'cancelled', test: (inst, craft, world) => !mind.fedByGenerator(world, craft, false) },
  });

  mind.hooks.place = placeTask;
  Object.assign(mind, { placeTask, endTask, starters });
})(typeof globalThis !== 'undefined' ? globalThis : window);
