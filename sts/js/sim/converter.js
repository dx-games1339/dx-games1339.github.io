/* Energy Converter (spec 8.12): moves energy from its craft to another craft (the planners pick allies; an order
   can name any craft). Pure: no DOM, no random numbers. */
(function (root) {
  'use strict';
  const STS = root.STS = root.STS || {}, sim = STS.sim;
  const spec = v => STS.data.devices[v.type];
  const reset = (v, target) => Object.assign(v, { target, state: target ? 'aiming' : 'idle', aimRemaining: target ? spec(v).aimTime : 0, halted: null });

  /** The same target keeps its state (also a halted one); a new target starts a new aim. Returns { ok, reason? }. */
  function assignAllyTarget(world, craftId, idx, targetId) {
    const c = world.byId.get(craftId), v = c && c.converters[idx], t = world.byId.get(targetId), no = reason => ({ ok: false, reason });
    if (!v) return no('unknown converter');
    if (!t) return no('unknown target');
    if (t === c) return no('it cannot target itself');
    if (c.aboard) return no('it is aboard');
    if (t.aboard) return no('target is aboard');
    if (c.condition === 'destroyed' || t.condition === 'destroyed') return no('destroyed');
    if (sim.isOffline(world, c)) return no('offline');
    if (v.target !== targetId) reset(v, targetId);
    return { ok: true };
  }
  function clearConverterTarget(world, craftId, idx) {
    const c = world.byId.get(craftId), v = c && c.converters[idx];
    if (v) reset(v, null);
  }
  function halt(world, c, v, reason) {
    v.state = 'halted'; v.halted = reason;
    world.events.emit('ConverterHalted', { craftId: c.id, converterId: v.id, targetId: v.target, reason });
  }
  /** Per craft, every tick. A converter is mounted like a weapon, so it needs the weapon system (off when Damaged or worse). */
  function stepConverters(world, c) {
    if (!c.systems.weapons || c.condition === 'destroyed' || sim.isOffline(world, c)) return;
    for (const v of c.converters) {
      if (!v.target || v.state === 'halted' || !sim.weaponUsable(c, v)) continue;
      const t = world.byId.get(v.target), s = spec(v);
      if (t.condition === 'destroyed') { reset(v, null); continue; }
      if (t.energy >= t.energyMax) { halt(world, c, v, 'full'); continue; }
      const inRange = Math.hypot(t.x - c.x, t.y - c.y) <= s.range;
      if (v.state === 'beam' && !inRange) { halt(world, c, v, 'outOfRange'); continue; }
      if (v.aimRemaining > 0) v.aimRemaining = Math.max(0, Math.round((v.aimRemaining - world.dt) * 1e9) / 1e9);
      if (v.aimRemaining > 0 || !inRange) continue;
      const allowed = sim.actions ? sim.actions.transferAllowance(c, v) : Infinity;    // an ordered amount, or target (actions.js)
      if (allowed <= 0) continue;
      const amount = Math.max(0, Math.min(s.transferRate * world.dt, c.energy, t.energyMax - t.energy, allowed));
      if (v.state !== 'beam') { v.state = 'beam'; world.events.emit('ConverterBeamStarted', { craftId: c.id, converterId: v.id, targetId: t.id }); }
      c.energy -= amount; t.energy += amount;
      const given = world.delivered || (world.delivered = {});                // per team, for the headless report
      given[c.team] = (given[c.team] || 0) + amount;
      if (sim.actions) sim.actions.transferred(c, v, amount);
      if (c.mind && c.mind.mission) c.mind.mission.given += amount;           // Supply: Delivery tally (role-supply.js)
      if (t.energy >= t.energyMax - 1e-9) { t.energy = t.energyMax; halt(world, c, v, 'full'); }
    }
  }
  /** Every converter aimed at this craft and not halted ("being fed", whatever its aim or range). */
  function convertersTargeting(world, targetId) {
    const out = [];
    for (const giver of world.crafts) if (giver.condition !== 'destroyed')
      for (const converter of giver.converters) if (converter.target === targetId && converter.state !== 'halted') out.push({ giver, converter });
    return out;
  }
  Object.assign(sim, { assignAllyTarget, clearConverterTarget, stepConverters, convertersTargeting });
  sim.craftSteps.push(stepConverters);
})(typeof globalThis !== 'undefined' ? globalThis : window);
