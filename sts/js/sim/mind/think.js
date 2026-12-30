/* Decision engine: one thinking cycle and its trace (docs/ai/AI.md).
   Planners are looked up by name: { component, plan(task, ctx, world, onTie) -> { kind, items, excluded?, bestId, score, instant, vetoed, payload } }.
   Draw order: the goal tie; then per task its impulse, the plan's own draws; then the task tie. */
(function (root) {
  'use strict';
  const STS = root.STS = root.STS || {}, mind = STS.mind;
  const EPS = 1e-9;                                                        // math
  const sum = lines => lines.reduce((s, l) => s + l.value, 0);
  const copy = o => JSON.parse(JSON.stringify(o));                          // traces hold plain copies, never live references
  const hooks = {};                                                         // place(world, craft, def, component, payload) -> { inst, ended }

  /** The highest score; a tie costs one draw. */
  function pickBest(items, world, onTie) {
    const max = Math.max(...items.map(i => i.score)), tied = items.filter(i => Math.abs(i.score - max) < EPS);
    if (tied.length === 1) return tied[0];
    const pick = tied[Math.floor(world.random() * tied.length)];
    if (onTie) onTie({ ids: tied.map(i => i.key || i.id), picked: pick.key || pick.id });
    return pick;
  }

  function addImpulse(lines, craft, world) {
    const range = craft.mind.settings.impulsive;
    if (range > 0) lines.push({ id: 'impulse', label: 'Impulsiveness', value: (world.random() * 2 - 1) * range, why: { kind: 'impulse', range } });   // math
    return lines;
  }

  /** An observer's own random stream for this craft and tick (D14): looking never changes a run. */
  function previewStream(world, craft) {
    return Object.assign({}, world, { random: STS.mapdef.rng(STS.mapdef.hashUnit([world.seed, world.tick, craft.id].join(':')) * Math.pow(2, 32)) });   // math
  }

  function evaluateTask(craft, def, ctx, world, group, goalId, onTie) {
    const e = { id: def.id, key: def.id + (group ? ':' + group.id : ''), goalId, groupId: group ? group.id : null,
      component: group ? 'weaponGroup:' + group.id : def.component, base: 0, score: 0, lines: [], status: 'rejected', reason: '', plan: null };
    const tctx = Object.assign(group ? mind.groupContext(ctx, group) : Object.assign({}, ctx), { keyBase: 't:' + def.id + '/factors' });
    if (group && mind.prepareGroup) mind.prepareGroup(tctx, group, def);
    e.lines = addImpulse(mind.evaluate(def.factors, tctx).lines, craft, world);
    e.base = e.score = sum(e.lines);
    if (e.base <= mind.num(craft, 'c:taskMinScore')) { e.reason = 'task score too low'; return e; }   // judged by its own factors alone
    const run = () => planTask(e, def, tctx, craft, world, onTie);
    // Sample points are placed only for a task that is in line to win (D67): their scores never add to the task's score.
    if (def.action.pointFactors) { e.status = 'pending'; deferred.set(e, run); }
    else run();
    return e;
  }

  const deferred = new WeakMap();                              // entry -> its planning, not yet run
  function planTask(e, def, tctx, craft, world, onTie) {
    e.status = 'rejected';
    e.plan = mind.lookup('planners', def.action.type).plan(def, tctx, world, onTie);
    if (!e.plan.instant && (e.plan.vetoed || e.plan.bestId == null)) {
      const value = -mind.num(craft, 'c:noCandidatePenalty');
      e.lines.push({ id: 'noCandidate', label: 'No candidate available', value, why: { kind: 'fixed' } });
      e.score += value; e.reason = 'nothing to act on';
    } else if (e.plan.vetoed) { e.status = 'vetoed'; e.reason = 'vetoed by the action'; }
    else e.status = 'placeable';
  }

  /** A task's entries: one, or one per weapon group. */
  function tasksFor(craft, def, ctx, world, goalId, onTie) {
    if (def.component !== 'weaponGroup') return [evaluateTask(craft, def, ctx, world, null, goalId, onTie)];
    const groups = mind.groupsOf(craft);
    if (groups.length) return groups.map(g => evaluateTask(craft, def, ctx, world, g, goalId, onTie));
    const lines = addImpulse([{ id: 'noWeapon', label: 'No weapon group', value: -mind.num(craft, 'c:noCandidatePenalty'), why: { kind: 'fixed' } }], craft, world);
    return [{ id: def.id, key: def.id, goalId, groupId: null, component: def.component, base: sum(lines), score: sum(lines), lines, status: 'rejected', reason: 'no weapon group', plan: null }];
  }

  /** One thinking cycle. roleOverride (tests): { goals: [{ id, factors, tasks: [id] }], tasks: { id: def } }. Returns the trace.
      earlier: the placements already made in this thinking cycle (a craft with several decisions per cycle). A later decision
      is a different one: it repeats no task and replaces nothing placed in this cycle. */
  function think(world, craft, roleOverride, earlier) {
    const num = key => mind.num(craft, key), state = craft.mind, data = mind.data();
    const energy = craft.energyMax > 0 ? craft.energy / craft.energyMax : 0;
    if (energy <= num('c:energyRetreat')) state.recharging = true;
    else if (energy >= num('c:energyResume')) state.recharging = false;

    let draws = 0;
    const counted = Object.create(world);
    counted.random = () => { draws++; return world.random(); };
    const ctx = Object.assign(mind.snapshot(world, craft), { me: craft });
    if (ctx.focus) state.lastContact = { tick: world.tick, pos: ctx.focus.pos.slice(), odds: ctx.odds };
    const trace = { craftId: craft.id, role: state.role, tick: world.tick, time: world.time, pos: ctx.craft.pos, radius: ctx.radius,
      refTarget: ctx.ref ? { id: ctx.ref.id, pos: ctx.ref.pos } : null, goals: [], winnerGoalId: null, tasks: [], placed: null, events: [], draws: 0 };
    const tie = level => t => trace.events.push(Object.assign({ type: 'TieDraw', level }, t));
    const finish = () => {
      trace.draws = draws;
      const stored = copy(trace);
      state.traceSeq++;
      state.traces.push(stored);
      if (state.traces.length > data.traceLimit) state.traces.shift();
      return stored;
    };

    const goals = roleOverride ? roleOverride.goals : data.roleGoals[state.role].map(id => Object.assign({ id }, mind.defOf(craft, 'g', id)));
    const taskDef = id => Object.assign({ id }, roleOverride ? roleOverride.tasks[id] : mind.defOf(craft, 't', id));
    const targets = {};
    for (const g of goals) {
      const gctx = Object.assign({}, ctx, { goalId: g.id, keyBase: 'g:' + g.id + '/factors', collect: [] });
      const lines = addImpulse(mind.evaluate(g.factors, gctx).lines, craft, counted), total = sum(lines);
      targets[g.id] = gctx.bestObject || null;
      const entry = { id: g.id, total, lines, eligible: total > num('c:goalMinScore') };
      if (gctx.collect.length) entry.targets = gctx.collect;
      const clusters = mind.clusterRows && mind.clusterRows(g, gctx);
      if (clusters) entry.clusters = clusters;
      trace.goals.push(entry);
    }
    const eligible = trace.goals.filter(g => g.eligible).map(g => ({ id: g.id, score: g.total }));
    if (!eligible.length) { if (!earlier) state.lastGoalId = null; return finish(); }
    const keyOf = p => p.taskId + (p.groupId ? ':' + p.groupId : '');
    const repeats = t => earlier.some(p => keyOf(p) === t.key || (p.component === t.component && taskDef(t.id).replaces));
    const open = t => t.status === 'placeable' || t.status === 'pending';
    let pool = eligible, best = null;
    while (!best && pool.length) {
      const won = pickBest(pool, counted, tie('goal')).id, winner = goals.find(g => g.id === won);
      trace.winnerGoalId = winner.id;
      if (!earlier) state.lastGoalId = winner.id;           // the cycle's first decision is what Focus remembers
      ctx.goalTarget = targets[winner.id];
      const found = [];
      for (const id of winner.tasks) found.push(...tasksFor(craft, taskDef(id), ctx, counted, winner.id, tie('plan ' + id)));
      trace.tasks.push(...found);
      if (earlier) for (const t of found) if (open(t) && repeats(t)) { t.status = 'rejected'; t.reason = 'already decided this cycle'; }
      // the highest score first; one that turns out to have nowhere to go drops out and the next takes its turn
      for (let left = found.filter(open); left.length && !best; left = left.filter(open)) {
        const top = pickBest(left, counted, tie('task'));
        if (top.status === 'pending') deferred.get(top)();
        if (top.status === 'placeable') best = top;
      }
      for (const t of found) if (best && open(t) && t !== best) { t.status = 'rejected'; t.reason = 'outscored by ' + best.key; }
      // The first decision has no fallback to the next goal. A later one moves on from a goal with nothing new to offer.
      pool = earlier ? pool.filter(g => g.id !== won) : [];
    }
    if (!best) return finish();

    if (!hooks.place) throw new Error('no task placement: STS.mind.hooks.place is not set');
    const { inst, ended } = hooks.place(world, craft, taskDef(best.id), best.component, best.plan.payload);
    for (const old of ended || []) trace.events.push({ type: 'TaskEnded', taskId: old.taskId, uid: old.uid, component: best.component, reason: 'replaced' });
    best.status = 'placed';
    trace.placed = { taskId: best.id, component: best.component, groupId: best.groupId, payload: best.plan.payload, deadlineTick: inst.deadlineTick, score: best.score, uid: inst.uid };
    return finish();
  }

  mind.registerSets({ enemies: ctx => ctx.enemies, allies: ctx => ctx.allies });
  Object.assign(mind, { think, pickBest, previewStream, hooks });
})(typeof globalThis !== 'undefined' ? globalThis : window);
