/* Combat: Screening (goals screenMovement, screenMarking and intercept). A screening craft marks a Cover zone near a
   high value ally and stays in it, and meets an approaching enemy before it can hit that ally. Goals, tasks and every number are data. Pure. */
(function (root) {
  'use strict';
  const STS = root.STS = root.STS || {}, mind = STS.mind, dist = mind.dist;
  const bool = read => ({ type: 'bool', read }), number = read => ({ type: 'number', read });
  const me = ctx => ctx.world.byId.get(ctx.craft.id);

  /** Allies (views) above the craft's high value threshold are candidates. One can take another guard while the values of its live
      Cover markers total at most its cost x this craft's overguarding; the best scored open one (by cost as shipped) wins, the first on a tie.
      A craft with a live Cover marker of its own is already guarding and gets no new target. */
  function guardEvaluation(world, craft, allies, ctx = { world, me: craft, craft: { id: craft.id, pos: [craft.x, craft.y] } }) {
    const { highValueThreshold, overguarding } = craft.mind.settings;
    const live = world.markers.filter(m => m.type === 'cover' && m.side === craft.team && world.tick < m.deadlineTick);
    const guarding = live.some(m => m.craftId === craft.id);
    const candidates = allies.filter(a => a.cost > highValueThreshold).map(a => {
      const covered = live.filter(m => m.targetId === a.id).reduce((n, m) => n + (m.value || 0), 0), limit = a.cost * overguarding;
      return { id: a.id, pos: a.pos, cost: a.cost, covered, limit, open: covered <= limit };
    });
    const winner = guarding ? null : bestAsset(ctx, 'placeCoverMarker', candidates.filter(c => c.open));
    return { candidates, guarding, winner };
  }
  /** The ally the candidate factors of the role's marker task score highest; the shipped task's where the role has none. */
  function bestAsset(ctx, type, list) {
    const craft = ctx.me || me(ctx), d = mind.data();
    const id = d.roleGoals[craft.config.role].flatMap(g => mind.defOf(craft, 'g', g).tasks)
      .find(t => mind.defOf(craft, 't', t).action.type === type) || (type === 'placeCoverMarker' ? type : 'interceptionMarker');
    const { best } = mind.scoreChoices(mind.defOf(craft, 't', id).action.candidateFactors, ctx, list, d.actionOwners[id] || id);
    return best ? list.find(a => a.id === best.id) : null;
  }
  /** Worked out once per thinking cycle and kept on its view of the craft, which every goal and task context shares. */
  const guardTarget = ctx => (ctx.craft.guard || (ctx.craft.guard = guardEvaluation(ctx.world, me(ctx), ctx.allies, ctx))).winner;

  const covers = ctx => ctx.markers.filter(m => m.type === 'cover');
  /** The craft's own Cover marker with the border closest to p, and the distance to that border (negative inside). */
  const ownGuardZone = (ctx, p) => covers(ctx).filter(m => m.craftId === ctx.craft.id)
    .map(m => ({ m, gap: mind.borderDistance(p, m) })).sort((a, b) => a.gap - b.gap)[0] || null;

  mind.registerInputs({
    'craft.hasCoverZone': bool(ctx => !!ownGuardZone(ctx, ctx.craft.pos)),
    'craft.enemyInRadius': bool(ctx => ctx.enemies.length > 0),
    'craft.hasGuardTarget': bool(ctx => !!guardTarget(ctx)),
    'point.inOwnGuardZone': bool(ctx => { const z = ownGuardZone(ctx, ctx.point); return !!z && z.gap <= 0; }),
    // no reading inside the zone (the flat factor covers that) or without one
    'point.ownGuardZoneDistance': number(ctx => { const z = ownGuardZone(ctx, ctx.point); return z && z.gap > 0 ? z.gap : null; }),
    'point.guardTargetDistance': number(ctx => { const to = guardTarget(ctx); return to ? dist(ctx.point, to.pos) : null; }),
    'point.inOtherGuardZone': bool(ctx => covers(ctx).some(m => !m.assignees.includes(ctx.craft.id) && dist(ctx.point, m.pos) <= m.range)),
    'point.inDangerZone': bool(ctx => ctx.crafts.some(o => dist(ctx.point, o.pos) <= o.dangerLarge)),   // own zone excluded (D19)
  });

  /** Points are sampled and scored like a move; the marker goes to the best one, only if that scores above 0. Its value is the guard's
      ship cost. Without an asset to guard nothing is sampled, so no random numbers are drawn. */
  function placeCoverMarker(task, ctx, world, onTie) {
    const asset = guardTarget(ctx);
    if (!asset) return { kind: 'points', items: [], bestId: null, score: 0, instant: false, vetoed: true, payload: null };
    const plan = mind.planSampled(task, ctx, world, onTie), best = plan.items.find(i => i.id === plan.bestId);
    if (!best || best.score <= 0) return Object.assign(plan, { bestId: null, vetoed: true, payload: null });
    const a = k => mind.num(ctx.me, 'a:placeCoverMarker/' + k);
    plan.payload = { kind: 'marker', markerType: 'cover', point: best.pos.slice(), range: a('markerRange'), lifetime: a('markerLifetime'),
      value: ctx.craft.cost, assignees: [ctx.craft.id, asset.id], targetId: asset.id };
    return plan;
  }

  // ---------- intercept ----------
  /** The ally to intercept for: the target of the craft's own live Cover marker (wherever it is on the map), else the best scored
      ally in the radius above the high value threshold, covered or not (the first on a tie). */
  function interceptAsset(ctx) {
    const { world, craft } = ctx;
    const marked = world.markers.filter(m => m.type === 'cover' && m.craftId === craft.id && m.side === craft.team && world.tick < m.deadlineTick)
      .map(m => ctx.crafts.find(o => o.id === m.targetId)).find(Boolean);      // a destroyed target has no view
    if (marked) return marked;
    guardTarget(ctx);                                                         // fills ctx.craft.guard
    return bestAsset(ctx, 'placeInterceptionMarker', ctx.craft.guard.candidates);
  }

  /** What the Intercept goal and its tasks read. asset: { id, pos, cost } or null; enemies: views.
      threat is 0 with the enemy closest to the asset at the evaluation radius and 1 with it at W, the longest enemy weapon range;
      it is 1 at once when an armed enemy reaches min(its distance to the asset, radius). null without an asset or an enemy.
      star: the enemy with range W closest to the asset. marker: the newest known Interception marker assigned to the asset. */
  function interceptState(world, craft, asset, enemies, radius) {
    const st = { asset, threat: null, W: 0, star: null, marker: null, markerAge: null };
    if (!asset) return st;
    st.marker = mind.knownMarkers(world, craft, radius).filter(m => m.type === 'interception' && m.assignees.includes(asset.id))
      .sort((a, b) => b.placedTick - a.placedTick)[0] || null;
    if (st.marker) st.markerAge = (world.tick - st.marker.placedTick) * world.dt;
    if (!enemies.length) return st;
    const all = enemies.map(e => ({ e, d: dist(e.pos, asset.pos) })), armed = all.filter(x => x.e.weaponMaxRange > 0);
    if (!armed.length) return Object.assign(st, { threat: 0 });
    const closest = Math.min(...all.map(x => x.d)), W = Math.max(...armed.map(x => x.e.weaponMaxRange));
    st.W = W;
    st.star = armed.filter(x => x.e.weaponMaxRange === W).reduce((b, x) => (!b || x.d < b.d ? x : b), null).e;
    if (armed.some(x => x.e.weaponMaxRange >= Math.min(x.d, radius))) st.threat = 1;
    else if (radius > W) st.threat = Math.max(0, Math.min(1, (radius - closest) / (radius - W)));
    else st.threat = closest <= W ? 1 : 0;
    return st;
  }
  /** Worked out once per thinking cycle, like the guard target. */
  const intercept = ctx => ctx.craft.intercept
    || (ctx.craft.intercept = interceptState(ctx.world, me(ctx), interceptAsset(ctx), ctx.enemies, ctx.radius));
  /** The unit of point.interceptMarkerRange: the craft's longest weapon range; its preferred range when it has no weapon. */
  const ownRange = ctx => ctx.craft.weaponMaxRange || me(ctx).mind.settings.preferredRange;

  mind.registerInputs({
    'craft.interceptThreat': number(ctx => intercept(ctx).threat),
    'craft.hasInterceptMarker': bool(ctx => !!intercept(ctx).marker),
    // the newest marker is the youngest one
    'craft.hasYoungInterceptMarker': { type: 'bool', read: (ctx, args) => {
      const age = intercept(ctx).markerAge;
      return age != null && age < mind.argOf('craft.hasYoungInterceptMarker', args, 'seconds');
    } },
    'point.interceptMarkerRange': number(ctx => { const m = intercept(ctx).marker; return m ? dist(ctx.point, m.pos) / ownRange(ctx) : null; }),
    'point.interceptAssetDistance': number(ctx => { const a = intercept(ctx).asset; return a ? dist(ctx.point, a.pos) : null; }),
    // every weapon is its own group (D4), so the group's chance is that of its weakest weapon
    'obj.interceptValue': number(ctx => {
      const a = intercept(ctx).asset, c = ctx.candidate;
      return a ? ctx.group.hitChanceOn(c) * c.cost * c.weaponMaxRange - dist(c.pos, a.pos) : null;
    }),
  });

  /** On the line from the asset to the longest-range enemy, at distanceFactor x that range from the asset, kept on the map. Placed at
      once: no sampling, no random numbers. An enemy on the very same spot gives the +x direction. */
  function placeInterceptionMarker(task, ctx, world) {
    const i = intercept(ctx);
    if (!i.asset || !i.star) return { kind: 'marker', items: [], bestId: null, score: 0, instant: false, vetoed: true, payload: null };
    const a = k => mind.num(ctx.me, 'a:placeInterceptionMarker/' + k), from = i.asset.pos, to = i.star.pos, d = dist(from, to);
    const way = d ? [(to[0] - from[0]) / d, (to[1] - from[1]) / d] : [1, 0], out = a('distanceFactor') * i.W;
    const point = mind.onMap(world, [from[0] + way[0] * out, from[1] + way[1] * out]);
    return { kind: 'marker', items: [], bestId: null, score: 0, instant: true, vetoed: false,
      payload: { kind: 'marker', markerType: 'interception', point, range: a('markerRange'), lifetime: a('markerLifetime'),
        value: i.asset.cost, assignees: [i.asset.id], targetId: i.asset.id } };
  }

  mind.registerPlanners({
    placeCoverMarker: { component: 'marker', plan: placeCoverMarker, start: mind.starters.marker },
    placeInterceptionMarker: { component: 'marker', plan: placeInterceptionMarker, start: mind.starters.marker },
  });
  Object.assign(mind, { guardEvaluation, interceptState });
})(typeof globalThis !== 'undefined' ? globalThis : window);
