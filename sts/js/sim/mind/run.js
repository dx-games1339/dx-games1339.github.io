/* Craft thinking in an autonomous world. The thinking clock marks a craft due; after the tick's other work
   the due craft think in battle order. */
(function (root) {
  'use strict';
  const STS = root.STS = root.STS || {}, mind = STS.mind, sim = STS.sim;

  sim.think = (world, craft) => { if (craft.mind) craft.mind.due = true; };

  function thinkDue(world) {
    for (const c of world.crafts) {
      if (!c.mind || !c.mind.due) continue;
      c.mind.due = false;
      if (sim.isOffline(world, c) || !sim.canThink(c) || !mind.roleStatus(c.mind.nextRole ? c.mind.nextRole.roleId : c.config.role).ready) continue;
      mind.applyNextRole(world, c);
      const made = [];                                                        // what this cycle has placed so far
      for (let n = 0; n < c.decisionsPerCycle; n++) {                        // each one sees the result of the one before
        const trace = mind.think(world, c, undefined, n ? made : undefined);
        world.events.emit('MindDecided', { craftId: c.id, goalId: trace.winnerGoalId, taskId: trace.placed && trace.placed.taskId });
        if (!trace.placed) break;
        made.push(trace.placed);
      }
    }
  }
  sim.postSteps.push(thinkDue);
})(typeof globalThis !== 'undefined' ? globalThis : window);
