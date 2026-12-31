/* Jumps (spec 9.2). Kept but unused (DECISIONS D12): nothing in the game starts a jump; the tests call beginJump directly.
   Pure: all randomness from world.random(). world.js moveCraft calls stepJump, setCondition calls cancelJump.
   Draws when a jump starts: 2 (angle, distance) for every shot in flight at the craft that would have hit. */
(function (root) {
  'use strict';
  const STS = root.STS = root.STS || {};
  const sim = STS.sim = STS.sim || {};
  const EPS = 1e-9;
  const TWO_PI = Math.PI * 2;

  // ---------- jump (spec 9.2) ----------
  /** In-flight shots at a craft that is starting to jump, or was taken aboard (hangar.js), become huge misses: they leave from where they are and end far from the craft. */
  function redirectShots(world, c) {
    const m = STS.data.rules.projectile.hugeMiss;
    for (const p of world.projectiles) {
      if (p.targetId !== c.id || !p.hit) continue;
      const here = sim.projectilePosition(p, world.time), angle = TWO_PI * world.random(), r = m.min + (m.max - m.min) * world.random();
      p.hit = false; p.huge = true; p.from = here; p.firedAt = world.time;
      p.to = { x: c.x + Math.cos(angle) * r, y: c.y + Math.sin(angle) * r };
      p.arrivesAt = world.time + Math.max(world.dt, Math.hypot(p.to.x - here.x, p.to.y - here.y) / p.speed);
      world.events.emit('ProjectileRedirected', { projectileId: p.id, targetId: c.id, from: p.from, to: p.to, arrivesAt: p.arrivesAt });
    }
  }
  /** Start a jump to `dest`. The craft stops at once (like a Damaged craft does), drops every target and aim, and idles for the preparation time;
      then it flies straight to the destination at the jump speed with no acceleration. Shots at it are huge misses from now on. */
  function beginJump(world, c, dest, d) {
    const hull = c.hullDef, prep = Math.round(hull.jump.prepTime / world.dt);
    if (c.dest) { c.dest = null; world.events.emit('MoveCancelled', { craftId: c.id, reason: 'jump' }); }
    c.speed = 0; c.vx = 0; c.vy = 0;
    sim.disarm(world, c, 'jump');
    c.heading = Math.atan2(dest.y - c.y, dest.x - c.x);
    c.jump = { phase: 'prep', from: { x: c.x, y: c.y }, to: { x: dest.x, y: dest.y }, dist: d, speed: STS.rules.jumpSpeed(),
      startedTick: world.tick, startedAt: world.time, flightTick: world.tick + prep, flightAt: (world.tick + prep) * world.dt };
    redirectShots(world, c);
    world.events.emit('JumpStarted', { craftId: c.id, from: c.jump.from, to: c.jump.to, dist: d, prepTime: prep * world.dt, flightAt: c.jump.flightAt });
  }
  /** One tick of a jump for one craft (world.js moveCraft calls it for craft with c.jump). Preparation: the craft stays where it is. At the tick
      the preparation is over the phase turns to 'flight'; from the next tick on the craft moves jump speed x dt per tick, and lands exactly on the destination. */
  function stepJump(world, c) {
    const j = c.jump;
    if (j.phase === 'prep') {
      if (world.tick >= j.flightTick) { j.phase = 'flight'; c.speed = j.speed; c.vx = j.speed * Math.cos(c.heading); c.vy = j.speed * Math.sin(c.heading); world.events.emit('JumpFlightStarted', { craftId: c.id, from: j.from, to: j.to }); }
      return;
    }
    const dx = j.to.x - c.x, dy = j.to.y - c.y, d = Math.hypot(dx, dy), s = j.speed * world.dt;
    if (s >= d - EPS) {
      c.x = j.to.x; c.y = j.to.y; c.speed = 0; c.vx = 0; c.vy = 0; c.jump = null; c.task = null;
      world.events.emit('JumpEnded', { craftId: c.id, x: c.x, y: c.y, cancelled: false });
    } else { c.x += dx / d * s; c.y += dy / d * s; }
  }
  /** A craft that is set to Damaged, Disabled or Destroyed in the middle of a jump stops where it is and the jump is over (called by setCondition). */
  function cancelJump(world, c) {
    if (!c.jump) return;
    c.jump = null; c.task = null;
    world.events.emit('JumpEnded', { craftId: c.id, x: c.x, y: c.y, cancelled: true });
  }

  Object.assign(sim, { redirectShots, beginJump, stepJump, cancelJump });
})(typeof globalThis !== 'undefined' ? globalThis : window);
