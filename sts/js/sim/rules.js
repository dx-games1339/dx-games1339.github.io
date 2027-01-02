/* Combat and fleet rules as pure functions (spec sections 6, 8, 9). No DOM, no three.js, no hidden state,
   no randomness: every random number is passed in, so the simulation stays reproducible and testable.
   "roll" = a number in [0, 100) ; "u" = a number in [0, 1). */
(function (root) {
  'use strict';
  const STS = root.STS = root.STS || {};
  const D = () => STS.data, R = () => STS.data.rules;
  const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

  // ---------- Accuracy (8.4 to 8.7) ----------
  /** Range-based hit probability in percent (DECISIONS D3, spec 8.5):
      100 up to the preferred range, then a straight line down to 0 at the maximum range. */
  function rangeAccuracy(dist, weapon) {
    if (dist > weapon.maxRange) return 0;
    if (dist <= weapon.preferredRange) return 100;
    return 100 * (weapon.maxRange - dist) / (weapon.maxRange - weapon.preferredRange);
  }
  /** Visibility-based hit probability in percent. */
  const visibilityAccuracy = (visibility, preferredVisibility) => 100 * Math.min(1, visibility / preferredVisibility);
  /** Final hit probability in percent: the lower of the two. */
  const hitChance = (dist, visibility, weapon) =>
    Math.min(rangeAccuracy(dist, weapon), visibilityAccuracy(visibility, weapon.preferredVisibility));
  /** A weapon cannot fire beyond its maximum effective range. */
  const inRange = (dist, weapon) => dist <= weapon.maxRange;
  /** Hit or miss for a roll in [0, 100). */
  const rollHits = (chancePercent, roll) => roll < chancePercent;

  // ---------- Aiming (8.2) ----------
  /** Aiming time in seconds: base x (1 +- variation). u = 0 gives the shortest, u close to 1 the longest.
      timeMultiplier covers debuffs such as Reactor Bloom's +25%. */
  const aimTime = (weapon, u, timeMultiplier = 1) =>
    weapon.aimTime * (1 - weapon.aimVariation + 2 * weapon.aimVariation * u) * timeMultiplier;

  // ---------- Visibility (8.8) ----------
  /** What is left of the extra visibility `amount`, `age` seconds after the last visibility-increasing action (8.8.2).
      It falls in steps, not gradually: x keep after `first` s, again `second` s later, again `third` s later, and `reset` s after that it is 0. */
  function exposureLeft(amount, age) {
    const { keep, first, second, third, reset } = R().visibilityDecay;
    let left = amount, due = 0;
    for (const wait of [first, second, third]) {
      due += wait;
      if (age < due - 1e-9) return left;                             // math
      left *= keep;
    }
    return age < due + reset - 1e-9 ? left : 0;                      // math
  }
  /** V = (V0 + extra) x product(multipliers). exposure: { amount, at } or null, where `at` is the time of the last gain.
      multipliers: other factors such as a Reactor Bloom explosion (1.5) or environment. */
  function visibility(base, exposure, now, multipliers = []) {
    let v = base + (exposure ? exposureLeft(exposure.amount, now - exposure.at) : 0);
    for (const m of multipliers) v *= m;
    return v;
  }
  /** A visibility-increasing action at `now`: the points are added to what is left, and the quiet time starts again. */
  const addExposure = (exposure, gain, now) => ({ amount: (exposure ? exposureLeft(exposure.amount, now - exposure.at) : 0) + gain, at: now });

  // ---------- Shields (8.9) ----------
  const round9 = x => Math.round(x * 1e9) / 1e9;                     // math
  /** Percent chance that a shot penetrates a shield that holds `integrity` of `max` when it arrives. A shield protects fully down to its safe level
      (safeFraction of max): a shot that leaves it there or above never penetrates. Otherwise the chance is the impact left over below that level,
      against chanceFactor x the charge the shield holds where that leftover starts. Under cutoffPercent counts as 0. */
  function penetrationChance(integrity, max, impact) {
    const s = R().shield, safe = round9(max * s.safeFraction);
    if (round9(integrity - impact) >= safe) return 0;
    const from = Math.min(integrity, safe), leftover = impact - (integrity - from);
    const p = 100 * leftover / (from * s.chanceFactor);
    return p < s.cutoffPercent ? 0 : Math.min(100, p);
  }

  /** New shield state for a craft: { max, integrity }. */
  const newShieldState = def => ({ max: def.integrity, integrity: def.integrity });

  /** Resolve one projectile against a shield. Returns { result, chance, shield } and never changes its input. The shield loses the shot's impact,
      deflected or not. result: 'bypass' (shield already depleted), 'deflected' or 'penetrated'. */
  function resolveShieldHit(shield, shot) {
    const { impact, roll } = shot;
    if (shield.integrity <= 0) return { result: 'bypass', chance: 100, shield: { ...shield } };
    const chance = penetrationChance(shield.integrity, shield.max, impact);
    return { result: roll < chance ? 'penetrated' : 'deflected', chance, shield: { ...shield, integrity: Math.max(0, round9(shield.integrity - impact)) } };
  }
  /** The switched-on shields of a craft as one pool (DECISIONS D7). Every one of them is worth 1 - stackPenalty x (n - 1) of its stats:
      each further shield, of any kind, takes another 20 points off all of them: 100, 80, 60, 40, 20%, and nothing from 6 shields on.
      -> { max, regen (multiple of regenRate) } */
  function stackShields(defs) {
    const n = defs.length, k = Math.max(0, 1 - R().shield.stackPenalty * (n - 1));
    return { max: Math.round(defs.reduce((s, d) => s + d.integrity, 0) * k), regen: n * k };
  }
  /** Regeneration over one step. sinceLastHit = seconds without any incoming hit at the START of the step. */
  function stepShieldRegen(shield, sinceLastHit, dt, rate = 1) {
    const s = R().shield;
    const active = clamp(sinceLastHit + dt - s.regenDelay, 0, dt);   // part of this step past the 30 s wait
    return { ...shield, integrity: Math.min(shield.max, shield.integrity + active * s.regenRate * rate) };
  }

  // ---------- Hit location (8.10.8) ----------
  // A hit that gets past the shield first lands on one PART of the craft's composition (the hull, the reactor, later more). Each part owns an
  // interval of a number line; its length is its size, times the weapon's aim multiplier for that part. One roll picks the interval.
  const isNum = x => typeof x === 'number' && Number.isFinite(x);
  /** Parts of a hull: [{ id: 'hull', size }, ...internals]; a new array, hull first. */
  const buildComposition = hullDef => [{ id: 'hull', size: hullDef.composition.hull }].concat(hullDef.composition.internals.map(p => ({ id: p.id, size: p.size })));
  /** { ok, errors }: not empty, hull first, unique ids, sizes finite and above 0. */
  function validateComposition(parts) {
    const errors = [];
    if (!Array.isArray(parts) || !parts.length) return { ok: false, errors: ['The composition is empty.'] };
    if (parts[0].id !== 'hull') errors.push('The first part must be the hull.');
    const seen = new Set();
    for (const p of parts) {
      if (seen.has(p.id)) errors.push('Duplicate part: ' + p.id); seen.add(p.id);
      if (!isNum(p.size) || !(p.size > 0)) errors.push('Part ' + p.id + ' needs a finite size above 0.');
    }
    return { ok: !errors.length, errors };
  }
  /** Intervals of the parts: { total, intervals: [{ id, size, effective, from (exclusive), to (inclusive) }] }.
      aim = { partId: multiplier } of the weapon (optional); a key for a part the craft does not have is ignored; a multiplier must be finite and above 0. */
  function hitIntervals(parts, aim) {
    for (const k of Object.keys(aim || {})) if (!isNum(aim[k]) || !(aim[k] > 0)) throw new Error('Invalid aim multiplier for ' + k + ': ' + aim[k]);
    let upper = 0;
    const intervals = parts.map(p => {
      const effective = p.size * (aim && p.id in aim ? aim[p.id] : 1), from = upper; upper += effective;
      return { id: p.id, size: p.size, effective, from, to: upper };
    });
    return { total: upper, intervals };
  }
  /** Chance of each part in percent: [{ id, chance }], adding up to 100. */
  const hitLocationChances = (parts, aim) => { const h = hitIntervals(parts, aim); return h.intervals.map(i => ({ id: i.id, chance: 100 * i.effective / h.total })); };
  /** Which part a roll u in [0, 1) hits: roll = total x (1 - u) is in (0, total], a boundary belongs to the lower part. */
  function resolveHitLocation(parts, aim, u) {
    const h = hitIntervals(parts, aim), roll = h.total * (1 - u);
    const hit = h.intervals.find(i => roll > i.from && roll <= i.to) || h.intervals[h.intervals.length - 1];
    return { component: hit.id, roll, total: h.total, chance: 100 * hit.effective / h.total };
  }
  /** What a hit on a part does (data: rules.componentOutcomes): { kind: 'table' } or { kind: 'always', outcome }. Throws for an unknown part. */
  function componentOutcome(componentId) {
    const row = R().componentOutcomes[componentId];
    if (!row) throw new Error('No outcome defined for part: ' + componentId);
    return row;
  }

  // ---------- Hull (8.10) ----------
  // Hull integrity is static: nothing here reduces it. It only sets how likely each outcome of a HULL hit is.
  /** Impact ratio = weapon impact / hull integrity (both nominal). A hull with no integrity counts as an infinite ratio. */
  const impactRatio = (weaponImpact, hullIntegrity) => hullIntegrity > 0 ? weaponImpact / hullIntegrity : Infinity;

  /** Chances in percent { ratio, damaged, disabled, destroyed } for a penetrating HULL hit (8.10.4): straight lines between the rows of
      rules.hullOutcome, the last row above it. The three always add up to 100. */
  function hullOutcomeChances(weaponImpact, hullIntegrity) {
    const rows = R().hullOutcome, ratio = impactRatio(weaponImpact, hullIntegrity), last = rows[rows.length - 1];
    const pick = r => ({ ratio, damaged: r.damaged, disabled: r.disabled, destroyed: r.destroyed });
    if (!(ratio > rows[0].ratio)) return pick(rows[0]);
    if (ratio >= last.ratio) return pick(last);
    let i = 1; while (ratio > rows[i].ratio) i++;
    const lo = rows[i - 1], hi = rows[i], t = (ratio - lo.ratio) / (hi.ratio - lo.ratio), mix = k => lo[k] + (hi[k] - lo[k]) * t;
    return { ratio, damaged: mix('damaged'), disabled: mix('disabled'), destroyed: mix('destroyed') };
  }

  /** Resolve a penetrating hit with one random number u in [0, 1) (8.10.4). Returns { outcome, chances }.
      outcome: 'damaged' | 'disabled' | 'destroyed'. Every hull hit is an independent roll, whatever the craft's condition. */
  function resolveHullHit(weaponImpact, hullIntegrity, u) {
    const c = hullOutcomeChances(weaponImpact, hullIntegrity);
    const outcome = u < c.damaged / 100 ? 'damaged' : u < (c.damaged + c.disabled) / 100 ? 'disabled' : 'destroyed';
    return { outcome, chances: c };
  }

  /** 8.10.10: does a shot that reaches the hull come out of the other side? Strictly above the ratio. */
  const overpenetrates = (weaponImpact, hullIntegrity) => impactRatio(weaponImpact, hullIntegrity) > R().overpenetrationRatio;

  const directSpeed = hull => hull.speed;

  /** Seconds a hull needs for a 180 degree turn. A hull that names none gets the default. */
  const turnTime = hull => hull.turnTime >= 0 ? hull.turnTime : R().movement.turnTime;
  /** Turn rate in radians per second (a turn time of 0 means turning at once). */
  const turnRate = hull => Math.PI / turnTime(hull);
  const jumpSpeed = () => R().movement.jumpSpeed;
  /** The logical speed of a weapon's shot: it alone decides when the shot hits. What is seen: view/fxMath.visualSpeed. */
  const shotSpeed = weapon => (weapon.speedBase === 0 ? Infinity : Math.max(1, weapon.speedBase));      // 0 = instant (a laser)
  const jumpRange = (hull, diagonal) => hull.jump.rangeFrac * diagonal;
  const directTime = (hull, dist) => dist / directSpeed(hull);
  const jumpTime = (hull, dist) => hull.jump.prepTime + dist / jumpSpeed();
  /** Jump is used when the destination is in range and strictly faster; otherwise direct movement. */
  function chooseMovement(hull, dist, diagonal) {
    const td = directTime(hull, dist), tj = jumpTime(hull, dist);
    const jump = dist <= jumpRange(hull, diagonal) && tj < td;
    return { mode: jump ? 'jump' : 'direct', directTime: td, jumpTime: tj };
  }
  /** Distance in map units above which jumping is faster. */
  const jumpCrossover = hull => hull.jump.prepTime / (1 / hull.speed - 1 / R().movement.jumpSpeed);

  // ---------- Fleet building (4, 5, 6) ----------
  const SLOT_ZONES = Object.freeze(['exterior', 'interior']);
  /** A hull id, or a hull-like object (a Constructor loadout: { slots, energyMax, moveUpkeep }). */
  const hullOf = h => typeof h === 'string' ? D().hulls[h] : h;
  /** Puts the equipment into the hull's slots. An item is never moved between the two kinds to suit the hull. A 'split' item takes its own
      number of each kind first. Interior-only items go inside; the 'any' items fill what is left of the exterior as far as any combination
      can (a subset sum), which leaves the most interior room, so whatever can fit does fit.
      -> { zones: [zone per id ('split' for a split item), null for an unknown id], used: { exterior, interior }, fits }.
      A used count exceeds the hull's when the equipment does not fit. */
  function placeSlots(hullId, ids, chosen) {
    const list = (ids || []).map(id => D().equipment[id] || null), reach = new Map([[0, []]]);
    const cap = Object.assign({}, hullOf(hullId).slots), pools = {};      // pools: slots with an effect, by effect, in install order
    for (const e of list) if (e && e.gives) {
      cap.exterior += e.gives.slots;
      if (e.gives.effect) pools[e.gives.effect] = (pools[e.gives.effect] || 0) + e.gives.slots;
    }
    if (Object.keys(pools).length || (chosen && chosen.some(Boolean))) return placeInSockets(list, cap, pools, chosen || []);
    const fixed = splitSlots(list), room = cap.exterior - fixed.exterior;
    list.forEach((e, i) => {
      if (!e || e.zone !== 'any') return;
      for (const [n, set] of Array.from(reach)) if (n + e.slots <= room && !reach.has(n + e.slots)) reach.set(n + e.slots, set.concat(i));
    });
    const outside = new Set(reach.get(Math.max(...reach.keys()))), used = Object.assign({}, fixed);
    const zones = list.map((e, i) => {
      if (!e) return null;
      if (e.zone === 'split') return 'split';
      const z = outside.has(i) ? 'exterior' : 'interior';
      used[z] += e.slots;
      return z;
    });
    return { zones, socks: list.map(() => null), cap, used, fits: used.exterior <= cap.exterior && used.interior <= cap.interior };
  }
  /** placeSlots with effect pools: a search in which every item sits wholly in one pool, in the plain exterior or inside.
      Weapons try the effect pools first, everything else the plain exterior first. */
  function placeInSockets(list, cap, pools, chosen) {   // chosen: the player's pick per item; none = automatic
    const names = Object.keys(pools), free = Object.assign({}, pools), dead = new Set();
    free.exterior = cap.exterior - names.reduce((s, k) => s + pools[k], 0);
    free.interior = cap.interior - list.reduce((s, e) => s + (!e ? 0 : e.zone === 'interior' ? e.slots : e.zone === 'split' ? e.split.interior : 0), 0);
    const pick = [];
    const go = i => {
      if (i === list.length) return true;
      const e = list[i];
      if (!e || e.zone === 'interior') return go(i + 1);
      const key = i + ':' + Object.values(free).join();
      if (dead.has(key)) return false;
      const split = e.zone === 'split', n = split ? e.split.exterior : e.slots;
      const order = e.type === 'weapon' ? names.concat('exterior') : ['exterior'].concat(names);
      for (const p of chosen[i] ? [chosen[i]] : split ? order : order.concat('interior')) {
        if (!(free[p] >= n) || (split && p === 'interior')) continue;
        free[p] -= n; pick[i] = p;
        if (go(i + 1)) return true;
        free[p] += n;
      }
      dead.add(key);
      return false;
    };
    const fits = go(0) && free.interior >= 0 && free.exterior >= 0, used = { exterior: 0, interior: 0 };
    const socks = list.map((e, i) => fits && names.includes(pick[i]) ? pick[i] : null);
    const zones = list.map((e, i) => {
      if (!e) return null;
      if (e.zone === 'split') { used.exterior += e.split.exterior; used.interior += e.split.interior; return 'split'; }
      const z = e.zone === 'interior' || pick[i] === 'interior' || !fits ? 'interior' : 'exterior';
      used[z] += e.slots;
      return z;
    });
    return { zones, socks, cap, used, fits };
  }
  /** Indices of the equipment that stays when item `index` is uninstalled. With a socket its slots go too, and what no longer
      fits in that pool goes with them, last installed first. */
  function keptAfterRemoval(hullId, ids, index, chosen) {
    const kept = ids.map((id, i) => i).filter(i => i !== index), gone = D().equipment[ids[index]];
    if (!gone || !gone.gives) return kept;
    const effect = gone.gives.effect || null, before = placeSlots(hullId, ids, chosen);
    const size = i => { const e = D().equipment[ids[i]]; return e.zone === 'split' ? e.split.exterior : e.slots; };
    const users = kept.filter(i => before.socks[i] === effect && before.zones[i] !== 'interior');
    const count = e => e && e.gives && (e.gives.effect || null) === effect ? e.gives.slots : 0;
    let room = kept.reduce((s, i) => s + count(D().equipment[ids[i]]), effect ? 0 : hullOf(hullId).slots.exterior);
    let used = users.reduce((s, i) => s + size(i), 0);
    const out = new Set();
    while (used > room && users.length) { const i = users.pop(); out.add(i); used -= size(i); }
    return kept.filter(i => !out.has(i));
  }
  /** Where each item sits now: 'exterior', 'interior' or the effect of a socket pool. Saved as `placement`, so nothing moves later. */
  function settledPlaces(hullId, ids, chosen) {
    const p = placeSlots(hullId, ids, chosen);
    return p.zones.map((z, i) => p.socks[i] || (z === 'split' ? 'exterior' : z));
  }
  /** The places a new item can go without moving what is installed. */
  function slotOptions(hullId, ids, chosen, id) {
    const e = D().equipment[id], now = settledPlaces(hullId, ids, chosen);
    const effects = ids.map(k => D().equipment[k]).filter(k => k && k.gives && k.gives.effect).map(k => k.gives.effect);
    const all = e.zone === 'interior' ? ['interior'] : ['exterior', ...new Set(effects)].concat(e.zone === 'split' ? [] : 'interior');
    return all.filter(p => placeSlots(hullId, ids.concat(id), now.concat(p)).fits);
  }
  const placeName = p => p === 'interior' ? 'Interior' : p === 'exterior' ? 'Exterior' : 'Exterior (' + D().socketEffects[p].name.replace(/ socket$/i, '') + ')';
  /** Slot counts as shown when fitting: plain exterior, one row per socket effect, interior. [{ key, name, size, used }] */
  function slotRows(hullId, ids, chosen) {
    const p = placeSlots(hullId, ids, chosen), list = (ids || []).map(id => D().equipment[id]), pools = {};
    for (const e of list) if (e && e.gives && e.gives.effect) pools[e.gives.effect] = (pools[e.gives.effect] || 0) + e.gives.slots;
    const rows = Object.keys(pools).map(key => ({ key, size: pools[key],
      used: list.reduce((s, e, i) => s + (p.socks[i] === key ? (e.zone === 'split' ? e.split.exterior : e.slots) : 0), 0) }));
    const sum = k => rows.reduce((s, r) => s + r[k], 0);
    return [{ key: 'exterior', size: p.cap.exterior - sum('size'), used: p.used.exterior - sum('used') }, ...rows,
      { key: 'interior', size: p.cap.interior, used: p.used.interior }].map(r => Object.assign(r, { name: placeName(r.key) }));
  }
  /** A weapon's numbers as installed: weapon = { type, socket? }. */
  function weaponDef(weapon) {
    const base = D().weapons[weapon.type], effect = weapon.socket && D().socketEffects[weapon.socket];
    if (!effect) return base;
    const def = Object.assign({}, base), round = x => Math.round(x * 1e4) / 1e4;
    for (const k in effect.times) if (k in def) def[k] = round(def[k] * effect.times[k]);
    for (const k in effect.plus) if (k in def) def[k] = round(def[k] + effect.plus[k]);
    return def;
  }
  /** The definitions of a loadout, weapons in socket slots with the effect applied. */
  function equippedDefs(hullId, ids, chosen) {
    const socks = placeSlots(hullId, ids, chosen).socks;
    return (ids || []).map((id, i) => { const e = D().equipment[id]; return e && e.type === 'weapon' && socks[i] ? weaponDef({ type: id, socket: socks[i] }) : e; });
  }
  /** Slots of each kind that the split items of a list of definitions take. */
  const splitSlots = list => list.reduce((s, e) => e && e.zone === 'split'
    ? { exterior: s.exterior + e.split.exterior, interior: s.interior + e.split.interior } : s, { exterior: 0, interior: 0 });
  /** Are all these ids known equipment, and do they fit a hull with these slots ({ exterior, interior })? */
  const equipmentFits = (slots, ids, chosen) => ids.every(id => D().equipment[id]) && placeSlots({ slots }, ids, chosen).fits;
  /** Figures worked out from a weapon's numbers, for the Game balance screen. null where the divisor is 0. */
  function weaponFigures(w) {
    const per = d => d > 0 ? w.impact / d : null;
    // ipE is over all the energy of a shot: the charge (D44) and the shot itself
    const f = { ipE: per(w.shotEnergy + (w.chargeTime || 0) * (w.chargeRate || 0)), ipSe: per(w.cooldown), ipSl: per(w.slots), ipC: null };   // one shot per cooldown; aim time is left out
    if (f.ipSe !== null && w.cost > 0) f.ipC = f.ipSe / w.cost;
    const all = Object.values(f);
    f.score = all.includes(null) ? null : all.reduce((a, b) => a * b, 1);     // from the unrounded figures
    return f;
  }

  /** craft = { hull: 'firefly', equipment: ['c1_cannon', 'c1_shield'] }. slots = used per zone, slotsUsed = their sum. */
  function validateCraft(craft) {
    const errors = [], hull = D().hulls[craft.hull];
    if (!hull) return { ok: false, errors: ['Unknown hull: ' + craft.hull], slots: { exterior: 0, interior: 0 }, slotsUsed: 0, cost: 0 };
    let cost = hull.cost;
    for (const id of craft.equipment || []) {
      const e = D().equipment[id];
      if (!e) { errors.push('Unknown equipment: ' + id); continue; }
      cost += e.cost;
    }
    const role = craft.config && craft.config.role;
    if (role && STS.mind && STS.mind.roleStatus && STS.data.decisions) {
      if (!STS.mind.data().roles[role]) errors.push('Unknown role: ' + role);
      else if (!STS.mind.roleStatus(role).ready) errors.push('The role ' + STS.mind.data().roles[role].name + ' is not playable yet.');
    }
    const place = placeSlots(craft.hull, craft.equipment, craft.placement), slots = place.used;
    if (!place.fits) {
      const hull = Object.assign({}, D().hulls[craft.hull], { slots: place.cap });
      const list = (craft.equipment || []).map(id => D().equipment[id]), split = splitSlots(list);
      const need = slots.exterior + slots.interior, inside = split.interior + list.reduce((s, e) => s + (e && e.zone === 'interior' ? e.slots : 0), 0);
      errors.push(split.exterior > place.cap.exterior ? hull.name + ' has ' + place.cap.exterior + ' exterior slots but the equipment needs ' + split.exterior + ' of them.'
        : inside > place.cap.interior ? hull.name + ' has ' + place.cap.interior + ' interior slots but the ' + (split.interior ? 'equipment needs ' : 'interior-only equipment needs ') + inside + '.'
        : hull.name + ' cannot hold this equipment (' + need + ' slots; ' + place.cap.exterior + ' exterior, ' + place.cap.interior + ' interior): an item cannot be split between the two.');
    }
    return { ok: !errors.length, errors, slots, slotsUsed: slots.exterior + slots.interior, cost };
  }
  function validateFleet(crafts, budget = R().budget) {
    const errors = [];
    let cost = 0;
    if (crafts.length > R().maxFleet) errors.push('A fleet holds at most ' + R().maxFleet + ' craft.');
    crafts.forEach((c, i) => { const v = validateCraft(c); cost += v.cost; v.errors.forEach(e => errors.push('Craft ' + (i + 1) + ': ' + e)); });
    if (cost > budget) errors.push('The fleet costs ' + cost + ' points; the budget is ' + budget + '.');
    return { ok: !errors.length, errors, cost, remaining: budget - cost };
  }

  /** Energy budget of a hull with its equipment (spec 8.11), all parts on. Per second: generation comes from modules only, upkeep from weapons and
      shields, moving adds the hull's share. workingUse is what the
      devices with an energyRate (hangars) add while they work; it is part of neither upkeep. shotCosts = one entry per weapon, in equipment order. Unknown ids are ignored (validateCraft reports them). */
  function energyStats(hullId, equipmentIds, chosen) {
    const hull = hullOf(hullId), parts = equippedDefs(hull, equipmentIds, chosen).filter(Boolean);
    const sum = (types, key) => parts.filter(e => types.includes(e.type)).reduce((s, e) => s + (e[key] || 0), 0);
    const upkeepStill = sum(['weapon', 'shield', 'socket'], 'energyUpkeep');
    return { energyMax: (hull.energyMax || 0) + sum(['module'], 'energyMax'), generation: sum(['module'], 'generation'),
      upkeepStill, upkeepMoving: upkeepStill + (hull.moveUpkeep || 0), workingUse: sum(['device'], 'energyRate'), shotCosts: parts.filter(e => e.type === 'weapon').map(e => e.shotEnergy || 0) };
  }

  /** Energy budget sheet of a stationary craft that is not hit. Full fire = every weapon that can pay its shot, on the average aim
      time plus cooldown, as a continuous drain. Times are null when they never happen; low and high are the recharging marks (spec 8.11). */
  function energySheet(hullId, ids, low = 0.3, high = 0.65) {
    const e = energyStats(hullId, ids), guns = equippedDefs(hullId, ids).filter(x => x && x.type === 'weapon');
    const usable = guns.filter(w => w.shotEnergy <= e.energyMax), sum = f => usable.reduce((s, w) => s + f(w), 0);
    const shots = sum(w => 1 / (w.aimTime + w.cooldown)), fire = sum(w => w.shotEnergy / (w.aimTime + w.cooldown));
    const surplus = e.generation - e.upkeepStill, drain = fire - surplus;
    return { energyMax: e.energyMax, generation: e.generation, upkeepStill: e.upkeepStill, upkeepMoving: e.upkeepMoving,
      cannotFire: guns.length - usable.length, fullShotsPerMinute: 60 * shots,
      paidShotsPerMinute: fire ? Math.max(0, surplus) * 60 * shots / fire : 0,
      secondsToLow: drain > 1e-9 ? (1 - low) * e.energyMax / drain : null,
      rechargeSeconds: surplus > 1e-9 ? (high - low) * e.energyMax / surplus : null };
  }

  /** Weapon group numbers of a loadout: one per equipment item, 0 for what is not a weapon. A weapon keeps its number in
      `groups`; one without gets the lowest number no weapon uses, so that without `groups` every weapon has its own. */
  function weaponGroups(equipment, groups) {
    const out = equipment.map((id, i) => {
      const e = D().equipment[id];
      return e && e.type === 'weapon' ? (groups && groups[i] > 0 ? groups[i] : null) : 0;
    });
    const used = new Set(out);
    let next = 1;
    return out.map(n => {
      if (n !== null) return n;
      while (used.has(next)) next++;
      used.add(next);
      return next;
    });
  }

  /** Short code of a weapon: class, dash, first letter of the subclass ("C1 Large Cannon" is "C1-L"). The subclass is the word after
      the class. When an earlier subclass (catalog order) has those letters already, a later one takes more, in lower case
      ("Siege" after "Small" is "Si"). '' for a name without a class. */
  function weaponCode(def, weapons) {
    const read = d => /^(C\d+)\s+(\S+)/.exec(d.name);
    const mine = read(def);
    if (!mine) return '';
    const codes = new Map();                                        // subclass -> its letters, the same in every class
    for (const d of Object.values(weapons).concat(def)) {
      const m = read(d);
      if (!m) continue;
      const sub = m[2].toLowerCase(), cut = n => sub[0].toUpperCase() + sub.slice(1, n);
      if (codes.has(sub)) continue;
      const used = new Set(codes.values());
      let n = 1;
      while (n < sub.length && used.has(cut(n))) n++;
      codes.set(sub, cut(n));
    }
    return mine[1] + '-' + codes.get(mine[2].toLowerCase());
  }

  // ---------- power presets (spec 8.11) ----------
  // A craft holds rules.energy.presetCount presets. One is null (empty) or a list beside `equipment`: true (on) or false (off)
  // for a part that can be switched, null for one that cannot.
  const switchable = def => !!def && (def.type === 'weapon' || def.type === 'shield' || def.type === 'device');
  const blankPreset = equipment => equipment.map(id => (switchable(STS.data.equipment[id]) ? true : null));
  /** A copy with every slot present, or null when all are empty. Throws on presets that do not match the equipment. */
  function readPresets(equipment, presets) {
    if (presets === undefined) return null;
    const count = STS.data.rules.energy.presetCount, bad = () => { throw new Error('The power presets are not valid.'); };
    if (!Array.isArray(presets) || presets.length > count) bad();
    const out = Array.from({ length: count }, (_, k) => {
      const p = presets[k];
      if (p === null || p === undefined) return null;
      if (!Array.isArray(p) || p.length !== equipment.length
        || !p.every((v, i) => (switchable(STS.data.equipment[equipment[i]]) ? typeof v === 'boolean' : v === null))) bad();
      return p.slice();
    });
    return out.some(Boolean) ? out : null;
  }
  /** The presets after parts were added (they are on) or removed (`keep`: the indices that stay). */
  const presetsAfterAdd = (presets, equipment) => presets && presets.map(p => p && p.concat(blankPreset(equipment.slice(p.length))));
  const presetsAfterKeep = (presets, keep) => presets && presets.map(p => p && keep.map(k => p[k]));

  STS.rules = { switchable, blankPreset, readPresets, presetsAfterAdd, presetsAfterKeep, weaponGroups, weaponCode, energySheet,
    rangeAccuracy, visibilityAccuracy, hitChance, inRange, rollHits, aimTime,
    exposureLeft, visibility, addExposure,
    penetrationChance, newShieldState, stackShields, resolveShieldHit, stepShieldRegen,
    buildComposition, validateComposition, hitIntervals, hitLocationChances, resolveHitLocation, componentOutcome,
    impactRatio, hullOutcomeChances, resolveHullHit, overpenetrates,
    directSpeed, turnTime, turnRate, jumpSpeed, jumpRange, directTime, jumpTime, chooseMovement, jumpCrossover, shotSpeed,
    SLOT_ZONES, placeSlots, settledPlaces, slotOptions, slotRows, placeName, keptAfterRemoval, weaponDef, equippedDefs, equipmentFits, validateCraft, weaponFigures, validateFleet, energyStats
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
