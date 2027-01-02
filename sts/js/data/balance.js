/* Game balance file (download / upload / switch). Pure apart from the small browser block at the end. Loaded right after maps.js, before any module that reads STS.data.

   WHAT A BALANCE FILE IS
     One JSON document { format: 'sts-balance', version: 1, name, sections } holding the tunable numbers of the game in three sections:
       combat       hulls (without their 3D model), weapons, shields, modules, sockets, devices, rules (everything in rules except rules.projectile)
       effects      view.kappa (effect scale vs. camera distance: the K exponents), shield, destruction, bloom, environment, asteroids, trail, highlight
       projectiles  rules.projectile (shot speed and miss spreads) (what a shot looks like is in its projectile, not here)
     A split item's `slots` is not read from a file: it is always the sum of its `split`.
     `equipment` is not stored: it is rebuilt from weapons, shields, modules, devices and sockets. Hull ids, 3D models and the map list are not part of the balance.

   RULES OF A FILE
     - Partial files are fine: a value that is missing keeps the default. A key the game does not know is an ERROR (typo protection), so is a value of the wrong type,
       an array of another length, a non-finite number, a negative number where the default is not negative, a fraction where the game needs a whole number.
     - The file is checked as a whole before anything changes; the first 25 problems are reported with their path.

   HOW IT SWITCHES
     STS.data is deeply frozen and other modules capture parts of it when they load, so a balance is applied BEFORE they load: the chosen file is kept in the browser's local
     storage (key sts.balance) and balance.js applies it on every page load. Choosing another balance therefore stores it and reloads the page (the balance screen is
     reachable from the main menu only, where no match is running).

   STS.balance = { FORMAT, VERSION, SECTIONS, defaults (the built-in values as a plain object), exportFile(data, name), validate(file), build(file) -> new data, diff(file), active,
                   store(file), clearStored(), loadError } */
(function (root) {
  'use strict';
  const STS = root.STS = root.STS || {};
  const FORMAT = 'sts-balance', VERSION = 1, KEY = 'sts.balance';

  /** Which parts of STS.data each section holds. Paths are 'a.b'; a trailing { skip: [...] } lists keys left out (at any depth under that path, matched by name at that level). */
  const SECTIONS = {
    combat: [{ path: 'hulls', skip: ['model'] }, { path: 'weapons' }, { path: 'shields' }, { path: 'modules' }, { path: 'sockets' }, { path: 'devices' }, { path: 'rules', skip: ['projectile', 'reactorBloom'] }],
    effects: [{ path: 'view.kappa' }, { path: 'view.smoke' }, { path: 'view.shield' }, { path: 'view.destruction' }, { path: 'view.bloom' }, { path: 'view.environment' }, { path: 'view.asteroids' }, { path: 'view.trail' }, { path: 'view.highlight' }],
    projectiles: [{ path: 'rules.projectile' }]
  };
  /** Numbers that must stay whole (counts and slots), matched against the full path. */
  const INTEGER = /(^|\.)(slots\.exterior|slots\.interior|split\.exterior|split\.interior|slots|cost|cuboids|missRays|N|count|Count|cells|Cells|pieces|Pieces|puffs|pool|sprites|maxFleet|maxStepsPerFrame|zoneRays|maxDecals|maxHoles)$/;
  /** Settings the game no longer has. Files saved before their removal still load; the value is ignored. */
  const RETIRED = ['combat.rules.energy.powerSwitchSeconds', ...['firefly', 'raptor', 'bastion'].map(k => 'combat.hulls.' + k + '.ceasefireEnergy'), 'combat.rules.energy.ceasefireEnergy', 'combat.rules.visibilityDebuff', ...['c1_cannon', 'c1_medium_cannon', 'c1_large_cannon', 'c2_small_cannon', 'c2_medium_cannon', 'c2_large_cannon'].map(k => 'combat.weapons.' + k + '.visibilityIncrease'), 'effects.view.shield.radSmallSize', 'effects.view.shield.radSmallMul', 'effects.view.shield.radMidSize', 'effects.view.shield.radMidMul', 'effects.view.shield.radBigSize', 'effects.view.shield.radBigMul', 'effects.view.shield.bastionOfRaptor', 'effects.view.destruction.classScale', 'combat.rules.reactorBloom', 'combat.rules.maxShieldsPerCraft', 'combat.rules.movement.turnSizeFactor',
    'combat.hulls.firefly.turnValue', 'combat.hulls.raptor.turnValue', 'combat.hulls.bastion.turnValue', 'combat.modules.medium_battery_array',
    'combat.hulls.firefly.crossingTime', 'combat.hulls.raptor.crossingTime', 'combat.hulls.bastion.crossingTime', 'combat.rules.movement.accelFrac', 'combat.rules.movement.jumpSpeedFrac', 'projectiles.rules.projectile.speedFrac',
   
    'combat.shields.c1_shield.strength', 'combat.shields.c2_shield.strength'].concat(['base', 'slope', 'degradation', 'minPercent', 'maxPercent', 'distancePenaltyMax', 'distancePenaltyRangeFrac', 'deflectLossFactor', 'penetrateLossFactor'].map(k => 'combat.rules.shield.' + k));
  /** Never editable: ids and names of things the game looks up by key. */
  const LOCKED = /(^|\.)(id|type|zone|kind|key|gives\.effect)$/;

  /** [min, max] of the craft shape settings: the slider ends on the balance screen, and the limits of a file. */
  const RANGES = { modelScale: [0.25, 4], cuboids: [1, 80], explosionScaling: [0.1, 4] };
  /** Settings that must be above 0: a hangar's cycle is a length of time. */
  const ABOVE_ZERO = /^combat\.devices\.\w+\.cycle$/;
  /** A split item's slots follow its split (catalog.js). */
  const sumSplits = devices => { for (const d of Object.values(devices || {})) if (d.split) d.slots = d.split.exterior + d.split.interior; };
  /** Settings whose max is only the slider end: a typed value or a file may go above it (extended configuration). The min still applies. */
  const OPEN_MAX = ['explosionScaling'];

  const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const clone = v => JSON.parse(JSON.stringify(v));
  const getPath = (o, p) => p.split('.').reduce((a, k) => (a === undefined || a === null ? undefined : a[k]), o);
  function setPath(o, p, v) { const ks = p.split('.'), last = ks.pop(); let a = o; for (const k of ks) a = a[k] || (a[k] = {}); a[last] = v; }

  /** A plain, editable copy of the part of `data` that a section path covers, without the skipped keys. */
  function pick(data, spec) {
    const v = getPath(data, spec.path); if (v === undefined) return undefined;
    const c = clone(v), skip = spec.skip || [];
    const strip = o => { if (isObj(o)) { for (const k of Object.keys(o)) { if (skip.includes(k)) delete o[k]; else strip(o[k]); } } else if (Array.isArray(o)) o.forEach(strip); };
    strip(c); return c;
  }
  /** Section object { <path>: value } for a data object. Paths are stored as nested objects, so { rules: {...}, hulls: {...} } inside "combat". */
  function sectionOf(data, name) {
    const out = {};
    for (const spec of SECTIONS[name]) { const v = pick(data, spec); if (v !== undefined) setPath(out, spec.path.startsWith('view.') ? spec.path : spec.path, v); }
    return out;
  }

  function exportFile(data, name) {
    const sections = {}; for (const s of Object.keys(SECTIONS)) sections[s] = sectionOf(data, s);
    return { format: FORMAT, version: VERSION, name: String(name || 'Custom balance'), sections };
  }

  /** Compare `patch` with `base` recursively; push problems; leave `out` with the accepted values. */
  function walk(base, patch, path, problems, leaves) {
    if (problems.length >= 25) return;
    if (isObj(base)) {
      if (!isObj(patch)) { problems.push(path + ': expected an object'); return; }
      for (const k of Object.keys(patch)) {
        if (RETIRED.includes(path + '.' + k)) continue;
        if (!(k in base)) problems.push(path + '.' + k + ': unknown setting');
        else walk(base[k], patch[k], path + '.' + k, problems, leaves);
      }
    } else if (Array.isArray(base)) {
      if (!Array.isArray(patch)) { problems.push(path + ': expected a list'); return; }
      if (patch.length !== base.length) { problems.push(path + ': expected ' + base.length + ' entries, found ' + patch.length); return; }
      patch.forEach((v, i) => walk(base[i], v, path + '[' + i + ']', problems, leaves));
    } else if (typeof base === 'number') {
      if (typeof patch !== 'number' || !isFinite(patch)) { problems.push(path + ': expected a finite number'); return; }
      if (base >= 0 && patch < 0) problems.push(path + ': must not be negative');
      else if (Number.isInteger(base) && INTEGER.test(path) && !Number.isInteger(patch)) problems.push(path + ': must be a whole number');
      else if (LOCKED.test(path) && patch !== base) problems.push(path + ': cannot be changed');
      else if (ABOVE_ZERO.test(path) && !(patch > 0)) problems.push(path + ': must be above 0');
      else {
        const craft = /^combat\.hulls\.\w+\.(modelScale|cuboids|explosionScaling)$/.exec(path), key = craft && craft[1], open = OPEN_MAX.includes(key);
        if (key && (patch < RANGES[key][0] || (!open && patch > RANGES[key][1]))) problems.push(path + (open ? ': must be at least ' + RANGES[key][0] : ': must be from ' + RANGES[key].join(' to ')));
        else leaves.push([path, base, patch]);
      }
    } else if (typeof base === 'string') {
      if (typeof patch !== 'string') { problems.push(path + ': expected text'); return; }
      if (LOCKED.test(path) && patch !== base) { problems.push(path + ': cannot be changed'); return; }
      // Any well-formed id: custom projectiles load after this file, and a missing one is drawn as Small Cannon.
      if (/^combat\.weapons\.\w+\.look$/.test(path) && !/^[a-z0-9_]{1,40}$/.test(patch)) { problems.push(path + ': not a projectile id'); return; }
      if (/^#[0-9a-fA-F]{6}$/.test(base) && !/^#[0-9a-fA-F]{6}$/.test(patch)) { problems.push(path + ': expected a colour like #ff8800'); return; }
      // The C2 Pulse Laser projectile is gone: a file saved while a weapon used it gets C2 Laser Blue.
      leaves.push([path, base, /\.look$/.test(path) && patch === 'c2_pulse_laser' ? 'c2_pulse_laser_copy' : patch]);
    } else if (typeof base === 'boolean') {
      if (typeof patch !== 'boolean') problems.push(path + ': expected true or false'); else leaves.push([path, base, patch]);
    } else problems.push(path + ': cannot be set');
  }

  /** Check a parsed file against the built-in defaults. Returns { ok, errors[], changed: n, bySection: { combat: n, ... }, name }. */
  function validate(file) {
    const errors = [], leaves = [];
    if (!isObj(file)) return { ok: false, errors: ['The file is not a balance file (expected a JSON object).'], changed: 0, bySection: {} };
    if (file.format !== FORMAT) errors.push('format: expected "' + FORMAT + '"');
    if (file.version !== VERSION) errors.push('version: this game reads version ' + VERSION + ' (the file has ' + file.version + ')');
    if (file.name !== undefined && (typeof file.name !== 'string' || file.name.length > 60)) errors.push('name: expected text of at most 60 characters');
    if (!isObj(file.sections)) errors.push('sections: expected an object');
    else for (const s of Object.keys(file.sections)) {
      if (!SECTIONS[s]) { errors.push('sections.' + s + ': unknown section (known: ' + Object.keys(SECTIONS).join(', ') + ')'); continue; }
      walk(defaultsFile.sections[s], file.sections[s], s, errors, leaves);
    }
    const bySection = {}; let changed = 0;
    for (const [p, a, b] of leaves) if (a !== b) { changed++; const s = p.split(/[.\[]/)[0]; bySection[s] = (bySection[s] || 0) + 1; }
    return { ok: errors.length === 0, errors, changed, bySection, name: typeof file.name === 'string' ? file.name : 'Custom balance' };
  }

  /** The data object a valid file gives: a deep copy of `base` with the file's values, equipment rebuilt, deeply frozen. Throws on an invalid file. */
  function build(file, base) {
    const v = validate(file); if (!v.ok) throw new Error('Invalid balance file: ' + v.errors.join('; '));
    const data = clone(base || defaultsData);
    for (const s of Object.keys(file.sections || {})) {
      mergeInto(data, file.sections[s]);
    }
    for (const path of RETIRED) { const ks = path.split('.').slice(1), last = ks.pop(), o = getPath(data, ks.join('.')); if (o) delete o[last]; }
    sumSplits(data.devices);
    data.rules.reactorBloom = STS.bloomRule(data.view.bloom);       // follows the file's phase times
    data.equipment = Object.assign({}, data.weapons, data.shields, data.modules, data.devices, data.sockets);
    return freeze(data);
  }
  function mergeInto(target, patch) { for (const k of Object.keys(patch)) { if (isObj(patch[k]) && isObj(target[k])) mergeInto(target[k], patch[k]); else target[k] = clone(patch[k]); } }
  function freeze(o) { for (const v of Object.values(o)) if (v && typeof v === 'object') freeze(v); return Object.freeze(o); }

  // ------------------------------------------------------------ defaults and start-up
  // Maps are not balance, but they sit on STS.data too (added by maps.js): build() keeps whatever `base` holds apart from the three sections.
  const baseData = STS.data;                                   // frozen, built in
  const defaultsData = baseData ? clone(baseData) : null;
  const defaultsFile = defaultsData ? exportFile(defaultsData, 'Default balance') : null;
  const api = { FORMAT, VERSION, SECTIONS, KEY, RANGES, validate, build, exportFile, sumSplits, loadError: null, active: null, defaults: defaultsFile };
  api.diff = file => validate(file);
  /** Tell the user's browser to keep this file as the balance for the next load. Returns false when storage is not available. */
  api.store = file => { try { root.localStorage.setItem(KEY, JSON.stringify(file)); return true; } catch (e) { return false; } };
  api.clearStored = () => { try { root.localStorage.removeItem(KEY); return true; } catch (e) { return false; } };
  STS.balance = api;

  if (baseData) {
    let raw = null; try { raw = root.localStorage && root.localStorage.getItem(KEY); } catch (e) { raw = null; }
    if (raw) {
      try {
        const file = JSON.parse(raw), v = validate(file);
        if (!v.ok) throw new Error(v.errors[0]);
        // functions and non-balance keys (maps) of the current STS.data are kept: only the three sections are replaced
        const next = build(file, clone(baseData));
        STS.data = next; api.active = { name: v.name, changed: v.changed };
      } catch (e) { api.loadError = String(e.message || e); try { root.localStorage.removeItem(KEY); } catch (e2) { /* nothing */ } }
    }
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : window);
