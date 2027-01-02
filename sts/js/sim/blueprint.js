/* Constructor files (no DOM, no three.js). A ship is cuboid blocks plus a thruster, in the ship frame of view/shipModel.js: +Z nose, +Y up, X beam; x y z = centre, w h l = size.
   STS.blueprint.parse(text) -> { ok, doc } | { ok: false, error }.  fromSpec(name, shipSpec) copies a generated hull.  A new kind of object adds a reader to `types`. */
(function (root) {
  'use strict';
  /** The saved slot picks of a loadout, or nothing: { placement } to spread into the result. */
  const readPlacement = (slots, gear, p) => {
    if (p === undefined) return {};
    if (!Array.isArray(p) || p.length !== gear.length || !STS.rules.equipmentFits(slots, gear, p)) throw new Error('The slot placement is not valid.');
    return { placement: p.slice() };
  };
  /** The power presets of a ship, or nothing: { powerPresets } to spread into the result. */
  const readPresets = (gear, p) => {
    const out = STS.rules.readPresets(gear, p);
    return out ? { powerPresets: out } : {};
  };
  const STS = root.STS = root.STS || {};
  const FORMAT = 'sts-construct', VERSION = 2, MAX_BLOCKS = 200;
  const SHAPES = ['cube', 'thruster', 'triangle'], AXES = [['x', 'w'], ['y', 'h'], ['z', 'l']], TOUCH = 0.1, SNAP = 0.6;
  const LIMITS = { x: [-500, 500], y: [-500, 500], z: [-500, 500], w: [0.01, 100], h: [0.01, 100], l: [0.01, 100] };
  const round = n => Math.round(n * 1000) / 1000;

  function box(b, what) {
    const out = {};
    for (const [k, [lo, hi]] of Object.entries(LIMITS)) {
      const v = b && b[k];
      if (typeof v !== 'number' || !(v >= lo && v <= hi)) throw new Error(what + ': "' + k + '" must be a number from ' + lo + ' to ' + hi + '.');
      out[k] = round(v);
    }
    return out;
  }
  const DEFAULT_GEAR = Object.freeze(['c1_cannon', 'c1_shield', 'c1_reactor', 'c1_battery']);     // new loadouts and scenario ships; hulls generate no energy
  const MAX_ITEMS = 60;   // the largest hull has 58 slots
  /** Ship loadout stats: key -> [min, max, label]. */
  const STATS = { exterior: [0, 20, 'Exterior slots'], interior: [0, 60, 'Interior slots'], cost: [0, 10000, 'Cost'], integrity: [1, 10000, 'Hull integrity'], visibility: [1, 20000, 'Visibility'],
    speed: [0.5, 1000, 'Speed (units/s)'], energyMax: [0, 100000, 'Energy capacity'], moveUpkeep: [0, 100, 'Energy per second moving'],
    turnTime: [0, 600, 'Turn time (s for 180\u00b0)'],
    hullSize: [1, 10000, 'Hull hit size'], reactorSize: [0, 10000, 'Reactor hit size'], dangerSmall: [0, 2000, 'Small danger zone radius'], dangerLarge: [0, 4000, 'Large danger zone radius'] };
  const types = {
    loadout(d) {
      if (d.speed === undefined && d.crossingTime > 0) d = Object.assign({}, d, { speed: Math.round(50000 / d.crossingTime) / 10 });   // files from before flat speeds (Open Space diagonal 5000)
      if (d.turnTime === undefined) d = Object.assign({}, d, { turnTime: STS.data.rules.movement.turnTime });   // files without one
      const out = {};
      for (const [k, [lo, hi, label]] of Object.entries(STATS)) {
        const v = k === 'exterior' || k === 'interior' ? d.slots && d.slots[k] : d[k];
        if (typeof v !== 'number' || !(v >= lo && v <= hi)) throw new Error(label + ' must be a number from ' + lo + ' to ' + hi + '.');
        out[k] = v;
      }
      const { exterior, interior } = out; delete out.exterior; delete out.interior;
      if (!Number.isInteger(exterior) || !Number.isInteger(interior) || !Number.isInteger(d.cls) || d.cls < 0 || d.cls >= STS.data.view.classes.od.length) throw new Error('Slots and size class must be whole numbers in range.');
      if (!Array.isArray(d.equipment) || d.equipment.length > MAX_ITEMS) throw new Error('A loadout needs an equipment list of at most ' + MAX_ITEMS + ' items.');
      Object.assign(out, { slots: { exterior, interior }, cls: d.cls, blocks: types.ship(d).blocks, equipment: d.equipment.slice(), config: STS.fleet.readConfig(d.config) });
      if (!STS.rules.equipmentFits(out.slots, out.equipment)) throw new Error('The equipment does not fit this hull or is unknown.');
      Object.assign(out, readPlacement(out.slots, out.equipment, d.placement));
      const bad = STS.fleet.validateConfig(out.config).errors;
      if (bad.role) throw new Error('The role is missing or not playable.');
      for (const k of Object.keys(STS.data.decisions.craftValues)) if (bad[k]) throw new Error(bad[k]);
      if (bad.roleConst) throw new Error(bad.roleConst);
      return out;
    },
    scenario(d) {
      if (!d.map || !Array.isArray(d.ships) || d.ships.length > 100) throw new Error('A scenario needs a map and at most 100 ships.');
      const within = (v, lo, hi) => typeof v === 'number' && v >= lo && v <= hi;
      return { map: make('map', d.map.name, d.map), ships: d.ships.map((s, i) => {
        const bad = why => { throw new Error('Ship ' + (i + 1) + ': ' + why); };
        if (!s || !(s.loadout ? s.hull === 'custom' : Object.prototype.hasOwnProperty.call(STS.data.hulls, s.hull)) || ![0, 1].includes(s.team) || !within(s.x, 0, 20000) || !within(s.y, 0, 20000) || !within(s.heading, -360, 360)) bad('its hull, side, position or heading is not valid.');
        const ship = { hull: s.hull, team: s.team, x: s.x, y: s.y, heading: s.heading };
        if (s.loadout) ship.loadout = make('loadout', s.loadout.name, s.loadout);
        // a file may leave out equipment or role; a config without a role is refused
        const gear = s.equipment === undefined ? DEFAULT_GEAR : s.equipment;
        if (!Array.isArray(gear) || gear.length > MAX_ITEMS || !STS.rules.equipmentFits((ship.loadout || STS.data.hulls[ship.hull]).slots, gear)) bad('its equipment does not fit or is unknown.');
        ship.equipment = gear.slice();
        Object.assign(ship, readPlacement((ship.loadout || STS.data.hulls[ship.hull]).slots, ship.equipment, s.placement));
        Object.assign(ship, readPresets(ship.equipment, s.powerPresets));
        if (s.weaponGroups !== undefined) {                       // one number per equipment item; 0 for what is not a weapon
          const g = s.weaponGroups;
          if (!Array.isArray(g) || g.length !== gear.length || !g.every(n => Number.isInteger(n) && n >= 0 && n <= 99)) bad('its weapon groups are not valid.');
          ship.weaponGroups = STS.rules.weaponGroups(gear, g);
        }
        ship.config = s.config === undefined ? STS.fleet.defaultConfig() : STS.fleet.readConfig(s.config);
        const wrong = STS.fleet.validateConfig(ship.config).errors;
        if (wrong.role) bad('its role is missing or not playable.');
        for (const k of Object.keys(STS.data.decisions.craftValues)) if (wrong[k]) bad(wrong[k]);
        if (wrong.roleConst) bad(wrong.roleConst);
        return ship;
      }) };
    },
    /** A pre-equipped craft: a built-in hull with its parts, weapon groups and settings (Ship loadout > Equip). */
    preset(d) {
      if (!Object.prototype.hasOwnProperty.call(STS.data.hulls, d.hull)) throw new Error('Unknown hull.');
      const gear = d.equipment;
      if (!Array.isArray(gear) || gear.length > MAX_ITEMS || !STS.rules.equipmentFits(STS.data.hulls[d.hull].slots, gear)) throw new Error('The equipment does not fit this hull or is unknown.');
      const g = d.weaponGroups;
      if (g !== undefined && (!Array.isArray(g) || g.length !== gear.length || !g.every(n => Number.isInteger(n) && n >= 0 && n <= 99))) throw new Error('The weapon groups are not valid.');
      const config = STS.fleet.readConfig(d.config), bad = Object.values(STS.fleet.validateConfig(config).errors);
      if (bad.length) throw new Error(typeof bad[0] === 'string' ? bad[0] : 'The role is missing or not playable.');
      return { hull: d.hull, equipment: gear.slice(), ...readPlacement(STS.data.hulls[d.hull].slots, gear, d.placement), weaponGroups: STS.rules.weaponGroups(gear, g), ...readPresets(gear, d.powerPresets), config };
    },
    ship(d) {
      if (!Array.isArray(d.blocks) || !d.blocks.length || d.blocks.length > MAX_BLOCKS) throw new Error('A ship needs 1 to ' + MAX_BLOCKS + ' shapes.');
      return { blocks: d.blocks.map((b, i) => {
        if (!b || !SHAPES.includes(b.shape)) throw new Error('Shape ' + (i + 1) + ': unknown kind.');
        const out = Object.assign({ shape: b.shape }, box(b, 'Shape ' + (i + 1)));
        if (b.color !== undefined) {
          if (!/^#[0-9a-f]{6}$/i.test(b.color)) throw new Error('Shape ' + (i + 1) + ': the colour must look like #a0b1c2.');
          out.color = b.color.toLowerCase();
        }
        // cube options, any mix of them: overlap (true), light (brightness) and opacity, both 0.1 to 1
        const o = b.effect === undefined ? b : { overlap: b.effect === 'overlap' || undefined, light: b.effect === 'light' ? b.level : undefined, opacity: b.effect === 'transparent' ? b.level : undefined };   // files with one "effect"
        if (b.shape === 'cube') {
          if (o.overlap === true) out.overlap = true;
          for (const k of ['light', 'opacity']) if (o[k] !== undefined) {
            if (typeof o[k] !== 'number' || !(o[k] >= 0.1 && o[k] <= 1)) throw new Error('Shape ' + (i + 1) + ': "' + k + '" must be a number from 0.1 to 1.');
            out[k] = o[k];
          }
        }
        return out;
      }) };
    }
  };
  /** Version 1 files had plain blocks and one separate thruster. */
  const upgrade = d => Object.assign({}, d, { version: VERSION, blocks: (Array.isArray(d.blocks) ? d.blocks : []).map(b => Object.assign({}, b, { shape: 'cube' })).concat([Object.assign({}, d.thruster, { shape: 'thruster' })]) });
  types.object = types.ship;
  const MAP_LIMITS = { x: [0, 20000], y: [0, 20000], w: [10, 20000], h: [10, 20000], size: [10, 10000], count: [0, 2000], level: [-2000, 2000], intensity: [0.1, 1] };
  const P = [-20000, 40000];
  const EFFECT_LIMITS = { x: P, y: P, toX: P, toY: P, delay: [0, 600], speed: [10, 5000], accumulate: [0.5, 60], charge: [0.5, 30], blast: [0.5, 15], radius: [50, 10000], force: [0, 2000], duration: [0.5, 20] };
  const EFFECTS = { flyby: ['x', 'y', 'level', 'delay', 'size', 'count', 'toX', 'toY', 'speed'], explosion: ['x', 'y', 'level', 'delay', 'size', 'accumulate', 'charge', 'blast', 'radius', 'force'], wave: ['x', 'y', 'level', 'delay', 'radius', 'duration', 'force'] };
  /** Share of one size class set to p (0-100): the others split the rest, keeping their proportions. All four add up to 100. */
  function rebalance(o, key, p) {
    const rest = ['small', 'medium', 'large', 'extra'].filter(k => k !== key), sum = rest.reduce((n, k) => n + o[k], 0), r = v => Math.round(v * 10) / 10;
    const out = { [key]: r(Math.max(0, Math.min(100, p))) };
    for (const k of rest) out[k] = r((100 - out[key]) * (sum ? o[k] / sum : 1 / 3));
    const big = rest.reduce((a, b) => out[b] > out[a] ? b : a);
    out[big] = r(out[big] + 100 - Object.values(out).reduce((a, b) => a + b, 0));
    return out;
  }
  const pick = (o, keys, what, limits) => Object.fromEntries(keys.map(k => {
    const [lo, hi] = (limits && limits[k]) || MAP_LIMITS[k], v = o && o[k];
    if (typeof v !== 'number' || !(v >= lo && v <= hi)) throw new Error(what + ': "' + k + '" must be a number from ' + lo + ' to ' + hi + '.');
    return [k, k === 'count' ? Math.round(v) : v];
  }));
  const oneOf = (v, list, what) => { if (!list.includes(v)) throw new Error(what + ' is not valid.'); return v; };
  const ITEMS = { field: ['x', 'y', 'size', 'count', 'level'], gas: ['x', 'y', 'size', 'intensity', 'level'], object: ['x', 'y', 'size', 'level'] };
  const LOOKS = ['rock', 'ice', 'glow'];
  // asteroid field settings: [lowest, highest]; missing ones (older files) take the game's values
  const FIELD_LIMITS = { iceShare: [0, 1], h0: [-2000, 2000], h1: [-2000, 2000], highPct: [0, 100], bigHigh: [0, 100], small: [0, 100], medium: [0, 100], large: [0, 100], extra: [0, 100] };
  function fieldDefaults() {
    const A = STS.data.view.asteroids, [small, medium, large, extra] = A.classes.map(c => c.share);
    return { iceShare: A.iceShare, h0: A.h0, h1: A.h1, highPct: A.highPct, bigHigh: A.bigHigh, small, medium, large, extra, returns: true };
  }
  function fieldSettings(o, what) {
    const out = fieldDefaults();
    for (const [k, [lo, hi]] of Object.entries(FIELD_LIMITS)) {
      if (o[k] === undefined) continue;
      if (!(typeof o[k] === 'number' && o[k] >= lo && o[k] <= hi)) throw new Error(what + ': "' + k + '" must be a number from ' + lo + ' to ' + hi + '.');
      out[k] = o[k];
    }
    if (o.returns !== undefined) out.returns = !!o.returns;
    if (out.h0 > out.h1) throw new Error(what + ': the lowest height is above the highest.');
    if (!(out.small + out.medium + out.large + out.extra > 0)) throw new Error(what + ': at least one asteroid size needs a share above 0.');
    return out;
  }
  types.map = d => {
    const size = k => { if (!(typeof d[k] === 'number' && d[k] >= 500 && d[k] <= 20000)) throw new Error('Map ' + k + ' must be from 500 to 20000.'); return d[k]; };
    if (!Array.isArray(d.zones) || d.zones.length !== 2 || !Array.isArray(d.items) || d.items.length > 200) throw new Error('A map needs two deployment zones and at most 200 items.');
    return { width: size('width'), height: size('height'), sides: 2,
      zones: d.zones.map((z, i) => Object.assign({ side: 'AB'[i] }, pick(z, ['x', 'y', 'w', 'h'], 'Zone ' + 'AB'[i]))),
      items: d.items.map((o, i) => {
        const what = 'Item ' + (i + 1), kind = oneOf(o && o.kind, Object.keys(ITEMS).concat(Object.keys(EFFECTS)), what), out = Object.assign({ kind }, EFFECTS[kind] ? pick(o, EFFECTS[kind], what, EFFECT_LIMITS) : pick(o, ITEMS[kind], what));
        if (kind === 'flyby') Object.assign(out, fieldSettings(o, what), { shape: 'round', through: !!o.through });
        if (kind === 'field') Object.assign(out, { shape: oneOf(o.shape, ['round', 'square'], what + ' shape') }, fieldSettings(o, what));
        if (kind === 'object') out.look = oneOf(o.look, LOOKS, what + ' look');
        return out;
      }) };
  };
  const newMap = () => make('map', 'New map', { width: 4000, height: 3000, zones: [{ x: 400, y: 1500, w: 800, h: 3000 }, { x: 3600, y: 1500, w: 800, h: 3000 }], items: [] });
  /** A preset asteroid for the Objects tab: a core with lumps flush on its faces. */
  function asteroid(look) {
    const style = { rock: { color: '#8b8174' }, ice: { color: '#a8d8f0', opacity: 0.8 }, glow: { color: '#5a4038' } }[look];
    const cube = (x, y, z, w, h, l, extra) => Object.assign({ shape: 'cube', x, y, z, w, h, l }, style, extra);
    const blocks = [cube(0, 0, 0, 2.4, 2, 2.4), cube(1.6, 0.2, 0.3, 0.8, 1.2, 1.4), cube(-1.55, -0.3, -0.2, 0.7, 1, 1.2), cube(0.2, 1.3, -0.2, 1.4, 0.6, 1.2),
      cube(-0.2, -1.25, 0.2, 1.2, 0.5, 1.4), cube(0.3, -0.1, 1.55, 1.2, 1.1, 0.7), cube(-0.3, 0.2, -1.5, 1.4, 1, 0.6)];
    if (look === 'glow') for (const i of [1, 3, 5]) Object.assign(blocks[i], { color: '#ff7a2a', light: 0.8 });
    return make('object', 'Asteroid (' + look[0].toUpperCase() + look.slice(1) + ')', { blocks });
  }

  /** The craft configs a loadout or scenario body uses (a scenario ship's loadout has its own). */
  const configsOf = (type, d) => type === 'loadout' || type === 'preset' ? [d.config] : type === 'scenario' ? d.ships.flatMap(s => [s.config].concat(s.loadout ? s.loadout.config : [])) : [];
  /** { roles } for a loadout or scenario that uses added roles (role files, role-library.js), else {}. */
  function rolesFor(type, d) {
    const configs = configsOf(type, d);
    const roles = configs.length ? STS.mind.library.usedBy(configs) : [];
    return roles.length ? { roles } : {};
  }
  function make(type, name, body) {
    const out = types[type](body);
    const roles = rolesFor(type, out);
    if (type === 'scenario') for (const s of out.ships) if (s.loadout) delete s.loadout.roles;     // carried once, by the scenario
    return Object.assign({ format: FORMAT, version: VERSION, type, name: String(name || '').slice(0, 60) }, out, roles);
  }
  /** make() for a file that was read: its roles go into the library first, so that its ships can be read.
      A refused file leaves the library as it was, and so does a role that nothing in the file uses. */
  function read(d) {
    if (!['loadout', 'scenario', 'preset'].includes(d.type) || d.roles === undefined) return make(d.type, d.name, d);
    const carried = STS.mind.library.include(d.roles);
    if (!carried.ok) throw new Error(carried.error);
    let keep = [];
    try {
      const doc = make(d.type, d.name, d);
      keep = (doc.roles || []).map(r => r.role.id);
      return doc;
    } finally {
      for (const id of carried.added) if (!keep.includes(id)) STS.mind.library.remove(id);
    }
  }
  function parse(text) {
    try {
      let d = JSON.parse(text);
      if (!d || d.format !== FORMAT) throw new Error('This is not a Constructor file.');
      if (d.version === 1 && d.type === 'ship') d = upgrade(d);
      if (d.version !== VERSION) throw new Error('This file version is not supported.');
      if (!Object.prototype.hasOwnProperty.call(types, d.type)) throw new Error('Unknown object type: ' + d.type);
      return { ok: true, doc: read(d) };
    } catch (e) { return { ok: false, error: e.message }; }
  }
  const newShip = () => make('ship', 'New ship', { blocks: [{ shape: 'cube', x: 0, y: 0, z: 0, w: 1.5, h: 1, l: 3 }, { shape: 'thruster', x: 0, y: 0, z: -1.7, w: 0.8, h: 0.6, l: 0.4 }] });
  const fromSpec = (name, s) => {
    const b = shape => q => ({ shape, x: q.c.x, y: q.c.y, z: q.c.z, w: q.h.x * 2, h: q.h.y * 2, l: q.h.z * 2 });
    return make('ship', name, { blocks: s.boxes.map(b('cube')).concat([b('thruster')(s.thr)]) });
  };

  // ---- attaching (by bounding boxes) ----
  const gaps = (a, b) => AXES.map(([k, s]) => Math.abs(a[k] - b[k]) - (a[s] + b[s]) / 2);
  const touches = (a, b) => { const g = gaps(a, b); return g.every(v => v <= TOUCH) && g.filter(v => v < -0.001).length >= 2; };
  const overlaps = (a, b) => gaps(a, b).every(v => v < -0.005);
  /** The main body: the connected group with the largest volume (indices), leaving `skip` out. */
  function body(blocks, skip) {
    const seen = new Set([skip]);
    let best = [], most = 0;
    blocks.forEach((_, first) => {
      if (seen.has(first)) return;
      const group = [first]; seen.add(first);
      for (let n = 0; n < group.length; n++) blocks.forEach((b, j) => { if (!seen.has(j) && touches(blocks[group[n]], b)) { seen.add(j); group.push(j); } });
      const volume = group.reduce((v, i) => v + blocks[i].w * blocks[i].h * blocks[i].l, 0);
      if (volume > most) { most = volume; best = group; }
    });
    return new Set(best);
  }
  /** If shape i is close to (or inside) the main body, move it flush against the nearest free face. -> true when attached */
  function snap(blocks, i) {
    if (blocks[i].overlap) return false;               // stays exactly where it is put
    const a = blocks[i], main = [...body(blocks, i)].map(j => blocks[j]), found = [];
    for (const b of main) AXES.forEach(([axis, size]) => [-1, 1].forEach(side => {
      const p = Object.assign({}, a);
      p[axis] = b[axis] + side * (a[size] + b[size]) / 2;
      for (const [k, s] of AXES) if (k !== axis) { const reach = (a[s] + b[s]) / 2 - Math.min(a[s], b[s]) / 4; p[k] = Math.min(b[k] + reach, Math.max(b[k] - reach, a[k])); }
      found.push({ p, far: Math.hypot(p.x - a.x, p.y - a.y, p.z - a.z), hits: blocks.filter((o, j) => j !== i && overlaps(p, o)).length });
    }));
    const inside = main.some(b => overlaps(a, b));
    const best = found.filter(f => inside || f.far <= SNAP).sort((m, n) => m.hits - n.hits || m.far - n.far)[0];
    if (best) for (const [k] of AXES) a[k] = round(best.p[k]);
    return !!best;
  }
  /** A new shape in empty space beside everything that is there, on whichever side is nearest the centre. */
  function spawn(blocks, shape, template, symmetric) {
    const n = Object.assign({ shape }, shape === 'thruster' ? { w: 0.8, h: 0.6, l: 0.5 } : { w: 1, h: 0.8, l: 1.4 }, template);
    const main = [...body(blocks)].map(i => blocks[i]);
    const mid = (k, s) => (Math.min(...main.map(b => b[k] - b[s] / 2)) + Math.max(...main.map(b => b[k] + b[s] / 2))) / 2;
    const c = { x: mid('x', 'w'), y: mid('y', 'h'), z: mid('z', 'l') };
    const spots = [['x', 'w'], ['z', 'l']].flatMap(([k, s]) => [-1, 1].map(side => {
      const edge = side * Math.max(...blocks.map(b => side * b[k] + b[s] / 2));
      return Object.assign({}, c, { [k]: edge + side * (n[s] / 2 + 1.2) });
    }));
    const far = p => Math.hypot(p.x - c.x, p.z - c.z);
    let p = spots.sort((a, b) => far(a) - far(b))[0];
    if (symmetric) p = Object.assign({}, c, { x: Math.max(...blocks.map(b => Math.abs(b.x) + b.w / 2)) + n.w / 2 + 1.2 });   // room on both sides
    for (const [k] of AXES) n[k] = round(Math.min(500, Math.max(-500, p[k])));
    return n;
  }
  /** Pull the face on side `dir` of `start` by `delta`; the opposite face stays where it is. */
  function resize(start, axis, dir, delta, both) {                  // both: grow evenly to the two sides, the centre stays
    const size = { x: 'w', y: 'h', z: 'l' }[axis], v = Math.min(100, Math.max(Math.min(0.1, start[size]), start[size] + delta * (both ? 2 : 1)));
    if (both) dir = 0;
    return Object.assign({}, start, { [size]: round(v), [axis]: round(start[axis] + dir * (v - start[size]) / 2) });
  }
  // ---- symmetry about the plane x = 0 ----
  const centred = b => Math.abs(b.x) < 0.01;
  const reflect = b => Object.assign({}, b, { x: b.x ? -b.x : 0 });
  /** Index of the mirror image of shape i, or -1 (none, or the shape sits on the plane and is its own image). */
  function twin(blocks, i) {
    const a = reflect(blocks[i]);
    if (centred(a)) return -1;
    return blocks.findIndex((b, j) => j !== i && b.shape === a.shape && ['x', 'y', 'z', 'w', 'h', 'l'].every(k => Math.abs(b[k] - a[k]) < 0.01));
  }
  /** snap() for shape i and its mirror image j (-1: none). A shape on the plane stays on it; a pair brought together meets on it. */
  function settle(blocks, i, j, symmetric) {
    const rest = blocks.filter((_, k) => k !== j), n = rest.indexOf(blocks[i]), copy = Object.assign({}, blocks[i]);
    const own = symmetric && j < 0 && centred(copy);
    if (j >= 0 && Math.abs(copy.x) < 0.3) copy.x = 0;
    rest[n] = copy;
    const attached = snap(rest, n) && !(own && !centred(copy));
    if (attached) blocks[i] = copy;
    if (j >= 0) blocks[j] = reflect(blocks[i]);
    return attached;
  }
  /** A new loadout with a built-in hull's numbers and model, no equipment, the default role. */
  function fromHull(id) {
    const q = STS.data.hulls[id];
    return make('loadout', q.name, { slots: q.slots, cost: q.cost, integrity: q.integrity, visibility: q.visibility, speed: q.speed, energyMax: q.energyMax, moveUpkeep: q.moveUpkeep, turnTime: STS.rules.turnTime(q),
      hullSize: q.composition.hull, reactorSize: q.composition.internals.reduce((n, p) => n + p.size, 0), dangerSmall: q.dangerZone.small, dangerLarge: q.dangerZone.large,
      cls: q.model.cls, blocks: fromSpec(q.name, STS.shipModel.shipSpec(id)).blocks, equipment: DEFAULT_GEAR.slice(), config: STS.fleet.defaultConfig() });
  }
  STS.blueprint = { DEFAULT_GEAR, fromHull, STATS, EFFECT_LIMITS, EFFECTS, rebalance, asteroid, fieldDefaults, FIELD_LIMITS, newMap, make, rolesFor, LOOKS, MAP_LIMITS, centred, reflect, twin, settle, DEFAULT_COLOR: '#70829c', parse, newShip, fromSpec, body, snap, spawn, resize, round, SHAPES, MAX_BLOCKS, LIMITS };
})(typeof globalThis !== 'undefined' ? globalThis : window);
