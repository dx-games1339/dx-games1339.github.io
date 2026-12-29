/* Role builder: edits on an sts-role document that is not yet in the library. Pure; the library validator judges the result. */
(function (root) {
  'use strict';
  const mind = (root.STS = root.STS || {}).mind;
  const clone = o => JSON.parse(JSON.stringify(o));
  const used = doc => new Set(doc.role.goals.flatMap(g => doc.goals[g].tasks));
  /** Drop tasks no goal lists. */
  function prune(doc) {
    const keep = used(doc), owners = doc.actionOwners || {};
    for (const t of Object.keys(doc.tasks)) if (!keep.has(t)) delete doc.tasks[t];
    for (const [t, o] of Object.entries(owners)) if (!keep.has(t) || !keep.has(o)) delete owners[t];
  }
  function removeGoal(doc, id) {
    doc.role.goals = doc.role.goals.filter(g => g !== id);
    delete doc.goals[id];
    for (const g of Object.values(doc.goals)) if (g.fills === id) delete g.fills;
    prune(doc);
  }
  function removeTask(doc, goalId, taskId) {
    const g = doc.goals[goalId]; g.tasks = g.tasks.filter(t => t !== taskId); prune(doc);
  }
  /** Take one goal, with its tasks, from another role. false if the draft has it already. */
  function addGoal(doc, fromRole, goalId) {
    const from = mind.library.copy(fromRole, doc.role.id, doc.role.name);
    const id = from.role.goals[mind.library.data().roleGoals[fromRole].indexOf(goalId)];
    if (!id || doc.goals[id]) return false;
    doc.goals[id] = from.goals[id]; doc.role.goals.push(id);
    for (const t of from.goals[id].tasks) {
      doc.tasks[t] = doc.tasks[t] || from.tasks[t];
      const o = (from.actionOwners || {})[t];
      if (o && doc.tasks[o]) (doc.actionOwners = doc.actionOwners || {})[t] = o;
    }
    doc.settings = Object.assign({}, from.settings, doc.settings);
    if (from.defaults) doc.defaults = Object.assign({}, from.defaults, doc.defaults);
    share(doc);
    return true;
  }
  /** Tasks with one action owner must have equal actions. In a draft they hold the same object, so one edit reaches all of them. */
  function share(doc) {
    for (const [t, o] of Object.entries(doc.actionOwners || {})) if (doc.tasks[t] && doc.tasks[o]) doc.tasks[t].action = doc.tasks[o].action;
    return doc;
  }
  const ownerOf = (doc, taskId) => (doc.actionOwners || {})[taskId] || taskId;
  /** The other tasks that use the same action as this one. */
  const sharedWith = (doc, taskId) => Object.keys(doc.tasks).filter(t => t !== taskId && ownerOf(doc, t) === ownerOf(doc, taskId));

  // ---------- factor lists. `at` is { list, have }: the array of factors and the contexts it can use ----------
  const LIST_HAVE = { points: ['point'], ships: ['ship', 'group'], parts: ['part'] };
  const LIST_KEYS = ['factors', 'pointFactors', 'candidateFactors'];
  const goalList = (doc, goalId) => ({ list: doc.goals[goalId].factors, have: [] });
  const taskList = (doc, taskId) => ({ list: doc.tasks[taskId].factors, have: doc.tasks[taskId].component === 'weaponGroup' ? ['group', 'groupTask'] : [] });
  /** The factor lists inside a task's action: [{ field, list, have }]. */
  function actionLists(doc, taskId) {
    const a = doc.tasks[taskId].action, e = a && mind.describe('planners', a.type);
    if (!e) return [];
    return Object.entries(Object.assign({}, e.fields, e.optional)).filter(([k, rule]) => LIST_HAVE[rule] && Array.isArray(a[k]))
      .map(([field, rule]) => ({ field, list: a[field], have: LIST_HAVE[rule] }));
  }
  const nestedList = (at, f) => ({ list: f.factors, have: at.have.concat('ship') });

  const built = kind => Object.keys(mind.catalogue[kind]).map(id => mind.describe(kind, id)).filter(e => e.built);
  const usable = (entry, have) => entry.needs.every(n => have.includes(n));
  const inputIds = (type, have) => built('inputs').filter(e => e.type === type && usable(e, have)).map(e => e.id);
  /** What can be chosen for a factor of this kind here: { sets, inputs, scales }. `query` matters where the input is read for each listed one. */
  function choices(at, kind, query) {
    const k = mind.factorKinds[kind];
    const inputsFor = q => !k.input ? [] : inputIds(k.input, kind === 'curveOfEach' && q ? at.have.concat(mind.describe('sets', q).of) : at.have);
    const sets = !k.of ? [] : built('sets').filter(s => k.of.includes(s.of) && usable(s, at.have) && (!k.input || inputsFor(s.id).length)).map(s => s.id);
    return { sets, inputs: inputsFor(sets.includes(query) ? query : sets[0]), scales: k.optional.includes('scaleBy') ? inputIds('number', at.have) : [] };
  }
  /** The factor kinds that have something to work with here. bestOf only belongs to the lists of a goal or a task. */
  const kinds = at => Object.keys(mind.factorKinds).filter(name => {
    const k = mind.factorKinds[name], c = choices(at, name);
    if (name === 'bestOf' && at.have.length) return false;
    return (!k.input || c.inputs.length) && (!k.of || c.sets.length);
  });

  function defaultArgs(doc, inputId) {
    const out = {};
    for (const [k, rule] of Object.entries(mind.describe('inputs', inputId).args || {})) if (!rule.optional)
      out[k] = rule.oneOf ? rule.oneOf[0] : rule.task ? Object.keys(doc.tasks)[0] : rule.seconds ? 30 : rule.count ? 1 : 0;
    return Object.keys(out).length ? out : undefined;
  }
  /** Give the role the settings an input reads, with the value of a role that has them. Returns the labels of those added. */
  function needSettings(doc, inputId) {
    const added = [];
    for (const k of (inputId && mind.describe('inputs', inputId).settings) || []) {
      if (k in doc.settings) continue;
      const p = mind.data().roleParams.find(x => x.k === k);
      doc.settings[k] = Object.values(p.byRole)[0]; added.push(p.label);
    }
    return added;
  }
  const sourceLabel = f => { const e = f.input ? mind.describe('inputs', f.input) : f.query && mind.describe('sets', f.query); return e ? e.label : ''; };
  /** An id that is free in the list. It is part of the setting keys, and some ids are exempt from the cap: those are not handed out. */
  function freeId(list, source) {
    const base = String(source).split('.').pop().replace(/[^A-Za-z0-9_]/g, '') || 'factor';
    const taken = new Set(list.map(f => f.id).concat(mind.data().uncappedFactors));
    let id = base;
    for (let n = 2; taken.has(id); n++) id = base + n;
    return id;
  }

  /** A complete factor of `kind`, keeping what fits from `old`. New scores are 0, so nothing changes until a number is set. */
  function shape(doc, at, kind, old = {}) {
    const k = mind.factorKinds[kind], wants = key => k.required.includes(key), takes = key => wants(key) || k.optional.includes(key);
    const f = { id: old.id, label: old.label, kind };
    if (old.weight !== undefined) f.weight = old.weight;
    if (old.waivedWhen !== undefined) f.waivedWhen = old.waivedWhen;
    let added = [];
    if (k.of) { const c = choices(at, kind); f.query = c.sets.includes(old.query) ? old.query : c.sets[0]; }
    if (k.input) {
      const c = choices(at, kind, f.query);
      f.input = c.inputs.includes(old.input) ? old.input : c.inputs[0];
      const args = f.input === old.input && old.args ? old.args : defaultArgs(doc, f.input);
      if (args) f.args = args;
      added = needSettings(doc, f.input);
    }
    if (wants('value')) f.value = old.value !== undefined ? old.value : 0;
    if (wants('points')) f.points = old.points || [[0, 0], [1, 0]];
    for (const key of ['not', 'showNa', 'scale', 'within', 'whenMissing']) if (takes(key) && old[key] !== undefined) f[key] = old[key];
    if (takes('scaleBy') && choices(at, kind, f.query).scales.includes(old.scaleBy)) f.scaleBy = old.scaleBy;
    if (kind === 'bestOf') {
      if (old.factors) f.factors = old.factors;
      else { f.factors = []; addFactor(doc, nestedList(at, f)); }
    }
    if (!f.id) f.id = freeId(at.list, f.input || f.query);
    if (!f.label || f.label === sourceLabel(old)) f.label = sourceLabel(f);
    return { factor: f, added };
  }
  function addFactor(doc, at, kind = 'flat') {
    const r = shape(doc, at, kind);
    at.list.push(r.factor);
    return r;
  }
  /** Changes are made in place: the action object may be shared, and the list may be a setting row's address. */
  function replace(f, next) {
    for (const key of Object.keys(f)) delete f[key];
    Object.assign(f, next);
  }
  function setKind(doc, at, f, kind) {
    const r = shape(doc, at, kind, f);
    replace(f, r.factor);
    return r.added;
  }
  /** Choose another input ('input') or list ('query'); arguments are reset and the label follows if it was never changed. */
  function setSource(doc, at, f, field, value) {
    const auto = f.label === sourceLabel(f);
    f[field] = value;
    let added = [];
    if (field === 'query' && f.kind === 'curveOfEach') {
      const c = choices(at, f.kind, value);
      if (!c.inputs.includes(f.input)) { f.input = c.inputs[0]; delete f.args; }
    } else if (field === 'input') delete f.args;
    if (f.input) {
      if (!f.args) { const args = defaultArgs(doc, f.input); if (args) f.args = args; }
      added = needSettings(doc, f.input);
    }
    if (auto) f.label = sourceLabel(f);
    return added;
  }
  /** The second number a factor is multiplied by; '' for none. Returns the settings added for it. */
  function setScale(doc, f, value) {
    if (!value) { delete f.scaleBy; return []; }
    f.scaleBy = value;
    return needSettings(doc, value);
  }
  const removeFactor = (at, f) => { at.list.splice(at.list.indexOf(f), 1); };

  const signed = v => v > 0 ? '+' + v : v < 0 ? '\u2212' + -v : '0';
  /** One factor in words, from the catalogue descriptions. */
  function sentence(f) {
    const about = (kind, id) => { const e = mind.describe(kind, id); return e ? e.label : id; };
    const input = () => about('inputs', f.input), set = () => about('sets', f.query);
    const ys = () => { const v = (f.points || []).map(p => p[1]); return v.length ? signed(Math.min(...v)) + ' to ' + signed(Math.max(...v)) : 'no points'; };
    const text = {
      flat: () => signed(f.value) + (f.not ? ' when this is not so: ' : ' when: ') + input(),
      curveOf: () => ys() + ', by a curve over: ' + input(),
      valueFrom: () => 'The number itself' + (f.scale !== undefined ? ' \u00d7 ' + f.scale : '') + ': ' + input(),
      perObject: () => signed(f.value) + ' for each of: ' + set(),
      countZero: () => signed(f.value) + ' when there are none of: ' + set() + (f.within !== undefined ? ' (within ' + f.within + ')' : ''),
      curve: () => ys() + ' by distance, for each of: ' + set(),
      areaCurve: () => ys() + ' by distance to the border, strongest of: ' + set(),
      curveOfEach: () => ys() + ' for each of: ' + set() + ', by a curve over: ' + input(),
      bestOf: () => 'The score of the best one of: ' + set()
    }[f.kind];
    return (text ? text() : f.kind) + (f.scaleBy ? ', times ' + about('inputs', f.scaleBy) : '') + (f.weight !== undefined && f.weight !== 1 ? ', weight ' + f.weight : '');
  }

  /** Every number under a node, factor lists aside (they have their own editor): { label, obj, key }. */
  function numbers(node, path = [], out = []) {
    for (const [k, v] of Object.entries(node)) {
      if (LIST_KEYS.includes(k)) continue;
      const name = (v && (v.input || v.id || v.kind)) || k;
      if (typeof v === 'number') out.push({ label: path.concat(k).join(' › '), obj: node, key: k });
      else if (v && typeof v === 'object') numbers(v, path.concat(name), out);
    }
    return out;
  }
  mind.draft = { removeGoal, removeTask, addGoal, numbers, share, sharedWith, goalList, taskList, actionLists, nestedList,
    kinds, choices, addFactor, removeFactor, setKind, setSource, setScale, sentence };
})(typeof globalThis !== 'undefined' ? globalThis : window);
