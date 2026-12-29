/* Combat: Basic: the inputs and the query set its goals and tasks name.
   Goals, tasks and every number are data; the planners they use exist already. Later combat roles share these names. Pure. */
(function (root) {
  'use strict';
  const STS = root.STS = root.STS || {}, mind = STS.mind, dist = mind.dist;
  const bool = read => ({ type: 'bool', read }), number = read => ({ type: 'number', read });
  /** Distance in preferred ranges from `from` to the focus enemy (the farthest one targeted, else the nearest); null without one. */
  const focusRange = (ctx, from) => ctx.focus ? dist(from, ctx.focus.pos) / ctx.world.byId.get(ctx.craft.id).mind.settings.preferredRange : null;

  mind.registerInputs({
    'craft.odds': number(ctx => ctx.odds == null ? null : ctx.odds),
    'craft.shieldFraction': number(ctx => ctx.craft.shieldFraction),                     // null without a switched-on shield
    'craft.hasNoShield': bool(ctx => ctx.craft.shieldFraction === null),
    'craft.focusRange': number(ctx => focusRange(ctx, ctx.craft.pos)),
    'craft.allyCentroidDistance': number(ctx => ctx.allyCentroid ? dist(ctx.craft.pos, ctx.allyCentroid) : null),
    'group.betterTargetGap': number(ctx => ctx.group.betterTargetGap),                   // set by mind.prepareGroup
    'obj.shotByAllies': bool((ctx, args) => ctx.candidate.shotByAllies(args.window)),
    'point.focusRange': number(ctx => focusRange(ctx, ctx.point)),
    'point.nearestAllyDistance': number(ctx => ctx.allies.length ? Math.min(...ctx.allies.map(a => dist(ctx.point, a.pos))) : null),
    'point.rallyProgress': number(ctx => ctx.rally ? dist(ctx.craft.pos, ctx.rally) - dist(ctx.point, ctx.rally) : null),
  });
  mind.registerSets({ enemiesShootingMe: ctx => ctx.enemies.filter(e => e.shotUsWithin(mind.num(ctx.me, 'c:underFireSeconds'))) });
})(typeof globalThis !== 'undefined' ? globalThis : window);
