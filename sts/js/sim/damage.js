/* Shields, hit location, outcomes, Reactor Bloom and danger zones (spec 8.9, 8.10, the hit location addendum 8.10.8 and 8.10.9). Pure: no DOM, no three.js,
   no Math.random, no Date. Adds functions to STS.sim; world.js calls stepShields and stepBloom from step(), weapons.js calls resolveArrival for every
   arriving projectile.

   When the rolls are made: the hit/miss roll and the miss offset are made when the shot is fired. Everything below is rolled when the
   projectile ARRIVES, so a shot meets the shield and the condition of that moment. What must not change after firing is stored on the projectile at
   fire time: impact, preferred range and the shooter-to-target distance (p.impact, p.prefRange, p.dist).

   The hit pipeline (only for a rolled hit on a craft that is not destroyed; a miss does nothing). Draws, in this order, and only when needed:
     1. shield stage   shield roll   only if the shield system is on and the shield still has integrity. deflected ends the pipeline;
                                     penetrated, bypass (depleted shield) and "no shield / shield offline" go on.
     2. hit location   location roll always (also on a craft in bloom: the view needs to know where it landed): hull or reactor
     3. outcome        outcome roll  only for a HULL hit on an intact, damaged or disabled craft (rules.resolveHullHit: damaged | disabled | destroyed).
                                     A REACTOR hit is always Reactor Bloom (100%, no roll). A craft already in bloom gets no outcome (visual only).
   Overpenetration (8.10.10): every such hit also says whether the shot passes through the craft (rules.overpenetrates). No roll; the outcome is unaffected.
   One ComponentHit event per arriving hit that gets past the shield; setCondition then emits ConditionChanged.

   Systems (world.js setCondition): Damaged keeps its shield; Disabled switches off engines, weapons AND shield; Reactor Bloom changes nothing (the craft
   keeps moving, firing and deflecting) and only starts the 40 s countdown. 25 s after the hit the reactor consumes the craft: it is destroyed (eliminated: it stops, does
   not fire, is no valid target, no ordinary explosion) and what is left is a ball of light that explodes 40 s after the hit (the Reactor Bloom explosion). An offline shield takes no hits, draws no
   roll, emits no ShieldHit and is frozen exactly as it was (no regeneration, nothing repairs it).
   Hull integrity is static: nothing here changes craft.integrity. */
(function (root) {
  'use strict';
  const STS = root.STS = root.STS || {};
  const sim = STS.sim = STS.sim || {};
  const DZ = () => STS.data.rules.dangerZones;
  const OUTCOME_TO_CONDITION = Object.freeze({ damaged: 'damaged', disabled: 'disabled', reactor_bloom: 'bloom', destroyed: 'destroyed' });
  const round9 = x => Math.round(x * 1e9) / 1e9;     // removes the float noise of tick x dt products

  // ---------- shield regeneration (8.9.9) ----------
  /** Once per tick, before arrivals: every shield that is not full regenerates by the part of this tick that lies past the 30 s without a hit.
      The state used is the one at the START of the tick, so a hit that lands in this tick never counts as "already regenerating".
      Only while the shield system is on: a Disabled shield is frozen, and destroyed craft do not regenerate. The deflection counter is never touched. */
  const sinceHit = (world, c) => c.lastHitTick === null ? Infinity : round9((world.tick - 1 - c.lastHitTick) * world.dt);
  /** Does this craft's shield gain integrity in this tick? (Also decides the recharge energy it pays, energy.js.) */
  function shieldRegenerating(world, c) {
    const s = c.shield;
    return !!s && c.systems.shield && !sim.isOffline(world, c) && sim.shieldOn(c) && s.integrity < s.max && c.condition !== 'destroyed' && round9(sinceHit(world, c) + world.dt) > STS.data.rules.shield.regenDelay;
  }
  function stepShields(world) {
    for (const list of [world.crafts, world.aboard]) for (const c of list) if (shieldRegenerating(world, c)) c.shield = STS.rules.stepShieldRegen(c.shield, sinceHit(world, c), world.dt, STS.rules.stackShields(sim.activeShields(c)).regen);
  }

  // ---------- arrivals (8.9, 8.10) ----------
  /** Apply one arriving projectile to its target. Called by stepProjectiles right after ProjectileArrived, in the order of arrival. */
  function resolveArrival(world, p) {
    const t = world.byId.get(p.targetId);
    if (!p.hit || t.condition === 'destroyed' || t.jump) return;   // a shot that arrives at a jumping craft is a huge miss (9.2); redirected shots already have hit = false
    t.lastHitTick = world.tick;                                   // any hit that reaches the craft interrupts regeneration, deflected or not
    // 1. shield stage (8.9). An offline shield (Disabled craft) is not involved at all.
    if (t.shield && t.systems.shield && !sim.isOffline(world, t) && sim.shieldOn(t)) {   // offline (keeps its charge) or all switched off: no shield (D7)
      const before = t.shield.integrity;
      const roll = before > 0 ? 100 * world.random() : 0;         // a depleted shield is bypassed: no roll is drawn
      const r = STS.rules.resolveShieldHit(t.shield, { impact: p.impact, roll });
      t.shield = r.shield;
      world.events.emit('ShieldHit', {
        projectileId: p.id, shooterId: p.shooterId, targetId: t.id, weaponType: p.weaponType,
        result: r.result, chance: r.chance, loss: before - r.shield.integrity, integrity: r.shield.integrity, max: r.shield.max,
        depleted: r.shield.integrity <= 0
      });
      if (r.result === 'deflected') { sim.recordHit(world, p, t, 'deflected'); noteHit(world, p, t); return; }
    }
    // 2. hit location (8.10.8): always rolled, the weapon may enlarge the interval of a part (componentAim)
    const loc = STS.rules.resolveHitLocation(t.composition, STS.data.weapons[p.weaponType].componentAim, world.random());
    // 3. outcome: a reactor hit is a bloom without a roll (nothing for a craft already in bloom); a hull hit rolls the table, in bloom or not.
    let outcome = null, chances = null;
    const blooming = t.condition === 'bloom', kind = STS.rules.componentOutcome(loc.component);
    if (kind.kind === 'always') outcome = blooming ? null : kind.outcome;
    else {
      const res = STS.rules.resolveHullHit(p.impact, t.integrity, world.random()); outcome = res.outcome; chances = res.chances;
    }
    world.events.emit('ComponentHit', {
      projectileId: p.id, targetId: t.id, shooterId: p.shooterId, weaponId: p.weaponId, component: loc.component,
      roll: loc.roll, total: loc.total, chance: loc.chance, outcome, chances, targetCondition: t.condition,
      penetrates: STS.rules.overpenetrates(p.impact, t.integrity)
    });
    if (blooming && (outcome === 'damaged' || outcome === 'disabled')) sim.harmInBloom(world, t.id, outcome);
    else if (outcome) sim.setCondition(world, t.id, OUTCOME_TO_CONDITION[outcome]);   // refuses a repeat (Damaged on Damaged); emits ConditionChanged when it changes
    if (outcome === 'destroyed') explode(world, t, 'explosion');                  // 8.10.9
    sim.recordHit(world, p, t, outcome || 'no damage');
    noteHit(world, p, t);
  }
  /** The shooter's own count of its hits (mind/markers.js); not there when the simulation runs without the decision engine. */
  const noteHit = (world, p, target) => { if (STS.mind && STS.mind.noteHit) STS.mind.noteHit(world, p.shooterId, target); };

  // ---------- explosions and their danger zones (8.10.9) ----------
  /** Is an object of radius objRadius at (x, y) inside the zone of radius zoneRadius around centre? Touching counts. */
  const insideZone = (centre, zoneRadius, x, y, objRadius) => Math.hypot(x - centre.x, y - centre.y) - objRadius <= zoneRadius + 1e-9;

  /** The debuffs of a large zone. Marks of different explosions stack multiplicatively, like visibility stacks (8.8.3). Visibility x1.5 for
      15 s (no decay), aiming time x1.25 for 10 s. Aims already running are stretched once, at the explosion, by x1.25 on their remaining
      time; aims started inside the window are rolled with x1.25 (aimMultiplier in weapons.js). */
  const live = (marks, key, tick) => marks.filter(m => tick < m[key]);          // durations are whole ticks, so they end on an exact tick
  /** Visibility multipliers from active explosion marks: one entry of 1 + visibilityIncrease per live mark. */
  const blastVisibility = (world, craft) => live(craft.blast, 'visUntil', world.tick).map(() => 1 + DZ().visibilityIncrease);
  /** Aiming time multiplier from active explosion marks. */
  const blastAim = (world, craft) => live(craft.blast, 'aimUntil', world.tick).reduce(k => k * (1 + DZ().aimIncrease), 1);

  /** Apply both danger zones of a craft that has just been destroyed. kind: 'explosion' (a hull hit) or 'bloom' (end of the countdown).
      Once, at this moment, on craft of every faction. No roll is drawn; shields neither protect nor wear.
        small zone  explosion: the craft becomes Damaged, also one in bloom (a craft that is already worse does not change)
                    bloom:     the craft is removed: destroyed, without an explosion of its own, so nothing chains
        large zone  every craft still not destroyed gets the debuffs (the small zone lies inside it)
      Asteroids are not simulated objects: the view removes the rocks inside the small zone of a bloom, using insideZone and this event. */
  function explode(world, c, kind) {
    const dz = DZ(), { small: smallRadius, large: largeRadius } = c.hullDef.dangerZone, damaged = [], removed = [], affected = [];
    const others = world.crafts.filter(o => o !== c && o.condition !== 'destroyed');
    for (const o of others) {
      if (!insideZone(c, smallRadius, o.x, o.y, o.radius)) continue;
      if (kind === 'bloom') {
        o.removed = true;                                          // a countdown it was in ends without an explosion (setCondition)
        sim.setCondition(world, o.id, 'destroyed'); removed.push(o.id);
      } else if (o.condition === 'bloom' ? sim.harmInBloom(world, o.id, 'damaged') : sim.setCondition(world, o.id, 'damaged')) damaged.push(o.id);
    }
    for (const o of others) {
      if (o.condition === 'destroyed' || !insideZone(c, largeRadius, o.x, o.y, o.radius)) continue;
      o.blast.push({ at: world.time, visUntil: world.tick + Math.round(dz.visibilityDuration / world.dt), aimUntil: world.tick + Math.round(dz.aimDuration / world.dt) });
      for (const w of o.weapons) if (w.aimRemaining > 0) {                     // also an aim running beside a cooldown
        const extra = w.aimRemaining * dz.aimIncrease;
        w.aimRemaining += extra; w.aimTotal += extra;                             // the whole aim is longer by the same amount
      }
      affected.push(o.id);
    }
    world.events.emit('CraftExploded', Object.assign({ craftId: c.id, kind, x: c.x, y: c.y, smallRadius, largeRadius, damaged, removed, affected }, world.shotId ? { shot: world.shotId } : null));
  }

  // ---------- Reactor Bloom countdown (8.10.5) ----------
  /** Once per tick, after arrivals and before weapons: end the countdowns that are due (battle order) and drop expired marks.
      A craft is eliminated on exactly the tick startedTick + active / dt (25 s after the hit; it does not fire in that tick) and its ball explodes on
      exactly the tick startedTick + fuse / dt (40 s after the hit). A craft removed by another bloom's small zone BEFORE it is consumed has no countdown any more (o.bloom = null),
      so it never explodes; once consumed, its ball explodes whatever happens around it. */
  function stepBloom(world) {
    // craft on the map first, so that of a carrier and its cargo due on the same tick the carrier wins
    for (const c of world.crafts.concat(world.aboard || [])) {
      const b = c.bloom;
      if (b && c.condition === 'bloom' && !b.consumed && world.tick >= b.consumeTick) {
        b.consumed = true;                                       // the reactor consumes the craft: it is eliminated NOW (stops, no fire, no valid target), without an explosion of its own
        const carried = !!c.aboard;
        sim.setCondition(world, c.id, 'destroyed', { cause: 'consumed' });   // emits ConditionChanged bloom -> destroyed; the ball of light stays where the craft was
        if (carried) sim.consumeCarrier(world, c);               // hangar.js: the ball is then where the carrier was
      }
      if (b && b.consumed && !b.exploded && world.tick >= b.explodesTick) {
        b.exploded = true;                                       // the ball explodes (danger zones, once); the craft is long gone, so it is not removed or counted again
        explode(world, c, 'bloom');
      }
      if (c.blast.length) { const kept = c.blast.filter(m => world.tick < m.visUntil || world.tick < m.aimUntil); if (kept.length !== c.blast.length) c.blast = kept; }
    }
  }

  // ---------- debug commands (the own-ship menu) ----------
  /** 'explode': destroyed as by a hull hit, danger zones included. 'bloom': the Reactor Bloom countdown starts as by a reactor hit. No roll is drawn. */
  function debugHull(world, c, type) {
    if (type === 'bloom') return sim.setCondition(world, c.id, 'bloom', { cause: 'debug' });
    if (!sim.setCondition(world, c.id, 'destroyed')) return false;
    explode(world, c, 'explosion');
    return true;
  }

  Object.assign(sim, { debugHull, stepShields, shieldRegenerating, resolveArrival, stepBloom, blastVisibility, blastAim, insideZone });
})(typeof globalThis !== 'undefined' ? globalThis : window);
