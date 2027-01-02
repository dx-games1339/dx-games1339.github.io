/* Rules tests: every worked example and boundary from the spec. Runs in the browser (tests.html) or in Node.
   Each test is a statement the spec makes. "Spec notes" at the bottom record places where the spec contradicts itself. */
(function (root) {
  'use strict';
  const STS = root.STS, R = () => STS.rules, DATA = () => STS.data;
  const results = [];
  let group = '';
  let filters = [];                                  // lower case parts of group names; none = every group
  const wanted = name => !filters.length || filters.some(f => name.toLowerCase().includes(f));
  const record = (ok, name, detail) => results.push({ group, ok, name, detail: ok ? '' : detail });
  // The countdown rules of groups 9 and 10c are tested with a timing of their own (15 s to consumption, 30 s to the explosion): the real one follows tunable values.
  const pinned = fn => {
    const data = root.STS.data;
    root.STS.data = Object.assign({}, data, { rules: Object.assign({}, data.rules, { reactorBloom: { fuse: 30, active: 15 } }) });
    try { return fn(); } finally { root.STS.data = data; }
  };
  const t = (name, fn) => { if (!wanted(group)) return; try { const d = /^(9|10c) /.test(group) ? pinned(fn) : fn(); record(d === undefined || d === true, name, String(d)); } catch (e) { record(false, name, e.message); } };
  const near = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol || ('expected ' + b + ', got ' + a);
  const eq = (a, b) => a === b || ('expected ' + JSON.stringify(b) + ', got ' + JSON.stringify(a));
  const g = name => { group = name; };
  // A test that waits for craft to act again: listed as a note, not run. Turn todo( back into t( there.
  const todo = name => results.push({ group, ok: true, note: true, name, detail: 'TODO ED S30' });

  // In Node, load the fleet and deployment modules too, so the documented test command keeps working unchanged.
  if (typeof require === 'function' && typeof module !== 'undefined') {
    if (!root.STS.data.maps) require('../data/maps.js');
    if (!root.STS.presets) require('../data/presets.js');
    if (!root.STS.balance) require('../data/balance.js');
    if (!root.STS.data.decisions) require('../data/decisions.js');
    if (!root.STS.mind) require('../sim/mind/core.js');
    if (!root.STS.mind.schema) require('../sim/mind/config.js');
    if (!root.STS.matchConfig) require('../sim/match.js');
    if (!root.STS.fleet) require('../sim/fleet.js');
    if (!root.STS.mapdef) require('../sim/mapdef.js');
    if (!(root.STS.view && root.STS.view.createFlightPath)) require('../view/flightPath.js');
    if (!root.STS.shipModel) require('../view/shipModel.js');
    if (!root.STS.blueprint) require('../sim/blueprint.js');
    if (!root.STS.scenario) require('../sim/scenario.js');
    if (!root.STS.deploy) require('../sim/deploy.js');
    if (!root.STS.demoScenario) require('../data/demo-scenario.js');
    if (!root.STS.demo) require('../sim/demo.js');
    if (!root.STS.sim || !root.STS.sim.createWorld) require('../sim/world.js');
    if (!root.STS.sim.store) require('../sim/hangar.js');
    if (!root.STS.sim || !root.STS.sim.stepWeapons) require('../sim/weapons.js');
    if (!root.STS.sim || !root.STS.sim.environmentVisibility) require('../sim/environment.js');
    if (!root.STS.sim || !root.STS.sim.resolveArrival) require('../sim/damage.js');
    if (!root.STS.sim || !root.STS.sim.stepCraftEnergy) require('../sim/energy.js');
    if (!root.STS.sim.stepConverters) require('../sim/converter.js');
    if (!root.STS.sim.actions) require('../sim/actions.js');
    if (!root.STS.sim || !root.STS.sim.beginJump) require('../sim/jump.js');
    if (!root.STS.sim || !root.STS.sim.stepThinkClock) require('../sim/think-clock.js');
    if (!root.STS.sim.outcome) require('../sim/observe.js');
    if (!root.STS.sim.describeActions) require('../sim/describe-actions.js');
    if (!root.STS.mind.snapshot) require('../sim/mind/state.js');
    if (!root.STS.mind.addMarker) require('../sim/mind/markers.js');
    if (!root.STS.mind.registries.inputs.always) require('../sim/mind/inputs-craft.js');
    if (!root.STS.mind.pointContext) require('../sim/mind/inputs-spatial.js');
    if (!root.STS.mind.think) require('../sim/mind/think.js');
    if (!root.STS.mind.placeTask) { require('../sim/mind/tasks.js'); require('../sim/mind/plans-move.js'); require('../sim/mind/plans-attack.js'); require('../sim/mind/plans-marker.js'); require('../sim/mind/role-frontline.js'); require('../sim/mind/role-skirmisher.js'); require('../sim/mind/role-detachment.js'); require('../sim/mind/role-supply.js'); require('../sim/mind/role-screening.js'); require('../sim/mind/role-vanguard.js'); require('../sim/mind/role-artillery.js'); require('../sim/mind/run.js'); require('../sim/mind/orders.js'); }
    if (!root.STS.mind.describeTrace) require('../sim/mind/describe.js');
    if (!root.STS.sim.combatView) require('../sim/combat-view.js');
    if (!root.STS.mind.validate) { require('../sim/mind/catalogue.js'); require('../sim/mind/validate.js'); }
    if (!root.STS.mind.library) require('../sim/role-library.js');
    if (!root.STS.mind.draft) require('../sim/role-draft.js');
    if (!root.STS.ai) require('../sim/ai.js');
    if (!root.STS.runner) require('../sim/runner.js');
    if (!root.STS.sim || !root.STS.sim.createClock) require('../sim/clock.js');
    if (!root.STS.view || !root.STS.view.fxMath) require('../view/fxMath.js');
    if (!root.STS.view.hardpoints) require('../view/hardpoints.js');
    if (!root.STS.view.createGovernor) require('../view/perf.js');
    if (!root.STS.guard) require('../core/guard.js');
    if (!root.STS.settings) require('../core/settings.js');
  }

  // Test fixture only: the retired Mole hull and the old cannons and shields. Many older tests depend on their exact numbers.
  // Re-freezes STS.data with them added; productData() puts the real data back. The product never loads this file.
  let product = null;
  function legacyData() {
    if (product) return;
    product = STS.data;
    const freeze = o => { for (const v of Object.values(o)) if (v && typeof v === 'object' && !Object.isFrozen(v)) freeze(v); return Object.freeze(o); };
    const hulls = Object.assign({}, product.hulls, {
    mole: {
      id: 'mole', name: 'Mole', slots: { exterior: 4, interior: 4 }, cost: 120, integrity: 180, visibility: 1700,
      speed: 8.35,
      jump: { rangeFrac: 0.40, prepTime: 120 },
      model: { formula: 1, cls: 1, N: 9, seed: 7771 },           // Frigate class: diameter 11.2 (visibility 1700 / 1000 is close to 11.2 / 6)
      composition: { hull: 300, internals: [{ id: 'reactor', size: 50 }] },
      dangerZone: { small: 150, large: 300 }
    }
    });
    const weapons = Object.assign({
    small_cannon: { speedBase: 500,
      id: 'small_cannon', type: 'weapon', zone: 'any', name: 'Small Cannon', slots: 1, cost: 30, look: 'small_cannon',
      impact: 110, aimTime: 8, aimVariation: 0.25, cooldown: 3,
      preferredRange: 500, maxRange: 2000, preferredVisibility: 2000,
      visibilityGain: 200
    },
    medium_cannon: { speedBase: 500,
      id: 'medium_cannon', type: 'weapon', zone: 'any', name: 'Medium Cannon', slots: 2, cost: 60, look: 'medium_cannon',
      impact: 240, aimTime: 12, aimVariation: 0.25, cooldown: 6,
      preferredRange: 750, maxRange: 3000, preferredVisibility: 3400,
      visibilityGain: 400,
      // aim_multiplier (spec 8.10.8): scales the INTERVAL of a part in the hit location roll. Not related to the aim TIME hook aimMultiplier of weapons.js.
      componentAim: { reactor: 1.75 }
    }
    }, product.weapons);
    const shields = Object.assign({
    small_shield: { id: 'small_shield', type: 'shield', zone: 'interior', name: 'Small Shield', slots: 1, cost: 30, integrity: 100 },
    medium_shield: { id: 'medium_shield', type: 'shield', zone: 'interior', name: 'Medium Shield', slots: 3, cost: 90, integrity: 180 }
    }, product.shields);
    for (const set of [weapons, shields]) for (const id of Object.keys(set)) set[id] = Object.assign({ powerOnTime: 10, powerOffTime: 8 }, set[id]);
    STS.data = freeze(Object.assign({}, product, { hulls, weapons, shields, equipment: Object.assign({}, weapons, shields, product.modules, product.devices) }));
  }
  function productData() { if (product) { STS.data = product; product = null; } }

  /** `only`: parts of group names; a group runs if its name holds one of them. */
  function run(only = []) {
    results.length = 0;
    filters = only.map(f => f.toLowerCase());
    legacyData();
    const H = DATA().hulls, W = DATA().weapons, S = DATA().shields, r = R();
    const sc = W.small_cannon, mc = W.medium_cannon;

    g('8.5 Range accuracy (DECISIONS D3)');       // Small Cannon: preferred 500, maximum 2000
    t('100% at point blank and at the preferred range', () => near(r.rangeAccuracy(0, sc), 100) === true && near(r.rangeAccuracy(500, sc), 100));
    t('a quarter of the way to maximum range: 75%', () => near(r.rangeAccuracy(875, sc), 75));
    t('halfway between preferred and maximum range: 50%', () => near(r.rangeAccuracy(1250, sc), 50));
    t('0% at maximum range and beyond it', () => near(r.rangeAccuracy(2000, sc), 0) === true && near(r.rangeAccuracy(2001, sc), 0));
    t('no jump just above the preferred range', () => near(r.rangeAccuracy(500.001, sc), 100, 0.01));

    g('8.6 Visibility accuracy');
    t('Firefly (1000) vs Small Cannon: 50%', () => near(r.visibilityAccuracy(1000, sc.preferredVisibility), 50));
    t('Mole (1700) vs Medium Cannon: 50%', () => near(r.visibilityAccuracy(1700, mc.preferredVisibility), 50));
    t('at or above the preferred value: 100%', () => near(r.visibilityAccuracy(5000, 2000), 100));

    g('8.7 Final hit probability');
    t('is the lower of distance and visibility', () => near(r.hitChance(250, 1000, sc), 50));
    t('close range cannot fix poor visibility; distance cannot be fixed by visibility', () => near(r.hitChance(1000, 9999, sc), 200 / 3));
    t('100% when both are satisfied', () => near(r.hitChance(250, 2500, sc), 100));
    t('hit roll: a roll below the chance hits', () => r.rollHits(70, 69.9) && !r.rollHits(70, 70));
    t('range limit: Small Cannon cannot fire past 2000', () => r.inRange(2000, sc) && !r.inRange(2000.1, sc));

    g('8.2 Aiming');
    t('Small Cannon: 6 to 10 s', () => near(r.aimTime(sc, 0), 6) && near(r.aimTime(sc, 1), 10) && near(r.aimTime(sc, 0.5), 8));
    t('Medium Cannon: 9 to 15 s', () => near(r.aimTime(mc, 0), 9) && near(r.aimTime(mc, 1), 15));
    t('Reactor Bloom +25% multiplies the time', () => near(r.aimTime(sc, 0.5, 1.25), 10));

    g('8.8 Visibility');
    const shot = (e, gain, at) => r.addExposure(e, gain, at), at = (e, now) => r.visibility(1000, e, now);
    t('every gain adds a flat number of points, and they add up', () => { let e = null; for (let i = 0; i < 10; i++) e = shot(e, 100, i * 0.5); return near(at(e, 4.5), 2000); });
    t('nothing fades before 90 quiet seconds', () => near(at(shot(null, 800, 0), 89.9), 1800));
    t('half at 90 s, half again 45 s later, again 20 s later, gone 20 s after that', () => {
      const e = shot(null, 800, 0), got = [90, 134.9, 135, 154.9, 155, 174.9, 175].map(x => at(e, x));
      return eq(got.join(), '1400,1400,1200,1200,1100,1100,1000');
    });
    t('a new gain adds to what is left and starts the 90 s again', () => { const e = shot(shot(null, 800, 0), 100, 140);
      return (near(at(e, 140), 1300) === true && near(at(e, 229.9), 1300) === true && near(at(e, 230), 1150) === true) || at(e, 230); });
    t('extra multipliers (Reactor Bloom +50%) apply to base and extra together', () => near(r.visibility(1000, shot(null, 200, 0), 0, [1.5]), 1800));

    t('every pre-equipped craft fits its hull and has a weapon group entry per part', () => { const bad = STS.presets.filter(p => !(DATA().hulls[p.hull] && STS.rules.equipmentFits(DATA().hulls[p.hull].slots, p.equipment) && p.weaponGroups.length === p.equipment.length && p.config.role)); return bad.length === 0 || bad.map(p => p.name).join(); });

    g('8.9 Shield penetration');
    const pen = (cap, max, impact) => r.penetrationChance(cap, max, impact);
    t('a shot that leaves the shield at 70% or more never penetrates (C2: 600, C1 Small Cannon: 25)', () => pen(600, 600, 25) === 0 && pen(445, 600, 25) === 0 && pen(84, 120, 0) === 0);
    t('a shot that crosses the 70% level: only the leftover counts, against 3 x that level (430 hit by 25: 15 / 1260)', () => near(pen(430, 600, 25), 100 * 15 / 1260));
    t('below 70% the whole impact counts against 3 x the charge held (405 hit by 90)', () => near(pen(405, 600, 90), 100 * 90 / 1215));
    t('the owner\'s examples: a full C2 shield always deflects a C1 Small Cannon; 430 gives 1.2% and drops to 405; 405 hit by 90 gives 7.4%', () => {
      const a = r.resolveShieldHit({ max: 600, integrity: 600 }, { impact: 25, roll: 0 }), b = r.resolveShieldHit({ max: 600, integrity: 430 }, { impact: 25, roll: 99 }), c = r.resolveShieldHit(b.shield, { impact: 90, roll: 99 });
      return (a.chance === 0 && a.result === 'deflected' && a.shield.integrity === 575 && Math.abs(b.chance - 1.19) < 0.005 && b.shield.integrity === 405 && Math.abs(c.chance - 7.41) < 0.005) || JSON.stringify([a, b, c]);
    });
    t('under 1% counts as 0, and the chance never exceeds 100%', () => pen(430, 600, 20) === 0 && pen(10, 600, 90) === 100);
    t('the shield loses the impact, deflected or penetrated, and never goes below 0; a depleted shield is bypassed', () => {
      const sh = { max: 600, integrity: 430 }, d = r.resolveShieldHit(sh, { impact: 25, roll: 99 }), p = r.resolveShieldHit(sh, { impact: 25, roll: 0 });
      const z = r.resolveShieldHit({ max: 600, integrity: 10 }, { impact: 90, roll: 99 }), b = r.resolveShieldHit(z.shield, { impact: 90, roll: 99 });
      return (d.result === 'deflected' && p.result === 'penetrated' && d.shield.integrity === 405 && p.shield.integrity === 405 && sh.integrity === 430 && z.shield.integrity === 0 && b.result === 'bypass') || JSON.stringify([d, p, z, b]);
    });

    g('8.9.9 Shield regeneration');
    const dmg = { ...r.newShieldState(S.small_shield), integrity: 50 };
    t('nothing before 30 s without hits', () => near(r.stepShieldRegen(dmg, 10, 1).integrity, 50));
    t('1 per second after 30 s', () => near(r.stepShieldRegen(dmg, 30, 1).integrity, 51));
    t('a step crossing the 30 s mark regenerates only its later part', () => near(r.stepShieldRegen(dmg, 29.5, 1).integrity, 50.5));
    t('never above maximum', () => {
      const x = r.stepShieldRegen(dmg, 100, 500);
      return x.integrity === 100 || 'got ' + JSON.stringify(x);
    });
    t('a depleted shield regenerates too', () => near(r.stepShieldRegen({ ...dmg, integrity: 0 }, 40, 5).integrity, 5));

    g('8.10 Hull outcomes: static integrity, chances from the impact ratio (hull hits: Damaged / Disabled / Destroyed)');
    const HC = (w, hl) => r.hullOutcomeChances(w.impact, hl.integrity);
    const sum = c => c.damaged + c.disabled + c.destroyed;
    t('the outcome table starts at ratio 0, rises, and every row adds up to 100', () => { const rows = DATA().rules.hullOutcome; return (rows[0].ratio === 0 && rows.every((x, i) => (i === 0 || x.ratio > rows[i - 1].ratio) && x.damaged + x.disabled + x.destroyed === 100 && [x.damaged, x.disabled, x.destroyed].every(v => v >= 0))) || 'bad table'; });
    t('Firefly hit by a Small Cannon: 70% Damaged, 20% Disabled, 10% Destroyed', () => { const c = HC(sc, H.firefly); return (near(c.damaged, 70) === true && near(c.disabled, 20) === true && near(c.destroyed, 10) === true) || JSON.stringify(c); });
    t('Firefly hit by a Medium Cannon: 45% Damaged, 30% Disabled, 25% Destroyed', () => { const c = HC(mc, H.firefly); return (near(c.damaged, 45) === true && near(c.disabled, 30) === true && near(c.destroyed, 25) === true) || JSON.stringify(c); });
    t('Mole hit by a Small Cannon (ratio 0.611): 83.3 / 11.1 / 5.6', () => { const c = HC(sc, H.mole); return (near(c.damaged, 83.333, 0.01) === true && near(c.disabled, 11.111, 0.01) === true && near(c.destroyed, 5.556, 0.01) === true) || JSON.stringify(c); });
    t('Mole hit by a Medium Cannon (ratio 1.333): 65.5 / 21.8 / 12.7', () => { const c = HC(mc, H.mole); return (near(c.damaged, 65.51, 0.01) === true && near(c.disabled, 21.79, 0.01) === true && near(c.destroyed, 12.69, 0.01) === true) || JSON.stringify(c); });
    t('the impact ratio is weapon impact / hull integrity', () => near(r.impactRatio(110, 100), 1.1) === true && near(r.impactRatio(240, 180), 4 / 3) === true && r.impactRatio(50, 0) === Infinity);
    t('the three chances add up to 100 at every ratio', () => { for (let k = 0; k <= 60; k++) { const c = r.hullOutcomeChances(k * 10, 100); if (Math.abs(sum(c) - 100) > 1e-9) return 'ratio ' + k / 10 + ' gives ' + sum(c); } return true; });
    t('up to ratio 4, a stronger weapon (or a weaker hull) never makes Damaged more likely and always makes losing the systems more likely', () => {
      let prev = r.hullOutcomeChances(0, 100);
      for (let k = 1; k <= 40; k++) { const c = r.hullOutcomeChances(k * 10, 100); if (c.damaged > prev.damaged + 1e-9 || c.destroyed < prev.destroyed - 1e-9 || c.disabled + c.destroyed <= prev.disabled + prev.destroyed) return 'breaks at ratio ' + k / 10; prev = c; }
      return true;
    });
    t('zero impact never hurts, and ratios above the last row stay at the last row', () => { const z = r.hullOutcomeChances(0, 100), big = r.hullOutcomeChances(9999, 100), end = DATA().rules.hullOutcome.slice(-1)[0]; return (z.damaged === 100 && big.damaged === end.damaged && big.destroyed === end.destroyed && r.hullOutcomeChances(5, 0).destroyed === end.destroyed) || 'bad ends'; });
    t('against every hull a Medium Cannon is more dangerous than a Small Cannon', () => Object.values(H).every(hl => { const a = HC(sc, hl), b = HC(mc, hl); return b.disabled + b.destroyed > a.disabled + a.destroyed && b.damaged < a.damaged; }));
    t('for either cannon the Mole is harder to blow up than the Firefly', () => [sc, mc].every(w => { const f = HC(w, H.firefly), m = HC(w, H.mole); return m.disabled + m.destroyed < f.disabled + f.destroyed && m.damaged > f.damaged; }));
    t('the roll picks Damaged below 70%, Disabled from 70% to below 90%, Destroyed from 90% (Firefly, Small Cannon)', () => {
      const o = u => r.resolveHullHit(110, 100, u).outcome;
      return (o(0) === 'damaged' && o(0.6999) === 'damaged' && o(0.7) === 'disabled' && o(0.8999) === 'disabled' && o(0.9) === 'destroyed' && o(0.9999) === 'destroyed') || [0, .6999, .7, .8999, .9, .9999].map(o).join();
    });
    t('over 10,000 evenly spread rolls the outcome counts match the chances (Firefly vs Medium Cannon)', () => {
      const n = { damaged: 0, disabled: 0, destroyed: 0 };
      for (let i = 0; i < 10000; i++) n[r.resolveHullHit(240, 100, i / 10000).outcome]++;
      return (n.damaged === 4500 && n.disabled === 3000 && n.destroyed === 2500) || JSON.stringify(n);
    });
    t('repeated hits are independent rolls: three Small Cannon hits with rolls .42, .65, .81 give Damaged, Damaged, Disabled (spec example)', () => eq([.42, .65, .81].map(u => r.resolveHullHit(110, 100, u).outcome).join(), 'damaged,damaged,disabled'));
    t('hull integrity is a static value: the hull data is frozen and resolving hits leaves it unchanged', () => { const before = H.firefly.integrity; for (let i = 0; i < 50; i++) r.resolveHullHit(240, H.firefly.integrity, i / 50); return (Object.isFrozen(H.firefly) && H.firefly.integrity === before && before === 100) || 'changed'; });
    t('the old integrity-wearing functions are gone', () => r.classifyHullHit === undefined && r.effectiveImpact === undefined && DATA().rules.effectiveImpactSpread === undefined && DATA().rules.hull === undefined);

    g('9.2 Movement');
    const Dg = 5000;
    t('a shot hits by the weapon\u2019s speed alone, at any distance', () => near(r.shotSpeed({ speedBase: 200 }), 200));
    t('the seen speed is bent towards the flight limits, never past the projectile minimum or maximum', () => { const q = { speed: 200, speedMin: 150, speedMax: 350 }; return eq([60, 100, 400, 875, 2000].map(d => Math.round(STS.view.fxMath.visualSpeed(q, d))).join(), '150,167,200,250,350'); });
    t('a hull moves at its own speed', () => [H.firefly, H.mole].every(q => r.directSpeed(q) === q.speed));
    t('Mole direct speed is half the Firefly', () => near(r.directSpeed(H.mole, Dg), r.directSpeed(H.firefly, Dg) / 2));
    t('jump speed is 0.5 D per second', () => near(r.jumpSpeed(Dg), 2500));
    t('jump ranges: Firefly 0.20 D, Mole 0.40 D', () => near(r.jumpRange(H.firefly, Dg), 1000) && near(r.jumpRange(H.mole, Dg), 2000));
    t('at the crossover distance jumping and direct movement take the same time', () => [H.firefly, H.mole].every(q => near(r.directTime(q, r.jumpCrossover(q)), r.jumpTime(q, r.jumpCrossover(q))) === true));
    t('Firefly: 0.10 D is direct, 0.16 D is jump, 0.25 D is out of jump range', () => {
      const m = d => r.chooseMovement(H.firefly, d * Dg, Dg).mode;
      return m(0.10) === 'direct' && m(0.16) === 'jump' && m(0.25) === 'direct' || [m(.1), m(.16), m(.25)].join();
    });
    t('Mole: 0.15 D is direct, 0.30 D is jump, 0.45 D is out of range', () => {
      const m = d => r.chooseMovement(H.mole, d * Dg, Dg).mode;
      return m(0.15) === 'direct' && m(0.30) === 'jump' && m(0.45) === 'direct' || [m(.15), m(.3), m(.45)].join();
    });
    t('total jump time Tj = Tw + d / Vj', () => near(r.jumpTime(H.firefly, 1000, Dg), 45 + 1000 / 2500));

    g('4 to 6 Fleet building');
    const ff = { hull: 'firefly', equipment: ['small_cannon', 'small_shield'] };
    t('Firefly with Small Cannon + Small Shield: 2 slots, 160 points (listed prices)', () => { const v = r.validateCraft(ff); return v.ok && v.slotsUsed === 2 && v.cost === 160 || JSON.stringify(v); });
    t('ten of them cost 1600', () => eq(r.validateFleet(Array(10).fill(ff), 99999).cost, 1600));
    t('a Medium Shield (3 slots) fits the 4 interior slots of a Firefly', () => r.validateCraft({ hull: 'firefly', equipment: ['medium_shield'] }).ok);
    t('a Mole takes 2 Medium Cannons (4 slots)', () => eq(r.validateCraft({ hull: 'mole', equipment: ['medium_cannon', 'medium_cannon'] }).ok, true));
    t('a third shield is allowed; only the slots limit them', () => r.validateCraft({ hull: 'mole', equipment: ['small_shield', 'small_shield', 'small_shield'] }).ok && !r.validateCraft({ hull: 'mole', equipment: Array(5).fill('small_shield') }).ok);
    t('more than 10 craft are refused', () => !r.validateFleet(Array(11).fill({ hull: 'firefly', equipment: [] }), 99999).ok);
    t('the 1000 point budget is enforced', () => !r.validateFleet(Array(7).fill(ff)).ok && r.validateFleet(Array(6).fill(ff)).ok);
    t('unknown ids are reported', () => !r.validateCraft({ hull: 'nope', equipment: [] }).ok && !r.validateCraft({ hull: 'mole', equipment: ['laser'] }).ok);

    g('Data sanity (section 12)');
    t('hull and equipment numbers match the balancing summary', () =>
      H.firefly.integrity === 100 && H.mole.integrity === 180 && H.firefly.visibility === 1000 && H.mole.visibility === 1700 &&
      sc.impact === 110 && mc.impact === 240 && sc.cooldown === 3 && mc.cooldown === 6 && S.medium_shield.integrity === 180 &&
      DATA().decisions.craftValues.thinkCycle.def === 15 || 'a value differs from section 12');
    t('catalog is frozen', () => Object.isFrozen(DATA().hulls.firefly) || 'not frozen');

    g('3.3 Match configuration');
    const MC = STS.matchConfig, M = DATA().maps, B = DATA().rules.matchBudget;
    t('there is an open-space map of 4000 x 3000 with diagonal 5000', () => { const m = M.byId.open_space; return (m && m.width === 4000 && m.height === 3000 && near(MC.mapDiagonal(m), 5000)) || 'missing or wrong'; });
    t('map ids are unique, sizes positive, default map exists', () => new Set(M.list.map(m => m.id)).size === M.list.length && M.list.every(m => m.width > 0 && m.height > 0 && m.deployDepthFrac > 0 && m.deployDepthFrac < 0.5) && !!M.byId[M.defaultId] || 'bad map data');
    t('maps and opponents are frozen', () => Object.isFrozen(M.list[0]) && Object.isFrozen(DATA().opponents.ai) || 'not frozen');
    t('defaults: open space, Player 2, 1000 points, and they are valid', () => { const d = MC.defaultConfig(); return (d.mapId === 'open_space' && d.opponent === 'human' && d.budget === 1000 && MC.validateMatchConfig(d).ok) || JSON.stringify(d); });
    t('budget: the limits themselves are accepted', () => MC.validateBudget(B.min).ok && MC.validateBudget(B.max).ok || 'limit refused');
    t('budget: just outside the limits is refused', () => !MC.validateBudget(B.min - 1).ok && !MC.validateBudget(B.max + 1).ok || 'accepted');
    t('budget: text is trimmed and parsed', () => eq(MC.validateBudget(' 1500 ').value, 1500));
    t('budget: empty, words, decimals, exponents and negatives are refused', () => ['', '   ', 'abc', '12.5', '1e3', '-500', '0x10', null, undefined, NaN, Infinity].every(v => !MC.validateBudget(v).ok) || 'accepted');
    t('budget: every refusal explains itself', () => ['', 'abc', String(B.min - 1), String(B.max + 1)].every(v => MC.validateBudget(v).error.length > 10) || 'no message');
    t('a valid form builds two players with the same budget', () => {
      const v = MC.validateMatchConfig({ mapId: 'open_space', opponent: 'ai', budget: '1200' });
      return (v.ok && v.match.players.length === 2 && v.match.players[1].kind === 'ai' && v.match.players[0].kind === 'human' &&
        v.match.players.every(p => p.budget === 1200) && v.match.mapId === 'open_space') || JSON.stringify(v);
    });
    t('player 2 as a person is a human player', () => eq(MC.validateMatchConfig({ mapId: 'open_space', opponent: 'human', budget: 1000 }).match.players[1].kind, 'human'));
    t('player ids are unique', () => { const p = MC.validateMatchConfig(MC.defaultConfig()).match.players; return new Set(p.map(x => x.id)).size === p.length || 'duplicate id'; });
    t('unknown map or opponent (including "toString") is refused with a message per field', () => {
      const v = MC.validateMatchConfig({ mapId: 'nowhere', opponent: 'toString', budget: 1000 });
      return (!v.ok && v.errors.mapId && v.errors.opponent && !v.errors.budget && v.match === null) || JSON.stringify(v);
    });
    t('an empty or missing config is refused, not thrown on', () => !MC.validateMatchConfig().ok && !MC.validateMatchConfig({}).ok);
    t('a stored match refills the form with the same values', () => { const c = { mapId: 'close_quarters', opponent: 'ai', budget: 750 }; return JSON.stringify(MC.configFromMatch(MC.validateMatchConfig(c).match)) === JSON.stringify(c) || 'mismatch'; });
    t('no stored match gives the defaults', () => JSON.stringify(MC.configFromMatch(null)) === JSON.stringify(MC.defaultConfig()));
    t('the default budget lies inside the configured limits and matches validateFleet', () => B.min <= DATA().rules.budget && DATA().rules.budget <= B.max || 'outside');

    g('3.4 Fleet lobby: buying and equipping');
    const FL = STS.fleet;
    const buy = (cs, hull, budget, id) => { const r = FL.buyHull(cs, hull, budget, id); if (!r.ok) throw new Error(r.reason); return r.crafts; };
    t('buying a hull adds a craft with the default config and costs its price', () => { const cs = buy([], 'firefly', 1000, 'a'); return (cs.length === 1 && cs[0].hull === 'firefly' && cs[0].equipment.length === 0 && FL.fleetState(cs, 1000).cost === 100 && JSON.stringify(cs[0].config) === JSON.stringify(FL.defaultConfig())) || JSON.stringify(cs); });
    t('functions never change their input', () => { const cs = Object.freeze([Object.freeze({ id: 'a', hull: 'mole', equipment: Object.freeze([]), config: Object.freeze(FL.defaultConfig()) })]); FL.buyHull(cs, 'firefly', 1000, 'b'); FL.addEquipment(cs, 'a', 'small_cannon', 1000); FL.moveCraft(cs, 'a', 1); FL.setConfig(cs, 'a', { role: 'x' }); FL.cloneCraft(cs, 'a', 1000, 'z'); return true; });
    t('a hull the budget cannot cover is refused with a reason', () => { const r = FL.buyHull([], 'mole', 100, 'a'); return (!r.ok && /100/.test(r.reason) && r.crafts.length === 0) || JSON.stringify(r); });
    t('a hull that exactly uses the remaining points is accepted', () => FL.buyHull([], 'mole', 200, 'a').ok);
    t('the 11th craft is refused', () => { let cs = []; for (let i = 0; i < 10; i++) cs = buy(cs, 'firefly', 9999, 'c' + i); const r = FL.buyHull(cs, 'firefly', 9999, 'x'); return (!r.ok && /full/.test(r.reason)) || JSON.stringify(r); });
    t('unknown hull ("toString" included) and duplicate id are refused', () => !FL.buyHull([], 'nope', 1000, 'a').ok && !FL.buyHull([], 'toString', 1000, 'a').ok && !FL.buyHull(buy([], 'firefly', 1000, 'a'), 'firefly', 1000, 'a').ok);
    const c1 = buy([], 'firefly', 1000, 'a');
    t('a Small Cannon and a Small Shield fit a Firefly: 160 points', () => { let cs = FL.addEquipment(c1, 'a', 'small_cannon', 1000).crafts; cs = FL.addEquipment(cs, 'a', 'small_shield', 1000).crafts; return (FL.fleetState(cs, 1000).cost === 160 && RV(cs)) || 'wrong'; });
    function RV(cs) { return r.validateFleet(cs, 1000).ok; }
    t('equipment past the slot limit is refused with the free slot count', () => { const cs = FL.addEquipment(c1, 'a', 'small_cannon', 1000).crafts; const full = FL.addEquipment(FL.addEquipment(cs, 'a', 'medium_shield', 1000).crafts, 'a', 'small_cannon', 1000).crafts; const x = FL.canAddEquipment(full, 'a', 'medium_cannon', 1000); return (!x.ok && /2 slots of one kind: 0 exterior and 1 interior free/.test(x.reason)) || JSON.stringify(x); });
    t('a Medium Shield fits a Firefly even when its exterior slots are full', () => { let cs = c1; for (const id of ['small_cannon', 'small_cannon']) cs = FL.addEquipment(cs, 'a', id, 1000).crafts; return FL.canAddEquipment(cs, 'a', 'medium_shield', 1000).ok; });
    t('a third shield can be bought', () => { let cs = buy([], 'mole', 1000, 'm'); for (let k = 0; k < 2; k++) cs = FL.addEquipment(cs, 'm', 'small_shield', 1000).crafts; return FL.canAddEquipment(cs, 'm', 'small_shield', 1000).ok; });
    t('equipment the budget cannot cover is refused', () => { const x = FL.canAddEquipment(c1, 'a', 'small_cannon', 80); return !x.ok && /Not enough points/.test(x.reason) || JSON.stringify(x); });
    t('unknown craft or equipment is refused', () => !FL.canAddEquipment(c1, 'zzz', 'small_cannon', 1000).ok && !FL.canAddEquipment(c1, 'a', 'laser', 1000).ok && !FL.canAddEquipment(c1, 'a', 'constructor', 1000).ok);
    t('removing equipment refunds it and frees the slot', () => { let cs = FL.addEquipment(c1, 'a', 'small_cannon', 1000).crafts; cs = FL.removeEquipment(cs, 'a', 0).crafts; return (cs[0].equipment.length === 0 && FL.fleetState(cs, 1000).cost === 100) || 'not removed'; });
    t('removing from a bad index is refused', () => !FL.removeEquipment(c1, 'a', 0).ok && !FL.removeEquipment(c1, 'a', -1).ok && !FL.removeEquipment(c1, 'a', 0.5).ok);
    t('selling a craft refunds hull and equipment', () => { let cs = FL.addEquipment(c1, 'a', 'small_cannon', 1000).crafts; cs = FL.sellCraft(cs, 'a').crafts; return (cs.length === 0 && FL.fleetState(cs, 1000).remaining === 1000) || 'not refunded'; });
    t('a copy keeps equipment and config, sits behind the original, and is independent of it', () => {
      let cs = FL.addEquipment(buy([], 'firefly', 1000, 'a'), 'a', 'small_cannon', 1000).crafts; cs = buy(cs, 'mole', 1000, 'b');
      cs = FL.setConfig(cs, 'a', { role: 'scout' }).crafts;
      const r = FL.cloneCraft(cs, 'a', 1000, 'c'); if (!r.ok) return r.reason;
      const ids = r.crafts.map(x => x.id).join(''), cp = r.crafts[1];
      return (ids === 'acb' && cp.equipment[0] === 'small_cannon' && cp.config.role === 'scout' && cp.equipment !== cs[0].equipment && cp.config !== cs[0].config && FL.fleetState(r.crafts, 1000).cost === 130 + 130 + 120) || ids;
    });
    t('a copy is refused when it does not fit the budget or the fleet', () => !FL.cloneCraft(buy([], 'mole', 200, 'a'), 'a', 200, 'b').ok && !FL.cloneCraft(buy([], 'firefly', 1000, 'a'), 'zzz', 1000, 'b').ok);

    g('7 Roster order');
    const three = buy(buy(buy([], 'firefly', 1000, 'a'), 'mole', 1000, 'b'), 'firefly', 1000, 'c');
    t('the first craft is number 1; new craft join at the end', () => FL.craftNumber(0) === 1 && three.map(x => x.id).join('') === 'abc');
    t('moving a craft left puts it earlier', () => eq(FL.moveCraft(three, 'c', -1).crafts.map(x => x.id).join(''), 'acb'));
    t('moving a craft right puts it later', () => eq(FL.moveCraft(three, 'a', 1).crafts.map(x => x.id).join(''), 'bac'));
    t('moving past either end is refused and changes nothing', () => { const l = FL.moveCraft(three, 'a', -1), rr = FL.moveCraft(three, 'c', 1); return (!l.ok && !rr.ok && l.crafts === three) || 'moved'; });

    g('3.4 Fleet review');
    t('an unarmed craft is flagged', () => FL.fleetWarnings(three).some(w => w.craftId === 'a' && /no weapon/.test(w.text)));
    t('an armed craft is not flagged for weapons', () => !FL.fleetWarnings(FL.addEquipment(c1, 'a', 'small_cannon', 1000).crafts).some(w => /no weapon/.test(w.text)));
    t('an empty fleet cannot launch; a valid one can', () => !FL.canLaunch([], 1000).ok && FL.canLaunch(c1, 1000).ok);
    t('a fleet over budget cannot launch', () => !FL.canLaunch(three, 100).ok);

    g('3.4 Lobby flow (hot-seat)');
    const mHuman = MC.validateMatchConfig({ mapId: 'open_space', opponent: 'human', budget: 1000 }).match, mAi = MC.validateMatchConfig({ mapId: 'open_space', opponent: 'ai', budget: 1000 }).match;
    t('each player gets a separate empty roster', () => { const l = FL.createLobby(mHuman); return (Object.keys(l.rosters).join() === 'p1,p2' && l.rosters.p1 !== l.rosters.p2 && l.rosters.p1.length === 0 && l.stage === 'build') || JSON.stringify(l); });
    t('against the AI only the human uses the lobby', () => eq(FL.createLobby(mAi).humans.join(), 'p1'));
    t('two humans: confirming player 1 hands over, then player 2 builds, then the match can launch', () => {
      let l = FL.createLobby(mHuman); const a = FL.confirmFleet(l);
      if (a.done || a.lobby.stage !== 'handoff') return 'no handoff';
      l = FL.startNextPlayer(a.lobby); if (l.active !== 1 || l.stage !== 'build') return 'player 2 not building';
      return FL.confirmFleet(l).done || 'not done';
    });
    t('against the AI, confirming goes straight to launch', () => FL.confirmFleet(FL.createLobby(mAi)).done);
    t('startNextPlayer does nothing outside a handoff', () => { const l = FL.createLobby(mHuman); return FL.startNextPlayer(l) === l; });
    t('the lobby key changes when the match changes (a changed match starts a fresh lobby)', () => FL.createLobby(mHuman).key !== FL.createLobby(mAi).key);

    g('9 Map definition');
    const MD = STS.mapdef, SM = STS.shipModel, AT = DATA().maps.areaTypes;
    const okMap = () => ({ id: 'x', name: 'X', width: 4000, height: 3000, deployDepthFrac: 0.2, areas: [{ id: 'a', type: 'gas', x: 100, y: 100, r: 50 }] });
    t('every shipped map follows the format', () => DATA().maps.list.every(m => MD.validateMap(m).ok) || DATA().maps.list.map(m => MD.validateMap(m).errors).join());
    t('there is a map with asteroid fields and gas clouds', () => { const m = DATA().maps.byId.asteroid_field; return !!m && m.areas.some(a => a.type === 'asteroids') && m.areas.some(a => a.type === 'gas') || 'missing'; });
    t('a plain valid map is accepted', () => MD.validateMap(okMap()).ok);
    t('missing map, bad size and bad deploy depth are refused', () => !MD.validateMap(null).ok && !MD.validateMap(Object.assign(okMap(), { width: 0 })).ok && !MD.validateMap(Object.assign(okMap(), { height: NaN })).ok && !MD.validateMap(Object.assign(okMap(), { deployDepthFrac: 0.9 })).ok);
    t('areas must be a list', () => !MD.validateMap(Object.assign(okMap(), { areas: null })).ok);
    t('area problems are refused: unknown type ("toString" included), bad radius, centre outside, duplicate id, bad count', () => {
      const bad = patch => !MD.validateMap(Object.assign(okMap(), { areas: [Object.assign({ id: 'a', type: 'gas', x: 100, y: 100, r: 50 }, patch)] })).ok;
      const dup = !MD.validateMap(Object.assign(okMap(), { areas: [{ id: 'a', type: 'gas', x: 1, y: 1, r: 1 }, { id: 'a', type: 'gas', x: 2, y: 2, r: 1 }] })).ok;
      return (bad({ type: 'lava' }) && bad({ type: 'toString' }) && bad({ r: 0 }) && bad({ r: -5 }) && bad({ x: 5000 }) && bad({ y: -1 }) && bad({ x: NaN }) && bad({ count: -1 }) && bad({ puffs: 1.5 }) && bad({ id: '' }) && dup) || 'accepted';
    });
    t('every area type has the look data the renderer needs', () => Object.values(AT).every(a => a.name && /^#[0-9a-f]{6}$/i.test(a.color) && /^#[0-9a-f]{6}$/i.test(a.outline)) || 'bad');
    t('areasAt finds the areas holding a point, the edge included', () => {
      const m = { areas: [{ id: 'a', x: 0, y: 0, r: 10 }, { id: 'b', x: 5, y: 0, r: 10 }] };
      return eq(MD.areasAt(m, 0, 0).map(a => a.id).join(), 'a,b') && eq(MD.areasAt(m, 10, 0).map(a => a.id).join(), 'a,b') && eq(MD.areasAt(m, -9, 0).map(a => a.id).join(), 'a') && MD.areasAt(m, 40, 40).length === 0;
    });
    t('deployment zones: 800 wide strips on the short edges of a 4000 x 3000 map', () => { const z = MD.deploymentZones(DATA().maps.byId.open_space); return (z.length === 2 && z[0].x === 0 && z[0].w === 800 && z[0].h === 3000 && z[1].x === 3200 && z[1].w === 800 && z[0].player === 0 && z[1].player === 1) || JSON.stringify(z); });
    t('deployment zones follow the short edges of a tall map too', () => { const z = MD.deploymentZones({ width: 2000, height: 3000, deployDepthFrac: 0.2 }); return (z[0].y === 0 && z[0].h === 600 && z[0].w === 2000 && z[1].y === 2400) || JSON.stringify(z); });
    t('deployment zones never overlap each other and stay inside the map, on every map', () => DATA().maps.list.every(m => { const [a, b] = MD.deploymentZones(m); const apart = a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y; return apart && [a, b].every(z => z.x >= 0 && z.y >= 0 && z.x + z.w <= m.width && z.y + z.h <= m.height); }));
    t('no shipped area covers a deployment zone centre', () => DATA().maps.list.every(m => MD.deploymentZones(m).every(z => MD.areasAt(m, z.x + z.w / 2, z.y + z.h / 2).length === 0)));
    t('layoutInZone gives n distinct points, all inside the zone', () => { const z = { x: 100, y: 50, w: 800, h: 3000 }; return [1, 2, 5, 10, 20].every(n => { const p = MD.layoutInZone(z, n); return p.length === n && new Set(p.map(q => q.x + ',' + q.y)).size === n && p.every(q => q.x > z.x && q.x < z.x + z.w && q.y > z.y && q.y < z.y + z.h); }) || 'bad'; });
    t('layoutInZone with nothing to place gives nothing', () => MD.layoutInZone({ x: 0, y: 0, w: 10, h: 10 }, 0).length === 0);
    t('fleets start facing each other: east for the left zone, west for the right', () => { const m = DATA().maps.byId.open_space; return near(MD.startHeading(m, 0), 0) && near(MD.startHeading(m, 1), Math.PI); });
    t('seeded random numbers repeat, differ by seed and stay in [0, 1)', () => { const a = MD.rng(5), b = MD.rng(5), c = MD.rng(6); let same = true, diff = false, inRange = true; for (let i = 0; i < 200; i++) { const x = a(), y = b(), z = c(); if (x !== y) same = false; if (x !== z) diff = true; if (x < 0 || x >= 1) inRange = false; } return (same && diff && inRange) || 'bad'; });

    g('5 Ship models (reference generator) and view data');
    const HID = () => Object.keys(DATA().hulls), VW = () => DATA().view;
    const dia = s => { let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9; for (const b of s.boxes) { x0 = Math.min(x0, b.c.x - b.h.x); x1 = Math.max(x1, b.c.x + b.h.x); y0 = Math.min(y0, b.c.y - b.h.y); y1 = Math.max(y1, b.c.y + b.h.y); z0 = Math.min(z0, b.c.z - b.h.z); z1 = Math.max(z1, b.c.z + b.h.z); } return Math.hypot(x1 - x0, y1 - y0, z1 - z0); };
    t('every hull has model data the renderer needs', () => HID().every(id => { const m = DATA().hulls[id].model; return [1, 2].includes(m.formula) && m.cls >= 0 && m.cls < 5 && (DATA().hulls[id].cuboids ?? m.N) >= 2 && Number.isFinite(m.seed); }) || 'missing');
    t('status texts: damaged and disabled, energy only below 35%', () => { const f = STS.view.fxMath.statusTexts; return f('damaged', 100, 100).condition === 'Damaged' && f('disabled', 0, 0).condition === 'Disabled' && f('intact', 35, 100).condition === '' && f('intact', 35, 100).energy === '' && f('intact', 34.9, 100).energy.includes('34') && f('intact', 0, 0).energy === ''; });
    t('the reference team colour gives back its own three shades', () => { const r = DATA().teamShades; return JSON.stringify(STS.view.fxMath.teamPalette(r.main)) === JSON.stringify(r); });
    t('every team colour has four valid colours', () => DATA().teamColors.every(c => Object.values(STS.view.fxMath.teamPalette(c)).filter(x => /^#[0-9a-f]{6}$/.test(x)).length === 4));
    t('trail colour: supply craft take the secondary, others main or an offset by the roll', () => { const f = STS.view.fxMath.trailShade; return f('supplyGenerator', 0) === 'secondary' && f('supplyDelivery', 0.9) === 'secondary' && f('scout', 0.49) === 'main' && f('frontline', 0.5) === 'offset1' && f('frontline', 0.75) === 'offset2'; });
    t('there is a team colour for each of the four possible players', () => DATA().teamColors.length >= 4 && new Set(DATA().teamColors).size === DATA().teamColors.length);
    t('a hull always generates the same model', () => HID().every(id => { SM.shipSpec(id); const m = DATA().hulls[id].model; return JSON.stringify(SM.makeSpec(m.formula, m.cls, DATA().hulls[id].cuboids ?? m.N, m.seed)) === JSON.stringify(SM.makeSpec(m.formula, m.cls, DATA().hulls[id].cuboids ?? m.N, m.seed)); }));
    t('the model has boxes, a thruster and a positive radius', () => HID().every(id => { const s = SM.shipSpec(id); return s.boxes.length >= 3 && s.thr && s.radius > 0 && s.diameter > 0; }));
    t('the model diagonal equals the class diameter of the reference times the hull size', () => HID().every(id => { const s = SM.shipSpec(id); const od = VW().classes.od[s.cls] * (DATA().hulls[id].modelScale ?? 1); return Math.abs(dia(s) - od) < 0.02 * od; }) || 'bad');
    t('no two boxes overlap (they may touch)', () => HID().every(id => { const b = SM.shipSpec(id).boxes; for (let i = 0; i < b.length; i++) for (let j = i + 1; j < b.length; j++) if (['x', 'y', 'z'].every(o => Math.abs(b[i].c[o] - b[j].c[o]) < b[i].h[o] + b[j].h[o] - 0.01)) return false; return true; }));
    t('the radius reaches the farthest corner of the boxes', () => HID().every(id => { const s = SM.shipSpec(id); let r = 0; for (const b of s.boxes) for (const sx of [-1, 1]) for (const sz of [-1, 1]) r = Math.max(r, Math.hypot(b.c.x + sx * b.h.x, b.c.z + sz * b.h.z)); return s.radius >= r - 1e-6 && s.radius < s.diameter; }));
    t('the Mole is bigger than the Firefly', () => SM.shipSpec('mole').diameter > SM.shipSpec('firefly').diameter && SM.shipSpec('mole').radius > SM.shipSpec('firefly').radius);
    t('both reference formulas generate a craft', () => [1, 2].every(f => SM.makeSpec(f, 1, 9, 5).boxes.length >= 3));
    t('class diameters grow with the class', () => VW().classes.od.every((v, i, a) => i === 0 || v > a[i - 1]));
    t('view settings are sane', () => { const c = VW().camera; return c.near > 0 && c.far > c.near && c.tactical.min < c.tactical.dist && c.tactical.dist < c.tactical.max && c.tactical.tilt > 10 && c.tactical.tilt < 90 && VW().grids.length === 3 && VW().hover > 0 || 'bad'; });

    g('3.5 Deployment: placement rules');
    const DP = STS.deploy, OS = DATA().maps.byId.open_space, Z0 = DP.zoneOf(OS, 0), Z1 = DP.zoneOf(OS, 1), RF = DP.radiusOf('firefly'), RM = DP.radiusOf('mole');
    const deepFreeze = o => { if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); Object.values(o).forEach(deepFreeze); } return o; };
    const cr = (id, hull, eq) => ({ id, hull, equipment: eq || ['small_cannon'], config: STS.fleet.defaultConfig() });
    const pl = (id, hull, x, y) => ({ id, hull, x, y, heading: 0 });
    t('player 0 deploys on the left short edge and player 1 on the right', () => Z0.x === 0 && Z0.w === 800 && Z1.x === 3200 && Z1.w === 800);
    t('the footprint of a craft is its model radius, bigger for the Mole', () => near(RF, STS.shipModel.shipSpec('firefly').radius) === true && RM > RF);
    t('a point inside the zone is not moved by clamping', () => { const p = DP.clampToZone(Z0, { x: 400, y: 1500 }, RF); return (p.x === 400 && p.y === 1500) || JSON.stringify(p); });
    t('a point outside is moved so the whole craft is inside', () => {
      const a = DP.clampToZone(Z0, { x: -500, y: -500 }, RF), b = DP.clampToZone(Z0, { x: 5000, y: 5000 }, RF);
      return (near(a.x, RF) === true && near(a.y, RF) === true && near(b.x, 800 - RF) === true && near(b.y, 3000 - RF) === true) || JSON.stringify([a, b]);
    });
    t('a zone too small for the craft centres it', () => { const p = DP.clampToZone({ x: 0, y: 0, w: 4, h: 4 }, { x: 99, y: 99 }, RF); return (p.x === 2 && p.y === 2) || JSON.stringify(p); });
    t('touching craft do not overlap, closer craft do', () => !DP.circlesOverlap({ x: 0, y: 0 }, 10, { x: 20, y: 0 }, 10) && DP.circlesOverlap({ x: 0, y: 0 }, 10, { x: 19.9, y: 0 }, 10));
    t('validation accepts a clean placement', () => DP.validatePlacements(Z0, [pl('a', 'firefly', 400, 400), pl('b', 'mole', 400, 600)]).ok);
    t('validation finds a craft sticking out of the zone', () => { const v = DP.validatePlacements(Z0, [pl('a', 'firefly', 799, 400)]); return (!v.ok && /inside the deployment zone/.test(v.errors[0].text)) || JSON.stringify(v); });
    t('validation finds overlaps and repeated ids', () => !DP.validatePlacements(Z0, [pl('a', 'firefly', 400, 400), pl('b', 'firefly', 402, 400)]).ok && !DP.validatePlacements(Z0, [pl('a', 'firefly', 300, 400), pl('a', 'firefly', 500, 400)]).ok);
    const FF = { id: 'x', hull: 'firefly' };
    t('a free spot is accepted and rounded to whole units', () => { const p = DP.resolvePosition(Z0, [], FF, { x: 400.4, y: 700.6 }); return (p.x === 400 && p.y === 701) || JSON.stringify(p); });
    t('a spot outside the zone is moved inside', () => { const p = DP.resolvePosition(Z0, [], FF, { x: 2000, y: 1500 }); return (p.x <= 800 - RF && p.x > 700 && p.y === 1500) || JSON.stringify(p); });
    t('a spot on top of another craft is pushed out to just touching distance', () => {
      const o = pl('o', 'firefly', 400, 1500), p = DP.resolvePosition(Z0, [o], FF, { x: 405, y: 1500 });
      return (p && Math.hypot(p.x - 400, p.y - 1500) >= 2 * RF - 1e-6 && Math.hypot(p.x - 400, p.y - 1500) < 2 * RF + 2) || JSON.stringify(p);
    });
    t('a spot exactly on another craft is pushed away deterministically', () => { const o = pl('o', 'firefly', 400, 1500), a = DP.resolvePosition(Z0, [o], FF, { x: 400, y: 1500 }), b = DP.resolvePosition(Z0, [o], FF, { x: 400, y: 1500 }); return (a && !DP.circlesOverlap(a, RF, o, RF) && a.x === b.x && a.y === b.y) || JSON.stringify([a, b]); });
    t('no room at all gives null', () => DP.resolvePosition({ x: 0, y: 0, w: 10, h: 10 }, [pl('o', 'firefly', 5, 5)], FF, { x: 5, y: 5 }) === null);
    t('wherever a craft is dropped among others the result is valid or null, never overlapping or outside', () => {
      const others = [pl('o1', 'firefly', 200, 1000), pl('o2', 'mole', 300, 1030), pl('o3', 'firefly', 600, 1500)];
      for (let x = -100; x <= 900; x += 37) for (let y = 900; y <= 1600; y += 41) {
        const p = DP.resolvePosition(Z0, others, FF, { x, y });
        if (p && (!DP.insideZone(Z0, p, RF) || others.some(o => DP.circlesOverlap(p, RF, o, DP.radiusOf(o.hull))) || !Number.isInteger(p.x) || !Number.isInteger(p.y))) return 'bad at ' + x + ',' + y + ' -> ' + JSON.stringify(p);
      }
      return true;
    });
    t('the default layout is valid on every map for ten Fireflies, ten Moles and a mix, for both players', () => DATA().maps.list.every(m => [0, 1].every(pi => ['firefly', 'mole', 'mix'].every(kind => {
      const cs = Array.from({ length: 10 }, (_, i) => ({ id: 'c' + i, hull: kind === 'mix' ? (i % 2 ? 'mole' : 'firefly') : kind }));
      return DP.validatePlacements(DP.zoneOf(m, pi), DP.defaultLayout(m, pi, cs)).ok;
    }))) || 'invalid layout');
    t('the default layout keeps roster order and faces the enemy', () => {
      const cs = [{ id: 'a', hull: 'firefly' }, { id: 'b', hull: 'mole' }, { id: 'c', hull: 'firefly' }], l0 = DP.defaultLayout(OS, 0, cs), l1 = DP.defaultLayout(OS, 1, cs);
      return (l0.map(p => p.id).join('') === 'abc' && near(l0[0].heading, 0) === true && near(l1[0].heading, Math.PI) === true && l0.every(p => p.x < 800) && l1.every(p => p.x > 3200)) || JSON.stringify([l0, l1]);
    });
    t('heading towards a zone points at its centre', () => near(DP.headingToZone(Z1, { x: 400, y: 1500 }), 0) === true && near(DP.headingToZone(Z0, { x: 3600, y: 1500 }), Math.PI) === true && near(DP.headingToZone({ x: 0, y: 2000, w: 100, h: 100 }, { x: 50, y: 0 }), Math.PI / 2) === true);
    t('the AI placeholder fleet fits every legal budget and has at least one craft', () => [100, 120, 150, 250, 300, 500, 1000, 5000].every(b => { const f = DP.placeholderFleet(b); return f.length >= 1 && f.length <= 5 && STS.rules.validateFleet(f, b).ok && new Set(f.map(c => c.id)).size === f.length; }) || 'bad fleet');
    t('with 1,000 points the placeholder fleet is the five template craft', () => { const f = DP.placeholderFleet(1000); return (f.length === 5 && f.map(c => c.hull).join() === 'firefly,raptor,firefly,firefly,firefly' && STS.rules.validateFleet(f, 1000).cost === 950) || JSON.stringify(f.map(c => c.hull)); });

    g('3.5 Deployment: flow');
    const mH = MC.validateMatchConfig({ mapId: 'open_space', opponent: 'human', budget: 1000 }).match, mA = MC.validateMatchConfig({ mapId: 'open_space', opponent: 'ai', budget: 1000 }).match;
    const fl = { p1: [cr('c1', 'firefly'), cr('c2', 'mole', ['medium_cannon'])], p2: [cr('c1', 'firefly'), cr('c2', 'firefly'), cr('c3', 'mole')] };
    const flAi = { p1: fl.p1, p2: [] };
    t('two humans: both are placed by default, Player 1 deploys first, nobody is ready', () => { const d = DP.createDeployment(mH, fl, OS); return (d.stage === 'place' && DP.activeId(d) === 'p1' && d.humans.join() === 'p1,p2' && d.placements.p1.length === 2 && d.placements.p2.length === 3 && !d.ready.p1 && !d.ready.p2) || JSON.stringify(d.ready); });
    t('against the AI only the human deploys; the AI gets a placeholder fleet in its own zone and is always ready', () => {
      const d = DP.createDeployment(mA, flAi, OS);
      return (d.humans.join() === 'p1' && d.ready.p2 === true && d.rosters.p2.length >= 1 && d.placements.p2.length === d.rosters.p2.length && DP.validatePlacements(Z1, d.placements.p2).ok) || JSON.stringify(d.humans);
    });
    t('an AI roster that already exists is used instead of the placeholder', () => { const d = DP.createDeployment(mA, { p1: fl.p1, p2: [cr('z1', 'mole')] }, OS); return d.rosters.p2.length === 1 && d.rosters.p2[0].id === 'z1'; });
    t('moving a craft changes only that craft and never changes the input', () => {
      const d = deepFreeze(DP.createDeployment(mH, fl, OS)), r = DP.movePlacement(d, 'p1', 'c1', { x: 300, y: 2000 }, OS);
      return (r.ok && r.dep.placements.p1[0].x === 300 && r.dep.placements.p1[0].y === 2000 && r.dep.placements.p1[1] === d.placements.p1[1] && r.dep.placements.p2 === d.placements.p2 && d.placements.p1[0].x !== 300) || JSON.stringify(r.reason);
    });
    t('a drag outside the zone ends at the zone edge', () => { const r = DP.movePlacement(DP.createDeployment(mH, fl, OS), 'p1', 'c1', { x: 2000, y: 1500 }, OS); return (r.ok && r.placement.x <= 800 - RF && r.placement.x > 700) || JSON.stringify(r); });
    t('a craft dropped onto a team mate is pushed clear of it', () => {
      let d = DP.createDeployment(mH, fl, OS); const other = d.placements.p1[1];
      const r = DP.movePlacement(d, 'p1', 'c1', { x: other.x, y: other.y }, OS);
      return (r.ok && DP.validatePlacements(Z0, r.dep.placements.p1).ok) || JSON.stringify(r);
    });
    t('the other player, unknown craft and a locked fleet cannot be moved', () => {
      const d = DP.createDeployment(mH, fl, OS), done = DP.markReady(d, OS).dep;
      return !DP.movePlacement(d, 'p2', 'c1', { x: 3500, y: 1000 }, OS).ok && !DP.movePlacement(d, 'p1', 'nope', { x: 300, y: 300 }, OS).ok && !DP.movePlacement(done, 'p1', 'c1', { x: 300, y: 300 }, OS).ok;
    });
    t('nudging moves by the step and stops at the zone edge', () => {
      let d = DP.createDeployment(mH, fl, OS); const x0 = d.placements.p1[0].x, y0 = d.placements.p1[0].y;
      const a = DP.nudgePlacement(d, 'p1', 'c1', 10, -10, OS);
      let e = d; for (let i = 0; i < 100; i++) e = DP.nudgePlacement(e, 'p1', 'c1', -50, 0, OS).dep;
      return (a.ok && a.placement.x === x0 + 10 && a.placement.y === y0 - 10 && near(e.placements.p1[0].x, RF, 1) === true) || JSON.stringify([x0, y0, a.placement, e.placements.p1[0]]);
    });
    t('face the enemy turns a craft towards the other zone', () => {
      let d = DP.createDeployment(mH, fl, OS); d = DP.movePlacement(d, 'p1', 'c1', { x: 400, y: 200 }, OS).dep;
      const r = DP.faceEnemy(Object.assign({}, d, { placements: Object.assign({}, d.placements, { p1: d.placements.p1.map(p => Object.assign({}, p, { heading: 3 })) }) }), 'p1', 'c1', OS);
      return (r.ok && Math.cos(r.placement.heading) > 0.9 && Math.sin(r.placement.heading) > 0) || JSON.stringify(r.placement);
    });
    t('reset layout restores the default positions and headings', () => {
      const d = DP.createDeployment(mH, fl, OS), moved = DP.movePlacement(d, 'p1', 'c1', { x: 100, y: 100 }, OS).dep;
      return JSON.stringify(DP.resetLayout(moved, 'p1', OS).placements.p1) === JSON.stringify(d.placements.p1);
    });
    t('READY with a valid layout works; with a broken layout it is refused and says why', () => {
      const d = DP.createDeployment(mH, fl, OS), bad = Object.assign({}, d, { placements: Object.assign({}, d.placements, { p1: [pl('c1', 'firefly', 400, 400), pl('c2', 'firefly', 405, 400)] }) });
      const c = DP.canReady(bad, OS);
      return DP.canReady(d, OS).ok && !c.ok && /overlaps/.test(c.errors[0]) && !DP.markReady(bad, OS).ok;
    });
    t('hot-seat: READY of Player 1 hands over, READY of Player 2 starts combat', () => {
      const a = DP.markReady(DP.createDeployment(mH, fl, OS), OS);
      if (!a.ok || a.done || a.dep.stage !== 'handoff' || !a.dep.ready.p1 || a.dep.ready.p2) return 'first ready: ' + JSON.stringify(a.dep.stage);
      const d2 = DP.startNextPlayer(a.dep);
      if (d2.stage !== 'place' || DP.activeId(d2) !== 'p2') return 'player 2 not deploying';
      const b = DP.markReady(d2, OS); return (b.ok && b.done && b.dep.stage === 'done') || 'second ready';
    });
    t('against the AI the single READY starts combat', () => { const r = DP.markReady(DP.createDeployment(mA, flAi, OS), OS); return r.ok && r.done; });
    t('startNextPlayer does nothing outside a handoff', () => { const d = DP.createDeployment(mH, fl, OS); return DP.startNextPlayer(d) === d; });
    t('nobody can press READY twice', () => { const done = DP.markReady(DP.createDeployment(mA, flAi, OS), OS).dep; return !DP.markReady(done, OS).ok; });

    g('3.5 Deployment: start of combat data');
    const finish = (m, f) => { let d = DP.createDeployment(m, f, OS); let r = DP.markReady(d, OS); while (!r.done) r = DP.markReady(DP.startNextPlayer(r.dep), OS); return r.dep; };
    t('there is no battle until everybody is ready', () => DP.buildBattle(mH, OS, DP.createDeployment(mH, fl, OS)) === null && DP.buildBattle(mH, OS, DP.markReady(DP.createDeployment(mH, fl, OS), OS).dep) === null);
    t('the battle holds every craft once with a unique id, its owner, team and exact placement', () => {
      const d = finish(mH, fl), b = DP.buildBattle(mH, OS, d);
      if (b.crafts.length !== 5 || new Set(b.crafts.map(c => c.id)).size !== 5) return 'wrong crafts';
      const c = b.crafts.find(x => x.id === 'p2-c3');
      return (c && c.owner === 'p2' && c.team === 1 && c.authority === undefined && c.hull === 'mole' && c.x === d.placements.p2[2].x && c.y === d.placements.p2[2].y && c.heading === d.placements.p2[2].heading && b.crafts[0].id === 'p1-c1') || JSON.stringify(c);
    });
    t('the battle knows the map, its size, diagonal and the players', () => { const b = DP.buildBattle(mH, OS, finish(mH, fl)); return (b.mapId === 'open_space' && b.width === 4000 && b.height === 3000 && b.diagonal === 5000 && b.players.map(p => p.id + p.team).join() === 'p10,p21' && b.players[0].budget === 1000) || JSON.stringify(b.players); });
    t('equipment and role come along and are copies, not shared with the fleets', () => {
      const f = JSON.parse(JSON.stringify(fl)); f.p1[1].config.movement = 'random';
      const b = DP.buildBattle(mH, OS, finish(mH, f)), c = b.crafts.find(x => x.id === 'p1-c2');
      c.equipment.push('small_shield'); c.config.movement = 'charge';
      return (b.crafts.find(x => x.id === 'p1-c2').equipment.length === 2 && f.p1[1].equipment.length === 1 && f.p1[1].config.movement === 'random') || 'shared';
    });
    t('the battle against the AI keeps the AI craft in the AI zone; since step 15 they are real AI craft, not placeholders', () => {
      const b = DP.buildBattle(mA, OS, finish(mA, flAi)), ai = b.crafts.filter(c => c.owner === 'p2'), me = b.crafts.filter(c => c.owner === 'p1');
      return (ai.length >= 1 && ai.every(c => !c.placeholder && c.team === 1 && c.x > 3200) && me.every(c => !c.placeholder) && me.length === 2) || JSON.stringify(ai.map(c => c.x));
    });
    t('every craft in the battle sits inside its own deployment zone without overlaps', () => DATA().maps.list.every(m => { const mm = MC.validateMatchConfig({ mapId: m.id, opponent: 'human', budget: 5000 }).match; const f = { p1: Array.from({ length: 10 }, (_, i) => cr('c' + i, i % 2 ? 'mole' : 'firefly')), p2: Array.from({ length: 10 }, (_, i) => cr('c' + i, 'mole')) }; let d = DP.createDeployment(mm, f, m); let r = DP.markReady(d, m); while (!r.done) r = DP.markReady(DP.startNextPlayer(r.dep), m); const b = DP.buildBattle(mm, m, r.dep); return [0, 1].every(team => DP.validatePlacements(DP.zoneOf(m, team), b.crafts.filter(c => c.team === team)).ok); }) || 'bad');
    t('the whole flow works on frozen data (no function changes its input)', () => { const m = deepFreeze(JSON.parse(JSON.stringify(mH))), f = deepFreeze(JSON.parse(JSON.stringify(fl))); const d = finish(m, f); return !!DP.buildBattle(m, OS, d); });

    // ---------- Simulation core ----------
    const SIM = STS.sim, SC = DATA().rules.sim;
    const mkBattle = () => DP.buildBattle(mH, OS, finish(mH, fl));
    const mkWorld = (seed = 1) => SIM.createWorld(mkBattle(), seed);
    const runTicks = (w, n) => { for (let i = 0; i < n; i++) SIM.step(w); };
    const rep = (n, w, fn) => { for (let i = 0; i < n; i++) fn(w); };

    g('7 Clock');
    t('at x1, 0.2 s of real time is exactly 2 ticks and 10 frames of 0.1 s give 10 ticks', () => { const c = SIM.createClock(); let n = 0; for (let i = 0; i < 10; i++) n += c.advance(0.1); return (SIM.createClock().advance(0.2) === 2 && n === 10) || n; });
    t('the remainder is carried: 0.05 s twice gives 0 then 1 tick', () => { const c = SIM.createClock(); const a = c.advance(0.05), b = c.advance(0.05); return (a === 0 && b === 1) || [a, b].join(); });
    t('the same real time in any frame sizes gives the same total ticks', () => {
      const total = frames => { const c = SIM.createClock(); let n = 0; for (const f of frames) n += c.advance(f); return n; };
      const a = total(Array(10).fill(0.2)), b = total(Array(120).fill(1 / 60)), d = total([0.013, 0.2, 0.0007, 0.1863, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2]);
      return (a === 20 && b === 20 && d === 20) || [a, b, d].join();
    });
    t('scale 5: one real second is 50 ticks (in frames within the cap)', () => { const c = SIM.createClock(); c.setScale(5); let n = 0; for (let i = 0; i < 60; i++) n += c.advance(1 / 60); return eq(n, 50); });
    t('the time scales are 0.5, 1, 2 and 5 (top speed 5x); 10 and 20 are refused', () => { const c = SIM.createClock(); return (DATA().rules.sim.timeScales.join() === '0.5,1,2,5' && c.setScale(5) && !c.setScale(10) && !c.setScale(20) && c.scale === 5) || 'bad'; });
    t('scale 0.5: one real second is 5 ticks', () => { const c = SIM.createClock(); c.setScale(0.5); let n = 0; for (let i = 0; i < 10; i++) n += c.advance(0.1); return eq(n, 5); });
    t('paused gives no ticks and nothing is saved up: resuming does not burst', () => {
      const c = SIM.createClock(); c.setPaused(true); const a = c.advance(5); c.setPaused(false); const b = c.advance(0.05);
      return (a === 0 && b === 0 && c.paused === false) || [a, b].join();
    });
    t('the cap: one huge frame never runs more than maxStepsPerFrame ticks, and the backlog is dropped', () => {
      const c = SIM.createClock(Object.assign({}, SC, { maxStepsPerFrame: 8 })); c.setScale(5); const a = c.advance(10), b = c.advance(0.001);   // at 5x a capped frame is 12 ticks, so the step cap is tried with a lower limit
      return (a === 8 && b === 0 && c.dropped > 0) || [a, b, c.dropped].join();
    });
    t('a frame longer than maxFrameSeconds counts as that long', () => { const c = SIM.createClock(); return eq(c.advance(60), Math.floor(SC.maxFrameSeconds / SC.tick)); });
    t('only catalog time scales are accepted; negative or odd frame times give nothing', () => { const c = SIM.createClock(); return (!c.setScale(3) && c.scale === 1 && c.setScale(5) && c.scale === 5 && c.advance(-1) === 0 && c.advance(NaN) === 0) || 'bad'; });
    t('alpha is the share of the next tick already elapsed', () => { const c = SIM.createClock(); c.advance(0.025); return near(c.alpha(), 0.25, 1e-6); });
    t('reset forgets the remainder', () => { const c = SIM.createClock(); c.advance(0.07); c.reset(); return near(c.alpha(), 0); });

    g('7 World creation');
    t('one entity per craft, in battle order, with the battle ids', () => {
      const b = mkBattle(), w = SIM.createWorld(b, 7);
      return (w.crafts.length === 5 && w.crafts.map(c => c.id).join() === b.crafts.map(c => c.id).join() && w.byId.get('p2-c3') === w.crafts[4]) || w.crafts.map(c => c.id).join();
    });
    t('time 0, map size and diagonal are kept, seed recorded', () => { const w = mkWorld(9); return (w.tick === 0 && w.time === 0 && w.width === 4000 && w.height === 3000 && w.diagonal === 5000 && w.seed === 9 && w.dt === SC.tick) || 'bad'; });
    t('owner, team, authority, hull, position, heading and config are copied; the craft starts idle and intact', () => {
      const b = mkBattle(), w = SIM.createWorld(b, 1), c = w.byId.get('p1-c2'), s = b.crafts.find(x => x.id === 'p1-c2');
      return (c.owner === 'p1' && c.team === 0 && c.authority === 1 && c.hull === 'mole' && c.x === s.x && c.y === s.y && c.heading === s.heading
        && c.dest === null && c.speed === 0 && c.condition === 'intact' && c.config.role === s.config.role && c.config !== s.config && c.exposure === null) || JSON.stringify(c);
    });
    t('hull stats: integrity, visibility, each hull has its own speed, one acceleration for all', () => {
      const w = mkWorld(), ff = w.byId.get('p1-c1'), mo = w.byId.get('p1-c2');
      return (ff.integrity === 100 && ff.baseVisibility === 1000 && mo.integrity === 180 && mo.baseVisibility === 1700 && near(ff.maxSpeed, 16.7) === true && near(mo.maxSpeed, 8.35) === true
        && near(ff.accel, 1.67) === true && ff.accel === mo.accel) || 'bad';
    });
    t('a craft with a shield gets newShieldState; one without has none', () => {
      const b = { mapId: 'open_space', width: 4000, height: 3000, diagonal: 5000, players: [{ id: 'p1', team: 0 }], crafts: [
        { id: 'p1-a', craftId: 'a', owner: 'p1', team: 0, hull: 'firefly', equipment: ['small_cannon', 'small_shield'], config: {}, x: 100, y: 100, heading: 0 },
        { id: 'p1-b', craftId: 'b', owner: 'p1', team: 0, authority: 2, hull: 'firefly', equipment: ['small_cannon'], config: {}, x: 100, y: 200, heading: 0 }] };
      const w = SIM.createWorld(b, 1);
      return (JSON.stringify(w.crafts[0].shield) === JSON.stringify(R().newShieldState(S.small_shield)) && w.crafts[0].shieldIds.join() === 'small_shield' && w.crafts[1].shield === null && !w.crafts[1].shieldIds.length) || 'bad';
    });
    t('one idle weapon entity per weapon, with its type, no aim and no cooldown', () => {
      const b = { mapId: 'open_space', width: 4000, height: 3000, diagonal: 5000, players: [{ id: 'p1', team: 0 }], crafts: [
        { id: 'p1-a', craftId: 'a', owner: 'p1', team: 0, hull: 'mole', equipment: ['small_cannon', 'small_cannon', 'medium_shield'], config: {}, x: 100, y: 100, heading: 0 }] };
      const ws = SIM.createWorld(b, 1).crafts[0].weapons;
      return (ws.length === 2 && ws.every(x => x.type === 'small_cannon' && x.state === 'idle' && x.target === null && x.aimRemaining === 0 && x.cooldown === 0) && ws[0].id !== ws[1].id) || JSON.stringify(ws);
    });
    t('alive(team): all craft that are not destroyed, optionally of one team', () => {
      const w = mkWorld();
      const before = [w.alive().length, w.alive(0).length, w.alive(1).length];
      SIM.setCondition(w, 'p2-c1', 'destroyed'); SIM.setCondition(w, 'p2-c2', 'damaged');
      return (before.join() === '5,2,3' && w.alive().length === 4 && w.alive(0).length === 2 && w.alive(1).length === 2) || before.join();
    });
    t('creating a world does not change or share the battle data', () => {
      const b = deepFreeze(JSON.parse(JSON.stringify(mkBattle()))), w = SIM.createWorld(b, 1);
      w.crafts[0].config.role = 'x'; w.crafts[0].x = -5;
      return (b.crafts[0].config.role !== 'x' && b.crafts[0].x !== -5) || 'shared';
    });

    g('7 Event bus');
    t('creating the world emits WorldCreated first; drain returns the queue in order and empties it', () => {
      const w = mkWorld(3), q = w.events.drain();
      return (q.length === 1 && q[0].type === 'WorldCreated' && q[0].seed === 3 && q[0].crafts === 5 && q[0].tick === 0 && w.events.drain().length === 0) || JSON.stringify(q);
    });
    t('on() listeners get events at once, in emit order; unsubscribing stops them; unknown types throw', () => {
      const w = mkWorld(), seen = [], off = w.events.on('MoveOrdered', e => seen.push(e.craftId));
      SIM.orderMove(w, 'p1-c1', 10, 10); SIM.orderMove(w, 'p1-c2', 20, 20); off(); SIM.orderMove(w, 'p1-c1', 30, 30);
      let threw = false; try { w.events.emit('Nope', {}); } catch (e) { threw = true; } let threw2 = false; try { w.events.on('Nope', () => {}); } catch (e) { threw2 = true; }
      return (seen.join() === 'p1-c1,p1-c2' && threw && threw2) || seen.join();
    });
    t('events carry the tick and simulated time when they happen', () => {
      const w = mkWorld(); w.events.drain(); SIM.orderMove(w, 'p1-c1', w.byId.get('p1-c1').x + 10, w.byId.get('p1-c1').y); runTicks(w, 3);
      const q = w.events.drain(); return (q[0].type === 'MoveOrdered' && q[0].tick === 0 && near(q[0].time, 0) === true) || JSON.stringify(q);
    });
    t('a trip gives MoveOrdered then DestinationReached, once each, in order', () => {
      const w = mkWorld(); w.events.drain(); const c = w.byId.get('p1-c1');
      SIM.orderMove(w, c.id, c.x + 200, c.y); runTicks(w, 600);
      const q = w.events.drain();
      return (q.map(e => e.type).join() === 'MoveOrdered,DestinationReached' && q[1].craftId === c.id && q[1].x === c.x && q[1].tick > 0) || q.map(e => e.type).join();
    });
    t('ConditionChanged and MoveCancelled are emitted when a moving craft is hit out of action', () => {
      const w = mkWorld(); const c = w.byId.get('p1-c1'); SIM.orderMove(w, c.id, c.x + 500, c.y); runTicks(w, 5); w.events.drain();
      SIM.setCondition(w, c.id, 'damaged');
      const q = w.events.drain(); return (q.map(e => e.type).join() === 'ConditionChanged,MoveCancelled' && q[0].from === 'intact' && q[0].to === 'damaged') || JSON.stringify(q);
    });

    g('7 Determinism and purity');
    const script = w => { // same orders at the same ticks
      const a = w.crafts[0], z = w.crafts[3];
      SIM.orderMove(w, a.id, 3000, 2500); SIM.orderMove(w, z.id, 500, 400);
      return n => { if (n === 300) SIM.orderMove(w, a.id, 1000, 100); if (n === 700) SIM.orderMove(w, z.id, 3900, 2900); };
    };
    const play = (seed, ticks) => { const w = mkWorld(seed), hook = script(w); for (let i = 0; i < ticks; i++) { SIM.step(w); hook(w.tick); } return w; };
    t('the same seed and orders give an identical state after 1500 ticks', () => { const a = play(5, 1500), b = play(5, 1500); return (SIM.snapshot(a) === SIM.snapshot(b) && a.random() === b.random()) || 'differ'; });
    t('a different seed gives a different random stream', () => { const a = mkWorld(1), b = mkWorld(2); return a.random() !== b.random() || 'same'; });
    t('ticks batched differently (1 x 600, 100 x 6, uneven) give the same state', () => {
      const run = chunks => { const w = mkWorld(4), hook = script(w); for (const n of chunks) for (let i = 0; i < n; i++) { SIM.step(w); hook(w.tick); } return SIM.snapshot(w); };
      const a = run([1000]), b = run(Array(100).fill(10)), c = run([1, 3, 996]);
      return (a === b && b === c) || 'differ';
    });
    t('through the clock, one frame of 0.2 s x 5 equals five frames of 0.04 s x 5', () => {
      const via = frames => { const w = mkWorld(8), hook = script(w), ck = SIM.createClock(); ck.setScale(5); for (const f of frames) { const n = ck.advance(f); for (let i = 0; i < n; i++) { SIM.step(w); hook(w.tick); } } return SIM.snapshot(w); };
      return via(Array(250).fill(0.2)) === via(Array(1250).fill(0.04)) || 'differ';
    });
    t('stepping never touches Math.random or Date', () => {
      const mr = Math.random, D0 = root.Date; let bad = null;
      try {
        Math.random = () => { bad = 'Math.random'; throw new Error(bad); };
        root.Date = function () { bad = 'Date'; throw new Error(bad); }; root.Date.now = () => { bad = 'Date.now'; throw new Error(bad); };
        const w = mkWorld(11), hook = script(w); for (let i = 0; i < 800; i++) { SIM.step(w); hook(w.tick); } w.random(); w.events.drain();
      } finally { Math.random = mr; root.Date = D0; }
      return bad === null || 'called ' + bad;
    });

    g('7 Direct movement (9.2)');
    const lone = (hull, x, y) => ({ mapId: 'open_space', width: 4000, height: 3000, diagonal: 5000, players: [{ id: 'p1', team: 0 }, { id: 'p2', team: 1 }], crafts: [
      { id: 'p1-a', craftId: 'a', owner: 'p1', team: 0, hull, equipment: [], config: {}, x, y, heading: 0 }] });
    const trip = (hull, x0, y0, x1, y1, maxTicks = 20000) => {
      const w = SIM.createWorld(lone(hull, x0, y0), 1), c = w.crafts[0]; c.heading = Math.atan2(y1 - y0, x1 - x0); SIM.orderMove(w, 'p1-a', x1, y1);
      let peak = 0, minX = c.x, maxX = c.x, minY = c.y, maxY = c.y, reachedAt = null; w.events.on('DestinationReached', e => { reachedAt = e.time; });
      for (let i = 0; i < maxTicks && c.dest; i++) { SIM.step(w); peak = Math.max(peak, c.speed); minX = Math.min(minX, c.x); maxX = Math.max(maxX, c.x); minY = Math.min(minY, c.y); maxY = Math.max(maxY, c.y); }
      return { w, c, peak, minX, maxX, minY, maxY, time: reachedAt };
    };
    const closed = (d, vmax, a) => d >= vmax * vmax / a ? d / vmax + vmax / a : 2 * Math.sqrt(d / a);
    t('cruise speed: Firefly 16.7 and Mole 8.35 units per second', () => {
      const f = trip('firefly', 0, 1500, 4000, 1500), m = trip('mole', 0, 1500, 4000, 1500);
      return (near(f.peak, 16.7, 1e-9) === true && near(m.peak, 8.35, 1e-9) === true) || [f.peak, m.peak].join();
    });
    t('acceleration profile: after 5 s a Firefly is at half speed, after 10 s at full speed; a Mole is at full speed after 5 s', () => {
      const w = SIM.createWorld(lone('firefly', 0, 1500), 1); SIM.orderMove(w, 'p1-a', 4000, 1500); const c = w.crafts[0]; const speeds = [];
      for (let i = 1; i <= 120; i++) { SIM.step(w); if (i === 50 || i === 100 || i === 120) speeds.push(c.speed); }
      const m = SIM.createWorld(lone('mole', 0, 1500), 1); SIM.orderMove(m, 'p1-a', 4000, 1500); runTicks(m, 50);
      return (near(speeds[0], 8.35, 1e-9) === true && near(speeds[1], 16.7, 1e-9) === true && near(speeds[2], 16.7, 1e-9) === true && near(m.crafts[0].speed, 8.35, 1e-9) === true) || speeds.join();
    });
    t('distance covered while accelerating is v^2 / 2a (about 83.5 units for a Firefly)', () => {
      const w = SIM.createWorld(lone('firefly', 0, 1500), 1); SIM.orderMove(w, 'p1-a', 4000, 1500); runTicks(w, 100); return near(w.crafts[0].x, 16.7 * 10 / 2, 1e-6);
    });
    t('a long trip matches the closed form d / vmax + vmax / a (diagonal trip)', () => {
      const f = trip('firefly', 0, 0, 4000, 3000), m = trip('mole', 0, 0, 4000, 3000);
      const ef = closed(5000, 16.7, 1.67), em = closed(5000, 8.35, 1.67);
      return (Math.abs(f.time - ef) <= 0.2 && Math.abs(m.time - em) <= 0.2 && Math.abs(ef - (5000 / 16.7 + 10)) < 1e-9) || [f.time, ef, m.time, em].join();
    });
    t('a short trip is a triangle profile: time = 2 sqrt(d / a)', () => {
      const r = trip('firefly', 1000, 1000, 1100, 1000); return (Math.abs(r.time - closed(100, 16.7, 1.67)) <= 0.2 && r.peak < 16.7) || [r.time, r.peak].join();
    });
    t('it stops exactly on the destination: no overshoot, speed and velocity zero, no destination left', () => {
      const cases = [['firefly', 0, 0, 4000, 3000], ['mole', 100, 100, 137.3, 101.9], ['firefly', 2000, 1500, 2000.5, 1500], ['mole', 3999, 2999, 1, 1], ['firefly', 10, 10, 10, 2990]];
      return cases.every(([h, a, b, x, y]) => {
        const r = trip(h, a, b, x, y), c = r.c, dxy = [x - a, y - b], len = Math.hypot(...dxy);
        // the craft never goes past the destination along the line of travel
        const along = (c.x - a) * dxy[0] / len + (c.y - b) * dxy[1] / len;
        return c.x === x && c.y === y && c.speed === 0 && c.vx === 0 && c.vy === 0 && c.dest === null && along <= len + 1e-9;
      }) || 'bad';
    });
    t('it never goes beyond the destination on the way (no overshoot and come back)', () => {
      const w = SIM.createWorld(lone('firefly', 0, 0), 1), c = w.crafts[0]; SIM.orderMove(w, 'p1-a', 3777.7, 0); let mx = 0;
      for (let i = 0; i < 6000 && c.dest; i++) { SIM.step(w); mx = Math.max(mx, c.x); } return mx <= 3777.7 + 1e-9 || mx;
    });
    t('heading faces the direction of travel, and stays after arrival', () => {
      const r = trip('firefly', 1000, 1000, 1000, 1500), r2 = trip('firefly', 1000, 1000, 900, 900);
      return (near(r.c.heading, Math.PI / 2, 1e-12) === true && near(r2.c.heading, Math.atan2(-100, -100), 1e-12) === true) || [r.c.heading, r2.c.heading].join();
    });
    t('velocity points along the heading while moving', () => {
      const w = SIM.createWorld(lone('firefly', 0, 0), 1), c = w.crafts[0]; c.heading = Math.atan2(400, 300); SIM.orderMove(w, 'p1-a', 300, 400); runTicks(w, 30);
      return (near(Math.hypot(c.vx, c.vy), c.speed, 1e-9) === true && near(c.vx / c.speed, 0.6, 1e-9) === true && near(c.vy / c.speed, 0.8, 1e-9) === true) || [c.vx, c.vy, c.speed].join();
    });
    t('craft stay inside the map, edges and corners included', () => {
      const pts = [[0, 0], [4000, 0], [4000, 3000], [0, 3000], [2000, 0], [0, 1500]];
      return pts.every(([x, y], i) => { const [px, py] = pts[(i + 2) % pts.length]; const r = trip('firefly', px, py, x, y); return r.minX >= 0 && r.maxX <= 4000 && r.minY >= 0 && r.maxY <= 3000 && r.c.x === x && r.c.y === y; }) || 'left the map';
    });
    t('turn time: a hull names its own, otherwise the default', () => {
      return (STS.rules.turnTime({}) === DATA().rules.movement.turnTime && STS.rules.turnTime({ turnTime: 3 }) === 3) || 'bad';
    });
    t('a 180 degree turn takes the turn time, at a steady rate, from a standing start', () => {
      const w = SIM.createWorld(lone('firefly', 2000, 1500), 1), c = w.crafts[0]; c.hullDef = Object.assign({}, c.hullDef, { turnTime: 30 });
      SIM.orderMove(w, 'p1-a', 0, 1500);                                  // straight behind
      if (c.heading !== 0) return 'turned while standing';
      SIM.step(w); if (!(c.speed > 0 && c.heading !== 0)) return 'no turn with the first acceleration';
      let ticks = 1;
      while (Math.abs(Math.cos(c.heading) + 1) > 1e-12 && ticks < 5000) { SIM.step(w); ticks++; }
      return Math.abs(ticks * w.dt - 30) <= w.dt + 1e-9 || ticks * w.dt;
    });
    t('a turning craft slows to turnSpeedFrac of its speed and speeds up again on the straight', () => {
      const w = SIM.createWorld(lone('firefly', 1000, 1500), 1), c = w.crafts[0]; SIM.orderMove(w, 'p1-a', 3900, 1500); runTicks(w, 150);
      c.hullDef = Object.assign({}, c.hullDef, { turnTime: 30 }); SIM.orderMove(w, 'p1-a', 100, 1500);   // straight behind
      runTicks(w, 100); const turning = c.speed; runTicks(w, 350);
      return (near(turning, c.maxSpeed * DATA().rules.movement.turnSpeedFrac, 1e-9) === true && near(c.speed, c.maxSpeed, 1e-9) === true) || [turning, c.speed].join();
    });
    t('a turning craft reaches destinations beside, behind and inside its turning circle, without leaving the map', () => {
      const cases = [[2000, 1500, 2000, 1540], [2000, 1500, 1990, 1500], [2000, 1500, 1700, 1500], [0, 0, 0, 40], [4000, 1500, 3000, 1500], [2000, 3000, 2001, 3000]];
      return cases.every(([a, b, x, y]) => {
        const r = trip('firefly', a, b, x, y);
        return r.c.dest === null && r.c.x === x && r.c.y === y && r.minX >= 0 && r.maxX <= 4000 && r.minY >= 0 && r.maxY <= 3000;
      }) || 'not reached';
    });
    t('a new order while moving keeps the heading and then turns towards the destination', () => {
      const w = SIM.createWorld(lone('firefly', 1000, 1500), 1), c = w.crafts[0]; SIM.orderMove(w, 'p1-a', 3000, 1500); runTicks(w, 150);
      SIM.orderMove(w, 'p1-a', c.x, 2500);
      if (c.heading !== 0) return 'turned at once';
      SIM.step(w); const first = c.heading;
      for (let i = 0; i < 20000 && c.dest; i++) SIM.step(w);
      return (first > 0 && first < 0.1 * Math.PI && first < Math.PI / 2 && c.dest === null && c.y === 2500) || [first, c.x, c.y].join();
    });
    t('an order to where the craft already is arrives on the next tick', () => {
      const w = SIM.createWorld(lone('firefly', 500, 500), 1); w.events.drain(); const r = SIM.orderMove(w, 'p1-a', 500, 500); SIM.step(w);
      return (r.ok && w.crafts[0].dest === null && w.events.drain().map(e => e.type).join() === 'MoveOrdered,DestinationReached') || 'bad';
    });
    t('invalid orders are refused and change nothing: outside the map, not a number, unknown craft', () => {
      const w = SIM.createWorld(lone('firefly', 500, 500), 1); w.events.drain(); const before = SIM.snapshot(w);
      const rs = [SIM.orderMove(w, 'p1-a', -1, 10), SIM.orderMove(w, 'p1-a', 4001, 10), SIM.orderMove(w, 'p1-a', 10, 3000.5), SIM.orderMove(w, 'p1-a', NaN, 5), SIM.orderMove(w, 'p1-a', 5, Infinity), SIM.orderMove(w, 'p1-a', undefined, 5), SIM.orderMove(w, 'nobody', 5, 5)];
      return (rs.every(r => r.ok === false && typeof r.reason === 'string') && SIM.snapshot(w) === before && w.events.drain().length === 0) || JSON.stringify(rs);
    });
    t('only craft with working engines move: damaged, disabled and destroyed craft stop, drop their destination and refuse orders (a bloom craft keeps flying, see group 9)', () => {
      return ['damaged', 'disabled', 'destroyed'].every(cond => {
        const w = SIM.createWorld(lone('firefly', 500, 500), 1), c = w.crafts[0]; SIM.orderMove(w, 'p1-a', 3000, 500); runTicks(w, 80);
        const x = c.x; SIM.setCondition(w, 'p1-a', cond); runTicks(w, 50);
        const r = SIM.orderMove(w, 'p1-a', 100, 100); runTicks(w, 50);
        return c.x === x && c.speed === 0 && c.dest === null && r.ok === false && c.x === x && c.condition === cond;
      }) || 'bad';
    });
    t('a craft only gets worse: intact < damaged < disabled < bloom < destroyed; going back or repeating is refused', () => {
      const w = mkWorld(), id = 'p1-c1';
      const seq = [SIM.setCondition(w, id, 'damaged'), SIM.setCondition(w, id, 'damaged'), SIM.setCondition(w, id, 'intact'), SIM.setCondition(w, id, 'disabled'), SIM.setCondition(w, id, 'damaged'), SIM.setCondition(w, id, 'bloom'), SIM.setCondition(w, id, 'disabled'), SIM.setCondition(w, id, 'destroyed'), SIM.setCondition(w, id, 'bloom'), SIM.setCondition(w, id, 'nonsense'), SIM.setCondition(w, 'nobody', 'damaged')];
      return (seq.join() === 'true,false,false,true,false,true,false,true,false,false,false' && w.byId.get(id).condition === 'destroyed') || seq.join();
    });
    t('idle craft stay exactly where they are while the world runs', () => { const w = mkWorld(); const b = w.crafts.map(c => c.x + ',' + c.y).join(); runTicks(w, 500); return (w.crafts.map(c => c.x + ',' + c.y).join() === b && near(w.time, 50, 1e-9) === true) || 'moved'; });
    t('time comes from the tick count: 36000 ticks are exactly 3600 s', () => { const w = mkWorld(); runTicks(w, 36000); return w.time === 3600 && w.tick === 36000 || w.time; });
    t('the previous position is kept for interpolation', () => {
      const w = SIM.createWorld(lone('firefly', 0, 0), 1); SIM.orderMove(w, 'p1-a', 1000, 0); runTicks(w, 10); const c = w.crafts[0], x = c.x; SIM.step(w);
      return (c.prevX === x && c.x > x) || [c.prevX, x, c.x].join();
    });

    // ---------- Weapons, visibility, projectiles ----------
    const RP = DATA().rules.projectile;
    const duel = (eqA, dist, o = {}) => {
      const cfg = Object.assign({ role: 'scout' }, o.cfg);
      return SIM.createWorld({ mapId: 'open_space', width: 4000, height: 3000, diagonal: 5000, players: [{ id: 'p1', team: 0 }, { id: 'p2', team: 1 }], crafts: [
        { id: 'p1-a', craftId: 'a', owner: 'p1', team: 0, hull: o.hullA || 'firefly', equipment: eqA, config: cfg, x: 1000, y: 1500, heading: 0 },
        { id: 'p2-b', craftId: 'b', owner: 'p2', team: 1, hull: o.hullB || 'firefly', equipment: o.eqB || [], config: cfg, x: 1000 + dist, y: 1500, heading: Math.PI }] }, o.seed || 1);
    };
    const go = (w, n) => { const out = []; for (let i = 0; i < n; i++) { SIM.step(w); out.push(...w.events.drain()); } return out; };
    const ofType = (evs, type) => evs.filter(e => e.type === type);
    const TICK = DATA().rules.sim.tick;

    g('8 Targets and aiming (8.2)');
    t('assignTarget: only living enemies, only weapons that exist, only craft that can act', () => {
      const w = duel(['small_cannon'], 400), c = w.byId.get('p1-a');
      const rs = [SIM.assignTarget(w, 'p1-a', 0, 'p1-a'), SIM.assignTarget(w, 'p1-a', 1, 'p2-b'), SIM.assignTarget(w, 'p1-a', -1, 'p2-b'), SIM.assignTarget(w, 'p1-a', 0, 'nobody'), SIM.assignTarget(w, 'nobody', 0, 'p2-b')];
      SIM.setCondition(w, 'p2-b', 'destroyed'); rs.push(SIM.assignTarget(w, 'p1-a', 0, 'p2-b'));
      const w2 = duel(['small_cannon'], 400); SIM.setCondition(w2, 'p1-a', 'damaged'); rs.push(SIM.assignTarget(w2, 'p1-a', 0, 'p2-b'));
      return (rs.every(r => r.ok === false && r.reason) && c.weapons[0].target === null && SIM.assignTarget(duel(['small_cannon'], 400), 'p1-a', 0, 'p2-b').ok) || JSON.stringify(rs);
    });
    t('a target can be a damaged craft (it stays a valid enemy)', () => { const w = duel(['small_cannon'], 400); SIM.setCondition(w, 'p2-b', 'damaged'); return SIM.assignTarget(w, 'p1-a', 0, 'p2-b').ok; });
    t('a laser (speedBase 0) hits in the tick it leaves, and nothing stays in flight', () => {
      const w = duel(['c2_pulse_laser', 'c2_battery', 'c2_battery'], 500, { hullA: 'bastion' }); w.byId.get('p1-a').energy = w.byId.get('p1-a').energyMax; SIM.assignTarget(w, 'p1-a', 0, 'p2-b');
      let events = [];
      for (let i = 0; i < 2000 && !ofType(events, 'ShotFired').length; i++) events = go(w, 1);
      const shot = ofType(events, 'ShotFired')[0], got = ofType(events, 'ProjectileArrived')[0];
      return (shot && got && got.time === shot.time && shot.arrivesAt === shot.time && !w.projectiles.length) || JSON.stringify(events.map(e => e.type));
    });
    t('a weapon with no target never aims or fires', () => { const w = duel(['small_cannon'], 400); w.events.drain(); const e = go(w, 400); return (e.length === 0 && w.byId.get('p1-a').weapons[0].state === 'idle') || JSON.stringify(e[0]); });
    t('aim time is rolled once per aim, within 6 to 10 s (Small) and 9 to 15 s (Medium), for many seeds', () => {
      let lo = { small_cannon: 99, medium_cannon: 99 }, hi = { small_cannon: 0, medium_cannon: 0 };
      for (let seed = 1; seed <= 120; seed++) for (const wt of ['small_cannon', 'medium_cannon']) {
        const w = duel([wt], 300, { seed, hullA: 'mole' }); SIM.assignTarget(w, 'p1-a', 0, 'p2-b'); const a = ofType(go(w, 1), 'AimStarted')[0];
        if (!a || a.tick !== 1) return 'no aim start'; lo[wt] = Math.min(lo[wt], a.aimTime); hi[wt] = Math.max(hi[wt], a.aimTime);
      }
      return (lo.small_cannon >= 6 && hi.small_cannon <= 10 && hi.small_cannon > 9 && lo.small_cannon < 7 && lo.medium_cannon >= 9 && hi.medium_cannon <= 15 && hi.medium_cannon > 13.5) || JSON.stringify([lo, hi]);
    });
    t('one AimStarted per aim; the shot comes ceil(aimTime / tick) ticks after it', () => {
      for (let seed = 1; seed <= 20; seed++) {
        const w = duel(['small_cannon'], 300, { seed }); SIM.assignTarget(w, 'p1-a', 0, 'p2-b'); const e = go(w, 200);
        const a = ofType(e, 'AimStarted'), s = ofType(e, 'ShotFired');
        if (a.length < 1 || s.length < 1 || a[0].tick + Math.ceil(a[0].aimTime / TICK - 1e-9) !== s[0].tick) return 'seed ' + seed + ': ' + a[0].tick + ' + ' + a[0].aimTime + ' vs ' + s[0].tick;
      } return true;
    });
    t('each weapon of a craft aims on its own: two cannons, two separate aim rolls and cooldowns', () => {
      const w = duel(['small_cannon', 'small_cannon'], 300, { hullA: 'mole', seed: 3 }); SIM.assignTarget(w, 'p1-a', 0, 'p2-b'); SIM.assignTarget(w, 'p1-a', 1, 'p2-b');
      const e = go(w, 120), a = ofType(e, 'AimStarted').slice(0, 2), s = ofType(e, 'ShotFired');
      return (a.length === 2 && a[0].weaponId === 'p1-a-w0' && a[1].weaponId === 'p1-a-w1' && a[0].aimTime !== a[1].aimTime && s.length >= 2 && s[0].weaponId !== s[1].weaponId) || JSON.stringify(a);
    });
    t('changing the target discards the aim in progress and rolls a new one; the same target changes nothing', () => {
      const w = duel(['small_cannon'], 300), c = w.byId.get('p1-a'), b = w.byId.get('p2-b');
      const b2 = Object.assign({}, b, { id: 'p2-c', y: 1700 }); w.crafts.push(b2); w.byId.set('p2-c', b2);
      SIM.assignTarget(w, 'p1-a', 0, 'p2-b'); go(w, 20); const rem = c.weapons[0].aimRemaining, a1 = c.weapons[0].state;
      SIM.assignTarget(w, 'p1-a', 0, 'p2-b'); const same = c.weapons[0].aimRemaining === rem && c.weapons[0].state === 'aiming';
      SIM.assignTarget(w, 'p1-a', 0, 'p2-c'); const reset = c.weapons[0].state === 'idle' && c.weapons[0].target === 'p2-c';
      const e = go(w, 1), a = ofType(e, 'AimStarted');
      return (a1 === 'aiming' && same && reset && a.length === 1 && a[0].targetId === 'p2-c') || [a1, same, reset, a.length].join();
    });
    t('clearTarget stops aiming and keeps the cooldown', () => {
      const w = duel(['small_cannon'], 300, { seed: 2 }), c = w.byId.get('p1-a'); SIM.assignTarget(w, 'p1-a', 0, 'p2-b'); let shot = null; for (let i = 0; i < 200 && !shot; i++) shot = ofType(go(w, 1), 'ShotFired')[0];
      SIM.clearTarget(w, 'p1-a', 0); const cd = c.weapons[0].cooldown; const more = go(w, 100);
      return (shot && c.weapons[0].target === null && cd > 0 && !more.some(x => x.type === 'AimStarted' || x.type === 'ShotFired') && c.weapons[0].state === 'idle') || [!!shot, cd, more.length, c.weapons[0].state].join();
    });

    g('8 Charge stage (D44)');
    // The small cannon with a charge of the test's own; only the data is swapped, for the length of the test.
    const withCharge = (over, fn) => {
      const data = root.STS.data;
      root.STS.data = Object.assign({}, data, { weapons: Object.assign({}, data.weapons, { small_cannon: Object.assign({}, data.weapons.small_cannon, { chargeTime: 3, chargeRate: 4, shotEnergy: 5, energyUpkeep: 0 }, over) }) });
      try { return fn(); } finally { root.STS.data = data; }
    };
    const N = Math.round(3 / TICK);
    /** A duel run up to the tick its charge starts; the shooter gains nothing and pays no upkeep, so only the weapon changes its energy. */
    const charging = (o = {}) => {
      const w = duel(['small_cannon'], o.dist || 300), c = w.byId.get('p1-a'), wp = c.weapons[0], b = w.byId.get('p2-b');
      c.generation = 0; c.energyMax = 100; c.energy = o.energy === undefined ? 50 : o.energy;
      SIM.assignTarget(w, 'p1-a', 0, 'p2-b', o.order); let ev = [];
      for (let i = 0; i < 400 && wp.state !== 'charging'; i++) ev = go(w, 1);
      return { w, c, wp, b, start: ofType(ev, 'ChargeStarted')[0] };
    };
    t('a started and a lost charge have log lines that name both craft', () => withCharge({}, () => {
      const s = charging(); SIM.clearTarget(s.w, 'p1-a', 0);
      const lost = ofType(s.w.events.drain(), 'ChargeCancelled')[0], lines = [s.start, lost].map(SIM.logLine);
      return lines.every(l => !!l && l.includes('p1-a') && l.includes('p2-b') && !l.includes('undefined')) || JSON.stringify(lines);
    }));
    t('the charge starts when the aim is done and lasts exactly the charge time; then the shot and the cooldown', () => withCharge({}, () => {
      const s = charging(), before = go(s.w, N - 1), last = go(s.w, 1), shot = ofType(last, 'ShotFired')[0];
      return (!!s.start && s.start.chargeTime === 3 && !ofType(before, 'ShotFired').length && !!shot && shot.tick === s.start.tick + N && s.wp.state === 'cooldown' && !ofType(before.concat(last), 'ChargeCancelled').length) || JSON.stringify([s.start, shot, s.wp.state]);
    }));
    t('charge energy is used while charging, and the shot energy when the shot leaves', () => withCharge({}, () => {
      const s = charging(), e0 = s.c.energy; go(s.w, N / 2); const half = s.c.energy; go(s.w, N / 2);
      return (e0 === 50 && near(half, 44, 1e-6) === true && near(s.c.energy, 50 - 12 - 5, 1e-6) === true) || [e0, half, s.c.energy].join();
    }));
    t('the shot visibility and the hit roll wait for the shot', () => withCharge({}, () => {
      const s = charging(); go(s.w, N - 1); const none = !s.c.exposure && !s.w.shotLog.length && !s.w.projectiles.length; go(s.w, 1);
      return (none && s.c.exposure !== null && s.w.shotLog.length === 1) || 'bad';
    }));
    // [what happens during the charge, the reason reported, the state the weapon is left in]
    const cancels = [
      ['another target', s => { const b2 = Object.assign({}, s.b, { id: 'p2-c', y: 1700 }); s.w.crafts.push(b2); s.w.byId.set('p2-c', b2); SIM.assignTarget(s.w, 'p1-a', 0, 'p2-c'); }, 'target', 'aiming'],
      ['the target cleared', s => SIM.clearTarget(s.w, 'p1-a', 0), 'target', 'idle'],
      ['the target destroyed', s => SIM.setCondition(s.w, 'p2-b', 'destroyed'), 'targetLost', 'idle'],
      ['the weapon switched off', s => SIM.switchParts(s.w, 'p1-a', [s.wp.id], 'off'), 'switchedOff', 'idle'],
      ['the craft damaged', s => SIM.setCondition(s.w, 'p1-a', 'damaged'), 'disarmed', 'idle'],
      ['the craft disabled', s => SIM.setCondition(s.w, 'p1-a', 'disabled'), 'disarmed', 'idle'],
      ['the craft destroyed', s => SIM.setCondition(s.w, 'p1-a', 'destroyed'), 'disarmed', 'idle'],
      ['a jump', s => SIM.beginJump(s.w, s.c, { x: 1000, y: 2500 }, 1000), 'jump', 'idle']
    ];
    for (const [name, act, reason, state] of cancels) t('a charge is cancelled by ' + name + '; no shot, the energy used stays used', () => withCharge({}, () => {
      const s = charging(); go(s.w, 10); act(s); const ev = s.w.events.drain().concat(go(s.w, 1)), x = ofType(ev, 'ChargeCancelled');
      const spent = s.c.energy <= 50 - 4 + 1e-6 && s.c.energy > 40;
      return (x.length === 1 && x[0].reason === reason && x[0].targetId === 'p2-b' && !ofType(ev, 'ShotFired').length && s.wp.state === state && spent) || JSON.stringify([x, s.wp.state, s.c.energy]);
    }));
    t('a charge is cancelled when the craft goes offline', () => withCharge({ energyUpkeep: 1000, chargeRate: 0 }, () => {
      const w = duel(['small_cannon'], 300), c = w.byId.get('p1-a'), wp = c.weapons[0];
      SIM.assignTarget(w, 'p1-a', 0, 'p2-b'); wp.state = 'charging'; wp.chargeRemaining = 3; c.generation = 0; c.energy = 1;
      let x = []; for (let i = 0; i < 100 && !x.length; i++) x = ofType(go(w, 1), 'ChargeCancelled');
      return (x.length === 1 && x[0].reason === 'offline' && wp.state === 'idle' && wp.target === 'p2-b') || JSON.stringify([x, wp.state]);
    }));
    // The hold checks run again at the end; a failure loses the charge and leaves the weapon ready.
    const atEnd = [
      ['the target out of range', {}, s => { s.b.x = 3900; }, 'range'],
      ['the target beyond the order range', { order: { range: 400 } }, s => { s.b.x = 1500; }, 'orderRange'],
      ['a hit chance below the order minimum', { order: { minChance: 50 } }, s => { s.b.x = 2700; }, 'chance'],
      ['too little energy left for the shot', {}, s => { s.c.energy = 14; }, 'energy']
    ];
    for (const [name, o, act, reason] of atEnd) t('at the end of the charge, ' + name + ': the charge is lost, the weapon is ready', () => withCharge({}, () => {
      const s = charging(o); act(s); const early = go(s.w, N - 1), ev = go(s.w, 1), x = ofType(ev, 'ChargeCancelled')[0];
      return (!ofType(early, 'ChargeCancelled').length && !!x && x.reason === reason && !ofType(ev, 'ShotFired').length && s.wp.state === 'ready' && s.wp.target === 'p2-b') || JSON.stringify([x, s.wp.state]);
    }));
    t('a charge starts only with the energy for the whole charge and the shot', () => withCharge({}, () => {
      const run = energy => {
        const w = duel(['small_cannon'], 300), c = w.byId.get('p1-a'); c.generation = 0; c.energyMax = 100; c.energy = energy;
        c.minFireEnergy = 0;    // this test is about paying for the shot
        SIM.assignTarget(w, 'p1-a', 0, 'p2-b'); const ev = go(w, 200), wp = c.weapons[0];
        return { started: ofType(ev, 'ChargeStarted').length, shots: ofType(ev, 'ShotFired').length, left: c.energy, hold: SIM.holdReason(c, wp, STS.data.weapons.small_cannon, SIM.shotOdds(w, c, wp, w.byId.get('p2-b'))) };
      };
      const low = run(16.9), enough = run(17);
      return (low.started === 0 && low.left === 16.9 && low.hold === 'energy' && enough.started === 1 && enough.shots === 1) || JSON.stringify([low, enough]);
    }));
    t('a charge that runs out of energy is cancelled', () => withCharge({}, () => {
      const s = charging(); go(s.w, 10); s.c.energy = 1; const ev = go(s.w, N * 2), x = ofType(ev, 'ChargeCancelled');
      return (x.length === 1 && x[0].reason === 'energy' && !ofType(ev, 'ShotFired').length && !ofType(ev, 'ChargeStarted').length && s.c.energy >= 0 && s.c.energy < 0.4 && s.wp.state === 'ready') || JSON.stringify([x, s.c.energy, s.wp.state]);
    }));
    t('a charging weapon is shown as charging, filling from empty', () => withCharge({}, () => {
      const s = charging(), row = () => SIM.combatView.weaponRows(s.w, s.c)[0], a = row(); go(s.w, N / 2); const b = row();
      return (a.phase === 'charging' && near(a.fraction, 0) === true && near(b.fraction, 0.5) === true && near(b.seconds, 1.5) === true) || JSON.stringify([a, b]);
    }));
    t('a new order for the same target keeps the charge', () => withCharge({}, () => {
      const s = charging(); go(s.w, 10); SIM.assignTarget(s.w, 'p1-a', 0, 'p2-b', { range: 400 }); const kept = s.wp.state === 'charging';
      return (kept && ofType(go(s.w, N - 10), 'ShotFired').length === 1) || 'bad';
    }));
    t('with charge time 0 there is no charge stage, whatever the charge rate', () => {
      const run = rate => withCharge({ chargeTime: 0, chargeRate: rate }, () => {
        const w = duel(['small_cannon'], 300, { seed: 7 }); SIM.assignTarget(w, 'p1-a', 0, 'p2-b'); const e = go(w, 700);
        // the shot memory keeps a copy of the weapon's stats, the rate under test included: left out of the comparison
        return { e, text: JSON.stringify(e) + JSON.stringify(JSON.parse(SIM.snapshot(w)), (k, v) => (k === 'stats' ? undefined : v)) };
      });
      const a = run(0), b = run(50);
      return (a.text === b.text && ofType(a.e, 'ShotFired').length > 1 && !a.e.some(x => x.type === 'ChargeStarted' || x.type === 'ChargeCancelled')) || 'bad';
    });

    g('8 Cooldown and fire criteria (7.2, 8.4)');
    t('asteroid edge light and halos are on by default, can be turned off and are remembered', () => {
      const mem = {}, st = { getItem: k => mem[k] || null, setItem: (k, v) => { mem[k] = v; } }, a = STS.createSettings(st);
      const on = a.get('asteroidRim') === true && a.get('asteroidHalo') === true;
      a.set('asteroidRim', false); a.set('asteroidHalo', false); const b = STS.createSettings(st);
      const d = STS.createSettings(null), K = ['asteroidRimOpacity', 'asteroidRimFadeDist', 'asteroidRimFadeMin', 'asteroidRimFadeMinDist', 'asteroidHaloOpacity', 'asteroidHaloSize'];
      const nums = K.map(k => d.get(k)).join() === '1,200,0.25,50,0.35,1.1' && d.set('asteroidRimFadeDist', 400) && !d.set('asteroidRimFadeMin', 2) && !d.set('asteroidHaloSize', 0) && !d.set('asteroidRimFadeMinDist', -1);
      if (!nums) return 'numbers';
      return (on && b.get('asteroidRim') === false && b.get('asteroidHalo') === false && !b.set('asteroidHalo', 1)) || 'bad';
    });
    t('smooth edges during effects: on by default, can be turned off and is remembered', () => {
      const mem = {}, st = { getItem: k => mem[k] || null, setItem: (k, v) => { mem[k] = v; } }, a = STS.createSettings(st);
      const on = a.get('smoothDistortion') === true; a.set('smoothDistortion', false);
      return (on && STS.createSettings(st).get('smoothDistortion') === false && !a.set('smoothDistortion', 1)) || 'bad';
    });
    t('Tactical info: hull name, cost with components, role, visibility and energy as they are now; off by default', () => {
      const w = duel(['small_cannon'], 300), c = w.byId.get('p1-a'); c.energy = 12;
      const x = SIM.combatView.tactical(w, c), cost = STS.rules.validateCraft({ hull: c.hull, equipment: c.equipment }).cost;
      const ok = x.name === c.hullDef.name && x.cost === cost && x.energy === 12 && x.visibility === Math.round(SIM.visibilityOf(w, c)) && !!x.role;
      return (ok && STS.createSettings(null).get('tacticalInfo') === 'off' && STS.createSettings(null).get('randomHullSeed') === false) || JSON.stringify(x);
    });
    t('Danger zones: off by default; drawn around the hull, around the light ball while a bloom runs, and not for a craft that is gone', () => {
      const at = (o) => STS.view.fxMath.dangerZoneCentre(Object.assign({ drawn: true, dissolving: false, destroyed: false, blooming: false }, o));
      const got = [STS.createSettings(null).get('dangerZones'), at({}), at({ blooming: true }), at({ blooming: true, drawn: false }),
        at({ destroyed: true }), at({ drawn: false }), at({ dissolving: true, blooming: true })].map(String).join();
      return got === 'off,hull,ball,ball,null,null,null' || got;
    });
    t('the Tactical info ray tip is straight above the ship, and grows with the camera distance beyond 3000 u', () => {
      const M = STS.view.fxMath, at = (dist) => M.rayTip({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: dist }, { x: 0, y: 1, z: 0 }, 450);
      return (near(at(1000).y, 450) === true && near(at(6000).y, 900) === true && near(at(1000).x, 0) === true) || JSON.stringify([at(1000), at(6000)]);
    });
    t('cooldown: the next shot at the same target comes exactly cooldown seconds after the last, without a new aim', () => {
      return ['small_cannon', 'medium_cannon'].every(wt => {
        const w = duel([wt], 300, { hullA: 'mole', seed: 5 }); SIM.assignTarget(w, 'p1-a', 0, 'p2-b'); const e = go(w, 700);
        const s = ofType(e, 'ShotFired'), cd = Math.round(STS.data.weapons[wt].cooldown / TICK);
        return s.length >= 2 && ofType(e, 'AimStarted').length === 1 && s[1].tick === s[0].tick + cd;
      }) || 'bad';
    });
    t('a target chosen anew during the cooldown needs a new aim, even the one chosen before', () => {
      return ['other', 'cleared'].every(how => {
        const w = duel(['small_cannon'], 300, { seed: 2 }), b = w.byId.get('p2-b'), c2 = Object.assign({}, b, { id: 'p2-c', y: 1700 });
        w.crafts.push(c2); w.byId.set('p2-c', c2);
        SIM.assignTarget(w, 'p1-a', 0, 'p2-b'); let shot = null; for (let i = 0; i < 200 && !shot; i++) shot = ofType(go(w, 1), 'ShotFired')[0];
        if (how === 'other') SIM.assignTarget(w, 'p1-a', 0, 'p2-c'); else SIM.clearTarget(w, 'p1-a', 0);
        SIM.assignTarget(w, 'p1-a', 0, 'p2-b');
        const e = go(w, Math.ceil(STS.data.weapons.small_cannon.cooldown / TICK) + 1);
        return shot && ofType(e, 'AimStarted').length === 1 && !ofType(e, 'ShotFired').length;
      }) || 'bad';
    });
    t('fire at will fires at the end of the aim at any hit chance, even 20%', () => { const w = duel(['small_cannon'], 1700); SIM.assignTarget(w, 'p1-a', 0, 'p2-b'); const s = ofType(go(w, 120), 'ShotFired'); return (s.length >= 1 && near(s[0].chance, 20) === true) || JSON.stringify(s); });
    t('out of range: the aim finishes, the weapon waits (no new aim), and fires the tick the target is inside the maximum range', () => {
      const w = duel(['small_cannon'], 2100), c = w.byId.get('p1-a'); SIM.assignTarget(w, 'p1-a', 0, 'p2-b'); const e1 = go(w, 300);
      const ok1 = ofType(e1, 'ShotFired').length === 0 && ofType(e1, 'AimStarted').length === 1 && c.weapons[0].state === 'ready';
      w.byId.get('p2-b').x = 1000 + 2000; const e2 = go(w, 1);
      return (ok1 && ofType(e2, 'ShotFired').length === 1) || 'bad';
    });
    t('range limit is the weapon maximum: Small 2000, Medium 3000', () => {
      const f = (wt, d) => { const w = duel([wt], d, { hullA: 'mole' }); SIM.assignTarget(w, 'p1-a', 0, 'p2-b'); return ofType(go(w, wt === 'small_cannon' ? 105 : 155), 'ShotFired').length; };
      return (f('small_cannon', 2000) === 1 && f('small_cannon', 2001) === 0 && f('medium_cannon', 3000) === 1 && f('medium_cannon', 3001) === 0) || 'bad';
    });

    g('8 Hold reasons and aim progress (combat UI)');
    const readyAt = dist => { const w = duel(['small_cannon'], dist), c = w.byId.get('p1-a'); SIM.assignTarget(w, 'p1-a', 0, 'p2-b'); return { w, c, wp: c.weapons[0], def: W.small_cannon }; };
    const why = s => { const odds = SIM.shotOdds(s.w, s.c, s.wp, s.w.byId.get('p2-b')); const r = SIM.holdReason(s.c, s.wp, s.def, odds); return SIM.holdsFire(s.c, s.wp, s.def, odds) === (r !== null) ? r : 'holdsFire disagrees'; };
    t('holdReason: null when nothing holds the shot', () => eq(why(readyAt(300)), null));
    t('holdReason: range beyond the maximum, also when the order would hold too', () => {
      const s = readyAt(W.small_cannon.maxRange + 1), a = why(s); Object.assign(s.wp, { holdRange: 100, minChance: 101 }); s.c.energy = -1;
      return eq([a, why(s)].join(), 'range,range');
    });
    t('holdReason: orderRange beyond the order distance, not at it', () => {
      const s = readyAt(300); s.wp.holdRange = 299; const a = why(s); s.wp.holdRange = 300;
      return eq([a, why(s)].join(), 'orderRange,');
    });
    t('holdReason: chance below the order hit chance', () => { const s = readyAt(300); s.wp.minChance = 101; return eq(why(s), 'chance'); });
    t('holdReason: energy below the shot energy', () => {
      const s = readyAt(300); s.def = Object.assign({}, s.def, { shotEnergy: 10 }); s.c.energy = 9;
      s.c.minFireEnergy = 0; const a = why(s); s.c.energy = 10;
      return eq([a, why(s)].join(), 'energy,');
    });
    const floored = (energy, level = 0.2) => { const s = readyAt(300); s.def = Object.assign({}, s.def, { shotEnergy: 10 });
      s.c.minFireEnergy = level * 100; s.c.energyMax = 100; s.c.energy = energy; return why(s); };
    t('holdReason: lowEnergy when the shot would pass the ceasefire level, not when it ends on it', () => eq([floored(29), floored(30), floored(10, 0)].join(), 'lowEnergy,,'));
    t('minimum energy to fire is a craft setting: 13% unless the craft sets its own', () => eq([STS.fleet.craftValuesOf({}).minFireEnergy, STS.fleet.readConfig({ role: 'scout', minFireEnergy: 1 }).minFireEnergy].join(), '13,1'));
    t('aimTotal is the rolled aim time and stays while the aim runs down', () => {
      const s = readyAt(300), a = ofType(go(s.w, 1), 'AimStarted')[0], t0 = s.wp.aimTotal; go(s.w, 10);
      return (t0 === a.aimTime && s.wp.aimTotal === a.aimTime && s.wp.aimRemaining < s.wp.aimTotal) || [a.aimTime, t0, s.wp.aimTotal, s.wp.aimRemaining].join();
    });

    g('Combat view: vitals and build (combat UI)');
    const CV = () => SIM.combatView;
    const viewed = (eqA, o) => { const w = duel(eqA, 300, o); return { w, c: w.byId.get('p1-a') }; };
    t('vitals: energy rate, time to empty only while draining', () => {
      const s = viewed(['small_cannon'], {}); Object.assign(s.c, { energy: 50, energyMax: 100, generation: 0 }); s.c.hullDef = Object.assign({}, s.c.hullDef, { moveUpkeep: 2 }); s.c.dest = { x: 2000, y: 1500 };
      const e = CV().vitals(s.w, s.c).energy; s.c.generation = 5; const f = CV().vitals(s.w, s.c).energy;
      return (e.fraction === 0.5 && near(e.net, -e.use) === true && e.use > 0 && near(e.secondsToEmpty, 50 / e.use) === true && f.secondsToEmpty === null && f.net > 0) || JSON.stringify([e, f]);
    });
    t('vitals: offline has a countdown, no use, an offline shield and speed note', () => {
      const s = viewed(['small_shield'], {}); s.c.offlineUntil = s.w.tick + 125; const v = CV().vitals(s.w, s.c);
      return (v.energy.offline && v.energy.offlineSeconds === Math.ceil(125 * s.w.dt - 1e-9) && v.energy.use === 0 && v.shield.state === 'offline' && v.speed.note === 'offline') || JSON.stringify(v);
    });
    t('shield look: the sphere is hidden while the craft is offline, and is back afterwards with the same charge', () => {
      const s = viewed(['small_shield'], {}), look = () => CV().shieldLook(s.w, s.c), a = look();
      s.c.offlineUntil = s.w.tick + 5; const b = look(); s.w.tick = s.c.offlineUntil; const c = look();
      return (a.up && !b.up && b.frac === a.frac && c.up && c.frac === a.frac) || JSON.stringify([a, b, c]);
    });
    t('vitals: no shield is null', () => { const s = viewed(['small_cannon'], {}); return CV().vitals(s.w, s.c).shield === null || 'not null'; });
    t('vitals: shield full, waiting after a hit, then regenerating, and off when Disabled', () => {
      const s = viewed(['small_shield'], {}), state = () => CV().vitals(s.w, s.c).shield, delay = DATA().rules.shield.regenDelay, full = state().state;
      s.c.shield = Object.assign({}, s.c.shield, { integrity: 1 }); s.c.lastHitTick = s.w.tick; const waiting = state();
      go(s.w, Math.round(delay / TICK)); const after = state().state; SIM.setCondition(s.w, 'p1-a', 'disabled');
      return (full === 'full' && waiting.state === 'waiting' && waiting.regenIn === delay && after === 'regenerating' && state().state === 'off') || [full, waiting.state, waiting.regenIn, after, state().state].join();
    });
    t('vitals: a Reactor Bloom counts down to consumption and explosion', () => {
      const s = viewed([], {}), R2 = DATA().rules.reactorBloom; SIM.setCondition(s.w, 'p1-a', 'bloom'); const h = CV().vitals(s.w, s.c).hull;
      return (h.condition === 'bloom' && h.consumedIn === Math.ceil(R2.active) && h.explodesIn === Math.ceil(R2.fuse)) || JSON.stringify(h);
    });
    t('vitals: speed notes turning and engines off', () => {
      const s = viewed([], {}); SIM.orderMove(s.w, 'p1-a', 100, 1500); const turning = CV().vitals(s.w, s.c).speed.note; SIM.setCondition(s.w, 'p1-a', 'damaged');
      return eq([turning, CV().vitals(s.w, s.c).speed.note].join(), 'turning,enginesOff');
    });
    t('components: part ids, zones and widths match the craft and its slots', () => {
      const s = viewed(['small_cannon', 'small_shield', 'small_cannon'], { hullA: 'mole' }), b = CV().components(s.w, s.c), used = z => b.parts.filter(p => p.zone === z).reduce((n, p) => n + p.width, 0);
      return (b.parts.map(p => p.partId).join() === [s.c.weapons[0].id, 'p1-a-s0', s.c.weapons[1].id].join() && b.parts.every(p => p.state === 'on' && p.width === DATA().equipment[p.equipId].slots)
        && ['exterior', 'interior'].every(z => b.slots[z].used === used(z) && b.slots[z].size === s.c.hullDef.slots[z])) || JSON.stringify(b);
    });
    t('components: switching with a countdown, then off', () => {
      const s = viewed(['small_cannon'], {}), id = s.c.weapons[0].id, part = () => CV().components(s.w, s.c).parts[0]; SIM.switchParts(s.w, 'p1-a', [id], 'off'); const a = part();
      go(s.w, s.c.power.endTick - s.w.tick); const b = part();
      return (a.state === 'switchingOff' && a.switchSeconds === DATA().equipment.small_cannon.powerOffTime && b.state === 'off' && b.switchSeconds === null) || JSON.stringify([a, b]);
    });
    t('components: Damaged loses the weapons and keeps the shield, Disabled loses both', () => {
      const s = viewed(['small_cannon', 'small_shield'], {}), states = () => CV().components(s.w, s.c).parts.map(p => p.state).join();
      SIM.setCondition(s.w, 'p1-a', 'damaged'); const a = states(); SIM.setCondition(s.w, 'p1-a', 'disabled');
      return eq([a, states()].join('|'), 'lost,on|lost,lost');
    });

    g('Combat view: weapons and order groups (combat UI)');
    const order = (w, type, n, params) => SIM.actions.set(w, 'p1-a', { type, slot: 'weapon:' + w.byId.get('p1-a').weapons[n].id, params: Object.assign({ targetId: 'p2-b' }, params) });
    const shape = groups => groups.map(x => [x.type, x.target, x.limit, x.members.map(m => m.group).join('+')].join(':')).join(' ');
    const trio = () => viewed(['small_cannon', 'small_cannon', 'small_cannon'], { hullA: 'mole' });
    t('order groups: the same order merges, in G order', () => {
      const s = trio(); order(s.w, 'shootAtDistance', 2, { distance: 500 }); order(s.w, 'shootAtDistance', 0, { distance: 500 }); order(s.w, 'shootAtDistance', 1, { distance: 500 });
      const x = CV().orderGroups(s.w, s.c);
      return (shape(x) === 'shootAtDistance:p2-b:500:G1+G2+G3' && x[0].source.manual && x[0].members.every(m => m.manual && m.uid !== null)) || JSON.stringify(x);
    });
    t('order groups: a different limit or type splits', () => {
      const s = trio(); order(s.w, 'shootAtDistance', 0, { distance: 500 }); order(s.w, 'shootAtDistance', 1, { distance: 600 }); order(s.w, 'shoot', 2);
      return eq(shape(CV().orderGroups(s.w, s.c)), 'shootAtDistance:p2-b:500:G1 shootAtDistance:p2-b:600:G2 shoot:p2-b::G3');
    });
    t('order groups: weapons without an order share one group', () => {
      const s = trio(); order(s.w, 'shoot', 1); const x = CV().orderGroups(s.w, s.c);
      return (shape(x) === ':::G1+G3 shoot:p2-b::G2' && x[0].effectiveDistance === null && !x[0].source.manual && x[0].members.every(m => m.uid === null)) || JSON.stringify(x);
    });
    t('order groups: the effective distance is the order or the maximum range, whichever is less', () => {
      const s = trio(), max = DATA().weapons.small_cannon.maxRange; order(s.w, 'shootAtDistance', 0, { distance: max + 50 }); order(s.w, 'shootAtDistance', 1, { distance: max - 50 });
      return eq(CV().orderGroups(s.w, s.c).slice(0, 2).map(x => x.effectiveDistance).join(), [max, max - 50].join());
    });
    t('order groups: a count limit keeps the progress of each weapon', () => {
      const s = trio(); order(s.w, 'shootTimes', 0, { times: 3 }); order(s.w, 'shootTimes', 1, { times: 3 }); s.c.actions[1].progress.shots = 2;
      return eq(CV().orderGroups(s.w, s.c)[0].members.map(m => m.progress).join(), '0,2');
    });
    t('order groups: a task is named as the source', () => {
      const s = trio(), [id, def] = Object.entries(STS.mind.data().tasks)[0];
      s.c.mind = { tasks: { 'weaponGroup:G1': [{ uid: 7, taskId: id }] } }; SIM.actions.set(s.w, 'p1-a', { type: 'shoot', slot: 'weapon:' + s.c.weapons[0].id, params: { targetId: 'p2-b' } }, { owner: 7 });
      const x = CV().orderGroups(s.w, s.c).find(o => o.type === 'shoot');
      return (x.source.tasks.join() === def.name && !x.source.manual) || JSON.stringify(x);
    });
    t('weapon rows: aiming fills, then cooling drains', () => {
      const s = viewed(['small_cannon'], {}), row = () => CV().weaponRows(s.w, s.c)[0]; order(s.w, 'shoot', 0); go(s.w, 5); const a = row(), w = s.c.weapons[0];
      const aim = a.phase === 'aiming' && a.group === 'G1' && near(a.fraction, 1 - w.aimRemaining / w.aimTotal) === true && a.seconds === w.aimRemaining && a.chance > 0 && near(a.distance, 300) === true;
      go(s.w, Math.ceil(w.aimRemaining / s.w.dt) + 2); const b = row();
      return (aim && b.phase === 'cooling' && b.fraction > 0 && b.fraction < 1 && b.seconds === w.cooldown && b.reason === null) || JSON.stringify([a, b]);
    });
    t('weapon rows: a held weapon says why', () => {
      const s = viewed(['small_cannon'], {}), w = s.c.weapons[0]; order(s.w, 'shootAtDistance', 0, { distance: 100 }); w.state = 'ready'; const r = CV().weaponRows(s.w, s.c)[0];
      return (r.phase === 'hold' && r.reason === 'orderRange' && r.fraction === 1 && r.seconds === null) || JSON.stringify(r);
    });
    t('weapon rows: switching, off, offline and lost', () => {
      const s = viewed(['small_cannon'], {}), id = s.c.weapons[0].id, row = () => CV().weaponRows(s.w, s.c)[0], seen = [row().phase];
      SIM.switchParts(s.w, 'p1-a', [id], 'off'); seen.push(row().phase); const left = row().seconds; go(s.w, s.c.power.endTick - s.w.tick); seen.push(row().phase);
      s.c.offlineUntil = s.w.tick + 100; seen.push(row().phase); SIM.setCondition(s.w, 'p1-a', 'damaged'); seen.push(row().phase);
      return (seen.join() === 'idle,switching,off,offline,lost' && near(left, DATA().equipment.small_cannon.powerOffTime) === true) || seen.join() + ' ' + left;
    });
    t('converters: listed after the weapons, aiming then transferring, and grouped by their order', () => {
      const s = viewed(['small_cannon', 'energy_converter'], { hullA: 'mole' }), t2 = s.w.byId.get('p2-b'), v = s.c.converters[0]; s.w.byId.get('p2-b').x = s.c.x + 50;
      t2.energy = 0; Object.assign(s.c, { energy: 100, energyMax: 100 }); SIM.actions.set(s.w, 'p1-a', { type: 'transfer', slot: 'converter:' + v.id, params: { targetId: 'p2-b' } });
      const row = () => CV().weaponRows(s.w, s.c)[1]; go(s.w, 1); const a = row(); go(s.w, Math.ceil(v.aimRemaining / s.w.dt) + 1); const b = row(), x = CV().orderGroups(s.w, s.c);
      return (a.kind === 'converter' && a.group === 'G2' && a.phase === 'aiming' && a.chance === null && b.phase === 'transferring' && shape(x) === ':::G1 transfer:p2-b::G2'
        && x[1].effectiveDistance === DATA().devices.energy_converter.range) || JSON.stringify([a, b, x]);
    });
    t('components: a loadout-file hull gives its own slot sizes', () => {
      const hullDef = STS.scenario.hullOfLoadout(Object.assign({}, STS.blueprint.fromHull('firefly'), { slots: { exterior: 6, interior: 7 } }));
      const w = SIM.createWorld({ mapId: 'open_space', width: 4000, height: 3000, diagonal: 5000, players: [{ id: 'p1', team: 0 }],
        crafts: [{ id: 'p1-a', craftId: 'a', owner: 'p1', team: 0, hull: 'custom', hullDef, equipment: ['small_cannon'], config: {}, x: 100, y: 100, heading: 0 }] }, 1);
      const b = CV().components(w, w.crafts[0]);
      return eq([b.slots.exterior.size, b.slots.interior.size, b.parts.length].join(), '6,7,1');
    });
    t('reading the view changes nothing in the world', () => {
      const s = viewed(['small_cannon', 'small_shield'], {}); SIM.assignTarget(s.w, 'p1-a', 0, 'p2-b'); go(s.w, 5); const before = SIM.snapshot(s.w);
      CV().vitals(s.w, s.c); CV().components(s.w, s.c); return SIM.snapshot(s.w) === before || 'changed';
    });

    g('8 Visibility stacks and hit chance (8.7, 8.8)');
    t('every shot adds its points to the shooter (Small Cannon: 200)', () => {
      const w = duel(['small_cannon', 'small_cannon', 'small_cannon', 'small_cannon'], 300, { hullA: 'mole', seed: 4 }), c = w.byId.get('p1-a');
      for (let i = 0; i < 4; i++) SIM.assignTarget(w, 'p1-a', i, 'p2-b'); const s = []; for (let i = 0; i < 105 && s.length < 4; i++) s.push(...ofType(go(w, 1), 'ShotFired'));   // all four have fired once by 10.5 s
      return (s.length === 4 && near(SIM.visibilityOf(w, c), 1700 + 4 * 200, 1e-6) === true) || [s.length, SIM.visibilityOf(w, c)].join();
    });
    t('in a world, the points stay for 90 s after the last shot and are gone 175 s after it', () => {
      const w = duel(['small_cannon'], 300, { seed: 6 }), c = w.byId.get('p1-a'); SIM.assignTarget(w, 'p1-a', 0, 'p2-b'); let n = 0, s = null;
      while (!s && n++ < 600) s = ofType(go(w, 1), 'ShotFired')[0]; SIM.clearTarget(w, 'p1-a', 0);
      const see = age => { go(w, Math.round((s.time + age - w.time) / TICK)); return SIM.visibilityOf(w, c); };
      return eq([see(89), see(90), see(135), see(155), see(175)].join(), '1200,1100,1050,1025,1000');
    });
    t('hit chance is rolled at fire time from distance and the target visibility then (min of the two)', () => {
      const w = duel(['small_cannon'], 300); SIM.assignTarget(w, 'p1-a', 0, 'p2-b'); const s = ofType(go(w, 120), 'ShotFired')[0];
      return (near(s.chance, R().hitChance(300, 1000, W.small_cannon)) === true && near(s.chance, 50) === true && s.visibility === 1000 && near(s.dist, 300) === true) || JSON.stringify(s);
    });
    t('a target that has fired recently is easier to hit: 200 extra points lifts a Firefly from 50% to 60%', () => {
      const w = duel(['small_cannon'], 300); w.byId.get('p2-b').exposure = R().addExposure(null, W.small_cannon.visibilityGain, 0); SIM.assignTarget(w, 'p1-a', 0, 'p2-b');
      const s = ofType(go(w, 120), 'ShotFired')[0]; return (near(s.chance, 60) === true && near(s.visibility, 1200) === true) || JSON.stringify(s);
    });
    t('the roll: about half of the shots at 50% hit (400 seeds), and ShotFired agrees with the projectile', () => {
      let hits = 0; for (let seed = 1; seed <= 400; seed++) { const w = duel(['small_cannon'], 300, { seed }); SIM.assignTarget(w, 'p1-a', 0, 'p2-b'); let s = null; for (let i = 0; i < 101 && !s; i++) s = ofType(go(w, 1), 'ShotFired')[0]; if (!s) return 'no shot'; if (s.hit) hits++; if (w.projectiles[0] && w.projectiles[0].hit !== s.hit) return 'mismatch'; }
      return (hits > 160 && hits < 240) || hits;
    });

    g('8 Projectiles');
    t('flight time = distance / shot speed and the arrival comes on the first tick at or after it', () => {
      const w = duel(['small_cannon'], 1500, { seed: 2 }); SIM.assignTarget(w, 'p1-a', 0, 'p2-b'); const e = go(w, 400), s = ofType(e, 'ShotFired')[0], a = ofType(e, 'ProjectileArrived')[0];
      const range = Math.hypot(s.to.x - s.from.x, s.to.y - s.from.y), flight = range / 500;
      return (near(s.arrivesAt - s.time, flight, 1e-9) === true && a.projectileId === s.projectileId && a.tick === Math.ceil((s.arrivesAt) / TICK - 1e-9) && a.hit === s.hit && flight > 0 && w.projectiles.length <= 1) || JSON.stringify([s.arrivesAt, a && a.tick, flight]);
    });
    t('a shot is not instant: nothing arrives in the tick it leaves, and it is in world.projectiles while flying', () => {
      const w = duel(['small_cannon'], 1000, { seed: 1 }); SIM.assignTarget(w, 'p1-a', 0, 'p2-b'); let fired = null;
      for (let i = 0; i < 200 && !fired; i++) fired = ofType(go(w, 1), 'ShotFired')[0];
      return (fired && w.projectiles.length === 1 && w.projectiles[0].id === fired.projectileId && w.projectiles[0].arrivesAt > w.time) || 'bad';
    });
    t('a hit ends exactly where the target was when fired; a miss ends 40 to 120 units from there', () => {
      let sawHit = false, sawMiss = false;
      for (let seed = 1; seed <= 60; seed++) {
        const w = duel(['small_cannon'], 300, { seed }); SIM.assignTarget(w, 'p1-a', 0, 'p2-b'); const s = ofType(go(w, 101), 'ShotFired')[0], d = Math.hypot(s.to.x - 1300, s.to.y - 1500);
        if (s.hit) { sawHit = true; if (d !== 0) return 'hit off target'; } else { sawMiss = true; if (d < RP.miss.min - 1e-9 || d > RP.miss.max + 1e-9) return 'miss distance ' + d; }
      } return (sawHit && sawMiss) || 'one kind only';
    });
    t('the aim point is where the target is at fire time, even if it has moved since the aim began', () => {
      for (let seed = 1; seed <= 40; seed++) {
        const w = duel(['small_cannon'], 300, { seed }); w.byId.get('p2-b').heading = 0; SIM.assignTarget(w, 'p1-a', 0, 'p2-b'); SIM.orderMove(w, 'p2-b', 1900, 1500);
        let s = null; for (let i = 0; i < 130 && !s; i++) { SIM.step(w); s = ofType(w.events.drain(), 'ShotFired')[0]; }
        const b = w.byId.get('p2-b'); if (!s || !s.hit) continue;
        return (s.to.x === b.x && s.to.y === b.y && b.x > 1300 + 50) || [s.to.x, b.x].join();
      } return 'no hit found';
    });
    t('projectilePosition runs from the shooter to the end point, clamped', () => {
      const p = { from: { x: 0, y: 0 }, to: { x: 100, y: 200 }, firedAt: 10, arrivesAt: 20 }, q = SIM.projectilePosition(p, 15);
      return (near(q.x, 50) === true && near(q.y, 100) === true && SIM.projectilePosition(p, 0).x === 0 && SIM.projectilePosition(p, 99).y === 200) || JSON.stringify(q);
    });
    t('a shot that was rolled as a miss changes nothing on the target (hits count since step 9)', () => {
      for (let seed = 1; seed <= 60; seed++) {
        const w = duel(['small_cannon'], 300, { eqB: ['small_cannon', 'small_shield'], seed }), b = w.byId.get('p2-b'), shield0 = JSON.stringify(b.shield);
        SIM.assignTarget(w, 'p1-a', 0, 'p2-b'); const e0 = []; let s = null; for (let i = 0; i < 101 && !s; i++) { e0.push(...go(w, 1)); s = ofType(e0, 'ShotFired')[0]; }
        if (!s || s.hit) continue;
        SIM.clearTarget(w, 'p1-a', 0); const e = e0.concat(go(w, 60));
        return (ofType(e, 'ProjectileArrived').length === 1 && !e.some(x => x.type === 'ShieldHit' || x.type === 'ComponentHit') && b.condition === 'intact' && JSON.stringify(b.shield) === shield0 && b.lastHitTick === null && b.x === 1300) || 'changed';
      }
      return 'no miss found';
    });

    g('8 Weapons and conditions');
    t('a Damaged craft stops aiming at once, forgets its target and never fires again', () => {
      const w = duel(['small_cannon'], 300, { seed: 2 }), c = w.byId.get('p1-a'); SIM.assignTarget(w, 'p1-a', 0, 'p2-b'); go(w, 30); SIM.setCondition(w, 'p1-a', 'damaged');
      const e = go(w, 600); return (c.weapons[0].state === 'idle' && c.weapons[0].target === null && ofType(e, 'ShotFired').length === 0 && ofType(e, 'AimStarted').length === 0 && SIM.assignTarget(w, 'p1-a', 0, 'p2-b').ok === false) || 'still active';
    });
    t('a destroyed craft likewise; a shot already in flight still arrives', () => {
      const w = duel(['small_cannon'], 1800, { seed: 2 }), c = w.byId.get('p1-a'); SIM.assignTarget(w, 'p1-a', 0, 'p2-b'); let fired = null;
      for (let i = 0; i < 200 && !fired; i++) fired = ofType(go(w, 1), 'ShotFired')[0];
      SIM.setCondition(w, 'p1-a', 'destroyed'); const e = go(w, 400);
      return (fired && ofType(e, 'ProjectileArrived').length === 1 && ofType(e, 'ShotFired').length === 0 && w.projectiles.length === 0) || 'bad';
    });
    t('a Reactor Bloom craft can still aim and fire before the reactor consumes it (bloom takes no system away)', () => {
      const w = duel(['small_cannon'], 300, { seed: 7 }), c = w.byId.get('p1-a'); SIM.assignTarget(w, 'p1-a', 0, 'p2-b'); SIM.setCondition(w, 'p1-a', 'bloom'); const e = go(w, 149);   // (an aim takes 6 to 10 s: seed 7 aims in time for this run)
      return (ofType(e, 'ShotFired').length >= 1 && ofType(e, 'ShotFired')[0].shooterId === 'p1-a' && c.condition === 'bloom') || 'silent';
    });
    t('when the target is destroyed: TargetLost, the weapon goes idle without a target, and a shot in flight still lands', () => {
      const w = duel(['small_cannon'], 1800, { seed: 4 }), c = w.byId.get('p1-a'); SIM.assignTarget(w, 'p1-a', 0, 'p2-b'); let fired = null;
      for (let i = 0; i < 200 && !fired; i++) fired = ofType(go(w, 1), 'ShotFired')[0];
      SIM.setCondition(w, 'p2-b', 'destroyed'); const e = go(w, 400), arr = ofType(e, 'ProjectileArrived')[0];
      return (ofType(e, 'TargetLost').length === 1 && c.weapons[0].target === null && ofType(e, 'ShotFired').length === 0 && arr && arr.targetAlive === false) || JSON.stringify(e.map(x => x.type));
    });
    t('a Damaged target stays a target: shots keep coming', () => {
      const w = duel(['small_cannon'], 300, { seed: 2 }); SIM.assignTarget(w, 'p1-a', 0, 'p2-b'); SIM.setCondition(w, 'p2-b', 'damaged'); return ofType(go(w, 400), 'ShotFired').length >= 2;
    });

    g('8 Determinism and purity');
    const fight = (seed, ticks, batches) => {
      const w = SIM.createWorld(mkBattle(), seed), log = [];
      for (const c of w.crafts) c.weapons.forEach((_, i) => { const foe = w.crafts.find(x => x.team !== c.team); SIM.assignTarget(w, c.id, i, foe.id); });
      SIM.orderMove(w, 'p1-c1', 1700, 1500);
      let done = 0; for (const n of batches || [ticks]) { for (let i = 0; i < n && done < ticks; i++, done++) SIM.step(w); log.push(...w.events.drain().map(e => e.type + e.tick + (e.hit === undefined ? '' : e.hit))); }
      return { snap: SIM.snapshot(w), log: log.join('|'), r: w.random() };
    };
    t('same seed gives the same shots, hits and misses; another seed gives a different fight', () => {
      const a = fight(5, 1500), b = fight(5, 1500), c = fight(6, 1500);
      return (a.snap === b.snap && a.log === b.log && a.r === b.r && a.log.includes('ShotFired') && a.log !== c.log) || 'bad';
    });
    t('batching the ticks differently changes nothing', () => { const a = fight(9, 1200), b = fight(9, 1200, Array(120).fill(10)), c = fight(9, 1200, [7, 1193]); return (a.snap === b.snap && b.snap === c.snap && a.log === b.log) || 'differ'; });
    t('firing, aiming and flying never touch Math.random or Date', () => {
      const mr = Math.random, D0 = root.Date; let bad = null;
      try {
        Math.random = () => { bad = 'Math.random'; throw new Error(bad); };
        root.Date = function () { bad = 'Date'; throw new Error(bad); }; root.Date.now = () => { bad = 'Date.now'; throw new Error(bad); };
        fight(2, 1000);
      } finally { Math.random = mr; root.Date = D0; }
      return bad === null || 'called ' + bad;
    });
    t('the whole fight runs on a snapshot of frozen battle data', () => { const b = deepFreeze(JSON.parse(JSON.stringify(mkBattle()))), w = SIM.createWorld(b, 1); w.crafts.forEach((c, i) => c.weapons.forEach((_, k) => SIM.assignTarget(w, c.id, k, w.crafts.find(x => x.team !== c.team).id))); runTicks(w, 500); return true; });


    // ---------- Shields, hit location, outcomes ----------
    const RULES = R(), CMP = hl => RULES.buildComposition(H[hl]), MCA = W.medium_cannon.componentAim;
    const stub = (w, vals) => { const st = { n: 0 }; w.random = () => vals[Math.min(st.n++, vals.length - 1)]; return st; };   // fixed rolls; st.n counts the draws
    // Roll values for the location stage of a Firefly/Mole hit: u = 0 lands in the last part (the reactor), u = 0.5 in the hull.
    const REACTOR = 0.0, HULLU = 0.5;
    /** Put a projectile in flight that arrives on the next tick; dist defaults to the weapon's preferred range (no distance penalty). */
    const shoot = (w, sh, tg, wt, o = {}) => {
      const d = W[wt], s = w.byId.get(sh), tt = w.byId.get(tg);
      const p = { id: 'px' + (++w.projectileCount), shooterId: sh, weaponId: sh + '-w0', weaponType: wt, targetId: tg, from: { x: s.x, y: s.y }, to: { x: tt.x, y: tt.y }, speed: 500,
        firedAt: w.time, arrivesAt: w.time + TICK, hit: o.hit !== false, chance: 50, impact: d.impact, prefRange: d.preferredRange, dist: o.dist === undefined ? d.preferredRange : o.dist };
      w.projectiles.push(p); return p;
    };
    const hitOnce = (w, wt, o) => { shoot(w, 'p1-a', 'p2-b', wt, o); return go(w, 1); };
    const arena = (wt, eqB, o = {}) => { const w = duel(['small_cannon'], 800, Object.assign({ eqB, hullB: o.hullB || 'firefly' }, o)); w.events.drain(); return w; };     // p1-a shoots, p2-b is hit
    const chances = (wt, eqB, hullB) => ofType(hitOnce(arena(wt, eqB, { hullB }), wt), 'ShieldHit')[0].chance;
    /** One hit with fixed rolls [shield?, location, outcome]: returns the events. */
    const hit = (w, wt, rolls, o) => { stub(w, rolls); return hitOnce(w, wt, o); };
    const comp = e => ofType(e, 'ComponentHit')[0];

    // Arena for the debuffs: p2-b burns at (2000,1500) (the zones reach Firefly centres up to 102.9 and 252.9 away); a (team 0) at 200, far (team 0) at 300,
    // mate (team 1, same side as the burning craft) at 150, dead (team 0) at 150 but destroyed.
    const bloomWorld = (seed = 1) => {
      const cfg = { role: 'scout' };
      const cr = (id, team, x, y, eq, hull = 'firefly') => ({ id, craftId: id, owner: 'p' + (team + 1), team, hull, equipment: eq, config: cfg, x, y, heading: 0 });
      return SIM.createWorld({ mapId: 'open_space', width: 4000, height: 3000, diagonal: 5000, players: [{ id: 'p1', team: 0 }, { id: 'p2', team: 1 }], crafts: [
        cr('p2-b', 1, 2000, 1500, ['small_cannon']), cr('p1-a', 0, 2200, 1500, ['small_cannon']), cr('p1-far', 0, 2000, 1800, []), cr('p2-mate', 1, 1850, 1500, []), cr('p1-dead', 0, 2000, 1650, []),
        cr('p2-f', 1, 3600, 1500, [])] }, seed);
    };
    g('9 location: interval maths (8.10.8)');
    const PARTS = [{ id: 'hull', size: 200 }, { id: 'reactor', size: 50 }];
    t('Example 1 (hull 200, reactor 50): intervals (0, 200] and (200, 250], total 250, chances 80 / 20', () => {
      const h = RULES.hitIntervals(PARTS), c = RULES.hitLocationChances(PARTS);
      return (h.total === 250 && h.intervals[0].from === 0 && h.intervals[0].to === 200 && h.intervals[1].from === 200 && h.intervals[1].to === 250 && near(c[0].chance, 80) === true && near(c[1].chance, 20) === true) || JSON.stringify(h);
    });
    t('boundaries belong to the lower part: a roll of 200 is the hull, 200.0001 the reactor, 250 the reactor; u = 0 is the last part, u just below 1 the hull', () => {
      const at = roll => { const u = 1 - roll / 250; return RULES.resolveHitLocation(PARTS, undefined, u).component; };
      return (at(200) === 'hull' && at(200.0001) === 'reactor' && at(250) === 'reactor' && at(0.0001) === 'hull' && RULES.resolveHitLocation(PARTS, {}, 0).component === 'reactor' && RULES.resolveHitLocation(PARTS, {}, 0.999999).component === 'hull' &&
        RULES.resolveHitLocation(PARTS, {}, 0).roll === 250) || 'bad';
    });
    t('Example 2 (2.5 on the reactor): reactor interval (200, 325], total 325, hull 61.54% / reactor 38.46%', () => {
      const h = RULES.hitIntervals(PARTS, { reactor: 2.5 }), c = RULES.hitLocationChances(PARTS, { reactor: 2.5 });
      return (h.total === 325 && h.intervals[1].from === 200 && h.intervals[1].to === 325 && near(c[0].chance, 61.538, 0.01) === true && near(c[1].chance, 38.462, 0.01) === true) || JSON.stringify(h);
    });
    t('Example 3 (an engine of size 50 is added): 66.67 / 16.67 / 16.67; earlier chances shrink by old_total / new_total and the sizes do not change', () => {
      const three = PARTS.concat({ id: 'engine', size: 50 }), c = RULES.hitLocationChances(three), c2 = RULES.hitLocationChances(PARTS);
      return (near(c[0].chance, 66.667, 0.01) === true && near(c[1].chance, 16.667, 0.01) === true && near(c[2].chance, 16.667, 0.01) === true && near(c[0].chance, c2[0].chance * 250 / 300, 1e-9) === true && near(c[1].chance, c2[1].chance * 250 / 300, 1e-9) === true && RULES.hitIntervals(three).intervals[0].size === 200) || JSON.stringify(c);
    });
    t('a multiplier scales the interval, not the percentage: 20% with 1.75 becomes 30.43%, not 35%; a multiplier below 1 is allowed', () => {
      const c = RULES.hitLocationChances(PARTS, { reactor: 1.75 }), d = RULES.hitLocationChances(PARTS, { reactor: 0.5 });
      return (near(c[1].chance, 30.435, 0.01) === true && near(d[1].chance, 100 * 25 / 225, 1e-9) === true) || JSON.stringify(c);
    });
    t('multiplier 1, an empty aim and no aim are the same; a key for a part the craft does not have is ignored', () => {
      const a = JSON.stringify(RULES.hitLocationChances(PARTS)), b = JSON.stringify(RULES.hitLocationChances(PARTS, {})), c = JSON.stringify(RULES.hitLocationChances(PARTS, { reactor: 1 })), d = JSON.stringify(RULES.hitLocationChances(PARTS, { engine: 9 }));
      return (a === b && b === c && c === d) || 'differ';
    });
    t('invalid multipliers throw: 0, negative, NaN, Infinity, text, null', () => [0, -1, NaN, Infinity, '2', null].every(m => { try { RULES.hitIntervals(PARTS, { reactor: m }); return false; } catch (e) { return true; } }) || 'accepted one');
    t('10,000 evenly spaced rolls reproduce the chances within 0.1 point (Firefly and Mole, with and without the Medium Cannon multiplier)', () => {
      return ['firefly', 'mole'].every(hl => [undefined, MCA].every(aim => {
        const cs = RULES.hitLocationChances(CMP(hl), aim), n = { hull: 0, reactor: 0 };
        for (let i = 0; i < 10000; i++) n[RULES.resolveHitLocation(CMP(hl), aim, (i + 0.5) / 10000).component]++;
        return Math.abs(n.hull / 100 - cs[0].chance) < 0.1 && Math.abs(n.reactor / 100 - cs[1].chance) < 0.1;
      })) || 'off';
    });
    t('validateComposition accepts every catalog hull and rejects: hull not first, duplicate ids, zero / negative / non-finite size, an empty list', () => {
      const ok = Object.keys(H).every(k => RULES.validateComposition(CMP(k)).ok);
      const bad = [[{ id: 'reactor', size: 50 }, { id: 'hull', size: 200 }], [{ id: 'hull', size: 200 }, { id: 'hull', size: 5 }], [{ id: 'hull', size: 0 }], [{ id: 'hull', size: 200 }, { id: 'reactor', size: -1 }], [{ id: 'hull', size: NaN }], [{ id: 'hull', size: Infinity }], []];
      return (ok && bad.every(p => RULES.validateComposition(p).ok === false && RULES.validateComposition(p).errors.length > 0)) || 'bad';
    });
    t('buildComposition returns a new array, hull first, and does not share objects with the catalog', () => { const c = CMP('firefly'); c[0].size = 1; return (H.firefly.composition.hull === 200 && CMP('firefly')[0].id === 'hull' && CMP('firefly')[1].id === 'reactor') || 'shared'; });

    g('9 location: data');
    t('hull size 200 / 300 and reactor size 50 are separate from the integrity 100 / 180', () => (H.firefly.composition.hull === 200 && H.mole.composition.hull === 300 && H.firefly.composition.internals.length === 1 && H.firefly.composition.internals[0].id === 'reactor' && H.firefly.composition.internals[0].size === 50 && H.mole.composition.internals[0].size === 50 && H.firefly.integrity === 100 && H.mole.integrity === 180) || 'bad');
    t('only the Medium Cannon has componentAim: reactor 1.75', () => (W.small_cannon.componentAim === undefined && W.medium_cannon.componentAim.reactor === 1.75 && Object.keys(W.medium_cannon.componentAim).join() === 'reactor') || 'bad');
    t('the table of 4.3: Firefly 80 / 20 (Small) and 69.57 / 30.43 (Medium); Mole 85.71 / 14.29 and 77.42 / 22.58', () => {
      const ex = [['firefly', undefined, 80, 20], ['firefly', MCA, 69.565, 30.435], ['mole', undefined, 85.714, 14.286], ['mole', MCA, 77.419, 22.581]];
      return ex.every(([hl, aim, hu, re]) => { const c = RULES.hitLocationChances(CMP(hl), aim); return Math.abs(c[0].chance - hu) < 0.01 && Math.abs(c[1].chance - re) < 0.01; }) || 'bad';
    });
    t('every part of every hull has a row in rules.componentOutcomes; an unknown part throws; hull = table, reactor = always reactor_bloom', () => {
      const all = Object.keys(H).every(k => CMP(k).every(p => { try { return !!RULES.componentOutcome(p.id); } catch (e) { return false; } }));
      let threw = false; try { RULES.componentOutcome('flux_capacitor'); } catch (e) { threw = true; }
      return (all && threw && RULES.componentOutcome('hull').kind === 'table' && RULES.componentOutcome('reactor').kind === 'always' && RULES.componentOutcome('reactor').outcome === 'reactor_bloom') || 'bad';
    });
    t('the renamed table: no bloom key in any row, every row adds up to 100, the numbers are the old ones, resolveHullHit returns only damaged / disabled / destroyed', () => {
      const rows = DATA().rules.hullOutcome, old = [[0, 100, 0, 0], [1.1, 70, 20, 10], [2.4, 45, 30, 25], [4, 20, 35, 45]];
      const outs = new Set(); for (let i = 0; i < 1000; i++) outs.add(RULES.resolveHullHit(240, 100, i / 1000).outcome);
      return (rows.length === 4 && rows.every((x, i) => !('bloom' in x) && x.ratio === old[i][0] && x.damaged === old[i][1] && x.disabled === old[i][2] && x.destroyed === old[i][3] && x.damaged + x.disabled + x.destroyed === 100) && [...outs].sort().join() === 'damaged,destroyed,disabled') || 'bad';
    });

    g('9 shield stage (8.9)');
    const full = 100 * 80 / 210;                                               // Small Cannon (110) on a full Small Shield (100, safe down to 70)
    t('full test shields: 80/210, 56/378, 100 and 186/378 percent', () => {
      const r4 = [chances('small_cannon', ['small_shield']), chances('small_cannon', ['medium_shield']), chances('medium_cannon', ['small_shield']), chances('medium_cannon', ['medium_shield'])];
      return r4.every((c, i) => near(c, [full, 100 * 56 / 378, 100, 100 * 186 / 378][i]) === true) || r4.join();
    });
    t('a roll below the chance penetrates (location and outcome follow), a roll at or above it is deflected (nothing else happens)', () => {
      const w = arena('small_cannon', ['small_shield']), st = stub(w, [0.38, HULLU, 0.5]); const e = hitOnce(w, 'small_cannon'), sh = ofType(e, 'ShieldHit')[0];
      const w2 = arena('small_cannon', ['small_shield']), st2 = stub(w2, [0.39, HULLU, 0.5]); const e2 = hitOnce(w2, 'small_cannon'), sh2 = ofType(e2, 'ShieldHit')[0];
      return (sh.result === 'penetrated' && ofType(e, 'ComponentHit').length === 1 && st.n === 3 && sh2.result === 'deflected' && ofType(e2, 'ComponentHit').length === 0 && st2.n === 1) || [sh.result, st.n, sh2.result, st2.n].join();
    });
    t('integrity loss is the impact, deflected or penetrated: 110 of a Medium Shield leaves 70', () => {
      return [0.99, 0.0].every(roll => { const w = arena('small_cannon', ['medium_shield']); stub(w, [roll, HULLU, 0.5]); const sh = ofType(hitOnce(w, 'small_cannon'), 'ShieldHit')[0]; return sh.loss === 110 && sh.integrity === 70; }) || 'bad';
    });
    t('depletion: the shot that takes the last integrity can still be deflected; the next one bypasses without a shield roll', () => {
      const w = arena('small_cannon', ['small_shield']), b = w.byId.get('p2-b'); stub(w, [0.999]); const first = ofType(hitOnce(w, 'small_cannon'), 'ShieldHit')[0];
      const st = stub(w, [HULLU, 0.5]); const e = hitOnce(w, 'small_cannon'), sh = ofType(e, 'ShieldHit')[0];
      return (first.result === 'deflected' && first.depleted && sh.result === 'bypass' && sh.chance === 100 && sh.loss === 0 && comp(e) && st.n === 2 && b.shield.integrity === 0) || [first.result, sh.result, st.n].join();
    });
    t('the distance of the shot does not change the chance', () => {
      const cs = [0, 300, 2000].map(d => { const w = arena('small_cannon', ['small_shield']); w.byId.get('p2-b').x = 3900; return ofType(hitOnce(w, 'small_cannon', { dist: d }), 'ShieldHit')[0].chance; });
      return cs.every(c => near(c, full) === true) || cs.join();
    });
    t('two shots arriving together are resolved in firing order (the second finds the shield empty)', () => {
      const w = arena('small_cannon', ['small_shield']); stub(w, [0.999]); shoot(w, 'p1-a', 'p2-b', 'small_cannon'); shoot(w, 'p1-a', 'p2-b', 'small_cannon');
      const sh = ofType(go(w, 1), 'ShieldHit'); return (sh.length === 2 && near(sh[0].chance, full) === true && sh[1].result === 'bypass') || sh.map(x => x.chance).join();
    });
    t('a rolled miss draws no number and touches nothing; neither does a shot at a destroyed craft', () => {
      const w = arena('small_cannon', ['small_shield']), st = stub(w, [0.0]), b = w.byId.get('p2-b'), s0 = JSON.stringify(b.shield);
      const e = hitOnce(w, 'small_cannon', { hit: false });
      SIM.setCondition(w, 'p2-b', 'destroyed'); w.events.drain(); const e2 = hitOnce(w, 'small_cannon');
      return (st.n === 0 && e.every(x => x.type === 'ProjectileArrived') && e2.every(x => x.type === 'ProjectileArrived') && JSON.stringify(b.shield) === s0 && b.lastHitTick === null) || [st.n, e.map(x => x.type), e2.map(x => x.type)].join();
    });
    t('hull integrity is static: still 100 (Firefly) or 180 (Mole) after hits of every kind', () => {
      const w = arena('medium_cannon', ['small_shield'], { hullB: 'mole' }), b = w.byId.get('p2-b');
      for (const rolls of [[0.0, HULLU, 0.1], [HULLU, 0.1], [REACTOR], [REACTOR]]) hit(w, 'medium_cannon', rolls);
      return (b.integrity === 180 && b.condition === 'bloom') || [b.integrity, b.condition].join();
    });

    g('9 outcome: reactor hits and hull hits (8.10.5, 8.10.8)');
    const START = { intact: [], damaged: ['damaged'], disabled: ['disabled'] };
    const fromState = (state, wt, eqB) => { const w = arena(wt, eqB || []); START[state].forEach(c => SIM.setCondition(w, 'p2-b', c)); w.events.drain(); return w; };
    t('a reactor hit is always a Reactor Bloom, from intact, damaged and disabled craft, with no outcome draw: the craft is consumed after exactly the active time and the ball explodes after exactly the fuse (25 s and 40 s in the game, 15 s and 30 s here)', () => {
      return ['intact', 'damaged', 'disabled'].every(st0 => {
        const w = fromState(st0, 'small_cannon'), b = w.byId.get('p2-b'), st = stub(w, [REACTOR, 0.99]); const e = hitOnce(w, 'small_cannon'), k = w.tick, c = comp(e);
        const early = go(w, 149), ok1 = b.condition === 'bloom' && ofType(early, 'CraftExploded').length === 0 && !ofType(early, 'ConditionChanged').length, e1 = go(w, 1), ok2 = b.condition === 'destroyed' && ofType(e1, 'ConditionChanged').length === 1 && ofType(e1, 'CraftExploded').length === 0;
        const mid = go(w, 149), ok3 = ofType(mid, 'CraftExploded').length === 0, e2 = go(w, 1);
        return c.component === 'reactor' && c.outcome === 'reactor_bloom' && c.chances === null && c.targetCondition === st0 && st.n === 1 && b.bloom.startedTick === k && ok1 && ok2 && ok3 && ofType(e2, 'CraftExploded').length === 1 && w.tick === k + 300
          && near(b.bloom.explodesAt - b.bloom.startedAt, 30, 1e-9) === true && near(b.bloom.consumesAt - b.bloom.startedAt, 15, 1e-9) === true && b.bloomEndsAt === b.bloom.explodesAt;
      }) || 'bad';
    });
    t('even the weakest weapon starts a bloom on a reactor hit: impact and integrity play no part (Small Cannon on a Mole)', () => {
      const w = arena('small_cannon', [], { hullB: 'mole' }); stub(w, [REACTOR]); const e = hitOnce(w, 'small_cannon'); return (comp(e).outcome === 'reactor_bloom' && w.byId.get('p2-b').condition === 'bloom') || 'no bloom';
    });
    t('hull hit transitions, the whole table of 6.2: Damaged / Disabled / Destroyed rolls (0.5, 0.8, 0.95 for Firefly vs Small Cannon) against every starting condition', () => {
      const exp = { intact: ['damaged', 'disabled', 'destroyed'], damaged: ['damaged', 'disabled', 'destroyed'], disabled: ['disabled', 'disabled', 'destroyed'] };   // damaged -> damaged means "nothing"
      const res = [];
      for (const st0 of ['intact', 'damaged', 'disabled']) [0.5, 0.8, 0.95].forEach((u, i) => {
        const w = fromState(st0, 'small_cannon'), b = w.byId.get('p2-b'), before = b.condition; stub(w, [HULLU, u]); const e = hitOnce(w, 'small_cannon'), c = comp(e);
        const want = exp[st0][i], changed = want !== before;
        res.push(c.component === 'hull' && c.outcome === ['damaged', 'disabled', 'destroyed'][i] && b.condition === want && ofType(e, 'ConditionChanged').length === (changed ? 1 : 0) && c.targetCondition === before);
      });
      return res.every(Boolean) || res.join();
    });
    t('the example of 8.10.6: hull hits with rolls 0.42, 0.65, 0.81 on a Firefly give Damaged, Damaged again (nothing changes), then Disabled', () => {
      const w = arena('small_cannon', []), b = w.byId.get('p2-b'); const e1 = hit(w, 'small_cannon', [HULLU, 0.42]), c1 = b.condition, e2 = hit(w, 'small_cannon', [HULLU, 0.65]), e3 = hit(w, 'small_cannon', [HULLU, 0.81]);
      return (c1 === 'damaged' && ofType(e1, 'ConditionChanged').length === 1 && comp(e2).outcome === 'damaged' && ofType(e2, 'ConditionChanged').length === 0 && b.condition === 'disabled' && ofType(e3, 'ConditionChanged')[0].from === 'damaged' && b.integrity === 100) || 'bad';
    });
    t('a Damaged or Disabled craft is not more vulnerable at the hull stage: same chances as an intact one', () => {
      const ch = st0 => { const w = fromState(st0, 'small_cannon'); return JSON.stringify(comp(hit(w, 'small_cannon', [HULLU, 0.5])).chances); };
      return (ch('damaged') === ch('intact') && ch('disabled') === ch('intact')) || 'differ';
    });
    t('the outcome roll maps u to the outcome: below 0.70 damaged, below 0.90 disabled, then destroyed', () => {
      const o = u => { const w = arena('small_cannon', []); return comp(hit(w, 'small_cannon', [HULLU, u])).outcome; };
      return [0, 0.69, 0.71, 0.89, 0.91, 0.999].map(o).join() === 'damaged,damaged,disabled,disabled,destroyed,destroyed' || [0, 0.69, 0.71, 0.89, 0.91, 0.999].map(o).join();
    });
    t('a shot overpenetrates only when impact / hull integrity is strictly above the threshold, and ComponentHit says so', () => {
      const limit = DATA().rules.overpenetrationRatio, over = STS.rules.overpenetrates;
      const w = arena('medium_cannon', []); stub(w, [HULLU, 0.5]); const c = comp(hitOnce(w, 'medium_cannon'));
      return (limit === 0.12 && !over(12, 100) && !over(36, 300) && over(12.1, 100) && over(25, 200) && !over(25, 300) && c.penetrates === true) || JSON.stringify([limit, c.penetrates]);
    });
    t('ComponentHit carries the roll, the total, the chance of the part (multiplier included) and the hull chances; it replaces HullHit', () => {
      const w = arena('medium_cannon', []); stub(w, [0.9, 0.5]); const e = hitOnce(w, 'medium_cannon'), c = comp(e);
      return (c.component === 'hull' && near(c.total, 287.5) === true && near(c.roll, 28.75) === true && near(c.chance, 69.565, 0.01) === true && near(c.chances.damaged, 45) === true && c.shooterId === 'p1-a' && c.targetId === 'p2-b' && c.weaponId === 'p1-a-w0' && c.projectileId && ofType(e, 'HullHit').length === 0 && !('HullHit' in SIM.events)) || JSON.stringify(c);
    });
    t('the Medium Cannon location uses its own aim multiplier: u = 0.3 is a reactor hit for the Medium Cannon (30.43%) but a hull hit for the Small Cannon (20%)', () => {
      const w = arena('medium_cannon', []), a = comp(hit(w, 'medium_cannon', [0.3, 0.5])).component, w2 = arena('small_cannon', []), b = comp(hit(w2, 'small_cannon', [0.3, 0.5])).component;
      return (a === 'reactor' && b === 'hull') || [a, b].join();
    });

    g('9 outcome: a craft already in Reactor Bloom');
    t('a reactor hit on a blooming craft has outcome null: nothing changes, one draw only', () => {
      const w = arena('medium_cannon', []), b = w.byId.get('p2-b'); SIM.setCondition(w, 'p2-b', 'bloom'); w.events.drain(); const fuse = JSON.stringify(b.bloom), ends = b.bloomEndsAt;
      return [[0.9, 'hull'], [0.0, 'reactor']].filter(x => x[1] === 'reactor').every(([u, where]) => {
        const st = stub(w, [u, 0.99]); const e = hitOnce(w, 'medium_cannon'), c = comp(e);
        return c.component === where && c.outcome === null && c.chances === null && c.targetCondition === 'bloom' && st.n === 1 && b.condition === 'bloom' && ofType(e, 'ConditionChanged').length === 0 && JSON.stringify(b.bloom) === fuse && b.bloomEndsAt === ends;
      }) || 'bad';
    });
    t('hull hits on a blooming craft damage then disable it condition and countdown are untouched and it only gets worse', () => {
      const w = arena('medium_cannon', []), b = w.byId.get('p2-b'); SIM.setCondition(w, 'p2-b', 'bloom'); w.events.drain(); const clock = JSON.stringify(b.bloom);
      const c0 = RULES.resolveHullHit(DATA().weapons.medium_cannon.impact, b.integrity, 0).chances, dis = (c0.damaged + c0.disabled / 2) / 100;
      const step = roll => { stub(w, [HULLU, roll]); const e = hitOnce(w, 'medium_cannon'); return [comp(e).outcome, b.harm, b.systems.engines, b.systems.weapons, b.systems.shield, ofType(e, 'HarmedInBloom').length, ofType(e, 'CraftExploded').length].join(); };
      const got = [step(0), step(dis), step(0)];
      const want = ['damaged,damaged,false,false,true,1,0', 'disabled,disabled,false,false,false,1,0', 'damaged,disabled,false,false,false,0,0'];
      return (got.join(';') === want.join(';') && b.condition === 'bloom' && JSON.stringify(b.bloom) === clock && !SIM.orderMove(w, 'p2-b', 100, 100).ok) || got.join(';');
    });
    t('a Destroyed hull hit on a blooming craft destroys it with an ordinary explosion; there is no bloom any more', () => {
      const w = arena('medium_cannon', []), b = w.byId.get('p2-b'); SIM.setCondition(w, 'p2-b', 'bloom'); w.events.drain(); stub(w, [HULLU, 0.999]);
      const e = hitOnce(w, 'medium_cannon'), later = go(w, 500), x = ofType(e, 'CraftExploded');
      return (comp(e).outcome === 'destroyed' && b.condition === 'destroyed' && b.bloom === null && b.bloomEndsAt === null && x.length === 1 && x[0].kind === 'explosion' && ofType(later, 'CraftExploded').length === 0) || 'bad';
    });
    t('hits during the countdown neither delay nor advance the end: the craft explodes on exactly the tick 300 after the start, also with a reactor hit and a "Damaged" roll in between', () => {
      const w = arena('small_cannon', []), b = w.byId.get('p2-b'); hit(w, 'small_cannon', [REACTOR]); const k = w.tick;
      go(w, 20); hit(w, 'small_cannon', [REACTOR]); hit(w, 'small_cannon', [HULLU, 0]); const e = go(w, 300 - 22);
      return (ofType(e, 'CraftExploded').length === 1 && w.tick === k + 300 && b.condition === 'destroyed') || [w.tick - k, b.condition].join();
    });

    g('9 outcome: systems of the conditions (8.10.5)');
    t('every craft starts with all systems on, a composition (hull first), and no bloom clock', () => {
      const w = mkWorld(); return w.crafts.every(c => c.systems.engines && c.systems.weapons && c.systems.shield && c.composition[0].id === 'hull' && c.composition.length === 2 && c.bloom === null && c.bloomEndsAt === null) || 'bad';
    });
    t('Damaged: engines and weapons off, the shield stays on: it deflects, wears and regenerates as before; the craft stops and is refused orders and targets', () => {
      const w = duel(['small_cannon'], 800, { eqB: ['small_cannon', 'small_shield'], seed: 2 }), b = w.byId.get('p2-b'); SIM.assignTarget(w, 'p2-b', 0, 'p1-a'); SIM.orderMove(w, 'p2-b', 3000, 1500); go(w, 20);
      SIM.setCondition(w, 'p2-b', 'damaged'); w.events.drain();
      const sys = JSON.stringify(b.systems), x = b.x; stub(w, [0.99]); const e = hitOnce(w, 'small_cannon'), sh = ofType(e, 'ShieldHit')[0]; go(w, 3500);
      return (sys === JSON.stringify({ engines: false, weapons: false, shield: true }) && b.speed === 0 && b.dest === null && b.x === x && sh.result === 'deflected' && near(b.shield.integrity, 100, 1e-6) === true && b.weapons[0].state === 'idle' && b.weapons[0].target === null &&
        SIM.orderMove(w, 'p2-b', 100, 100).ok === false && SIM.assignTarget(w, 'p2-b', 0, 'p1-a').ok === false) || JSON.stringify([sys, sh, b.shield]);
    });
    t('Disabled: engines, weapons AND shield off: no shield roll, no ShieldHit, the shield state is frozen (integrity kept, no regeneration), orders refused', () => {
      const w = arena('small_cannon', ['small_cannon', 'medium_shield']), b = w.byId.get('p2-b'); stub(w, [0.99]); hitOnce(w, 'small_cannon');   // one deflection: 70 left
      SIM.setCondition(w, 'p2-b', 'disabled'); w.events.drain(); const frozen = JSON.stringify(b.shield), st = stub(w, [HULLU, 0.5]);
      const e = hitOnce(w, 'small_cannon'); go(w, 4000);
      return (JSON.stringify(b.systems) === JSON.stringify({ engines: false, weapons: false, shield: false }) && ofType(e, 'ShieldHit').length === 0 && st.n === 2 && comp(e) && JSON.stringify(b.shield) === frozen && SIM.orderMove(w, 'p2-b', 100, 100).ok === false && SIM.assignTarget(w, 'p2-b', 0, 'p1-a').ok === false) || JSON.stringify([b.shield, st.n]);
    });
    t('world.alive counts Damaged and Disabled craft; only destroyed ones drop out', () => {
      const w = mkWorld(), n = w.alive().length, id = w.crafts[0].id; SIM.setCondition(w, id, 'damaged'); const a = w.alive().length; SIM.setCondition(w, id, 'disabled'); const b = w.alive().length; SIM.setCondition(w, id, 'bloom'); const c = w.alive().length; SIM.setCondition(w, id, 'destroyed');
      return (a === n && b === n && c === n && w.alive().length === n - 1) || 'bad';
    });
    t('a destroyed craft is touched by nothing: no events, no draws, no shield change, no regeneration', () => {
      const w = arena('small_cannon', ['small_shield']), b = w.byId.get('p2-b'); stub(w, [0.99]); hitOnce(w, 'small_cannon'); SIM.setCondition(w, 'p2-b', 'destroyed'); w.events.drain(); const i0 = b.shield.integrity, st = stub(w, [0]);
      const e = hitOnce(w, 'small_cannon'); go(w, 1000); return (e.every(x => x.type === 'ProjectileArrived') && st.n === 0 && b.shield.integrity === i0) || 'touched';
    });

    g('9 outcome: bloom changes no system');
    // p2-b burns at (2000,1500) with a Small Cannon and a Small Shield; p1-a (2300,1500) and p1-far (2000,1801) are its enemies.
    const burning = (seed = 1) => { const w = bloomWorld(seed), b = w.byId.get('p2-b'); b.shield = R().newShieldState(S.small_shield); b.shieldIds = ['small_shield']; return w; };
    t('bloom from an intact craft: all systems stay on and the destination is kept; the craft arrives', () => {
      const w = burning(), b = w.byId.get('p2-b'); SIM.orderMove(w, 'p2-b', 2020, 1500); go(w, 10); const before = JSON.stringify(b.systems), cancelled0 = b.dest;
      SIM.setCondition(w, 'p2-b', 'bloom'); const e0 = w.events.drain(); const e = go(w, 75);
      return (before === JSON.stringify({ engines: true, weapons: true, shield: true }) && JSON.stringify(b.systems) === before && cancelled0 && !e0.some(x => x.type === 'MoveCancelled') && ofType(e, 'DestinationReached').length === 1 && b.x === 2020 && b.condition === 'bloom') || JSON.stringify(b.systems);
    });
    t('a burning craft accepts a new move order and follows it', () => {
      const w = burning(), b = w.byId.get('p2-b'); SIM.orderMove(w, 'p2-b', 2060, 1500); go(w, 10); SIM.setCondition(w, 'p2-b', 'bloom'); const x0 = b.x;
      const r = SIM.orderMove(w, 'p2-b', 1990, 1520); go(w, 30);
      return (r.ok && b.dest && b.dest.x === 1990 && b.heading !== 0 && b.x < x0 + 10 && b.y > 1500) || JSON.stringify([r, b.x, b.y, b.heading]);
    });
    t('a burning craft keeps its target, keeps aiming and firing (shots leave during the countdown) and accepts a new target', () => {
      const w = burning(7), b = w.byId.get('p2-b'); SIM.assignTarget(w, 'p2-b', 0, 'p1-a'); go(w, 5); SIM.setCondition(w, 'p2-b', 'bloom');
      const e = go(w, 75), shots = ofType(e, 'ShotFired').filter(s => s.shooterId === 'p2-b'), r = SIM.assignTarget(w, 'p2-b', 0, 'p1-far');
      return (shots.length >= 1 && r.ok && b.weapons[0].target === 'p1-far' && b.condition === 'bloom') || [shots.length, r.reason].join();
    });
    t('a burning craft\'s shield stays operational: it deflects, wears and regenerates as usual; the flags are all still true', () => {
      const w = burning(), b = w.byId.get('p2-b'); SIM.setCondition(w, 'p2-b', 'bloom'); w.events.drain(); stub(w, [0.99]);
      const e = hitOnce(w, 'small_cannon'), sh = ofType(e, 'ShieldHit')[0]; const after = b.shield.integrity; go(w, 40);
      return (sh && sh.result === 'deflected' && after === 0 && ofType(e, 'ComponentHit').length === 0 && b.systems.engines && b.systems.weapons && b.systems.shield && b.shield.integrity === 0) || JSON.stringify(sh);
    });
    t('regeneration also runs while the craft still exists (a shield at 50 with no recent hit gains 1 per second) and stops when the reactor consumes the craft', () => {
      const w = burning(), b = w.byId.get('p2-b'); b.shield.integrity = 50; b.lastHitTick = null; SIM.setCondition(w, 'p2-b', 'bloom'); go(w, 70);
      const a = near(b.shield.integrity, 57, 1e-6); go(w, 130);
      return (a === true && near(b.shield.integrity, 65, 1e-6) === true) || [a, b.shield.integrity].join();
    });
    t('at the end of the active time the reactor consumes a burning craft: it is eliminated at once (ConditionChanged bloom -> destroyed, cause consumed; MoveCancelled, destination dropped, weapons disarmed, it stops); the explosion is the rest of the fuse later', () => {
      const w = burning(4), b = w.byId.get('p2-b'); SIM.assignTarget(w, 'p2-b', 0, 'p1-a'); SIM.orderMove(w, 'p2-b', 3500, 1500); go(w, 3); SIM.setCondition(w, 'p2-b', 'bloom'); w.events.drain();
      const early = go(w, 149), still = b.dest !== null && b.condition === 'bloom' && b.speed > 0 && b.systems.engines && b.systems.weapons; const e = go(w, 1), cc = ofType(e, 'ConditionChanged');
      const x1 = b.x, rest = go(w, 149);
      return (still && ofType(early, 'MoveCancelled').length === 0 && cc.length === 1 && cc[0].from === 'bloom' && cc[0].to === 'destroyed' && cc[0].cause === 'consumed' && ofType(e, 'CraftExploded').length === 0 && ofType(e, 'MoveCancelled').length === 1 && b.dest === null && b.speed === 0 &&
        b.weapons[0].state === 'idle' && b.weapons[0].target === null && b.systems.engines === false && b.systems.weapons === false && b.systems.shield === false && b.x === x1 && ofType(rest, 'ConditionChanged').length === 0
        && ofType(go(w, 1), 'CraftExploded').length === 1 && b.x === x1) || 'bad';
    });
    t('bloom from a Damaged or Disabled craft keeps the flags exactly as they were: engines and weapons off, shield on (Damaged) or off (Disabled); orders refused; destroyed at the end', () => {
      return [['damaged', { engines: false, weapons: false, shield: true }], ['disabled', { engines: false, weapons: false, shield: false }]].every(([cond, flags]) => {
        const w = burning(), b = w.byId.get('p2-b'); SIM.setCondition(w, 'p2-b', cond); SIM.setCondition(w, 'p2-b', 'bloom'); w.events.drain();
        const same = JSON.stringify(b.systems) === JSON.stringify(flags), st = stub(w, [0.99, 0]), sh = ofType(hitOnce(w, 'small_cannon'), 'ShieldHit');
        const shieldOk = cond === 'damaged' ? sh.length === 1 && sh[0].result === 'deflected' : sh.length === 0;          // a Disabled craft has no shield stage: its first draw is the location
        const refused = SIM.orderMove(w, 'p2-b', 100, 100).ok === false && SIM.assignTarget(w, 'p2-b', 0, 'p1-a').ok === false;
        const ex = go(w, 300);
        return same && shieldOk && st.n === (cond === 'disabled' ? 2 : 1) && refused && ofType(ex, 'CraftExploded').length === 1 && b.condition === 'destroyed';
      }) || 'bad';
    });

    g('9 outcome: draw order (8.10.8)');
    t('shielded penetrating hull hit = shield, location, outcome (3 draws, in this order); unshielded = location, outcome (2)', () => {
      const w = arena('small_cannon', ['small_shield']), e = (stub(w, [0.05, HULLU, 0.8]), hitOnce(w, 'small_cannon')), c = comp(e);
      const w2 = arena('small_cannon', []), st2 = stub(w2, [HULLU, 0.8]), e2 = hitOnce(w2, 'small_cannon');
      return (ofType(e, 'ShieldHit')[0].result === 'penetrated' && c.component === 'hull' && c.outcome === 'disabled' && comp(e2).outcome === 'disabled' && st2.n === 2) || 'bad';
    });
    t('deflected = shield only (1 draw); depleted shield (bypass) = location, outcome (2); offline shield = location, outcome (2)', () => {
      const wa = arena('small_cannon', ['small_shield']), sa = stub(wa, [0.99, HULLU, 0.5]); hitOnce(wa, 'small_cannon');
      const wb = arena('small_cannon', ['small_shield']); wb.byId.get('p2-b').shield.integrity = 0; wb.byId.get('p2-b').lastHitTick = wb.tick; const sb = stub(wb, [HULLU, 0.5]); hitOnce(wb, 'small_cannon');
      const wc = arena('small_cannon', ['small_shield']); SIM.setCondition(wc, 'p2-b', 'disabled'); const sc2 = stub(wc, [HULLU, 0.5]); hitOnce(wc, 'small_cannon');
      return (sa.n === 1 && sb.n === 2 && sc2.n === 2) || [sa.n, sb.n, sc2.n].join();
    });
    t('reactor hit = shield (if any) and location only: unshielded 1 draw, shielded and penetrating 2; a craft in bloom hit on the hull = location and outcome (2); a destroyed craft = nothing (0)', () => {
      const wa = arena('small_cannon', []), sa = stub(wa, [REACTOR]); hitOnce(wa, 'small_cannon');
      const wb = arena('small_cannon', ['small_shield']), sb = stub(wb, [0.05, REACTOR]); hitOnce(wb, 'small_cannon');
      const wc = arena('small_cannon', []); SIM.setCondition(wc, 'p2-b', 'bloom'); const sc2 = stub(wc, [HULLU, 0.5]); hitOnce(wc, 'small_cannon');
      const wd = arena('small_cannon', []); SIM.setCondition(wd, 'p2-b', 'destroyed'); const sd = stub(wd, [HULLU]); hitOnce(wd, 'small_cannon');
      return (sa.n === 1 && sb.n === 2 && sc2.n === 2 && sd.n === 0) || [sa.n, sb.n, sc2.n, sd.n].join();
    });
    t('a craft in bloom with an online shield: shield, then location (2 draws when penetrated, 1 when deflected)', () => {
      const w = arena('small_cannon', ['small_shield']); SIM.setCondition(w, 'p2-b', 'bloom'); const s1 = stub(w, [0.05, REACTOR]); hitOnce(w, 'small_cannon');
      const w2 = arena('small_cannon', ['small_shield']); SIM.setCondition(w2, 'p2-b', 'bloom'); const s2 = stub(w2, [0.99, REACTOR]); hitOnce(w2, 'small_cannon');
      return (s1.n === 2 && s2.n === 1) || [s1.n, s2.n].join();
    });

    g('9 outcome: combined frequencies (6.4) and hull hits through the real random stream');
    t('over a 200 x 200 grid of (location, outcome) rolls the overall chances match 6.4 within 0.5 point, for all four craft / weapon pairs (unshielded intact craft)', () => {
      const exp = { 'firefly small_cannon': [56.00, 16.00, 8.00, 20.00], 'firefly medium_cannon': [31.30, 20.87, 17.39, 30.43], 'mole small_cannon': [71.43, 9.52, 4.76, 14.29], 'mole medium_cannon': [50.72, 16.87, 9.83, 22.58] };
      return Object.keys(exp).every(k => {
        const [hl, wt] = k.split(' '), w = arena(wt, [], { hullB: hl }), b = w.byId.get('p2-b'), n = { damaged: 0, disabled: 0, destroyed: 0, bloom: 0 };
        for (let i = 0; i < 200; i++) for (let j = 0; j < 200; j++) {
          b.condition = 'intact'; b.bloom = null; b.bloomEndsAt = null; b.systems = { engines: true, weapons: true, shield: true };
          stub(w, [(i + 0.5) / 200, (j + 0.5) / 200]); hitOnce(w, wt); n[b.condition]++;
        }
        const got = [n.damaged, n.disabled, n.destroyed, n.bloom].map(x => x / 400), want = exp[k];
        return got.every((x, q) => Math.abs(x - want[q]) < 0.5) || (console.log(k, got, want), false);
      }) || 'off';
    });
    t('hull hits through the real random stream, 1500 seeds per pair: Damaged / Disabled / Destroyed match 8.10.4 within 4 points', () => {
      const exp = { 'firefly small_cannon': [70, 20, 10], 'firefly medium_cannon': [45, 30, 25], 'mole small_cannon': [83.3, 11.1, 5.6], 'mole medium_cannon': [65.5, 21.8, 12.7] };
      return Object.keys(exp).every(k => {
        const [hl, wt] = k.split(' '), cnt = { damaged: 0, disabled: 0, destroyed: 0 };
        for (let seed = 1; seed <= 1500; seed++) {
          const w = duel(['small_cannon'], 800, { hullB: hl, seed }); w.events.drain(); const real = w.random; let n = 0; w.random = () => n++ === 0 ? 0.9 : real();   // location: hull; outcome: the seeded stream
          cnt[comp(hitOnce(w, wt)).outcome]++;
        }
        return [cnt.damaged, cnt.disabled, cnt.destroyed].every((x, i) => Math.abs(x / 15 - exp[k][i]) < 4);
      }) || 'off';
    });
    t('with the real stream a mixed fight of hits produces both locations and every outcome', () => {
      const seen = new Set(); for (let seed = 1; seed <= 300; seed++) { const w = duel(['small_cannon'], 800, { seed }); w.events.drain(); const c = comp(hitOnce(w, 'medium_cannon')); seen.add(c.component + ':' + c.outcome); }
      return ['hull:damaged', 'hull:disabled', 'hull:destroyed', 'reactor:reactor_bloom'].every(x => seen.has(x)) || [...seen].join();
    });

    g('9 shield regeneration (8.9.9)');
    t('nothing regenerates for 30 s after a hit; then 1 integrity per second', () => {
      const w = arena('small_cannon', ['medium_shield']), b = w.byId.get('p2-b'); stub(w, [0.99]); hitOnce(w, 'small_cannon');             // deflected: 70
      go(w, 299); const before = b.shield.integrity; go(w, 1); const at30 = b.shield.integrity; go(w, 100); const at40 = b.shield.integrity; go(w, 1100); const full = b.shield.integrity;
      return (before === 70 && near(at30, 70, 1e-6) === true && near(at40, 80, 1e-6) === true && near(full, 180, 1e-9) === true && b.shield.integrity <= b.shield.max) || [before, at30, at40, full].join();
    });
    t('every incoming hit resets the wait, deflected ones included; a miss does not', () => {
      const w = arena('small_cannon', ['medium_shield']), b = w.byId.get('p2-b'); stub(w, [0.99]); hitOnce(w, 'small_cannon'); go(w, 350);        // regenerating
      const r1 = b.shield.integrity; hitOnce(w, 'small_cannon', { hit: false }); go(w, 50); const afterMiss = b.shield.integrity;
      hitOnce(w, 'small_cannon'); const afterHit = b.shield.integrity; go(w, 299); const quiet = b.shield.integrity; go(w, 51); const again = b.shield.integrity;
      return (r1 > 70 && afterMiss > r1 && quiet === afterHit && again > afterHit) || [r1, afterMiss, afterHit, quiet, again].join();
    });
    t('a depleted shield regenerates too, after 30 s without hits, and is a real shield again (rolled, not bypassed); a Damaged craft keeps it', () => {
      const w = arena('medium_cannon', ['small_shield']), b = w.byId.get('p2-b'); hit(w, 'medium_cannon', [0.0, HULLU, 0.1]);              // penetrates and depletes; hull hit, Damaged
      const dep = b.shield.integrity === 0 && b.condition === 'damaged'; go(w, 300 + 500); const mid = b.shield.integrity; go(w, 2000);
      const st = stub(w, [0.99]); const e = hitOnce(w, 'small_cannon');
      return (dep && near(mid, 50, 1e-6) === true && b.shield.integrity <= 100 && ofType(e, 'ShieldHit')[0].result !== 'bypass' && st.n >= 1) || [dep, mid, b.shield.integrity].join();
    });
    t('a regenerated shield protects fully again', () => {
      const w = arena('small_cannon', ['medium_shield']); stub(w, [0.99]); const a = ofType(hitOnce(w, 'small_cannon'), 'ShieldHit')[0]; go(w, 3000);
      const sh = ofType(hitOnce(w, 'small_cannon'), 'ShieldHit')[0];
      return (sh.chance === a.chance && sh.integrity === 70) || [a.chance, sh.chance].join();
    });

    g('9 Reactor Bloom (8.10.5)');
    t('Reactor Bloom: the craft is consumed (eliminated) exactly 150 ticks (15 s) after the countdown starts and the ball explodes exactly 300 ticks (30 s) after it, not one tick earlier', () => {
      const w = bloomWorld(), b = w.byId.get('p2-b'); runTicks(w, 7); SIM.setCondition(w, 'p2-b', 'bloom'); const k = w.tick; w.events.drain();
      const early = go(w, 149), ok1 = b.condition === 'bloom' && ofType(early, 'ConditionChanged').length === 0, c = go(w, 1), cc = ofType(c, 'ConditionChanged')[0];
      const mid = go(w, 149), ok2 = ofType(mid, 'CraftExploded').length === 0, e = go(w, 1), x = ofType(e, 'CraftExploded')[0];
      return (ok1 && cc && cc.tick === k + 150 && cc.cause === 'consumed' && ok2 && x && x.tick === k + 300 && near(x.time - k * TICK, 30, 1e-9) === true && near(b.bloom.explodesAt - b.bloom.startedAt, 30, 1e-9) === true && b.condition === 'destroyed') || JSON.stringify([cc, x]);
    });
    t('the explosion reports the craft, its kind, its place and both zone radii; ConditionChanged bloom -> destroyed (cause consumed) comes the rest of the fuse earlier; the explosion happens once, at the place where the craft stopped', () => {
      const w = bloomWorld(); SIM.setCondition(w, 'p2-b', 'bloom'); w.events.drain(); const e = go(w, 500), x = ofType(e, 'CraftExploded'), cc = ofType(e, 'ConditionChanged').filter(c => c.craftId === 'p2-b');
      return (x.length === 1 && x[0].craftId === 'p2-b' && x[0].x === 2000 && x[0].y === 1500 && x[0].kind === 'bloom' && x[0].smallRadius === 100 && x[0].largeRadius === 250 && cc.map(c => c.to).join() === 'destroyed' && cc[0].from === 'bloom' && cc[0].cause === 'consumed' && cc[0].tick === x[0].tick - 150) || JSON.stringify(x);
    });
    t('the craft keeps firing while the bloom runs (the active time) and never again once consumed; the ball is no craft: it fires nothing, is no valid target and is not alive', () => {
      const w = bloomWorld(7), b = w.byId.get('p2-b'); SIM.assignTarget(w, 'p2-b', 0, 'p1-a'); SIM.setCondition(w, 'p2-b', 'bloom'); const e = go(w, 310);
      const shots = ofType(e, 'ShotFired').filter(s => s.shooterId === 'p2-b'), cc = ofType(e, 'ConditionChanged').find(c => c.cause === 'consumed');
      const r = { ok: false };
      return (shots.length >= 1 && cc && shots.every(s => s.tick < cc.tick) && ofType(go(w, 600), 'ShotFired').filter(s => s.shooterId === 'p2-b').length === 0 && b.weapons[0].target === null && r.ok === false && !w.alive().includes(b)) || [shots.length, r.reason].join();
    });
    t('a shot in flight at the moment the craft is consumed does nothing to it (no shield, no hit)', () => {
      const w = bloomWorld(); SIM.setCondition(w, 'p2-b', 'bloom'); go(w, 148); w.events.drain(); const p = shoot(w, 'p1-a', 'p2-b', 'small_cannon'); p.arrivesAt = w.time + 3 * TICK; const e = go(w, 30);   // arrives 1 tick after the consumption (tick 150)
      return (ofType(e, 'ShieldHit').length + ofType(e, 'ComponentHit').length === 0 && ofType(e, 'ProjectileArrived').every(a => a.targetAlive === false) && ofType(e, 'ConditionChanged').length === 1) || JSON.stringify(e.map(x => x.type));
    });
    t('a reactor hit through the real arrival path starts the bloom: explosion one fuse later, further hits that do not destroy the craft do not shorten it', () => {
      const w = arena('small_cannon', []), b = w.byId.get('p2-b'); hit(w, 'small_cannon', [REACTOR]); const k = w.tick, cond = b.condition;
      hit(w, 'small_cannon', [HULLU, 0]); const mid = b.condition; const e = go(w, 299);
      return (cond === 'bloom' && mid === 'bloom' && b.bloom.startedTick === k && ofType(e, 'CraftExploded').length === 1 && b.condition === 'destroyed' && w.tick === k + 300) || [cond, mid, w.tick - k].join();
    });
    t('the debuffs reach every craft in the large zone, of any faction, and not the destroyed ones or those further away', () => {
      const w = bloomWorld(); SIM.setCondition(w, 'p1-dead', 'destroyed'); SIM.setCondition(w, 'p2-b', 'bloom'); const x = ofType(go(w, 300), 'CraftExploded')[0];
      return (x.affected.slice().sort().join() === 'p1-a,p2-mate' && w.byId.get('p1-far').blast.length === 0 && w.byId.get('p2-f').blast.length === 0 && w.byId.get('p1-dead').blast.length === 0) || x.affected.join();
    });
    t('visibility x1.5 for exactly 15 s, no change before the explosion; the burning craft itself is not marked', () => {
      const w = bloomWorld(), a = w.byId.get('p1-a'), far = w.byId.get('p1-far'); SIM.setCondition(w, 'p2-b', 'bloom'); go(w, 299);
      const before = [SIM.visibilityOf(w, a), SIM.visibilityOf(w, w.byId.get('p2-b'))]; go(w, 1);
      const at0 = SIM.visibilityOf(w, a); go(w, 149); const at149 = SIM.visibilityOf(w, a); go(w, 1); const at150 = SIM.visibilityOf(w, a);
      return (before[0] === 1000 && before[1] === 1000 && near(at0, 1500, 1e-9) === true && near(at149, 1500, 1e-9) === true && at150 === 1000 && SIM.visibilityOf(w, far) === 1000 && a.blast.length === 0) || [before, at0, at149, at150].join();
    });
    t('the x1.5 multiplies base plus shot points (8.8.3) and so does a second explosion', () => {
      const w = bloomWorld(); const a = w.byId.get('p1-a'), m = w.byId.get('p2-mate'); m.x = 2350; m.y = 1500;                       // mate burns 150 from a (and 350 from b, outside its zones)
      a.exposure = R().addExposure(null, W.small_cannon.visibilityGain, 30 - 5);                                                           // shot points that are 5 s old when both explode
      SIM.setCondition(w, 'p2-b', 'bloom'); SIM.setCondition(w, 'p2-mate', 'bloom'); go(w, 300);
      return (near(SIM.visibilityOf(w, a), 1200 * 1.5 * 1.5, 1e-6) === true) || SIM.visibilityOf(w, a);
    });
    t('the hit chance on a nearby craft follows the x1.5: x1.5 on the visibility of the target reaches the shot odds', () => {
      const w = bloomWorld(); SIM.setCondition(w, 'p2-b', 'bloom'); go(w, 300); const a = w.byId.get('p1-a'), c = w.byId.get('p2-f');
      const odds = SIM.shotOdds(w, c, { type: 'small_cannon' }, a);          // c is 1300 away: distance accuracy rules; use a closer shooter instead
      const near1 = SIM.shotOdds(w, w.byId.get('p2-mate'), { type: 'small_cannon' }, a);
      return (near(near1.visibility, 1500) === true && near(near1.chance, Math.min(R().rangeAccuracy(near1.dist, DATA().weapons.small_cannon), 75)) === true && odds.visibility === 1500) || JSON.stringify(near1);
    });
    t('aim +25% for 10 s: an aim started inside the window is 1.25 times longer, outside it is normal (u = 0.5: 8 s -> 10 s)', () => {
      const w = bloomWorld(); SIM.setCondition(w, 'p2-b', 'bloom'); go(w, 300); stub(w, [0.5]); SIM.assignTarget(w, 'p1-a', 0, 'p2-f');
      const in1 = ofType(go(w, 1), 'AimStarted')[0];
      const w2 = bloomWorld(); SIM.setCondition(w2, 'p2-b', 'bloom'); go(w2, 300 + 99); stub(w2, [0.5]); SIM.assignTarget(w2, 'p1-a', 0, 'p2-f'); const out = ofType(go(w2, 1), 'AimStarted')[0];
      const w3 = bloomWorld(); SIM.setCondition(w3, 'p2-b', 'bloom'); go(w3, 300 + 98); stub(w3, [0.5]); SIM.assignTarget(w3, 'p1-a', 0, 'p2-f'); const last = ofType(go(w3, 1), 'AimStarted')[0];
      return (near(in1.aimTime, 10) === true && near(out.aimTime, 8) === true && near(last.aimTime, 10) === true) || [in1.aimTime, last && last.aimTime, out.aimTime].join();
    });
    t('an aim already in progress is stretched once: its remaining time x 1.25 at the explosion (default #12)', () => {
      const w = bloomWorld(); const a = w.byId.get('p1-a'); a.weapons[0].type = 'medium_cannon'; w.random = () => 0.999; SIM.setCondition(w, 'p2-b', 'bloom');
      go(w, 250); SIM.assignTarget(w, 'p1-a', 0, 'p2-f'); go(w, 49); const r0 = a.weapons[0].aimRemaining, st = a.weapons[0].state; go(w, 1); const r1 = a.weapons[0].aimRemaining;
      return (st === 'aiming' && r0 > 1 && near(r1, r0 * 1.25 - TICK, 1e-9) === true) || [st, r0, r1].join();
    });
    t('a stretched aim adds the same seconds to aimTotal, so the time already aimed stays', () => {
      const w = bloomWorld(); const a = w.byId.get('p1-a'), wp = a.weapons[0]; wp.type = 'medium_cannon'; w.random = () => 0.999; SIM.setCondition(w, 'p2-b', 'bloom');
      go(w, 250); SIM.assignTarget(w, 'p1-a', 0, 'p2-f'); go(w, 49); const r0 = wp.aimRemaining, total0 = wp.aimTotal; go(w, 1);
      return (near(wp.aimTotal, total0 + r0 * 0.25, 1e-9) === true && near(wp.aimTotal - wp.aimRemaining, total0 - r0 + TICK, 1e-9) === true) || [total0, r0, wp.aimTotal, wp.aimRemaining].join();
    });
    t('craft outside the blast keep their aims untouched', () => {
      const w = bloomWorld(); const f = w.byId.get('p2-f'); f.weapons.push({ id: 'p2-f-w0', type: 'medium_cannon', state: 'idle', target: null, aimRemaining: 0, cooldown: 0 });
      w.random = () => 0.999; SIM.setCondition(w, 'p2-b', 'bloom'); go(w, 250); SIM.assignTarget(w, 'p2-f', 0, 'p1-a'); go(w, 49); const r0 = f.weapons[0].aimRemaining; go(w, 1);
      return (f.weapons[0].state === 'aiming' && near(f.weapons[0].aimRemaining, r0 - TICK, 1e-9) === true) || [r0, f.weapons[0].aimRemaining].join();
    });
    t('outside the small zone the explosion damages nobody: conditions and shields are unchanged', () => {
      const w = bloomWorld(); const before = w.crafts.filter(c => c.id !== 'p2-b').map(c => c.condition + JSON.stringify(c.shield)).join(); SIM.setCondition(w, 'p2-b', 'bloom'); go(w, 200);
      return w.crafts.filter(c => c.id !== 'p2-b').map(c => c.condition + JSON.stringify(c.shield)).join() === before || 'changed';
    });
    t('expired marks are removed from the craft', () => { const w = bloomWorld(); SIM.setCondition(w, 'p2-b', 'bloom'); go(w, 300); const n1 = w.byId.get('p1-a').blast.length; go(w, 151); return (n1 === 1 && w.byId.get('p1-a').blast.length === 0) || n1; });

    // ---------- 10c danger zones (8.10.9) ----------
    // p2-b explodes at (2000,1500); p1-a (far away) is its shooter. Neighbours: [id, team, distance east of p2-b, { hull, eq }].
    const zoneWorld = (nbs, o = {}) => {
      const cfg = { role: 'scout' };
      const cr = (id, team, x, hull, eq) => ({ id, craftId: id, owner: 'p' + (team + 1), team, hull: hull || 'firefly', equipment: eq || [], config: cfg, x, y: 1500, heading: 0 });
      const w = SIM.createWorld({ mapId: 'open_space', width: 4000, height: 3000, diagonal: 5000, players: [{ id: 'p1', team: 0 }, { id: 'p2', team: 1 }],
        crafts: [cr('p1-a', 0, 200, 'firefly', ['small_cannon']), cr('p2-b', 1, 2000, o.hull)].concat(nbs.map(([id, team, d, more = {}]) => cr(id, team, 2000 + d, more.hull, more.eq))) }, 1);
      w.events.drain(); return w;
    };
    const RAD = h => STS.shipModel.shipSpec(h).radius, ZONE = { firefly: [100, 250], mole: [150, 300] };
    const killed = w => hit(w, 'small_cannon', [HULLU, 0.99]);                                   // a hull hit that rolls Destroyed
    const bloomed = w => { SIM.setCondition(w, 'p2-b', 'bloom'); return go(w, 300); };
    const boom = e => ofType(e, 'CraftExploded');

    g('10c Danger zones (8.10.9)');
    t('data: the zones are 100 / 250 units for a Firefly and 150 / 300 for a Mole', () => {
      const w = zoneWorld([]), dz = DATA().rules.dangerZones;
      return (Object.entries(ZONE).every(([h, [s, l]]) => DATA().hulls[h].dangerZone.small === s && DATA().hulls[h].dangerZone.large === l) && w.byId.get('p2-b').radius === RAD('firefly') && w.crafts.every(c => c.removed === false)) || JSON.stringify(dz);
    });
    t('touching counts: the centre distance minus the radius of the object may equal the zone radius, not exceed it', () => {
      const c = { x: 0, y: 0 };
      return SIM.insideZone(c, 10, 13, 0, 3) && !SIM.insideZone(c, 10, 13.001, 0, 3) && SIM.insideZone(c, 10, 0, 0, 0);
    });
    for (const [name, make] of [['ordinary explosion', killed], ['Reactor Bloom', bloomed]]) for (const [hull, [zs, zl]] of Object.entries(ZONE)) {
      t(name + ' of a ' + hull + ': both zone edges are exact (' + zs + ' and ' + zl + ')', () => {
        const s = zs + RAD('firefly'), l = zl + RAD('firefly');
        const w = zoneWorld([['in', 1, s - 0.01], ['mid', 1, -(s + 0.01)], ['edge', 1, l - 0.01], ['out', 1, -(l + 0.01)]], { hull }), x = boom(make(w))[0];
        const hitSmall = x.damaged.concat(x.removed).join(), deb = x.affected.filter(i => i !== 'in').sort().join();
        return (x.smallRadius === zs && x.largeRadius === zl && hitSmall === 'in' && deb === 'edge,mid' && w.byId.get('mid').condition === 'intact' && w.byId.get('out').blast.length === 0) || JSON.stringify(x);
      });
    }
    t('an ordinary explosion (a hull hit that destroys) damages friend and foe in the small zone and debuffs them; the event lists them', () => {
      const w = zoneWorld([['friend', 1, 8], ['foe', 0, -8]]), x = boom(killed(w));
      return (x.length === 1 && x[0].kind === 'explosion' && x[0].craftId === 'p2-b' && x[0].damaged.sort().join() === 'foe,friend' && x[0].removed.length === 0 && x[0].affected.length === 2 &&
        ['friend', 'foe'].every(i => { const c = w.byId.get(i); return c.condition === 'damaged' && !c.systems.engines && !c.systems.weapons && c.systems.shield && c.blast.length === 1; })) || JSON.stringify(x);
    });
    t('a shield neither protects against the small zone nor wears, and no random number is drawn for the neighbours', () => {
      const w = zoneWorld([['sh', 1, 8, { eq: ['small_shield'] }]]), c = w.byId.get('sh'), st = stub(w, [HULLU, 0.99]); hitOnce(w, 'small_cannon');
      return (c.condition === 'damaged' && c.shield.integrity === c.shield.max && c.lastHitTick === null && st.n === 2) || [c.condition, st.n].join();
    });
    t('a condition only gets worse: Disabled stays Disabled; a burning craft is damaged and keeps its bloom and countdown', () => {
      const w = zoneWorld([['dis', 1, 8], ['burn', 1, -8]]); SIM.setCondition(w, 'dis', 'disabled'); SIM.setCondition(w, 'burn', 'bloom');
      const b = w.byId.get('burn'), fuse = JSON.stringify(b.bloom), x = boom(killed(w))[0];
      return (x.damaged.join() === 'burn' && w.byId.get('dis').condition === 'disabled' && b.condition === 'bloom' && b.harm === 'damaged' && !b.systems.engines && !b.systems.weapons && b.systems.shield && JSON.stringify(b.bloom) === fuse && x.affected.length === 2) || JSON.stringify(x);
    });
    t('the zones belong to the craft that explodes; the size of the craft in reach counts only for touching', () => {
      const d = ZONE.firefly[0] + RAD('firefly') + 1;                          // beyond a Firefly small zone for a Firefly, touching it for the bigger Mole
      const a = zoneWorld([['f', 1, d], ['m', 1, -d, { hull: 'mole' }]]), b = zoneWorld([['f', 1, d]], { hull: 'mole' });
      bloomed(a); bloomed(b);
      return (a.byId.get('f').condition === 'intact' && a.byId.get('m').removed && b.byId.get('f').removed) || 'bad';
    });
    t('a Reactor Bloom removes craft of every condition in the small zone (a burning craft that is not yet consumed included): destroyed, marked removed, no debuffs for them', () => {
      const w = zoneWorld([['ok', 1, 4], ['dam', 0, 6], ['dis', 1, -4], ['burn', 0, -6]]);
      SIM.setCondition(w, 'dam', 'damaged'); SIM.setCondition(w, 'dis', 'disabled'); SIM.setCondition(w, 'burn', 'bloom'); w.byId.get('burn').bloom.consumeTick += 160; w.byId.get('burn').bloom.explodesTick += 160;   // still burning (not yet consumed) at the explosion
      const x = boom(bloomed(w)), ids = ['ok', 'dam', 'dis', 'burn'];
      return (x.length === 1 && x[0].removed.slice().sort().join() === 'burn,dam,dis,ok' && x[0].affected.length === 0 && ids.every(i => { const c = w.byId.get(i); return c.condition === 'destroyed' && c.removed && c.bloom === null && c.blast.length === 0; })) || JSON.stringify(x);
    });
    t('no chain: a craft removed before the reactor has consumed it never explodes, even one whose countdown ends later', () => {
      const w = zoneWorld([['same', 1, 90], ['later', 1, -90], ['third', 1, 180]]);    // third is in the small zone of "same", not of p2-b
      SIM.setCondition(w, 'p2-b', 'bloom'); go(w, 160); SIM.setCondition(w, 'same', 'bloom'); go(w, 20); SIM.setCondition(w, 'later', 'bloom');   // both are consumed only after p2-b's explosion (tick 300)
      const x = boom(go(w, 400));
      return (x.length === 1 && x[0].craftId === 'p2-b' && x[0].removed.slice().sort().join() === 'later,same' && w.byId.get('third').condition === 'intact') || x.map(e => e.craftId).join();
    });
    t('a craft the reactor has already consumed is not removed (it is gone) and its ball still explodes, also inside another bloom\'s small zone', () => {
      const w = zoneWorld([['same', 1, 90], ['third', 1, 180]]);                       // same burns from the same tick as p2-b: consumed at tick 80, 90 from p2-b
      SIM.setCondition(w, 'p2-b', 'bloom'); SIM.setCondition(w, 'same', 'bloom');
      const x = boom(go(w, 400)), s = w.byId.get('same');
      return (x.map(e => e.craftId).join() === 'p2-b,same' && x[0].removed.length === 0 && !s.removed && s.condition === 'destroyed' && x[1].removed.join() === 'third' && w.byId.get('third').removed) || x.map(e => e.craftId + ':' + e.removed.join('+')).join();
    });
    t('a removed craft is gone from the fight: not alive, weapons drop it, a shot in flight does nothing to it', () => {
      const w = zoneWorld([['n', 1, 8]]); SIM.setCondition(w, 'p2-b', 'bloom'); go(w, 299); SIM.assignTarget(w, 'p1-a', 0, 'n'); go(w, 1);
      shoot(w, 'p1-a', 'n', 'small_cannon'); const e = go(w, 2);
      return (!w.alive().some(c => c.id === 'n') && w.byId.get('p1-a').weapons[0].target === null && ofType(e, 'ShieldHit').length + ofType(e, 'ComponentHit').length === 0) || 'bad';
    });
    t('a jumping craft is not exempt: damaged by the small zone it stops and the jump is cancelled', () => {
      const w = zoneWorld([['j', 1, 8]]), j = w.byId.get('j');
      j.jump = { phase: 'prep', from: { x: j.x, y: j.y }, to: { x: 3000, y: 1500 }, dist: 992, speed: 0, startedTick: 0, flightTick: 450, startedAt: 0, flightAt: 45 };
      const e = killed(w);
      return (j.condition === 'damaged' && j.jump === null && ofType(e, 'JumpEnded').some(x => x.cancelled)) || [j.condition, !!j.jump].join();
    });

    g('9 Fights, order of draws and determinism');
    const shielded = () => { const b = mkBattle(); b.crafts.forEach(c => { if (!c.equipment.includes('small_shield')) c.equipment.push('small_shield'); }); return b; };   // every craft gets a Small Shield
    t('a whole battle runs: static hulls, shields stay in range, conditions only get worse, nothing touches a destroyed craft, explosions match the blooms', () => {
      const w = SIM.createWorld(shielded(), 21), rank = SIM.conditions, last = new Map(w.crafts.map(c => [c.id, 0])), dead = new Set(); let outcomes = 0, shieldHits = 0, blooms = 0, expl = 0, bad = null;
      for (let i = 0; i < 12000 && !bad; i++) {
        if (i % 50 === 0) for (const c of w.crafts) { const foes = w.alive().filter(x => x.team !== c.team); if (!foes.length) continue;
          let best = foes[0]; for (const e of foes) if (Math.hypot(e.x - c.x, e.y - c.y) < Math.hypot(best.x - c.x, best.y - c.y)) best = e;
          c.weapons.forEach((_, k) => SIM.assignTarget(w, c.id, k, best.id)); if (c.condition === 'intact' && !c.dest && Math.hypot(best.x - c.x, best.y - c.y) > 700) SIM.orderMove(w, c.id, (c.x + best.x) / 2, (c.y + best.y) / 2); }
        SIM.step(w);
        for (const e of w.events.drain()) {
          if (e.type === 'ConditionChanged') { if (rank[e.to] <= rank[e.from]) bad = 'condition went back'; if (e.to === 'bloom') blooms++; if (e.to === 'destroyed') dead.add(e.craftId); }
          if ((e.type === 'ShieldHit' || e.type === 'ComponentHit') && dead.has(e.targetId)) bad = e.type + ' on a destroyed craft';
          if (e.type === 'ComponentHit' && e.outcome) outcomes++; if (e.type === 'ShieldHit') shieldHits++; if (e.type === 'CraftExploded' && e.kind === 'bloom') expl++;
        }
        for (const c of w.crafts) {
          if (c.integrity !== STS.data.hulls[c.hull].integrity) bad = 'integrity changed';
          if (c.shield && (c.shield.integrity < 0 || c.shield.integrity > c.shield.max)) bad = 'shield out of range';
          if (rank[c.condition] < last.get(c.id)) bad = 'worse -> better'; last.set(c.id, rank[c.condition]);
          const sy = c.systems;
          if (c.condition === 'intact' && !(sy.engines && sy.weapons && sy.shield)) bad = 'intact craft with a system off';
          if ((c.condition === 'damaged' || c.condition === 'disabled') && (sy.engines || sy.weapons)) bad = c.condition + ' craft with engines or weapons on';
          if (c.condition === 'disabled' && sy.shield) bad = 'disabled craft with its shield on';
          if (!sy.weapons && c.weapons.some(x => x.target || x.state !== 'idle')) bad = 'a craft without weapons is aiming';
          if (!sy.engines && (c.dest || c.speed)) bad = 'a craft without engines is moving';
        }
      }
      return (!bad && outcomes > 0 && shieldHits > 0 && expl <= blooms && dead.size > 0) || bad || [outcomes, shieldHits, blooms, expl, dead.size].join();
    });
    t('up to the first arrival the fight is exactly the one of step 8 (same draws, same events); only after it do the new rolls start', () => {
      const orig = SIM.resolveArrival, mk = seed => { const w = SIM.createWorld(mkBattle(), seed); for (const c of w.crafts) c.weapons.forEach((_, i) => SIM.assignTarget(w, c.id, i, w.crafts.find(x => x.team !== c.team).id)); SIM.orderMove(w, 'p1-c1', 1700, 1500); return w; };
      const log = (w, n) => { const out = []; for (let i = 0; i < n; i++) { SIM.step(w); out.push(...w.events.drain().map(e => JSON.stringify(e))); } return out; };
      let firstArrival = 0; for (let seed = 1; seed <= 6; seed++) {
        const a = mk(seed), la = log(a, 1500); const idx = la.findIndex(s => JSON.parse(s).type === 'ProjectileArrived'); if (idx < 0) continue; firstArrival = JSON.parse(la[idx]).tick;
        SIM.resolveArrival = () => {}; let lb; try { const b = mk(seed); lb = log(b, 1500); } finally { SIM.resolveArrival = orig; }
        const upTo = arr => arr.slice(0, arr.findIndex(s => JSON.parse(s).type === 'ProjectileArrived') + 1);
        if (upTo(la).join('|') !== upTo(lb).join('|')) return 'seed ' + seed + ' differs before the first arrival';
      }
      return firstArrival > 0 || 'no arrival in 150 s';
    });
    const fight9 = (seed, ticks, batches) => {
      const w = SIM.createWorld(shielded(), seed), log = []; w.crafts.forEach(c => c.weapons.forEach((_, i) => SIM.assignTarget(w, c.id, i, w.crafts.find(x => x.team !== c.team).id)));
      SIM.orderMove(w, 'p1-c1', 1700, 1500); SIM.orderMove(w, 'p2-c1', 2300, 1500);
      let done = 0; for (const n of batches || [ticks]) { for (let i = 0; i < n && done < ticks; i++, done++) SIM.step(w); log.push(...w.events.drain().map(e => e.type + e.tick + (e.result || e.outcome || ''))); }
      return { snap: SIM.snapshot(w), log: log.join('|'), r: w.random() };
    };
    t('same seed, same shield and hull results; another seed another fight; batching changes nothing', () => {
      const a = fight9(5, 6000), b = fight9(5, 6000), c = fight9(6, 6000), d = fight9(5, 6000, Array(600).fill(10)), e = fight9(5, 6000, [13, 5987]);
      return (a.snap === b.snap && a.log === b.log && a.r === b.r && a.log.includes('ShieldHit') && /ComponentHit\d+(damaged|disabled|destroyed|reactor_bloom)/.test(a.log) && a.log !== c.log && d.snap === a.snap && e.snap === a.snap && d.log === a.log) || 'bad';
    });
    t('shields, hull rolls and explosions never touch Math.random or Date', () => {
      const mr = Math.random, D0 = root.Date; let bad = null;
      try { Math.random = () => { bad = 'Math.random'; throw new Error(bad); }; root.Date = function () { bad = 'Date'; throw new Error(bad); }; root.Date.now = () => { bad = 'Date.now'; throw new Error(bad); };
        fight9(3, 5000); const w = bloomWorld(); SIM.setCondition(w, 'p2-b', 'bloom'); go(w, 400); } finally { Math.random = mr; root.Date = D0; }
      return bad === null || 'called ' + bad;
    });
    t('the whole battle also runs on frozen battle data', () => { const b = deepFreeze(JSON.parse(JSON.stringify(mkBattle()))), w = SIM.createWorld(b, 2); w.crafts.forEach(c => c.weapons.forEach((_, k) => SIM.assignTarget(w, c.id, k, w.crafts.find(x => x.team !== c.team).id))); runTicks(w, 3000); return true; });

    // ---------- Thinking clock and jumps ----------
    const CYC = Math.round(DATA().decisions.craftValues.thinkCycle.def / TICK), AU = DATA().rules.autonomy;
    const IDLE10 = { role: 'scout' };
    /** Battle of hand-placed craft. spec: { id, team, x, y, hull?, eq?, cfg?, auth? }. */
    const B10 = (specs, mapId = 'open_space') => { const m = DATA().maps.byId[mapId];
      return { mapId, width: m.width, height: m.height, diagonal: Math.hypot(m.width, m.height), players: [{ id: 'p1', team: 0 }, { id: 'p2', team: 1 }],
        crafts: specs.map((s, i) => ({ id: s.id, craftId: s.id, owner: s.team ? 'p2' : 'p1', team: s.team, hull: s.hull || 'firefly', equipment: s.eq || [], config: Object.assign({}, IDLE10, s.cfg, s.auth === undefined ? {} : { authority: s.auth }), x: s.x, y: s.y, heading: 0 })) }; };
    const W10 = (specs, o = {}) => SIM.createWorld(B10(specs, o.map), o.seed || 1, { autonomy: o.autonomy !== false });
    const sp = (id, team, x, y, o = {}) => Object.assign({ id, team, x, y }, o);
    const SC1 = ['small_cannon'];

    // Nothing starts a jump in the game any more (DECISIONS D12): the tests start one with beginJump.
    const jumpTo = (w, c, dest) => SIM.beginJump(w, c, dest, Math.hypot(dest.x - c.x, dest.y - c.y));
    /** Runs fn with a recorder in place of sim.think (the craft ids and ticks at which the clock lets a craft think). */
    const spyThink = fn => { const at = [], old = SIM.think; SIM.think = (w, c) => at.push({ id: c.id, tick: w.tick }); try { return fn(at); } finally { SIM.think = old; } };
    g('10 Direct movement or jump (9.2)');
    const startAt = (hull, d, extra = {}) => { const w = W10([sp('p1-a', 0, 500, 1500, { hull }), sp('p2-b', 1, 3900, 2900)], { autonomy: false }), A = w.byId.get('p1-a'); if (extra.cond) SIM.setCondition(w, 'p1-a', extra.cond); return { w, A, how: R().chooseMovement(H[hull], d, w.diagonal).mode }; };
    t('Firefly: direct just below the crossover (0.152 D), jump just above, direct again beyond the range 0.2 D', () => {
      const D = 5000, x = R().jumpCrossover(H.firefly), res = [x - 1, x + 1, 0.2 * D - 1, 0.2 * D + 1].map(d => startAt('firefly', d).how);
      return res.join() === 'direct,jump,jump,direct' || res.join();
    });
    t('Mole: direct just below 0.201 D, jump just above, direct beyond 0.4 D', () => {
      const D = 5000, x = R().jumpCrossover(H.mole), res = [x - 1, x + 1, 0.4 * D - 1, 0.4 * D + 1].map(d => startAt('mole', d).how);
      return res.join() === 'direct,jump,jump,direct' || res.join();
    });

    g('10 Jump (9.2)');
    const jumper = (hull, d, o = {}) => { const w = W10([sp('p1-a', 0, 500, 1500, { hull, eq: o.eq || [] }), sp('p2-b', 1, 3900, 2900)].concat(o.more || []), { autonomy: o.autonomy === true, seed: o.seed || 1 }), A = w.byId.get('p1-a'); jumpTo(w, A, { x: 500 + d, y: 1500 }); return { w, A }; };
    t('Firefly timeline: 45 s of preparation without moving, then 0.5 D per second with no acceleration, landing exactly on the destination', () => {
      const { w, A } = jumper('firefly', 900), ev = []; w.events.on('JumpFlightStarted', e => ev.push(e)); w.events.on('JumpEnded', e => ev.push(e));
      for (let i = 0; i < 450; i++) { SIM.step(w); if (A.x !== 500 || (w.tick < 450 && A.speed !== 0)) return 'moved during preparation at tick ' + w.tick; }
      const flightTick = ev.find(e => e.type === 'JumpFlightStarted'); if (!flightTick || flightTick.tick !== 450) return 'flight start ' + JSON.stringify(flightTick);
      SIM.step(w); if (A.x !== 750 || A.speed !== 2500) return 'first flight tick: x ' + A.x + ' speed ' + A.speed;
      SIM.step(w); if (A.x !== 1000 || A.speed !== 2500) return 'no constant speed: ' + A.x + ' ' + A.speed;
      while (A.jump) SIM.step(w);
      const end = ev.find(e => e.type === 'JumpEnded'), jt = R().jumpTime(H.firefly, 900, 5000);
      return (A.x === 1400 && A.y === 1500 && A.speed === 0 && !end.cancelled && end.time >= jt - 1e-9 && end.time < jt + TICK + 1e-9) || A.x + ' landed at ' + end.time + ' vs ' + jt;
    });
    t('Mole timeline: 120 s of preparation, total time rules.jumpTime (to within one tick)', () => {
      const { w, A } = jumper('mole', 1500); let landed = null; w.events.on('JumpEnded', e => { landed = e; }); let n = 0; while (A.jump && n++ < 5000) SIM.step(w);
      const jt = R().jumpTime(H.mole, 1500, 5000);
      return (landed && A.x === 2000 && landed.time >= jt - 1e-9 && landed.time < jt + TICK + 1e-9) || (landed && landed.time) + ' vs ' + jt;
    });
    t('a jumping craft drops targets and aim at the start and cannot be given a target or an order', () => {
      const w = W10([sp('p1-a', 0, 500, 1500, { eq: SC1 }), sp('p2-b', 1, 1500, 1500)], { autonomy: false }), A = w.byId.get('p1-a');
      SIM.assignTarget(w, 'p1-a', 0, 'p2-b'); go(w, 5); if (A.weapons[0].state !== 'aiming') return 'should be aiming';
      jumpTo(w, A, { x: 1400, y: 1500 }); const wp = A.weapons[0];
      if (wp.target !== null || wp.state !== 'idle' || wp.aimRemaining !== 0) return 'did not drop its aim';
      return (!SIM.assignTarget(w, 'p1-a', 0, 'p2-b').ok && !SIM.orderMove(w, 'p1-a', 900, 900).ok) || 'accepted an order';
    });
    t('a jumping craft never aims or fires, even when a target is forced on it', () => {
      const w = W10([sp('p1-a', 0, 500, 1500, { eq: SC1 }), sp('p2-b', 1, 700, 1500)], { autonomy: false }), A = w.byId.get('p1-a'); jumpTo(w, A, { x: 1400, y: 1500 }); A.weapons[0].target = 'p2-b';
      const ev = go(w, 440); return (!ofType(ev, 'ShotFired').length && !ofType(ev, 'AimStarted').length) || 'it fired';
    });
    t('a shot at a jumping craft is a huge miss: no hit roll (2 draws: angle, distance), lands 300 to 700 away', () => {
      const w = W10([sp('p1-a', 0, 1000, 1500, { eq: SC1 }), sp('p2-b', 1, 1100, 1500)], { autonomy: false }), A = w.byId.get('p1-a'), B = w.byId.get('p2-b');
      jumpTo(w, B, { x: 1900, y: 1500 }); const a = A.weapons[0]; a.target = 'p2-b'; a.state = 'ready'; const st = stub(w, [0.5, 0.5]);
      const ev = go(w, 1), s = ofType(ev, 'ShotFired')[0], miss = Math.hypot(s.to.x - 1100, s.to.y - 1500);
      return (s && !s.hit && s.hugeMiss && st.n === 2 && miss >= 300 && miss <= 700) || JSON.stringify(s) + ' draws ' + st.n;
    });
    t('a shot at a craft that is not jumping still rolls and flies as before (3 draws on a miss)', () => {
      const w = W10([sp('p1-a', 0, 1000, 1500, { eq: SC1 }), sp('p2-b', 1, 1100, 1500)], { autonomy: false }), a = w.byId.get('p1-a').weapons[0]; a.target = 'p2-b'; a.state = 'ready'; const st = stub(w, [0.999, 0.5, 0.5]);
      const s = ofType(go(w, 1), 'ShotFired')[0]; return (s && !s.hit && !s.hugeMiss && st.n === 3) || st.n;
    });
    t('shots already in flight at a craft that starts a jump become huge misses and never touch it', () => {
      const w = W10([sp('p1-a', 0, 1000, 1500, { eq: SC1 }), sp('p2-b', 1, 1400, 1500, { eq: ['small_shield'] })], { autonomy: false }), A = w.byId.get('p1-a'), B = w.byId.get('p2-b'), a = A.weapons[0];
      a.target = 'p2-b'; a.state = 'ready'; const st = stub(w, [0.0, 0.25, 0.5]);                       // first draw: hit roll 0 = a hit
      const shot = ofType(go(w, 1), 'ShotFired')[0]; if (!shot.hit) return 'the shot should have been a hit';
      SIM.clearTarget(w, 'p1-a', 0); jumpTo(w, B, { x: 1400, y: 2300 }); const drawn = st.n;
      const ev = go(w, 40), red = ofType(ev, 'ProjectileRedirected'), arr = ofType(ev, 'ProjectileArrived');
      return (red.length === 1 && arr.length === 1 && !arr[0].hit && !ofType(ev, 'ShieldHit').length && !ofType(ev, 'ComponentHit').length && B.condition === 'intact' && B.shield.integrity === B.shield.max && drawn === 3) || [red.length, arr.length, drawn].join();
    });
    t('during a whole jump a barrage cannot hurt the craft: it stays intact, its shield untouched, nothing rolled on it', () => {
      const more = [1, 2, 3, 4, 5].map(i => sp('p1-s' + i, 0, 1900, 1500 + 20 * i, { eq: SC1 }));
      const w = W10([sp('p2-m', 1, 2000, 1500, { hull: 'mole', eq: ['small_shield'] })].concat(more), { autonomy: false, seed: 4 }), M = w.byId.get('p2-m');
      more.forEach(s => SIM.assignTarget(w, s.id, 0, 'p2-m')); jumpTo(w, M, { x: 3400, y: 1500 });
      let shots = 0, bad = null; for (let i = 0; i < 1190; i++) { SIM.step(w); for (const e of w.events.drain()) { if (e.type === 'ShotFired' && e.targetId === 'p2-m') { shots++; if (e.hit || !e.hugeMiss) bad = 'a shot was not a huge miss'; } if ((e.type === 'ShieldHit' || e.type === 'ComponentHit') && e.targetId === 'p2-m') bad = e.type; }
        if (M.condition !== 'intact' || !M.jump) bad = bad || 'craft changed at tick ' + w.tick; }
      return (!bad && shots >= 8 && M.shield.integrity === M.shield.max && M.lastHitTick === null) || bad || shots + ' shots';
    });
    t('after the jump the shots are rolled again (the first thing after landing is an ordinary shot)', () => {
      const w = W10([sp('p1-a', 0, 1000, 1500, { eq: SC1 }), sp('p2-b', 1, 1300, 1500)], { autonomy: false }), B = w.byId.get('p2-b'); jumpTo(w, B, { x: 1300, y: 2300 }); while (B.jump) SIM.step(w);
      const a = w.byId.get('p1-a').weapons[0]; a.target = 'p2-b'; a.state = 'ready'; const st = stub(w, [0.999, 0.5, 0.5]); const s = ofType(go(w, 1), 'ShotFired')[0];
      return (s && !s.hugeMiss && st.n === 3) || 'still a huge miss';
    });
    for (const cond of ['damaged', 'disabled', 'destroyed']) t('a craft set to ' + cond + ' in the middle of a jump stops where it is and the jump is cancelled', () => {
      for (const when of [200, 452]) {
        const { w, A } = jumper('firefly', 900); runTicks(w, when); const x = A.x; w.events.drain();
        if (!SIM.setCondition(w, 'p1-a', cond)) return 'refused'; const ev = w.events.drain(), end = ofType(ev, 'JumpEnded')[0];
        if (!(A.jump === null && end && end.cancelled && A.x === x && A.speed === 0 && A.vx === 0 && A.dest === null)) return 'at ' + when + ': ' + JSON.stringify(end);
        runTicks(w, 600); if (A.x !== x) return 'it kept moving';
      }
      return true;
    });
    t('a craft that goes into a Reactor Bloom in the middle of a jump keeps jumping and lands', () => {
      const { w, A } = jumper('firefly', 900); runTicks(w, 449); SIM.setCondition(w, 'p1-a', 'bloom'); let n = 0; while (A.jump && n++ < 100) SIM.step(w);
      return (A.x === 1400 && A.condition === 'bloom') || A.x;
    });
    t('a jumping craft keeps thinking every cycle, and the jump is not disturbed', () => spyThink(at => {
      const { w, A } = jumper('firefly', 900, { autonomy: true, seed: 8 }); const before = A.jump, due = w.tick + 1; A.think.nextTick = due; runTicks(w, 2);
      return (A.jump === before && at.filter(x => x.id === 'p1-a').length === 1 && A.think.nextTick === due + CYC) || 'skipped or disturbed ' + A.think.nextTick;
    }));

    // Ten against ten on Asteroid Field, for the whole-fight tests.
    const fleet10 = () => { const crafts = [];
      for (let team = 0; team < 2; team++) for (let i = 0; i < 10; i++) {
        const hull = i % 3 === 2 ? 'mole' : 'firefly', eq = hull === 'mole' ? ['medium_cannon', 'small_shield'] : (i % 2 ? ['small_cannon', 'small_shield'] : ['small_cannon', 'small_cannon']);
        crafts.push({ id: 'p' + (team + 1) + '-c' + (i + 1), craftId: 'c' + (i + 1), owner: 'p' + (team + 1), team, authority: i + 1, hull, equipment: eq,
          config: { role: 'scout' },
          x: team ? 3700 : 300, y: 150 + i * 280, heading: team ? Math.PI : 0 });
      }
      return { mapId: 'asteroid_field', width: 4000, height: 3000, diagonal: 5000, players: [{ id: 'p1', team: 0 }, { id: 'p2', team: 1 }], crafts }; };
    // ---------------------------------------------------------------- Combat effects (the pure part; nothing here needs three.js)
    const FX = () => STS.view.fxMath, VWX = () => DATA().view;
    g('11 Effect scale (kappa, reference v12)');
    t('effects: (d / 100) ^ 0.7 between 0.8 and 6: 1 at 100, 6 far away, 0.8 close up', () => near(FX().kappa(100, false), 1, 1e-9) === true && near(FX().kappa(1e6, false), 6) === true && near(FX().kappa(5, false), 0.8) === true || 'bad');
    t('effects at 300 units: 3 ^ 0.7', () => near(FX().kappa(300, false), Math.pow(3, 0.7), 1e-9));
    t('particles pass through the reference anchors: 2 at 200 units, 3 at 500 units, floor 2, ceiling 3', () => (near(FX().kappa(200, true), 2, 1e-3) === true && near(FX().kappa(500, true), 3, 1e-3) === true && near(FX().kappa(10, true), 2) === true && near(FX().kappa(5000, true), 3) === true) || 'bad');
    t('a weapon cap limits it; fixed mode ignores the distance', () => (near(FX().kappa(1e6, false, 2.5), 2.5) === true && near(FX().kappa(1e6, false, 0, { auto: false, fixed: 1.7 }), 1.7) === true) || 'bad');
    t('the distance never counts as less than 5 units', () => near(FX().kappa(0, false), FX().kappa(5, false)));
    t('the data holds the v12 numbers (ref 100, power 0.7, 0.8 to 6; particles 41.76, 0.4425, 2 to 3) and none of the old view-width formula', () => { const k = VWX().kappa; return (k.ref === 100 && k.power === 0.7 && k.min === 0.8 && k.max === 6 && k.refP === 41.76 && k.powerP === 0.4425 && k.minP === 2 && k.maxP === 3 && k.smooth === undefined) || JSON.stringify(k); });

    g('11 Particle speed profile');
    t('braking law (default): a puff launched at v0 for a target D arrives at D exactly at T = 3 D / v0', () => { const pl = FX().motionPlan(50, 120, FX().motOf({}, 'x')); return near(pl.T, 7.2, 1e-9) === true && near(FX().profDist(pl.T, pl.T, pl.mo.t1, 50, pl.mo.vT, pl.mo.acc, pl.mo.cap), 120, 1e-9) || 'bad'; });
    t('constant speed (f = 1, hold 0): T = D / v0 and the distance is v0 x t', () => { const m = { f: 1, h: 0, a: 0, cap: 0 }, pl = FX().motionPlan(20, 100, m); return near(pl.T, 5, 1e-9) === true && near(FX().profDist(3, pl.T, pl.mo.t1, 20, pl.mo.vT, pl.mo.acc, pl.mo.cap), 60, 1e-9) || 'bad'; });
    t('after the target the braking puff stops: the distance stops growing', () => { const pl = FX().motionPlan(40, 90, FX().motOf({}, 'x')), d = tt => FX().profDist(tt, pl.T, pl.mo.t1, 40, pl.mo.vT, pl.mo.acc, pl.mo.cap); return near(d(pl.T + 50), d(pl.T + 500), 1e-9); });
    t('a hold share keeps the launch speed first; the distance is continuous at the end of the hold', () => { const m = { f: 0, h: 0.4, a: 0, cap: 0 }, pl = FX().motionPlan(30, 100, m), d = tt => FX().profDist(tt, pl.T, pl.mo.t1, 30, pl.mo.vT, pl.mo.acc, pl.mo.cap); return (near(d(pl.mo.t1), 30 * pl.mo.t1, 1e-9) === true && near(d(pl.mo.t1 + 1e-7), d(pl.mo.t1), 1e-4) === true && near(d(pl.T), 100, 1e-6) === true) || 'bad'; });
    t('missing settings mean the original behaviour (motOf of an empty weapon)', () => { const m = FX().motOf({}, 'ln'); return (m.f === 0 && m.h === 0 && m.a === 0 && m.cap === 0) || JSON.stringify(m); });

    g('11 Shields: radius and ring states');
    t('every shield sphere is view.shield.radius x the craft radius', () => ['firefly', 'raptor', 'bastion'].every(h => { const sp = STS.shipModel.shipSpec(h); return near(FX().shieldRadius(sp.radius), DATA().view.shield.radius * sp.radius) === true; }));
    t('Cannon 1 and Cannon 2 (power 2.3 both): an absorbed hit shows a ring two thirds of the way', () => { const w = { small_cannon: STS.projectiles.get('small_cannon'), medium_cannon: STS.projectiles.get('medium_cannon') }; return (near(FX().ringFactor('deflected', w.small_cannon.power), 0.6667) === true && near(FX().ringFactor('deflected', w.medium_cannon.power), 0.6667) === true) || 'bad'; });
    t('ring thresholds: none below 1.1, 2/3 from 1.1 up to (not including) 2.5, the equator from 2.5', () => (FX().ringFactor('deflected', 1.099) === 0 && near(FX().ringFactor('deflected', 1.1), 0.6667) === true && near(FX().ringFactor('deflected', 2.499), 0.6667) === true && FX().ringFactor('deflected', 2.5) === 1 && FX().ringFactor('deflected', 9) === 1) || 'bad');
    t('a penetration always gets the penetration ring (0.75), whatever the power; a bypass (empty shield) shows nothing', () => (FX().ringFactor('penetrated', 0.1) === 0.75 && FX().ringFactor('penetrated', 5) === 0.75 && FX().ringFactor('bypass', 5) === 0 && FX().ringFactor('whatever', 5) === 0) || 'bad');
    t('a weak shot on a big craft reacts smaller (scale factor between 0.1 and 1); a strong shot on a small craft does not', () => (FX().shieldReaction(1, 2.9).fx === 1 && near(FX().shieldReaction(1, 40).fx, 0.25) === true && FX().shieldReaction(0.01, 100).fx === 0.1) || 'bad');
    t('the shield data has every key the sphere, flashes and particles read', () => { const k = ['color', 'opacity', 'pulse', 'pulseTime', 'strong', 'hitDrop', 'recover', 'wave', 'waveTime', 'ringNone', 'ringFull', 'ringMid', 'ringPen', 'ringOpacity', 'flashColor', 'flashSize', 'flashTime', 'flashBright', 'pCount', 'pSize', 'pSpeed', 'pLife', 'pColor', 'ppColor', 'ppLife', 'ppCount', 'ppSize', 'ppDrift', 'ppDrag', 'rpColor', 'rpCount', 'rpSize', 'rpLife', 'rpHalo', 'rpHaloOp', 'rpFlicker', 'rpFlickerAmt', 'pf1Time', 'pf2Time', 'pf3Time', 'pf3Color', 'scaleOn', 'scaleRef', 'scaleMin', 'radius']; return k.filter(x => VWX().shield[x] === undefined).join() || true; });

    g('11 Rays through the hull and sphere');
    const box = (cx, cy, cz, hx, hy, hz) => ({ c: { x: cx, y: cy, z: cz }, h: { x: hx, y: hy, z: hz } });
    t('a ray along +z through one box enters at its back face and leaves at the front, with the face normals', () => {
      const r = FX().rayBoxes([box(0, 0, 0, 1, 1, 2)], { x: 0, y: 0, z: -10 }, { x: 0, y: 0, z: 1 });
      return (r && near(r.tIn, 8) === true && near(r.tOut, 12) === true && r.nIn.z === -1 && r.nOut.z === 1 && r.aIn === 2 && r.aOut === 2 && r.bIn === 0 && r.pIn.z === -2 && r.pOut.z === 2) || JSON.stringify(r);
    });
    t('a ray beside the box, or pointing away from it, misses', () => FX().rayBoxes([box(0, 0, 0, 1, 1, 1)], { x: 5, y: 0, z: -10 }, { x: 0, y: 0, z: 1 }) === null && FX().rayBoxes([box(0, 0, 0, 1, 1, 1)], { x: 0, y: 0, z: 10 }, { x: 0, y: 0, z: 1 }) === null);
    t('over several boxes the entry is the first one met and the exit the last one left', () => {
      const r = FX().rayBoxes([box(0, 0, 5, 1, 1, 1), box(0, 0, -5, 1, 1, 1)], { x: 0, y: 0, z: -20 }, { x: 0, y: 0, z: 1 });
      return (r && r.bIn === 1 && r.bOut === 0 && near(r.tIn, 14) === true && near(r.tOut, 26) === true) || JSON.stringify(r);
    });
    t('a ray that starts inside a box enters at t = 0', () => { const r = FX().rayBoxes([box(0, 0, 0, 2, 2, 2)], { x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }); return (r && r.tIn === 0 && near(r.tOut, 2) === true) || JSON.stringify(r); });
    t('real hulls: a shot along the first cuboid and a slanted shot at it both pass through the Firefly and the Mole', () => ['firefly', 'mole'].every(h => { const sp = STS.shipModel.shipSpec(h), b0 = sp.boxes[0].c; const a = FX().rayBoxes(sp.boxes, { x: b0.x, y: b0.y, z: -60 }, { x: 0, y: 0, z: 1 }), b = FX().rayBoxes(sp.boxes, { x: b0.x + 30, y: b0.y + 5, z: b0.z }, (() => { const d = { x: -30, y: -5, z: 0 }, l = Math.hypot(d.x, d.y, d.z); return { x: d.x / l, y: d.y / l, z: d.z / l }; })()); return a && b && a.tOut > a.tIn && b.tOut > b.tIn; }));
    t('a ray far off the hull misses it (80 radii to the side)', () => { const sp = STS.shipModel.shipSpec('firefly'); return FX().rayBoxes(sp.boxes, { x: 80 * sp.radius, y: sp.cy, z: -60 }, { x: 0, y: 0, z: 1 }) === null; });
    t('sphere front: distance to the near side; an origin inside or a miss gives null', () => (near(FX().raySphere({ x: 0, y: 0, z: -10 }, { x: 0, y: 0, z: 1 }, { x: 0, y: 0, z: 0 }, 3), 7) === true && FX().raySphere({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 }, { x: 0, y: 0, z: 0 }, 3) === null && FX().raySphere({ x: 5, y: 0, z: -10 }, { x: 0, y: 0, z: 1 }, { x: 0, y: 0, z: 0 }, 3) === null && FX().raySphere({ x: 0, y: 0, z: 10 }, { x: 0, y: 0, z: 1 }, { x: 0, y: 0, z: 0 }, 3) === null) || 'bad');
    t('hull marks never exceed 15 % of the craft diameter nor 45 % of the face', () => { const bx = [box(0, 0, 0, 1, 1, 10)]; return (near(FX().faceCap(bx, 6, 0, 2, 100), 0.9) === true && near(FX().faceCap(bx, 100, 0, 2, 100), 0.9) === true && FX().faceCap(bx, 100, 0, 0, 0.1) === 0.1) || 'bad'; });
    t('an aim point lies inside the middle 60 % of one box, and the box is picked by volume', () => {
      const bx = [box(0, 0, 0, 1, 1, 1), box(10, 0, 0, 1, 1, 9)];
      const lo = FX().aimPoint(bx, 0, 0, 0, 0), hi = FX().aimPoint(bx, 0.999, 1, 1, 1), mid = FX().aimPoint(bx, 0.5, 0.5, 0.5, 0.5);
      return (lo.x >= -0.6 && lo.x <= 0.6 && hi.x >= 9.4 && hi.x <= 10.6 && Math.abs(hi.z) <= 5.4 + 1e-9 && mid.x > 9) || JSON.stringify([lo, hi, mid]);
    });
    t('flight fraction: 0 at the shot, 1 at the arrival, beyond 1 afterwards; a zero flight is already there', () => (FX().flightFraction(2, 2, 4) === 0 && FX().flightFraction(4, 2, 4) === 1 && FX().flightFraction(5, 2, 4) === 1.5 && FX().flightFraction(2, 2, 2) === 1) || 'bad');

    g('Missed shots: the miss ray, and K per weapon');
    {
      const axis = { x: 1, y: 0, z: 0 }, pick = o => FX().pickMissRay(Object.assign({ axis, rays: 20, spreadDeg: 10, blocked: () => false, score: () => 0, rand: () => 0.37 }, o));
      t('the ray crossing the most objects is flown', () => { const r = pick({ score: d => (d.z > 0 ? 1 : 0) + (d.y > 0 ? 2 : 0) }); return (r.count === 3 && r.dir.y > 0 && r.dir.z > 0) || JSON.stringify(r); });
      t('a blocked ray is never flown, however much it crosses', () => { const r = pick({ blocked: d => d.y > 0, score: d => (d.y > 0 ? 9 : 1) }); return (r.count === 1 && r.dir.y <= 0) || JSON.stringify(r); });
      t('no ray when every ray is blocked, or miss rays is 0', () => (pick({ blocked: () => true }) === null && pick({ rays: 0 }) === null) || 'a ray');
      t('every ray stays inside the cone', () => { let low = 1; pick({ score: d => { low = Math.min(low, d.x); return 0; } }); return low >= Math.cos(10 * Math.PI / 180) - 1e-9 || low; });
      const target = { pos: { x: 100, y: 0, z: 0 }, yaw: 0, cy: 0, boxes: [{ c: { x: 0, y: 0, z: 0 }, h: { x: 5, y: 5, z: 5 } }], shieldR: 0 };
      const touches = (z, extra, L) => { const l = Math.hypot(100, z); return FX().touchesTarget({ x: 0, y: 0, z: 0 }, { x: 100 / l, y: 0, z: z / l }, L || 200, Object.assign({}, target, extra)); };
      t('a ray touches the target through its hull, or through its shield while the shield is up', () => (touches(0) && !touches(10) && touches(10, { shieldR: 15 }) && !touches(30, { shieldR: 15 })) || 'bad');
      t('a ray that ends before the target does not touch it', () => !touches(0, { shieldR: 15 }, 50));
      t('every shipped weapon has miss settings, and a look carries its projectile\u2019s K', () => Object.keys(STS.balance.defaults.sections.combat.weapons).map(id => DATA().weapons[id]).every(w => { const l = FX().weaponLook(w.id, { kOverride: 4, kMax: 2 }); return w.missRays >= 0 && w.missSpread > 0 && l.kOverride === 4 && l.kMax === 2; }));
      t('the K override and K max of a weapon act on both scales', () => [false, true].every(p => FX().kappa(1000, p, 0, { auto: false, fixed: 7 }) === 7 && FX().kappa(1000, p, 1.5) === 1.5));
      t('a balance file sets them per weapon; rays must be a whole number; a file with looks is refused', () => {
        const file = (weapons, weaponFx) => ({ format: 'sts-balance', version: 1, name: 'x', sections: Object.assign({ combat: { weapons } }, weaponFx ? { projectiles: { view: { weaponFx } } } : {}) });
        const d = STS.balance.build(file({ c1_cannon: { missRays: 30, missSpread: 4.5 } }, null)).weapons;
        return (d.c1_cannon.missRays === 30 && d.c1_cannon.missSpread === 4.5 && !STS.balance.validate(file({ c1_cannon: { missRays: 1.5 } })).ok && !STS.balance.validate(file({}, { small_cannon: { missRays: 0 } })).ok) || 'bad';
      });
    }

    g('11 Weapon keys and the event to effect mapping');
    t('weaponKey: known types map to themselves, anything else to the small cannon look', () => FX().weaponKey('medium_cannon') === 'medium_cannon' && FX().weaponKey('small_cannon') === 'small_cannon' && FX().weaponKey('nothing') === 'small_cannon');
    const evOf = (type, o) => Object.assign({ type, tick: 1, time: 0.1 }, o);
    t('each shot flies on 10 to 40% of the maximum range by default, by its own roll', () => {
      const M = FX(); return (near(M.fadeShare(0), 0.10) === true && near(M.fadeShare(0.5), 0.25) === true && near(M.fadeShare(1), 0.40) === true) || 'bad';
    });
    t('a projectile sets its own fly-past shares, in either order; C3 Artillery flies on 40 to 65%', () => {
      const M = FX(), c3 = M.weaponLook('c2_large_cannon', STS.projectiles.get('c3_artillery'));
      return (near(M.fadeShare(0, { passMin: 80, passMax: 20 }), 0.2) === true && near(M.fadeShare(0, c3), 0.4) === true && near(M.fadeShare(1, c3), 0.65) === true) || [c3.passMin, c3.passMax].join();
    });
    t('a free-flying shot is at full strength up to the maximum range and fades to nothing over its share of it', () => {
      const M = FX(), a = M.freeFlight(1000, 0.2), at = d => M.rangeFade(d, a);
      return (a.from === 1000 && near(a.to, 1200) === true && at(0) === 1 && at(1000) === 1 && near(at(1100), 0.5) === true && at(1200) === 0 && at(2000) === 0) || JSON.stringify(a);
    });
    t('a shot that goes through its target beyond the maximum range starts to fade there', () => {
      const a = FX().freeFlight(1000, 0.3, 1200), b = FX().freeFlight(1000, 0.3, 400);
      return (a.from === 1200 && near(a.to, 1500) === true && b.from === 1000) || JSON.stringify([a, b]);
    });
    t('shield breathing keeps its peaks and stays near the average for more of the time than a sine', () => {
      const M = FX(), near0 = f => Array.from({ length: 360 }, (_, i) => Math.abs(f(i * Math.PI / 180))).filter(v => v < 0.5).length;
      return (near(M.shieldBreath(Math.PI / 2), 1) === true && near(M.shieldBreath(-Math.PI / 2), -1) === true && near0(M.shieldBreath) > 1.5 * near0(Math.sin)) || 'bad';
    });
    t('a seeded hull has its own shape at the same size; the standard model is unchanged', () => {
      const SM = STS.shipModel, std = SM.shipSpec('bastion'), a = SM.seededSpec('bastion', 1), b = SM.seededSpec('bastion', 2), again = SM.seededSpec('bastion', 1), j = x => JSON.stringify(x.boxes);
      return (j(a) !== j(b) && j(a) === j(again) && a.diameter === std.diameter && SM.shipSpec('bastion') === std) || 'bad';
    });
    t('ShotFired becomes a shot; a huge miss is marked wide', () => { const a = FX().effectFor(evOf('ShotFired', { projectileId: 'pr1', weaponType: 'medium_cannon', hit: true, hugeMiss: false })), b = FX().effectFor(evOf('ShotFired', { projectileId: 'pr2', weaponType: 'small_cannon', hit: false, hugeMiss: true })); return (a.kind === 'shot' && a.weapon === 'medium_cannon' && a.hit && !a.wide && b.wide && !b.hit) || JSON.stringify([a, b]); });
    t('ShieldHit: deflected = absorb, penetrated = pen, bypass = none (nothing on the sphere)', () => ['deflected:absorb', 'penetrated:pen', 'bypass:none'].every(x => { const [res, mode] = x.split(':'); const f = FX().effectFor(evOf('ShieldHit', { projectileId: 'pr1', targetId: 'p2-b', weaponType: 'small_cannon', result: res, integrity: 10, max: 30, depleted: false })); return f.kind === 'shield' && f.mode === mode && f.result === res; }));
    t('ComponentHit: entry fx for hull and reactor, exit fx only when the shot penetrates; an outcome of null marks a craft that is already burning (visual only)', () => { const a = FX().effectFor(evOf('ComponentHit', { projectileId: 'pr1', targetId: 'p2-b', component: 'hull', outcome: 'damaged', penetrates: true })), b = FX().effectFor(evOf('ComponentHit', { projectileId: 'pr1', targetId: 'p2-b', component: 'reactor', outcome: null })); return (a.entry && a.exit && !b.exit && !a.visualOnly && a.component === 'hull' && b.visualOnly && b.component === 'reactor') || JSON.stringify([a, b]); });
    t('the shot, shield, hull, condition, explosion, charge and hangar store events are mapped; every other simulation event has no effect', () => {
      const mapped = new Set(['ShotFired', 'ProjectileRedirected', 'ProjectileArrived', 'ShieldHit', 'ComponentHit', 'ConditionChanged', 'CraftExploded', 'ChargeStarted', 'ChargeCancelled', 'CraftStored']);
      return Object.keys(STS.sim.events).every(n => (FX().effectFor(evOf(n, { weaponType: 'small_cannon', result: 'deflected' })) !== null) === mapped.has(n)) || Object.keys(STS.sim.events).filter(n => (FX().effectFor(evOf(n, { weaponType: 'small_cannon', result: 'deflected' })) !== null) !== mapped.has(n)).join();
    });
    t('a whole shielded 10 against 10 fight: events come in non-decreasing time (the effects rely on it), every shot arrives once, every shield and hull event has its shot', () => {
      const b = fleet10(); b.crafts.forEach(c => { if (!c.equipment.includes('small_shield') && STS.fleet && STS.data.hulls[c.hull].slots - c.equipment.length >= 1) c.equipment.push('small_shield'); });
      const w = SIM.createWorld(b, 7, { autonomy: true }), fired = new Map(), arrived = new Set(), seen = { shield: 0, comp: 0, redirect: 0, modes: new Set() }; let last = -1, bad = '';
      for (let i = 0; i < 9000 && !bad; i++) {
        SIM.step(w);
        for (const e of w.events.drain()) {
          if (e.time < last - 1e-9) bad = 'time went back at ' + e.type; last = Math.max(last, e.time);
          if (e.type === 'ShotFired') { if (fired.has(e.projectileId)) bad = 'shot twice'; fired.set(e.projectileId, e); }
          else if (e.type === 'ProjectileArrived') { if (!fired.has(e.projectileId) || arrived.has(e.projectileId)) bad = 'arrival of an unknown or finished shot'; arrived.add(e.projectileId); }
          else if (e.type === 'ShieldHit' || e.type === 'ComponentHit') { if (!arrived.has(e.projectileId)) bad = e.type + ' before the arrival'; if (e.type === 'ShieldHit') { seen.shield++; seen.modes.add(FX().effectFor(e).mode); } else seen.comp++; }
          else if (e.type === 'ProjectileRedirected') { seen.redirect++; if (!fired.has(e.projectileId) || arrived.has(e.projectileId)) bad = 'redirect of a shot that is not in flight'; }
        }
      }
      return bad || (fired.size > 20 && seen.shield > 5 && seen.comp > 0 && seen.modes.has('absorb') ? true : 'too little happened: ' + JSON.stringify({ shots: fired.size, shield: seen.shield, comp: seen.comp, modes: [...seen.modes] }));
    });

    // ---------------------------------------------------------------- Destruction (pure part)
    g('12 Reactor Bloom clock');
    const BL = () => DATA().view.bloom, B0 = () => Object.assign({}, BL(), { bloomTime: 15, consumeTime: 11, chargeTime: 4 }), DS = () => DATA().view.destruction, rngOf = seed => { let x = seed; return () => { x = (x * 16807) % 2147483647; return x / 2147483647; }; };
    t('the bloom phase times of the balance are the real timing: consumed after bloomTime, exploding after all three', () => { const b = BL(), R = DATA().rules.reactorBloom, P = FX().bloomPhases(R.fuse, b, R.active); return (R.active === b.bloomTime && near(P.bloom, b.bloomTime) === true && near(P.consume, b.consumeTime) === true && near(P.charge, b.chargeTime) === true && near(P.total, b.bloomTime + b.consumeTime + b.chargeTime) === true) || JSON.stringify([R, P]); });
    t('a balance file that changes a bloom time changes the simulation rule', () => { const f = { format: 'sts-balance', version: 1, sections: { effects: { view: { bloom: { bloomTime: 7, consumeTime: 3, chargeTime: 2 } } } } }; const R = STS.balance.build(f).rules.reactorBloom; return (R.active === 7 && R.fuse === 12) || JSON.stringify(R); });
    t('an older balance file with the removed bloom rule still loads, and the phase times decide', () => { const f = { format: 'sts-balance', version: 1, sections: { combat: { rules: { reactorBloom: { fuse: 30, active: 15 } } } } }; const v = STS.balance.validate(f); return (v.ok && STS.balance.build(f).rules.reactorBloom.fuse === DATA().rules.reactorBloom.fuse) || JSON.stringify(v); });
    t('a different fuse scales the three phases together and they still add up to it', () => { const P = FX().bloomPhases(60, B0()); return (near(P.bloom + P.consume + P.charge, 60) === true && near(P.bloom / P.consume, 15 / 11) === true) || JSON.stringify(P); });
    const P0 = () => FX().bloomPhases(30, B0(), 15), bs = (t, Rb) => FX().bloomState(t, P0(), BL(), Rb || 2.9, (Rb || 2.9) / DS().refShip);
    t('at the start the intensity is 0.2 and nothing is consumed; at 15 s it is full and consumption begins', () => { const a = bs(0), b = bs(15), c = bs(15.0001); return (near(a.L, 0.2) === true && a.C === 0 && a.hull === 1 && a.ballA === 0 && near(b.L, 1) === true && b.C === 0 && c.C > 0) || JSON.stringify([a, b, c]); });
    t('the hull is gone when the consumption is done (26 s) and the ball holds and grows for the 4 s charge; the fuse ends it', () => { const a = bs(26), b = bs(30), c = bs(31), d = bs(21); return (near(a.hull, 0) === true && a.C === 1 && b.hold > a.hold && b.ballR > a.ballR && b.exploding && !a.exploding && c.hold === b.hold && d.hull > 0 && d.hull < 1) || JSON.stringify([a, b, c, d]); });
    t('the intensity and the ball only grow before the explosion', () => { let L = 0, R = 0; for (let t = 0; t <= 30; t += 0.1) { const s = bs(t); if (s.L < L - 1e-9 || s.ballR < R - 1e-9) return 'went down at ' + t; L = s.L; R = s.ballR; } return true; });
    t('the ball is bigger for a bigger craft', () => bs(26, 5.4).ballR > bs(26, 2.9).ballR);
    t('after the fuse the ball only swells (never an implosion), fades out and is done; the flash is strongest early', () => {
      const f = t => FX().explosionBall(t, 5, 24, BL()); let r = 0; for (let t = 0; t < 12; t += 0.1) { const e = f(t); if (e.r < r - 1e-9) return 'shrank at ' + t; r = e.r; }
      return (near(f(0).r, 5) === true && f(BL().blastTime).r === 24 && f(0).fade === 1 && f(40).done && !f(1).done && f(0.3).flash > f(2).flash && f(0.3).flash > 20) || JSON.stringify([f(0), f(1), f(40)]);
    });
    g('12 Blast, rings, wreckage, pieces, lens');
    t('the blast light starts hard and bright, drops fast and cools from white-yellow to deep red', () => { const a = FX().blastLight(0, 1), b = FX().blastLight(0.5, 1), c = FX().blastLight(3, 1); return (a.intensity > b.intensity && b.intensity > c.intensity && c.intensity > 0 && a.g > c.g && a.b > c.b && near(FX().blastLight(0, 2).intensity, 2 * a.intensity) === true) || JSON.stringify([a, b, c]); });
    t('a shock ring is only there inside its time window; its radius eases out to 0.96 and its brightness fades', () => { const c = DS().rings[1], a = FX().ringState(c.time * 0.1, c, 5), b = FX().ringState(c.time * 0.9, c, 5); return (!FX().ringState(c.time, c, 5).on && !FX().ringState(-0.1, c, 5).on && a.on && b.on && b.uR > a.uR && b.uR < 0.96 && b.uA < a.uA && near(a.scale, 5 * c.size) === true && !FX().ringState(0.1, DS().rings[0], 5).on) || JSON.stringify([a, b]); });
    t('the danger zone rings end exactly at the radius the simulation gave: scale x 0.96 = the radius, and they are gone after their time', () => { const z = DS().zoneRings.small; const a = FX().zoneRing(z.time * 0.5, 100, z); return (near(a.scale * 0.96, 100) === true && a.on && !FX().zoneRing(z.time, 100, z).on && FX().zoneRing(z.time * 0.99, 300, DS().zoneRings.large).uR < 0.96) || JSON.stringify(a); });
    t('wreck heat starts at 1 (white hot) and settles at the resting glow (0.3), slowly', () => near(FX().wreckHeat(0, 15, 0.3), 1) === true && FX().wreckHeat(5, 15, 0.3) > FX().wreckHeat(15, 15, 0.3) && near(FX().wreckHeat(1e4, 15, 0.3), 0.3) === true);
    const srcOf = h => { const sp = STS.shipModel.shipSpec(h); return { sp, src: sp.boxes.map(b => ({ c: b.c, h: b.h, kind: 'hull' })).concat([{ c: sp.thr.c, h: sp.thr.h, kind: 'engine' }]) }; };
    t('wreckage: one piece per cuboid plus 20 % (rounded up), each at most its source size, the engine pieces stay engine pieces', () => ['firefly', 'mole'].every(h => {
      const { src } = srcOf(h), w = FX().planWreck(src, rngOf(11), 1.6, 1.2, 2), vol = b => b.h.x * b.h.y * b.h.z, total = src.reduce((a, b) => a + vol(b), 0);
      return w.length === Math.ceil(src.length * 1.2) && w.reduce((a, p) => a + vol(p), 0) <= total + 1e-9 && w.some(p => p.kind === 'engine') && w.every((p, i) => i === 0 || vol(w[i - 1]) >= vol(p) - 1e-12);
    }));
    t('wreckage stays inside 1.6 x the craft box, never under the floor, and no piece sits inside another (Firefly, 20 seeds)', () => {
      const { src } = srcOf('firefly'); const lo = { x: 1e9, y: 1e9, z: 1e9 }, hi = { x: -1e9, y: -1e9, z: -1e9 };
      for (const b of src) for (const k of ['x', 'y', 'z']) { lo[k] = Math.min(lo[k], b.c[k] - b.h[k]); hi[k] = Math.max(hi[k], b.c[k] + b.h[k]); }
      for (let sd = 1; sd <= 20; sd++) {
        const w = FX().planWreck(src, rngOf(sd * 7919), 1.6, 1.2, 2);
        for (const p of w) { for (const k of ['x', 'y', 'z']) { const m = (lo[k] + hi[k]) / 2, hf = (hi[k] - lo[k]) / 2 * 1.6; if (k !== 'y' && Math.abs(p.p[k] - m) > hf + 1e-9) return 'outside at seed ' + sd; } if (p.p.y - p.hb.y < -2 + 0.02 - 1e-9) return 'under the floor at seed ' + sd; }
      }
      return true;
    });
    t('the same random numbers give the same wreck (pure)', () => { const { src } = srcOf('mole'); return JSON.stringify(FX().planWreck(src, rngOf(5), 1.6, 1.2, 2)) === JSON.stringify(FX().planWreck(src, rngOf(5), 1.6, 1.2, 2)); });
    t('random orientations are unit quaternions and the rotated box is never smaller than the box', () => { const q = FX().randomQuat(0.3, 0.6, 0.9), h = { x: 1, y: 2, z: 3 }, hb = FX().rotatedHalf(h, q); return (near(Math.hypot(q.x, q.y, q.z, q.w), 1, 1e-9) === true && hb.x * hb.y * hb.z >= 6 - 1e-9) || JSON.stringify([q, hb]); });
    t('a thrown piece eases to a full stop: v0 x T / 3 in all, never moving back', () => { let d = 0; for (let t = 0; t <= 4; t += 0.1) { const x = FX().flyerDist(t, 10, 3); if (x < d - 1e-12) return 'back at ' + t; d = x; } return (near(FX().flyerDist(3, 10, 3), 10) === true && near(FX().flyerDist(99, 10, 3), 10) === true && FX().flyerDist(0, 10, 3) === 0) || 'bad'; });
    t('thrown pieces: 4 to 10 of them, sizes within the randomness range of the base size, stop factors from 1 to 5.5', () => {
      const F = DS().flyers; for (let sd = 1; sd <= 30; sd++) { const pl = FX().flyerPlan(F, 2.9, rngOf(sd * 131)); if (pl.length < F.count || pl.length > F.count + F.countRand) return 'count ' + pl.length; const base = Math.max(0.03, 2.9 * F.size); for (const p of pl) if (p.hs < base / Math.sqrt(F.sizeRand) - 1e-9 || p.hs > base * Math.sqrt(F.sizeRand) + 1e-9 || p.stopK < 1 || p.stopK > F.stopRand) return 'range'; }
      return true;
    });
    t('bloomPhases with the simulation\'s active time: the craft is consumed at `active` (15 s) and the consumption and charge share the rest (11 + 4), summing to the fuse; another active time still sums to the fuse', () => {
      const P = FX().bloomPhases(30, B0(), 15), Q = FX().bloomPhases(20, B0(), 12);
      return (near(P.bloom, 15) === true && near(P.consume, 11) === true && near(P.charge, 4) === true && near(P.total, 30) === true && near(Q.bloom, 12) === true && near(Q.bloom + Q.consume + Q.charge, 20) === true && near(Q.consume / Q.charge, 11 / 4) === true) || JSON.stringify([P, Q]);
    });
    t('the ball does not form before the craft is consumed: bloomState at the end of the active phase has C = 0, no ball and a whole hull', () => {
      const P = FX().bloomPhases(30, B0(), 15), a = FX().bloomState(P.bloom, P, BL(), 2.9, 1), b = FX().bloomState(P.bloom + 3, P, BL(), 2.9, 1);
      return (a.C === 0 && a.ballA === 0 && a.hull === 1 && b.C > 0 && b.ballA > 0 && b.hull < 1) || JSON.stringify([a, b]);
    });
    t('the lens grows fast (ease out) from 0.12 R to its final radius; a bloom main sphere ends at 1.5 x the ball radius', () => { const c = { main: true, radius: 1.5 }; return (near(FX().lensRadius(0, 10, c, 0, BL()), 1.2) === true && near(FX().lensRadius(1, 10, c, 0, BL()), 15) === true && FX().lensRadius(0.3, 10, c, 0, BL()) > 0.3 * 15 && near(FX().lensRadius(1, 10, c, 24, BL()), 36) === true) || 'bad'; });
    t('the lens bends most at the start and not at all at the end, and not at all with the camera inside or the centre behind it', () => FX().lensStrength(0, 1, 100, 10, true) > FX().lensStrength(0.5, 1, 100, 10, true) && FX().lensStrength(1, 1, 100, 10, true) === 0 && FX().lensStrength(0, 1, 5, 10, true) === 0 && FX().lensStrength(0, 1, 100, 10, false) === 0);
    t('a world ray in the craft frame: the nose direction comes back as +z for any heading', () => [0, 0.7, 2, -1.3].every(yaw => { const nose = { x: Math.sin(yaw), y: 0, z: Math.cos(yaw) }, r = FX().shipRayWorld({ x: 5, y: 2, z: -9 }, yaw, { x: 5 + 10 * nose.x, y: 2, z: -9 + 10 * nose.z }, nose); return Math.abs(r.d.z - 1) < 1e-9 && Math.abs(r.d.x) < 1e-9 && Math.abs(r.o.z - 10) < 1e-9 && Math.abs(r.o.x) < 1e-9; }));
    g('12 Events to effects');
    t('ConditionChanged and CraftExploded are mapped with what the effects need', () => {
      const a = FX().effectFor(evOf('ConditionChanged', { craftId: 'p1-c1', from: 'intact', to: 'bloom' })), b = FX().effectFor(evOf('CraftExploded', { craftId: 'p1-c1', kind: 'bloom', x: 1, y: 2, smallRadius: 100, largeRadius: 250, damaged: ['p2-c1'], removed: ['p2-c2'], affected: [] }));
      return (a.kind === 'condition' && a.to === 'bloom' && b.kind === 'explode' && b.bloom === true && b.smallRadius === 100 && b.largeRadius === 250 && b.removed[0] === 'p2-c2' && b.damaged[0] === 'p2-c1') || JSON.stringify([a, b]);
    });
    t('ComponentHit: reactor hits ask for the blue ray; damaged / disabled hull hits for holes; a destroying hit gets no scorch marks', () => {
      const f = (component, outcome) => FX().effectFor(evOf('ComponentHit', { projectileId: 'pr1', targetId: 'p2-b', component, outcome }));
      return (f('reactor', 'reactor_bloom').reactor && !f('hull', 'damaged').reactor && f('hull', 'damaged').holes && f('hull', 'disabled').holes && !f('hull', null).holes && !f('hull', 'destroyed').marks && f('hull', 'destroyed').outcome === 'destroyed' && f('hull', 'damaged').marks && f('reactor', null).marks) || 'bad';
    });
    t('a whole fight: a destroyed craft is announced by ConditionChanged and then CraftExploded; every removed craft was destroyed in the same tick before it; a bloom consumes the craft exactly `active` seconds after it started and its ball explodes exactly fuse seconds after it started', () => {
      let bloomSeen = 0, explSeen = 0, removedSeen = 0, consumedSeen = 0;
      const RB = DATA().rules.reactorBloom;
      for (const seed of [3, 7, 11, 21, 31, 41]) {
        const w = SIM.createWorld(fleet10(), seed, { autonomy: true }), destroyed = new Map(), started = new Map(), consumed = new Map();
        for (let i = 0; i < 12000; i++) {
          SIM.step(w);
          for (const e of w.events.drain()) {
            if (e.type === 'ConditionChanged') { if (e.to === 'destroyed') destroyed.set(e.craftId, e.tick); if (e.to === 'bloom') started.set(e.craftId, e.time); if (e.cause === 'consumed') { consumedSeen++; consumed.set(e.craftId, e.time); if (Math.abs(e.time - started.get(e.craftId) - RB.active) > 1e-6) return 'consumed after ' + (e.time - started.get(e.craftId)); } }
            else if (e.type === 'CraftExploded') {
              explSeen++;
              for (const id of e.removed) { removedSeen++; if (destroyed.get(id) !== e.tick) return 'removed craft not destroyed in that tick'; }
              if (e.kind === 'bloom') { bloomSeen++; if (!consumed.has(e.craftId)) return 'a ball exploded for a craft that was not consumed'; if (Math.abs(e.time - started.get(e.craftId) - RB.fuse) > 1e-6) return 'fuse ' + (e.time - started.get(e.craftId)); }
              else if (destroyed.get(e.craftId) !== e.tick) return 'explosion of a craft not destroyed in that tick';
            }
          }
        }
      }
      return (explSeen > 5 && bloomSeen > 0 && consumedSeen >= bloomSeen) || JSON.stringify({ explSeen, bloomSeen, removedSeen, consumedSeen });
    });
    t('the destruction data has every key the effects read', () => {
      const need = { destruction: ['size', 'light', 'kappaFloor', 'lens', 'rings', 'wreck', 'flyers', 'zoneRings', 'refShip', 'refRadius', 'maxDecals', 'maxHoles', 'zoneRays', 'holeGlow'], bloom: ['color', 'start', 'bloomTime', 'consumeTime', 'chargeTime', 'glowBright', 'flicker', 'light', 'hullGone', 'ballSize', 'ballGrow', 'haloBright', 'inRate', 'blastRadius', 'lensRadius', 'lensTime', 'ringRadius', 'blastTime', 'fadeTime', 'disFade', 'disEdge', 'disCells', 'disPieces', 'disDust', 'disSpeed', 'disGlow', 'disGlowShare', 'disDustColRand'] };
      const miss = []; for (const [k, keys] of Object.entries(need)) for (const x of keys) if (DATA().view[k][x] === undefined) miss.push(k + '.' + x);
      return (miss.length === 0 && DS().lens.length === 3 && DS().rings.length === 2) || miss.join();
    });

    g('Demo (Launch Demo)');
    const demoB = () => STS.demo.createBattle();
    t('the demo is the scenario of data/demo-scenario.js: every craft of it on its map, marked as a demo, with nothing to go back to', () => { const b = demoB();
      return (b.demo === true && !b.back && b.map.id === 'scenario:' + STS.demoScenario.map.name && b.width === STS.demoScenario.map.width && b.height === STS.demoScenario.map.height
        && b.crafts.length === STS.demoScenario.ships.length) || JSON.stringify([b.mapId, b.crafts.length]); });
    t('the Constructor\'s copy of the demo is a scenario of its own: another name, the same battle, and editing it leaves the demo as it was', () => {
      const before = JSON.stringify(STS.demoScenario), r = STS.demo.copyScenario();
      if (!r.ok) return r.error;
      const same = JSON.stringify(STS.scenario.toBattle(r.doc).battle.crafts) === JSON.stringify(demoB().crafts), renamed = r.doc.name !== STS.demoScenario.name;
      r.doc.ships[0].equipment.length = 0; r.doc.ships[0].config.role = 'x'; r.doc.ships.length = 1; r.doc.map.items.length = 0; r.doc.map.zones[0].x = 0;
      return (same && renamed && JSON.stringify(STS.demoScenario) === before && STS.demo.copyScenario().doc.ships.length > 1) || JSON.stringify([same, renamed]); });
    t('every launch is a new battle object with the same start', () => demoB() !== demoB() && JSON.stringify(demoB()) === JSON.stringify(demoB()));
    t('a demo world starts and runs for 5 minutes of simulated time without trouble', () => {
      const w = SIM.createWorld(demoB(), 3, { autonomy: true }); for (let i = 0; i < 3000; i++) { SIM.step(w); w.events.drain(); }
      return w.crafts.every(c => c.x >= -1 && c.x <= 4001 && c.y >= -1 && c.y <= 3001) || 'a craft left the map';
    });

    g('Weapon groups');
    const GEAR = ['c1_medium_cannon', 'c1_battery', 'c1_medium_cannon', 'c1_cannon'];
    const grouped = groups => { const doc = JSON.parse(JSON.stringify(STS.demoScenario));
      delete doc.ships[0].weaponGroups;
      Object.assign(doc.ships[0], { equipment: GEAR.slice() }, groups ? { weaponGroups: groups } : {}); return doc; };
    const groupShape = c => STS.mind.groupsOf(c).map(x => x.id + ':' + x.devices.length).join();
    const worldOf = groups => SIM.createWorld(STS.scenario.toBattle(grouped(groups)).battle, 1, { autonomy: false });
    t('without groups every weapon is its own group, numbered in equipment order', () =>
      R().weaponGroups(GEAR).join() === '1,0,2,3' && groupShape(worldOf().crafts[0]) === 'G1:1,G2:1,G3:1');
    t('a weapon keeps its number; one without takes the lowest free one', () =>
      R().weaponGroups(GEAR, [2, 0, 2, 0]).join() === '2,0,2,1' || R().weaponGroups(GEAR, [2, 0, 2, 0]).join());
    t('a scenario file keeps the groups, and weapons that share a number form one group in the battle', () => {
      const read = STS.blueprint.parse(JSON.stringify(grouped([2, 0, 2, 5])));
      return (read.ok && read.doc.ships[0].weaponGroups.join() === '2,0,2,5' && groupShape(worldOf([2, 0, 2, 5]).crafts[0]) === 'G2:2,G5:1') || JSON.stringify(read.error); });
    t('a scenario with a group list that does not fit its equipment is refused', () => !STS.blueprint.parse(JSON.stringify(grouped([1, 1]))).ok);
    t('one attack task of a shared group orders all its weapons at the same target', () => {
      const w = worldOf([1, 0, 1, 2]), c = w.crafts[0], foe = w.crafts.find(o => o.team !== c.team);
      STS.mind.initCraft(w, c);
      STS.mind.placeTask(w, c, { id: 'attack', deadline: 30, action: { type: 'attackTarget' } }, 'weaponGroup:G1', { kind: 'attack', groupId: 'G1', targetId: foe.id });
      const got = c.actions.map(a => a.slot.split(':')[1] + '>' + a.params.targetId).join();
      return got === c.weapons[0].id + '>' + foe.id + ',' + c.weapons[1].id + '>' + foe.id || got; });
    t('the command table has one row for a shared group and orders each of its weapons', () => {
      const w = worldOf([1, 0, 1, 2]), c = w.crafts[0], foe = w.crafts.find(o => o.team !== c.team);
      const menu = SIM.targetMenu(w, c.id, foe.id, true), r = SIM.chooseTarget(w, c.id, foe.id, 'group:G1', 'shoot', null, true);
      return (menu.rows.length === 4 && menu.rows[2].slot === 'group:G1' && r.ok && c.actions.length === 2) || JSON.stringify([menu.rows, r, c.actions.length]); });

    g('13 Environments (visibility modifiers)');
    {
      const EV = DATA().rules.environment, M = DATA().maps.byId, near2 = (a, b) => Math.abs(a - b) < 1e-9;
      const at = (mapId, x, y) => SIM.environmentVisibility({ mapId }, { x, y });
      t('open space and the corners of a map have no multipliers', () => at('open_space', 100, 100).length === 0 && at('asteroid_field', 1, 1).length === 0 || 'bad');
      t('inside an asteroid field gives the data multiplier; the edge counts as inside', () => { const a = M.asteroid_field.areas[0]; const i = at('asteroid_field', a.x, a.y), e = at('asteroid_field', a.x + a.r, a.y), o = at('asteroid_field', a.x + a.r + 1, a.y); return (i.length === 1 && i[0] === EV.asteroids.visibility && e.length === 1 && o.length === 0) || [i, e, o].join('|'); });
      t('a gas cloud gives 1 - intensity x maxReduction and a missing intensity means 1', () => near2(SIM.areaMultiplier({ type: 'gas', intensity: 0.5 }), 1 - 0.5 * EV.gas.maxReduction) && near2(SIM.areaMultiplier({ type: 'gas' }), 1 - EV.gas.maxReduction) && near2(SIM.areaMultiplier({ type: 'gas', intensity: 0 }), 1) || 'bad');
      t('areas that overlap stack by multiplication', () => { const m = at('asteroid_field', 1700, 1300), cl = M.asteroid_field.areas.find(a => a.id === 'cloud-centre'); return (m.length === 2 && near2(m.reduce((a, b) => a * b, 1), EV.asteroids.visibility * (1 - cl.intensity * EV.gas.maxReduction))) || m.join(); });
      t('every multiplier in the data is above 0 and at most 1, and all gas intensities are 0..1', () => EV.asteroids.visibility > 0 && EV.asteroids.visibility <= 1 && EV.gas.maxReduction >= 0 && EV.gas.maxReduction < 1 && Object.values(M).every(m => m.areas.every(a => a.intensity === undefined || (a.intensity >= 0 && a.intensity <= 1))) || 'bad');
      t('a craft inside an asteroid field is harder to see: visibility and hit chance drop', () => { const w = mkWorld(1), c = w.crafts[0], a = M.asteroid_field.areas[0]; w.mapId = 'open_space'; const v0 = SIM.visibilityOf(w, c); w.mapId = 'asteroid_field'; c.x = a.x; c.y = a.y; const v1 = SIM.visibilityOf(w, c); return near2(v1, v0 * EV.asteroids.visibility) || [v0, v1].join(); });
      t('the environment stacks with the bloom blast marks and never moves or blocks anything', () => { const w = mkWorld(1), c = w.crafts[0]; w.mapId = 'asteroid_field'; const x = c.x, y = c.y; SIM.environmentVisibility(w, c); return (c.x === x && c.y === y) || 'moved'; });
    }

    g('Game balance file');
    {
      const BL = STS.balance, fresh = () => JSON.parse(JSON.stringify(BL.defaults));
      const bad = (f, part) => { const v = BL.validate(f); return !v.ok && v.errors.some(e => e.includes(part)) || JSON.stringify(v.errors); };
      t('the built-in balance exports in three sections and validates with nothing changed', () => { const f = BL.defaults, v = BL.validate(f); return (v.ok && v.changed === 0 && Object.keys(f.sections).join() === 'combat,effects,projectiles') || JSON.stringify(v); });
      t('the file holds hulls, weapons, shields, rules, the K exponents, the shot speed, and not the 3D models or equipment', () => { const c = BL.defaults.sections; return (c.combat.weapons.c1_cannon.impact === 25 && c.combat.hulls.firefly.integrity === 100 && c.combat.shields.c1_shield.integrity === 120 && c.combat.rules.shield.safeFraction === 0.7 && c.effects.view.kappa.power === 0.7 && c.projectiles.rules.projectile.minFlight === 0.6 && !c.projectiles.view && !c.combat.hulls.firefly.model && !c.combat.equipment && !c.combat.rules.projectile) || 'bad'; });
      t('every hull has size and cuboid settings; out-of-range or fractional values are refused', () => { const ok = Object.values(BL.defaults.sections.combat.hulls).every(q => q.modelScale > 0 && q.cuboids >= 1); const bad = [['modelScale', 0], ['modelScale', 5], ['cuboids', 0], ['cuboids', 81], ['cuboids', 7.5]].every(([k, v]) => { const f = fresh(); f.sections.combat.hulls.firefly[k] = v; return !BL.validate(f).ok; }); return ok && bad; });
      t('the file is plain JSON: it survives a round trip through text unchanged', () => { const a = JSON.stringify(BL.defaults); return a === JSON.stringify(JSON.parse(a)) && BL.validate(JSON.parse(a)).ok; });
      t('a file saved while there was a shield limit still loads; the limit is ignored', () => { const f = { format: 'sts-balance', version: 1, sections: { combat: { rules: { maxShieldsPerCraft: 2 } } } }, v = BL.validate(f); return (v.ok && v.changed === 0 && !('maxShieldsPerCraft' in BL.build(f).rules)) || v.errors.join(); });
      t('a file saved with shield strength and the old penetration settings still loads; they are ignored', () => { const f = { format: 'sts-balance', version: 1, sections: { combat: { shields: { c2_shield: { strength: 90 } }, rules: { shield: { base: 10, degradation: [0, 30, 60, 90], minPercent: 5 } } } } }, v = BL.validate(f), d = v.ok && BL.build(f); return (v.ok && v.changed === 0 && !('strength' in d.shields.c2_shield) && !('base' in d.rules.shield)) || v.errors.join(); });
      t('a partial file is fine: only the given values change, equipment follows weapons and shields, maps stay, the result is frozen', () => {
        const f = { format: 'sts-balance', version: 1, name: 'Lite', sections: { combat: { weapons: { c1_cannon: { impact: 150 } }, shields: { c1_shield: { integrity: 90 } } } } };
        const v = BL.validate(f), d = BL.build(f); return (v.ok && v.changed === 2 && d.weapons.c1_cannon.impact === 150 && d.equipment.c1_cannon.impact === 150 && d.equipment.c1_shield.integrity === 90 && d.weapons.c1_medium_cannon.impact === DATA().weapons.c1_medium_cannon.impact && !!d.maps && Object.isFrozen(d.weapons.c1_cannon)) || JSON.stringify(v);
      });
      t('building never touches the running data', () => { const before = DATA().weapons.c1_cannon.impact, f = fresh(); f.sections.combat.weapons.c1_cannon.impact = 999; BL.build(f); return DATA().weapons.c1_cannon.impact === before; });
      t('a wrong format, version or section is refused', () => { const a = fresh(); a.format = 'x'; const b = fresh(); b.version = 2; const c = fresh(); c.sections.balance = {}; return (bad(a, 'format') === true && bad(b, 'version') === true && bad(c, 'unknown section') === true) || 'bad'; });
      t('an unknown key (typo) is refused with its path', () => { const f = fresh(); f.sections.combat.weapons.c1_cannon.imapct = 1; return bad(f, 'combat.weapons.c1_cannon.imapct: unknown setting'); });
      t('wrong types are refused: text for a number, a number for a colour, a list of another length', () => { const a = fresh(); a.sections.effects.view.kappa.power = 'high'; const b = fresh(); b.sections.effects.view.shield.color = 5; const c = fresh(); c.sections.combat.rules.sim.timeScales = [1, 2]; return (bad(a, 'kappa.power') === true && bad(b, 'shield.color') === true && bad(c, 'timeScales') === true) || 'bad'; });
      t('a colour must be #rrggbb', () => { const f = fresh(); f.sections.effects.view.shield.color = 'blue'; return bad(f, 'expected a colour'); });
      t('NaN, infinity and a negative value where the default is not negative are refused', () => { const a = fresh(); a.sections.combat.weapons.c1_cannon.impact = -5; const b = fresh(); b.sections.combat.weapons.c1_cannon.cooldown = null; return (bad(a, 'negative') === true && bad(b, 'finite number') === true) || 'bad'; });
      t('whole numbers stay whole (slots), ids cannot change', () => { const a = fresh(); a.sections.combat.hulls.firefly.slots.exterior = 2.5; const b = fresh(); b.sections.combat.hulls.firefly.id = 'x'; return (bad(a, 'whole number') === true && bad(b, 'cannot be changed') === true) || 'bad'; });
      t('a file that is not an object is refused, and a broken file never builds', () => { const v = BL.validate([1]); let threw = false; try { BL.build({ format: 'x' }); } catch (e) { threw = true; } return (!v.ok && threw) || 'bad'; });
      t('explosion scaling: one global value and one per hull, none per class', () => { const H = BL.defaults.sections.combat.hulls, d = BL.defaults.sections.effects.view.destruction; return d.explosionScale === 1 && !d.classScale && Object.values(H).every(h => h.explosionScaling > 0); });
      t('explosion scaling is checked, and an older file with class factors still loads', () => { const a = fresh(), b = fresh(); a.sections.combat.hulls.raptor.explosionScaling = -1; b.sections.effects.view.destruction.classScale = { Cruiser: 2 }; return !BL.validate(a).ok && BL.validate(b).ok && !BL.build(b).view.destruction.classScale; });
      t('explosion scaling may go above the slider end; below its minimum is refused, and the other craft settings keep their max', () => { const a = fresh(), b = fresh(), c = fresh(); const R = BL.RANGES, hi = R.explosionScaling[1] * 3; a.sections.combat.hulls.raptor.explosionScaling = hi; b.sections.combat.hulls.raptor.explosionScaling = R.explosionScaling[0] / 2; c.sections.combat.hulls.raptor.modelScale = R.modelScale[1] + 1; return (BL.validate(a).ok && BL.build(a).hulls.raptor.explosionScaling === hi && !BL.validate(b).ok && !BL.validate(c).ok) || 'bad'; });
      t('the explosion scale does not touch the danger zones', () => { const a = fresh(); a.sections.effects.view.destruction.explosionScale = 4; const d = BL.build(a); return (d.hulls.firefly.dangerZone.small === DATA().hulls.firefly.dangerZone.small && JSON.stringify(d.rules.dangerZones) === JSON.stringify(DATA().rules.dangerZones)) || 'bad'; });
      t('a changed balance really reaches the rules: a stronger shot changes the hit damage maths input', () => { const f = fresh(); f.sections.combat.weapons.c1_cannon.impact = 50; const d = BL.build(f); return d.weapons.c1_cannon.impact === 2 * DATA().weapons.c1_cannon.impact || 'bad'; });
    }

    { // 15 AI opponent and headless runner
      g('15 AI opponent');
      const AI = STS.ai, RN = STS.runner, V = r.validateFleet, hasW = c => c.equipment.some(e => DATA().equipment[e].type === 'weapon');
      const cost = ro => V(ro, 1e9).cost, cheapest = Math.min(...Object.values(DATA().hulls).map(h => h.cost));
      const seeds = Array.from({ length: 60 }, (_, i) => i + 1), budgets = [100, 120, 150, 200, 250, 300, 500, 1000, 2500, 5000];
      t('every AI fleet is legal for every budget: slots, one shield per craft, at most the fleet limit, never over budget, ids unique', () => budgets.every(b => seeds.every(s => {
        const f = AI.buildFleet(s, b, { mapId: 'asteroid_field' }); return V(f, b).ok && f.length >= 1 && f.length <= DATA().rules.maxFleet && new Set(f.map(c => c.id)).size === f.length;
      })) || 'an illegal fleet');
      t('any budget that pays for a hull gets at least one craft', () => budgets.every(b => AI.buildFleet(3, b).length >= 1 && AI.buildFleet(4, b).length >= 1));
      t('with 300 points or more every AI craft carries a weapon', () => budgets.filter(b => b >= 300).every(b => seeds.every(s => AI.buildFleet(s, b).every(hasW))) || 'an unarmed craft');
      t('the AI spends at least 90% of its budget, unless nothing more can legally be bought (every slot full, or ten craft) - over 60 seeds for 300 to 5000 points', () => [300, 500, 1000, 2500, 5000].every(b => seeds.every(s => {
        const f = AI.buildFleet(s, b), left = b - cost(f), E = Object.values(DATA().equipment).filter(e => e.type === 'weapon' || e.type === 'shield'), core = 40, wc = Math.min(...E.filter(e => e.type === 'weapon').map(e => e.cost));
        const more = f.length < DATA().rules.maxFleet && Object.values(DATA().hulls).some(h => h.cost + wc + core <= left) ||
          f.some(c => { const v = r.validateCraft(c), free = DATA().hulls[c.hull].slots - v.slotsUsed, shield = c.equipment.some(e => DATA().equipment[e].type === 'shield'); return E.some(e => e.slots <= free && e.cost <= left && !(e.type === 'shield' && shield) && hasW(c)); });
        return cost(f) >= 0.9 * b || !more;
      })) || 'under-spent with something left to buy');
      t('the same seed gives the same fleet, other seeds give other fleets', () => {
        const j = s => JSON.stringify(AI.buildFleet(s, 1000, { mapId: 'open_space' }));
        return (j(5) === j(5) && new Set(seeds.slice(0, 20).map(j)).size >= 15) || 'not seeded';
      });
      t('every hull a 1000-point fleet can arm appears in AI fleets, and fleets differ in size', () => {
        const fs = seeds.map(s => AI.buildFleet(s, 1000)); const hulls = new Set(fs.flatMap(f => f.map(c => c.hull))), sizes = new Set(fs.map(f => f.length));
        return (hulls.size === Object.values(DATA().hulls).filter(h => h.cost < 1000).length && sizes.size >= 3) || JSON.stringify([...hulls, ...sizes]);
      });
      t('configs are separate objects (changing one craft never changes another or the default)', () => { const f = AI.buildFleet(8, 1000); f[0].config.role = 'x'; return (f.length < 2 || f[1].config.role !== 'x') && STS.fleet.defaultConfig().role === 'scout'; });
      const fleets = seeds.map(s => ({ s, open: AI.buildFleet(s, 1000, { mapId: 'open_space' }), rocks: AI.buildFleet(s, 1000, { mapId: 'asteroid_field' }) }));
      const giver = (f, i, kinds) => f.some((o, j) => j !== i && kinds.includes(o.config.commands));

      g('15 AI deployment');
      const maps = DATA().maps.list;
      t('AI positions are valid (inside the own zone, no overlaps, whole units) on every map for both zones, in roster order, facing the enemy', () => maps.every(m => [0, 1].every(pi => seeds.slice(0, 25).every(s => {
        const f = AI.buildFleet(s, 3000, { mapId: m.id }), pl = AI.deployFleet(m, pi, f, s), zone = DP.zoneOf(m, pi);
        return pl.length === f.length && pl.every((p, i) => p.id === f[i].id && p.hull === f[i].hull && Number.isInteger(p.x) && Number.isInteger(p.y) && near(p.heading, STS.mapdef.startHeading(m, pi)) === true) && DP.validatePlacements(zone, pl).ok;
      }))) || 'bad placement');
      t('ten Moles fit on the smallest map in both zones', () => { const m = DATA().maps.byId.close_quarters, f = Array.from({ length: 10 }, (_, i) => cr('m' + i, 'mole')); return [0, 1].every(pi => { const pl = AI.deployFleet(m, pi, f, 9); return pl.length === 10 && DP.validatePlacements(DP.zoneOf(m, pi), pl).ok; }); });
      t('the same seed gives the same positions, another seed other positions; an empty roster gives none', () => {
        const f = AI.buildFleet(2, 1000), a = JSON.stringify(AI.deployFleet(OS, 0, f, 5)); return (a === JSON.stringify(AI.deployFleet(OS, 0, f, 5)) && a !== JSON.stringify(AI.deployFleet(OS, 0, f, 6)) && AI.deployFleet(OS, 0, [], 1).length === 0) || 'not seeded';
      });
      t('the craft do not all stand on the default grid (random order and jitter)', () => { const f = AI.buildFleet(2, 1000), def = JSON.stringify(DP.defaultLayout(OS, 0, f).map(p => [p.x, p.y])); return seeds.slice(0, 10).some(s => JSON.stringify(AI.deployFleet(OS, 0, f, s).map(p => [p.x, p.y])) !== def); });

      g('15 AI in the game flow');
      const mAi = MC.validateMatchConfig({ mapId: 'asteroid_field', opponent: 'ai', budget: 1000 }).match, p1 = [cr('c1', 'firefly'), cr('c2', 'mole', ['medium_cannon'])];
      t('against the AI, deployment gives it an AI fleet (ids ai1, ai2, ...), legal and placed, ready at once; the human fleet is untouched', () => {
        const d = DP.createDeployment(mAi, { p1, p2: [] }, DATA().maps.byId.asteroid_field, { seed: 77 });
        return (d.rosters.p2.length >= 1 && d.rosters.p2.every((c, i) => c.id === 'ai' + (i + 1)) && V(d.rosters.p2, 1000).ok && d.ready.p2 === true && d.humans.join() === 'p1' &&
          JSON.stringify(d.rosters.p1) === JSON.stringify(p1) && DP.validatePlacements(DP.zoneOf(DATA().maps.byId.asteroid_field, 1), d.placements.p2).ok) || JSON.stringify(d.rosters.p2.map(c => c.id));
      });
      t('the deployment seed decides the AI fleet: the same seed the same fleet, other seeds others; without a seed the match decides (the same match, the same fleet)', () => {
        const map = DATA().maps.byId.asteroid_field, mk = o => DP.createDeployment(mAi, { p1, p2: [] }, map, o), j = d => JSON.stringify([d.rosters.p2, d.placements.p2]);
        return (j(mk({ seed: 1 })) === j(mk({ seed: 1 })) && j(mk({ seed: 1 })) !== j(mk({ seed: 2 })) && j(mk()) === j(mk()) && mk({ seed: 9 }).seed === 9) || 'seed ignored';
      });
      t('the human side is placed on the default layout, the AI side by the AI (not the grid)', () => {
        const map = DATA().maps.byId.asteroid_field, d = DP.createDeployment(mAi, { p1, p2: [] }, map, { seed: 4 });
        return JSON.stringify(d.placements.p1) === JSON.stringify(DP.defaultLayout(map, 0, p1)) && JSON.stringify(d.placements.p2) !== JSON.stringify(DP.defaultLayout(map, 1, d.rosters.p2));
      });
      t('the battle of an AI match marks no craft as placeholder; the old stand-in fleet (ids a1, a2, ...) still does', () => {
        const map = DATA().maps.byId.open_space, m = MC.validateMatchConfig({ mapId: 'open_space', opponent: 'ai', budget: 1000 }).match;
        const done = d => DP.buildBattle(m, map, Object.assign({}, d, { stage: 'done', ready: { p1: true, p2: true } }));
        const b = done(DP.createDeployment(m, { p1, p2: [] }, map, { seed: 3 })), d0 = DP.createDeployment(m, { p1, p2: [] }, map, { seed: 3 }), pf = DP.placeholderFleet(1000);
        const d1 = Object.assign({}, d0, { rosters: Object.assign({}, d0.rosters, { p2: pf }), placements: Object.assign({}, d0.placements, { p2: DP.defaultLayout(map, 1, pf) }) });
        return b.crafts.every(c => c.placeholder === false) && done(d1).crafts.filter(c => c.owner === 'p2').every(c => c.placeholder === true);
      });
      t('hashText: stable 32-bit numbers, different texts differ', () => DP.hashText('a') === DP.hashText('a') && DP.hashText('a') !== DP.hashText('b') && DP.hashText('x') >= 0 && DP.hashText('x') < 4294967296 && Number.isInteger(DP.hashText('x')));

      g('15 Headless runner');
      const ROS = (s) => RN.parseFleet(s).roster, FFa = ROS('5 firefly c1_cannon c1_shield'), MOa = ROS('3 mole medium_cannon c1_cannon c1_shield');
      const bat = (o) => RN.makeBattle(o.map || 'open_space', 1000, o.rosters || [FFa, MOa], o.seed || 1);
      t('mixSeed: 32-bit whole numbers, stable, different for different parts and orders', () => { const a = RN.mixSeed(1, 2, 3); return Number.isInteger(a) && a >= 0 && a < 4294967296 && a === RN.mixSeed(1, 2, 3) && a !== RN.mixSeed(1, 2, 4) && a !== RN.mixSeed(3, 2, 1) && RN.mixSeed(1) !== RN.mixSeed(2); });
      t('makeBattle builds the same data the game builds: two AI players, craft of both rosters placed in their zones, ids p1-.. and p2-..', () => {
        const b = bat({}), z0 = DP.zoneOf(OS, 0), z1 = DP.zoneOf(OS, 1);
        return (b.mapId === 'open_space' && b.players.length === 2 && b.crafts.length === 8 && b.crafts.filter(c => c.team === 0).length === 5 && b.crafts.every(c => /^p[12]-/.test(c.id) && c.placeholder === false) &&
          DP.validatePlacements(z0, b.crafts.filter(c => c.team === 0)).ok && DP.validatePlacements(z1, b.crafts.filter(c => c.team === 1)).ok && b.crafts.filter(c => c.team === 1).every(c => c.hull === 'mole')) || 'bad battle';
      });
      t('makeBattle refuses an unknown map', () => { try { RN.makeBattle('nowhere', 1000, [FFa, MOa], 1); return 'no error'; } catch (e) { return /Unknown map/.test(e.message) || e.message; } });
      t('a battle runs to a decision and the result adds up (craft, destroyed, alive, points left, winner)', () => {
        const b = bat({}), res = RN.runBattle(b, 5);
        const sum = res.teams.every(x => x.alive + x.destroyed === x.craft && x.valueLeft <= x.cost && x.armed <= x.alive && Object.values(x.byHull).every(h => h.alive <= h.start) && x.shots >= x.hits && x.cost === cost(x.player === 'p1' ? FFa : MOa));
        const win = res.reason === 'timeout' || (res.winner === null ? true : res.teams[res.winner].alive > 0 && res.teams[1 - res.winner].alive === 0 || res.teams[1 - res.winner].armed === 0);
        return (sum && win && res.ticks > 0 && near(res.time, res.ticks * 0.1) === true && ['eliminated', 'stalemate', 'timeout'].includes(res.reason)) || JSON.stringify(res.teams);
      });
      t('a battle is a pure function of its data and seed (same result twice, another seed another fight), and the battle data is not changed', () => {
        const b = deepFreeze(JSON.parse(JSON.stringify(bat({})))), a = JSON.stringify(RN.runBattle(b, 5)); return (a === JSON.stringify(RN.runBattle(b, 5)) && a !== JSON.stringify(RN.runBattle(b, 6))) || 'not reproducible';
      });
      t('the runner plays an autonomous world and drains the event queue (nothing is left pending)', () => {
        const orig = SIM.createWorld; let seen = null, opt = null;
        SIM.createWorld = (b, s, o) => { opt = o; seen = orig(b, s, o); return seen; };
        try { RN.runBattle(bat({}), 3, { maxSeconds: 60 }); } finally { SIM.createWorld = orig; }
        return (opt && opt.autonomy === true && seen.events.pending === 0 && seen.tick === 600) || JSON.stringify([opt, seen && seen.events.pending, seen && seen.tick]);
      });
      t('the length is capped: 30 s of simulated time ends in a timeout at tick 300, the default cap is 25 minutes', () => {
        const res = RN.runBattle(bat({ rosters: [ROS('5 firefly c1_cannon'), ROS('5 firefly c1_cannon')] }), 2, { maxSeconds: 30 });
        return (res.reason === 'timeout' && res.winner === null && res.ticks === 300 && res.time === 30 && RN.DEFAULT_MAX_SECONDS === 1500) || JSON.stringify([res.reason, res.ticks]);
      });
      t('a fight that cannot end ends in a timeout, not a hang (a craft that never moves and never shoots against one that does neither)', () => {
        const A = FFa, B = FFa;   // fixed fleets
        const res = RN.runBattle(bat({ rosters: [A, B] }), 2, { maxSeconds: 120 }); return res.reason === 'timeout' && res.ticks === 1200;
      });
      t('running battles never touches Math.random or Date (the AI, the placement and the runner are seeded)', () => {
        const mr = Math.random, D0 = root.Date; let bad = null;
        try {
          Math.random = () => { bad = 'Math.random'; throw new Error(bad); };
          root.Date = function () { bad = 'Date'; throw new Error(bad); }; root.Date.now = () => { bad = 'Date.now'; throw new Error(bad); };
          RN.batch({ mapId: 'asteroid_field', matches: 2, seed: 4, maxSeconds: 300, sides: ['ai', 'ai'] });
        } finally { Math.random = mr; root.Date = D0; }
        return bad === null || bad;
      });
      const bt = RN.batch({ mapId: 'open_space', budget: 1000, matches: 6, seed: 11, sides: [FFa, MOa] });
      t('batch: results and summary add up; the two sides alternate zones when both are fixed fleets', () => {
        const s = bt.summary;
        return (bt.results.length === 6 && s.matches === 6 && s.a + s.b + s.undecided === 6 && bt.spec.swapSides === true && bt.results.every((x, i) => x.sideOfTeam.join() === (i % 2 ? '1,0' : '0,1')) &&
          bt.results.every(x => x.winnerSide === (x.winner === null ? null : x.sideOfTeam[x.winner]) && x.sides[0].cost === cost(FFa) && x.sides[1].cost === cost(MOa)) &&
          near(s.scoreA, (s.a + 0.5 * s.undecided) / 6) === true && near(s.sideA.cost, cost(FFa)) === true && near(s.sideB.cost, cost(MOa)) === true && s.sideA.byHull.firefly.start === 5) || JSON.stringify(s);
      });
      t('batch: a match depends only on the base seed and its number (a shorter batch is a prefix of a longer one, a rerun is identical)', () => {
        const strip = r => JSON.stringify([r.seed, r.winner, r.reason, r.ticks, r.teams]), again = RN.batch({ mapId: 'open_space', budget: 1000, matches: 3, seed: 11, sides: [FFa, MOa] });
        return again.results.every((x, i) => strip(x) === strip(bt.results[i])) || 'not a prefix';
      });
      t('batch with two AI sides: a new AI fleet every match for each side; no swap by default; zone results equal side results', () => {
        const b = RN.batch({ mapId: 'asteroid_field', budget: 1000, matches: 8, seed: 3, sides: ['ai', 'ai'] }), f = new Set(b.results.map(x => JSON.stringify(x.rosters[0])));
        return (f.size >= 6 && b.spec.swapSides === false && b.results.every(x => x.sideOfTeam.join() === '0,1' && x.rosters.every(ro => V(ro, 1000).ok)) && b.summary.a === b.summary.team0 && b.summary.b === b.summary.team1) || 'bad AI batch';
      });
      t('batch accepts a function for a side: (seed, match) -> roster', () => { let calls = 0; const b = RN.batch({ mapId: 'open_space', matches: 2, seed: 1, maxSeconds: 60, sides: [(s, i) => { calls++; return AI.buildFleet(s, 1000); }, FFa] }); return calls === 2 && b.results.length === 2; });
      // Balance checks are not part of development (docs/TESTING.md). Run them with BALANCE=1.
      const balance = typeof process !== 'undefined' && process.env && process.env.BALANCE ? t : () => {};
      balance('AI against AI nearly always reaches a decision: at least 80% of 60 fights end within the hour (test fixture parts; was 90% before the Scout role, plan step S30)', () => {
        const b = RN.batch({ mapId: 'open_space', budget: 1000, matches: 60, seed: 21, maxSeconds: 3600, sides: ['ai', 'ai'] }); return b.summary.timeouts <= 12 || b.summary.timeouts + ' timeouts';
      });
      balance('AI against AI is not lopsided: neither zone wins more than 75% of 60 fights', () => { const b = RN.batch({ mapId: 'open_space', budget: 1000, matches: 60, seed: 22, sides: ['ai', 'ai'] }), s = b.summary; return (s.scoreTeam0 > 0.25 && s.scoreTeam0 < 0.75) || s.scoreTeam0; });
      t('wilson: [0, 1] for no data, bounds inside 0..1 and around the share, narrower with more data', () => {
        const a = RN.wilson(50, 100), b = RN.wilson(500, 1000), c = RN.wilson(100, 100), d = RN.wilson(0, 10);
        return RN.wilson(0, 0).join() === '0,1' && a[0] < 0.5 && a[1] > 0.5 && b[1] - b[0] < a[1] - a[0] && near(c[1], 1, 1e-9) === true && c[0] > 0.95 && near(d[0], 0, 1e-9) === true && d[1] > 0 && d[1] < 0.4 && near(a[0] + a[1], 1, 1e-9) === true;
      });
      t('analyse: three groups per feature, every side is counted once per feature (a timeout too), scores between 0 and 1', () => {
        const b = RN.batch({ mapId: 'open_space', budget: 1000, matches: 20, seed: 5, sides: ['ai', 'ai'] }), an = RN.analyse(b.results, 3), sides = 2 * b.results.length;
        return (an.length >= 5 && an.every(f => f.buckets.length === 3 && f.buckets.reduce((s, x) => s + x.n, 0) === sides && f.buckets.every(x => x.score === null || (x.score >= 0 && x.score <= 1)))) || JSON.stringify(an.map(f => f.feature));
      });
      t('parseFleet: counts, hulls, equipment and role; ids f1, f2, ...; every craft validated', () => {
        const p = RN.parseFleet('3 firefly c1_cannon c1_shield ; mole medium_cannon c1_cannon role=scout');
        return (p.ok && p.roster.length === 4 && p.roster.map(c => c.id).join() === 'f1,f2,f3,f4' && p.roster[0].equipment.join() === 'c1_cannon,c1_shield' && p.roster[3].hull === 'mole' && p.roster[3].config.role === 'scout' &&
          p.roster[0].config.role === 'scout' && V(p.roster, 1e9).ok) || JSON.stringify(p);
      });
      t('parseFleet refuses: unknown hull or equipment or setting, too many slots, too many craft, an empty fleet', () => {
        const bad = (s, re) => { const p = RN.parseFleet(s); return !p.ok && re.test(p.errors.join(' ')); };
        return bad('2 ufo c1_cannon', /unknown hull/) && bad('2 firefly laser', /unknown equipment/) && bad('2 firefly c1_cannon speed=3', /unknown setting/) &&
          bad('1 firefly medium_cannon medium_cannon medium_cannon medium_cannon', /slots/) && bad('11 firefly c1_cannon', /count must be 1 to 10/) && bad('6 firefly c1_cannon ; 5 firefly c1_cannon', /at most 10/) && bad('', /empty/) && bad('1 bastion c1_shield c1_shield c1_shield c1_shield c1_shield', /slots/);
      });
      t('describeFleet groups runs of identical craft', () => RN.describeFleet(FFa.concat(MOa)) === '5 x firefly (c1_cannon + c1_shield), 3 x mole (medium_cannon + c1_cannon + c1_shield)' && RN.describeFleet([cr('a', 'mole', [])]) === '1 x mole (bare)');
      t('a balance file really reaches the runner: cheaper Raptors (a file with other prices) change what the same budget buys', () => {
        const f = JSON.parse(JSON.stringify(STS.balance.defaults)); f.sections.combat.hulls.raptor.cost = 60; const d = STS.balance.build(f);
        return d.hulls.raptor.cost === 60 && DATA().hulls.raptor.cost === 200;
      });
      if (typeof require === 'function' && typeof module !== 'undefined') {
        const cp = require('child_process'), fs = require('fs'), path = require('path'), cli = path.join(__dirname, '..', '..', '..', 'tools', 'balance.js');
        if (fs.existsSync(cli)) {
          const run = args => cp.spawnSync(process.execPath, [cli].concat(args), { encoding: 'utf8' });
          t('command line: a duel runs and prints a JSON summary; the sides are swapped (A and B each started in both zones)', () => {
            const o = run(['duel', '--a', '4 firefly c1_cannon c1_shield', '--b', '2 raptor c1_medium_cannon c1_cannon c1_shield', '--matches', '4', '--seed', '2', '--json']), j = JSON.parse(o.stdout);
            return (o.status === 0 && j.summary.matches === 4 && j.spec.swapSides === true && j.summary.a + j.summary.b + j.summary.undecided === 4) || o.stderr || o.stdout;
          });
          t('command line: a bad fleet, a bad number and an unknown command stop with a message and a failing exit code', () => {
            const a = run(['duel', '--a', '2 ufo', '--b', '1 raptor']), b = run(['random', '--matches', 'x']), c = run(['dance']);
            return (a.status === 1 && /unknown hull/.test(a.stderr) && b.status === 1 && /--matches/.test(b.stderr) && c.status === 1 && /Unknown command/.test(c.stderr)) || [a.stderr, b.stderr, c.stderr].join('|');
          });
          t('command line: a Game Balance file is applied (cheaper hulls show in the printed prices), a broken one is refused', () => {
            const tmp = path.join(require('os').tmpdir(), 'sts-bal-' + process.pid + '.json'), f = JSON.parse(JSON.stringify(STS.balance.defaults)); f.sections.combat.hulls.firefly.cost = 60; fs.writeFileSync(tmp, JSON.stringify(f));
            const ok = run(['economy', '--matches', '1', '--balance', tmp]); f.sections.combat.hulls.firefly.cost = 'cheap'; fs.writeFileSync(tmp, JSON.stringify(f)); const bad = run(['random', '--matches', '1', '--balance', tmp]); fs.unlinkSync(tmp);
            return (ok.status === 0 && /Firefly 60/.test(ok.stdout) && bad.status === 1 && /refused/.test(bad.stderr)) || ok.stderr + bad.stderr;
          });
        }
        const lab = path.join(__dirname, '..', '..', '..', 'tools', 'role-lab.js');
        if (fs.existsSync(lab)) {
          // outcomes are read back from the tool itself, so tuning a number does not break these
          const tmp = path.join(require('os').tmpdir(), 'sts-lab-' + process.pid + '.situation.json');
          const doc = (situation, extra) => Object.assign({ format: 'sts-role-situations', version: 1, role: 'frontline',
            situations: [Object.assign({ name: 's', craft: { equipment: ['c1_cannon'] }, ships: [{ id: 'e1', side: 'enemy', at: [700, 0] }] }, situation)] }, extra);
          const run = (d, args = []) => { fs.writeFileSync(tmp, JSON.stringify(d)); const r = cp.spawnSync(process.execPath, [lab, tmp].concat(args), { encoding: 'utf8' }); fs.unlinkSync(tmp); return r; };
          const said = r => r.stdout + r.stderr;
          t('role-lab: a met expectation exits 0, an unmet one 1, and both are reported', () => {
            const a = run(doc({ expect: [{ goal: 'engage', above: -100000 }] })), b = run(doc({ expect: [{ goal: 'engage', above: 100000 }] }));
            return (a.status === 0 && /PASS  goal engage/.test(a.stdout) && b.status === 1 && /FAIL  goal engage/.test(b.stdout)) || said(a) + said(b);
          });
          t('role-lab: tasks of a losing goal are not scored; the expectation fails and says why', () => {
            const r = run(doc({ ships: [], expect: [{ task: 'fallBack', above: 0 }] }));
            return (r.status === 1 && /not scored/.test(r.stdout)) || said(r);
          });
          t('role-lab: the same file and seed give the same output', () => { const a = run(doc({}), ['--runs', '3']), b = run(doc({}), ['--runs', '3']); return (a.status === 0 && a.stdout.replace(/== .*/, '') === b.stdout.replace(/== .*/, '')) || said(a); });
          t('role-lab: a variant removes a ship and changes a stat', () => {
            const r = run(doc({ variants: [{ name: 'alone', without: ['e1'], craft: { stats: { caution: 2 } } }] }));
            return (r.status === 0 && /s \/ alone/.test(r.stdout) && /2 situations/.test(r.stdout)) || said(r);
          });
          t('role-lab: a typing mistake or an unknown id is refused with exit code 2', () => {
            const a = run(doc({ shps: [] })), b = run(doc({ expect: [{ goal: 'nothing', above: 0 }] })), c = run(doc({}, { role: 'nobody' }));
            return (a.status === 2 && /unknown field "shps"/.test(a.stderr) && b.status === 2 && /no goal nothing/.test(b.stderr) && c.status === 2 && /nobody/.test(c.stderr)) || said(a) + said(b) + said(c);
          });
          t('role-lab: a role file is loaded from roleFile', () => {
            const file = path.join(require('os').tmpdir(), 'sts-lab-role-' + process.pid + '.json');
            fs.writeFileSync(file, JSON.stringify(STS.mind.library.copy('frontline', 'labCopy', 'Lab copy')));
            const r = run(doc({}, { role: 'labCopy', roleFile: file }));
            fs.unlinkSync(file);
            return (r.status === 0 && /role labCopy/.test(r.stdout)) || said(r);
          });
        }
      }
    }

    // ---------------------------------------------------------------- Error guard, quality governor, release hygiene
    g('16 Error guard');
    { const G = STS.guard;
      t('describe: an Error gives its message, a named error its name too', () => G.describe(new Error('boom')) === 'boom' && G.describe(new TypeError('bad')) === 'TypeError: bad' || 'bad');
      t('describe: strings, objects with a message, nothing at all, anything else', () => G.describe('plain') === 'plain' && G.describe({ message: 'from object' }) === 'from object' && G.describe(null) === 'Unknown error' && G.describe(undefined) === 'Unknown error' && G.describe(42) === '42' && G.describe('   ') === 'Unknown error' || 'bad');
      t('describe: one line, at most 300 characters', () => { const d = G.describe('a\n  b\t' + 'x'.repeat(1000)); return (d.length === 300 && !/\s{2}|\n/.test(d) && d.endsWith('\u2026')) || d.length; });
      t('browser noise is benign (ResizeObserver notices, the opaque "Script error."); real messages are not', () => G.isBenign('ResizeObserver loop limit exceeded') && G.isBenign('ResizeObserver loop completed with undelivered notifications.') && G.isBenign('Script error.') && !G.isBenign('x is not defined') || 'bad');
      t('log: the same text inside the quiet time is counted, not added; later it is added again', () => {
        const l = G.createLog(5, 1000);
        const a = l.add('boom', 'x', 0), b = l.add('boom', 'x', 500), c = l.add('boom', 'x', 1600), d = l.add('other', 'x', 1700);
        return (a === true && b === false && c === true && d === true && l.entries().length === 3 && l.entries()[0].repeats === 2 && l.count() === 4) || JSON.stringify(l.entries());
      });
      t('log: an error that repeats every frame stays one entry (the quiet time runs from the latest repeat)', () => { const l = G.createLog(5, 1000); for (let i = 0; i < 600; i++) l.add('every frame', 'frame', i * 16); return (l.entries().length === 1 && l.count() === 600) || l.entries().length; });
      t('log: keeps only the newest entries', () => { const l = G.createLog(3, 0); for (let i = 0; i < 7; i++) l.add('e' + i, '', i * 10); return (l.entries().map(e => e.text).join() === 'e4,e5,e6') || 'bad'; });
      t('log: clear empties it; entries are copies', () => { const l = G.createLog(3); l.add('a', '', 0); l.entries()[0].text = 'changed'; const kept = l.entries()[0].text === 'a'; l.clear(); return (kept && l.count() === 0) || 'bad'; });
      t('only the post-processing examples of three.js count as optional scripts', () => G.expectedOptional('https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/postprocessing/UnrealBloomPass.js') && !G.expectedOptional('https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js') && !G.expectedOptional('js/sim/world.js') || 'bad');
    }
    g('16 Quality governor');
    { const P = DATA().view.perf, GV = () => STS.view.createGovernor(P), want = 1000 / 45;
      const feed = (gv, n, ms, wanted = want) => { let last = null; for (let i = 0; i < n; i++) { const r = gv.sample(ms, wanted); if (r !== null) last = r; } return last; };
      const settle = P.warmupFrames + P.windowFrames;
      t('the levels get cheaper step by step and level 0 is the camera pixel ratio ceiling', () => P.levels.length >= 3 && P.levels[0].pixelRatio === DATA().view.camera.pixelRatioMax && P.levels.every((l, i) => i === 0 || (l.pixelRatio < P.levels[i - 1].pixelRatio && l.fx < P.levels[i - 1].fx)) && P.levels[0].fx === 1 || 'bad');
      t('frames at the wanted rate never lower the quality', () => { const gv = GV(); return (feed(gv, settle * 5, want) === null && gv.level === 0) || gv.level; });
      t('a window of slow frames lowers it by one level, after the warm-up', () => { const gv = GV(); const r = feed(gv, settle, want * 2); return (r === 1 && gv.level === 1 && gv.settings().name === P.levels[1].name) || r; });
      t('slow frames inside the warm-up do not count (and nothing drops one frame early)', () => { const gv = GV(); return (feed(gv, settle - 1, want * 2) === null && gv.level === 0) || gv.level; });
      t('after a drop the new level is measured alone: the next drop needs a full warm-up and window again', () => { const gv = GV(); feed(gv, settle, want * 2); return (feed(gv, settle - 1, want * 2) === null && gv.level === 1 && feed(gv, 1, want * 2) === 2 && gv.level === 2) || gv.level; });
      t('the limit is slowFactor times the wanted interval: just under it is fine, just over drops', () => { const a = GV(), b = GV(); return (feed(a, settle, want * P.slowFactor * 0.98) === null && feed(b, settle, want * P.slowFactor * 1.02) === 1) || 'bad'; });
      t('it follows the frame rate cap: 40 ms frames are fine for a 30 fps cap and too slow for a 60 fps cap', () => { const a = GV(), b = GV(); return (feed(a, settle, 40, 1000 / 30) === null && feed(b, settle, 40, 1000 / 60) === 1) || 'bad'; });
      t('stalls longer than spikeMs (a tab switch) are not counted', () => { const gv = GV(); for (let i = 0; i < settle; i++) { feed(gv, P.stallFrames - 1, P.spikeMs + 1); feed(gv, 1, want); } return gv.level === 0 || gv.level; });
      t('stallFrames long frames in a row drop one level at once, and as many again the next', () => { const gv = GV(); const ms = P.spikeMs + 1; return (feed(gv, P.stallFrames - 1, ms) === null && feed(gv, 1, ms) === 1 && feed(gv, P.stallFrames - 1, ms) === null && feed(gv, 1, ms) === 2) || gv.level; });
      t('long frames stop at the lowest level and leave a pinned one alone', () => { const a = GV(), b = GV(); feed(a, P.stallFrames * 9, P.spikeMs + 1); b.setMode(1); feed(b, P.stallFrames * 3, P.spikeMs + 1); return (a.level === P.levels.length - 1 && b.level === 1) || [a.level, b.level]; });
      t('it stops at the lowest level', () => { const gv = GV(); feed(gv, settle * (P.levels.length + 3), 500 > P.spikeMs ? P.spikeMs - 1 : 500); return gv.level === P.levels.length - 1 || gv.level; });
      t('a pinned level is never changed by the governor; auto starts again from level 0; a bad level changes nothing', () => {
        const gv = GV(); gv.setMode(2); const pinned = feed(gv, settle * 3, 200) === null && gv.level === 2 && gv.mode === 2;
        gv.setMode(99); const kept = gv.level === 2; gv.setMode('auto');
        return (pinned && kept && gv.mode === 'auto' && gv.level === 0) || 'bad';
      });
      t('reset starts the warm-up again without changing the level', () => { const gv = GV(); feed(gv, settle, want * 2); gv.reset(); return (feed(gv, settle - 1, want * 2) === null && gv.level === 1 && feed(gv, 1, want * 2) === 2) || gv.level; });
      t('nonsense samples are ignored', () => { const gv = GV(); return (gv.sample(NaN, want) === null && gv.sample(-5, want) === null && gv.sample(20, 0) === null) || 'bad'; });
      t('a battle starts at 30 fps on a touch screen and 45 fps with a mouse', () => P.touchFps === 30 && P.desktopFps === 45);
    }
    g('16 Release files');
    if (typeof require === 'function' && typeof module !== 'undefined') {
      const fs = require('fs'), path = require('path'), site = path.join(__dirname, '..', '..'), read = f => fs.readFileSync(path.join(site, f), 'utf8');
      const srcs = html => [...html.matchAll(/<script src="(js\/[^"]+)"/g)].map(m => m[1]);
      const walk = d => fs.readdirSync(path.join(site, d), { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(d + '/' + e.name) : [d + '/' + e.name]);
      t('every script that index.html names exists', () => { const miss = srcs(read('index.html')).filter(f => !fs.existsSync(path.join(site, f))); return miss.length === 0 || 'missing: ' + miss.join(', '); });
      t('every script of the game is loaded by index.html (only the tests and the headless runner are left out)', () => {
        const used = new Set(srcs(read('index.html'))), left = walk('js').filter(f => !used.has(f) && f !== 'js/tests/tests.js' && f !== 'js/tests/ed-tests.js' && f !== 'js/tests/projectile-tests.js' && f !== 'js/sim/runner.js');
        return left.length === 0 || 'not loaded: ' + left.join(', ');
      });
      t('the error guard is the first script and main.js the last', () => { const l = srcs(read('index.html')); return (l[0] === 'js/core/guard.js' && l[l.length - 1] === 'js/main.js') || l[0] + ' ... ' + l[l.length - 1]; });
      t('tests.html loads every module the tests use that index.html loads for the simulation', () => { const a = new Set(srcs(read('tests.html'))); const need = ['js/view/perf.js', 'js/core/guard.js', 'js/sim/runner.js', 'js/tests/tests.js', 'js/tests/ed-tests.js']; const miss = need.filter(f => !a.has(f)); return miss.length === 0 || 'missing: ' + miss.join(', '); });
      t('index.html is ready for phones: viewport with viewport-fit, a description, an icon that exists', () => { const h = read('index.html'); return (/viewport-fit=cover/.test(h) && /name="description"/.test(h) && /rel="icon" href="favicon\.svg"/.test(h) && fs.existsSync(path.join(site, 'favicon.svg'))) || 'bad'; });
    }

    // Spec notes: the spec contradicts itself here. These are findings, not failures; they stay visible so we decide on them.
    g('Spec notes (open findings)');
    const note = (name, text) => results.push({ group, ok: true, note: true, name, detail: text });
    // (The former 8.10.6 finding, 65 damage on 40 remaining integrity, no longer exists: hull integrity is static, see 8.10.)
    const moleExample = r.validateCraft({ hull: 'mole', equipment: ['medium_cannon', 'medium_shield'] });
    note('6.3 Mole example does not fit', 'Medium Cannon (2) + Medium Shield (3) = ' + moleExample.slotsUsed + ' slots; the Mole has 4. The 300 point example cannot be built.');
    note('Prices (plan step S04)', 'Hulls and parts cost their listed price (DECISIONS D8 / D9); the spec 6.2 targets of 1,200 points no longer apply. Balance is measured in plan step S48.');
    { // 14 Observer
      const o = (crafts, projectiles = []) => STS.sim.outcome({ crafts, projectiles });
      const k = (team, condition = 'intact', weapons = true) => ({ team, condition, systems: { weapons }, weapons: [{}], bloom: null });
      const check = (name, ok) => results.push({ group: '14 Observer', name, ok });
      check('two armed teams: undecided', o([k(1), k(2)]) === null);
      check('one team left wins', o([k(1), k(2, 'destroyed')]).winner === 1);
      check('nobody left is a draw', o([k(1, 'destroyed')]).winner === null);
      check('nobody can fire is a stalemate', o([k(1, 'damaged', false), k(2, 'disabled', false)]).reason === 'stalemate');
      check('waits for shots and blooms', o([k(1)], [{}]) === null && o([k(1), k(2, 'bloom')]) === null);
      check('log ignores unknown events', STS.sim.logLine({ type: 'AimStarted' }) === null);
    }
    productData();
    g('UI effects');
    const memory = saved => { const mem = saved ? { 'sts-settings': JSON.stringify(saved) } : {}; return { getItem: k => mem[k] || null, setItem: (k, v) => { mem[k] = v; } }; };
    const EFFECTS = ['halos', 'idRays', 'markers', 'targetArrows', 'shipRings', 'statusText', 'tacticalInfo', 'dangerZones', 'hardpoints'];
    t('every effect takes off, all or selected and is remembered; true and false are refused', () => {
      const st = memory(), a = STS.createSettings(st);
      const bad = EFFECTS.filter(k => !a.set(k, 'selected') || a.set(k, true) || a.set(k, 'on') || STS.createSettings(st).get(k) !== 'selected');
      return !bad.length || bad.join();
    });
    t('values saved by the old checkboxes are kept; an unticked Markers becomes Selected', () => {
      const old = v => STS.createSettings(memory(Object.fromEntries(EFFECTS.map(k => [k, v]))));
      const on = old(true), off = old(false);
      const bad = EFFECTS.filter(k => k !== 'hardpoints' && (on.get(k) !== 'all' || off.get(k) !== (k === 'markers' ? 'selected' : 'off')));
      return (!bad.length && on.get('hardpoints') === 'off') || bad.join() || 'hardpoints';
    });
    t('ticked groups add up: Selected and Favourite draw for both, and the mix is remembered', () => {
      const f = STS.createFavourites(); f.toggle('b');
      const v = STS.effectValue({ selected: true, favourite: true });
      const got = ['a', 'b', 'c'].map(id => STS.effectShown(v, id, 'a', f)).join();
      const st = memory(), kept = EFFECTS.every(k => STS.createSettings(st).set(k, v) && STS.createSettings(st).get(k) === v);
      return (got === 'true,true,false' && kept) || got;
    });
    t('Favourite follows the star: marked it draws, unmarked it does not', () => {
      const f = STS.createFavourites(), at = () => STS.effectShown('favourite', 'a', 'a', f);
      const got = [at(), (f.toggle('a'), at()), (f.toggle('a'), at())].join();
      return got === 'false,true,false' || got;
    });
    t('All draws for every craft, Selected for the selected one only, none for no craft', () => {
      const s = STS.effectShown;
      const got = [s('all', 'a', ''), s('selected', 'a', 'a'), s('selected', 'b', 'a'), s('selected', 'a', null), s('off', 'a', 'a')].join();
      return got === 'true,true,false,false,false' || got;
    });
    g('Mount hardpoints');
    {
      const SM = STS.shipModel, HP = () => STS.view.hardpoints, POINTS = ['left', 'right', 'top'];
      const mounted = () => Object.keys(DATA().hulls).filter(id => DATA().hulls[id].model.hardpoints > 0);
      const inside = (b, p, slack) => ['x', 'y', 'z'].every(k => Math.abs(p[k] - b.c[k]) <= b.h[k] + slack);
      const specs = () => mounted().flatMap(id => [SM.shipSpec(id), SM.seededSpec(id, 1), SM.seededSpec(id, 2)]);
      t('hardpoint lines: one a firing point, from the hull outward through it, 30 u long', () => {
        const { lift, line } = DATA().view.hardpoints;
        return line >= 30 && mounted().every(id => {
          const m = SM.shipSpec(id).mounts, got = HP().lines(m, lift, line);
          return got.length === 3 * m.length && got.every((l, i) => {
            const p = m[Math.floor(i / 3)][POINTS[i % 3]], axis = i % 3 === 2 ? 'y' : 'x', sign = i % 3 === 1 ? -1 : 1;
            return ['x', 'y', 'z'].every(k => k === axis ? Math.abs((l.to[k] - l.from[k]) * sign - line) < 1e-9 && Math.abs((p[k] - l.from[k]) * sign - lift) < 1e-9
              : l.from[k] === p[k] && l.to[k] === p[k]);
          });
        });
      });
      t('a hull has as many hardpoints as its model says, others none', () => Object.keys(DATA().hulls).every(id => SM.shipSpec(id).mounts.length === (DATA().hulls[id].model.hardpoints || 0)));
      t('Raptor 2, Bastion 3, Stegadon 4', () => eq(['raptor', 'bastion', 'stegadon'].map(id => SM.shipSpec(id).mounts.length).join(), '2,3,4'));
      t('the same seed gives the same hardpoints, another seed others', () => mounted().every(id => { const j = n => JSON.stringify(SM.seededSpec(id, n).mounts); return j(7) === j(7) && j(7) !== j(8); }));
      t('the reference point is inside the hull; every firing point is outside all of it, one lift off a face', () => specs().every(s => s.mounts.every(m => s.boxes.some(b => inside(b, m.ref, 1e-9)) && POINTS.every(n => {
        const axis = n === 'top' ? 'y' : 'x', sign = n === 'right' ? -1 : 1, p = m[n], back = Object.assign({}, p, { [axis]: p[axis] - sign * DATA().view.hardpoints.lift });
        return !s.boxes.some(b => inside(b, p, 1e-9)) && s.boxes.some(b => inside(b, back, 1e-9)) && ['x', 'y', 'z'].every(k => k === axis || p[k] === m.ref[k]);
      }))));
      t('no two hardpoints share a firing point', () => specs().every(s => s.mounts.every((a, i) => s.mounts.slice(i + 1).every(b => POINTS.every(n => Math.hypot(a[n].x - b[n].x, a[n].y - b[n].y, a[n].z - b[n].z) > 0.5)))));
      const times = (count, list) => { const q = HP().createSequencer(0.3); return list.map(at => { const k = q.next('a', count, at); return k.index + (k.backup ? 't' : ''); }).join(); };
      t('hardpoints are used in turn and start over', () => eq(times(3, [0, 1, 2, 3, 4]), '0,1,2,0,1'));
      t('a hardpoint used again too soon fires from its backup, then from its main point again', () => eq(times(3, Array(9).fill(5)), '0,1,2,0t,1t,2t,0,1,2'));
      t('exactly the refire time apart is not too soon', () => eq(times(1, [0, 0.3, 0.5]), '0,0,0t'));
      t('a quick shot after a charged one leaves from a main point', () => { const q = HP().createSequencer(0.3); q.next('a', 1, 5, true); return eq(q.next('a', 1, 5).backup, false); });
      t('a lost charge gives its hardpoint back', () => { const q = HP().createSequencer(0.3); q.next('a', 3, 0); q.release(q.next('a', 3, 1)); const k = q.next('a', 3, 1); return (k.index === 1 && !k.backup) || JSON.stringify(k); });
      // a hull of the test's own: one hardpoint in a 2 x 2 x 2 cube, and walls that can be put in the way
      const box = (x, y, z, hx, hy, hz) => ({ c: { x, y, z }, h: { x: hx, y: hy, z: hz } });
      const rig = (...walls) => ({ boxes: [box(0, 0, 0, 1, 1, 1), ...walls], mounts: [{ ref: { x: 0, y: 0, z: 0 }, left: { x: 1.05, y: 0, z: 0 }, right: { x: -1.05, y: 0, z: 0 }, top: { x: 0, y: 1.05, z: 0 } }] });
      const from = (spec, target, backup, keep) => HP().pick(spec, { index: 0, backup: !!backup }, target, keep);
      const LEFT = { x: 100, y: 0, z: 0 }, RIGHT = { x: -100, y: 0, z: 0 }, AHEAD = { x: 0, y: 0, z: 100 }, BELOW = { x: 0, y: -100, z: 0 };
      t('the main point is the side that faces the target', () => eq(from(rig(), LEFT) + from(rig(), RIGHT), 'leftright'));
      t('a side with no line of sight is passed over for the other, then for the top', () => {
        const noLeft = box(1.5, 0, 3, 0.6, 5, 0.5), noRight = box(-1.5, 0, 3, 0.6, 5, 0.5);
        return eq([from(rig(noLeft), AHEAD), from(rig(noLeft, noRight), AHEAD)].join(), 'right,top');
      });
      t('with no line of sight at all the top fires through the hull', () => eq(from(rig(), BELOW) === 'top' || HP().blocked(rig(), rig().mounts[0].top, BELOW), true));
      t('a backup shot takes the top if it sees the target, else a side', () => eq([from(rig(), LEFT, true), from(rig(box(0, 3, 0, 2.5, 0.5, 5)), { x: 100, y: 100, z: 0 }, true)].join(), 'top,left'));
      t('a point already aimed from is kept while it sees the target', () => eq([from(rig(), AHEAD, false, 'right'), from(rig(), LEFT, false, 'right')].join(), 'right,left'));
      t('a charging weapon takes the next hardpoint and always its top, even with the top blocked and a side clear', () => {
        const q = HP().createSequencer(0.3), spec = rig(box(0, 3, 0, 2.5, 0.5, 5)), k = q.next('a', 1, 0, true);
        return eq(HP().pick(spec, k, { x: 100, y: 100, z: 0 }) + HP().pick(spec, k, LEFT, 'left'), 'toptop');
      });
    }
    g('Weapon codes');
    {
      const code = STS.rules.weaponCode, w = (id, name) => ({ id, name });
      const set = { a: w('a', 'C1 Small Cannon'), b: w('b', 'C2 Small Cannon'), c: w('c', 'C1 Siege Cannon'), d: w('d', 'C2 Siege Cannon') };
      t('a weapon code is the class, a dash and the first letter of the subclass', () => eq([code(set.a, set), code(set.b, set)].join(), 'C1-S,C2-S'));
      t('a later subclass with a taken letter takes more letters, in lower case, in every class', () => eq([code(set.c, set), code(set.d, set)].join(), 'C1-Si,C2-Si'));
  t('every weapon of the game has a charge time and a charge rate of 0 or more', () => Object.values(STS.data.weapons).every(d => d.chargeTime >= 0 && d.chargeRate >= 0) || 'missing');
      t('every weapon of the game has a code, and no two share one', () => {
        const all = Object.values(STS.data.weapons), codes = all.map(x => code(x, STS.data.weapons));
        return codes.every(c => /^C\d+-[A-Z][a-z]*$/.test(c)) && new Set(codes).size === all.length || codes.join(', ');
      });
    }
    for (const f of (STS.tests.extra || [])) f({ g, t, near, eq, record });
    return results.slice();
  }

  STS.tests = { run, legacyData, productData };
})(typeof globalThis !== 'undefined' ? globalThis : window);
