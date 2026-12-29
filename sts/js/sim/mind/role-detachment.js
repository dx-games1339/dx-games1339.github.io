/* Combat: Detachment. A detachment advances from one
   Take position marker to the next; the first craft to think places it and the others move into it. The inputs its goals and tasks name.
   Goals, tasks and every number are data; its planner is in plans-marker.js. Pure. */
(function (root) {
  'use strict';
  const STS = root.STS = root.STS || {}, mind = STS.mind, dist = mind.dist;
  const bool = read => ({ type: 'bool', read }), number = read => ({ type: 'number', read });
  const positionMarkers = ctx => mind.queryObjects('positionMarkers', ctx);
  const assumedEnemy = ctx => ctx.world.byId.get(ctx.craft.id).mind.assumedEnemyPos;   // D10

  /** 0 for an enemy at zeroAt or beyond, rising to 1 over `span` towards the point; summed over the enemies. */
  function enemyPressure(ctx, args) {
    const zeroAt = mind.argOf('point.enemyPressure', args, 'zeroAt'), span = mind.argOf('point.enemyPressure', args, 'span');
    return ctx.enemies.reduce((sum, e) => sum + Math.min(1, Math.max(0, (zeroAt - dist(ctx.point, e.pos)) / span)), 0);
  }

  mind.registerInputs({
    'craft.hasPositionMarker': bool(ctx => positionMarkers(ctx).length > 0),
    // to the border of the marker whose border is nearest, negative inside it; no reading without a marker
    'craft.positionMarkerBorderDistance': number(ctx => {
      const all = positionMarkers(ctx);
      return all.length ? Math.min(...all.map(m => mind.borderDistance(ctx.craft.pos, m))) : null;
    }),
    'point.inPositionZone': bool(ctx => positionMarkers(ctx).some(m => mind.borderDistance(ctx.point, m) < 0)),
    'point.advanceProgress': number(ctx => { const to = assumedEnemy(ctx); return to ? dist(ctx.craft.pos, to) - dist(ctx.point, to) : null; }),
    'point.stepLength': number(ctx => dist(ctx.craft.pos, ctx.point)),
    'point.enemyPressure': number(enemyPressure),
  });
})(typeof globalThis !== 'undefined' ? globalThis : window);
