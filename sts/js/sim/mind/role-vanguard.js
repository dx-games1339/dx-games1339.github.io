/* Combat: Vanguard (docs/ai/roles/combatVanguard.md): measurements of cost balance, danger, safety and recharge points.
   Pure: reads the snapshot and the world, draws no random numbers. */
(function (root) {
  'use strict';
  const STS = root.STS = root.STS || {}, mind = STS.mind;
  const dist = mind.dist;
  const bool = read => ({ type: 'bool', read }), number = read => ({ type: 'number', read });
  const reaches = (from, to) => dist(from.pos, to.pos) <= from.weaponMaxRange;
  const total = list => list.reduce((s, o) => s + o.cost, 0);

  /** Full costs of the ships that count: an enemy whose longest weapon reaches any ally, an ally whose longest weapon
      reaches any enemy. The craft itself is always counted, and is an ally an enemy can reach. */
  function sides(ctx) {
    const ours = [ctx.craft].concat(ctx.allies);
    return { foes: total(ctx.enemies.filter(e => ours.some(a => reaches(e, a)))),
      friends: total([ctx.craft].concat(ctx.allies.filter(a => ctx.enemies.some(e => reaches(a, e))))) };
  }

  /** Distance from p to each enemy, less that enemy's longest range times the role's safe range setting. null for a role
      without the setting, or with no enemy. */
  function margins(ctx, p) {
    const k = mind.data().roleParams.find(x => x.k === 'safeRangeFraction').byRole[ctx.me.config.role];
    if (k === undefined || !ctx.enemies.length) return null;
    const fraction = mind.num(ctx.me, 'p:safeRangeFraction');
    return ctx.enemies.map(e => dist(p, e.pos) - e.weaponMaxRange * fraction);
  }

  const sources = ctx => ctx.markers.filter(m => mind.data().powerSourceTypes.includes(m.type));

  /** Distance from p to the other side's deployment zone, 0 inside it. null when the map has no zone for that side. */
  function enemyZoneDistance(world, team, p) {
    const map = world.map || STS.data.maps.byId[world.mapId];          // a scenario brings its own map
    const l = STS.mapdef.deploymentZones(map).filter(z => z.player !== team)
      .map(z => Math.hypot(Math.max(z.x - p[0], 0, p[0] - z.x - z.w), Math.max(z.y - p[1], 0, p[1] - z.y - z.h)));
    return l.length ? Math.min(...l) : null;
  }

  mind.registerInputs({
    'point.enemyZoneDistance': number(ctx => enemyZoneDistance(ctx.world, ctx.me.team, ctx.point)),
    'craft.costBalance': number(ctx => { const s = sides(ctx); return s.friends > 0 ? s.foes / s.friends : 0; }),
    'craft.ownCostShare': number(ctx => { const s = sides(ctx); return s.friends > 0 ? ctx.craft.cost / s.friends : 0; }),
    // the largest shortfall of any one enemy; how the safe circles overlap is not measured
    'craft.distanceToSafety': number(ctx => { const m = margins(ctx, ctx.craft.pos); return m ? Math.max(0, -Math.min(...m)) : 0; }),
    'point.safetyMargin': number(ctx => { const m = margins(ctx, ctx.point); return m ? Math.min(...m) : null; }),
    'point.rechargeDistance': number(ctx => { const l = sources(ctx); return l.length ? Math.min(...l.map(m => dist(ctx.point, m.pos))) : null; }),
    'obj.canHitMe': bool(ctx => ctx.distToCandidate <= ctx.candidate.weaponMaxRange),
    'obj.targetingMe': bool(ctx => ctx.world.byId.get(ctx.candidate.id).weapons.some(w => w.target === ctx.craft.id)),
    'obj.shipCostRatio': number(ctx => ctx.craft.cost > 0 ? ctx.candidate.cost / ctx.craft.cost : null),
  });

  mind.registerCancels({
    energyAtRetreat: { reason: 'completed', test: (inst, craft) =>
      craft.energyMax > 0 && craft.energy / craft.energyMax <= mind.numAs(craft, inst.role, 'c:energyRetreat') },
  });
})(typeof globalThis !== 'undefined' ? globalThis : window);
