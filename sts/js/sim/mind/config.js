/* Role constants (rule R1): every number a role reads has a key, a schema row and a per-craft, per-role override in
   craft.config.roleConst[roleId]. Keys: g:<goal>/..., t:<task>/..., a:<actionType>/<name>, p:<setting>, c:<constant>. */
(function (root) {
  'use strict';
  const STS = root.STS = root.STS || {}, mind = STS.mind;
  const LISTS = ['factors', 'pointFactors', 'candidateFactors'];
  const clone = o => JSON.parse(JSON.stringify(o));

  function row(key, label, def, limits, unit) {
    const [min, max, step] = limits;
    return { key, label, def, min: Math.min(min, def), max: Math.max(max, def), step, unit: unit || '' };
  }
  const limitsOf = path => /\/(value|whenMissing|scale)$|\/points\/\d+\/1$/.test(path) ? mind.data().limits.score : mind.data().limits.wide;

  /** A row for every number under `node`; factor lists are addressed by factor id. */
  function walk(node, path, label, out) {
    if (typeof node === 'number') { out.push(row(path, label, node, limitsOf(path))); return; }
    if (!node || typeof node !== 'object') return;
    const byId = Array.isArray(node) && LISTS.includes(path.slice(path.lastIndexOf('/') + 1));
    for (const [k, v] of Object.entries(node)) {
      const seg = byId ? v.id : k;
      walk(v, path + '/' + seg, byId ? label + ' \u00b7 ' + (v.label || v.id) : label + ' ' + seg, out);
    }
  }
  /** Optional input arguments that a factor does not carry itself. */
  function argRows(factors, path, out) {
    for (const f of factors || []) {
      const at = path + '/' + f.id;
      for (const p of mind.data().inputArgs[f.input] || []) if (!f.args || f.args[p.k] === undefined) out.push(row(at + '/args/' + p.k, (f.label || f.id) + ': ' + p.label, p.def, [p.min, p.max, p.step], p.unit));
      argRows(f.factors, at + '/factors', out);
    }
  }

  /** Groups of { key, label, def, min, max, step, unit } for one role. */
  function schema(roleId, d = mind.data()) {
    if (!d.roles[roleId]) throw new Error('unknown role: ' + roleId);
    const groups = [], keys = new Set();
    const group = (id, title, rows) => groups.push({ id, title, rows: rows.filter(r => !keys.has(r.key) && keys.add(r.key)) });
    if (d.roleParams.some(p => roleId in p.byRole)) group('role', 'Role settings', d.roleParams.filter(p => roleId in p.byRole).map(p => row('p:' + p.k, p.label, p.byRole[roleId], [p.min, p.max, p.step], p.unit)));
    for (const gid of d.roleGoals[roleId]) {
      const g = d.goals[gid], rows = [];
      walk(g, 'g:' + gid, g.name, rows);
      argRows(g.factors, 'g:' + gid + '/factors', rows);
      group('g:' + gid, 'Goal: ' + g.name, rows);
      for (const tid of g.tasks) {
        const t = d.tasks[tid], own = [], act = [], mine = Object.assign({}, t), owner = d.actionOwners[tid];
        delete mine.action;
        walk(mine, 't:' + tid, t.name, own);
        for (const list of LISTS) argRows(t[list], 't:' + tid + '/' + list, own);
        if (t.action) {
          const a = d.tasks[owner].action, at = 't:' + owner + '/action';
          walk(a, at, d.tasks[owner].name, act);
          for (const list of LISTS) argRows(a[list], at + '/' + list, act);
          for (const p of d.actionParams[a.type] || []) if (a[p.k] === undefined) act.push(row('a:' + a.type + '/' + p.k, p.label, p.def, [p.min, p.max, p.step], p.unit));
        }
        group('t:' + tid, 'Task: ' + t.name, own.concat(act));
      }
    }
    const constants = [];
    const own = d.roleParams.some(p => p.k === 'contactMemorySeconds' && roleId in p.byRole);   // else it is a constant
    for (const k of d.roleConstants.concat(own ? [] : ['contactMemorySeconds'])) walk(k in d.constants ? d.constants[k] : d.numbers[k], 'c:' + k, k, constants);
    group('constants', 'Constants', constants);
    const mine = (d.roleDefaults || {})[roleId] || {};                 // a role file's own defaults
    for (const g of groups) for (const r of g.rows) if (r.key in mine) r.def = mine[r.key];
    // the role's main behaviour constants (data.mainConstants) make the first group, under plain names, and leave their own groups
    const all = new Map(groups.flatMap(g => g.rows).map(r => [r.key, r]));
    const main = ((d.mainConstants || {})[roleId] || []).filter(([key]) => all.has(key)).map(([key, label]) => Object.assign(all.get(key), { label }));
    if (!main.length) return groups;
    const moved = new Set(main);
    for (const g of groups) g.rows = g.rows.filter(r => !moved.has(r));
    return [{ id: 'main', title: 'Main behaviour constants', rows: main }].concat(groups);
  }

  const cache = new WeakMap();                                   // decision data -> role id -> Map(key -> row); an edit gives new data
  function rowsOf(roleId, d = mind.data()) {
    let byRole = cache.get(d);
    if (!byRole) cache.set(d, byRole = new Map());
    if (!byRole.has(roleId)) byRole.set(roleId, new Map(schema(roleId, d).flatMap(g => g.rows).map(r => [r.key, r])));
    return byRole.get(roleId);
  }
  const roleOf = craft => craft.config.role;
  const overrides = craft => (craft.config.roleConst || {})[roleOf(craft)] || {};

  function num(craft, key) {
    const r = rowsOf(roleOf(craft)).get(key);
    if (!r) throw new Error('unknown role constant: ' + key);
    const v = overrides(craft)[key];
    return v === undefined ? r.def : v;
  }

  /** A number as another role of this craft reads it: a task keeps the role it was decided under. */
  const numAs = (craft, roleId, key) => num({ config: Object.assign({}, craft.config, { role: roleId }) }, key);

  /** The shared goal ('g') or task ('t') definition, or a private copy carrying this craft's numbers. */
  function defOf(craft, kind, id) {
    const d = mind.data(), src = (kind === 'g' ? d.goals : d.tasks)[id];
    const owner = kind === 't' ? d.actionOwners[id] : undefined, own = kind + ':' + id + '/', shared = owner ? 't:' + owner + '/action/' : null;
    const keys = Object.keys(overrides(craft)).filter(k => (k.startsWith(own) && !(owner && owner !== id && k.startsWith(own + 'action/'))) || (shared && k.startsWith(shared)));
    if (!src || !keys.length) return src;
    const def = clone(src);
    for (const key of keys) {
      const segs = key.slice(key.indexOf('/') + 1).split('/'), last = segs.pop();
      let at = def, list = false;
      for (const s of segs) {
        if (list) at = at.find(f => f.id === s);
        else { if (s === 'args' && !at.args) at.args = {}; at = at[s]; }
        list = !list && Array.isArray(at) && LISTS.includes(s);
      }
      at[last] = num(craft, key);
    }
    return def;
  }

  /** Problems with a set of overrides for one role, as text. Empty when they can be used. */
  function validateOverrides(roleId, obj, d) {
    const rows = rowsOf(roleId, d), out = [];
    for (const [key, v] of Object.entries(obj || {})) {
      const r = rows.get(key);
      if (!r) out.push(key + ': unknown setting');
      else if (!Number.isFinite(v) || v < r.min || v > r.max) out.push(key + ': must be from ' + r.min + ' to ' + r.max);
      else {
        const m = key.match(/^(.*\/points\/)(\d+)\/0$/);
        if (!m) continue;
        const [, base, index] = m;
        const x = i => { const k = base + i + '/0', p = rows.get(k); return p ? (k in obj ? obj[k] : p.def) : undefined; };
        const i = Number(index);
        if (x(i - 1) > v || x(i + 1) < v) out.push(key + ': curve points must stay in order');
      }
    }
    return out;
  }

  Object.assign(mind, { schema, num, numAs, defOf, validateOverrides });
})(typeof globalThis !== 'undefined' ? globalThis : window);
