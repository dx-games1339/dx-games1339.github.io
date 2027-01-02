/* Fleet building and lobby flow as pure functions (spec 3.4, 4, 5, 6, 7). No DOM, no three.js, no randomness.
   A craft is { id, hull, equipment: [equipmentId...], config: { role, roleConst?, and any of decisions.craftValues } }.
   A fleet is an array of crafts; the order is only the roster order. The craft values (decisions.craftValues) are set per craft.
   Every function returns new arrays/objects and never changes its input. Loaded after rules.js. */
(function (root) {
  'use strict';
  const STS = root.STS = root.STS || {};
  const D = () => STS.data, R = () => STS.rules, DEFAULT_ROLE = 'scout';
  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const fmt = n => n.toLocaleString('en-US');
  const valueKeys = () => Object.keys(D().decisions.craftValues);

  const defaultConfig = () => ({ role: DEFAULT_ROLE });
  const copyConfig = cfg => JSON.parse(JSON.stringify(cfg || {}));       // roleConst is nested
  const roles = () => STS.mind.data().roles;                    // the shipped roles and the ones added to the library
  const readyRoles = () => Object.values(roles()).filter(r => STS.mind.roleStatus(r.id).ready)
    .map(r => ({ id: r.id, name: r.name, hint: r.hint || '' }));
  const roleName = id => (roles()[id] || { name: id }).name;
  const craftNumber = index => index + 1;                        // position in the roster
  /** One of the craft values: what the player set, else the default. */
  const valueOf = (cfg, key) => cfg && cfg[key] !== undefined ? cfg[key] : D().decisions.craftValues[key].def;
  /** All craft values of a config, one per decisions.craftValues key. */
  const craftValuesOf = cfg => Object.fromEntries(valueKeys().map(k => [k, valueOf(cfg, k)]));
  /** { key: message } for the craft values that cannot be used. */
  function valueErrors(cfg) {
    const out = {};
    for (const [k, { label, min, max, whole }] of Object.entries(D().decisions.craftValues)) {
      const v = valueOf(cfg, k);
      if (!(typeof v === 'number' && v >= min && v <= max && (!whole || Number.isInteger(v)))) out[k] = label + ' must be a ' + (whole ? 'whole ' : '') + 'number from ' + min + ' to ' + max + '.';
    }
    return out;
  }
  const findIndex = (crafts, id) => crafts.findIndex(c => c.id === id);
  const replaceAt = (crafts, i, craft) => crafts.map((c, j) => j === i ? craft : c);
  const fleetCost = crafts => crafts.reduce((sum, c) => sum + R().validateCraft(c).cost, 0);

  /** Points spent, points left and craft count for one roster. */
  function fleetState(crafts, budget) {
    const cost = fleetCost(crafts);
    return { cost, remaining: budget - cost, count: crafts.length, max: D().rules.maxFleet };
  }

  // ---------- Hulls ----------
  function canBuyHull(crafts, hullId, budget) {
    if (!has(D().hulls, hullId)) return { ok: false, reason: 'Unknown hull.' };
    const hull = D().hulls[hullId], s = fleetState(crafts, budget);
    if (s.count >= s.max) return { ok: false, reason: 'The fleet is full (' + s.max + ' craft).' };
    if (hull.cost > s.remaining) return { ok: false, reason: 'Not enough points: ' + hull.name + ' costs ' + fmt(hull.cost) + ', ' + fmt(s.remaining) + ' left.' };
    return { ok: true };
  }

  /** Buy a hull. The new craft goes to the end of the roster (the last place). `id` is supplied by the caller. */
  function buyHull(crafts, hullId, budget, id) {
    const can = canBuyHull(crafts, hullId, budget);
    if (!can.ok) return { ok: false, reason: can.reason, crafts };
    if (crafts.some(c => c.id === id)) return { ok: false, reason: 'Duplicate craft id.', crafts };
    const craft = { id, hull: hullId, equipment: [], config: defaultConfig() };
    return { ok: true, crafts: crafts.concat([craft]), craft };
  }

  /** Remove a craft; its hull and equipment are refunded in full (the lobby is just editing). */
  function sellCraft(crafts, id) {
    const i = findIndex(crafts, id);
    if (i < 0) return { ok: false, reason: 'Unknown craft.', crafts };
    return { ok: true, crafts: crafts.filter(c => c.id !== id), index: i };
  }

  /** Copy a craft (hull, equipment, settings) and put the copy right behind the original. */
  function cloneCraft(crafts, id, budget, newId) {
    const i = findIndex(crafts, id);
    if (i < 0) return { ok: false, reason: 'Unknown craft.', crafts };
    const src = crafts[i], cost = R().validateCraft(src).cost, s = fleetState(crafts, budget);
    if (s.count >= s.max) return { ok: false, reason: 'The fleet is full (' + s.max + ' craft).', crafts };
    if (cost > s.remaining) return { ok: false, reason: 'Not enough points: a copy costs ' + fmt(cost) + ', ' + fmt(s.remaining) + ' left.', crafts };
    if (crafts.some(c => c.id === newId)) return { ok: false, reason: 'Duplicate craft id.', crafts };
    const copy = { id: newId, hull: src.hull, equipment: src.equipment.slice(), ...(src.placement ? { placement: src.placement.slice() } : {}), config: copyConfig(src.config) };
    return { ok: true, crafts: crafts.slice(0, i + 1).concat([copy], crafts.slice(i + 1)), craft: copy };
  }

  /** Move a craft by delta places (-1 = left = earlier). */
  function moveCraft(crafts, id, delta) {
    const i = findIndex(crafts, id);
    if (i < 0) return { ok: false, reason: 'Unknown craft.', crafts };
    const j = i + delta;
    if (j < 0) return { ok: false, reason: 'Already first.', crafts };
    if (j >= crafts.length) return { ok: false, reason: 'Already last.', crafts };
    const out = crafts.slice(); out.splice(i, 1); out.splice(j, 0, crafts[i]);
    return { ok: true, crafts: out, index: j };
  }

  // ---------- Equipment ----------
  /** Slot counts of one craft for the lobby: [{ zone, used, total, free }] in zone order. */
  function slotCounts(craft) {
    const used = R().validateCraft(craft).slots, total = R().placeSlots(craft.hull, craft.equipment, craft.placement).cap;
    return R().SLOT_ZONES.map(zone => ({ zone, used: used[zone], total: total[zone], free: Math.max(0, total[zone] - used[zone]) }));
  }

  /** One line with an energy budget (rules.energyStats), for the lobby and the Constructor. */
  function energyLine(e) {
    const n = x => String(Math.round(x * 100) / 100);
    return 'Energy: capacity ' + n(e.energyMax) + ', generation ' + n(e.generation) + '/s, upkeep ' + n(e.upkeepStill) + '/s still, ' + n(e.upkeepMoving) + '/s moving'
      + (e.workingUse ? ', ' + n(e.workingUse) + '/s more while hangars work' : '') + '.';
  }
  const energyText = craft => energyLine(R().energyStats(craft.hull, craft.equipment, craft.placement));

  function canAddEquipment(crafts, craftId, equipId, budget) {
    const i = findIndex(crafts, craftId);
    if (i < 0) return { ok: false, reason: 'Unknown craft.' };
    if (!has(D().equipment, equipId)) return { ok: false, reason: 'Unknown equipment.' };
    const craft = crafts[i], e = D().equipment[equipId];
    // with the player's picks nothing installed moves; a craft without them is still arranged automatically
    const fits = craft.placement ? R().slotOptions(craft.hull, craft.equipment, craft.placement, equipId).length > 0
      : R().placeSlots(craft.hull, craft.equipment.concat([equipId])).fits;
    if (!fits) {
      const [out, inside] = slotCounts(craft), n = e.slots + (e.slots > 1 ? ' slots' : ' slot');
      if (e.zone === 'split') return { ok: false, reason: e.name + ' needs ' + e.split.exterior + ' exterior and ' + e.split.interior + ' interior slots: '
        + out.free + ' exterior and ' + inside.free + ' interior free.' };
      return { ok: false, reason: e.zone === 'any' ? e.name + ' needs ' + n + ' of one kind: ' + out.free + ' exterior and ' + inside.free + ' interior free.'
        : e.name + ' needs ' + e.slots + ' interior slot' + (e.slots > 1 ? 's' : '') + ', ' + inside.free + ' free.' };
    }
    const left = budget - fleetCost(crafts);
    if (e.cost > left) return { ok: false, reason: 'Not enough points: ' + e.name + ' costs ' + fmt(e.cost) + ', ' + fmt(left) + ' left.' };
    return { ok: true };
  }

  function addEquipment(crafts, craftId, equipId, budget, place) {
    const can = canAddEquipment(crafts, craftId, equipId, budget);
    if (!can.ok) return { ok: false, reason: can.reason, crafts };
    const i = findIndex(crafts, craftId);
    const c = crafts[i];
    if (!place && !c.placement) return { ok: true, crafts: replaceAt(crafts, i, Object.assign({}, c, { equipment: c.equipment.concat([equipId]) })) };
    const options = R().slotOptions(c.hull, c.equipment, c.placement, equipId);
    const placement = R().settledPlaces(c.hull, c.equipment, c.placement).concat(options.includes(place) ? place : options[0]);
    return { ok: true, crafts: replaceAt(crafts, i, Object.assign({}, c, { equipment: c.equipment.concat([equipId]), placement })) };
  }

  /** Remove the equipment at `slotIndex` of the craft's equipment list (refunded in full). */
  function removeEquipment(crafts, craftId, slotIndex) {
    const i = findIndex(crafts, craftId);
    if (i < 0) return { ok: false, reason: 'Unknown craft.', crafts };
    if (!Number.isInteger(slotIndex) || slotIndex < 0 || slotIndex >= crafts[i].equipment.length) return { ok: false, reason: 'Nothing to remove there.', crafts };
    const c = crafts[i], keep = R().keptAfterRemoval(c.hull, c.equipment, slotIndex, c.placement), now = R().settledPlaces(c.hull, c.equipment, c.placement);
    return { ok: true, crafts: replaceAt(crafts, i, Object.assign({}, c, { equipment: keep.map(k => c.equipment[k]), ...(c.placement ? { placement: keep.map(k => now[k]) } : {}) })) };
  }

  // ---------- Role ----------
  /** The role must be one that can be played. */
  function validateConfig(cfg) {
    const errors = {};
    if (!cfg || typeof cfg.role !== 'string' || !cfg.role) errors.role = 'Choose a role.';
    else if (!readyRoles().some(r => r.id === cfg.role)) errors.role = 'That role is not playable.';
    Object.assign(errors, valueErrors(cfg));
    const bad = roleConstErrors(cfg && cfg.roleConst);
    if (bad.length) errors.roleConst = 'Role constants: ' + bad[0];
    return { ok: !Object.keys(errors).length, errors };
  }

  /** Change a craft's settings. Unknown keys are ignored; invalid values are refused and nothing changes. */
  function setConfig(crafts, craftId, patch) {
    const i = findIndex(crafts, craftId);
    if (i < 0) return { ok: false, errors: { craft: 'Unknown craft.' }, crafts };
    const clean = {};
    for (const k of ['role'].concat(valueKeys())) if (patch && has(patch, k)) clean[k] = patch[k];
    const config = Object.assign({}, crafts[i].config, clean), v = validateConfig(config);
    if (!v.ok) return { ok: false, errors: v.errors, crafts };
    return { ok: true, crafts: replaceAt(crafts, i, Object.assign({}, crafts[i], { config })) };
  }

  /** The same settings for every craft; nothing changes when they are invalid. */
  function setConfigAll(crafts, patch) {
    let out = crafts;
    for (const c of crafts) {
      const r = setConfig(out, c.id, patch);
      if (!r.ok) return { ok: false, errors: r.errors, crafts };
      out = r.crafts;
    }
    return { ok: true, crafts: out };
  }

  /** Does any goal of the role look at whether the craft has a shield? */
  const caresForShield = role => (STS.mind.data().roleGoals[role] || []).some(g => STS.mind.data().goals[g].factors.some(f => f.input === 'craft.hasNoShield'));
  /** The equipment a role's `needs` asks for: how to see that a craft has it, and what to say when it does not. */
  const NEEDS = { converter: [e => e.kind === 'converter', 'has a supply role but no Energy Converter'],
    weapon: [e => e.type === 'weapon', 'has a combat role but no weapon'] };
  /** What the craft's role misses in its equipment: [text]. */
  function roleWarnings(c) {
    const role = (c.config || {}).role || DEFAULT_ROLE, fitted = test => c.equipment.some(id => test(D().equipment[id]));
    const out = ((roles()[role] || {}).needs || []).filter(n => !fitted(NEEDS[n][0])).map(n => NEEDS[n][1]);
    if (caresForShield(role) && !fitted(e => e.type === 'shield')) out.push('has no shield, which its role takes into account');
    return out;
  }

  // ---------- Role constants: the editor's model. A config's overrides are roleConst[roleId][key]; STS.mind.schema lists what exists. ----------
  const isObject = o => !!o && typeof o === 'object' && !Array.isArray(o);
  const overridesOf = (config, roleId) => Object.assign({}, ((config || {}).roleConst || {})[roleId]);

  /** Problems with a whole roleConst object, as text. Empty when it can be used. */
  function roleConstErrors(roleConst) {
    if (roleConst === undefined) return [];
    if (!isObject(roleConst)) return ['role constants must be an object'];
    return Object.entries(roleConst).flatMap(([id, values]) => !has(roles(), id) ? [id + ': unknown role']
      : !isObject(values) ? [id + ': must be an object'] : STS.mind.validateOverrides(id, values).map(e => id + ' ' + e));
  }

  /** The settings of a saved config: the role and, when present, its constants. Check the result with validateConfig. */
  function readConfig(cfg) {
    const out = { role: cfg && cfg.role };
    for (const k of valueKeys()) if (cfg && cfg[k] !== undefined) out[k] = cfg[k];
    if (cfg && cfg.roleConst !== undefined) out.roleConst = copyConfig(cfg).roleConst;
    return out;
  }

  /** The schema of a role as the editor shows it: groups of items; the two numbers of a curve point share one item. */
  function roleView(config, roleId) {
    const over = overridesOf(config, roleId);
    return STS.mind.schema(roleId).filter(g => g.rows.length).map(g => {
      const items = new Map();
      for (const r of g.rows) {
        const point = r.key.match(/^(.*\/(\d+))\/[01]$/), id = point ? point[1] : r.key;
        if (!items.has(id)) items.set(id, { point: !!point, label: point ? r.label.replace(/( points)? \d+ [01]$/, ' \u00b7 point ' + (Number(point[2]) + 1)) : r.label, rows: [] });
        const changed = has(over, r.key);
        items.get(id).rows.push(Object.assign({ value: changed ? over[r.key] : r.def, changed }, r));
      }
      const list = [...items.values()];
      return { id: g.id, title: g.title, changed: list.reduce((n, i) => n + i.rows.filter(r => r.changed).length, 0), items: list };
    });
  }

  /** A copy of the config with these overrides for one role (none left = the entry is removed). */
  function withOverrides(config, roleId, values) {
    const out = copyConfig(config), all = Object.assign({}, out.roleConst);
    if (Object.keys(values).length) all[roleId] = Object.assign({}, values); else delete all[roleId];
    if (Object.keys(all).length) out.roleConst = all; else delete out.roleConst;
    return out;
  }

  /** Change one number; null (or the default) removes the override. Refused when the result would not be valid. */
  function setRoleConst(config, roleId, key, value) {
    const row = STS.mind.schema(roleId).flatMap(g => g.rows).find(r => r.key === key);
    if (!row) return { ok: false, error: key + ': unknown setting', config };
    const values = overridesOf(config, roleId);
    if (value === null || value === row.def) delete values[key]; else values[key] = value;
    const errors = STS.mind.validateOverrides(roleId, values);
    return errors.length ? { ok: false, error: errors[0], config } : { ok: true, config: withOverrides(config, roleId, values) };
  }
  const resetRole = (config, roleId) => withOverrides(config, roleId, {});

  /** Give every craft that has the role `roleId` the overrides `source` holds for it. Works on anything with a config (craft, scenario ship). */
  function applyRoleConst(crafts, source, roleId) {
    const values = overridesOf(source, roleId);
    let count = 0;
    const out = crafts.map(c => c.config.role !== roleId ? c : (count++, Object.assign({}, c, { config: withOverrides(c.config, roleId, values) })));
    return { crafts: out, count };
  }

  const FILE = 'sts-role-constants';
  /** The fleet's role constants as JSON text, craft by craft in roster order. */
  const exportRoleConst = crafts => JSON.stringify({ format: FILE, version: 1, crafts: crafts.map(c => c.config.roleConst || {}) }, null, 2) + '\n';

  /** Put exported constants back by roster position. All or nothing; craft beyond the end of the file keep theirs. */
  function importRoleConst(crafts, text) {
    const no = error => ({ ok: false, error, crafts });
    let file;
    try { file = JSON.parse(text); } catch (e) { return no('The file is not valid JSON.'); }
    if (!isObject(file) || file.format !== FILE || file.version !== 1 || !Array.isArray(file.crafts)) return no('This is not a role constants file.');
    if (file.crafts.length > crafts.length) return no('The file holds ' + file.crafts.length + ' craft, this fleet has ' + crafts.length + '.');
    for (let i = 0; i < file.crafts.length; i++) {
      const errors = isObject(file.crafts[i]) ? roleConstErrors(file.crafts[i]) : ['role constants must be an object'];
      if (errors.length) return no('Craft ' + (i + 1) + ': ' + errors[0]);
    }
    return { ok: true, count: file.crafts.length, crafts: crafts.map((c, i) => {
      if (i >= file.crafts.length) return c;
      const config = copyConfig(c.config);
      delete config.roleConst;
      if (Object.keys(file.crafts[i]).length) config.roleConst = copyConfig(file.crafts[i]);
      return Object.assign({}, c, { config });
    }) };
  }

  // ---------- Review ----------
  const hasWeapon = c => c.equipment.some(id => D().equipment[id].type === 'weapon');

  /** Things worth a second look. They never block launching. [{ craftId, text }] */
  function fleetWarnings(crafts) {
    const out = [];
    crafts.forEach((c, i) => {
      if (!hasWeapon(c)) out.push({ craftId: c.id, text: 'Craft ' + craftNumber(i) + ' (' + D().hulls[c.hull].name + ') has no weapon, so it cannot attack.' });
      for (const text of roleWarnings(c)) out.push({ craftId: c.id, text: 'Craft ' + craftNumber(i) + ' (' + D().hulls[c.hull].name + ') ' + text + '.' });
    });
    return out;
  }

  /** Can this roster be confirmed? At least one craft, inside budget, every craft valid. */
  function canLaunch(crafts, budget) {
    const errors = [];
    if (!crafts.length) errors.push('Buy at least one craft.');
    const v = R().validateFleet(crafts, budget);
    v.errors.forEach(e => errors.push(e));
    crafts.forEach((c, i) => {
      const bad = validateConfig(c.config).errors;
      if (bad.role) errors.push('Craft ' + craftNumber(i) + ' has no valid role.');
      for (const k of valueKeys()) if (bad[k]) errors.push('Craft ' + craftNumber(i) + ': ' + bad[k]);
      if (bad.roleConst) errors.push('Craft ' + craftNumber(i) + ': ' + bad.roleConst);
    });
    return { ok: !errors.length, errors };
  }

  // ---------- Lobby flow: each human builds in turn, the device is handed over, the last one launches ----------
  /** Fresh lobby for a match. Every player has a separate roster; only human players use the lobby (the AI builds its own fleet). */
  function createLobby(match) {
    return {
      key: JSON.stringify(match),
      humans: match.players.filter(p => p.kind === 'human').map(p => p.id),
      stage: 'build',                    // 'build' | 'review' | 'handoff'
      active: 0,                         // index into humans
      selected: null,                    // selected craft id
      nextId: 1,
      rosters: Object.fromEntries(match.players.map(p => [p.id, []]))
    };
  }
  /** The active human confirms their reviewed fleet. done = everyone has confirmed and the match can launch. */
  function confirmFleet(lobby) {
    if (lobby.active < lobby.humans.length - 1) return { done: false, lobby: Object.assign({}, lobby, { stage: 'handoff', selected: null }) };
    return { done: true, lobby };
  }
  /** The next human takes the device. */
  function startNextPlayer(lobby) {
    if (lobby.stage !== 'handoff' || lobby.active >= lobby.humans.length - 1) return lobby;
    return Object.assign({}, lobby, { stage: 'build', active: lobby.active + 1, selected: null });
  }

  STS.fleet = { readConfig, roleView, setRoleConst, resetRole, applyRoleConst, exportRoleConst, importRoleConst, readyRoles, roleName, copyConfig, setConfigAll, roleWarnings, energyText, energyLine,
    defaultConfig, valueOf, craftValuesOf, craftNumber, fleetCost, fleetState,
    canBuyHull, buyHull, sellCraft, cloneCraft, moveCraft,
    slotCounts, canAddEquipment, addEquipment, removeEquipment,
    validateConfig, setConfig,
    fleetWarnings, canLaunch, createLobby, confirmFleet, startNextPlayer
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
