/* Supply roles: Generator, Delivery marking and the Delivery mission and restock. A generator marks a Power draw area
   around itself and charges the allies in it with its Energy Converters.
   Delivery marks a Supply zone near the group of allies missing the most energy, flies there (leaving a Home marker behind), charges the
   allies while its Supply arrived marker lasts, flies home and marks what it delivered.
   Goals, tasks and every number are data; attackTarget orders the converters (plans-attack.js, chargeableAllies). Pure. */
(function (root) {
  'use strict';
  const STS = root.STS = root.STS || {}, mind = STS.mind, sim = STS.sim;
  const bool = read => ({ type: 'bool', read }), number = read => ({ type: 'number', read });
  const me = ctx => ctx.world.byId.get(ctx.craft.id);
  /** Switched-off converters that no running switch holds. */
  const offConverters = craft => sim.powerParts(craft).filter(p => p.converter && p.off && !p.busy);

  /** The range of the group's converter; 0 for a weapon group, so every candidate is out of range. */
  function converterRange(ctx) {
    const g = mind.groupsOf(me(ctx)).find(x => x.id === ctx.group.id);
    return g && g.kind === 'converter' ? STS.data.devices[g.conv.type].range : 0;
  }

  const dist = mind.dist, EPS = 1e-9;                                        // math
  const known = (world, craft) => mind.knownMarkers(world, craft, craft.mind.settings.evaluationRadius);

  /* What a factor can read about one ally cluster. */
  const NEED = 'craft.allyNeed', INSIDE = 'craft.allyInDeliveredZone', BORDER = 'craft.allyDeliveredBorderDistance';

  /** The craft's own factors that judge a cluster: those of its goal that places the supply zone, else of the first goal that asks about
      ally need. Found by what they do, not by id: a copied role renames its goals, and the editor gives new factors new ids. */
  function clusterFactors(craft) {
    const d = mind.data(), goals = d.roleGoals[craft.config.role].map(id => mind.defOf(craft, 'g', id));
    const places = g => g.tasks.some(t => d.tasks[t].action.type === 'placeSupplyZone');
    const asks = g => g.factors.some(f => [NEED, INSIDE, BORDER].includes(f.input));
    const goal = goals.find(places) || goals.find(asks);
    return goal ? goal.factors : [];
  }
  /** Where pos lies from the Supply delivered markers: inside one, or how far from the closest border. */
  function deliveryAt(markers, pos) {
    const gaps = markers.filter(m => m.type === 'supplyDelivered').map(m => mind.borderDistance(pos, m));
    const inside = gaps.some(g => g <= 0);
    return { inside, border: gaps.length && !inside ? Math.min(...gaps) : null };
  }

  /** Delivery, Marking. Each ally in the radius is tried as a centre; its cluster is the allies within the
      craft's preferred range of it. The best score wins, a tie goes to more missing energy, then to the first. Draws nothing. */
  function allyClusters(world, craft, ctx = mind.snapshot(world, craft)) {
    const factors = clusterFactors(craft);
    const denom = mind.num(craft, 'p:clusterEnergyShare') * craft.energyMax, range = craft.mind.settings.preferredRange;
    const markers = known(world, craft), allies = ctx.allies.filter(mind.suppliable);
    let best = null;
    const list = allies.map(a => {
      const members = allies.filter(b => dist(a.pos, b.pos) <= range)
        .map(b => ({ id: b.id, dist: dist(a.pos, b.pos), energy: b.energy, max: b.energyMax, missing: Math.max(0, b.energyMax - b.energy) }));
      const missing = members.reduce((n, m) => n + m.missing, 0), ratio = denom > 0 ? missing / denom : 0;
      const cl = { id: a.id, pos: a.pos.slice(), missing, ratio, range, denom, members, chosen: true, delivered: deliveryAt(markers, a.pos) };
      // scored by the goal evaluator, with this cluster standing as the one in need
      const probe = Object.assign({}, ctx, { me: craft, craft: Object.assign({}, ctx.craft, { needClusters: [cl] }) });
      const worth = input => mind.evaluate(factors.filter(f => f.input === input), probe).total;
      const here = worth(INSIDE), near = worth(BORDER);
      Object.assign(cl.delivered, { here, near, total: here + near });
      Object.assign(cl, { chosen: false, needValue: worth(NEED) });
      cl.score = cl.needValue + cl.delivered.total;
      if (missing > 0 && (!best || cl.score > best.score + EPS || (Math.abs(cl.score - best.score) <= EPS && missing > best.missing))) best = cl;
      return cl;
    });
    if (best) best.chosen = true;
    return list;
  }
  /** Worked out once per thinking cycle and kept on its view of the craft, which every goal and task context shares. */
  const clustersOf = ctx => ctx.craft.needClusters || (ctx.craft.needClusters = allyClusters(ctx.world, me(ctx), ctx));
  /** The chosen cluster, or null when no ally misses energy. */
  const needAlly = ctx => clustersOf(ctx).find(c => c.chosen) || null;

  /** The evaluated clusters, for the goal entry of the trace; null for a goal that does not ask about ally need. */
  function clusterRows(goal, ctx) {
    const f = goal.factors.find(x => x.input === 'craft.allyNeed' && x.points);
    if (!f) return null;
    const chosen = needAlly(ctx);
    return clustersOf(ctx).map(c => Object.assign({}, c, { chosenId: chosen ? chosen.id : null, chosenMissing: chosen ? chosen.missing : 0,
      label: f.label, points: f.points, value: c.score }));
  }

  /** The live Supply zone this craft placed. */
  const hasSupplyZone = (world, craft) => world.markers.some(m => m.id === craft.mind.supplyZoneId && m.type === 'supplyZone' && world.tick < m.deadlineTick);
  const deliveredGaps = ctx => ctx.markers.filter(m => m.type === 'supplyDelivered').map(m => mind.borderDistance(ctx.point, m));

  /* Delivery, mission. craft.mind.mission = { given, delivery }:
     it lives from setting off until back home; stepConverters adds every transfer to `given`. */
  const AT_CENTRE = 1;                                       // math: the craft is "at" a marker closer to its centre than this
  const ownMarker = (world, craft, type) => world.markers.find(m => m.type === type && world.tick < m.deadlineTick && m.assignees.includes(craft.id)) || null;
  const atCentre = (craft, m) => dist([craft.x, craft.y], m.pos) < AT_CENTRE;
  const inPowerDraw = ctx => ctx.markers.filter(m => m.type === 'powerDraw');

  /** A marker of the mission, at pos, for the craft itself; its size is the craft's own numbers <action>/<name>Range and Lifetime. */
  function missionMarker(world, craft, role, type, pos, action, name, value) {
    const a = k => mind.numAs(craft, role, 'a:' + action + '/' + name + k);    // role: the one the task was decided under
    mind.addMarker(world, craft, type, pos, { range: a('Range'), lifetime: a('Lifetime'), value, assignees: [craft.id] });
  }
  const goTo = type => (task, ctx, world) => {
    const m = ownMarker(world, me(ctx), type);
    return { kind: m ? 'move' : 'hold', items: [], bestId: m ? m.id : null, score: 0, instant: !!m, vetoed: !m,
      payload: m ? { kind: 'move', point: m.pos.slice() } : null };
  };

  /** Setting off drops the Home marker where the craft stands, unless it has one, and starts the tally. */
  function startToSupply(world, craft, inst) {
    if (!mind.starters.move(world, craft, inst)) return false;
    if (!ownMarker(world, craft, 'supplyHome')) {
      craft.mind.mission = { given: 0, delivery: null };
      missionMarker(world, craft, inst.role, 'supplyHome', [craft.x, craft.y], 'moveToSupplyZone', 'home');
    }
    return true;
  }
  /** On arrival the Supply zone becomes a Supply arrived marker where the craft stands. */
  function arriveAtSupply(world, craft, inst) {
    const zone = ownMarker(world, craft, 'supplyZone');
    if (!zone || !atCentre(craft, zone)) return;
    mind.removeMarker(world, zone);
    const mission = craft.mind.mission || (craft.mind.mission = { given: 0, delivery: null });
    mission.delivery = [craft.x, craft.y];
    missionMarker(world, craft, inst.role, 'supplyArrived', mission.delivery, 'moveToSupplyZone', 'arrived');
  }
  /** Starting home after a delivery marks the delivery place; the value is the energy given during the mission. */
  function startHome(world, craft, inst) {
    if (!mind.starters.move(world, craft, inst)) return false;
    const mission = craft.mind.mission;
    if (mission && mission.delivery) {
      missionMarker(world, craft, inst.role, 'supplyDelivered', mission.delivery, 'moveToHomeMarker', 'delivered', Math.round(mission.given));
      mission.delivery = null;
    }
    return true;
  }
  function arriveHome(world, craft) {
    const home = ownMarker(world, craft, 'supplyHome');
    if (!home || !atCentre(craft, home)) return;
    mind.removeMarker(world, home);
    craft.mind.mission = null;
  }

  /* Delivery, Team up: pair with a generator through a Team marker. */
  const GENERATOR = 'generator';
  const teamsOf = (world, craft) => world.markers.filter(m => m.type === 'team' && world.tick < m.deadlineTick && m.assignees.includes(craft.id));
  const inTeam = (world, craft) => teamsOf(world, craft).length > 0;
  /** In a Team with a generator. A destroyed craft leaves the assignees, so a Team that lost its generator does not count. */
  const inGeneratorTeam = (world, craft) => teamsOf(world, craft)
    .some(m => m.assignees.some(id => id !== craft.id && mind.hasTag(world.byId.get(id), GENERATOR)));
  /** An ally that can be teamed with, at any distance: tagged generator, intact (not Damaged, Disabled or in Bloom), in no Team. */
  const isFreeGenerator = (world, craft, o) => o !== craft && o.team === craft.team && o.condition === 'intact' && mind.hasTag(o, GENERATOR) && !inTeam(world, o);
  const freeGenerators = (world, craft) => world.crafts.filter(o => isFreeGenerator(world, craft, o));
  const gap = (a, b) => dist([a.x, a.y], [b.x, b.y]);
  /** The closest one; at the same distance, the first in craft order. */
  const closestGenerator = (world, craft) => freeGenerators(world, craft).reduce((best, o) => (!best || gap(craft, o) < gap(craft, best) ? o : best), null);
  /** Distance to the closest free generator x that generator's authority. */
  function generatorJobScore(world, craft) {
    const g = closestGenerator(world, craft);
    return g ? gap(craft, g) * g.authority : 0;
  }

  function placeTeamUpMarker(task, ctx, world) {
    const craft = me(ctx), best = closestGenerator(world, craft);
    const items = freeGenerators(world, craft).map(o => {
      const value = -gap(craft, o);
      return { id: o.id, pos: [o.x, o.y], score: value, lines: [{ id: 'distance', label: 'Distance (the closest is picked)', value, why: { kind: 'fixed' } }] };
    });
    return { kind: 'candidates', items, bestId: best ? best.id : null, score: best ? -gap(craft, best) : 0, instant: false, vetoed: !best,
      payload: best ? { kind: 'teamMarker', targetId: best.id } : null };
  }
  /** The Team marker goes on the generator, with this craft and the generator assigned; not if it stopped being free meanwhile. */
  function startTeamUp(world, craft, inst) {
    const target = world.byId.get(inst.payload.targetId);
    return !!target && isFreeGenerator(world, craft, target)
      && sim.actions.set(world, craft.id, { type: 'placeTeamMarker', params: { targetId: target.id } }, { owner: inst.uid }).ok;
  }

  /* Generator, Assess Position. Its power consumers are the Arrived supply and Supply delivered markers placed by a craft that shares a
     Team marker with it. They are read at any distance. */
  const CONSUMER = ['supplyArrived', 'supplyDelivered'];
  function consumerMarkers(world, craft) {
    const mates = new Set(teamsOf(world, craft).flatMap(m => m.assignees).filter(id => id !== craft.id));
    return world.markers.filter(m => CONSUMER.includes(m.type) && m.side === craft.team && world.tick < m.deadlineTick && mates.has(m.craftId));
  }
  /** The one placed last; of two placed on the same tick, the later in the world's list. Null without one. */
  const lastConsumer = (world, craft) => consumerMarkers(world, craft).reduce((a, b) => (!a || b.placedTick >= a.placedTick ? b : a), null);

  /* Generator, Crawl closer. It remembers that it is closing in through its own Closing in marker, so that it can start
     beyond one distance and stop at a shorter one. */
  const hop = (craft, k) => mind.num(craft, 'a:hopTowardSupply/' + k);
  const isUser = (world, o) => mind.hasTag(o, 'supply') || mind.hasTag(o, GENERATOR);
  /** The latest Arrived or Delivered marker of a Team partner, as the craft has it: inside the radius its place is known,
      beyond it only a direction is sensed ("distant", a point on the radius border). The world's order says which is latest. */
  function supplyMarker(ctx, craft) {
    const mates = new Set(teamsOf(ctx.world, craft).flatMap(m => m.assignees).filter(id => id !== craft.id));
    const sensed = new Map(ctx.markers.concat(ctx.distantMarkers).map(m => [m.id, m]));
    const last = ctx.world.markers.filter(m => sensed.has(m.id) && CONSUMER.includes(m.type) && mates.has(m.craftId)).pop();
    return last ? sensed.get(last.id) : null;
  }
  /** Where to close in on, { pos, sensed, ally }: the visible group of allies missing the most energy (suppliers left out),
      else, with no enemy in sight, a supply marker. Null without either. */
  function closeInTarget(ctx) {
    if (ctx.craft.closeInTarget !== undefined) return ctx.craft.closeInTarget;
    const craft = me(ctx), view = Object.assign({}, ctx, { craft: Object.assign({}, ctx.craft, { needClusters: null }),
      allies: ctx.allies.filter(a => !isUser(ctx.world, ctx.world.byId.get(a.id))) });
    const group = allyClusters(ctx.world, craft, view).find(c => c.chosen && c.ratio >= mind.num(craft, 'p:closeInMinNeed'));
    const marker = !group && !ctx.enemies.length ? supplyMarker(ctx, craft) : null;
    return (ctx.craft.closeInTarget = group ? { pos: group.pos, sensed: false, ally: group.id }
      : marker ? { pos: marker.pos, sensed: !!marker.distant, ally: null } : null);
  }
  /** The two distances, each at most a share of what the craft sees. */
  const atMost = (craft, key) => Math.min(mind.num(craft, 'p:' + key), craft.mind.settings.evaluationRadius * mind.num(craft, 'p:' + key + 'Share'));
  const startAt = craft => atMost(craft, 'closeInStart'), stopAt = craft => atMost(craft, 'closeInStop');
  const closeInMarker = (world, craft) => ownMarker(world, craft, 'closingIn');
  /** A sensed marker has no distance: the craft closes in for as long as it senses it. */
  function closeInNeeded(ctx) {
    const craft = me(ctx), target = closeInTarget(ctx);
    if (!target) return false;
    if (target.sensed) return true;
    const d = dist(ctx.craft.pos, target.pos);
    return d > startAt(craft) || (!!closeInMarker(ctx.world, craft) && d > stopAt(craft));
  }
  /** An ally close by that is charging, on its way to charge, or low on energy. */
  function alliesNeedMeNearby(ctx) {
    const craft = me(ctx), low = mind.num(ctx.me, 'c:lowPowerAlly'), charging = ['drawEnergy', 'chargeUp', 'restockChargeUp'];
    return ctx.allies.filter(a => mind.suppliable(a) && dist(ctx.craft.pos, a.pos) <= mind.num(craft, 'p:closeInAlliesWithin')).some(a => {
      const o = ctx.world.byId.get(a.id);
      return a.energyFraction < low || (!!o.mind && (o.mind.tasks.hull || []).some(t => charging.includes(t.taskId)));
    });
  }
  /** The closest an armed enemy in the radius is, in its own longest weapon ranges; null without one. */
  function enemyThreatShare(ctx) {
    const shares = ctx.enemies.filter(e => e.weaponMaxRange > 0).map(e => dist(ctx.craft.pos, e.pos) / e.weaponMaxRange);
    return shares.length ? Math.min(...shares) : null;
  }
  function supplyProgress(ctx) {
    const target = closeInTarget(ctx);
    return target ? dist(ctx.craft.pos, target.pos) - dist(ctx.point, target.pos) : null;
  }
  /** Sampled hops of the shortest to the longest length, within "spread" of the direction to the target. */
  function planHop(task, ctx, world, onTie) {
    const craft = me(ctx), target = closeInTarget(ctx), from = ctx.craft.pos;
    if (!target) return mind.planSampled(task, ctx, world, onTie, 0, []);
    const heading = Math.atan2(target.pos[1] - from[1], target.pos[0] - from[0]);
    const spread = hop(craft, 'spread') * Math.PI / 180;                     // math
    const min = hop(craft, 'minHop'), max = hop(craft, 'maxHop');
    const points = Array.from({ length: craft.mind.settings.intelligence }, () => {
      const angle = heading + spread * (world.random() + world.random() - 1), r = min + (max - min) * world.random();
      return mind.onMap(world, [from[0] + r * Math.cos(angle), from[1] + r * Math.sin(angle)]);
    });
    return mind.planSampled(task, ctx, world, onTie, 0, points);
  }
  /** Closing in is wanted and nothing holds it. */
  function closeInAllowed(ctx) {
    const craft = me(ctx), share = enemyThreatShare(ctx);
    return closeInNeeded(ctx) && !(share !== null && share <= mind.num(craft, 'p:closeInEnemyClear')) && !alliesNeedMeNearby(ctx)
      && !(craft.dest || craft.jump) && !craft.mind.recharging && !ctx.inDanger;
  }
  /** At the decision of a hop the Closing in mark is renewed, or removed when the hop ends close enough. */
  function hopDecided(world, craft, inst) {
    clearPowerDrawMarks(world, craft);
    const marker = closeInMarker(world, craft), target = closeInTarget(Object.assign(mind.snapshot(world, craft), { me: craft }));
    if (marker) mind.removeMarker(world, marker);
    if (target && (target.sensed || dist(inst.payload.point, target.pos) > stopAt(craft)))
      missionMarker(world, craft, inst.role, 'closingIn', [craft.x, craft.y], 'hopTowardSupply', 'marker');
  }

  /** Pull away: a short step, what the craft can fly in one thinking cycle. */
  function planPullAway(task, ctx, world, onTie) {
    const craft = me(ctx), reach = craft.thinkCycle * craft.maxSpeed;
    return mind.planSampled(task, ctx, world, onTie, reach, craft.systems.engines && reach > 0 ? undefined : []);
  }
  function nearestConsumerDistance(ctx) {
    const list = consumerMarkers(ctx.world, me(ctx));
    return list.length ? Math.min(...list.map(m => dist(ctx.point, m.pos))) : null;
  }
  /** The point's distance to an enemy as a share of that enemy's reach (ranges x its longest weapon range + margin). The smallest
      share among the enemies that reach the point; null when none does. Only the enemies in the
      evaluation radius count. */
  function enemyReachShare(ctx, args) {
    const arg = k => mind.argOf('point.enemyReachShare', args, k);
    const shares = ctx.enemies
      .map(e => dist(ctx.point, e.pos) / (arg('ranges') * e.weaponMaxRange + arg('margin'))).filter(s => s <= 1);
    return shares.length ? Math.min(...shares) : null;
  }

  /** Relocate and Avoid enemy: the craft's Power draw marks go the moment the move is decided, so that nobody heads for the place it is leaving.
      The action has no owner: it is over at once, and as the task's own it would count as the task's completion. */
  function clearPowerDrawMarks(world, craft) {
    for (const m of world.markers.filter(x => x.type === 'powerDraw' && x.assignees.includes(craft.id)))
      sim.actions.set(world, craft.id, { type: 'clearMarker', params: { markerId: m.id } });
  }

  /** The distance to the closest armed enemy in the radius, in that enemy's longest weapon ranges; null without one. */
  function closestEnemyRangeShare(ctx) {
    const at = e => dist(ctx.craft.pos, e.pos);
    const near = ctx.enemies.filter(e => e.weaponMaxRange > 0).reduce((a, b) => (!a || at(b) < at(a) ? b : a), null);
    return near ? at(near) / near.weaponMaxRange : null;
  }

  mind.registerInputs({
    'craft.closestEnemyRangeShare': number(closestEnemyRangeShare),
    'craft.moving': bool(ctx => !!(me(ctx).dest || me(ctx).jump)),
    'craft.enemyThreatShare': number(enemyThreatShare),
    'craft.closeInNeeded': bool(closeInNeeded),
    'craft.closeInAllowed': bool(closeInAllowed),
    'craft.alliesNeedMeNearby': bool(alliesNeedMeNearby),
    'point.supplyProgress': number(supplyProgress),
    'point.inAsteroids': bool(ctx => sim.areasAt(ctx.world, ...ctx.point).some(a => a.type === 'asteroids')),
    'point.teamSupplyDistance': number(nearestConsumerDistance),
    'point.enemyReachShare': number(enemyReachShare),
    'craft.inGeneratorTeam': bool(ctx => inGeneratorTeam(ctx.world, me(ctx))),
    'craft.generatorAvailable': bool(ctx => !!closestGenerator(ctx.world, me(ctx))),
    'craft.generatorJobScore': number(ctx => generatorJobScore(ctx.world, me(ctx))),
    'craft.hasAnySupply': bool(ctx => ['supplyZone', 'supplyArrived', 'supplyHome'].some(type => !!ownMarker(ctx.world, me(ctx), type))),
    'craft.hasArrivedZone': bool(ctx => !!ownMarker(ctx.world, me(ctx), 'supplyArrived')),
    'craft.hasHomeMarker': bool(ctx => !!ownMarker(ctx.world, me(ctx), 'supplyHome')),
    'craft.inArrivedZone': bool(ctx => { const c = me(ctx), m = ownMarker(ctx.world, c, 'supplyArrived');
      return !!m && dist([c.x, c.y], m.pos) <= m.range; }),
    'craft.awayFromSupply': bool(ctx => { const c = me(ctx), m = ownMarker(ctx.world, c, 'supplyZone'); return !!m && !atCentre(c, m); }),
    'craft.energyLowNotReturning': bool((ctx, args) => {      // on the way home: a Home marker and nothing left to deliver
      const c = me(ctx), has = type => !!ownMarker(ctx.world, c, type);
      const returning = has('supplyHome') && !has('supplyZone') && !has('supplyArrived');
      return !returning && c.energyMax > 0 && c.energy / c.energyMax < mind.argOf('craft.energyLowNotReturning', args, 'below');
    }),
    'point.powerDrawDistance': number(ctx => { const l = inPowerDraw(ctx); return l.length ? Math.min(...l.map(m => dist(ctx.point, m.pos))) : null; }),
    'point.inPowerDrawZone': bool(ctx => inPowerDraw(ctx).some(m => dist(ctx.point, m.pos) <= m.range)),
    'craft.hasSupplyZone': bool(ctx => hasSupplyZone(ctx.world, me(ctx))),
    // the Home marker counts for the mission only once the Supply zone is gone, so the two never add up
    'craft.homeWithoutSupplyZone': bool(ctx => !!ownMarker(ctx.world, me(ctx), 'supplyHome') && !hasSupplyZone(ctx.world, me(ctx))),
    'craft.allyNeed': number(ctx => { const a = needAlly(ctx); return a ? a.ratio : 0; }),
    'craft.allyInDeliveredZone': bool(ctx => { const a = needAlly(ctx); return !!a && a.delivered.inside; }),
    'craft.allyDeliveredBorderDistance': number(ctx => { const a = needAlly(ctx); return a ? a.delivered.border : null; }),
    'point.needAllyDistance': number(ctx => { const a = needAlly(ctx); return a ? dist(ctx.point, a.pos) : null; }),
    'point.inDeliveredZone': bool(ctx => deliveredGaps(ctx).some(g => g <= 0)),
    'point.deliveredBorderDistance': number(ctx => {                    // no reading inside a marker: the flat factor covers that
      const gaps = deliveredGaps(ctx), least = gaps.length ? Math.min(...gaps) : 0;
      return least > 0 ? least : null;
    }),
    'point.safeZoneDistance': number((ctx, args) => Math.min(mind.argOf('point.safeZoneDistance', args, 'cap'),
      ...ctx.markers.filter(m => m.type === 'scoutedSafe').map(m => Math.max(0, mind.borderDistance(ctx.point, m))))),
    'craft.generation': number(ctx => me(ctx).generation),
    'craft.lowGeneration': bool((ctx, args) => me(ctx).generation < mind.argOf('craft.lowGeneration', args, 'below')),
    'craft.converterOff': bool(ctx => offConverters(me(ctx)).length > 0),
    'group.hasConverter': bool(ctx => ctx.group.kind === 'converter'),
    'obj.outOfConverterRange': bool(ctx => ctx.distToCandidate > converterRange(ctx)),
    'obj.energyMax': number(ctx => ctx.candidate.energyMax),
    'obj.energyFraction': number(ctx => ctx.candidate.energyFraction),
  });
  Object.assign(mind, { allyClusters, needAlly, clusterRows });
  mind.registerSets({ lowPowerAllies: ctx => ctx.allies.filter(a => mind.suppliable(a) && a.energyFraction < mind.num(ctx.me, 'c:lowPowerAlly')) });

  /** A Power draw marker on the craft's own position, assigned to itself. */
  function placePowerDrawMark(task, ctx) {
    const a = k => mind.num(ctx.me, 'a:placePowerDrawMark/' + k);
    return { kind: 'marker', items: [], bestId: null, score: 0, instant: true, vetoed: false,
      payload: { kind: 'marker', markerType: 'powerDraw', point: ctx.craft.pos.slice(), range: a('markerRange'), lifetime: a('markerLifetime'),
        value: a('markerValue'), assignees: [ctx.craft.id] } };
  }

  /** One switched-off converter, picked at random: one draw, and only when there is a choice. */
  function switchRandomConverter(task, ctx, world) {
    const off = offConverters(me(ctx));
    const pick = off.length > 1 ? off[Math.floor(world.random() * off.length)] : off[0] || null;
    return { kind: 'parts', items: off.map(p => ({ id: p.id, score: 0, lines: [] })), excluded: [], bestId: pick ? pick.id : null, score: 0,
      instant: false, vetoed: !pick, payload: pick ? { kind: 'power', mode: 'on', componentIds: [pick.id] } : null };
  }

  /** Points around the ally in need are sampled and scored like a move; the zone goes to the best one, if that scores above 0. */
  function placeSupplyZone(task, ctx, world, onTie) {
    const plan = mind.planSampled(task, ctx, world, onTie), best = plan.items.find(i => i.id === plan.bestId), ally = needAlly(ctx);
    if (!ally || !best || best.score <= 0) return Object.assign(plan, { bestId: null, vetoed: true, payload: null });
    const a = k => mind.num(ctx.me, 'a:placeSupplyZone/' + k);
    plan.payload = { kind: 'marker', markerType: 'supplyZone', point: best.pos.slice(), range: a('markerRange'), lifetime: a('markerLifetime'),
      assignees: [ctx.craft.id], allyId: ally.id };
    return plan;
  }
  /** The marker starter, then the craft remembers which zone is its own. */
  function startSupplyZone(world, craft, inst) {
    const done = mind.starters.marker(world, craft, inst);
    if (done) craft.mind.supplyZoneId = world.markers[world.markers.length - 1].id;
    return done;
  }

  mind.registerPlanners({
    moveAndClearPowerDraw: { component: 'hull', plan: mind.planSampled, start: mind.starters.move, placed: clearPowerDrawMarks },
    pullAwayAndClearPowerDraw: { component: 'hull', plan: planPullAway, start: mind.starters.move, placed: clearPowerDrawMarks },
    hopTowardSupply: { component: 'hull', plan: planHop, start: mind.starters.move, placed: hopDecided },
    moveToSupplyZone: { component: 'hull', plan: goTo('supplyZone'), start: startToSupply, done: arriveAtSupply },
    moveToHomeMarker: { component: 'hull', plan: goTo('supplyHome'), start: startHome, done: arriveHome },
    placeSupplyZone: { component: 'marker', plan: placeSupplyZone, start: startSupplyZone },
    placeTeamUpMarker: { component: 'marker', plan: placeTeamUpMarker, start: startTeamUp },
    placePowerDrawMark: { component: 'marker', plan: placePowerDrawMark, start: mind.starters.marker },
    switchRandomConverter: { component: 'power', plan: switchRandomConverter, start: mind.starters.power },
  });
})(typeof globalThis !== 'undefined' ? globalThis : window);
