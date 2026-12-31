/* Attack planners: target candidates, per-group helpers, the attack order. */
(function (root) {
  'use strict';
  const STS = root.STS = root.STS || {}, mind = STS.mind, sim = STS.sim;
  const EPS = 1e-9;                                                        // math
  /** A weapon is never ordered onto a craft of its own side, whatever the task scores; only a converter (a civilian device) acts on allies.
      A manual order can still do it (D30). */
  const candidates = (def, ctx) => {
    const reach = pickReach(ctx);
    return mind.queryObjects(def.action.candidates, ctx)
      .filter(e => !(ctx.group && ctx.group.kind === 'weapon' && e.team === ctx.me.team) && (reach === null || mind.dist(ctx.craft.pos, e.pos) <= reach));
  };
  /** A converter never picks a craft farther than converterPickRanges x its range; null = no limit (not a converter group). */
  function pickReach(ctx) {
    if (!ctx.group || ctx.group.kind !== 'converter') return null;
    const g = mind.groupsOf(ctx.me).find(x => x.id === ctx.group.id);
    return mind.num(ctx.me, 'c:converterPickRanges') * STS.data.devices[g.conv.type].range;
  }
  const scoreAll = (def, ctx) => candidates(def, ctx).map(e => {
    const cctx = Object.assign(mind.candidateContext(ctx, e), { keyBase: 't:' + (mind.data().actionOwners[def.id] || def.id) + '/action/candidateFactors' });
    const r = mind.evaluate(def.action.candidateFactors, cctx);
    return { id: e.id, pos: e.pos.slice(), score: r.total, lines: r.lines };
  });

  /** How much the best other candidate beats the current target, both scored as if nothing were ordered; null when it does not. */
  function betterTargetGap(def, ctx) {
    const all = scoreAll(def, Object.assign({}, ctx, { group: Object.assign({}, ctx.group, { target: null, queuedTargets: [] }) }));
    const now = all.find(x => x.id === ctx.group.target), others = all.filter(x => x !== now);
    if (!now || !others.length) return null;
    const gap = Math.max(...others.map(x => x.score)) - now.score;
    return gap > 0 ? gap : null;
  }

  /** Called per weapon group before its task is judged. */
  function prepareGroup(ctx, group, def) {
    if (!def.action.candidateFactors) return;
    const ordered = new Set(ctx.group.queuedTargets.concat(ctx.group.target != null ? ctx.group.target : []));
    const all = scoreAll(def, ctx), max = Math.max(...all.map(x => x.score));
    ctx.bestTargetOrdered = all.some(x => ordered.has(x.id) && x.score > max - EPS);
    ctx.group.betterTargetGap = ctx.group.target != null ? betterTargetGap(def, ctx) : null;
  }

  /** The best candidate is taken even when its score is negative. */
  function plan(task, ctx, world, onTie) {
    const items = scoreAll(task, ctx), best = items.length ? mind.pickBest(items, world, onTie) : null;
    return { kind: 'candidates', items, bestId: best ? best.id : null, score: best ? best.score : 0, instant: false, vetoed: !best,
      payload: best ? { kind: 'attack', groupId: ctx.group.id, targetId: best.id, range: mind.taskRange(ctx.me) } : null };
  }

  /** Every weapon of the group shoots, at the order's range when it has one; a converter transfers.
      False only when no device of the group took the order. */
  function start(world, craft, inst) {
    const g = mind.groupsOf(craft).find(x => 'weaponGroup:' + x.id === inst.component), p = inst.payload;
    if (!g) return false;
    const weapon = g.kind === 'weapon', ranged = weapon && p.range > 0;
    const type = !weapon ? 'transfer' : ranged ? 'shootAtDistance' : 'shoot';
    return g.devices.map(d => sim.actions.set(world, craft.id, { type, slot: g.kind + ':' + d.id,
      params: ranged ? { targetId: p.targetId, distance: p.range } : { targetId: p.targetId } }, { owner: inst.uid }).ok).some(Boolean);
  }

  /** A planner's choice among candidates, scored by the factors of its task; of equal scores the first wins. Draws nothing. */
  function scoreChoices(factors, ctx, list, owner) {
    const items = list.map(o => {
      const r = mind.evaluate(factors, Object.assign(mind.candidateContext(ctx, o), { keyBase: 't:' + owner + '/action/candidateFactors' }));
      return { id: o.id, pos: o.pos && o.pos.slice(), score: r.total, lines: r.lines };
    });
    return { items, best: items.reduce((a, b) => (!a || b.score > a.score ? b : a), null) };
  }
  Object.assign(mind, { scoreChoices });

  /* Ceasefire: every task of the weapon group ends, and with it the orders those tasks gave. Manual orders are left alone (no task). */
  const queueOf = (craft, groupId) => craft.mind.tasks['weaponGroup:' + groupId] || [];
  function planCeasefire(task, ctx) {
    const go = queueOf(ctx.me, ctx.group.id).length > 0;
    return { kind: 'hold', items: [], bestId: null, score: 0, instant: true, vetoed: !go, payload: go ? { kind: 'ceasefire' } : null };
  }
  /** Over at once: the task has no action of its own, so it counts as completed. */
  function startCeasefire(world, craft, inst) { inst.actionEnd = 'completed'; return true; }
  /** A weapon of the group has a target that nothing holds it from: it is aiming at it, charging or cooling between shots.
      Out of range, under the order's limits, short of energy, switched off, offline or jumping is not shooting. */
  function isShooting(world, craft, group) {
    if (group.kind !== 'weapon' || sim.isOffline(world, craft) || craft.jump || !craft.systems.weapons) return false;
    return group.devices.some(w => {
      const t = w.target != null && world.byId.get(w.target);
      return !!t && t.condition !== 'destroyed' && sim.weaponUsable(craft, w)
        && sim.holdReason(craft, w, STS.data.weapons[w.type], sim.shotOdds(world, craft, w, t)) === null;
    });
  }
  const own = ctx => ctx.world.byId.get(ctx.craft.id);
  const rechargingWhileFiring = ctx => {
    const craft = own(ctx);
    return !!craft.mind.recharging && mind.groupsOf(craft).some(g => queueOf(craft, g.id).length > 0 && isShooting(ctx.world, craft, g));
  };
  const onDead = (ctx, id) => id != null && mind.countedDead(ctx.world, own(ctx).team, id);
  mind.registerInputs({
    'craft.rechargingWhileFiring': { type: 'bool', read: rechargingWhileFiring },
    'craft.shootingDead': { type: 'bool', read: ctx => mind.groupsOf(own(ctx)).some(g => onDead(ctx, mind.groupContext(ctx, g).group.target)) },
    'group.targetCountedDead': { type: 'bool', read: ctx => onDead(ctx, ctx.group.target) },
    'group.isShooting': { type: 'bool', read: ctx => isShooting(ctx.world, own(ctx), mind.groupsOf(own(ctx)).find(g => g.id === ctx.group.id)) },
    'obj.countedDead': { type: 'bool', read: ctx => onDead(ctx, ctx.candidate.id) },
  });
  mind.registerPlanners({ ceasefire: { component: 'weaponGroup', plan: planCeasefire, start: startCeasefire } });

  mind.registerSets({ enemiesInRadius: ctx => ctx.enemies.concat(ctx.deadEnemies), chargeableAllies: ctx => ctx.allies.filter(a => mind.suppliable(a) && a.energyFraction < 1) });
  mind.starters.attack = start;
  mind.registerPlanners({ attackTarget: { component: 'weaponGroup', plan, start } });
  Object.assign(mind, { prepareGroup, betterTargetGap });
})(typeof globalThis !== 'undefined' ? globalThis : window);
