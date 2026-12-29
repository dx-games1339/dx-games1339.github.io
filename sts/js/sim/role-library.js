/* Role library and the sts-role file (docs/ed/ROLE-BUILDER.md). Added roles are merged with the shipped decision data when it is read
   (STS.mind.data()); the shipped data is never changed. Every edit gives a new data object, so everything cached per data set
   (the settings schema, config.js) is worked out again. The library lives in memory. Pure.

   A file is self-contained: the role, its settings, and its own copies of every goal and task it uses.
   { format: 'sts-role', version: 1,
     role: { id, name, goals: [goalId], hint?, needs?: ['weapon' | 'converter'], tags?: [word] },
     settings: { standoffFraction, ... },                     the role's values of decisions.roleParams
     goals: { goalId: goal }, tasks: { taskId: task },
     actionOwners?: { taskId: taskId },     tasks that share one action and its settings; a task left out owns its own
     defaults?: { 'c:...' | 'a:...': number } }   the role's own defaults for numbers that are not written in a goal or a task
   Loadout files, scenario files and battles carry these documents in `roles`.
   What is not in the file is the game's: categories, marker types, the other constants, and the behaviour behind every name. */
(function (root) {
  'use strict';
  const STS = root.STS = root.STS || {}, mind = STS.mind;
  const FORMAT = 'sts-role', VERSION = 1, MAX_BYTES = 256 * 1024, MAX_NAME = 60, MAX_HINT = 200;
  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const isObject = o => !!o && typeof o === 'object' && !Array.isArray(o);
  const clone = o => JSON.parse(JSON.stringify(o));
  const freeze = o => { for (const v of Object.values(o)) if (v && typeof v === 'object') freeze(v); return Object.freeze(o); };
  const shipped = () => STS.data.decisions;
  const docs = new Map();                              // role id -> checked, frozen document
  let cached = null;                                   // { base, data }
  const builtIn = new WeakSet();                       // the documents that came with the game

  /** The shipped data with these documents added. */
  function merge(base, list) {
    if (!list.length) return base;
    const out = Object.assign({}, base);
    for (const k of ['roles', 'roleGoals', 'goals', 'tasks', 'actionOwners']) out[k] = Object.assign({}, base[k]);
    out.roleDefaults = {};
    out.roleParams = base.roleParams.map(p => Object.assign({}, p, { byRole: Object.assign({}, p.byRole) }));
    for (const doc of list) {
      const r = doc.role, id = r.id;
      const role = out.roles[id] = clone(r);
      // the role definition repeats a setting; the file states them once
      for (const [field, k] of [['standoffFraction', 'standoffFraction']])
        if (has(doc.settings, k)) role[field] = doc.settings[k];
      out.roleGoals[id] = role.goals;
      Object.assign(out.goals, doc.goals);
      Object.assign(out.tasks, doc.tasks);
      for (const t of Object.keys(doc.tasks)) out.actionOwners[t] = (doc.actionOwners || {})[t] || t;
      for (const p of out.roleParams) if (has(doc.settings, p.k)) p.byRole[id] = doc.settings[p.k];
      if (doc.defaults) out.roleDefaults[id] = doc.defaults;
    }
    return freeze(out);
  }

  /** The decision data the game reads. */
  function data() {
    const base = shipped();
    if (!docs.size) return base;
    if (!cached || cached.base !== base) cached = { base, data: merge(base, [...docs.values()]) };
    return cached.data;
  }

  /** The problems of one document by itself, against the shipped data only: [] when it can be used. */
  function problemsOf(doc) {
    if (!isObject(doc) || doc.format !== FORMAT) return ['This is not a role file.'];
    if (doc.version !== VERSION) return ['Role file version ' + JSON.stringify(doc.version) + ' cannot be read; this game reads version ' + VERSION + '.'];
    const out = [], base = shipped();
    const fields = (o, at, required, optional) => {
      for (const k of required) if (!has(o, k)) out.push(at + ': no ' + k);
      for (const k of Object.keys(o)) if (!required.includes(k) && !optional.includes(k)) out.push(at + ': unknown field ' + k);
    };
    fields(doc, 'file', ['format', 'version', 'role', 'settings', 'goals', 'tasks'], ['actionOwners', 'defaults']);
    for (const k of ['role', 'settings', 'goals', 'tasks', 'actionOwners', 'defaults']) if (has(doc, k) && !isObject(doc[k])) out.push(k + ': must be an object');
    if (out.length) return out;

    const r = doc.role;
    fields(r, 'role', ['id', 'name', 'goals'], ['hint', 'needs', 'tags']);
    if (!mind.isId(r.id)) out.push('role: the id must be letters, digits and _');
    if (typeof r.name === 'string' && r.name.length > MAX_NAME) out.push('role: the name is longer than ' + MAX_NAME + ' characters');
    if (typeof r.hint === 'string' && r.hint.length > MAX_HINT) out.push('role: the hint is longer than ' + MAX_HINT + ' characters');
    if (!Array.isArray(r.goals) || r.goals.some(g => !mind.isId(g))) out.push('role: goals must be a list of goal ids');
    if (out.length) return out;

    // ids: the role's own, never a shipped one (copies instead of shared goals and tasks)
    if (has(base.roles, r.id)) out.push('role ' + r.id + ': the game already has a role with this id');
    for (const [kind, table] of [['goal', 'goals'], ['task', 'tasks']]) for (const [id, v] of Object.entries(doc[table])) {
      if (!mind.isId(id)) out.push(kind + ' ' + id + ': the id must be letters, digits and _');
      else if (has(base[table], id)) out.push(kind + ' ' + id + ': the game already has a ' + kind + ' with this id');
      else if (!isObject(v)) out.push(kind + ' ' + id + ': must be an object');
    }
    if (out.length) return out;
    for (const g of r.goals) if (!has(doc.goals, g)) out.push('role: the file has no goal ' + g);
    const used = new Set();
    for (const [id, g] of Object.entries(doc.goals)) {
      if (!r.goals.includes(id)) out.push('goal ' + id + ': the role does not use it');
      if (Array.isArray(g.tasks)) for (const t of g.tasks) {
        used.add(t);
        if (typeof t !== 'string' || !has(doc.tasks, t)) out.push('goal ' + id + ': the file has no task ' + t);
      }
    }
    for (const id of Object.keys(doc.tasks)) if (!used.has(id)) out.push('task ' + id + ': no goal uses it');
    for (const [t, owner] of Object.entries(doc.actionOwners || {}))
      if (!has(doc.tasks, t) || typeof owner !== 'string' || !has(doc.tasks, owner)) out.push('actionOwners ' + t + ': both must be tasks of the file');
    const known = new Set(base.roleParams.map(p => p.k));
    for (const k of Object.keys(doc.settings)) if (!known.has(k)) out.push('settings: unknown setting ' + k);
    if (out.length) return out;

    const alone = merge(base, [Object.assign({}, clone(doc), { defaults: undefined })]);
    out.push(...mind.validateRole(r.id, alone));
    if (out.length || !doc.defaults) return out;
    const wrong = Object.keys(doc.defaults).filter(k => !/^[ac]:/.test(k));      // other numbers are written in the goals, tasks and settings
    out.push(...wrong.map(k => 'defaults ' + k + ': only c: and a: numbers belong here'));
    if (!wrong.length) out.push(...mind.validateOverrides(r.id, doc.defaults, alone).map(e => 'defaults ' + e));
    return out;
  }

  /** Read a file. { ok: true, doc } or { ok: false, error, errors }. Never throws; adds nothing. */
  function parse(text) {
    const no = errors => ({ ok: false, error: errors[0], errors });
    if (typeof text !== 'string') return no(['This is not a role file.']);
    if (text.length > MAX_BYTES || new TextEncoder().encode(text).length > MAX_BYTES) return no(['The file is too large (limit ' + MAX_BYTES / 1024 + ' KB).']);
    let doc;
    try { doc = JSON.parse(text); } catch (e) { return no(['The file is not valid JSON.']); }
    try {
      const errors = problemsOf(doc);
      return errors.length ? no(errors) : { ok: true, doc };
    } catch (e) { return no(['The file could not be checked (' + e.message + ').']); }     // e.g. nested too deeply
  }

  const write = doc => JSON.stringify(doc, null, 2) + '\n';

  /** Put a role into the library, checked like a file. A role already there is replaced only with { replace: true }. */
  function add(doc, opts = {}) {
    let text;
    try { text = write(doc); } catch (e) { text = undefined; }
    const read = parse(text);
    if (!read.ok) return read;
    const id = read.doc.role.id, errors = [];
    if (docs.has(id) && !opts.replace) errors.push('The library already has a role with the id ' + id + '.');
    for (const [other, o] of docs) if (other !== id) for (const [kind, table] of [['goal', 'goals'], ['task', 'tasks']])
      for (const k of Object.keys(read.doc[table])) if (has(o[table], k)) errors.push(kind + ' ' + k + ': the role ' + other + ' already has a ' + kind + ' with this id');
    if (errors.length) return { ok: false, error: errors[0], errors };
    docs.set(id, freeze(read.doc));
    cached = null;
    return { ok: true, id };
  }

  function remove(id) {
    const done = docs.delete(id);
    if (done) cached = null;
    return done;
  }
  const clear = () => { docs.clear(); cached = null; };
  /** Add the roles that come with the game (data/role-files.js, made from sts/roles/). Returns the problems: [] when all were added. */
  function loadBuiltIn(list) {
    const errors = [];
    for (const doc of list || []) {
      const r = add(doc);
      if (r.ok) builtIn.add(docs.get(r.id));
      else errors.push('Role ' + ((doc && doc.role && doc.role.id) || '?') + ' was not loaded: ' + r.error);
    }
    return errors;
  }
  const ids = () => [...docs.keys()];
  const get = id => docs.has(id) ? clone(docs.get(id)) : null;
  const text = id => docs.has(id) ? write(docs.get(id)) : null;

  // ---- roles carried by loadout files, scenario files and battles ----
  const MAX_CARRIED = 50;
  const canon = v => Array.isArray(v) ? '[' + v.map(canon).join() + ']' : isObject(v) ? '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + canon(v[k])).join() + '}' : JSON.stringify(v);

  /** Add the roles something carries. All or nothing. A role already there with the same content is left alone;
      one with the same id and other content is refused, never replaced. { ok: true, added: [id] } or { ok: false, error }. */
  function include(list) {
    const added = [];
    const no = error => { added.forEach(remove); return { ok: false, error }; };
    if (list === undefined) return { ok: true, added };
    if (!Array.isArray(list) || list.length > MAX_CARRIED) return no('The roles must be a list of at most ' + MAX_CARRIED + '.');
    for (const doc of list) {
      const id = isObject(doc) && isObject(doc.role) ? doc.role.id : undefined;
      if (docs.has(id)) {
        let same = false;
        try { same = canon(doc) === canon(docs.get(id)); } catch (e) { /* nested too deeply: not the same */ }
        if (same) continue;
        return no(builtIn.has(docs.get(id)) ? 'This file holds a different version of the role ' + id + ' than the game has.'
          : 'A different role with the id ' + id + ' is already loaded. Reload the page to use this one.');
      }
      const r = add(doc);
      if (!r.ok) return no('Role in the file: ' + r.error);
      added.push(r.id);
    }
    return { ok: true, added };
  }

  /** The added roles these craft configs use: the chosen role, and any role they hold constants for. Shipped roles are not carried. */
  function usedBy(configs) {
    const used = new Set(configs.flatMap(c => [c.role].concat(Object.keys(c.roleConst || {}))));
    return ids().filter(id => used.has(id)).sort().map(get);
  }

  /** A new document that behaves like the role `fromId` (shipped or added), with its own goals and tasks. It is not added. */
  function copy(fromId, newId, name) {
    const d = data();
    if (!has(d.roles, fromId)) throw new Error('unknown role: ' + fromId);
    const from = d.roles[fromId], added = docs.has(fromId);
    const renamed = id => newId + '_' + (added && id.startsWith(fromId + '_') ? id.slice(fromId.length + 1) : id);
    const goalIds = d.roleGoals[fromId], taskIds = [...new Set(goalIds.flatMap(g => d.goals[g].tasks))];
    const goalMap = new Map(goalIds.map(g => [g, renamed(g)])), taskMap = new Map(taskIds.map(t => [t, renamed(t)]));
    const retarget = node => {                          // inputs that name a task (craft.hasTask) follow the copy
      if (!node || typeof node !== 'object') return;
      if (node.args && taskMap.has(node.args.task)) node.args.task = taskMap.get(node.args.task);
      Object.values(node).forEach(retarget);
    };
    const counted = new Set(mind.countedTasks());
    const goals = Object.fromEntries(goalIds.map(id => {
      const g = Object.assign(clone(d.goals[id]), { id: goalMap.get(id) });
      g.tasks = g.tasks.map(t => taskMap.get(t));
      if (g.fills !== undefined) { if (goalMap.has(g.fills)) g.fills = goalMap.get(g.fills); else delete g.fills; }
      retarget(g);
      return [g.id, g];
    }));
    const actionOwners = {};
    const tasks = Object.fromEntries(taskIds.map(id => {
      const t = Object.assign(clone(d.tasks[id]), { id: taskMap.get(id) }), owner = d.actionOwners[id];
      if (t.countsAs === undefined && counted.has(id)) t.countsAs = id;
      if (owner !== id && taskMap.has(owner)) actionOwners[t.id] = taskMap.get(owner);
      retarget(t);
      return [t.id, t];
    }));
    const role = { id: newId, name, goals: goalIds.map(g => goalMap.get(g)) };
    for (const k of ['hint', 'needs', 'tags']) if (from[k] !== undefined) role[k] = clone(from[k]);
    const doc = { format: FORMAT, version: VERSION, role, goals, tasks,
      settings: Object.fromEntries(d.roleParams.filter(p => has(p.byRole, fromId)).map(p => [p.k, p.byRole[fromId]])) };
    if (Object.keys(actionOwners).length) doc.actionOwners = actionOwners;
    const defaults = (d.roleDefaults || {})[fromId];
    if (defaults) doc.defaults = clone(defaults);
    return doc;
  }

  mind.library = { FORMAT, VERSION, MAX_BYTES, data, parse, add, include, usedBy, loadBuiltIn, remove, clear, ids, get, text, copy };
})(typeof globalThis !== 'undefined' ? globalThis : window);
