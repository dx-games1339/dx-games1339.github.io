/* Inputs about sample points, target candidates and weapon groups, and the contexts that carry them. Pure: derived contexts are copies, the base ctx is never changed. */
(function (root) {
  'use strict';
  const STS = root.STS = root.STS || {}, mind = STS.mind, sim = STS.sim;
  const dist = mind.dist;

  /** Closest the straight segment a-b passes p. */
  function segmentDist(a, b, p) {
    const dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    return dist(p, [a[0] + t * dx, a[1] + t * dy]);
  }
  /** Distance from a point to the nearest edge of the map, 0 outside it (D10). */
  const mapBorderDistance = (world, p) => Math.max(0, Math.min(p[0], p[1], world.width - p[0], world.height - p[1]));

  const pointContext = (ctx, p) => Object.assign({}, ctx, { point: p, distPointToRef: ctx.ref ? dist(p, ctx.ref.pos) : null });

  /** The weapons of a group that can fire; all of them when none can. */
  function ready(craft, group) {
    const usable = group.devices.filter(w => sim.weaponUsable(craft, w));
    return usable.length ? usable : group.devices;
  }
  /** Hit chance, 0 to 1, of one group on a ship (view or live craft): that of its best weapon. A converter cannot miss. */
  function chanceOf(ctx, group, id) {
    if (group.kind !== 'weapon') return 1;
    const world = ctx.world;
    const craft = world.byId.get(ctx.craft.id), target = world.byId.get(id);
    return Math.max(...ready(craft, group).map(w => sim.shotOdds(world, craft, w, target).chance)) / 100;   // math
  }
  /** ctx for one weapon or converter group (an entry of mind.groupsOf). */
  function groupContext(ctx, group) {
    const craft = ctx.world.byId.get(ctx.craft.id);
    const target = group.kind === 'weapon' ? group.devices.map(w => sim.enemyTarget(ctx.world, craft, w)).find(t => t != null) ?? null
      : group.conv.target;                                                              // converters feed allies
    const queue = craft.mind.tasks['weaponGroup:' + group.id] || [];
    return Object.assign({}, ctx, { group: { id: group.id, kind: group.kind, target,
      aimed: group.kind === 'weapon' ? ready(craft, group).filter(w => w.target != null && (w.aimed || w.state === 'ready' || w.state === 'charging'))
        .map(w => ({ target: w.target, aimTime: STS.data.weapons[w.type].aimTime })) : [],
      queuedTargets: queue.map(t => t.payload && t.payload.targetId).filter(id => id != null),
      allFiring: group.kind === 'weapon' && target != null && ready(craft, group).every(w => w.state === 'aiming' || w.state === 'charging' || w.state === 'cooldown'),
      hasPoweredWeapon: group.devices.some(d => sim.weaponUsable(craft, d)),
      hitChance: target != null && ctx.world.byId.has(target) ? chanceOf(ctx, group, target) : 0,
      hitChanceOn: cand => chanceOf(ctx, group, cand.id) } });
  }
  /** ctx for scoring one candidate; `group` (from mind.groupsOf) is left out for candidates that no group acts on. */
  const candidateContext = (ctx, obj, group) => Object.assign({}, group ? groupContext(ctx, group) : ctx,
    { candidate: obj, distToCandidate: obj.pos ? dist(ctx.craft.pos, obj.pos) : null, subjectId: obj.id });

  const bool = read => ({ type: 'bool', read }), number = read => ({ type: 'number', read });
  const nearest = (ctx, of) => (ctx.enemies.length ? Math.min(...ctx.enemies.map(of)) : null);

  mind.registerInputs({
    'point.borderDistance': number(ctx => mapBorderDistance(ctx.world, ctx.point)),
    'point.relativeRange': number(ctx => ctx.distPointToRef == null ? null : ctx.distPointToRef / ctx.world.byId.get(ctx.craft.id).mind.settings.preferredRange),
    'point.nearestEnemyDistance': number(ctx => nearest(ctx, e => dist(ctx.point, e.pos))),
    'point.pathEnemyDistance': number(ctx => nearest(ctx, e => segmentDist(ctx.craft.pos, ctx.point, e.pos))),
    'point.allyCentroidDistance': number(ctx => ctx.allyCentroid ? dist(ctx.point, ctx.allyCentroid) : null),
    'obj.distance': number(ctx => ctx.distToCandidate),
    // the longest base aim time among the finished aims that taking this candidate would throw away
    'obj.discardedAimTime': number(ctx => Math.max(0, ...(ctx.group ? ctx.group.aimed : []).filter(a => a.target !== ctx.candidate.id).map(a => a.aimTime))),
    'obj.hullCost': number(ctx => ctx.candidate.hullCost),
    'obj.shipCost': number(ctx => ctx.candidate.cost),
    'obj.transferRate': number(ctx => ctx.candidate.transferRate ?? null),        // only a converter has one
    'obj.hitChanceFromMe': number(ctx => ctx.group.hitChanceOn(ctx.candidate)),
    'obj.shotMeWithin': bool((ctx, args) => ctx.candidate.shotUsWithin(args.window)),
    'obj.shotAlliesWithin': bool((ctx, args) => ctx.candidate.shotAlliesWithin(args.window)),
    'obj.alreadyTargeted': bool(ctx => ctx.group.target === ctx.candidate.id || ctx.group.queuedTargets.includes(ctx.candidate.id)),
    'obj.energyUpkeep': number(ctx => ctx.candidate.upkeep),                             // a part as sim.powerParts lists it
    'group.hasTarget': bool(ctx => ctx.group.target != null),
    'group.hitChance': number(ctx => ctx.group.hitChance),
    'group.allFiring': bool(ctx => ctx.group.allFiring),
    'group.bestTargetOrdered': bool(ctx => !!ctx.bestTargetOrdered),                     // set by the attack planner
    'group.hasPoweredWeapon': bool(ctx => ctx.group.hasPoweredWeapon),
  });
  mind.registerSets({ dangerZonesContainingPoint: ctx => ctx.crafts.filter(o => dist(ctx.point, o.pos) <= o.dangerLarge) });   // own zone excluded (D19)

  Object.assign(mind, { segmentDist, mapBorderDistance, pointContext, groupContext, candidateContext });
})(typeof globalThis !== 'undefined' ? globalThis : window);
