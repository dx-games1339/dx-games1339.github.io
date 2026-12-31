/* Role change (DECISIONS D19): who may order whom, and the change of a craft's role in a running battle.
   canOrder is the rule for orders between craft; changeRole does not ask it, so that the debug dropdown can use it
   without an issuer. Pure: no DOM, no random numbers. */
(function (root) {
  'use strict';
  const STS = root.STS = root.STS || {}, mind = STS.mind, sim = STS.sim;
  const no = reason => ({ ok: false, reason });

  /** May `issuer` give `target` an order? Same team, issuer online, enough authority over it, target within the issuer's radius. */
  function canOrder(world, issuer, target) {
    if (!issuer || !target) return no('unknown craft');
    if (issuer === target) return no('itself');
    if (issuer.aboard || target.aboard) return no('aboard');
    if (issuer.team !== target.team) return no('not an ally');
    if (issuer.condition === 'destroyed' || target.condition === 'destroyed') return no('destroyed');
    if (sim.isOffline(world, issuer)) return no('offline');
    // authority moves in decimal steps, hence the tolerance
    const EPS = 1e-9;                                                        // math
    if (issuer.authority - target.authority < mind.num(issuer, 'c:orderAuthorityMargin') - EPS) return no('not enough authority');
    if (Math.hypot(target.x - issuer.x, target.y - issuer.y) > issuer.evaluationRadius) return no('out of range');
    return { ok: true };
  }

  /** Order another role for a craft. It takes over at the craft's next thinking cycle (applyNextRole, state.js) and only
      affects the decisions made from then on: tasks, targets, markers, energy, parts and memory are left as they are.
      byId: the ordering craft, null for the player. The last order wins; ordering the current role withdraws it.
      Returns { ok, reason? }. */
  function changeRole(world, craftId, roleId, byId = null) {
    const craft = world.byId.get(craftId);
    if (!craft) return no('unknown craft');
    if (craft.condition === 'destroyed') return no('destroyed');
    if (craft.aboard) return no('it is aboard');
    if (!mind.data().roles[roleId]) return no('unknown role');
    if (!mind.roleStatus(roleId).ready) return no('role not playable');
    if (!craft.mind) return no('craft does not think');
    const pending = craft.mind.nextRole;
    if (roleId === (pending ? pending.roleId : craft.config.role)) return no('same role');
    if (roleId === craft.config.role) delete craft.mind.nextRole;
    else craft.mind.nextRole = { roleId, byId };
    return { ok: true };
  }

  /** What the Role dropdown of the match shows for a craft. null: no dropdown (debug mode off, or no craft that thinks).
      value is the ordered role while one is waiting, else the current one. Returns { value, options[{ id, name }], disabled, note, warnings[] }. */
  function roleMenu(world, craft, debug) {
    if (!debug || !craft || !craft.mind) return null;
    const next = craft.mind.nextRole, value = next ? next.roleId : craft.config.role;
    const disabled = craft.condition === 'destroyed' || !!craft.aboard;
    let note = '';
    if (disabled) note = (craft.aboard ? 'Aboard' : 'Destroyed') + ': the role cannot be changed.';
    else if (next) note = 'Now ' + STS.fleet.roleName(craft.config.role) + '. ' + (sim.canThink(craft)
      ? 'The new role takes over at the next thinking cycle.' : 'This craft is disabled and no longer thinks, so the new role will not take over.');
    return { value, disabled, note, options: STS.fleet.readyRoles().map(r => ({ id: r.id, name: r.name })),
      warnings: disabled ? [] : STS.fleet.roleWarnings({ config: { role: value }, equipment: craft.equipment }) };
  }

  Object.assign(mind, { canOrder, changeRole, roleMenu });
})(typeof globalThis !== 'undefined' ? globalThis : window);
