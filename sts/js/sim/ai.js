/* The AI opponent (spec 1.3): a random but legal fleet for a budget, and its automatic deployment.
   Pure and seeded: no DOM, no three.js, no Math.random, no Date. The same seed, budget and map always give the same fleet and the same positions.
   Loaded after deploy.js (it uses deploy's placement rules). Tunable numbers are in STS.data.deploy.ai.

   buildFleet(seed, budget, { mapId? })  -> roster [{ id: 'ai1', hull, equipment, config: { role, authority } }]
     - Always legal: slots and shields respected, at most rules.maxFleet craft, never more than the budget. Any budget that pays for one hull gets at least one craft.
     - Every craft carries at least one weapon unless it cannot pay for one (then it is a bare hull, as a last resort).
     - Spending: it aims at deploy.ai.spendTarget of the budget (equipment is added to its craft first, then more craft are bought).
     - Roles (deploy.ai): the most expensive craft and about extraRoleShare of the fleet more draw one from roleWeights, the others get restRole.
       Only ready roles whose needs the craft can meet are drawn. A supply role refits the craft (converter first, generators also take reactors)
       within its own price plus the points left, and only if it keeps a weapon and generation it had.
     - Authority by cost (D23): 1 (cheapest) to 3 (most expensive), all equal = 3. The mapId option is accepted and not used.
   deployFleet(map, playerIndex, roster, seed) -> placements [{ id, hull, x, y, heading }] in roster order, valid (STS.deploy.validatePlacements).
     Craft take the points of an even grid in the player's zone in random order, each moved a little by deploy.ai.deployJitter; heading faces the enemy zone. */
(function (root) {
  'use strict';
  const STS = root.STS = root.STS || {};
  const D = () => STS.data, A = () => STS.data.deploy.ai, R = () => STS.rules;
  const pick = (r, list) => list[Math.min(list.length - 1, Math.floor(r() * list.length))];
  const cost = c => R().validateCraft(c).cost;

  function weighted(r, list, weightOf) {
    const total = list.reduce((s, x) => s + weightOf(x), 0);
    let roll = r() * total;
    for (const x of list) { roll -= weightOf(x); if (roll < 0) return x; }
    return list[list.length - 1];
  }
  const eqList = type => Object.values(D().equipment).filter(e => e.type === type).sort((a, b) => a.cost - b.cost || a.id.localeCompare(b.id));   // fixed order: the seed alone decides
  const hullIds = () => Object.keys(D().hulls).sort();

  /** The cheapest reactor and the cheapest battery: every AI craft gets both when it can pay for them and a weapon. */
  const powerCore = () => [eqList('module').find(e => e.generation > 0), eqList('module').find(e => !e.generation && e.energyMax > 0)].filter(Boolean);
  const coreCost = () => powerCore().reduce((s, e) => s + e.cost, 0);

  const isWeapon = id => D().equipment[id].type === 'weapon';
  const generates = id => D().equipment[id].generation > 0;
  const isConverter = id => D().equipment[id].kind === 'converter';
  const needs = (role, what) => (STS.mind.data().roles[role].needs || []).includes(what);

  /** Equipment for one hull within `eb` points: a weapon first, maybe a shield, then maybe more weapons. No weapon when none fits.
      A role that needs a converter gets it before everything else; a generator then fills free slots with reactors. */
  function loadout(r, hullId, eb, role) {
    const out = [];
    const fit = list => list.filter(e => e.cost <= eb && R().placeSlots(hullId, out.concat(e.id)).fits);
    const take = e => { out.push(e.id); eb -= e.cost; };
    if (role && needs(role, 'converter')) { const c = fit(eqList('device').filter(e => e.kind === 'converter'))[0]; if (c) take(c); }
    if (eb >= coreCost() + eqList('weapon')[0].cost) powerCore().forEach(e => { if (fit([e]).length) take(e); });
    const w = fit(eqList('weapon'));
    if (!w.length) return out;
    take(pick(r, w));
    if (role === 'supplyGenerator') for (let g = fit(eqList('module').filter(e => e.generation > 0)); g.length; g = fit(g)) take(g[0]);
    if (r() < A().shieldChance) { const s = fit(eqList('shield')); if (s.length) take(pick(r, s)); }
    for (let o = fit(eqList('weapon')); o.length && r() < A().extraWeaponChance; o = fit(eqList('weapon'))) { take(pick(r, o)); }
    return out;
  }

  /** Draw a role for one craft, with `spare` points left in the fleet. A role the craft cannot meet is taken out and drawn again. */
  function drawRole(r, c, spare) {
    const W = A().roleWeights, armed = c.equipment.some(isWeapon), powered = c.equipment.some(generates);
    const eb = cost(c) - D().hulls[c.hull].cost + spare;
    let ids = Object.keys(W).sort().filter(id => W[id] > 0 && STS.mind.roleStatus(id).ready);
    while (ids.length) {
      const role = weighted(r, ids, id => W[id]);
      if (needs(role, 'converter')) {
        const eq = loadout(r, c.hull, eb, role);
        if (eq.some(isConverter) && (!armed || eq.some(isWeapon)) && (!powered || eq.some(generates))) { c.equipment = eq; c.config.role = role; return; }
      } else if (armed || !needs(role, 'weapon')) { c.config.role = role; return; }
      ids = ids.filter(id => id !== role);
    }
  }

  /** D23: authority spread by cost over the fleet, in the steps of the craft value. */
  function setAuthority(crafts) {
    const costs = crafts.map(cost), lo = Math.min(...costs), hi = Math.max(...costs), step = D().decisions.craftValues.authority.step;
    const steps = Math.round(1 / step);
    crafts.forEach((c, i) => { c.config.authority = hi === lo ? 3 : Math.round((1 + 2 * (costs[i] - lo) / (hi - lo)) * steps) / steps; });
  }

  function buildFleet(seed, budget, opts) {
    const r = STS.mapdef.rng(seed >>> 0), maxN = D().rules.maxFleet, crafts = [];
    const hulls = hullIds().sort((a, b) => D().hulls[a].cost - D().hulls[b].cost), weapons = eqList('weapon');
    const unitCost = h => D().hulls[h].cost + Math.min(...weapons.filter(w => R().placeSlots(h, [w.id]).fits).map(w => w.cost)) + coreCost();   // a hull with its power core and cheapest weapon
    const cheapest = Math.min(...hulls.map(unitCost));
    let spent = 0;
    const add = (hullId, equipment) => { const c = { id: A().idPrefix + (crafts.length + 1), hull: hullId, equipment, config: Object.assign(STS.fleet.defaultConfig(), { role: A().restRole }) }; crafts.push(c); spent += cost(c); };

    // 1. buy a planned number of craft, each within its share of what is left
    const most = Math.max(1, Math.min(maxN, Math.floor(budget / cheapest))), S = A().countShare;
    const want = Math.max(1, Math.min(most, Math.round(most * (S[0] + (S[1] - S[0]) * r()))));
    for (let i = 0; i < want; i++) {
      const left = budget - spent, reserve = (want - i - 1) * cheapest;
      const allow = Math.max(0, Math.min(left - reserve, left / (want - i) * (0.7 + 0.6 * r())));
      let ok = hulls.filter(h => unitCost(h) <= allow);
      if (!ok.length) ok = hulls.filter(h => unitCost(h) <= left);
      if (!ok.length) { if (crafts.length) break; ok = hulls.filter(h => D().hulls[h].cost <= left); if (!ok.length) break; }      // a bare hull only as the very first craft (better than no fleet); later the loop stops
      const hull = weighted(r, ok, h => A().hullWeights[h] || 1), hc = D().hulls[hull].cost;
      add(hull, loadout(r, hull, Math.max(0, Math.min(left - hc, Math.max(allow, unitCost(hull)) - hc))));   // equipment within this craft's share, never over what is left
    }
    // 2. spend what is left: extra equipment in free slots, then more craft
    const target = A().spendTarget * budget;
    const spendRest = () => { for (let guard = 0; guard < 200 && spent < target; guard++) {
      const left = budget - spent, options = [];
      crafts.forEach((c, i) => {
        const hasShield = c.equipment.some(e => D().equipment[e].type === 'shield');
        for (const e of Object.values(D().equipment)) if ((e.type === 'weapon' || e.type === 'shield') && R().placeSlots(c.hull, c.equipment.concat(e.id)).fits && e.cost <= left && !(e.type === 'shield' && hasShield) && (e.type === 'weapon' || c.equipment.some(q => D().equipment[q].type === 'weapon'))) options.push({ i, id: e.id });
      });
      if (options.length) { const o = pick(r, options.sort((a, b) => a.i - b.i || a.id.localeCompare(b.id))); crafts[o.i].equipment = crafts[o.i].equipment.concat(o.id); spent += D().equipment[o.id].cost; continue; }
      const h = hulls.filter(x => crafts.length < maxN && unitCost(x) <= left);
      if (!h.length) break;
      const hull = weighted(r, h, x => A().hullWeights[x] || 1);
      add(hull, loadout(r, hull, left - D().hulls[hull].cost));
    } };
    spendRest();
    if (!crafts.length) return crafts;

    // 3. roles: the leader (highest cost) and some more draw one; a refit can change who leads, so a new leader draws too
    const drawn = new Set();
    const give = c => { drawn.add(c); drawRole(r, c, budget - spent); spent = crafts.reduce((s, x) => s + cost(x), 0); };
    const top = () => Math.max(...crafts.map(cost));
    const leader = () => crafts.find(c => cost(c) === top());
    const first = leader(), others = crafts.filter(c => c !== first), extra = Math.round(crafts.length * A().extraRoleShare);
    const picked = [first];
    while (picked.length <= extra && others.length) picked.push(others.splice(Math.floor(r() * others.length), 1)[0]);
    picked.forEach(give);
    spendRest();
    while (!crafts.some(c => drawn.has(c) && cost(c) === top())) { give(leader()); spendRest(); }
    setAuthority(crafts);
    return crafts;
  }

  /** Placements for a roster in the zone of player `playerIndex` (see the header). Falls back to the plain default layout if the random one cannot be made valid. */
  function deployFleet(map, playerIndex, roster, seed) {
    const r = STS.mapdef.rng((seed >>> 0) ^ 0x5bd1e995), zone = STS.deploy.zoneOf(map, playerIndex), heading = STS.mapdef.startHeading(map, playerIndex), n = roster.length;
    if (!n) return [];
    const pts = STS.mapdef.layoutInZone(zone, n), order = pts.map((_, i) => i);
    for (let i = n - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }          // Fisher-Yates
    const spacing = Math.sqrt(zone.w * zone.h / n), jit = A().deployJitter * spacing, placed = [];
    for (let i = 0; i < n; i++) {
      const c = roster[i], p = pts[order[i]], want = { x: p.x + (r() * 2 - 1) * jit, y: p.y + (r() * 2 - 1) * jit };
      const spot = STS.deploy.resolvePosition(zone, placed, c, want) || STS.deploy.resolvePosition(zone, placed, c, p);
      if (!spot) return STS.deploy.defaultLayout(map, playerIndex, roster);
      placed.push({ id: c.id, hull: c.hull, x: spot.x, y: spot.y, heading });
    }
    return STS.deploy.validatePlacements(zone, placed).ok ? placed : STS.deploy.defaultLayout(map, playerIndex, roster);
  }

  STS.ai = { buildFleet, deployFleet, loadout };
})(typeof globalThis !== 'undefined' ? globalThis : window);
