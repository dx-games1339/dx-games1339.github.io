/* Decision engine: per-craft mind state, ship settings and the snapshot every factor reads.
   Plain arrays and objects only (sim.snapshot serialises craft). Pure: draws no random numbers. */
(function (root) {
  'use strict';
  const STS = root.STS = root.STS || {}, mind = STS.mind, sim = STS.sim;
  const SETTINGS = ['preferredRange', 'overguarding', 'highValueThreshold'];
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

  /** D4: weapons that share a `group` number (set in the scenario) form one group; a weapon without one is a group of its own.
      Every converter is its own group, numbered after the weapon groups. In G order.
      devices: every weapon of the group, or its converter; weapon: the first weapon. */
  function groupsOf(craft) {
    const byNumber = new Map();
    craft.weapons.forEach((w, index) => {
      const n = w.group || index + 1, group = byNumber.get(n);
      if (group) group.devices.push(w);
      else byNumber.set(n, { id: 'G' + n, kind: 'weapon', weapon: w, index, devices: [w] });
    });
    const numbers = [...byNumber.keys()].sort((a, b) => a - b), last = numbers.length ? numbers[numbers.length - 1] : 0;
    return numbers.map(n => byNumber.get(n)).concat((craft.converters || []).map((conv, index) =>
      ({ id: 'G' + (last + index + 1), kind: 'converter', conv, index, devices: [conv] })));
  }
  const isArmed = craft => craft.weapons.length > 0;
  /** Can an ally's energy be asked about at all? A Damaged or Disabled craft, also one that went on into Reactor Bloom (harm), does not
      exist for supply: not as need, not as a target. */
  const suppliable = craft => craft.condition !== 'damaged' && craft.condition !== 'disabled' && !craft.harm;

  /** A role parameter where the role has it, else the shared number. */
  const setting = (craft, key, fallback) => mind.data().roleParams.some(p => p.k === key && craft.config.role in p.byRole)
    ? mind.num(craft, 'p:' + key) : mind.num(craft, 'c:' + fallback);

  /** The craft's own stats (decisions.craftValues) and the numbers its role gives it. */
  function settingsOf(craft) {
    const settings = { ...Object.fromEntries(Object.keys(STS.data.decisions.craftValues).map(k => [k, craft[k]])), impulsive: mind.num(craft, 'c:impulsive') };
    for (const k of SETTINGS) settings[k] = mind.num(craft, 'c:' + k);
    return settings;
  }

  /* Role tags: what a craft is, for others to ask about. Kept in craft.status.tags as { tag, source }; they never expire.
     source 'role' marks the tags of the craft's role, which a role change replaces. Any other source is left alone. */
  const ROLE_SOURCE = 'role';
  const hasTag = (craft, tag) => craft.status.tags.some(t => t.tag === tag);
  /** The tag names, each once. */
  const tagsOf = craft => [...new Set(craft.status.tags.map(t => t.tag))];
  function addTag(craft, tag, source) {
    if (!craft.status.tags.some(t => t.tag === tag && t.source === source)) craft.status.tags = craft.status.tags.concat({ tag, source });
  }
  /** Takes the tag off the craft, whoever put it there. */
  function removeTag(craft, tag) { craft.status.tags = craft.status.tags.filter(t => t.tag !== tag); }
  function assignRoleTags(craft, roleId) {
    craft.status.tags = craft.status.tags.filter(t => t.source !== ROLE_SOURCE);
    for (const tag of (mind.data().roles[roleId] || {}).tags || []) addTag(craft, tag, ROLE_SOURCE);
  }

  /** A role ordered by changeRole takes over, right before the craft thinks: its role and settings change, nothing else does. */
  function applyNextRole(world, craft) {
    const next = craft.mind.nextRole;
    if (!next) return;
    const from = craft.config.role;
    delete craft.mind.nextRole;
    craft.config = Object.assign({}, craft.config, { role: next.roleId });    // a copy: cloned fleets share config objects
    craft.mind.role = next.roleId;
    craft.mind.lastGoalId = null;
    craft.mind.settings = settingsOf(craft);
    assignRoleTags(craft, next.roleId);
    world.events.emit('RoleChanged', { craftId: craft.id, from, to: next.roleId, byId: next.byId });
  }

  function initCraft(world, craft, roleId = craft.config.role, overrides) {
    const all = Object.assign({}, craft.config.roleConst);                  // copies: cloned fleets share config objects
    if (overrides) all[roleId] = Object.assign({}, all[roleId], overrides);
    craft.config = Object.assign({}, craft.config, { role: roleId, roleConst: all });
    assignRoleTags(craft, roleId);
    const settings = settingsOf(craft);
    const tasks = { hull: [], marker: [], power: [] };
    for (const g of groupsOf(craft)) tasks['weaponGroup:' + g.id] = [];
    craft.mind = { role: roleId, settings, recharging: false, tasks, uid: 0, lastContact: null, lastMarkAt: null, lastGoalId: null, traces: [], traceSeq: 0, ended: [],
      assumedEnemyPos: [craft.x < world.width / 2 ? world.width : 0, STS.mapdef.hashUnit(world.seed + ':' + craft.id) * world.height], due: false };   // D10
    return craft.mind;
  }

  /** Hull cost plus the cost of every installed part, worked out from the craft each time it is asked for. */
  const shipCost = craft => craft.equipment.reduce((sum, id) => sum + STS.data.equipment[id].cost, craft.hullDef.cost);

  /** D6: sqrt(strength points x energy value). Strength points = shipCost (owner rule); the energy constants are the thinking craft's. */
  function strengthOf(world, thinker, craft) {
    if (sim.isOffline(world, craft)) return 0;
    const lo = mind.num(thinker, 'c:energyStrengthZero'), hi = mind.num(thinker, 'c:energyStrengthFull');
    const f = craft.energyMax > 0 ? craft.energy / craft.energyMax : 0;
    const e = hi > lo ? Math.min(1, Math.max(0, (f - lo) / (hi - lo))) : (f >= hi ? 1 : 0);
    return Math.sqrt(shipCost(craft) * e);
  }

  function viewOf(world, me, o) {
    const hull = o.hullDef;
    const max = o.shield ? o.shield.max : 0;
    const shot = (sec, match) => world.shotLog.some(s => (world.tick - s.tick) * world.dt <= sec && match(s));
    const mate = id => id !== me.id && world.byId.has(id) && world.byId.get(id).team === me.team;
    const foe = o.team !== me.team;                                    // friendly fire is not enemy fire, in either direction (tests: shoot actions)
    return { id: o.id, x: o.x, y: o.y, pos: [o.x, o.y], team: o.team, hull: o.hull, condition: o.condition, harm: o.harm,
      shieldIntegrity: o.shield ? o.shield.integrity : 0, shieldFraction: max > 0 ? o.shield.integrity / max : null, hullIntegrity: o.integrity,
      energy: o.energy, energyMax: o.energyMax, energyFraction: o.energyMax > 0 ? o.energy / o.energyMax : 0,
      strength: strengthOf(world, me, o), hullCost: hull.cost, cost: shipCost(o),
      dangerSmall: hull.dangerZone.small, dangerLarge: hull.dangerZone.large,
      weaponMaxRange: Math.max(0, ...o.weapons.map(w => STS.data.weapons[w.type].maxRange)),
      shotUsWithin: sec => foe && shot(sec, s => s.shooterId === o.id && s.targetId === me.id),
      shotAlliesWithin: sec => foe && shot(sec, s => s.shooterId === o.id && mate(s.targetId)),
      shotByAllies: sec => foe && shot(sec, s => s.targetId === o.id && mate(s.shooterId)) };
  }

  /** The context of one thinking cycle. Reads the world, changes nothing. */
  function snapshot(world, craft) {
    const num = key => mind.num(craft, key), { evaluationRadius: radius } = craft.mind.settings;
    const self = viewOf(world, craft, craft);
    const crafts = world.crafts.filter(o => o !== craft && o.condition !== 'destroyed').map(o => viewOf(world, craft, o));
    const near = crafts.filter(o => dist(o.pos, self.pos) <= radius);
    // an enemy its side has counted dead is no living enemy; attacks can still choose it (deadEnemies), danger zones read crafts
    const enemies = near.filter(o => o.team !== craft.team && !mind.countedDead(world, craft.team, o.id)), allies = near.filter(o => o.team === craft.team);
    const deadEnemies = near.filter(o => o.team !== craft.team && mind.countedDead(world, craft.team, o.id));
    const weights = mind.data().numbers.supportWeight.map((p, i) => [num('c:supportWeight/' + i + '/0'), num('c:supportWeight/' + i + '/1')]);
    const total = list => list.reduce((s, o) => s + o.strength * mind.curve(weights, dist(o.pos, self.pos)), 0);
    const own = self.strength + total(allies), foe = total(enemies);
    const odds = enemies.length ? (own + foe > 0 ? own / (own + foe) : 0) : undefined;
    const nearest = list => list.reduce((m, o) => (!m || dist(o.pos, self.pos) < dist(m.pos, self.pos) ? o : m), null);
    const targets = enemies.filter(e => craft.weapons.some(w => w.target === e.id));
    const ref = targets.reduce((m, o) => (!m || dist(o.pos, self.pos) > dist(m.pos, self.pos) ? o : m), null);
    const enemyNear = enemies.some(e => dist(e.pos, self.pos) <= num('c:safeDistance'));
    const lc = craft.mind.lastContact;
    const recent = !!lc && (world.tick - lc.tick) * world.dt <= setting(craft, 'contactMemorySeconds', 'contactMemorySeconds');
    return { world, craft: self, radius, enemies, deadEnemies, allies, crafts, markers: mind.knownMarkers ? mind.knownMarkers(world, craft, radius) : [],
      distantMarkers: mind.distantMarkers ? mind.distantMarkers(world, craft, radius) : [],
      odds, ref, focus: ref || nearest(enemies), enemyNear,
      inDanger: enemyNear && self.shieldFraction !== null && self.shieldFraction <= num('c:lowShield'),
      allyCentroid: allies.length ? [0, 1].map(i => allies.reduce((s, a) => s + a.pos[i], 0) / allies.length) : null,
      rally: recent ? (lc.odds > num('c:rallyOdds') ? lc.pos : null) : STS.mapdef.centre(world), lastContact: lc };
  }

  Object.assign(mind, { groupsOf, isArmed, suppliable, initCraft, applyNextRole, strengthOf, snapshot, hasTag, tagsOf, addTag, removeTag, assignRoleTags });
})(typeof globalThis !== 'undefined' ? globalThis : window);
