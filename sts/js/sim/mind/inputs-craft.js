/* Inputs: the thinking craft's own state. Pure. ctx is the snapshot (state.js). */
(function (root) {
  'use strict';
  const STS = root.STS = root.STS || {}, mind = STS.mind, sim = STS.sim;
  const CHARGE_UP = ['chargeUp', 'restockChargeUp'], DRAW_ENERGY = ['drawEnergy'];
  /** A copied task says with countsAs which of the game's tasks it stands for. */
  const isOneOf = (taskId, names) => names.includes(taskId) || names.includes((mind.data().tasks[taskId] || {}).countsAs);
  mind.countedTasks = () => CHARGE_UP.concat(DRAW_ENERGY);
  const me = ctx => ctx.world.byId.get(ctx.craft.id);                       // the live craft behind the view
  const state = ctx => me(ctx).mind;
  const bool = read => ({ type: 'bool', read }), number = read => ({ type: 'number', read });
  const queued = (ctx, match) => Object.values(state(ctx).tasks).some(list => list.some(match));
  const hull = (ctx, match) => state(ctx).tasks.hull.some(match);
  /** Converter groups are civilian: they are left out of attack orders and targets. */
  const weaponGroups = ctx => mind.groupsOf(me(ctx)).filter(g => g.kind === 'weapon');

  /* Danger zones: how far the explosion of another craft reaches (the hull's large zone, either side). Only a craft that was fired
     at in the last dangerShotSeconds counts, by either side, hit or miss. A craft the reactor has consumed is 'destroyed' but its
     ball has not exploded yet, so it still has one. The own zone does not count (D19). */
  const zonesAround = (world, craft) => {
    const seconds = mind.num(craft, 'c:dangerShotSeconds');
    return world.crafts.filter(o => o !== craft && sim.shotAtWithin(world, o, seconds)
      && (o.condition !== 'destroyed' || (o.bloom && o.bloom.consumed && !o.bloom.exploded)));
  };
  const reaches = craft => o => sim.insideZone(o, o.hullDef.dangerZone.large, craft.x, craft.y, craft.radius);
  /** Distance from pos to the nearest danger zone as it would catch this craft, 0 or less inside one; null when there is none. */
  function dangerClearance(world, craft, pos) {
    const gaps = zonesAround(world, craft).map(o => Math.hypot(pos[0] - o.x, pos[1] - o.y) - craft.radius - o.hullDef.dangerZone.large);
    return gaps.length ? Math.min(...gaps) : null;
  }
  const inDangerZone = (world, craft) => zonesAround(world, craft).some(reaches(craft));

  /* Reactor Bloom: the zone of another craft from the start of its countdown until its ball explodes, shot at lately or not.
     The own bloom does not count. */
  const blooming = o => !!o.bloom && !o.bloom.exploded;
  const blooms = (world, craft) => world.crafts.filter(o => o !== craft && blooming(o));
  /** Whether the craft, flying straight from where it is to `to`, is caught by the zone anywhere on the way. */
  const crosses = (craft, to) => o => mind.segmentDist([craft.x, craft.y], to, [o.x, o.y]) - craft.radius <= o.hullDef.dangerZone.large;
  /** Where the craft is flying now: a jump's or a move's end point, else where it is. */
  const heading = craft => { const to = craft.jump ? craft.jump.to : craft.dest; return to ? [to.x, to.y] : [craft.x, craft.y]; };
  const inBloomZone = (world, craft) => blooms(world, craft).some(reaches(craft));
  /** Outside every bloom zone, but the current way leads through one. */
  const pathIntoBloom = (world, craft) => !inBloomZone(world, craft) && blooms(world, craft).some(crosses(craft, heading(craft)));
  const bloomThreat = (world, craft) => inBloomZone(world, craft) || pathIntoBloom(world, craft);
  const explosionThreat = (world, craft) => inDangerZone(world, craft) || bloomThreat(world, craft);
  Object.assign(mind, { dangerClearance, inDangerZone, bloomThreat, explosionThreat });

  // zone centres for scoring escape points. Ordinary and bloom zones are separate sets, so no zone is counted twice
  const centre = o => ({ id: o.id, pos: [o.x, o.y], dangerLarge: o.hullDef.dangerZone.large });
  const calm = (world, craft) => zonesAround(world, craft).filter(o => !blooming(o));
  /** Zones the craft is not in now that the straight way to the point would take it into. */
  const entered = (ctx, zones) => zones.filter(o => !reaches(me(ctx))(o) && crosses(me(ctx), ctx.point)(o)).map(centre);
  mind.registerSets({
    dangerZonesAroundMe: ctx => calm(ctx.world, me(ctx)).filter(reaches(me(ctx))).map(centre),
    bloomZonesThreateningMe: ctx => blooms(ctx.world, me(ctx)).filter(o => reaches(me(ctx))(o) || crosses(me(ctx), heading(me(ctx)))(o)).map(centre),
    dangerZonesEnteredToPoint: ctx => entered(ctx, calm(ctx.world, me(ctx))),
    bloomZonesEnteredToPoint: ctx => entered(ctx, blooms(ctx.world, me(ctx))),
  });

  mind.registerInputs({
    always: bool(() => true),
    'craft.energyFraction': number(ctx => ctx.craft.energyFraction),
    'craft.recharging': bool(ctx => !!state(ctx).recharging),
    'craft.inDanger': bool(ctx => ctx.inDanger),
    'craft.enemyNear': bool(ctx => ctx.enemyNear),
    'craft.preservationNeeded': bool(ctx => !!state(ctx).recharging || ctx.inDanger || explosionThreat(ctx.world, me(ctx))),
    'craft.inDangerZone': bool(ctx => inDangerZone(ctx.world, me(ctx))),
    'craft.bloomImminent': bool(ctx => bloomThreat(ctx.world, me(ctx))),
    'craft.inBloomZone': bool(ctx => inBloomZone(ctx.world, me(ctx))),
    'craft.pathIntoBloom': bool(ctx => pathIntoBloom(ctx.world, me(ctx))),
    'craft.explosionThreat': bool(ctx => explosionThreat(ctx.world, me(ctx))),
    // below the recharge threshold right now; craft.recharging stays on until energyResume
    'craft.energyLow': bool(ctx => ctx.craft.energyFraction < mind.num(ctx.me, 'c:energyRetreat')),
    'point.dangerClearance': number(ctx => dangerClearance(ctx.world, me(ctx), ctx.point)),
    'craft.hasOrder': bool((ctx, args) => args.component === 'hull' ? state(ctx).tasks.hull.length > 0
      : weaponGroups(ctx).some(g => (state(ctx).tasks['weaponGroup:' + g.id] || []).length > 0)),
    'craft.hasTask': bool((ctx, args) => queued(ctx, t => t.taskId === args.task)),
    'craft.chargingUp': bool(ctx => hull(ctx, t => isOneOf(t.taskId, CHARGE_UP))),
    'craft.hasOtherMove': bool(ctx => hull(ctx, t => !isOneOf(t.taskId, DRAW_ENERGY))),
    'craft.intelligence': number(ctx => state(ctx).settings.intelligence),
    'craft.opportunism': number(ctx => state(ctx).settings.opportunism),
    'craft.caution': number(ctx => state(ctx).settings.caution),
    'craft.aggression': number(ctx => state(ctx).settings.aggression),
    'craft.focus': number(ctx => state(ctx).settings.focus),
    'craft.responsiveness': number(ctx => state(ctx).settings.responsiveness),
    'craft.energyIndependence': number(ctx => state(ctx).settings.energyIndependence),
    'craft.wasLastGoal': bool(ctx => ctx.goalId != null && state(ctx).lastGoalId === ctx.goalId),
    'craft.authority': number(ctx => state(ctx).settings.authority),
    'craft.markerRecency': number((ctx, args) => {
      const at = state(ctx).lastMarkAt;
      return at == null ? 1 : (ctx.world.tick - at) * ctx.world.dt / mind.argOf('craft.markerRecency', args, 'cooldown');
    }),
    'craft.groups.allHaveTargets': bool(ctx => { const groups = weaponGroups(ctx); return groups.length > 0 && groups.every(g => g.devices.some(w => sim.enemyTarget(ctx.world, me(ctx), w) != null)); }),
    // inside an asteroid field of the map, a flying one included; gas clouds and Cover markers are not cover (D25)
    'craft.inCover': bool(ctx => sim.areasAt(ctx.world, ...ctx.craft.pos).some(a => a.type === 'asteroids')),
    'craft.depleting': bool(ctx => me(ctx).generation - sim.energyUse(ctx.world, me(ctx)) <= 0),
  });

  // ---------- power and scouting ----------
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const isSource = m => mind.data().powerSourceTypes.includes(m.type);
  /** The share of a Power draw radius at which a craft stops (an action setting; roles without the action use the default). */
  function drawDepth(craft) {
    const own = (craft.config.roleConst || {})[craft.config.role] || {}, v = own['a:moveToPowerDraw/depth'];
    if (v !== undefined) return v;
    const roleDefault = ((mind.data().roleDefaults || {})[craft.config.role] || {})['a:moveToPowerDraw/depth'];
    return roleDefault !== undefined ? roleDefault : mind.data().actionParams.moveToPowerDraw.find(p => p.k === 'depth').def;
  }
  /** The closest (by border) known power area whose destination point stays inside the radius; null when none. */
  function nearestPowerSource(ctx) {
    const depth = drawDepth(me(ctx)), edge = m => mind.borderDistance(ctx.craft.pos, m);
    return ctx.markers.filter(m => isSource(m) && Math.abs(dist(ctx.craft.pos, m.pos) - depth * m.range) <= ctx.radius).sort((a, b) => edge(a) - edge(b))[0] || null;
  }
  const sourcesOf = (world, craft) => world.markers.filter(m => isSource(m) && m.side === craft.team && world.tick < m.deadlineTick);
  const inside = (craft, m) => mind.borderDistance([craft.x, craft.y], m) <= 0;
  /** A converter of a marker's assignee is aimed at the craft. QUIRK 9.7: it counts while still aiming, at any range. */
  function fedByGenerator(world, craft, insideRequired) {
    const givers = sim.convertersTargeting(world, craft.id).filter(x => sim.weaponUsable(x.giver, x.converter)).map(x => x.giver.id);
    return sourcesOf(world, craft).some(m => (!insideRequired || inside(craft, m)) && m.assignees.some(id => givers.includes(id)));
  }
  /** Switching parts off saves something, no enemy is near, and there is no enemy at all or the craft is recharging. */
  const powerOffUseful = ctx => sim.partsToSwitchOff(ctx.world, me(ctx)).length > 0 && !ctx.enemyNear && (!ctx.enemies.length || !!state(ctx).recharging);
  const inSafeArea = (ctx, p) => mind.queryObjects('safeMarkers', ctx).some(m => mind.borderDistance(p, m) <= 0);
  /** Where the queued hull tasks end; the craft's own position when none names a point. */
  const destination = ctx => state(ctx).tasks.hull.reduce((p, t) => (t.payload && t.payload.point) || p, ctx.craft.pos);

  mind.registerInputs({
    'craft.lingeringScouted': bool(ctx => !ctx.enemies.length && inSafeArea(ctx, ctx.craft.pos) && inSafeArea(ctx, destination(ctx))),
    'craft.referenceTarget.exists': bool(ctx => !!ctx.ref),
    'craft.referenceTarget.relativeDistance': number(ctx => ctx.ref ? dist(ctx.craft.pos, ctx.ref.pos) / state(ctx).settings.preferredRange : null),
    'craft.powerOffWhileRecharging': bool(ctx => !!state(ctx).recharging && powerOffUseful(ctx)),
    'craft.powerSourceRange': number((ctx, args) => {
      const m = nearestPowerSource(ctx);
      return m ? Math.max(0, mind.borderDistance(ctx.craft.pos, m)) / (me(ctx).maxSpeed * mind.argOf('craft.powerSourceRange', args, 'seconds')) : null;
    }),
    'craft.inPowerArea': bool(ctx => sourcesOf(ctx.world, me(ctx)).some(m => inside(me(ctx), m))),
    'craft.gettingCharged': bool(ctx => fedByGenerator(ctx.world, me(ctx), true)),
  });
  Object.assign(mind, { nearestPowerSource, fedByGenerator });
})(typeof globalThis !== 'undefined' ? globalThis : window);
