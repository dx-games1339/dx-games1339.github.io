/* A Constructor scenario file as a battle. Pure: no DOM, no three.js, no random numbers. Loaded after blueprint.js.
   STS.scenario.toBattle(doc) -> { ok: true, battle, objects } | { ok: false, error }.  `doc` is a scenario as it is saved ({ format, version, type, name, map, ships }).
   The battle has the same shape as STS.deploy.buildBattle makes, plus `map` (a game map that is not in data/maps.js) and, for a ship from a
   loadout file, `hullDef` (a hull that is not in data/catalog.js). `objects` counts placed objects, which have no rules in a battle and are left out. */
(function (root) {
  'use strict';
  const STS = root.STS = root.STS || {};
  const CUSTOM = 'custom';

  /** A loadout's numbers and model in the shape of a catalog hull. */
  function hullOfLoadout(l) {
    return { id: CUSTOM, name: l.name || 'Custom ship', slots: Object.assign({}, l.slots), cost: l.cost, integrity: l.integrity, visibility: l.visibility,
      speed: l.speed, energyMax: l.energyMax, moveUpkeep: l.moveUpkeep, turnTime: l.turnTime,
      jump: { rangeFrac: 0, prepTime: 0 },                                                     // loadouts have no jump (D12)
      model: { blocks: l.blocks.map(b => Object.assign({}, b)), cls: l.cls },
      composition: { hull: l.hullSize, internals: l.reactorSize > 0 ? [{ id: 'reactor', size: l.reactorSize }] : [] },
      dangerZone: { small: l.dangerSmall, large: l.dangerLarge } };
  }

  /** A Constructor map as a game map. Fields and gas are areas; flying fields, explosions and waves are timed effects. */
  function gameMap(m) {
    const areas = [], effects = [];
    m.items.forEach((o, i) => {
      if (o.kind === 'field') areas.push(STS.mapdef.fieldArea(o, i));
      else if (o.kind === 'gas') areas.push({ id: 'gas-' + i, type: 'gas', x: o.x, y: o.y, r: o.size / 2, intensity: o.intensity, seed: i * 7919 + 11 });
      else if (STS.blueprint.EFFECTS[o.kind]) effects.push(Object.assign({}, o));
    });
    return { id: 'scenario:' + m.name, name: m.name || 'Scenario map', width: m.width, height: m.height, deployDepthFrac: 0.2,
      zones: m.zones.map((z, player) => ({ player, x: z.x - z.w / 2, y: z.y - z.h / 2, w: z.w, h: z.h })), areas, effects };
  }

  function toBattle(doc) {
    const read = STS.blueprint.parse(JSON.stringify(doc));
    if (!read.ok) return { ok: false, error: read.error };
    const s = read.doc;
    if (s.type !== 'scenario') return { ok: false, error: 'This is not a scenario.' };
    const map = gameMap(s.map), count = [0, 0], cost = [0, 0], crafts = [];
    for (let i = 0; i < s.ships.length; i++) {
      const ship = s.ships[i], team = ship.team;
      if (ship.x > map.width || ship.y > map.height) return { ok: false, error: 'Ship ' + (i + 1) + ' is outside the map.' };
      const n = ++count[team], owner = 'p' + (team + 1), craftId = 'c' + n;
      const craft = { id: owner + '-' + craftId, craftId, owner, team, rosterIndex: n - 1,
        hull: ship.hull, equipment: ship.equipment.slice(), config: STS.fleet.copyConfig(ship.config),
        x: ship.x, y: ship.y, heading: ship.heading * Math.PI / 180, placeholder: false };
      if (ship.placement) craft.placement = ship.placement.slice();
      if (ship.weaponGroups) craft.weaponGroups = ship.weaponGroups.slice();
      if (ship.powerPresets) craft.powerPresets = ship.powerPresets.map(p => p && p.slice());
      if (ship.loadout) craft.hullDef = hullOfLoadout(ship.loadout);
      cost[team] += (craft.hullDef || STS.data.hulls[ship.hull]).cost + ship.equipment.reduce((sum, id) => sum + STS.data.equipment[id].cost, 0);
      crafts.push(craft);
    }
    if (!count[0] || !count[1]) return { ok: false, error: 'Put at least one ship on each side.' };
    const roles = STS.mind.library.usedBy(crafts.map(c => c.config));
    return { ok: true, objects: s.map.items.filter(o => o.kind === 'object').length, battle: {
      ...(roles.length ? { roles } : {}),
      mapId: map.id, map, width: map.width, height: map.height, diagonal: Math.hypot(map.width, map.height),
      players: [0, 1].map(team => ({ id: 'p' + (team + 1), name: 'Side ' + 'AB'[team], kind: 'ai', budget: cost[team], team })),
      crafts, back: { href: '#/constructor/scenario', label: 'Back to the scenario' }
    } };
  }

  STS.scenario = { toBattle, gameMap, hullOfLoadout };
})(typeof globalThis !== 'undefined' ? globalThis : window);
