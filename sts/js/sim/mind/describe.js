/* Observer view models of a craft's mind: plain objects and text for the inspector. Reads only, draws no random numbers.
   Kept apart from the DOM. */
(function (root) {
  'use strict';
  const STS = root.STS = root.STS || {}, mind = STS.mind;
  const nameIn = (kind, id) => { const d = mind.data()[kind][id]; return d && d.name || id; };
  const clock = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');   // math
  const signed = v => (v > 0 ? '+' : '') + v.toFixed(2);   // math
  const KEYS = { impulse: 'c:impulsive', cap: 'c:maxFactor' };                 // lines that come from a constant, not a factor
  const OWN_KEYS = { noCandidate: 'c:noCandidatePenalty', noWeapon: 'c:noCandidatePenalty' };

  /** One contribution line: { label, value (text), key (the role constant, '' when none) }. */
  function explainFactor(line) {
    const why = line.why || {}, id = line.objectId;
    return { label: line.label + (id != null && !String(line.label).includes(id) ? ' \u00b7 ' + id : ''),
      value: why.na ? 'does not apply' : line.na ? 'does not apply' : signed(line.value), key: why.key || KEYS[why.kind] || OWN_KEYS[line.id] || '' };
  }

  /** { headline, goals: [{ id, name, total, winner, eligible, lines }], tasks: [{ key, id, name, base, score, status, reason, lines }] }.
      Goals are sorted by score; tasks are those of the winning goal. */
  function describeTrace(trace) {
    if (!trace) return { headline: 'No decision yet', goals: [], tasks: [] };
    const win = trace.winnerGoalId;
    const goals = trace.goals.map(g => ({ id: g.id, name: nameIn('goals', g.id), total: g.total, winner: g.id === win, eligible: g.eligible, lines: rowsOfLines(g.lines) }))
      .sort((a, b) => b.total - a.total || b.winner - a.winner);
    const label = t => nameIn('tasks', t.id) + (t.groupId ? ' (' + t.groupId + ')' : '');
    const mine = trace.tasks.filter(t => t.goalId === win);
    const tasks = mine.map(t => ({ key: t.id + '|' + (t.groupId || ''), id: t.id, name: label(t), base: t.base, score: t.score, status: t.status, reason: t.reason, lines: rowsOfLines(t.lines) }))
      .sort((a, b) => (b.status === 'placed') - (a.status === 'placed') || b.score - a.score);
    const placed = tasks.find(t => t.status === 'placed');
    const what = !win ? 'no goal is eligible' : nameIn('goals', win) + ' \u2192 ' + (placed ? placed.name : 'nothing placed');
    return { headline: clock(trace.time) + ' ' + what, goals, tasks };
  }

  /** { role, recharging, pending: name | null, changed: text | null }. changed is the latest role change among the stored decisions. */
  function describeRole(craft) {
    const m = craft.mind, traces = m.traces;
    let changed = null;
    for (let i = traces.length - 1; i > 0 && !changed; i--) if (traces[i].role !== traces[i - 1].role)
      changed = 'Role changed at ' + clock(traces[i].time) + ': ' + nameIn('roles', traces[i - 1].role) + ' \u2192 ' + nameIn('roles', traces[i].role);
    const last = traces[traces.length - 1];
    if (last && last.role !== m.role) changed = 'Role changed: ' + nameIn('roles', last.role) + ' \u2192 ' + nameIn('roles', m.role);
    return { role: nameIn('roles', m.role), recharging: m.recharging, pending: m.nextRole ? nameIn('roles', m.nextRole.roleId) : null, changed };
  }

  /** One line per component that has tasks, the running one first. */
  function describeQueues(craft) {
    return Object.entries(craft.mind ? craft.mind.tasks : {}).filter(([, q]) => q.length).map(([component, q]) =>
      (component.startsWith('weaponGroup:') ? 'Weapon group ' + component.slice('weaponGroup:'.length) : component[0].toUpperCase() + component.slice(1))
      + ': ' + q.map(i => nameIn('tasks', i.taskId)).join(', then '));
  }

  /** The live markers of the craft's team, wherever they are. */
  function describeMarkers(world, craft) {
    return world.markers.filter(m => m.side === craft.team && world.tick < m.deadlineTick).map(m => mind.markerName(m)
      + (m.onCraft ? ': ' + m.assignees.join(', ') : ' at ' + Math.round(m.pos[0]) + ', ' + Math.round(m.pos[1]) + ' \u00b7 radius ' + Math.round(m.range)) + ' \u00b7 ' + Math.ceil((m.deadlineTick - world.tick) * world.dt) + ' s left');
  }

  /** What a decision scored that has a place on the map: { radius, at, refTarget, items }. at is where the craft decided;
      an item is { key: 'task|item', kind: 'points' | 'candidates', taskId, groupId, id, pos, score, best }. Parts to switch have no place.
      A historical decision shows no enemy positions: no candidates and no reference target. Positions are copies. */
  function mapItems(trace, opts) {
    if (!trace) return { radius: 0, at: null, refTarget: null, items: [] };
    const past = !!(opts && opts.historical), items = [];
    for (const t of trace.tasks) {
      const plan = t.plan;
      if (!plan || !(plan.kind === 'points' || (plan.kind === 'candidates' && !past))) continue;
      for (const it of plan.items) if (it.pos) items.push({ key: t.key + '|' + it.id, kind: plan.kind, taskId: t.id, groupId: t.groupId,
        id: it.id, pos: it.pos.slice(), score: it.score, best: it.id === plan.bestId });
    }
    const ref = trace.refTarget;
    return { radius: trace.radius, at: trace.pos.slice(), refTarget: ref && !past ? { id: ref.id, pos: ref.pos.slice() } : null, items };
  }

  // ---------- every score opened down to how each factor was computed ----------
  const sumOf = lines => lines.reduce((s, l) => s + l.value, 0);
  const num = v => v == null ? 'none' : String(Math.round(v * 100) / 100 || 0);   // math
  const catalogued = (kind, id) => { const d = mind.describe(kind, id); return d && d.label || id; };
  const inputName = id => catalogued('inputs', id).replace(/^\w+: /, ''), setName = id => catalogued('sets', id);
  const rowsOfLines = lines => lines.map(l => Object.assign(explainFactor(l), { na: !!(l.na || l.why && l.why.na), line: l }));
  /** The entries of one task key; a later decision of a cycle can hold a key twice, the winning goal's entry counts. */
  const taskByKey = (trace, key) => trace.tasks.find(t => t.key === key && t.goalId === trace.winnerGoalId) || trace.tasks.find(t => t.key === key);
  const SAME_SPOT = 0.5;                                                       // math

  /** What a map object stands for. key is 'task|item' (see mapItems). Every task or weapon group that scored the same spot (sample points) or
      the same target (candidates) is listed: { kind, id, pos, tick, time, entries: [{ key, taskId, groupId, id, name, score, total, best, lines,
      task: { score, status, reason, lines } }], goal: { id, name, total, lines } }. null when the decision has no such item. */
  function pointDetails(trace, key) {
    if (!trace || !key) return null;
    const cut = key.indexOf('|'), from = taskByKey(trace, key.slice(0, cut)), itemId = key.slice(cut + 1);
    const hit = from && from.plan && from.plan.items.find(i => i.id === itemId);
    if (!hit || !hit.pos) return null;
    const kind = from.plan.kind, entries = [];
    const same = it => kind === 'points' ? !!it.pos && mind.dist(it.pos, hit.pos) <= SAME_SPOT : it.id === hit.id;
    for (const t of trace.tasks) {
      if (!t.plan || t.plan.kind !== kind) continue;
      for (const it of t.plan.items) if (same(it)) entries.push({ key: t.key + '|' + it.id, taskId: t.id, groupId: t.groupId, id: it.id,
        name: nameIn('tasks', t.id) + (t.groupId ? ' (' + t.groupId + ')' : ''), score: it.score, total: sumOf(it.lines), best: it.id === t.plan.bestId,
        lines: rowsOfLines(it.lines), task: { score: t.score, status: t.status, reason: t.reason, lines: rowsOfLines(t.lines) } });
    }
    const g = trace.goals.find(x => x.id === trace.winnerGoalId);
    return { kind, id: hit.id, pos: hit.pos.slice(), tick: trace.tick, time: trace.time, entries,
      goal: g ? { id: g.id, name: nameIn('goals', g.id), total: g.total, lines: rowsOfLines(g.lines) } : null };
  }

  /** What one task of a decision looked at, best first; equal scores put the chosen one first, then keep the order of the plan.
      { kind, items: [{ key, id, pos (null for a part), score, total, best, lines }], excluded: [id] }. excluded: already targeted or busy. */
  function ranked(trace, taskKey, opts) {
    const t = trace && taskByKey(trace, taskKey), plan = t && t.plan;
    if (!plan) return { kind: null, items: [], excluded: [] };
    const hidden = !!(opts && opts.historical) && plan.kind === 'candidates';   // old decisions show no enemy positions
    const items = plan.items.map(it => ({ key: taskKey + '|' + it.id, id: it.id, pos: it.pos && !hidden ? it.pos.slice() : null, score: it.score, total: sumOf(it.lines),
      best: it.id === plan.bestId, lines: rowsOfLines(it.lines) })).sort((a, b) => b.score - a.score || b.best - a.best);
    return { kind: plan.kind, items, excluded: (plan.excluded || []).slice() };
  }

  /** How a piece-wise linear curve turns x into its value, in words. */
  function reading(points, x) {
    const n = points.length - 1;
    if (x <= points[0][0]) return num(x) + ' is at or below the first point of the curve (' + num(points[0][0]) + '), so the curve is held at ' + num(points[0][1]);
    if (x >= points[n][0]) return num(x) + ' is at or beyond the last point of the curve (' + num(points[n][0]) + '), so the curve is held at ' + num(points[n][1]);
    const i = points.findIndex((p, k) => k < n && x <= points[k + 1][0]), [x0, y0] = points[i], [x1, y1] = points[i + 1];
    return num(x) + ' lies between ' + num(x0) + ' (value ' + num(y0) + ') and ' + num(x1) + ' (value ' + num(y1) + '), so the curve reads ' + num(mind.curve(points, x));
  }
  const curveAt = (points, x) => ({ points: points.map(p => p.slice()), x, y: mind.curve(points, x) });
  const times = w => w.by != null ? ' \u00d7 ' + inputName(w.scaleBy) + ' (' + num(w.by) + ')' : '';
  const adds = l => 'This line adds ' + signed(l.value) + '.';
  /** Yes/no inputs whose name does not say what makes them true: the full condition, with the craft's own thresholds. */
  const WHEN = {
    'craft.recharging': n => 'the craft is recharging (energy share fell to ' + n('c:energyRetreat') + ' and has not climbed back to ' + n('c:energyResume') + ')',
    'craft.inDanger': n => 'an enemy is within ' + n('c:safeDistance') + ' u and own shield share is ' + n('c:lowShield') + ' or lower',
    'craft.preservationNeeded': n => 'the craft is recharging, or an enemy is within ' + n('c:safeDistance') + ' u while own shield share is ' + n('c:lowShield') + ' or lower, or it is inside the danger zone of another craft fired at in the last ' + n('c:dangerShotSeconds') + ' s, or in or heading into a Reactor Bloom zone',
    'craft.inDangerZone': n => 'the craft is inside the large danger zone of another craft, one in Reactor Bloom included, that was fired at in the last ' + n('c:dangerShotSeconds') + ' s',
    'craft.bloomImminent': () => 'another craft in Reactor Bloom has the craft inside its large danger zone, or the current path crosses that zone',
    'craft.inBloomZone': () => 'the craft is inside the large danger zone of another craft in Reactor Bloom',
    'craft.pathIntoBloom': () => 'the craft is outside every Reactor Bloom zone, but its current path crosses one',
    'craft.explosionThreat': n => 'the craft is inside the danger zone of a craft fired at in the last ' + n('c:dangerShotSeconds') + ' s, or in or heading into a Reactor Bloom zone',
    'craft.energyLow': n => 'energy share is below ' + n('c:energyRetreat'),
    'craft.powerOffWhileRecharging': n => 'the craft is recharging (energy share fell to ' + n('c:energyRetreat') + ' and has not climbed back to ' + n('c:energyResume') +
      '), a switched on, free weapon or shield has an energy upkeep, and no enemy is within ' + n('c:safeDistance') + ' u',
    'craft.lingeringScouted': () => 'no enemy is in the radius, and both the craft and where it is heading are inside a scouted safe area',
    'craft.canHuntRival': n => 'there is more than one shot of energy, energy share is at least ' + n('p:concernEnergy') + ', an enemy has at least ' +
      n('p:rivalRangeFraction') + ' of own range and costs no more than ' + n('p:rivalCostRatio') + ' of own cost divided by caution, and enemy cost against allied cost times caution is below ' + n('p:direCostBalance'),
  };
  const WHY = {
    none: (l, w) => ({ rule: 'Scored for each object in: ' + setName(w.query) + '.', here: 'No object counts now. ' + adds(l) }),
    flat: (l, w) => ({ rule: 'Yes/no rule: ' + signed(w.rule) + (w.scaleBy ? ' \u00d7 ' + inputName(w.scaleBy) : '') + ' when it is ' + (w.not ? 'not ' : '') + 'true that: ' + (w.when || inputName(w.input)) + '.',
      here: 'This is ' + (w.truth ? 'true' : 'false') + (l.na ? ', so the factor does not apply.' : times(w) + '. ' + adds(l)) }),
    perObject: (l, w) => ({ rule: signed(w.rule) + (w.scaleBy ? ' \u00d7 ' + inputName(w.scaleBy) : '') + ' for each object in: ' + setName(w.query) + '.',
      here: w.who + ' is ' + num(w.x) + ' u from ' + w.from + (w.query === 'dangerZonesContainingPoint' ? '; its large danger zone reaches ' + num(w.zone) + ' u' : '') + times(w) + '. ' + adds(l) }),
    countZero: (l, w) => ({ rule: signed(w.rule) + ' when there is nothing in: ' + setName(w.query) + (w.within != null ? ', within ' + num(w.within) + ' u of ' + w.from : '') + '.',
      here: (w.found ? 'Found ' + w.found + '. ' : 'None was found. ') + adds(l) }),
    curve: (l, w) => ({ rule: 'A value read from a curve over the distance in u from ' + w.from + ' to each object in: ' + setName(w.query) + '. Zero values are left out.',
      here: w.who + ': ' + reading(w.points, w.x) + '. ' + adds(l), curve: curveAt(w.points, w.x) }),
    areaCurve: (l, w) => ({ rule: 'A value read from a curve over the distance from ' + w.from + ' to the border of each area in: ' + setName(w.query) + ' (negative is inside), times the marker value. Only the strongest area counts.' + (w.inside ? ' This factor measures from outside only.' : ''),
      here: w.inside ? 'Strictly inside marker ' + w.who + ', so the distance to the border does not count. ' + adds(l)
        : 'Marker ' + w.who + ' (radius ' + num(w.range) + ' u): ' + reading(w.points, w.x) + '; times marker value ' + num(w.scale) + '. ' + adds(l), curve: curveAt(w.points, w.x) }),
    curveOf: (l, w) => Object.assign({ rule: 'A value read from a curve over: ' + inputName(w.input) + (w.scaleBy ? ', then \u00d7 ' + inputName(w.scaleBy) : '') + '.' },
      w.x == null ? { here: 'There is no value to read' + (l.na ? ', so the factor does not apply.' : ', so a fixed value is used. ' + adds(l)) }
        : { here: reading(w.points, w.x) + times(w) + '. ' + adds(l), curve: curveAt(w.points, w.x) }),
    valueFrom: (l, w) => ({ rule: 'A number times a fixed scale' + (w.scaleBy ? ' and ' + inputName(w.scaleBy) : '') + ': ' + inputName(w.input) + '.',
      here: num(w.x) + ' \u00d7 ' + num(w.scale) + times(w) + '. ' + adds(l) }),
    bestOf: (l, w) => ({ rule: 'Every object in "' + setName(w.query) + '" is scored with all the factors of this rule; only the lines of the highest total count (they follow this line).',
      here: w.who + ' scores highest of ' + w.totals.length + '.', list: w.totals.map(x => ({ label: x.id, value: signed(x.total), best: x.id === w.who })) }),
    curveOfEach: (l, w) => ({ rule: 'For each object in "' + setName(w.query) + '": a value read from a curve over: ' + inputName(w.input) + (w.scaleBy ? ', then \u00d7 ' + inputName(w.scaleBy) : '') + '.',
      here: w.who + ': ' + reading(w.points, w.x) + times(w) + '. ' + adds(l), curve: curveAt(w.points, w.x) }),
    cap: (l, w) => ({ rule: 'One factor may add or subtract at most ' + num(w.limit) + ' in total.',
      here: 'The lines of this factor summed to ' + signed(w.raw) + ', so this correction brings them to ' + signed(Math.sign(w.raw) * w.limit) + '.' }),
    impulse: (l, w) => ({ rule: 'Every goal and task gets a random amount from \u2212' + num(w.range) + ' to +' + num(w.range) + ' (the impulsiveness of the craft). Sample points and targets get none.',
      here: 'Drawn when this decision was made: ' + signed(l.value) + '.' }),
    fixed: l => ({ rule: l.id === 'noWeapon' ? 'This is a weapon task and the craft has no weapon group, so it gets a fixed penalty.'
      : 'The task found nothing to act on, so it gets a fixed penalty.', here: adds(l) })
  };

  /** One contribution line in words: { rule, here, curve?: { points, x, y }, list? }. A weighted factor says so in the rule.
      unknown: true when the kind has no explanation. */
  function explain(line) {
    const why = line.why;
    if (!why || !Object.prototype.hasOwnProperty.call(WHY, why.kind)) return { rule: 'No explanation is recorded for this line.', here: adds(line), unknown: true };
    const out = WHY[why.kind](line, why);
    if (why.weight != null) out.rule += ' The result is then multiplied by the weight of the factor, ' + num(why.weight) + '.';
    if (why.waived) out.rule += ' A penalty from this factor does not count now, because it is true that: ' + (inputName(why.waived)) + '.';
    return out;
  }

  // ---------- stored decisions and the next one ----------
  const fixed = v => v.toFixed(2);   // math
  const scored = (name, score) => name + ' ' + fixed(score);

  /** Why a stored decision came out as it did: { title, goal: { name, total, lines } | null, beaten: [text], task: { name, score, lines } | null,
      others: [text] }. beaten: the other eligible goals; others: the tasks of the winning goal that were not placed. */
  function decisionSummary(trace) {
    const v = describeTrace(trace), goal = v.goals.find(g => g.winner) || null, task = v.tasks.find(t => t.status === 'placed') || null;
    return { goalId: goal && goal.id, taskId: task && task.id, goalName: goal && goal.name, title: !goal ? 'Nothing placed: no goal is eligible' : goal.name + (task ? ' \u2192 ' + task.name : ': no task placed'),
      goal: goal && { name: goal.name, total: goal.total, lines: goal.lines },
      beaten: v.goals.filter(g => g !== goal && g.eligible).map(g => scored(g.name, g.total)),
      task: task && { name: task.name, score: task.score, lines: task.lines },
      others: v.tasks.filter(t => t !== task).map(t => scored(t.name, t.score) + (t.reason ? ' (' + t.reason + ')' : '')) };
  }

  /** Stored decisions and task endings of a craft, newest first: { kind: 'decision', tick, time, text, trace } and
      { kind: 'ended', tick, time, text, record }. Within one tick a replaced task is above the decisions (they or a later order replaced it),
      any other ending below them (the upkeep of a tick runs before the thinking). */
  function historyRows(craft, world) {
    const m = craft.mind;
    if (!m) return [];
    const RANK = r => r.kind === 'decision' ? 1 : r.record.reason === 'replaced' ? 2 : 0;   // math
    const decisions = m.traces.map(t => { const s = decisionSummary(t);
      return { kind: 'decision', tick: t.tick, time: t.time, text: s.title + (s.task ? ' (' + fixed(s.task.score) + ')' : ''), trace: t }; });
    const ends = m.ended.map(e => ({ kind: 'ended', tick: e.tick, time: e.tick * world.dt, record: e,
      text: nameIn('tasks', e.taskId) + (e.component.includes(':') ? ' (' + e.component.split(':')[1] + ')' : '') + ' ended: ' + e.reason }));
    return decisions.reverse().concat(ends.reverse()).sort((a, b) => b.tick - a.tick || RANK(b) - RANK(a));
  }

  /** The chosen past decision while the craft still stores it, else null (the view is live again). */
  const heldTrace = (craft, trace) => trace && craft && craft.mind && craft.mind.traces.includes(trace) ? trace : null;

  /** When the craft thinks next: { seconds, fraction (of its cycle still to go) }, or { reason } when it will not (DECISIONS D29, D14). */
  function nextThink(craft, world) {
    if (craft.condition === 'destroyed') return { reason: 'destroyed' };
    if (craft.aboard) return { reason: 'aboard' };
    if (!STS.sim.canThink(craft)) return { reason: 'disabled' };
    if (STS.sim.isOffline(world, craft)) return { reason: 'offline' };
    if (!craft.mind || !craft.think) return { reason: 'not scheduled' };
    const left = Math.max(0, craft.think.nextTick - world.tick), cycle = Math.max(1, Math.round(craft.thinkCycle / world.dt));
    return { seconds: left * world.dt, fraction: Math.min(1, left / cycle) };
  }

  // ---------- the decision panel: categories, the decision sentence, markers, queues and "what could change it" ----------
  const goalCategory = id => { const d = mind.data().goals[id]; return d && d.category || ''; };
  const taskCategory = id => { const d = mind.data().tasks[id]; return d && d.category || ''; };
  const componentCategory = c => mind.data().componentCategory[String(c).split(':')[0]] || '';
  const categoryName = id => mind.data().categories[id] || '';
  const at = p => '(' + Math.round(p[0]) + ', ' + Math.round(p[1]) + ')';

  function payloadText(p) {
    if (!p) return '';
    if (p.kind === 'marker') return (p.markerType ? nameIn('markerTypes', p.markerType) + ' \u2192 ' : '') + (p.point ? at(p.point) : p.targetId != null ? p.targetId : '');
    if (p.point) return at(p.point);
    if (p.targetId != null) return String(p.targetId);
    if (p.componentIds) return p.componentIds.join(', ') + (p.mode ? ' ' + p.mode : '');
    return '';
  }

  /** A weapon group with the name of its device, "G1 \u00b7 C1 Cannon"; the id alone when the craft has no such group. */
  function groupLabel(craft, id) {
    const g = mind.groupsOf(craft).find(x => x.id === id);
    if (!g) return id;
    const names = g.devices.map(d => { const def = (g.weapon ? STS.data.weapons : STS.data.devices)[d.type]; return def && def.name || d.type; });
    return id + ' \u00b7 ' + [...new Set(names)].map(n => { const k = names.filter(x => x === n).length; return (k > 1 ? k + '\u00d7 ' : '') + n; }).join(', ');
  }
  const whatKind = p => !p ? 'Target' : p.kind === 'marker' ? 'Marker' : p.point ? 'Point' : p.targetId == null && p.componentIds ? 'Parts' : 'Target';

  /** A decision in short: { text (one line), goal: { name, score } | null, task: { name, score, groupId } | null, what: { label, text },
      others: [text] (the tasks of the winning goal that were not placed), goalCategory, taskCategory }. */
  function decisionLine(trace) {
    const v = describeTrace(trace), goal = v.goals.find(g => g.winner), task = v.tasks.find(t => t.status === 'placed');
    const placed = task && trace.placed, payload = placed && placed.payload, what = payloadText(payload), groupId = placed && placed.groupId || null;
    const name = task && nameIn('tasks', task.id);
    const text = !goal ? 'nothing placed: no goal is eligible' : !task ? 'nothing placed: ' + goal.name
      : name + (groupId ? ' \u00b7 ' + groupId : '') + (what ? ' \u2192 ' + what : '');
    return { text, goal: goal ? { name: goal.name, score: goal.total } : null, task: task ? { name, score: task.score, groupId } : null,
      what: { label: whatKind(payload), text: what }, others: v.tasks.filter(t => t !== task).map(t => t.name + ' ' + fixed(t.score) + (t.status === 'vetoed' ? ' (vetoed)' : '')),
      goalCategory: goal ? goalCategory(goal.id) : '', taskCategory: task ? taskCategory(task.id) : '' };
  }

  /** The line under a task that says which point or candidate was chosen; it is not part of the task score. */
  function bestItem(trace, key) {
    const t = taskByKey(trace, key), plan = t && t.plan, it = plan && plan.items.find(i => i.id === plan.bestId);
    if (!it || plan.kind === 'parts') return null;
    return { text: 'Best ' + (plan.kind === 'points' ? 'point ' : 'candidate ') + it.id + ' = ' + it.score.toFixed(2) + ' (picks the ' + (plan.kind === 'points' ? 'point' : 'target') + ', not part of the score)', value: it.score };   // math
  }

  /** The craft's team markers that reach into its evaluation radius. */
  function markerRows(world, craft) {
    const radius = craft.mind.settings.evaluationRadius;
    return world.markers.filter(m => m.side === craft.team && world.tick < m.deadlineTick).map(m => ({ m, d: m.onCraft ? 0 : mind.borderDistance([craft.x, craft.y], m) }))
      .filter(x => x.m.onCraft || x.d <= radius).map(({ m, d }) => ({ name: m.id + ' ' + mind.markerName(m),
        meta: 'by ' + m.craftId + ', value ' + m.value + ', range ' + Math.round(m.range) + ' u, assignees: ' + (m.assignees.join(', ') || 'none'),
        where: m.onCraft ? 'on its craft' : d <= 0 ? 'inside' : Math.round(d) + ' u to border', left: ((m.deadlineTick - world.tick) * world.dt).toFixed(1) + ' s left' }));
  }

  /** The actions a queued or ended task ordered, equal ones once; never the task's name. */
  function actionText(world, craft, task) {
    const texts = [...new Set(Object.values(task.orders || {}).map(o => STS.sim.orderText(world, craft, o)))];
    if (texts.length) return texts.join(', ');
    const p = task.payload, what = payloadText(p);
    return p && p.kind === 'hold' ? 'Hold position' : 'No action yet' + (what ? ' \u2192 ' + what : '');
  }

  /** One card per component that has or had tasks: { label, category, live: [], ended: [] (last 5) }. */
  function queueCards(world, craft) {
    const q = craft.mind.tasks, ids = new Set(['hull', 'marker', ...mind.groupsOf(craft).map(g => 'weaponGroup:' + g.id), ...Object.keys(q)]);
    return [...ids].map(c => ({ label: c.startsWith('weaponGroup:') ? groupLabel(craft, c.split(':')[1]) : c, category: componentCategory(c),
      live: (q[c] || []).map((i, n) => ({ n: n + 1, action: actionText(world, craft, i), cancel: i.cancelWhen.map(x => catalogued('cancels', x.id)).join(', '),
        state: i.started ? 'running' : 'waiting', left: ((i.deadlineTick - world.tick) * world.dt).toFixed(1) + ' s left' })),
      ended: craft.mind.ended.filter(e => e.component === c).slice(-5).reverse().map(e => ({ action: actionText(world, craft, e), reason: 'ended: ' + e.reason, time: 'at ' + (e.tick * world.dt).toFixed(1) + ' s' })) }));   // math
  }

  /** What could change a score, from the factor definitions: [{ sign, label, note, now }]. lines: those of the shown decision. */
  function criteria(factors, lines) {
    return (factors || []).map(f => {
      const values = f.points ? f.points.map(p => p[1]) : f.factors ? [] : [f.value != null ? f.value : f.scale != null ? f.scale : 0];
      const up = values.some(v => v > 0), down = values.some(v => v < 0);
      const mine = (lines || []).filter(l => (l.id === f.id || String(l.id).startsWith(f.id + '.')) && !l.na);
      return { sign: up && !down ? 1 : down && !up ? -1 : 0, label: f.label, note: f.input ? (f.not ? 'not: ' : '') + inputName(f.input) : f.query ? setName(f.query) : '',
        now: !lines ? '' : mine.length ? 'now ' + signed(sumOf(mine)) : 'not now' };
    });
  }

  Object.assign(mind, { factorWhen: WHEN, groupLabel, goalCategory, taskCategory, componentCategory, categoryName, decisionLine, bestItem, markerRows, queueCards, criteria });
  Object.assign(mind, { decisionSummary, historyRows, heldTrace, nextThink, explainFactor, describeTrace, describeRole, describeQueues, describeMarkers, mapItems, pointDetails, ranked, explain });
})(typeof globalThis !== 'undefined' ? globalThis : window);
