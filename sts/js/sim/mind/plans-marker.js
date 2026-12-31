/* Marker and power switching planners. Later marker planners belong here. */
(function (root) {
  'use strict';
  const STS = root.STS = root.STS || {}, mind = STS.mind, sim = STS.sim;

  function placeMarker(task, ctx) {
    const a = k => mind.num(ctx.me, 'a:placeMarker/' + k);
    return { kind: 'marker', items: [], bestId: null, score: 0, instant: true, vetoed: false,
      payload: { kind: 'marker', markerType: 'scoutedSafe', point: ctx.craft.pos.slice(), range: a('markerRange'), lifetime: a('markerLifetime'), value: a('markerValue') } };
  }

  /** Points are sampled and scored like a move; the marker goes to the best one, and only if that scores above 0. */
  function placePositionMarker(task, ctx, world, onTie) {
    const plan = mind.planSampled(task, ctx, world, onTie), best = plan.items.find(i => i.id === plan.bestId);
    if (!best || best.score <= 0) return Object.assign(plan, { bestId: null, vetoed: true, payload: null });
    const a = k => mind.num(ctx.me, 'a:placePositionMarker/' + k);
    plan.payload = { kind: 'marker', markerType: 'takePosition', point: best.pos.slice(), range: a('markerRange'), lifetime: a('markerLifetime'), assignees: [ctx.craft.id] };
    return plan;
  }

  /** The enemies that can be marked as counted dead. Those already marked are not among ctx.enemies. */
  const DOWN = ['damaged', 'disabled'];
  mind.registerSets({ markableEnemies: ctx => ctx.enemies.filter(e => DOWN.includes(e.condition)) });
  function placeDeadMarker(task, ctx) {
    const { items, best } = mind.scoreChoices(task.action.candidateFactors, ctx, mind.queryObjects('markableEnemies', ctx), task.id);
    return { kind: 'candidates', items, bestId: best ? best.id : null, score: best ? best.score : 0, instant: true, vetoed: !best,
      payload: best ? { kind: 'marker', markerType: 'countedDead', targetId: best.id } : null };
  }

  /** One task switches every part that scores above 0. Draws nothing. */
  function switchComponent(task, ctx) {
    const a = task.action, items = [], excluded = [];
    for (const part of sim.powerParts(ctx.world.byId.get(ctx.craft.id))) {
      if (part.kind === 'hangar') continue;                                 // no AI use of hangars yet (docs/HANGAR-PLAN.md)
      if (part.off !== (a.mode === 'on')) continue;                          // 'off' looks at parts that are on
      if (part.busy) { excluded.push(part.id); continue; }
      const r = mind.evaluate(a.candidateFactors, Object.assign(mind.candidateContext(ctx, part), { keyBase: 't:' + task.id + '/action/candidateFactors' }));
      items.push({ id: part.id, score: r.total, lines: r.lines });
    }
    const chosen = items.filter(i => i.score > 0), best = chosen.reduce((m, i) => (!m || i.score > m.score ? i : m), null);
    return { kind: 'parts', items, excluded, bestId: best ? best.id : null, score: best ? best.score : 0, instant: false, vetoed: !best,
      payload: best ? { kind: 'power', mode: a.mode, componentIds: chosen.map(i => i.id) } : null };
  }

  mind.registerPlanners({
    placeMarker: { component: 'marker', plan: placeMarker, start: mind.starters.marker },
    placePositionMarker: { component: 'marker', plan: placePositionMarker, start: mind.starters.marker },
    placeDeadMarker: { component: 'marker', plan: placeDeadMarker, start: mind.starters.marker },
    switchComponent: { component: 'power', plan: switchComponent, start: mind.starters.power },
  });
})(typeof globalThis !== 'undefined' ? globalThis : window);
