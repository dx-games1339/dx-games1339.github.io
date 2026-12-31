/* The strict check of role data (docs/ed/ROLE-BUILDER.md): nothing the engine would crash on, ignore or silently read as something else.
   Returns problems as text and never throws, whatever it is given. Pure. */
(function (root) {
  'use strict';
  const STS = root.STS = root.STS || {}, mind = STS.mind;
  const COMPONENTS = ['hull', 'weaponGroup', 'marker', 'power'];
  const NEEDS = ['weapon', 'converter'];                   // equipment a role may ask for (fleet.roleWarnings)
  const NO_GOALS = 'idle';                                 // the one role that does nothing by itself (D31)
  const ID = /^[A-Za-z][A-Za-z0-9_]*$/;                    // ids become parts of setting keys ('t:<task>/...')
  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const isObject = o => !!o && typeof o === 'object' && !Array.isArray(o);
  const isId = s => typeof s === 'string' && ID.test(s) && !(s in Object.prototype) && s !== 'prototype';
  const isText = s => typeof s === 'string' && s.trim() !== '';
  const show = v => typeof v === 'string' ? v : (JSON.stringify(v) || String(v));
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const own = (o, k) => isObject(o) && typeof k === 'string' && has(o, k) ? o[k] : undefined;

  /** The factor kinds: the type their input must have, the set items they can use, required and optional fields. */
  const KINDS = {
    flat: { input: 'bool', required: ['input', 'value'], optional: ['args', 'not', 'showNa', 'scaleBy'] },
    perObject: { of: ['ship', 'marker'], required: ['query', 'value'], optional: ['scaleBy'] },
    countZero: { of: ['ship', 'marker'], required: ['query', 'value'], optional: ['within'] },
    curve: { of: ['ship', 'marker'], required: ['query', 'points'], optional: [] },
    areaCurve: { of: ['marker'], required: ['query', 'points'], optional: ['outsideOnly'] },
    curveOf: { input: 'number', required: ['input', 'points'], optional: ['args', 'scaleBy', 'whenMissing'] },
    valueFrom: { input: 'number', required: ['input'], optional: ['args', 'scale', 'scaleBy'] },
    bestOf: { of: ['ship'], required: ['query', 'factors'], optional: [] },
    curveOfEach: { input: 'number', of: ['ship', 'marker'], required: ['input', 'query', 'points'], optional: ['args', 'scaleBy'] },
  };

  /** One run over one data set. `planned`: names that are described but have no code yet are accepted. */
  function checker(d, planned) {
    const out = new Set(), bad = (at, what) => out.add(at + ': ' + what);
    const limits = k => d.limits[k];

    function number(v, at, [min, max]) {
      if (!Number.isFinite(v)) bad(at, v === undefined ? 'is missing' : 'must be a number, not ' + show(v));
      else if (v < min || v > max) bad(at, 'must be from ' + min + ' to ' + max);
    }
    const score = (v, at) => number(v, at, limits('score'));
    const wide = (v, at) => number(v, at, limits('wide'));
    const flag = (v, at) => { if (typeof v !== 'boolean') bad(at, 'must be true or false'); };
    function fields(o, at, required, optional) {
      for (const k of required) if (o[k] === undefined) bad(at, 'no ' + k);
      for (const k of Object.keys(o)) if (!required.includes(k) && !optional.includes(k)) bad(at, 'unknown field ' + k);
    }
    const atLeast = min => [min, limits('wide')[1]];
    function points(v, at) {
      if (!Array.isArray(v) || !v.length) return bad(at, 'a curve needs at least one [x, y] point');
      Array.from(v).forEach((p, i) => {   // from(): forEach would skip a gap in the list
        if (!Array.isArray(p) || p.length !== 2) return bad(at, 'point ' + (i + 1) + ' must be [x, y]');   // math
        wide(p[0], at + ' point ' + (i + 1) + ' x'); score(p[1], at + ' point ' + (i + 1) + ' y');
        if (i && Array.isArray(v[i - 1]) && p[0] < v[i - 1][0]) bad(at, 'curve points not sorted by x');
      });
    }

    /** The catalogue entry of a name used at `at`, or null when the name cannot be used. */
    function named(kind, id, at) {
      const what = kind.slice(0, -1), entry = typeof id === 'string' ? mind.describe(kind, id) : null;
      if (!entry) bad(at, 'unknown ' + what + ' ' + show(id));
      else if (!entry.built && !planned) bad(at, what + ' ' + id + ' has no code yet');
      else return entry;
      return null;
    }
    /** `have`: the contexts available here. `scope`: { settings } collected for the role checks. */
    function fits(entry, have, at, id) {
      const missing = entry.needs.filter(n => !have.includes(n));
      if (missing.length) bad(at, id + ' cannot be used here: it needs a ' + missing.join(' and a '));
    }
    function args(spec, given, at, scope) {
      if (given !== undefined && !isObject(given)) return bad(at, 'args must be an object');
      const a = given || {};
      for (const k of Object.keys(a)) if (!spec || !has(spec, k)) bad(at, 'unknown argument ' + k);
      for (const [k, rule] of Object.entries(spec || {})) {
        const v = a[k], where = at + ' argument ' + k;
        if (v === undefined) { if (!rule.optional) bad(where, 'is missing'); }
        else if (rule.oneOf) { if (!rule.oneOf.includes(v)) bad(where, 'must be one of ' + rule.oneOf.join(', ')); }
        else if (rule.task) { if (!isObject(own(d.tasks, v))) bad(where, 'unknown task ' + show(v)); }
        else number(v, where, rule.number || atLeast(0));
      }
    }
    function input(id, type, have, at, given, scope) {
      const entry = named('inputs', id, at);
      if (!entry) return null;
      if (entry.type !== type) bad(at, id + ' gives a ' + entry.type + ', a ' + type + ' is needed here');
      fits(entry, have, at, id);
      args(entry.args, given, at + ' (' + id + ')', scope);
      for (const k of entry.settings || []) scope.settings.push({ k, at: at + ' (' + id + ')' });
      return entry;
    }

    function factor(f, at, have, scope, nested) {
      const kind = own(KINDS, f.kind);
      if (!kind) return bad(at, 'unknown factor kind ' + show(f.kind));
      fields(f, at, ['id', 'label', 'kind'].concat(kind.required), ['weight', 'waivedWhen'].concat(kind.optional));
      if (f.label !== undefined && !isText(f.label)) bad(at, 'label must be text');
      if (f.weight !== undefined) wide(f.weight, at + ' weight');
      if (f.not !== undefined) flag(f.not, at + ' not');
      if (f.showNa !== undefined) flag(f.showNa, at + ' showNa');
      if (f.value !== undefined) score(f.value, at + ' value');
      if (f.scale !== undefined) score(f.scale, at + ' scale');
      if (f.whenMissing !== undefined) score(f.whenMissing, at + ' whenMissing');
      if (f.within !== undefined) number(f.within, at + ' within', atLeast(0));
      if (f.points !== undefined && kind.required.includes('points')) points(f.points, at);
      if (f.waivedWhen !== undefined) input(f.waivedWhen, 'bool', have, at + ' waivedWhen', undefined, scope);
      let item = null;
      if (kind.of && f.query !== undefined) {
        const set = named('sets', f.query, at);
        if (set) {
          fits(set, have, at, f.query);
          if (!kind.of.includes(set.of)) bad(at, f.kind + ' cannot use ' + f.query + ', a list of ' + set.of + 's');
          item = set.of;
        }
      }
      const each = item ? have.concat(item) : have;
      if (kind.input && f.input !== undefined) input(f.input, kind.input, f.kind === 'curveOfEach' ? each : have, at, f.args, scope);
      if (f.scaleBy !== undefined && kind.optional.includes('scaleBy')) input(f.scaleBy, 'number', have, at + ' scaleBy', undefined, scope);
      if (f.kind === 'bestOf' && f.factors !== undefined) {
        if (nested || have.length) bad(at, 'bestOf can only be a factor of a goal or a task, and not inside another one');
        else factors(f.factors, at + '.factors', have.concat('ship'), scope, true);
      }
    }
    function factors(list, at, have, scope, nested) {
      if (!Array.isArray(list)) return bad(at, 'must be a list of factors');
      const seen = new Set();
      Array.from(list).forEach((f, i) => {
        if (!isObject(f)) return bad(at, 'factor ' + (i + 1) + ' must be an object');
        if (!isId(f.id)) return bad(at, 'factor ' + (i + 1) + ' needs an id of letters, digits and _');
        if (seen.has(f.id)) bad(at + '.' + f.id, 'id used twice');
        seen.add(f.id);
        factor(f, at + '.' + f.id, have, scope, nested);
      });
    }

    function header(o, id, at) {
      if (!isId(id)) bad(at, 'the id must be letters, digits and _');
      if (o.id !== id) bad(at, 'its id field says ' + show(o.id));
      if (!isText(o.name)) bad(at, 'no name');
    }
    const newScope = () => ({ settings: [] });

    function goal(id) {
      const g = own(d.goals, id), at = 'goal ' + id, scope = newScope();
      header(g, id, at);
      fields(g, at, ['id', 'name', 'category', 'tasks', 'factors'], ['placeholder', 'fills']);
      if (!own(d.categories, g.category)) bad(at, 'unknown category ' + show(g.category));
      if (g.placeholder !== undefined) flag(g.placeholder, at + ' placeholder');
      if (g.fills !== undefined && !own(d.goals, g.fills)) bad(at, 'fills an unknown goal ' + show(g.fills));
      if (!Array.isArray(g.tasks)) bad(at, 'tasks must be a list');
      else {
        if (!g.tasks.length && g.placeholder !== true) bad(at, 'no tasks');
        if (new Set(g.tasks).size !== g.tasks.length) bad(at, 'a task is listed twice');
        for (const t of g.tasks) if (!isObject(own(d.tasks, t))) bad(at, 'unknown task ' + show(t));
      }
      factors(g.factors, at + '.factors', [], scope);
      return scope;
    }

    function around(a, at, scope) {
      if (!isObject(a)) return bad(at, 'around must be an object');
      fields(a, at, ['radius'], ['marker', 'ally']);
      if ((a.marker === undefined) === (a.ally === undefined)) bad(at, 'around needs either a marker or an ally');
      if (a.marker !== undefined && !own(d.markerTypes, a.marker)) bad(at, 'unknown marker type ' + show(a.marker));
      else if (a.marker !== undefined && own(d.markerTypes, a.marker).onCraft) bad(at, 'a marker on a craft has no position: ' + show(a.marker));
      if (a.ally !== undefined && a.ally !== 'needAlly') bad(at, 'unknown ally ' + show(a.ally));
      if (a.ally === 'needAlly') scope.settings.push({ k: 'clusterEnergyShare', at: at + ' (needAlly)' });
      if (!(a.radius === 'marker' && a.marker !== undefined)) number(a.radius, at + ' radius', atLeast(1));
    }
    function samples(s, at, scope) {
      // never a fixed number: a craft places as many points as its intelligence allows
      if (!isObject(s)) return bad(at, 'samples must be an input such as craft.intelligence, not a fixed number');
      fields(s, at, ['input'], ['args']);
      const entry = input(s.input, 'number', [], at, s.args, scope);
      if (entry && !entry.count) bad(at, s.input + ' cannot set the number of samples');
    }
    function action(a, task, at, scope) {
      if (!isObject(a)) return bad(at, 'no action');
      const entry = named('planners', a.type, at);
      if (!entry) return;
      if (entry.component !== task.component) bad(at, a.type + ' drives the ' + entry.component + ', the task is on the ' + show(task.component));
      fields(a, at, ['type'].concat(Object.keys(entry.fields)), Object.keys(entry.optional || {}));
      for (const [k, rule] of Object.entries(Object.assign({}, entry.fields, entry.optional))) {
        const v = a[k], where = at + '.' + k;
        if (v === undefined) continue;                                       // a required one is reported by fields()
        if (rule === 'points') factors(v, where, ['point'], scope);
        else if (rule === 'ships') factors(v, where, ['ship', 'group'], scope);
        else if (rule === 'parts') factors(v, where, ['part'], scope);
        else if (rule === 'crafts') factors(v, where, ['ship'], scope);
        else if (rule === 'samples') samples(v, where, scope);
        else if (rule === 'around') around(v, where, scope);
        else if (rule === 'flag') flag(v, where);
        else if (rule === 'score') score(v, where);
        else if (rule === 'evaluation') { if (v !== 'evaluation') bad(where, 'must be "evaluation"'); }
        else if (rule === 'mode') { if (v !== 'on' && v !== 'off') bad(where, 'must be "on" or "off"'); }
        else if (rule === 'candidates') { const set = named('sets', v, where); if (set && (set.of !== 'ship' || set.needs.length)) bad(where, v + ' cannot be a list of candidates'); }
      }
    }

    function task(id) {
      const t = own(d.tasks, id), at = 'task ' + id, scope = newScope();
      header(t, id, at);
      fields(t, at, ['id', 'name', 'category', 'component', 'deadline', 'replaces', 'cancelWhen', 'factors', 'action'], ['override', 'referenceTarget', 'countsAs']);
      if (t.countsAs !== undefined && !(mind.countedTasks && mind.countedTasks().includes(t.countsAs))) bad(at, 'countsAs must be one of ' + mind.countedTasks().join(', '));
      if (!own(d.categories, t.category)) bad(at, 'unknown category ' + show(t.category));
      if (!COMPONENTS.includes(t.component)) bad(at, 'unknown component ' + show(t.component));
      if (t.deadline !== 'default') number(t.deadline, at + ' deadline', atLeast(1));
      flag(t.replaces, at + ' replaces');
      if (t.override !== undefined) flag(t.override, at + ' override');
      if (t.referenceTarget !== undefined && t.referenceTarget !== 'furthestOfFiringOrAimedWeapons') bad(at, 'unknown reference target ' + show(t.referenceTarget));
      if (!Array.isArray(t.cancelWhen)) bad(at, 'cancelWhen must be a list');
      else Array.from(t.cancelWhen).forEach((c, i) => {
        const where = at + ' cancel rule ' + (i + 1);
        if (!isObject(c)) return bad(where, 'must be an object');
        const entry = named('cancels', c.id, where);
        if (!entry) return;
        if (entry.component && entry.component !== t.component) bad(where, c.id + ' only works on a ' + entry.component + ' task');
        fields(c, where, ['id'].concat(Object.keys(entry.args)), []);
        for (const k of Object.keys(entry.args)) if (c[k] !== undefined && (!Number.isInteger(c[k]) || c[k] < 1)) bad(where, k + ' must be a whole number, 1 or more');
      });
      factors(t.factors, at + '.factors', t.component === 'weaponGroup' ? ['group', 'groupTask'] : [], scope);
      action(t.action, t, at + '.action', scope);
      // the settings editor files an action's numbers under its owner, so the two actions must be the same
      const owner = own(d.actionOwners, id), theirs = own(d.tasks, owner);
      if (!isObject(theirs)) bad(at, 'no action owner (actionOwners.' + id + ')');
      else if (!same(theirs.action, t.action)) bad(at, 'its action differs from that of its action owner ' + owner);
      return scope;
    }

    function role(id, goals, tasks) {
      const r = own(d.roles, id), at = 'role ' + id;
      if (!isObject(r)) return bad(at, 'unknown role');
      header(r, id, at);
      fields(r, at, ['id', 'name', 'goals'], ['standoffFraction', 'hint', 'needs', 'tags']);
      if (r.tags !== undefined && !(Array.isArray(r.tags) && r.tags.every(isId) && new Set(r.tags).size === r.tags.length))
        bad(at, 'tags must be a list of different words of letters, digits and _');
      if (r.hint !== undefined && !isText(r.hint)) bad(at, 'hint must be text');
      if (r.needs !== undefined && !(Array.isArray(r.needs) && r.needs.every(n => NEEDS.includes(n)) && new Set(r.needs).size === r.needs.length))
        bad(at, 'needs must be a list of ' + NEEDS.join(', '));
      for (const k of ['standoffFraction']) if (r[k] !== undefined) wide(r[k], at + ' ' + k);
      const list = own(d.roleGoals, id);
      if (!Array.isArray(list) || (!list.length && id !== NO_GOALS)) return bad(at, 'no goals (roleGoals.' + id + ')');
      if (!same(list, r.goals)) bad(at, 'its goals differ from roleGoals.' + id);
      if (new Set(list).size !== list.length) bad(at, 'a goal is listed twice');

      const used = newScope();
      for (const gid of list) {
        if (!goals.has(gid)) { bad(at, 'unknown goal ' + show(gid)); continue; }
        const g = d.goals[gid], scope = goals.get(gid);
        used.settings.push(...scope.settings);
        const hasTarget = Array.isArray(g.factors) && g.factors.some(f => isObject(f) && f.kind === 'bestOf');
        for (const tid of Array.isArray(g.tasks) ? g.tasks : []) {
          if (!tasks.has(tid)) continue;
          used.settings.push(...tasks.get(tid).settings);
          const a = d.tasks[tid].action, entry = isObject(a) && mind.describe('planners', a.type);
          if (entry && entry.goalTarget && !hasTarget) bad('goal ' + gid, 'task ' + tid + ' attacks the goal target, but no bestOf factor chooses one');
        }
      }
      const params = new Map(d.roleParams.map(p => [p.k, p]));
      for (const u of used.settings) if (!params.has(u.k) || own(params.get(u.k).byRole, id) === undefined) bad(u.at, at + ' needs the setting ' + u.k);
      for (const p of d.roleParams) if (own(p.byRole, id) !== undefined) number(p.byRole[id], at + ' setting ' + p.k, [p.min, p.max]);
      // the engine reads the settings table: a definition that says something else would be silently ignored
      for (const [field, k] of Object.entries({ standoffFraction: 'standoffFraction' }))
        if (r[field] !== undefined && params.has(k) && own(params.get(k).byRole, id) !== undefined && r[field] !== params.get(k).byRole[id]) bad(at, field + ' differs from its setting ' + k);
    }

    /** roleId: that role and what it uses. Without it: every role, goal and task. */
    function run(roleId) {
      const tables = ['roles', 'roleGoals', 'goals', 'tasks', 'actionOwners', 'categories', 'markerTypes', 'inputArgs', 'limits'];
      if (!isObject(d) || tables.some(k => !isObject(d[k])) || !Array.isArray(d.roleParams) || d.roleParams.some(p => !isObject(p) || !isObject(p.byRole)))
        return ['data: not a decision data set'];
      const roleIds = roleId === undefined ? Object.keys(d.roles) : [roleId];
      let goalIds = Object.keys(d.goals), taskIds = Object.keys(d.tasks);
      if (roleId !== undefined) {
        const list = own(d.roleGoals, roleId);
        goalIds = (Array.isArray(list) ? list : []).filter(g => own(d.goals, g) !== undefined);
        taskIds = goalIds.flatMap(g => isObject(d.goals[g]) && Array.isArray(d.goals[g].tasks) ? d.goals[g].tasks : []).filter(t => own(d.tasks, t) !== undefined);
      }
      const checked = (ids, at, check) => new Map([...new Set(ids)].filter(id => isObject(d[at + 's'][id]) || (bad(at + ' ' + id, 'must be an object'), false)).map(id => [id, check(id)]));
      const goals = checked(goalIds, 'goal', goal), tasks = checked(taskIds, 'task', task);
      for (const id of roleIds) role(id, goals, tasks);
      return [...out];
    }
    return run;
  }

  /** The whole data set. opts.planned: accept described names that have no code yet. */
  const validate = (d = mind.data(), opts = {}) => checker(d, !!opts.planned)(undefined);
  /** One role with the goals and tasks it uses, as an imported role must pass it: every name needs code unless opts.planned. */
  const validateRole = (roleId, d = mind.data(), opts = {}) => checker(d, !!opts.planned)(String(roleId));
  /** The check of the shipped data: unfinished roles are allowed to name what has no code yet. */
  const lint = d => validate(d, { planned: true });

  Object.assign(mind, { validate, validateRole, lint, isId, factorKinds: KINDS });
})(typeof globalThis !== 'undefined' ? globalThis : window);
