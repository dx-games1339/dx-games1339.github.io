/* Skirmisher: fights from its standoff distance.
   Also needs role-frontline.js, which registers the inputs the two roles share. Pure. */
(function (root) {
  'use strict';
  const STS = root.STS = root.STS || {}, mind = STS.mind, dist = mind.dist;
  const hasStandoff = craft => mind.data().roleParams.some(p => p.k === 'standoffFraction' && craft.config.role in p.byRole);

  /** A share of the longest maximum range among the mounted weapons; never of the shortest. Converters are not weapons.
      A craft without a weapon takes the share of its preferred range, so that it still has a distance to keep. */
  function shareOfRange(craft, key) {
    const ranges = craft.weapons.map(w => STS.data.weapons[w.type].maxRange);
    return mind.num(craft, 'p:' + key) * (ranges.length ? Math.max(...ranges) : craft.mind.settings.preferredRange);
  }
  /** The distance the role keeps. */
  const standoffOf = craft => shareOfRange(craft, 'standoffFraction');
  /** The range an attack order carries, read when the order is given: "Fire range fraction" for a role that has a standoff distance
      (a role copy saved without it takes the standoff distance), else the preferred range. */
  const hasFireRange = craft => mind.data().roleParams.some(p => p.k === 'fireRangeFraction' && craft.config.role in p.byRole);
  const taskRange = craft => !hasStandoff(craft) ? craft.mind.settings.preferredRange
    : hasFireRange(craft) ? shareOfRange(craft, 'fireRangeFraction') : standoffOf(craft);

  /** Hold long range: keep the role's share of the longest maximum range among the mounted weapons from the nearest enemy inside the
      evaluation radius. A craft without a weapon takes the share of its preferred range. */
  function planKeepDistance(task, ctx, world) {
    const distance = standoffOf(world.byId.get(ctx.craft.id));
    const items = ctx.enemies.map(e => {
      const value = -dist(ctx.craft.pos, e.pos);
      return { id: e.id, pos: e.pos.slice(), score: value, lines: [{ id: 'distance', label: 'Distance (the nearest is picked)', value, why: { kind: 'fixed' } }] };
    });
    const best = items.reduce((a, b) => (!a || b.score > a.score ? b : a), null);
    return { kind: 'candidates', items, bestId: best && best.id, score: best ? best.score : 0, instant: false, vetoed: !best,
      payload: best ? { kind: 'keepDistance', targetId: best.id, distance } : null };
  }
  mind.registerPlanners({ keepDistanceFromNearestEnemy: { component: 'hull', plan: planKeepDistance } });

  const number = read => ({ type: 'number', read });
  /** The smallest of of(enemy), in standoff distances of the thinking craft; null without an enemy. */
  const inStandoffs = (ctx, of) => ctx.enemies.length ? Math.min(...ctx.enemies.map(of)) / standoffOf(ctx.world.byId.get(ctx.craft.id)) : null;

  mind.registerInputs({
    'craft.nearestEnemyStandoff': number(ctx => inStandoffs(ctx, e => dist(ctx.craft.pos, e.pos))),
    'point.nearestEnemyStandoff': number(ctx => inStandoffs(ctx, e => dist(ctx.point, e.pos))),
    'point.pathEnemyStandoff': number(ctx => inStandoffs(ctx, e => mind.segmentDist(ctx.craft.pos, ctx.point, e.pos))),
    'obj.standoffRange': number(ctx => ctx.distToCandidate / standoffOf(ctx.world.byId.get(ctx.craft.id))),
  });
  Object.assign(mind, { standoffOf, taskRange });
})(typeof globalThis !== 'undefined' ? globalThis : window);
