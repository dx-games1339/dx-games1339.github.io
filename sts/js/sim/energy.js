/* Energy (spec 8.11). Pure: no DOM, no randomness. Capacity and generation come from rules.energyStats
   (world.js puts them on the craft). Once every rules.energy.upkeepPeriod seconds a craft gains its generation and pays its upkeep; a craft that cannot
   pay goes offline for rules.energy.offlineSeconds. An offline craft does not move, pays nothing and keeps generating.

   POWER SWITCHING (spec 8.11). craft.partsOff holds the ids of switched-off parts (weapon id, '<craft id>-s<index>', converter id, hangar id). A switch
   takes rules.energy.powerSwitchSeconds and applies at its end; one runs at a time per craft (craft.power = { mode, ids, endTick }). A switched-off part
   pays no upkeep; a switched-off weapon does not aim or fire; a switched-off shield is taken out of the
   shield pool: the capacity drops, charge above the new capacity is lost, and it must be recharged after switching on again (D7, spec 8.11). */
(function (root) {
  'use strict';
  const STS = root.STS = root.STS || {}, sim = STS.sim = STS.sim || {};
  const ENERGY = () => STS.data.rules.energy;

  const isOffline = (world, c) => world.tick < c.offlineUntil;
  const energyFraction = c => c.energyMax > 0 ? c.energy / c.energyMax : 0;

  const shieldPartId = (c, i) => c.id + '-s' + i;
  const isOff = (c, id) => c.partsOff.includes(id);
  const isBusy = (c, id) => !!c.power && c.power.ids.includes(id);
  const activeShields = c => c.shieldIds.filter((_, i) => !isOff(c, shieldPartId(c, i))).map(id => STS.data.shields[id]);
  const shieldOn = c => activeShields(c).length > 0;
  /** After a switch: the pool holds only what is switched on. Charge above the new capacity is lost; new capacity starts empty. */
  function refreshShield(c) {
    if (!c.shield) return;
    const defs = activeShields(c), pool = STS.rules.stackShields(defs);
    c.shield = Object.assign({}, c.shield, { max: pool.max, integrity: Math.min(c.shield.integrity, pool.max) });
  }
  /** QUIRK 9.6: a part being switched (on or off) is held by the switch itself; the "override" task flag is ignored. */
  const weaponUsable = (c, w) => !isOff(c, w.id) && !isBusy(c, w.id);
  const hasPoweredWeapon = weaponUsable;

  /** Every part of a craft that can be switched: [{ id, kind: 'weapon'|'shield'|'converter'|'hangar', upkeep, converter, off, busy }]. */
  function powerParts(c) {
    const part = (id, kind, upkeep) => ({ id, kind, upkeep: upkeep || 0, converter: kind === 'converter', off: isOff(c, id), busy: isBusy(c, id) });
    return c.weapons.map(w => part(w.id, 'weapon', STS.rules.weaponDef(w).energyUpkeep))
      .concat(c.shieldIds.map((id, i) => part(shieldPartId(c, i), 'shield', STS.data.shields[id].energyUpkeep)))
      .concat((c.converters || []).map(v => Object.assign(part(v.id, 'converter', 0), { transferRate: STS.data.devices[v.type].transferRate })))
      .concat((c.hangars || []).map(h => part(h.id, 'hangar', 0)));
  }
  /** Ids of the switched-on, free parts whose upkeep would be saved. */
  const partsToSwitchOff = (world, c) => powerParts(c).filter(p => !p.off && !p.busy && p.upkeep > 0).map(p => p.id);

  /** Start switching parts 'on' or 'off'. Refused for an unknown id, an offline or destroyed craft, or a part the running switch already holds.
      A call for other parts replaces the running switch, which then changes nothing. Returns { ok, reason? }. */
  function switchParts(world, craftId, ids, mode) {
    const c = world.byId.get(craftId), no = reason => ({ ok: false, reason });
    if (!c) return no('unknown craft');
    if (mode !== 'on' && mode !== 'off') return no('unknown mode');
    if (c.condition === 'destroyed') return no('destroyed');
    if (isOffline(world, c)) return no('offline');
    const known = new Set(powerParts(c).map(p => p.id)), list = [...new Set(ids || [])];
    if (!list.length || !list.every(id => known.has(id))) return no('unknown part');
    if (list.some(id => isBusy(c, id))) return no('busy');
    c.power = { mode, ids: list, endTick: world.tick + Math.round(ENERGY().powerSwitchSeconds / world.dt) };
    world.events.emit('PowerSwitchStarted', { craftId, mode, ids: list.slice(), endTick: c.power.endTick });
    return { ok: true };
  }

  /** Per craft, every tick: finish a switch whose time is over (also while offline: the time keeps running). */
  function stepCraftPower(world, c) {
    if (!c.power || world.tick < c.power.endTick || c.condition === 'destroyed') return;
    const { mode, ids } = c.power;
    c.partsOff = mode === 'off' ? [...new Set(c.partsOff.concat(ids))] : c.partsOff.filter(id => !ids.includes(id));
    c.power = null;
    refreshShield(c);
    world.events.emit('PowerSwitched', { craftId: c.id, mode, ids });
  }

  /** Upkeep per second as the craft is now (spec 8.11). Test-fixture hulls and parts without energy fields count 0. */
  function energyUse(world, c) {
    if (isOffline(world, c)) return 0;
    let use = c.dest ? c.hullDef.moveUpkeep || 0 : 0;
    for (const w of c.weapons) if (!isOff(c, w.id)) use += STS.rules.weaponDef(w).energyUpkeep || 0;
    for (const id of c.equipment || []) { const e = STS.data.equipment[id]; if (e && e.gives) use += e.energyUpkeep || 0; }
    const charging = sim.shieldRegenerating(world, c);
    for (const def of activeShields(c)) use += (def.energyUpkeep || 0) + (charging ? def.regenEnergy || 0 : 0);
    return use;
  }

  function goOffline(world, c) {
    c.offlineUntil = world.tick + Math.round(ENERGY().offlineSeconds / world.dt);
    c.wasOffline = true;
    for (const w of c.weapons) sim.cancelCharge(world, c, w, 'offline');
    for (const w of c.weapons) if (w.state === 'aiming' || w.state === 'ready') { w.state = 'idle'; }   // the aim is lost, the target kept
    for (const w of c.weapons) { w.aimed = false; w.aimRemaining = 0; }                                // a weapon in cooldown loses it too
    world.events.emit('CraftOffline', { craftId: c.id, until: c.offlineUntil });
  }

  /** Per craft, every tick, before it moves. A destroyed craft has no energy to run. */
  function stepCraftEnergy(world, c) {
    if (c.condition === 'destroyed') return;
    if (c.wasOffline && !isOffline(world, c)) { c.wasOffline = false; world.events.emit('CraftOnline', { craftId: c.id }); }
    const period = ENERGY().upkeepPeriod;
    if (world.tick % Math.round(period / world.dt)) return;
    let next = c.energy + (c.generation - energyUse(world, c)) * period;
    if (next < 0) { goOffline(world, c); next = c.energy + c.generation * period; }   // the unpaid upkeep is skipped
    c.energy = Math.min(c.energyMax, next);
  }

  Object.assign(sim, { isOffline, energyFraction, energyUse, stepCraftEnergy,
    activeShields, shieldOn, weaponUsable, hasPoweredWeapon, powerParts, partsToSwitchOff, switchParts, stepCraftPower });
  sim.craftSteps.push(stepCraftEnergy, stepCraftPower);                                // order: energy, then switching
  sim.aboardSteps.push(stepCraftEnergy, stepCraftPower);
})(typeof globalThis !== 'undefined' ? globalThis : window);
