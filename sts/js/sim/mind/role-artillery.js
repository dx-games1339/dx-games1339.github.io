/* Combat: Artillery (docs/ai/roles/combatArtillery.md): threat through screening allies, shots left, enemy artillery
   and target cost. Pure: reads the snapshot, draws no random numbers. */
(function (root) {
  'use strict';
  const STS = root.STS = root.STS || {}, mind = STS.mind;
  const dist = mind.dist;
  const bool = read => ({ type: 'bool', read }), number = read => ({ type: 'number', read });
  /** The role's setting; 0 for a role that does not have it. */
  const set = (ctx, key) => mind.data().roleParams.find(x => x.k === key).byRole[ctx.me.config.role] === undefined
    ? 0 : mind.num(ctx.me, 'p:' + key);

  /** An ally stands near the straight line between p and the enemy. */
  function screened(ctx, p, enemy) {
    const dx = enemy.pos[0] - p[0], dy = enemy.pos[1] - p[1], len = dx * dx + dy * dy;
    if (!len) return false;
    const width = set(ctx, 'screenWidth');
    return ctx.allies.some(a => {
      const t = ((a.pos[0] - p[0]) * dx + (a.pos[1] - p[1]) * dy) / len;
      return t > 0 && t < 1 && dist(a.pos, [p[0] + t * dx, p[1] + t * dy]) <= width;
    });
  }
  /** The nearest threat in that enemy's weapon ranges; a screened enemy counts as farther. null: no armed enemy. */
  function threat(ctx) {
    const l = ctx.enemies.filter(e => e.weaponMaxRange > 0).map(e =>
      dist(ctx.craft.pos, e.pos) / e.weaponMaxRange * (screened(ctx, ctx.craft.pos, e) ? set(ctx, 'screenedRelief') : 1));
    return l.length ? Math.min(...l) : null;
  }
  /** The longest range weapon of the craft. */
  const mainWeapon = ctx => ctx.world.byId.get(ctx.craft.id).weapons.map(w => STS.data.weapons[w.type])
    .sort((a, b) => b.maxRange - a.maxRange)[0];
  /** 2: not one shot of the main weapon. 1: one shot only, or below the concern share. 0: fine. */
  function energyConcern(ctx) {
    const w = mainWeapon(ctx), shot = w && w.shotEnergy;
    if (shot && ctx.craft.energy < shot) return 1 + 1;
    return (shot && ctx.craft.energy < shot + shot) || ctx.craft.energyFraction < set(ctx, 'concernEnergy') ? 1 : 0;
  }
  function costBalance(ctx) {
    const ours = [ctx.craft].concat(ctx.allies);
    const total = l => l.reduce((s, o) => s + o.cost, 0);
    return total(ctx.enemies) / total(ours);
  }
  /** Enemy artillery: similar range, and not too expensive. Caution 0 ignores the cost. */
  function rival(ctx, e) {
    const w = mainWeapon(ctx), caution = ctx.me.config.caution;
    const c = caution;
    return !!w && e.weaponMaxRange >= w.maxRange * set(ctx, 'rivalRangeFraction') &&
      e.cost * c <= ctx.craft.cost * set(ctx, 'rivalCostRatio');
  }
  const cautionOf = ctx => ctx.me.mind.settings.caution;
  const costShare = ctx => {
    const preferred = set(ctx, 'preferredTargetCost');
    return preferred > 0 ? ctx.candidate.cost / preferred : 1;
  };

  mind.registerInputs({
    'craft.artilleryThreat': number(threat),
    'craft.energyConcern': number(energyConcern),
    'craft.canHuntRival': bool(ctx => energyConcern(ctx) === 0 &&
      costBalance(ctx) * cautionOf(ctx) < set(ctx, 'direCostBalance') && ctx.enemies.some(e => rival(ctx, e))),
    'obj.artilleryRival': bool(ctx => rival(ctx, ctx.candidate)),
    'obj.targetCostShare': number(costShare),
    'obj.cheapness': number(ctx => Math.max(0, 1 - costShare(ctx)) / (1 + ctx.me.mind.settings.aggression)),
    'point.ownRangeShare': number(ctx => {
      const w = mainWeapon(ctx);
      return w && ctx.enemies.length ? Math.min(...ctx.enemies.map(e => dist(ctx.point, e.pos))) / w.maxRange : null;
    }),
    'point.screened': bool(ctx => ctx.enemies.some(e => screened(ctx, ctx.point, e))),
  });
})(typeof globalThis !== 'undefined' ? globalThis : window);
