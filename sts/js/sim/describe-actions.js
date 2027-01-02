/* What a craft is doing, as plain rows for the inspector (docs/ed/ACTIONS.md, D32): every task of its queues, each followed
   by the actions it owns, then the manual actions. describeActions only reads. cancelListed is the Cancel button of a row. */
(function (root) {
  'use strict';
  const STS = root.STS = root.STS || {}, sim = STS.sim = STS.sim || {};

  const TYPES = { move: 'Move', jump: 'Jump', keepDistance: 'Keep distance', shoot: 'Shoot', shootAtDistance: 'Shoot at distance', shootAtHitChance: 'Shoot at hit chance',
    shootTimes: 'Shoot N times', shootUntilHits: 'Shoot until N hits', transfer: 'Transfer', transferAmount: 'Transfer amount',
    switchOn: 'Switch on', switchOff: 'Switch off', switchPreset: 'Switch preset', takeIn: 'Take in', deploy: 'Deploy', placeMarker: 'Place marker', placeTeamMarker: 'Team marker', assignMarker: 'Assign to marker', clearMarker: 'Clear marker', modifyMarker: 'Change marker' };
  const count = (n, word) => n + ' ' + word + (n === 1 ? '' : 's');
  const point = (x, y) => 'point ' + Math.round(x) + ', ' + Math.round(y);
  const markerName = type => { const m = STS.mind.data().markerTypes[type]; return m ? m.name : type; };

  /** slot -> the name of the component in it. */
  function slotNames(world, craft) {
    const names = { move: 'Engines', power: 'Power', preset: 'Hull', marker: 'Marker', teamMarker: 'Marker' };
    for (const type of ['shoot', 'transfer', 'takeIn']) for (const r of sim.actions.assignees(world, craft, type)) names[r.slot] = r.label;
    return names;
  }

  function partNames(craft, names, ids) {
    const of = kind => sim.powerParts(craft).filter(p => p.kind === kind).map(p => p.id);
    const shields = of('shield'), hangars = of('hangar');
    const numbered = (list, name, id) => (list.includes(id) ? name + ' ' + (list.indexOf(id) + 1) : null);
    return ids.map(id => names['weapon:' + id] || names['converter:' + id] || numbered(shields, 'Shield', id) || numbered(hangars, 'Hangar', id) || id).join(', ');
  }

  /** The assignee of a task's component. */
  function componentName(craft, names, component) {
    if (component === 'hull') return names.move;
    const g = component.startsWith('weaponGroup:') && STS.mind.groupsOf(craft).find(x => 'weaponGroup:' + x.id === component);
    return g ? g.devices.map(d => names[g.kind + ':' + d.id]).join(', ') : names[component] || component;
  }

  function taskTarget(craft, names, p) {
    if (p.targetId != null && p.kind !== 'marker') return p.targetId;
    if (p.kind === 'power') return partNames(craft, names, p.componentIds);
    if (p.kind === 'marker') return markerName(p.markerType) + (p.point ? ' at ' + point(p.point[0], p.point[1]) : ' on ' + p.targetId);
    return p.point ? point(p.point[0], p.point[1]) : '';
  }

  /** An ordered action with its parameters, "Keep distance (391) \u2192 e1". */
  function orderText(world, craft, order) {
    const p = order.params;
    const value = order.type === 'move' || order.type === 'jump' || order.type === 'deploy' ? point(p.x, p.y)
      : p.distance != null ? Math.round(p.distance) : p.hitChance != null ? Math.round(p.hitChance) + '%'
      : p.times != null ? count(p.times, 'shot') : p.hits != null ? count(p.hits, 'hit') : p.amount != null ? Math.round(p.amount) + ' energy'
      : p.partIds ? partNames(craft, slotNames(world, craft), p.partIds)
      : p.preset != null ? 'Preset ' + (p.preset + 1)
      : order.type === 'placeMarker' ? markerName(p.markerType) + (p.x != null ? ' at ' + point(p.x, p.y) : ' on ' + p.targetId) : p.markerId != null ? p.markerId : '';
    const target = p.targetId != null && order.type !== 'placeMarker' ? ' \u2192 ' + p.targetId : '';
    return (TYPES[order.type] || order.type) + (value === '' ? '' : ' (' + value + ')') + target;
  }

  function taskRow(craft, names, inst, head) {
    const def = STS.mind.data().tasks[inst.taskId], hits = inst.cancelWhen.find(c => c.id === 'hitsByGroup');
    return { key: 'task:' + inst.uid, kind: 'task', uid: inst.uid, owner: null, type: def && def.name || inst.taskId,
      assignee: componentName(craft, names, inst.component), target: taskTarget(craft, names, inst.payload),
      state: !head ? 'queued' : inst.started ? 'running' : 'waiting', progress: hits ? inst.hits + '/' + hits.n + ' hits' : '' };
  }

  const hangarIn = (craft, slot) => craft.hangars.find(h => 'hangar:' + h.id === slot);

  /** The target and progress of a hangar order. The list, the points and the cycle are the hangar's (hangar.js). */
  function hangarText(world, h) {
    const list = h.targets.join(', '), target = h.mode === 'deploy' ? list + ' at ' + point(h.at.x, h.at.y) : list;
    const points = h.targets.filter(id => h.points[id]).map(id => id + ' ' + Math.round(h.points[id]) + '/' + Math.round(world.byId.get(id).hullDef.integrity) + ' points');
    const now = h.state === 'working' ? 'cycle ' + Math.ceil(h.cycleLeft) + ' s' : h.state === 'noEnergy' ? 'no energy'
      : h.state !== 'waiting' ? '' : h.mode === 'deploy' ? 'position out of range' : 'nothing in range that fits';
    return { target, progress: [...points, now].filter(Boolean).join(', ') };
  }

  function actionRow(world, craft, names, a) {
    const p = a.params, got = a.progress;
    let target = p.targetId != null && a.type !== 'placeMarker' ? p.targetId : '', progress = '';
    if (a.type === 'move' || a.type === 'jump') target = point(p.x, p.y);
    else if (a.type === 'takeIn' || a.type === 'deploy') ({ target, progress } = hangarText(world, hangarIn(craft, a.slot)));
    else if (p.partIds) target = partNames(craft, names, p.partIds);
    else if (p.preset != null) target = 'Preset ' + (p.preset + 1);
    else if (a.type === 'placeMarker') target = markerName(p.markerType) + (p.x != null ? ' at ' + point(p.x, p.y) : ' on ' + p.targetId);
    else if (p.markerId != null) target = p.markerId;
    else if (a.type === 'placeTeamMarker') progress = '';
    else if (a.type === 'keepDistance') { const t = world.byId.get(p.targetId); progress = 'now ' + Math.round(Math.hypot(t.x - craft.x, t.y - craft.y)); }
    else if (a.type === 'shootTimes') progress = got.shots + '/' + p.times + ' shots';
    else if (a.type === 'shootUntilHits') progress = got.hits + '/' + p.hits + ' hits';
    else if (a.type === 'transferAmount') progress = Math.round(got.given) + '/' + Math.round(p.amount) + ' energy';
    else if (a.type === 'transfer') progress = Math.round(got.given) + ' energy given';
    else progress = count(got.shots, 'shot') + ', ' + count(got.hits, 'hit');
    const limit = a.type === 'shootAtDistance' || a.type === 'keepDistance' ? ' ' + Math.round(p.distance) : a.type === 'shootAtHitChance' ? ' ' + Math.round(p.hitChance) + '%' : '';
    return { key: 'action:' + a.uid, kind: 'action', uid: a.uid, owner: a.owner, type: (TYPES[a.type] || a.type) + limit,
      assignee: names[a.slot] || names[a.slot.split(':')[0] === 'markerEdit' ? 'marker' : a.slot] || a.slot, target, state: a.state, progress };
  }

  /** The rows of a craft, or null when there is no list (debug mode off, or no craft). A row is
      { key, kind: 'task' | 'action', uid, owner, type, assignee, target, state, progress, cancel }.
      owner is the task of an action (null: manual); cancel says whether the row has a Cancel button (tasks and manual actions). */
  function describeActions(world, craft, debug) {
    if (!debug || !craft) return null;
    if (craft.condition === 'destroyed') return [];
    const names = slotNames(world, craft), actions = craft.actions, rows = [];
    for (const queue of Object.values(craft.mind ? craft.mind.tasks : {})) queue.forEach((inst, i) => {
      rows.push(taskRow(craft, names, inst, i === 0), ...actions.filter(a => a.owner === inst.uid).map(a => actionRow(world, craft, names, a)));
    });
    rows.push(...actions.filter(a => a.owner == null).map(a => actionRow(world, craft, names, a)));
    return rows.map(r => Object.assign(r, { cancel: r.kind === 'task' || r.owner == null }));
  }

  /** Cancel the task or manual action of a row. A task takes its actions with it and the next queued one may start. Returns { ok, reason? }. */
  function cancelListed(world, craftId, kind, uid) {
    if (kind === 'action') return sim.actions.cancel(world, craftId, uid);
    const craft = world.byId.get(craftId);
    const inst = craft && craft.mind && Object.values(craft.mind.tasks).flat().find(x => x.uid === uid);
    if (!inst) return { ok: false, reason: craft ? 'unknown task' : 'unknown craft' };
    STS.mind.endTask(world, craft, inst, 'cancelled');
    return { ok: true };
  }

  // ---------- the command table on a target ship (D30) ----------
  const COLUMNS = ['keepDistance', 'placeTeamMarker', 'shoot', 'shootAtDistance', 'shootAtHitChance', 'shootTimes', 'shootUntilHits', 'transfer', 'transferAmount'];
  const COLUMN_NAMES = { transferAmount: 'Transfer N energy' };       // else the name the task list uses
  // The columns that ask for a number: the param, what the field is called, and its default now. Distance is rounded up and hit chance
  // down, so that the default does not make the weapon wait at once.
  const FIELDS = {
    keepDistance: { param: 'distance', label: 'Distance', value: i => Math.max(1, Math.ceil(i.distance)) },
    shootAtDistance: { param: 'distance', label: 'Distance', value: i => Math.max(1, Math.ceil(i.distance)) },
    shootAtHitChance: { param: 'hitChance', label: 'Hit chance %', value: i => Math.floor(i.chance) },
    shootTimes: { param: 'times', label: 'Shots', value: () => 1 },
    shootUntilHits: { param: 'hits', label: 'Hits', value: () => 1 },
    transferAmount: { param: 'amount', label: 'Energy', value: (i, t) => Math.max(1, Math.ceil(t.energyMax - t.energy)) },
  };

  /** What a cell tells about the component in `slot` and the target. */
  function cellInfo(world, craft, target, slot) {
    const distance = Math.hypot(target.x - craft.x, target.y - craft.y);
    const w = craft.weapons.find(x => 'weapon:' + x.id === slot), v = craft.converters.find(x => 'converter:' + x.id === slot);
    if (w) { const o = sim.shotOdds(world, craft, w, target); return { distance, chance: o.chance, inRange: o.inRange }; }
    if (!v) return { distance };
    const range = STS.data.devices[v.type].range;
    return { distance, range, inRange: distance <= range, energy: target.energyMax > 0 ? 100 * target.energy / target.energyMax : 0 };
  }

  /** The weapon groups that hold several weapons: [{ slot: 'group:G1', id, slots: [weapon slots] }]. */
  const sharedGroups = craft => STS.mind.groupsOf(craft).filter(g => g.kind === 'weapon' && g.devices.length > 1)
    .map(g => ({ slot: 'group:' + g.id, id: g.id, slots: g.devices.map(d => 'weapon:' + d.id) }));

  /** Such a group is one row of the command table. A cell is open when any of its weapons can take the order,
      and shows the weapon with the best chance. */
  function mergeGroups(craft, rows, cells) {
    let out = [...rows.values()];
    for (const g of sharedGroups(craft)) {
      const members = g.slots.filter(s => cells[s]);
      if (!members.length) continue;
      const row = { slot: g.slot, label: g.id + ': ' + members.map(s => rows.get(s).label).join(', ') };
      cells[g.slot] = {};
      for (const type of new Set(members.flatMap(s => Object.keys(cells[s])))) {
        const all = members.map(s => cells[s][type]).filter(Boolean);
        const open = all.filter(x => x.available);
        cells[g.slot][type] = (open.length ? open : all).reduce((a, b) => (b.info.chance > a.info.chance ? b : a));
      }
      const at = out.findIndex(r => members.includes(r.slot));
      out.splice(at, 0, row);
      out = out.filter(r => !members.includes(r.slot));
      for (const s of members) delete cells[s];
    }
    return out;
  }

  /** What a Take in cell tells: whether the target is in reach, and what choosing it would do to the hangar's order. */
  function takeInCell(world, craft, target, slot) {
    const h = hangarIn(craft, slot), distance = Math.hypot(target.x - craft.x, target.y - craft.y);
    const range = STS.data.devices[h.type].range + target.radius, inRange = distance <= range + 1e-9;   // math
    const size = target.hullDef.integrity, free = sim.hangarFree(world, h), listed = h.mode === 'takeIn' ? h.targets.length : 0;
    const effect = h.mode === 'deploy' ? 'replaces Deploy' : size > free ? 'no room: ' + Math.round(size) + ' needed, ' + Math.round(free) + ' free'
      : listed ? 'add to list of ' + listed : 'take in';
    return { info: { distance, range, inRange }, lines: [Math.round(distance) + ' / ' + Math.round(range) + (inRange ? ' in range' : ' out of range'), effect] };
  }

  /** The hangar rows of the target table: one per hangar, one column. Choosing a craft adds it to that hangar's list. */
  function addHangars(world, craft, target, columns, rows, cells) {
    const found = sim.actions.assignees(world, craft, 'takeIn');
    if (!found.length) return;
    columns.push({ type: 'takeIn', label: TYPES.takeIn, field: null });
    for (const r of found) {
      const h = hangarIn(craft, r.slot);
      const reason = r.reason || sim.actions.takeInRefusal(world, craft, target.id)
        || (h.mode === 'takeIn' && h.targets.includes(target.id) ? 'already listed' : null);
      const cell = takeInCell(world, craft, target, r.slot);
      rows.push({ slot: r.slot, label: r.label });
      cells[r.slot] = { takeIn: { available: !reason, reason, info: cell.info, value: null, lines: reason ? null : cell.lines } };
    }
  }

  /** The table for ordering `craftId` against `targetId`, or null when there is none (debug mode off, the same craft, either one
      destroyed: nothing can be ordered on a wreck, and it cannot be taken in).
      { columns: [{ type, label, field }], rows: [{ slot, label }], cells: { slot: { type: cell } } }. A cell that does not apply is missing;
      else { available, reason, info, value } where value is the default of the column's number. Only reads. */
  function targetMenu(world, craftId, targetId, debug) {
    const craft = world.byId.get(craftId), target = world.byId.get(targetId);
    if (!debug || !craft || !target || craft === target || craft.condition === 'destroyed' || target.condition === 'destroyed' || target.aboard) return null;
    const rows = new Map(), cells = {};
    const columns = COLUMNS.map(type => {
      const field = FIELDS[type];
      for (const r of sim.actions.assignees(world, craft, type)) {
        if (!rows.has(r.slot)) { rows.set(r.slot, { slot: r.slot, label: r.label }); cells[r.slot] = {}; }
        const info = cellInfo(world, craft, target, r.slot);
        const reason = r.reason || (type === 'placeTeamMarker' && target.team !== craft.team ? 'it is not an ally' : null);
        cells[r.slot][type] = { available: !reason, reason, info, value: field ? field.value(info, target) : null };
      }
      return { type, label: COLUMN_NAMES[type] || TYPES[type], field: field ? field.label : null };
    });
    const table = mergeGroups(craft, rows, cells), own = world.markers.filter(m => STS.mind.editableMarker(world, craft, m.id));
    if (own.length) {                  // one row per marker the craft is assigned to: the other ship can be assigned to it too
      const at = columns.findIndex(c => c.type === 'placeTeamMarker') + 1;
      columns.splice(at, 0, { type: 'assignMarker', label: 'Assign to marker', field: null });
      const after = table.findIndex(r => r.slot === 'teamMarker') + 1;
      table.splice(after, 0, ...own.map(m => {
        const slot = 'assign:' + m.id, reason = target.team !== craft.team ? 'it is not an ally' : m.assignees.includes(target.id) ? 'already assigned' : null;
        cells[slot] = { assignMarker: { available: !reason, reason, info: cellInfo(world, craft, target, slot), value: null } };
        return { slot, label: STS.mind.markerName(m) + (m.number ? '' : ' ' + m.id) };
      }));
    }
    addHangars(world, craft, target, columns, table, cells);
    return { columns, rows: table, cells };
  }

  /** A cell was chosen: the manual action of that type on that component only. Returns { ok, action?, reason? }. */
  function chooseTarget(world, craftId, targetId, slot, type, value, debug) {
    const menu = targetMenu(world, craftId, targetId, debug), cell = menu && menu.cells[slot] && menu.cells[slot][type];
    if (!cell) return { ok: false, reason: 'not possible' };
    if (!cell.available) return { ok: false, reason: cell.reason };
    if (type === 'assignMarker') return sim.actions.set(world, craftId, { type, params: { markerId: slot.slice('assign:'.length), assigneeId: targetId } });
    if (type === 'takeIn') return sim.actions.set(world, craftId, { type, slot, params: { targetIds: [targetId] } });
    const params = { targetId };
    if (FIELDS[type]) params[FIELDS[type].param] = value;
    const group = sharedGroups(world.byId.get(craftId)).find(g => g.slot === slot);
    if (!group) return sim.actions.set(world, craftId, { type, slot, params });
    const results = group.slots.map(s => sim.actions.set(world, craftId, { type, slot: s, params: Object.assign({}, params) }));
    return results.find(r => r.ok) || results[0];
  }

  // ---------- the menus on empty space and on the own ship (D34) ----------
  // Same table shape as targetMenu, plus title (the corner cell) and name (the dialog's label). A cell may give its own `lines`.
  const commanded = (world, craftId, debug) => {
    const c = debug && world.byId.get(craftId);
    return c && c.condition !== 'destroyed' ? c : null;
  };
  const clamp = (v, max) => Math.max(0, Math.min(max, v));

  /** The Deploy here rows: one per hangar. A cell's `options` are the craft aboard that hangar, and All when there are several; choosing
      one adds it to the deploy order at this point (actions.js: the newest point counts for the whole list). */
  function addDeploy(world, craft, spot, columns, rows, cells) {
    const found = sim.actions.assignees(world, craft, 'deploy');
    if (!found.length) return;
    columns.push({ type: 'deploy', label: 'Deploy here', field: 'Craft' });
    const distance = Math.hypot(spot.x - craft.x, spot.y - craft.y);
    for (const r of found) {
      const h = hangarIn(craft, r.slot), reason = r.reason || (h.stored.length ? null : 'nothing aboard');
      const listed = id => h.mode === 'deploy' && h.targets.includes(id);
      const cargo = h.stored.map(id => {
        const t = world.byId.get(id), reach = STS.data.devices[h.type].range + t.radius;
        const inRange = distance <= reach + 1e-9;                                          // math
        const notes = [listed(id) && 'listed', !inRange && 'out of range'].filter(Boolean);
        return { value: id, inRange, label: [id + ' ' + t.hullDef.name, ...notes].join(', ') };
      });
      const near = cargo.filter(x => x.inRange).length;
      const range = near === cargo.length ? 'in range' : near ? 'in range for ' + near + ' of ' + cargo.length : 'out of range';
      const effect = h.mode === 'takeIn' ? 'replaces Take in' : h.mode === 'deploy' ? 'moves Deploy of ' + h.targets.length + ' here'
        : cargo.length + ' aboard';
      const options = cargo.map(({ value, label }) => ({ value, label }));
      if (cargo.length > 1) options.push({ value: ALL_CARGO, label: 'All ' + cargo.length });
      rows.push({ slot: r.slot, label: r.label });
      cells[r.slot] = { deploy: { available: !reason, reason, info: { distance }, value: null, options,
        lines: reason ? null : [Math.round(distance) + ' away, ' + range, effect] } };
    }
  }
  const ALL_CARGO = '*';

  /** The table for a point of the map, or null when there is none (debug mode off, no craft, destroyed, no point). The craft's row:
      Move here, Jump here, Place marker (its column lists the implemented marker types); a row per hangar: Deploy here.
      `point` is the clicked point, clamped to the map. */
  function spaceMenu(world, craftId, at, debug) {
    const craft = commanded(world, craftId, debug);
    if (!craft || !at || !Number.isFinite(at.x) || !Number.isFinite(at.y)) return null;
    const spot = { x: clamp(at.x, world.width), y: clamp(at.y, world.height) };
    const info = { distance: Math.hypot(spot.x - craft.x, spot.y - craft.y) };
    const options = Object.entries(STS.mind.data().markerTypes).filter(([, m]) => m.implemented && !m.onCraft).map(([value, m]) => ({ value, label: m.name }));
    const columns = [{ type: 'move', label: 'Move here', field: null }, { type: 'jump', label: 'Jump here', field: null },
      { type: 'placeMarker', label: 'Place marker', field: 'Marker', options }];
    const cells = { space: {} };
    for (const { type } of columns) {
      const r = sim.actions.assignees(world, craft, type)[0];
      const lines = r.available ? [type === 'move' ? Math.round(info.distance) + ' away' : 'choose a type'] : null;
      cells.space[type] = { available: r.available, reason: r.reason, info, value: null, lines };
    }
    const where = Math.round(spot.x) + ', ' + Math.round(spot.y);
    const rows = [{ slot: 'space', label: craft.id }];
    addDeploy(world, craft, spot, columns, rows, cells);
    return { title: craft.id + ' \u2192 ' + where, name: 'Orders for ' + craft.id + ' at ' + where, point: spot, columns, rows, cells };
  }

  /** A cell of spaceMenu was chosen. value: the marker type, or for Deploy here (with the hangar's slot) a cargo option.
      Returns { ok, action?, reason? }. */
  function chooseSpace(world, craftId, at, type, value, debug, slot = 'space') {
    const menu = spaceMenu(world, craftId, at, debug), cell = menu && menu.cells[slot] && menu.cells[slot][type];
    if (!cell) return { ok: false, reason: 'not possible' };
    if (!cell.available) return { ok: false, reason: cell.reason };
    const params = { x: menu.point.x, y: menu.point.y };
    if (type === 'deploy') {
      if (!cell.options.some(o => o.value === value)) return { ok: false, reason: 'not possible' };
      params.targetIds = value === ALL_CARGO ? hangarIn(world.byId.get(craftId), slot).stored.slice() : [value];
      return sim.actions.set(world, craftId, { type, slot, params });
    }
    if (type === 'placeMarker') params.markerType = value;
    return sim.actions.set(world, craftId, { type, params });
  }

  /** The power table of a craft, or null as above: one row per switchable part (the row's slot is the part id), Switch on and Switch off.
      A cell shows the state and upkeep of the part. While a switch runs every switch cell is disabled, "busy".
      A hangar's row has one more cell, Cancel order. */
  function selfMenu(world, craftId, debug) {
    const craft = commanded(world, craftId, debug);
    if (!craft) return null;
    const names = slotNames(world, craft), parts = sim.powerParts(craft), rows = [], cells = {};
    const columns = ['switchOn', 'switchOff'].map(type => ({ type, label: TYPES[type], field: null }));
    for (const part of parts) {
      rows.push({ slot: part.id, label: partNames(craft, names, [part.id]) });
      cells[part.id] = {};
      const state = part.busy ? 'switching' : part.off ? 'off' : 'on';
      const upkeep = 'upkeep ' + Math.round(part.upkeep * 100) / 100 + '/s';
      for (const { type } of columns) {
        const same = part.off === (type === 'switchOff');
        const held = part.busy && !(craft.power && craft.power.ids.includes(part.id));   // busy with the preset being applied
        const reason = held ? 'applying a preset' : craft.power ? 'busy' : same ? 'already ' + state : null;
        const first = reason === 'busy' ? 'busy, ' + state : reason || 'now ' + state;
        cells[part.id][type] = { available: !reason, reason, info: null, value: null, lines: [first, upkeep] };
      }
    }
    // a hangar's row also ends its order
    if (craft.hangars.length) {
      columns.push({ type: 'cancelHangar', label: 'Cancel order', field: null });
      for (const h of craft.hangars) {
        const order = craft.actions.find(a => a.slot === 'hangar:' + h.id), reason = order ? null : 'no order';
        cells[h.id].cancelHangar = { available: !!order, reason, info: null, value: null,
          lines: order ? [TYPES[order.type] + ', ' + h.targets.length + ' listed', 'cancel it'] : [reason] };
      }
    }
    // the hull row: Switch preset, then the debug commands, which are not actions of the craft
    const recorded = craft.powerPresets.some(Boolean), running = craft.presetRun;
    columns.push({ type: 'switchPreset', label: TYPES.switchPreset, field: 'Preset' });
    columns.push({ type: 'explode', label: 'Explode', field: null }, { type: 'bloom', label: 'Bloom', field: null });
    const blooming = craft.condition === 'bloom';
    rows.push({ slot: 'hull', label: 'Hull' });
    const held = craft.aboard ? 'it is aboard' : null, noBloom = held || (blooming ? 'already in bloom' : null);
    cells.hull = {
      switchPreset: { available: recorded, reason: recorded ? null : 'no preset recorded', info: null, value: null,
        options: craft.powerPresets.map((p, i) => ({ value: i, label: 'Preset ' + (i + 1) + (p ? '' : ' (empty)') })),
        lines: recorded ? [running ? 'applying Preset ' + (running.preset + 1) : 'choose a preset'] : ['no preset recorded'] },
      explode: { available: !held, reason: held, info: null, value: null, lines: [held || 'destroy now'] },
      bloom: { available: !noBloom, reason: noBloom, info: null, value: null, lines: [noBloom || 'reactor bloom'] }
    };
    return { title: craft.id + ' power', name: 'Power of ' + craft.id, empty: 'This craft has no part to switch.', columns, rows, cells };
  }

  /** A cell of selfMenu was chosen: switch that part only, or cancel that hangar's order. Returns { ok, action?, reason? }. */
  function chooseSelf(world, craftId, partId, type, debug, value) {
    const menu = selfMenu(world, craftId, debug), cell = menu && menu.cells[partId] && menu.cells[partId][type];
    if (!cell) return { ok: false, reason: 'not possible' };
    if (!cell.available) return { ok: false, reason: cell.reason };
    if (type === 'cancelHangar') {
      const order = world.byId.get(craftId).actions.find(a => a.slot === 'hangar:' + partId);
      return sim.actions.cancel(world, craftId, order.uid);
    }
    if (type === 'switchPreset') return sim.actions.set(world, craftId, { type, params: { preset: value } });
    if (partId === 'hull') return { ok: sim.debugHull(world, world.byId.get(craftId), type) };
    return sim.actions.set(world, craftId, { type, params: { partIds: [partId] } });
  }

  Object.assign(sim, { orderText, describeActions, cancelListed, targetMenu, chooseTarget, spaceMenu, chooseSpace, selfMenu, chooseSelf });
})(typeof globalThis !== 'undefined' ? globalThis : window);
