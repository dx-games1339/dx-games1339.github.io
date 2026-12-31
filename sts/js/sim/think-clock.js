/* The thinking clock (docs/ai/AI.md). Every craft has its own cycle length, craft.thinkCycle (default 15 s = 150 ticks). The first thinking tick is
   1 + a random offset within one cycle (one draw per craft at world creation, in battle order), then exactly once per cycle.
   What a craft does when it thinks is supplied by the caller (onThink). Only worlds created with { autonomy: true } have the clock.
   A disabled or destroyed craft does not think (DECISIONS D29), nor does an offline one (D14, mind/run.js); its clock keeps running. A craft that thinks but cannot carry out
   a task keeps it queued (mind/tasks.js). */
(function (root) {
  'use strict';
  const STS = root.STS = root.STS || {};
  const sim = STS.sim = STS.sim || {};
  const EPS = 1e-9;
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const cycleTicks = (world, c) => Math.max(1, Math.round(c.thinkCycle / world.dt));
  /** Not destroyed and not disabled. Disabled is the state with engines, weapons and shield all off (reads the flags, never the condition
      names, so a disabled craft stays disabled in a Reactor Bloom countdown). */
  const canThink = c => c.condition !== 'destroyed' && (c.systems.engines || c.systems.weapons || c.systems.shield);

  /** Called by createWorld for each craft, in battle order: the random offset of its thinking cycle (one draw). */
  function initBehaviour(world, craft) {
    const offset = Math.floor(world.random() * cycleTicks(world, craft));   // 0 .. cycle - 1 ticks
    craft.think = { offsetTicks: offset, nextTick: offset + 1 };            // first thinking tick: 1 + offset, within the first cycle
  }

  /** Stop in the shortest way: aim at the point where braking ends, or just drop a destination of a craft that is not moving. */
  function halt(world, c) {
    if (!c.systems.engines || (!c.dest && c.speed <= EPS)) return;
    if (c.speed <= EPS) { c.dest = null; world.events.emit('MoveCancelled', { craftId: c.id, reason: 'idle' }); return; }
    const stop = c.speed * c.speed / (2 * c.accel);
    sim.orderMove(world, c.id, clamp(c.x + Math.cos(c.heading) * stop, 0, world.width), clamp(c.y + Math.sin(c.heading) * stop, 0, world.height));
  }

  /** Once per tick: every craft whose cycle starts now calls onThink(world, craft), in battle order. */
  function stepThinkClock(world, onThink) {
    for (const c of world.crafts) {
      if (!c.think || world.tick < c.think.nextTick) continue;
      c.think.nextTick += cycleTicks(world, c);                                                // the clock runs whether or not the craft thinks
      if (onThink && canThink(c)) onThink(world, c);
    }
  }

  Object.assign(sim, { initBehaviour, canThink, cycleTicks, halt, stepThinkClock });
})(typeof globalThis !== 'undefined' ? globalThis : window);
