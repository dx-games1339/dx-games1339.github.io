/* Energy (spec 8.11). Pure: no DOM, no randomness. Capacity and generation come from rules.energyStats
   (world.js puts them on the craft). Once every rules.energy.upkeepPeriod seconds a craft gains its generation and pays its upkeep; a craft that cannot
   pay goes offline for rules.energy.offlineSeconds. An offline craft does not move, pays nothing and keeps generating.

   POWER SWITCHING (spec 8.11). craft.partsOff holds the ids of switched-off parts (weapon id, '<craft id>-s<index>', converter id, hangar id). A switch
   takes the part's powerOnTime or powerOffTime (the longest of the parts named) and applies at its end; one runs at a time per craft (craft.power =
   { mode, ids, endTick }). Power presets (craft.presetRun): for rules.energy.presetSeconds the parts that will change are unusable, then each
   switches in its own time; the parts that do not change can still be switched by other orders. A switched-off part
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
  const presetPart = (c, id) => (c.presetRun ? c.presetRun.parts.find(p => p.id === id) : undefined);
  const isBusy = (c, id) => (!!c.power && c.power.ids.includes(id)) || !!presetPart(c, id);
  /** A shield held by a preset gives no shield although it is not off yet. */
  const isHeld = (c, id) => { const p = presetPart(c, id); return !!p && p.mode === 'off'; };
  const shieldDefs = (c, keep) => c.shieldIds.filter((_, i) => keep(shieldPartId(c, i))).map(id => STS.data.shields[id]);
  const activeShields = c => shieldDefs(c, id => !isOff(c, id) && !isHeld(c, id));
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

  /** The installed part (data.equipment) behind a part id. */
  function partDef(c, id) {
    const w = c.weapons.find(x => x.id === id);
    if (w) return STS.data.weapons[w.type];
    const s = c.shieldIds.findIndex((_, i) => shieldPartId(c, i) === id);
    if (s >= 0) return STS.data.shields[c.shieldIds[s]];
    const d = (c.converters || []).concat(c.hangars || []).find(x => x.id === id);
    return d && STS.data.devices[d.type];
  }
  const switchTicks = (world, c, id, mode) => Math.round(partDef(c, id)[mode === 'on' ? 'powerOnTime' : 'powerOffTime'] / world.dt);
  /** For each installed item, in the order of c.equipment, its part id or null (numbered as in world.js makeCraft). */
  function equipmentPartIds(c) {
    let weapon = 0, shield = 0, converter = 0, hangar = 0;
    return c.equipment.map(id => {
      const e = STS.data.equipment[id];
      if (!e) return null;
      return e.type === 'weapon' ? c.weapons[weapon++].id : e.type === 'shield' ? shieldPartId(c, shield++)
        : e.kind === 'converter' ? c.converters[converter++].id : e.kind === 'hangar' ? c.hangars[hangar++].id : null;
    });
  }
  /** The parts a preset would change: [{ id, mode }]. */
  function presetChanges(c, index) {
    const preset = c.powerPresets[index], ids = equipmentPartIds(c);
    if (!preset) return [];
    return ids.flatMap((id, i) => (id === null || preset[i] === null || preset[i] !== isOff(c, id) ? [] : [{ id, mode: preset[i] ? 'on' : 'off' }]));
  }
  /** What is happening to a part: null, or { mode, endTick, waiting } (waiting: held by a preset's countdown, not switching yet). */
  function switchOf(c, id) {
    if (c.power && c.power.ids.includes(id)) return { mode: c.power.mode, endTick: c.power.endTick, waiting: false };
    const p = presetPart(c, id);
    return p ? { mode: p.mode, endTick: p.endTick === null ? c.presetRun.endTick : p.endTick, waiting: p.endTick === null } : null;
  }

  /** A craft starts a battle in its first preset. When that one is empty, "everything on" is recorded as it (spec 8.11). */
  function startInPresetOne(c) {
    if (!c.powerPresets[0]) c.powerPresets[0] = STS.rules.blankPreset(c.equipment);
    const ids = equipmentPartIds(c);
    c.partsOff = ids.filter((id, i) => id !== null && c.powerPresets[0][i] === false);
    refreshShield(c);
  }

  /** Start the countdown of a preset. False when it changes nothing. */
  function startPreset(world, c, index, uid) {
    const parts = presetChanges(c, index).map(p => Object.assign(p, { endTick: null }));
    if (!parts.length) return false;
    c.presetRun = { uid, preset: index, endTick: world.tick + Math.round(ENERGY().presetSeconds / world.dt), parts };
    refreshShield(c);
    world.events.emit('PowerPresetStarted', { craftId: c.id, preset: index, ids: parts.map(p => p.id), endTick: c.presetRun.endTick });
    return true;
  }
  /** Drop a running preset. Parts that have switched stay switched; the rest are as they were. */
  function cancelPreset(c) {
    c.presetRun = null;
    refreshShield(c);
  }
  function stepPreset(world, c) {
    const run = c.presetRun;
    if (!run || world.tick < run.endTick) return;
    // the switch orders go out when the countdown is over; an offline craft gets them when it is back
    if (run.parts[0].endTick === null) {
      if (isOffline(world, c)) return;
      for (const p of run.parts) {
        p.endTick = world.tick + switchTicks(world, c, p.id, p.mode);
        world.events.emit('PowerSwitchStarted', { craftId: c.id, mode: p.mode, ids: [p.id], endTick: p.endTick });
      }
      return;
    }
    const done = run.parts.filter(p => world.tick >= p.endTick);
    if (!done.length) return;
    run.parts = run.parts.filter(p => !done.includes(p));
    if (!run.parts.length) c.presetRun = null;
    for (const mode of ['off', 'on']) {
      const ids = done.filter(p => p.mode === mode).map(p => p.id);
      if (!ids.length) continue;
      setOff(c, ids, mode);
      world.events.emit('PowerSwitched', { craftId: c.id, mode, ids });
    }
    refreshShield(c);
  }
  const setOff = (c, ids, mode) => {
    c.partsOff = mode === 'off' ? [...new Set(c.partsOff.concat(ids))] : c.partsOff.filter(id => !ids.includes(id));
  };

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
    if (list.some(id => presetPart(c, id))) return no('applying a power preset');   // the other parts stay free to switch
    if (list.some(id => isBusy(c, id))) return no('busy');
    c.power = { mode, ids: list, endTick: world.tick + Math.max(...list.map(id => switchTicks(world, c, id, mode))) };
    world.events.emit('PowerSwitchStarted', { craftId, mode, ids: list.slice(), endTick: c.power.endTick });
    return { ok: true };
  }

  /** Per craft, every tick: finish a switch whose time is over (also while offline: the time keeps running). */
  function stepCraftPower(world, c) {
    if (c.condition === 'destroyed') return;
    stepPreset(world, c);
    if (!c.power || world.tick < c.power.endTick) return;
    const { mode, ids } = c.power;
    setOff(c, ids, mode);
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
    for (const def of shieldDefs(c, id => !isOff(c, id))) use += def.energyUpkeep || 0;   // a held shield still draws its upkeep
    if (charging) for (const def of activeShields(c)) use += def.regenEnergy || 0;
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
    activeShields, shieldOn, weaponUsable, hasPoweredWeapon, powerParts, partsToSwitchOff, switchParts, stepCraftPower,
    equipmentPartIds, presetChanges, switchOf, startInPresetOne, startPreset, cancelPreset });
  sim.craftSteps.push(stepCraftEnergy, stepCraftPower);                                // order: energy, then switching
  sim.aboardSteps.push(stepCraftEnergy, stepCraftPower);
})(typeof globalThis !== 'undefined' ? globalThis : window);
