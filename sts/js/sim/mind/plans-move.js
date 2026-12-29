/* Movement planners: sampled points, holding, going to a power draw area. */
(function (root) {
  'use strict';
  const STS = root.STS = root.STS || {}, mind = STS.mind;
  const dist = mind.dist;
  const instant = (kind, payload) => ({ kind, items: [], bestId: null, score: 0, instant: true, vetoed: false, payload });
  const onMap = (world, p) => [Math.max(0, Math.min(world.width, p[0])), Math.max(0, Math.min(world.height, p[1]))];

  /** A uniform point of a disk: two draws. */
  function inDisk(world, centre, R) {
    const angle = 2 * Math.PI * world.random(), r = R * Math.sqrt(world.random());   // math
    return onMap(world, [centre[0] + r * Math.cos(angle), centre[1] + r * Math.sin(angle)]);
  }

  /** reach: the radius of the disk round the craft; the evaluation radius unless the planner says otherwise. */
  function samplingPoints(a, ctx, world, reach = ctx.radius) {
    const n = typeof a.samples === 'number' ? a.samples : mind.readInput(a.samples.input, a.samples.args, ctx), craft = ctx.craft.pos;
    const disk = (centre, R) => Array.from({ length: n }, () => inDisk(world, centre, R));
    if (a.around && a.around.ally) {                                          // needAlly: role-supply.js
      const ally = mind.needAlly && mind.needAlly(ctx);
      return ally ? disk(ally.pos, a.around.radius) : [];
    }
    if (a.around) {
      const near = ctx.markers.filter(m => m.type === a.around.marker).sort((p, q) => dist(craft, p.pos) - dist(craft, q.pos))[0];
      if (near) {
        const d = dist(craft, near.pos);
        if (d <= ctx.radius) return disk(near.pos, a.around.radius === 'marker' ? near.range : a.around.radius);
        return [onMap(world, [0, 1].map(i => craft[i] + (near.pos[i] - craft[i]) * ctx.radius / d))];
      }
    }
    return disk(craft, reach);
  }

  function planSampled(task, ctx, world, onTie, reach, points) {
    const a = task.action, owner = mind.data().actionOwners[task.id] || task.id;
    const items = (points || samplingPoints(a, ctx, world, reach)).map((pos, i) => {
      const pctx = Object.assign(mind.pointContext(ctx, pos), { keyBase: 't:' + owner + '/action/pointFactors' });
      const r = mind.evaluate(a.pointFactors, pctx);
      return { id: 'P' + (i + 1), pos, score: r.total, lines: r.lines };
    });
    const pool = items.filter(i => (a.minPointScore == null || i.score >= a.minPointScore) && (!a.positiveOnly || i.score > 0));
    const best = pool.length ? mind.pickBest(pool, world, onTie) : null;
    return { kind: 'points', items, bestId: best ? best.id : null, score: best ? best.score : 0, instant: false, vetoed: !best,
      payload: best ? { kind: 'move', point: best.pos.slice() } : null };
  }

  /** Out of the danger zones: points as far as the craft can fly in one thinking cycle, the one furthest from any zone wins.
      Nothing to do (and no draw) for a craft outside every zone or without working engines. */
  function planFromDanger(task, ctx, world, onTie) {
    const craft = world.byId.get(ctx.craft.id), reach = craft.thinkCycle * craft.maxSpeed;
    if (!craft.systems.engines || !(reach > 0) || !mind.explosionThreat(world, craft))
      return { kind: 'points', items: [], bestId: null, score: 0, instant: false, vetoed: true, payload: null };
    return planSampled(task, ctx, world, onTie, reach);
  }

  /** A point short of the centre of the nearest power area, on the line from the craft. */
  function planPowerDraw(task, ctx) {
    const m = mind.nearestPowerSource(ctx);
    if (!m) return Object.assign(instant('hold', null), { vetoed: true });
    const d = dist(ctx.craft.pos, m.pos), k = d ? mind.num(ctx.me, 'a:moveToPowerDraw/depth') * m.range / d : 0;
    const point = [0, 1].map(i => m.pos[i] + (ctx.craft.pos[i] - m.pos[i]) * k);
    return Object.assign(instant('move', { kind: 'move', point }), { bestId: m.id });
  }

  Object.assign(mind, { planSampled, onMap });                               // the marker planners use both

  mind.registerPlanners({
    moveToSampledPoint: { component: 'hull', plan: planSampled, start: mind.starters.move },
    moveFromDangerZones: { component: 'hull', plan: planFromDanger, start: mind.starters.move },
    holdPosition: { component: 'hull', plan: () => instant('hold', { kind: 'hold' }), start: mind.starters.hold },
    moveToPowerDraw: { component: 'hull', plan: planPowerDraw, start: mind.starters.move },
  });
})(typeof globalThis !== 'undefined' ? globalThis : window);
