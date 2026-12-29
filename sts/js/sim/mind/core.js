/* Decision engine, core. Access to the decision data (checked by validate.js). Also the curve, registries, the factor
   evaluator and roleStatus. Pure: no DOM, no random numbers. */
(function (root) {
  'use strict';
  const STS = root.STS = root.STS || {};
  const data = () => STS.mind.library ? STS.mind.library.data() : STS.data.decisions;   // with the added roles (sim/role-library.js)

  const EPS = 1e-9;                                    // math
  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  /** Signed distance from a point to the border of a marker's area: negative inside. */
  const borderDistance = (pos, marker) => dist(pos, marker.pos) - marker.range;

  /** Piecewise linear over [[x, y], ...] sorted by x, clamped to the end values. */
  function curve(points, x) {
    if (x <= points[0][0]) return points[0][1];
    const n = points.length - 1;
    if (x >= points[n][0]) return points[n][1];
    for (let i = 0; i < n; i++) {
      const [x0, y0] = points[i], [x1, y1] = points[i + 1];
      if (x <= x1) return y0 + (y1 - y0) * (x - x0) / (x1 - x0);
    }
  }

  // ---------- registries: the data names inputs, sets, planners and cancel rules; an unknown name is an error ----------
  const registries = { inputs: {}, sets: {}, planners: {}, cancels: {} };
  const singular = kind => kind.slice(0, -1);
  /** Adds entries and returns a function that takes exactly these out again. An input is { type: 'bool'|'number', read(ctx, args) }. */
  function register(kind, entries) {
    const reg = registries[kind], ids = Object.keys(entries);
    for (const id of ids) if (has(reg, id)) throw new Error(singular(kind) + ' registered twice: ' + id);
    Object.assign(reg, entries);
    return () => { for (const id of ids) if (reg[id] === entries[id]) delete reg[id]; };
  }
  function lookup(kind, id) {
    if (!has(registries[kind], id)) throw new Error('unknown ' + singular(kind) + ' ' + id);
    return registries[kind][id];
  }
  const readInput = (id, args, ctx) => lookup('inputs', id).read(ctx, args || {});
  const queryObjects = (query, ctx) => lookup('sets', query)(ctx);
  /** An optional input argument: what the factor carries (a craft's override arrives this way through defOf), else the data's default. */
  const argOf = (input, args, k) => args && args[k] !== undefined ? args[k] : data().inputArgs[input].find(p => p.k === k).def;

  // ---------- factor kinds. add(value, fields, why) records one contribution line ----------
  const sumLines = lines => lines.reduce((s, l) => s + l.value, 0);
  const FACTOR_KINDS = {
    flat(f, ctx, { add, subj }) {
      const truth = !!readInput(f.input, f.args, ctx), why = { input: f.input, truth, not: !!f.not, rule: f.value };
      if (f.scaleBy) { why.scaleBy = f.scaleBy; why.by = readInput(f.scaleBy, null, ctx); }
      const when = STS.mind.factorWhen && STS.mind.factorWhen[f.input];
      if (when) why.when = when(key => String(STS.mind.num(ctx.me, key)));
      add(truth === !!f.not ? 0 : f.scaleBy ? f.value * why.by || 0 : f.value, subj, why);
    },
    perObject(f, ctx, { add, origin }) {
      for (const o of queryObjects(f.query, ctx)) {
        const d = dist(origin, o.pos);
        const why = { query: f.query, rule: f.value, who: o.id, x: d, zone: o.dangerLarge };
        if (f.scaleBy) { why.scaleBy = f.scaleBy; why.by = readInput(f.scaleBy, null, ctx); }
        add(f.scaleBy ? f.value * why.by || 0 : f.value, { objectId: o.id, dist: d }, why);
      }
    },
    countZero(f, ctx, { add, subj, origin }) {
      let objs = queryObjects(f.query, ctx);
      if (f.within != null) objs = objs.filter(o => dist(origin, o.pos) <= f.within);
      add(objs.length ? 0 : f.value, subj, { query: f.query, within: f.within, rule: f.value, found: objs.length });
    },
    curve(f, ctx, { add, origin }) {
      for (const o of queryObjects(f.query, ctx)) {
        const d = dist(origin, o.pos), v = curve(f.points, d);
        if (v !== 0) add(v, { objectId: o.id, dist: d }, { query: f.query, who: o.id, points: f.points, x: d });
      }
    },
    // signed distance to each marked area, times the marker's value; only the strongest counts, so overlapping areas do not stack
    areaCurve(f, ctx, { add, origin }) {
      let best = null;
      const areas = queryObjects(f.query, ctx);
      // outsideOnly: the curve measures the way to a border from outside; strictly inside any of the areas it adds 0
      const within = f.outsideOnly ? areas.find(m => borderDistance(origin, m) < 0) : null;
      for (const m of within ? [] : areas) {
        const d = borderDistance(origin, m), v = curve(f.points, d) * m.value;
        if (v !== 0 && (!best || Math.abs(v) > Math.abs(best.v))) best = { v, m, d };
      }
      if (within) best = { v: 0, m: within, d: borderDistance(origin, within) };
      if (best) add(best.v, { objectId: best.m.id, dist: best.d }, { query: f.query, who: best.m.id, points: f.points, x: best.d, scale: best.m.value, range: best.m.range, inside: !!within });
    },
    curveOf(f, ctx, { add, subj }) {
      const m = readInput(f.input, f.args, ctx), why = { input: f.input, points: f.points, x: m };
      let by = null;
      if (f.scaleBy) { by = readInput(f.scaleBy, null, ctx); why.scaleBy = f.scaleBy; why.by = by; }
      if (m != null) add(curve(f.points, m) * (by != null ? by : 1), Object.assign({ metric: m }, subj), why);
      else if (f.whenMissing != null) add(f.whenMissing, Object.assign({ metric: null }, subj), why);
      else add(0, Object.assign({ na: true }, subj), why);
    },
    valueFrom(f, ctx, { add, subj }) {
      const x = readInput(f.input, f.args, ctx), scale = f.scale != null ? f.scale : 1, why = { input: f.input, x, scale };
      let v = x * scale;
      if (f.scaleBy) { why.scaleBy = f.scaleBy; why.by = readInput(f.scaleBy, null, ctx); v *= why.by; }
      add(v, subj, why);
    },
    // every object is scored with ALL nested factors; only the best object's lines are added (ties: first in list order)
    bestOf(f, ctx, { add }) {
      const scored = queryObjects(f.query, ctx).map(o => Object.assign({ o }, evaluate(f.factors, Object.assign({}, ctx, {
        candidate: o, distToCandidate: dist(ctx.craft.pos, o.pos), subjectId: o.id, keyBase: ctx.keyBase && ctx.keyBase + '/' + f.id + '/factors' }))));
      // with nothing to score, the nested factors are still listed, each adding 0
      if (!scored.length) {
        for (const n of f.factors) add(0, { id: f.id + '.' + n.id, label: n.label }, n.kind === 'flat'
          ? { kind: 'flat', input: n.input, truth: false, not: !!n.not, rule: n.value } : { kind: 'none', query: f.query });
        return;
      }
      const best = scored.reduce((b, x) => (x.total > b.total + EPS ? x : b));
      ctx.bestObject = best.o;                         // the goal target of the winning goal
      const totals = scored.map(x => ({ id: x.o.id, total: x.total }));
      if (ctx.collect) ctx.collect.push({ id: f.id, label: f.label, candidates: scored.map(x => ({ id: x.o.id, dist: dist(ctx.craft.pos, x.o.pos), total: x.total, best: x === best, lines: x.lines })) });
      add(0, { label: f.label + ': ' + best.o.id + ' (' + scored.length + ' scored)', objectId: best.o.id, dist: dist(ctx.craft.pos, best.o.pos) }, { query: f.query, who: best.o.id, totals });
      for (const l of best.lines) { const { value, why, id, ...rest } = l; add(value, Object.assign(rest, { id: f.id + '.' + id }), why); }
    },
    curveOfEach(f, ctx, { add }) {
      for (const o of queryObjects(f.query, ctx)) {
        const sub = Object.assign({}, ctx, { candidate: o, distToCandidate: dist(ctx.craft.pos, o.pos) }), m = readInput(f.input, f.args, sub);
        if (m == null) continue;
        const why = { input: f.input, query: f.query, who: o.id, points: f.points, x: m };
        let v = curve(f.points, m);
        if (f.scaleBy) { why.scaleBy = f.scaleBy; why.by = readInput(f.scaleBy, null, ctx); v *= why.by; }
        add(v, { objectId: o.id, dist: sub.distToCandidate, metric: m }, why);
      }
    }
  };

  /** Contribution lines and their sum for a factor list. ctx: craft (view), me (the craft, for its constants), point?, candidate?,
      subjectId?, keyBase? (config key of the list, e.g. 'g:basicAttack/factors'), custom? (a user-made task: no cap), collect? (bestOf detail).
      Distances are measured from ctx.point when a sample point is scored, else from the craft. */
  function evaluate(factors, ctx) {
    const lines = [], origin = ctx.point || ctx.craft.pos, subj = ctx.subjectId != null ? { objectId: ctx.subjectId } : {};
    for (const f of factors) {
      const from = lines.length, key = ctx.keyBase ? ctx.keyBase + '/' + f.id : undefined;
      const add = (value, fields, why) => lines.push(Object.assign({ id: f.id, label: f.label, value }, fields,
        { why: Object.assign({ kind: f.kind, from: ctx.point ? 'the point' : 'the craft', key }, why) }));
      if (!has(FACTOR_KINDS, f.kind)) throw new Error('unknown factor kind ' + f.kind);
      FACTOR_KINDS[f.kind](f, ctx, { add, subj, origin });
      // a factor over objects that found none is listed too, adding 0
      if (lines.length === from) add(0, subj, { kind: 'none', query: f.query });
      // the cap is on one factor's sum (a per-object factor as a whole), shown as its own line
      if (!ctx.custom && f.kind !== 'bestOf' && !data().uncappedFactors.includes(f.id)) {
        const total = sumLines(lines.slice(from)), limit = STS.mind.num(ctx.me, 'c:maxFactor');
        if (Math.abs(total) > limit) add(Math.sign(total) * limit - total, { label: f.label + ' (capped at ' + limit + ')' }, { kind: 'cap', raw: total, limit });
      }
      if (f.weight != null && f.weight !== 1) for (const l of lines.slice(from)) { l.value = l.value * f.weight || 0; l.why.weight = f.weight; }
      // waivedWhen: while that is true, a factor that would count against does not count at all
      if (f.waivedWhen && sumLines(lines.slice(from)) < 0 && readInput(f.waivedWhen, null, ctx))
        for (const l of lines.slice(from)) { l.value = 0; l.why.waived = f.waivedWhen; }
    }
    return { lines, total: sumLines(lines) };
  }

  // ---------- which names a role needs and which are not there yet ----------
  function namesIn(node, out) {
    if (!node || typeof node !== 'object') return;
    for (const k of ['input', 'scaleBy', 'waivedWhen']) if (typeof node[k] === 'string') out.inputs.add(node[k]);
    for (const k of ['query', 'candidates']) if (typeof node[k] === 'string') out.sets.add(node[k]);
    if (node.action) out.planners.add(node.action.type);
    for (const c of node.cancelWhen || []) out.cancels.add(c.id);
    for (const v of Object.values(node)) namesIn(v, out);
  }
  /** { ready, missing: { inputs, sets, planners, cancels } }: names the role's data uses that no registry has. */
  function roleStatus(roleId) {
    const d = data();
    if (!has(d.roles, roleId)) throw new Error('unknown role: ' + roleId);
    const used = { inputs: new Set(), sets: new Set(), planners: new Set(), cancels: new Set() };
    for (const gid of d.roleGoals[roleId]) { namesIn(d.goals[gid], used); for (const tid of d.goals[gid].tasks) namesIn(d.tasks[tid], used); }
    const missing = {};
    for (const kind of Object.keys(used)) missing[kind] = [...used[kind]].filter(id => !has(registries[kind], id)).sort();
    return { ready: Object.values(missing).every(l => !l.length), missing };
  }

  STS.mind = Object.assign(STS.mind || {}, { data, curve, dist, borderDistance, registries, lookup, readInput, queryObjects, argOf, evaluate, roleStatus,
    registerInputs: e => register('inputs', e), registerSets: e => register('sets', e), registerPlanners: e => register('planners', e), registerCancels: e => register('cancels', e) });
})(typeof globalThis !== 'undefined' ? globalThis : window);
