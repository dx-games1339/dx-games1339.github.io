/* What the combat screen shows about one craft, as plain data (docs/COMBAT-UI-PLAN.md). Pure: no DOM, no three.js, no random numbers.
   Only reads the world. Values are not rounded (the UI formats them), except the countdowns of vitals and components, which are whole simulated seconds.

   STS.sim.combatView.vitals(world, c) -> {
     energy: { value, max, fraction, generation, use, net, secondsToEmpty | null, offline, offlineSeconds }
             per second; use is the upkeep only (shots are paid one at a time and are not part of the rate)
     shield: null without a shield, else { value, max, fraction, state, regenIn | null }
             state: 'off' | 'offline' | 'full' | 'regenerating' | 'waiting' (regenIn seconds until it regenerates)
     hull:   { condition, integrity, consumedIn | null, explodesIn | null }   the two countdowns of a Reactor Bloom
     speed:  { value, max, note: null | 'offline' | 'enginesOff' | 'jump' | 'turning' } }

   STS.sim.combatView.shieldLook(world, c) -> { up, frac } | null: the shield sphere on the battlefield.
   STS.sim.combatView.components(world, c) -> {
     slots: { exterior: { size, used }, interior: { size, used } },
     parts: [{ equipId, type, zone, width, partId | null, state, switchSeconds | null, linked? }]   in equipment order
             a split item (the hangar) is two parts with linked: true and one partId: its exterior tile, then its interior tile
             state: 'on' | 'off' | 'switchingOn' | 'switchingOff' | 'lost' (the craft's condition has taken it away)
             partId: the weapon, converter, shield or hangar part id (energy.js); null for a part with no state of its own (reactors, batteries) }

   STS.sim.combatView.weaponRows(world, c) -> one row per weapon and converter, in G order (the decision panel's numbers):
     [{ id, group: 'G1' (weapons of one group share it), kind: 'weapon' | 'converter', type (equipment id), target | null, phase, fraction, seconds | null,
        distance | null, chance | null (percent; weapons only), reason | null }]
     phase: 'aiming'        fraction fills, seconds of aim left
            'charging'      fraction fills, seconds of charge left (weapons with a charge time)
            'cooling'       fraction drains, seconds of cooldown left (weapons)
            'transferring'  the converter is giving energy
            'ready'         aim finished, nothing holds the shot, not fired yet (seen for a moment, or when paused)
            'hold'          reason: 'range' | 'orderRange' | 'chance' | 'energy' | 'lowEnergy' | 'full' (converter: the target has no room)
            'idle'
            'lost' | 'offline' | 'jumping' | 'switching' | 'off'   the first that applies; 'offline' and 'switching' have seconds
     target is the order's target, else the device's own. seconds is not rounded, so that the UI can move bars between ticks.

   STS.sim.combatView.carriers(world, c) -> the ids of the craft around a carried one, the outermost (on the map) first
   STS.sim.combatView.aboardCount(world, c) -> the number of craft it carries, at any depth

   STS.sim.combatView.hangars(world, c) -> one card per hangar, in equipment order:
     [{ id, group: 'G<n>' (numbered after the weapon and converter groups), number (1, 2 ...), type (equipment id),
        mode: null | 'takeIn' | 'deploy', at: { x, y } | null, uid: action uid | null, manual, task: name | null,
        phase, fraction, seconds | null, reason | null,
        space: { used, size },
        list: [{ id, name (of its hull), hull, team, condition, size, points, fraction, reason: null | 'range' | 'room' }]   in the order served
        cargo: [{ id, name, hull, team, condition, harm | null, size, consumedIn | null, explodesIn | null, place: in list | null,
                  hangars: [{ id, number, type, space, cargo }] }] }]   in the order taken in, nested to any depth
     phase: 'working'   fraction fills, seconds of cycle left
            'hold'      reason: 'range' | 'room' (nothing listed can be moved; 'range' if any entry is out of range) | 'energy'
            'ready'     an order that has not run a tick yet
            'idle'      no order
            'lost' | 'aboard' | 'offline' | 'switching' | 'off'   the first that applies; 'offline' and 'switching' have seconds
     A craft that was destroyed with its carrier is in neither list nor cargo.

   STS.sim.combatView.tactical(world, c) -> { name, cost, role, visibility, energy }: the texts of the Tactical info ray

   STS.sim.combatView.orderGroups(world, c) -> devices with the same order type, target and limit, in order of their first G number:
     [{ key, type: action type | null (no order), target | null, limit: number | null, effectiveDistance | null,
        source: { manual, tasks: [task names] },
        members: [{ id, group, kind, uid: action uid | null, manual, task: name | null, progress: shots, hits or energy | null,
                    effectiveDistance | null, preferredRange | null, maxRange }] }]
     effectiveDistance is the farthest distance the device acts at: min(order distance, its maximum range). It differs between weapon
     types, so the group's value is null when its members differ, and also without an order and target.
     progress counts toward the limit of shootTimes, shootUntilHits and transferAmount, per device. */
(function (root) {
  'use strict';
  const STS = root.STS = root.STS || {};
  const sim = STS.sim = STS.sim || {};

  /** Whole seconds from now until `tick`, never below 0. */
  const secondsUntil = (world, tick) => Math.max(0, Math.ceil((tick - world.tick) * world.dt - 1e-9));
  const fraction = (value, max) => max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;

  function energyVitals(world, c) {
    const dead = c.condition === 'destroyed', offline = !dead && sim.isOffline(world, c);
    const generation = dead ? 0 : c.generation, use = dead ? 0 : sim.energyUse(world, c), net = generation - use;
    return { value: c.energy, max: c.energyMax, fraction: fraction(c.energy, c.energyMax), generation, use, net,
      secondsToEmpty: net < -1e-9 ? c.energy / -net : null, offline, offlineSeconds: offline ? secondsUntil(world, c.offlineUntil) : 0 };
  }

  function shieldVitals(world, c) {
    const s = c.shield;
    if (!s) return null;
    let state, regenIn = null;
    if (c.condition === 'destroyed' || !c.systems.shield || !sim.shieldOn(c)) state = 'off';
    else if (sim.isOffline(world, c)) state = 'offline';
    else if (s.integrity >= s.max) state = 'full';
    else {
      const wait = c.lastHitTick === null ? 0 : STS.data.rules.shield.regenDelay - (world.tick - c.lastHitTick) * world.dt;
      if (wait > 1e-9) { state = 'waiting'; regenIn = Math.ceil(wait - 1e-9); }
      else state = 'regenerating';
    }
    return { value: s.integrity, max: s.max, fraction: fraction(s.integrity, s.max), state, regenIn };
  }

  /** What the battlefield draws of a shield: { up, frac }, or null without one. up = the sphere is shown: only while the shield can take a hit. */
  function shieldLook(world, c) {
    const v = shieldVitals(world, c);
    return v && { up: v.state !== 'off' && v.state !== 'offline' && v.value > 0, frac: v.fraction || 0 };
  }

  function hullVitals(world, c) {
    const b = c.bloom;                                                              // a removed or debug-exploded craft has none
    return { condition: c.condition, harm: c.condition === 'bloom' ? c.harm : null, integrity: c.integrity,
      consumedIn: b && !b.consumed ? secondsUntil(world, b.consumeTick) : null,
      explodesIn: b && !b.exploded ? secondsUntil(world, b.explodesTick) : null };
  }

  function speedVitals(world, c) {
    let note = null;
    if (c.condition !== 'destroyed') {
      if (sim.isOffline(world, c)) note = 'offline';
      else if (!c.systems.engines) note = 'enginesOff';
      else if (c.jump) note = 'jump';
      else if (c.dest) {                                                            // the same test as moveCraft: more than one tick of turning left
        const bearing = Math.atan2(c.dest.y - c.y, c.dest.x - c.x), off = Math.atan2(Math.sin(bearing - c.heading), Math.cos(bearing - c.heading));
        if (Math.abs(off) > STS.rules.turnRate(c.hullDef) * world.dt) note = 'turning';
      }
    }
    return { value: c.speed, max: c.jump ? c.jump.speed : c.maxSpeed, note };
  }

  const vitals = (world, c) => ({ energy: energyVitals(world, c), shield: shieldVitals(world, c), hull: hullVitals(world, c), speed: speedVitals(world, c) });

  /** Has the craft's condition taken this kind of part away? Weapons and converters follow the weapon system; reactors and batteries only go with the craft. */
  const lost = (c, type) => c.condition === 'destroyed' || (type === 'shield' ? !c.systems.shield : type !== 'module' && !c.systems.weapons);

  function components(world, c) {
    const equipment = c.equipment.map(id => STS.data.equipment[id]), place = STS.rules.placeSlots(c.hullDef, c.equipment, c.placement);
    let weapon = 0, shield = 0, converter = 0, hangar = 0;                                       // numbered as in world.js makeCraft
    const parts = equipment.flatMap((e, i) => {
      if (!e) return null;
      const partId = e.type === 'weapon' ? c.weapons[weapon++].id : e.type === 'shield' ? c.id + '-s' + shield++ : e.kind === 'converter' ? c.converters[converter++].id
        : e.kind === 'hangar' ? c.hangars[hangar++].id : null;
      const switching = !!c.power && c.power.ids.includes(partId);
      const state = lost(c, e.type) ? 'lost' : switching ? (c.power.mode === 'on' ? 'switchingOn' : 'switchingOff') : c.partsOff.includes(partId) ? 'off' : 'on';
      const tile = { equipId: e.id, type: e.type, zone: place.zones[i], socket: place.socks[i], width: e.slots, partId, state,
        switchSeconds: state === 'switchingOn' || state === 'switchingOff' ? secondsUntil(world, c.power.endTick) : null };
      if (tile.zone !== 'split') return tile;
      return ['exterior', 'interior'].map(zone => Object.assign({}, tile, { zone, width: e.split[zone], linked: true }));
    }).filter(Boolean);
    const zone = z => ({ size: place.cap[z], used: place.used[z] });
    return { slots: { exterior: zone('exterior'), interior: zone('interior') }, parts };
  }

  /** The action on a weapon or converter, or null. */
  const actionFor = (c, g) => c.actions.find(a => a.slot === g.kind + ':' + g.device.id) || null;
  const defOf = g => g.kind === 'weapon' ? STS.rules.weaponDef(g.device) : STS.data.devices[g.device.type];
  /** One entry per weapon and converter with the id and kind of its group, in G order. */
  const devicesOf = c => STS.mind.groupsOf(c).flatMap(g => g.devices.map(device => ({ id: g.id, kind: g.kind, device })));

  /** Why the device can do nothing at all just now, as [phase, seconds], or null. */
  function unusable(world, c, id) {
    if (lost(c, 'weapon')) return ['lost', null];
    if (sim.isOffline(world, c)) return ['offline', (c.offlineUntil - world.tick) * world.dt];
    if (c.jump) return ['jumping', null];
    if (c.power && c.power.ids.includes(id)) return ['switching', Math.max(0, c.power.endTick - world.tick) * world.dt];
    return c.partsOff.includes(id) ? ['off', null] : null;
  }

  const activity = (phase, fraction = 0, seconds = null, reason = null) => ({ phase, fraction, seconds, reason });

  function weaponActivity(c, w, def, odds) {
    if (w.state === 'aiming') return activity('aiming', 1 - fraction(w.aimRemaining, w.aimTotal), w.aimRemaining);
    if (w.state === 'charging') return activity('charging', 1 - fraction(w.chargeRemaining, def.chargeTime), w.chargeRemaining);
    if (w.state === 'cooldown') return Object.assign(activity('cooling', fraction(w.cooldown, def.cooldown), w.cooldown),
      w.aimRemaining > 0 ? { aim: { fraction: 1 - fraction(w.aimRemaining, w.aimTotal), seconds: w.aimRemaining } } : {});   // aiming beside the cooldown
    if (w.state !== 'ready' || !odds) return activity('idle');
    const reason = sim.holdReason(c, w, def, odds);
    return activity(reason ? 'hold' : 'ready', 1, null, reason);
  }

  function converterActivity(c, v, def, dist) {
    if (v.state === 'halted') return activity('hold', 1, null, v.halted === 'full' ? 'full' : 'range');
    if (v.state === 'idle' || dist === null) return activity('idle');
    if (v.aimRemaining > 0) return activity('aiming', 1 - fraction(v.aimRemaining, def.aimTime), v.aimRemaining);
    const reason = dist > def.range ? 'range' : c.energy <= 0 ? 'energy' : null;
    if (reason) return activity('hold', 1, null, reason);
    return v.state === 'beam' ? activity('transferring', 1) : activity('ready', 1);
  }

  function weaponRows(world, c) {
    return devicesOf(c).map(g => {
      const device = g.device, def = defOf(g), action = actionFor(c, g);
      const target = action ? action.params.targetId : device.target;
      const found = target === null ? null : world.byId.get(target), t = found && found.condition !== 'destroyed' ? found : null;
      const odds = t && g.kind === 'weapon' ? sim.shotOdds(world, c, device, t) : null;
      const distance = t ? Math.hypot(t.x - c.x, t.y - c.y) : null;
      const stopped = unusable(world, c, device.id);
      let now;
      if (!stopped) now = g.kind === 'weapon' ? weaponActivity(c, device, def, odds) : converterActivity(c, device, def, distance);
      else now = activity(stopped[0], 0, stopped[1]);
      return Object.assign({ id: device.id, group: g.id, kind: g.kind, type: device.type, target, distance, chance: odds ? odds.chance : null }, now);
    });
  }

  /** The number an order is limited by: its second param (actions.js), or null. */
  const limitOf = p => { const k = ['distance', 'hitChance', 'times', 'hits', 'amount'].find(name => name in p); return k ? p[k] : null; };
  const PROGRESS = { shootTimes: 'shots', shootUntilHits: 'hits', transferAmount: 'given' };

  function taskName(c, uid) {
    const inst = c.mind && Object.values(c.mind.tasks).flat().find(x => x.uid === uid);
    if (!inst) return null;
    const def = STS.mind.data().tasks[inst.taskId];
    return def && def.name || inst.taskId;
  }

  function orderGroups(world, c) {
    const groups = new Map();
    for (const g of devicesOf(c)) {
      const device = g.device, def = defOf(g), a = actionFor(c, g);
      const type = a ? a.type : null, target = a ? a.params.targetId : device.target, limit = a ? limitOf(a.params) : null;
      const maxRange = g.kind === 'weapon' ? def.maxRange : def.range;
      const effectiveDistance = target === null ? null : type === 'shootAtDistance' ? Math.min(limit, maxRange) : maxRange;
      const member = { id: device.id, group: g.id, kind: g.kind, uid: a ? a.uid : null, manual: !!a && a.owner === null,
        task: a && a.owner !== null ? taskName(c, a.owner) : null, progress: PROGRESS[type] ? a.progress[PROGRESS[type]] : null,
        effectiveDistance, preferredRange: def.preferredRange || null, maxRange };
      const key = [type || 'none', target || '', limit === null ? '' : limit].join('|');
      let group = groups.get(key);
      if (!group) groups.set(key, group = { key, type, target, limit, effectiveDistance, source: { manual: false, tasks: [] }, members: [] });
      else if (group.effectiveDistance !== effectiveDistance) group.effectiveDistance = null;
      group.members.push(member);
      group.source.manual = group.source.manual || member.manual;
      if (member.task && !group.source.tasks.includes(member.task)) group.source.tasks.push(member.task);
    }
    return [...groups.values()];
  }

  // ---------- hangars ----------
  const sizeOf = t => t.hullDef.integrity;                       // as in hangar.js
  const craftFacts = t => ({ id: t.id, name: t.hullDef.name, hull: t.hull, team: t.team, condition: t.condition, size: sizeOf(t) });
  const spaceOf = (h, cargo) => ({ used: cargo.reduce((sum, x) => sum + x.size, 0), size: STS.data.devices[h.type].space });

  /** What one hangar holds, and what those craft hold. `removed`: destroyed with its carrier, nothing of it is left. */
  function cargoOf(world, h) {
    return h.stored.map(id => world.byId.get(id)).filter(t => !t.removed).map(t => {
      const hull = hullVitals(world, t), place = h.mode === 'deploy' ? h.targets.indexOf(t.id) : -1;
      return Object.assign(craftFacts(t), { harm: hull.harm, consumedIn: hull.consumedIn, explodesIn: hull.explodesIn, place: place < 0 ? null : place,
        hangars: t.hangars.map((inner, i) => {
          const cargo = cargoOf(world, inner);
          return { id: inner.id, number: i + 1, type: inner.type, space: spaceOf(inner, cargo), cargo };
        }) });
    });
  }

  /** The list of a running order, without the entries the next tick drops. */
  function listOf(world, c, h) {
    if (!h.mode) return [];
    return h.targets.map(id => ({ id, reason: sim.hangarBlocked(world, c, h, id) })).filter(x => x.reason !== 'gone').map(x => {
      const t = world.byId.get(x.id), points = h.points[x.id] || 0;
      return Object.assign(craftFacts(t), { points, fraction: fraction(points, sizeOf(t)), reason: x.reason });
    });
  }

  function hangarActivity(world, c, h, list) {
    if (lost(c, 'device')) return activity('lost');
    if (c.aboard) return activity('aboard');
    const stopped = unusable(world, c, h.id);
    if (stopped && stopped[0] !== 'jumping') return activity(stopped[0], 0, stopped[1]);    // a jump does not stop a hangar
    if (!h.mode) return activity('idle');
    const cycle = STS.data.devices[h.type].cycle;
    if (h.state === 'working') return activity('working', 1 - fraction(h.cycleLeft, cycle), h.cycleLeft);
    if (h.state === 'noEnergy') return activity('hold', 0, null, 'energy');
    if (h.state === 'waiting') return activity('hold', 0, null, list.some(x => x.reason === 'range') ? 'range' : 'room');
    return activity('ready');
  }

  /** The ids of the craft that carry this one, the one on the map first; [] for a craft that is not aboard. */
  function carriers(world, c) {
    const ids = [];
    for (let o = c; o.aboard; o = world.byId.get(o.aboard.carrierId)) ids.unshift(o.aboard.carrierId);
    return ids;
  }

  /** How many craft this one carries, at any depth; what was destroyed with its carrier does not count. */
  const aboardCount = (world, c) => c.hangars.reduce((sum, h) => sum + h.stored.map(id => world.byId.get(id))
    .filter(t => !t.removed).reduce((n, t) => n + 1 + aboardCount(world, t), 0), 0);

  function hangars(world, c) {
    const groups = STS.mind.groupsOf(c), last = groups.length ? Number(groups[groups.length - 1].id.slice(1)) : 0;
    return c.hangars.map((h, i) => {
      const a = c.actions.find(x => x.slot === 'hangar:' + h.id), list = listOf(world, c, h), cargo = cargoOf(world, h);
      return Object.assign({ id: h.id, group: 'G' + (last + i + 1), number: i + 1, type: h.type, mode: h.mode, at: h.at && Object.assign({}, h.at),
        uid: a ? a.uid : null, manual: !!a && a.owner === null, task: a && a.owner !== null ? taskName(c, a.owner) : null,
        space: spaceOf(h, cargo), list, cargo }, hangarActivity(world, c, h, list));
    });
  }

  /** What the Tactical info ray of a craft says. cost = hull and installed components; role = its name, the current one. */
  function tactical(world, c) {
    const cost = c.equipment.reduce((sum, id) => sum + STS.data.equipment[id].cost, c.hullDef.cost);
    return {
      name: c.hullDef.name, cost, role: STS.fleet.roleName((c.mind && c.mind.role) || (c.config && c.config.role) || 'idle'),
      visibility: Math.round(sim.visibilityOf(world, c)), energy: Math.round(c.energy)
    };
  }

  sim.combatView = { vitals, shieldLook, components, weaponRows, orderGroups, carriers, aboardCount, hangars, tactical };
})(typeof globalThis !== 'undefined' ? globalThis : window);
